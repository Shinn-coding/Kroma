import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/http";
import { detectImageMime } from "@/lib/images";
import { getBuiltinTemplate } from "@/lib/template-data";
import type { TemplateCompatibility, TemplateRow, TemplateSlot } from "@/lib/types";
import type { AdminMaskMode, AdminTemplate, UploadFinalizeResponse, UploadInitResponse } from "@/lib/admin-types";
import {
  assertCompatibilitySlots,
  calibrationSchema,
  extensionForMime,
  MAX_UPLOAD_BYTES,
  mimeForExtension,
  parseOrThrow,
  sanityCheckSlots,
  uploadFinalizeSchema,
  uploadInitSchema,
  type UploadFinalizeInput,
} from "@/lib/admin/validation";
import {
  buildTemplateAssets,
  buildThumbnailBuffer,
  detectPlaceholderComponents,
  inspectImage,
  normalizeSourceImage,
  TemplateBuildError,
  type MaskMode,
} from "@/lib/templates/image-builder";

export const TEMPLATE_ASSETS_BUCKET = "template-assets";
export const TEMPLATE_SOURCES_BUCKET = "template-sources";

interface TemplateDbRow extends TemplateRow {
  id?: string;
  is_active: boolean;
  source_path: string | null;
  mask_mode: "placeholder" | "slot" | null;
  native_width: number | null;
  native_height: number | null;
  asset_version: number | null;
  updated_at: string | null;
  created_at?: string;
}

function dbError(context: string, error: { message?: string } | null): AppError {
  console.error(`${context}:`, error?.message ?? "unknown error");
  return new AppError(`${context}. Coba lagi sebentar lagi`, 500, "DATABASE_ERROR");
}

function parseSlots(raw: unknown): TemplateSlot[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((slot): slot is TemplateSlot => Boolean(slot) && typeof slot === "object");
}

export function rowToAdminTemplate(row: TemplateDbRow): AdminTemplate {
  const compatibility: TemplateCompatibility =
    row.compatibility ?? (row.mode === "duo" ? "duo" : "solo");
  return {
    slug: row.slug,
    name: row.name,
    category: row.category,
    mode: row.mode,
    compatibility,
    description: row.description,
    radius: row.radius,
    sortOrder: row.sort_order,
    canvasWidth: row.canvas_width,
    canvasHeight: row.canvas_height,
    nativeWidth: row.native_width ?? row.canvas_width,
    nativeHeight: row.native_height ?? row.canvas_height,
    slots: parseSlots(row.slots),
    maskMode: (row.mask_mode ?? null) as AdminMaskMode,
    isActive: row.is_active,
    hasSource: Boolean(row.source_path),
    backgroundPath: row.background_path,
    overlayPath: row.overlay_path,
    thumbnailPath: row.thumbnail_path,
    updatedAt: row.updated_at ?? null,
  };
}

function asRow(data: unknown): TemplateDbRow {
  return data as TemplateDbRow;
}

export async function listAdminTemplates(supabase: SupabaseClient): Promise<AdminTemplate[]> {
  const { data, error } = await supabase
    .from("templates")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw dbError("Gagal membaca daftar template", error);
  return ((data ?? []) as unknown as TemplateDbRow[]).map(rowToAdminTemplate);
}

async function getTemplateRow(supabase: SupabaseClient, slug: string): Promise<TemplateDbRow | null> {
  const { data, error } = await supabase.from("templates").select("*").eq("slug", slug).maybeSingle();
  if (error) throw dbError("Gagal membaca template", error);
  return data ? asRow(data) : null;
}

async function ensureSlugAvailable(supabase: SupabaseClient, slug: string): Promise<void> {
  if (getBuiltinTemplate(slug)) {
    throw new AppError(`Slug "${slug}" sudah dipakai template bawaan`, 409, "SLUG_TAKEN");
  }
  const existing = await getTemplateRow(supabase, slug);
  if (existing) throw new AppError(`Slug "${slug}" sudah dipakai`, 409, "SLUG_TAKEN");
}

async function nextSortOrder(supabase: SupabaseClient): Promise<number> {
  const { data, error } = await supabase
    .from("templates")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw dbError("Gagal membaca urutan template", error);
  const max = data && typeof (data as { sort_order?: unknown }).sort_order === "number"
    ? (data as { sort_order: number }).sort_order
    : 0;
  return max + 1;
}

async function downloadSource(supabase: SupabaseClient, path: string): Promise<Buffer> {
  const { data, error } = await supabase.storage.from(TEMPLATE_SOURCES_BUCKET).download(path);
  if (error || !data) {
    throw new AppError("File gambar sumber tidak ditemukan di storage. Upload ulang template", 409, "SOURCE_MISSING");
  }
  return Buffer.from(await data.arrayBuffer());
}

async function uploadAsset(
  supabase: SupabaseClient,
  path: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  const { error } = await supabase.storage.from(TEMPLATE_ASSETS_BUCKET).upload(path, buffer, {
    contentType,
    upsert: true,
    cacheControl: "31536000",
  });
  if (error) {
    console.error("Gagal upload aset template:", error.message);
    throw new AppError("Gagal mengunggah aset template ke Supabase Storage", 500, "STORAGE_ERROR");
  }
}

function assetPublicUrl(supabase: SupabaseClient, path: string, version: number): string {
  const base = supabase.storage.from(TEMPLATE_ASSETS_BUCKET).getPublicUrl(path).data.publicUrl;
  return `${base}?v=${version}`;
}

async function listAllFiles(supabase: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
  const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 200 });
  if (error || !data) return [];
  const nested = await Promise.all(
    data.map(async (entry) => {
      if (!entry.name) return [];
      const path = `${prefix}/${entry.name}`;
      if (entry.id === null) return listAllFiles(supabase, bucket, path);
      return [path];
    }),
  );
  return nested.flat();
}

function assetPathFromPublicUrl(url: string): string | null {
  const marker = `/storage/v1/object/public/${TEMPLATE_ASSETS_BUCKET}/`;
  const index = url.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(url.slice(index + marker.length).split("?")[0]);
}

function templateAssetUrls(row: TemplateDbRow): string[] {
  const urls = [row.background_path, row.overlay_path, row.thumbnail_path];
  for (const slot of parseSlots(row.slots)) {
    if (slot.maskPath) urls.push(slot.maskPath);
  }
  return [...new Set(urls)];
}

async function pruneOldAssets(
  supabase: SupabaseClient,
  oldUrls: string[],
  newUrls: string[],
): Promise<void> {
  const keep = new Set(newUrls.map(assetPathFromPublicUrl).filter((path): path is string => Boolean(path)));
  const stale = oldUrls
    .map(assetPathFromPublicUrl)
    .filter((path): path is string => path !== null && !keep.has(path));
  const unique = [...new Set(stale)];
  if (unique.length > 0) {
    await supabase.storage.from(TEMPLATE_ASSETS_BUCKET).remove(unique);
  }
}

async function removeTemplateStorage(supabase: SupabaseClient, slug: string): Promise<void> {
  const [assetPaths, sourcePaths] = await Promise.all([
    listAllFiles(supabase, TEMPLATE_ASSETS_BUCKET, slug),
    listAllFiles(supabase, TEMPLATE_SOURCES_BUCKET, `sources/${slug}`),
  ]);
  const removals: Promise<unknown>[] = [];
  if (assetPaths.length > 0) removals.push(supabase.storage.from(TEMPLATE_ASSETS_BUCKET).remove(assetPaths));
  if (sourcePaths.length > 0) removals.push(supabase.storage.from(TEMPLATE_SOURCES_BUCKET).remove(sourcePaths));
  await Promise.all(removals);
}

function newAssetDir(slug: string, version: number): string {
  return `${slug}/${version}-${randomUUID().slice(0, 8)}`;
}

function toBuildError(error: unknown): AppError {
  if (error instanceof TemplateBuildError) return new AppError(error.message, 400, "INVALID_IMAGE");
  console.error("Template build failed:", error);
  return new AppError("Gagal memproses gambar template", 500, "ASSET_BUILD_FAILED");
}

export async function initTemplateUpload(
  supabase: SupabaseClient,
  rawInput: unknown,
): Promise<UploadInitResponse> {
  const input = parseOrThrow(uploadInitSchema, rawInput, "INVALID_INPUT");
  const slug = input.slug.toLowerCase();
  await ensureSlugAvailable(supabase, slug);

  const path = `sources/${slug}/${randomUUID()}.${extensionForMime(input.file.type)}`;
  const { data, error } = await supabase.storage
    .from(TEMPLATE_SOURCES_BUCKET)
    .createSignedUploadUrl(path, { upsert: false });
  if (error || !data) {
    console.error("Gagal membuat signed upload URL:", error?.message ?? "unknown");
    throw new AppError("Gagal menyiapkan upload gambar ke Supabase Storage", 500, "STORAGE_ERROR");
  }
  return { path, token: data.token };
}

function slotsFromPlaceholders(
  components: Awaited<ReturnType<typeof detectPlaceholderComponents>>,
  nativeWidth: number,
  nativeHeight: number,
  canvasWidth: number,
  canvasHeight: number,
  compatibility: TemplateCompatibility,
): TemplateSlot[] {
  const sx = canvasWidth / nativeWidth;
  const sy = canvasHeight / nativeHeight;
  return components.map((component, index) => {
    const x = Math.max(0, Math.min(canvasWidth - 1, Math.round(component.bbox.x * sx)));
    const y = Math.max(0, Math.min(canvasHeight - 1, Math.round(component.bbox.y * sy)));
    const w = Math.max(1, Math.min(canvasWidth - x, Math.round(component.bbox.w * sx)));
    const h = Math.max(1, Math.min(canvasHeight - y, Math.round(component.bbox.h * sy)));
    return {
      id: `s${index + 1}`,
      x,
      y,
      w,
      h,
      moment: compatibility === "solo" ? index : 0,
    };
  });
}

export async function finalizeTemplateUpload(
  supabase: SupabaseClient,
  rawInput: unknown,
): Promise<UploadFinalizeResponse> {
  const input = parseOrThrow(uploadFinalizeSchema, rawInput, "INVALID_INPUT");
  try {
    return await finalizeTemplateUploadValidated(supabase, input);
  } catch (error) {
    await supabase.storage.from(TEMPLATE_SOURCES_BUCKET).remove([input.sourcePath]);
    throw error;
  }
}

async function finalizeTemplateUploadValidated(
  supabase: SupabaseClient,
  input: UploadFinalizeInput,
): Promise<UploadFinalizeResponse> {
  const slug = input.slug.toLowerCase();
  await ensureSlugAvailable(supabase, slug);

  const ext = input.sourcePath.split(".").pop() ?? "";
  const expectedMime = mimeForExtension(ext);
  if (!expectedMime) throw new AppError("Ekstensi gambar sumber tidak didukung", 400, "INVALID_SOURCE");

  const original = await downloadSource(supabase, input.sourcePath);
  if (original.length > MAX_UPLOAD_BYTES) {
    throw new AppError("Ukuran gambar maksimal 10 MB", 400, "INVALID_IMAGE");
  }
  const detected = detectImageMime(original);
  if (!detected) {
    throw new AppError("Format gambar tidak didukung. Gunakan JPG, PNG, atau WebP", 400, "INVALID_IMAGE");
  }
  if (detected !== expectedMime) {
    throw new AppError("Isi file gambar tidak sesuai dengan tipe file", 400, "INVALID_IMAGE");
  }

  let normalized: Awaited<ReturnType<typeof normalizeSourceImage>>;
  try {
    await inspectImage(original);
    normalized = await normalizeSourceImage(original, detected);
  } catch (error) {
    throw toBuildError(error);
  }

  const { error: reuploadError } = await supabase.storage
    .from(TEMPLATE_SOURCES_BUCKET)
    .upload(input.sourcePath, normalized.buffer, { contentType: normalized.mime, upsert: true });
  if (reuploadError) {
    console.error("Gagal menyimpan sumber ternormalisasi:", reuploadError.message);
    throw new AppError("Gagal menyimpan gambar sumber", 500, "STORAGE_ERROR");
  }

  const canvasWidth = 1080;
  const canvasHeight = Math.max(1, Math.round((canvasWidth * normalized.height) / normalized.width));
  const components = await detectPlaceholderComponents(normalized.buffer);
  const hasPlaceholders = components.length > 0;
  const slots = hasPlaceholders
    ? slotsFromPlaceholders(components, normalized.width, normalized.height, canvasWidth, canvasHeight, input.compatibility)
    : [
        {
          id: "s1",
          x: Math.round(canvasWidth * 0.15),
          y: Math.round(canvasHeight * 0.25),
          w: Math.round(canvasWidth * 0.7),
          h: Math.round(canvasHeight * 0.35),
          moment: 0,
          ...(input.compatibility !== "solo" ? { owner: "a" as const } : {}),
        },
      ];

  const maskMode: MaskMode = hasPlaceholders ? "placeholder" : null;
  const autoPublish = input.compatibility === "solo" && hasPlaceholders;

  let built: Awaited<ReturnType<typeof buildTemplateAssets>>;
  try {
    built = await buildTemplateAssets({
      source: normalized.buffer,
      nativeWidth: normalized.width,
      nativeHeight: normalized.height,
      canvasWidth,
      canvasHeight,
      radius: input.radius,
      compatibility: input.compatibility,
      slots,
      maskMode,
    });
  } catch (error) {
    throw toBuildError(error);
  }

  const version = Date.now();
  const assetDir = newAssetDir(slug, version);
  const uploadedPaths: string[] = [];
  const uploadPaths = [
    { name: "background.jpg", buffer: built.background, type: "image/jpeg" },
    { name: "overlay.png", buffer: built.overlay, type: "image/png" },
    { name: "thumbnail.jpg", buffer: built.thumbnail, type: "image/jpeg" },
    ...Object.entries(built.masks).map(([id, buffer]) => ({
      name: `mask-${id}.png`,
      buffer,
      type: "image/png",
    })),
  ];

  try {
    for (const item of uploadPaths) {
      const assetPath = `${assetDir}/${item.name}`;
      await uploadAsset(supabase, assetPath, item.buffer, item.type);
      uploadedPaths.push(assetPath);
    }

    const finalSlots: TemplateSlot[] = slots.map((slot) => {
      if (!built.masks[slot.id]) return slot;
      return { ...slot, maskPath: assetPublicUrl(supabase, `${assetDir}/mask-${slot.id}.png`, version) };
    });

    const sortOrder = input.sortOrder ?? (await nextSortOrder(supabase));
    const row = {
      slug,
      name: input.name,
      category: input.category,
      mode: input.compatibility === "duo" ? "duo" : "single",
      compatibility: input.compatibility,
      description: input.description,
      canvas_width: canvasWidth,
      canvas_height: canvasHeight,
      radius: input.radius,
      slots: finalSlots,
      background_path: assetPublicUrl(supabase, `${assetDir}/background.jpg`, version),
      overlay_path: assetPublicUrl(supabase, `${assetDir}/overlay.png`, version),
      thumbnail_path: assetPublicUrl(supabase, `${assetDir}/thumbnail.jpg`, version),
      sort_order: sortOrder,
      is_active: autoPublish,
      source_path: input.sourcePath,
      mask_mode: maskMode,
      native_width: normalized.width,
      native_height: normalized.height,
      asset_version: version,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase.from("templates").insert(row).select("*").single();
    if (error || !data) {
      if (error?.code === "23505") {
        throw new AppError(`Slug "${slug}" sudah dipakai`, 409, "SLUG_TAKEN");
      }
      throw dbError("Gagal menyimpan template baru", error);
    }

    return {
      template: rowToAdminTemplate(asRow(data)),
      status: autoPublish ? "published" : "draft",
      placeholderCount: components.length,
    };
  } catch (error) {
    if (uploadedPaths.length > 0) {
      await supabase.storage.from(TEMPLATE_ASSETS_BUCKET).remove(uploadedPaths);
    }
    throw error;
  }
}

async function fetchAbsolute(url: string, origin: string, timeoutMs = 8000): Promise<Buffer> {
  const absolute = /^https?:\/\//i.test(url) ? url : new URL(url, origin).toString();
  const response = await fetch(absolute, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function resizeMask(mask: Buffer, width: number, height: number): Promise<Buffer> {
  return (await import("sharp"))
    .default(mask)
    .resize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), { fit: "fill" })
    .png()
    .toBuffer();
}

export async function updateTemplateCalibration(
  supabase: SupabaseClient,
  slug: string,
  rawInput: unknown,
  requestOrigin: string,
): Promise<AdminTemplate> {
  const input = parseOrThrow(calibrationSchema, rawInput, "INVALID_CONFIG");
  const existing = await getTemplateRow(supabase, slug);
  if (!existing) throw new AppError("Template tidak ditemukan", 404, "TEMPLATE_NOT_FOUND");
  const oldAssetUrls = templateAssetUrls(existing);

  const compatibility: TemplateCompatibility =
    existing.compatibility ?? (existing.mode === "duo" ? "duo" : "solo");
  const slots: TemplateSlot[] = input.slots.map((slot) => ({
    id: slot.id,
    x: Math.round(slot.x * 10) / 10,
    y: Math.round(slot.y * 10) / 10,
    w: Math.round(slot.w * 10) / 10,
    h: Math.round(slot.h * 10) / 10,
    moment: slot.moment,
    ...(slot.rotation ? { rotation: Math.round(slot.rotation * 10) / 10 } : {}),
    ...(slot.radius ? { radius: Math.round(slot.radius * 10) / 10 } : {}),
    ...(slot.owner ? { owner: slot.owner } : {}),
  }));

  sanityCheckSlots(slug, slots, existing.canvas_width, existing.canvas_height);
  const publish = input.publish ?? existing.is_active;
  assertCompatibilitySlots(slug, compatibility, slots, publish);

  const version = Date.now();
  const assetDir = newAssetDir(slug, version);
  let backgroundPath = existing.background_path;
  let overlayPath = existing.overlay_path;
  let thumbnailPath = existing.thumbnail_path;
  let finalSlots = slots;
  let shouldPruneOldAssets = false;
  const uploadedPaths: string[] = [];

  if (existing.source_path) {
    const source = await downloadSource(supabase, existing.source_path);
    let built: Awaited<ReturnType<typeof buildTemplateAssets>>;
    const nativeWidth = existing.native_width ?? existing.canvas_width;
    const nativeHeight = existing.native_height ?? existing.canvas_height;
    try {
      built = await buildTemplateAssets({
        source,
        nativeWidth,
        nativeHeight,
        canvasWidth: existing.canvas_width,
        canvasHeight: existing.canvas_height,
        radius: input.radius,
        compatibility,
        slots,
        maskMode: existing.mask_mode,
      });
    } catch (error) {
      throw toBuildError(error);
    }

    const uploads = [
      { name: "background.jpg", buffer: built.background, type: "image/jpeg" },
      { name: "overlay.png", buffer: built.overlay, type: "image/png" },
      { name: "thumbnail.jpg", buffer: built.thumbnail, type: "image/jpeg" },
      ...Object.entries(built.masks).map(([id, buffer]) => ({
        name: `mask-${id}.png`,
        buffer,
        type: "image/png",
      })),
    ];
    for (const item of uploads) {
      const assetPath = `${assetDir}/${item.name}`;
      await uploadAsset(supabase, assetPath, item.buffer, item.type);
      uploadedPaths.push(assetPath);
    }
    finalSlots = slots.map((slot) =>
      built.masks[slot.id]
        ? { ...slot, maskPath: assetPublicUrl(supabase, `${assetDir}/mask-${slot.id}.png`, version) }
        : slot,
    );
    backgroundPath = assetPublicUrl(supabase, `${assetDir}/background.jpg`, version);
    overlayPath = assetPublicUrl(supabase, `${assetDir}/overlay.png`, version);
    thumbnailPath = assetPublicUrl(supabase, `${assetDir}/thumbnail.jpg`, version);
    shouldPruneOldAssets = true;
  } else {
    // Template bawaan lama: tidak punya sumber di storage. Pertahankan mask lama
    // berdasarkan id slot dan coba bangun ulang thumbnail dari background yang ada.
    const oldBySlot = new Map(parseSlots(existing.slots).map((slot) => [slot.id, slot]));
    finalSlots = slots.map((slot) => {
      const oldMask = oldBySlot.get(slot.id)?.maskPath;
      return oldMask ? { ...slot, maskPath: oldMask } : slot;
    });
    try {
      const background = await fetchAbsolute(existing.background_path, requestOrigin);
      const masks: Record<string, Buffer> = {};
      for (const slot of finalSlots) {
        if (!slot.maskPath) continue;
        try {
          const rawMask = await fetchAbsolute(slot.maskPath, requestOrigin);
          masks[slot.id] = await resizeMask(rawMask, slot.w, slot.h);
        } catch {
          // Mask lama tidak terjangkau; thumbnail pakai placeholder kotak.
        }
      }
      let overlay: Buffer | undefined;
      try {
        overlay = await fetchAbsolute(existing.overlay_path, requestOrigin);
      } catch {
        overlay = undefined;
      }
      const thumbnail = await buildThumbnailBuffer(background, {
        radius: input.radius,
        compatibility,
        slots: finalSlots,
        masks,
        overlay,
        preservePhotos: existing.mask_mode === "slot",
      });
      await uploadAsset(supabase, `${assetDir}/thumbnail.jpg`, thumbnail, "image/jpeg");
      uploadedPaths.push(`${assetDir}/thumbnail.jpg`);
      thumbnailPath = assetPublicUrl(supabase, `${assetDir}/thumbnail.jpg`, version);
      shouldPruneOldAssets = true;
    } catch (error) {
      console.warn(`Thumbnail ${slug} tidak dapat dibangun ulang dari background lama:`, error);
    }
  }

  const { data, error } = await supabase
    .from("templates")
    .update({
      name: input.name,
      category: input.category,
      description: input.description,
      radius: input.radius,
      sort_order: input.sortOrder,
      slots: finalSlots,
      background_path: backgroundPath,
      overlay_path: overlayPath,
      thumbnail_path: thumbnailPath,
      is_active: publish,
      asset_version: version,
      updated_at: new Date().toISOString(),
    })
    .eq("slug", slug)
    .select("*")
    .single();
  if (error || !data) {
    if (uploadedPaths.length > 0) {
      await supabase.storage.from(TEMPLATE_ASSETS_BUCKET).remove(uploadedPaths);
    }
    throw dbError("Gagal menyimpan perubahan template", error);
  }
  if (shouldPruneOldAssets) {
    const newAssetUrls = [
      backgroundPath,
      overlayPath,
      thumbnailPath,
      ...finalSlots.map((slot) => slot.maskPath).filter((path): path is string => Boolean(path)),
    ];
    await pruneOldAssets(supabase, oldAssetUrls, newAssetUrls);
  }
  return rowToAdminTemplate(asRow(data));
}

export async function deleteTemplatePermanently(
  supabase: SupabaseClient,
  slug: string,
  confirm: unknown,
): Promise<{ ok: true; slug: string }> {
  if (typeof confirm !== "string" || confirm !== slug) {
    throw new AppError("Konfirmasi slug tidak cocok. Template tidak dihapus", 400, "CONFIRM_MISMATCH");
  }
  const existing = await getTemplateRow(supabase, slug);
  if (!existing) throw new AppError("Template tidak ditemukan", 404, "TEMPLATE_NOT_FOUND");

  const [results, rooms] = await Promise.all([
    supabase.from("photo_results").select("slug", { count: "exact", head: true }).eq("template_slug", slug),
    supabase.from("duo_rooms").select("id", { count: "exact", head: true }).eq("template_slug", slug),
  ]);
  if (results.error || rooms.error) {
    throw dbError("Gagal memeriksa pemakaian template", results.error ?? rooms.error);
  }
  if ((results.count ?? 0) > 0 || (rooms.count ?? 0) > 0) {
    throw new AppError(
      "Template masih dipakai oleh hasil foto atau room duo. Hapus permanen ditolak agar data pengguna tidak ikut hilang",
      409,
      "TEMPLATE_IN_USE",
    );
  }

  const { error } = await supabase.from("templates").delete().eq("slug", slug);
  if (error) {
    if (error.code === "23503") {
      throw new AppError("Template masih direferensikan data lain sehingga tidak bisa dihapus", 409, "TEMPLATE_IN_USE");
    }
    throw dbError("Gagal menghapus template", error);
  }
  await removeTemplateStorage(supabase, slug);
  return { ok: true, slug };
}
