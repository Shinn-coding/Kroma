import { AppError, requireSupabase } from "@/lib/http";
import { resultContentTypeOrDefault, resultExtensionForContentType, resultFilename } from "@/lib/result-format";
import { isStorageObjectMissingError } from "@/lib/storage-errors";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export interface CreateResultInput {
  slug: string;
  templateSlug: string;
  image: Blob;
  contentType: string;
  width: number;
  height: number;
  ownerTokenHash: string;
  expiresAt: string;
}

export interface PhotoResultRow {
  slug: string;
  template_slug: string;
  image_path: string;
  content_type: string | null;
  width: number;
  height: number;
  owner_token_hash: string | null;
  created_at: string;
  expires_at: string | null;
}

export function resultObjectPath(slug: string, contentType: string = "image/webp") {
  return `${slug}.${resultExtensionForContentType(contentType)}`;
}

export async function createPhotoResult(input: CreateResultInput): Promise<PhotoResultRow> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const imagePath = resultObjectPath(input.slug, input.contentType);
  const bytes = Buffer.from(await input.image.arrayBuffer());

  const upload = await supabase.storage
    .from("results")
    .upload(imagePath, bytes, { contentType: input.contentType, upsert: false });
  if (upload.error) {
    console.error("Gagal upload hasil:", upload.error.message);
    throw new AppError("Gagal menyimpan foto hasil. Coba lagi", 502, "UPLOAD_FAILED");
  }

  const { data, error } = await supabase
    .from("photo_results")
    .insert({
      slug: input.slug,
      template_slug: input.templateSlug,
      image_path: imagePath,
      content_type: input.contentType,
      width: input.width,
      height: input.height,
      owner_token_hash: input.ownerTokenHash,
      expires_at: input.expiresAt,
    })
    .select("*")
    .single();

  if (error || !data) {
    const cleanup = await supabase.storage.from("results").remove([imagePath]);
    if (cleanup.error && !isStorageObjectMissingError(cleanup.error)) {
      console.error("Gagal membersihkan file hasil setelah insert gagal:", cleanup.error.message);
    }
    console.error("Gagal menyimpan metadata hasil:", error?.message);
    throw new AppError("Gagal menyimpan data hasil. Coba lagi", 502, "DB_INSERT_FAILED");
  }

  return data as PhotoResultRow;
}

export async function findPhotoResultBySlug(slug: string): Promise<PhotoResultRow | null> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("photo_results")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.error("Gagal membaca hasil:", error.message);
    throw new AppError("Gagal membaca hasil foto", 502, "DB_READ_FAILED");
  }
  return (data as PhotoResultRow | null) ?? null;
}

export async function createSignedResultUrls(slug: string, imagePath: string, contentType: string | null) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const expiresIn = 60 * 60 * 6;
  const downloadName = resultFilename(slug, resultContentTypeOrDefault(contentType));
  const [view, download] = await Promise.all([
    supabase.storage.from("results").createSignedUrl(imagePath, expiresIn),
    supabase.storage.from("results").createSignedUrl(imagePath, expiresIn, { download: downloadName }),
  ]);
  if (view.error || !view.data || download.error || !download.data) {
    console.error("Gagal membuat signed URL hasil:", view.error?.message ?? download.error?.message);
    throw new AppError("Gagal menyiapkan akses foto", 502, "SIGN_FAILED");
  }
  return { imageUrl: view.data.signedUrl, downloadUrl: download.data.signedUrl };
}

export async function findPublicResultView(slug: string) {
  const row = await findPhotoResultBySlug(slug);
  if (!row) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return null;
  const contentType = resultContentTypeOrDefault(row.content_type);
  const urls = await createSignedResultUrls(row.slug, row.image_path, contentType);
  return {
    slug: row.slug,
    templateSlug: row.template_slug,
    contentType,
    imageUrl: urls.imageUrl,
    downloadUrl: urls.downloadUrl,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

export async function countPhotoResultsSince(sinceIso: string): Promise<number> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { count, error } = await supabase
    .from("photo_results")
    .select("slug", { count: "exact", head: true })
    .gte("created_at", sinceIso);
  if (error) {
    console.error("Gagal menghitung hasil harian:", error.message);
    throw new AppError("Gagal memeriksa kuota hasil harian", 502, "DB_READ_FAILED");
  }
  return count ?? 0;
}

/** True jika Storage sukses atau objek memang sudah tidak ada; false untuk error lain. */
export async function removeResultObject(imagePath: string): Promise<boolean> {
  const supabase = requireSupabase(getSupabaseAdmin());
  try {
    const { error } = await supabase.storage.from("results").remove([imagePath]);
    if (!error || isStorageObjectMissingError(error)) return true;
    console.error("Gagal menghapus file hasil:", error.message);
    return false;
  } catch (error) {
    console.error(
      "Gagal menghapus file hasil:",
      error instanceof Error ? error.message : "unknown error",
    );
    return false;
  }
}

export async function expirePhotoResult(slug: string): Promise<void> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase
    .from("photo_results")
    .update({ expires_at: new Date().toISOString() })
    .eq("slug", slug);
  if (error) {
    console.error("Gagal mengkedaluwarsakan hasil:", error.message);
    throw new AppError("Gagal mencabut hasil", 502, "DB_UPDATE_FAILED");
  }
}

export async function deletePhotoResultRow(slug: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.from("photo_results").delete().eq("slug", slug);
  if (error) {
    console.error("Gagal menghapus metadata hasil:", error.message);
    throw new AppError("Gagal menghapus hasil", 502, "DB_DELETE_FAILED");
  }
}

export async function findExpiredResults(limit = 50): Promise<PhotoResultRow[]> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("photo_results")
    .select("*")
    .not("expires_at", "is", null)
    .lt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true })
    .limit(limit);

  if (error) {
    console.error("Gagal mencari hasil kedaluwarsa:", error.message);
    throw new AppError("Gagal mencari hasil kedaluwarsa", 502, "DB_READ_FAILED");
  }
  return (data as PhotoResultRow[]) ?? [];
}
