import { AppError, requireSupabase } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { DuoRoomStatus } from "@/lib/types";

export interface DuoRoomRow {
  id: string;
  code: string;
  template_slug: string;
  status: DuoRoomStatus;
  result_slug: string | null;
  host_token_hash: string | null;
  guest_submitted_at: string | null;
  created_at: string;
  expires_at: string;
}

export interface DuoShotRow {
  id: string;
  room_id: string;
  participant: "a" | "b";
  shot_index: number;
  image_path: string;
}

export async function createDuoRoom(code: string, templateSlug: string, hostTokenHash: string): Promise<DuoRoomRow> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_rooms")
    .insert({ code, template_slug: templateSlug, status: "waiting", host_token_hash: hostTokenHash })
    .select("*")
    .single();

  if (error || !data) {
    console.error("Gagal membuat duo room:", error?.message);
    throw new AppError("Gagal membuat room duo. Coba lagi.", 502, "ROOM_CREATE_FAILED");
  }
  return data as DuoRoomRow;
}

export async function findDuoRoomByCode(code: string): Promise<DuoRoomRow | null> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase.from("duo_rooms").select("*").eq("code", code).maybeSingle();
  if (error) {
    console.error("Gagal membaca duo room:", error.message);
    throw new AppError("Gagal membaca room duo.", 502, "DB_READ_FAILED");
  }
  return (data as DuoRoomRow | null) ?? null;
}

export async function uploadDuoRawShot(
  roomId: string,
  participant: "b",
  momentIndex: number,
  bytes: Buffer,
  mime: string,
  ext: string,
) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const path = `${roomId}/${participant}-${momentIndex}.${ext}`;
  const { error } = await supabase.storage.from("duo-raw").upload(path, bytes, { contentType: mime, upsert: true });
  if (error) throw new AppError("Gagal mengunggah foto.", 502, "RAW_UPLOAD_FAILED");
  return path;
}

export async function insertDuoShots(rows: Array<{ room_id: string; participant: "b"; shot_index: number; image_path: string }>) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.from("duo_shots").insert(rows);
  if (error) throw new AppError("Gagal menyimpan data jepretan.", 502, "SHOT_INSERT_FAILED");
}

export async function findDuoShots(roomId: string): Promise<DuoShotRow[]> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_shots")
    .select("*")
    .eq("room_id", roomId)
    .order("shot_index", { ascending: true });
  if (error) throw new AppError("Gagal membaca jepretan room.", 502, "DB_READ_FAILED");
  return (data as DuoShotRow[]) ?? [];
}

export async function createSignedRawUrls(paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase.storage.from("duo-raw").createSignedUrls(paths, 60 * 30);
  if (error || !data) throw new AppError("Gagal menyiapkan akses foto sementara.", 502, "SIGN_FAILED");
  const byPath = new Map(data.map((item) => [item.path, item.signedUrl]));
  return paths.map((path) => byPath.get(path) ?? "");
}

export async function removeDuoRawPaths(paths: string[]) {
  if (paths.length === 0) return;
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.storage.from("duo-raw").remove(paths);
  if (error) console.error("Gagal membersihkan foto raw duo:", error.message);
}

export async function deleteDuoShotsForRoom(roomId: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.from("duo_shots").delete().eq("room_id", roomId);
  if (error) console.error("Gagal menghapus metadata shot duo:", error.message);
}

export async function deleteDuoRoom(roomId: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.from("duo_rooms").delete().eq("id", roomId);
  if (error) console.error("Gagal rollback room duo:", error.message);
}

export async function findExpiredDuoRooms(limit = 50): Promise<DuoRoomRow[]> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_rooms")
    .select("*")
    .in("status", ["waiting", "submitted"])
    .lt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true })
    .limit(limit);

  if (error) {
    console.error("Gagal mencari room kedaluwarsa:", error.message);
    throw new AppError("Gagal mencari room kedaluwarsa.", 502, "DB_READ_FAILED");
  }
  return (data as DuoRoomRow[]) ?? [];
}

export async function markRoomExpired(roomId: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.from("duo_rooms").update({ status: "expired" }).eq("id", roomId);
  if (error) console.error("Gagal menandai room expired:", error.message);
}

export async function markRoomSubmitted(code: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_rooms")
    .update({ status: "submitted", guest_submitted_at: new Date().toISOString() })
    .eq("code", code)
    .eq("status", "waiting")
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("Gagal menandai room terkirim:", error.message);
    return null;
  }
  return (data as DuoRoomRow | null) ?? null;
}

export async function markRoomComplete(code: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_rooms")
    .update({ status: "complete" })
    .eq("code", code)
    .in("status", ["waiting", "submitted"])
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("Gagal menyelesaikan room duo:", error.message);
    return null;
  }
  return (data as DuoRoomRow | null) ?? null;
}
