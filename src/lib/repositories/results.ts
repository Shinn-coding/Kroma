import { AppError, requireSupabase } from "@/lib/http";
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
  width: number;
  height: number;
  owner_token_hash: string | null;
  created_at: string;
  expires_at: string | null;
}

export function resultObjectPath(slug: string) {
  return `${slug}.jpg`;
}

export async function createPhotoResult(input: CreateResultInput): Promise<PhotoResultRow> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const imagePath = resultObjectPath(input.slug);
  const bytes = Buffer.from(await input.image.arrayBuffer());

  const upload = await supabase.storage
    .from("results")
    .upload(imagePath, bytes, { contentType: input.contentType, upsert: false });
  if (upload.error) {
    console.error("Gagal upload hasil:", upload.error.message);
    throw new AppError("Gagal menyimpan foto hasil. Coba lagi.", 502, "UPLOAD_FAILED");
  }

  const { data, error } = await supabase
    .from("photo_results")
    .insert({
      slug: input.slug,
      template_slug: input.templateSlug,
      image_path: imagePath,
      width: input.width,
      height: input.height,
      owner_token_hash: input.ownerTokenHash,
      expires_at: input.expiresAt,
    })
    .select("*")
    .single();

  if (error || !data) {
    await supabase.storage.from("results").remove([imagePath]);
    console.error("Gagal menyimpan metadata hasil:", error?.message);
    throw new AppError("Gagal menyimpan data hasil. Coba lagi.", 502, "DB_INSERT_FAILED");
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
    throw new AppError("Gagal membaca hasil foto.", 502, "DB_READ_FAILED");
  }
  return (data as PhotoResultRow | null) ?? null;
}

export async function createSignedResultUrls(slug: string, imagePath: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const expiresIn = 60 * 60 * 6;
  const [view, download] = await Promise.all([
    supabase.storage.from("results").createSignedUrl(imagePath, expiresIn),
    supabase.storage.from("results").createSignedUrl(imagePath, expiresIn, { download: `kroma-${slug}.jpg` }),
  ]);
  if (view.error || !view.data || download.error || !download.data) {
    console.error("Gagal membuat signed URL hasil:", view.error?.message ?? download.error?.message);
    throw new AppError("Gagal menyiapkan akses foto.", 502, "SIGN_FAILED");
  }
  return { imageUrl: view.data.signedUrl, downloadUrl: download.data.signedUrl };
}

export async function findPublicResultView(slug: string) {
  const row = await findPhotoResultBySlug(slug);
  if (!row) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return null;
  const urls = await createSignedResultUrls(row.slug, row.image_path);
  return {
    slug: row.slug,
    templateSlug: row.template_slug,
    imageUrl: urls.imageUrl,
    downloadUrl: urls.downloadUrl,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

export async function removeResultObject(imagePath: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.storage.from("results").remove([imagePath]);
  if (error) console.error("Gagal menghapus file hasil:", error.message);
}

export async function deletePhotoResultRow(slug: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.from("photo_results").delete().eq("slug", slug);
  if (error) {
    console.error("Gagal menghapus metadata hasil:", error.message);
    throw new AppError("Gagal menghapus hasil.", 502, "DB_DELETE_FAILED");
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
    throw new AppError("Gagal mencari hasil kedaluwarsa.", 502, "DB_READ_FAILED");
  }
  return (data as PhotoResultRow[]) ?? [];
}
