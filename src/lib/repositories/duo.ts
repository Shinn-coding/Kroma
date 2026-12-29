import { AppError, requireSupabase } from "@/lib/http";
import { isStorageObjectMissingError } from "@/lib/storage-errors";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { DuoRoomStatus } from "@/lib/types";

export interface DuoRoomRow {
  id: string;
  code: string;
  template_slug: string;
  status: DuoRoomStatus;
  result_slug: string | null;
  host_token_hash: string | null;
  guest_submission_id: string | null;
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
  submission_id: string;
}

export type SubmitDuoShotsOutcome =
  | { outcome: "claimed"; roomId: string }
  | { outcome: "unclaimed" }
  | { outcome: "rolled_back" }
  | { outcome: "ambiguous" };

export async function createDuoRoom(code: string, templateSlug: string, hostTokenHash: string): Promise<DuoRoomRow> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_rooms")
    .insert({ code, template_slug: templateSlug, status: "waiting", host_token_hash: hostTokenHash })
    .select("*")
    .single();

  if (error || !data) {
    console.error("Gagal membuat duo room:", error?.message);
    throw new AppError("Gagal membuat room duo. Coba lagi", 502, "ROOM_CREATE_FAILED");
  }
  return data as DuoRoomRow;
}

export async function findDuoRoomByCode(code: string): Promise<DuoRoomRow | null> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase.from("duo_rooms").select("*").eq("code", code).maybeSingle();
  if (error) {
    console.error("Gagal membaca duo room:", error.message);
    throw new AppError("Gagal membaca room duo", 502, "DB_READ_FAILED");
  }
  return (data as DuoRoomRow | null) ?? null;
}

export async function uploadDuoRawShot(
  roomId: string,
  submissionId: string,
  participant: "b",
  momentIndex: number,
  bytes: Buffer,
  mime: string,
  ext: string,
) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const path = `${roomId}/${submissionId}/${participant}-${momentIndex}.${ext}`;
  const { error } = await supabase.storage.from("duo-raw").upload(path, bytes, { contentType: mime, upsert: false });
  if (error) {
    console.error("Gagal mengunggah foto duo:", error.message);
    throw new AppError("Gagal mengunggah foto", 502, "RAW_UPLOAD_FAILED");
  }
  return path;
}

/** Klaim room + insert semua shot guest dalam satu transaksi RPC. */
export async function submitDuoShotsTransaction(
  code: string,
  submissionId: string,
  paths: string[],
): Promise<SubmitDuoShotsOutcome> {
  const supabase = requireSupabase(getSupabaseAdmin());
  try {
    const { data, error, status } = await supabase.rpc("submit_duo_shots", {
      p_code: code,
      p_submission_id: submissionId,
      p_paths: paths,
    });

    if (error) {
      const codeValue = (error as { code?: string }).code ?? "";
      console.error("Gagal menjalankan RPC submit_duo_shots:", error.message, codeValue);
      if (status >= 500 || status === 0 || !codeValue) {
        return { outcome: "ambiguous" };
      }
      return { outcome: "rolled_back" };
    }

    const row = Array.isArray(data) ? (data[0] as { claimed?: unknown; room_id?: unknown } | undefined) : undefined;
    if (!row || typeof row.claimed !== "boolean") {
      return { outcome: "ambiguous" };
    }
    if (row.claimed) {
      return { outcome: "claimed", roomId: typeof row.room_id === "string" ? row.room_id : "" };
    }
    return { outcome: "unclaimed" };
  } catch (error) {
    console.error(
      "Gagal memanggil RPC submit_duo_shots:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { outcome: "ambiguous" };
  }
}

export async function findDuoShots(roomId: string): Promise<DuoShotRow[]> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_shots")
    .select("*")
    .eq("room_id", roomId)
    .order("shot_index", { ascending: true });
  if (error) throw new AppError("Gagal membaca jepretan room", 502, "DB_READ_FAILED");
  return (data as DuoShotRow[]) ?? [];
}

export async function findDuoGuestShots(roomId: string, submissionId: string): Promise<DuoShotRow[]> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_shots")
    .select("*")
    .eq("room_id", roomId)
    .eq("participant", "b")
    .eq("submission_id", submissionId)
    .order("shot_index", { ascending: true });
  if (error) throw new AppError("Gagal membaca jepretan room", 502, "DB_READ_FAILED");
  return (data as DuoShotRow[]) ?? [];
}

export async function createSignedRawUrls(paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase.storage.from("duo-raw").createSignedUrls(paths, 60 * 30);
  if (error || !data) throw new AppError("Gagal menyiapkan akses foto sementara", 502, "SIGN_FAILED");
  const byPath = new Map(data.map((item) => [item.path, item.signedUrl]));
  return paths.map((path) => byPath.get(path) ?? "");
}

/** True jika Storage sukses atau path sudah tidak ada; false untuk error lain. */
export async function removeDuoRawPaths(paths: string[]): Promise<boolean> {
  if (paths.length === 0) return true;
  const supabase = requireSupabase(getSupabaseAdmin());
  try {
    const { error } = await supabase.storage.from("duo-raw").remove(paths);
    if (!error || isStorageObjectMissingError(error)) return true;
    console.error("Gagal membersihkan foto raw duo:", error.message);
    return false;
  } catch (error) {
    console.error(
      "Gagal membersihkan foto raw duo:",
      error instanceof Error ? error.message : "unknown error",
    );
    return false;
  }
}

export async function deleteDuoShotsForRoom(roomId: string): Promise<boolean> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.from("duo_shots").delete().eq("room_id", roomId);
  if (error) {
    console.error("Gagal menghapus metadata shot duo:", error.message);
    return false;
  }
  return true;
}

export async function deleteDuoShotsForSubmission(submissionId: string): Promise<boolean> {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase.from("duo_shots").delete().eq("submission_id", submissionId);
  if (error) {
    console.error("Gagal menghapus metadata shot submission:", error.message);
    return false;
  }
  return true;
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
    .in("status", ["waiting", "submitted", "complete"])
    .lt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true })
    .limit(limit);

  if (error) {
    console.error("Gagal mencari room kedaluwarsa:", error.message);
    throw new AppError("Gagal mencari room kedaluwarsa", 502, "DB_READ_FAILED");
  }
  return (data as DuoRoomRow[]) ?? [];
}

export async function markRoomExpired(roomId: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { error } = await supabase
    .from("duo_rooms")
    .update({ status: "expired" })
    .eq("id", roomId)
    .in("status", ["waiting", "submitted", "complete"]);
  if (error) console.error("Gagal menandai room expired:", error.message);
}

export async function markRoomComplete(code: string) {
  const supabase = requireSupabase(getSupabaseAdmin());
  const { data, error } = await supabase
    .from("duo_rooms")
    .update({ status: "complete" })
    .eq("code", code)
    .eq("status", "submitted")
    .gt("expires_at", new Date().toISOString())
    .select("*")
    .maybeSingle();

  if (error) {
    console.error("Gagal menyelesaikan room duo:", error.message);
    return null;
  }
  return (data as DuoRoomRow | null) ?? null;
}
