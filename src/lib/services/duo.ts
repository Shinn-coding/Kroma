import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/http";
import { generateOwnerToken, generateRoomCode, hashToken } from "@/lib/ids";
import { ImageValidationError, validateImageFile } from "@/lib/images";
import { safeEqual } from "@/lib/secure-compare";
import {
  createDuoRoom,
  createSignedRawUrls,
  deleteDuoRoom,
  deleteDuoShotsForRoom,
  deleteDuoShotsForSubmission,
  findDuoGuestShots,
  findDuoRoomByCode,
  findDuoShots,
  findExpiredDuoRooms,
  markRoomComplete,
  markRoomExpired,
  removeDuoRawPaths,
  submitDuoShotsTransaction,
  uploadDuoRawShot,
} from "@/lib/repositories/duo";
import { findActiveTemplate } from "@/lib/repositories/templates";
import { getCaptureCount, isTemplateAvailable } from "@/lib/template-logic";
import type { DuoRoomView, Template } from "@/lib/types";

function assertCode(code: string) {
  if (!/^[A-Z0-9]{8}$/.test(code)) {
    throw new AppError("Kode room tidak valid", 400, "INVALID_ROOM_CODE");
  }
}

async function assertTemplateForDuo(templateSlug: string): Promise<Template> {
  const template = await findActiveTemplate(templateSlug);
  if (!template) throw new AppError("Template tidak ditemukan", 404, "TEMPLATE_NOT_FOUND");
  if (!isTemplateAvailable(template, "duo")) {
    throw new AppError("Template ini belum siap untuk mode duo", 400, "WRONG_TEMPLATE_MODE");
  }
  return template;
}

async function validateUpload(file: File) {
  try {
    return await validateImageFile(file);
  } catch (error) {
    if (error instanceof ImageValidationError) throw new AppError(error.message, 400, "INVALID_IMAGE");
    throw error;
  }
}

function captureCounts(template: Template) {
  return {
    hostCaptureCount: getCaptureCount(template, "duo", "a"),
    guestCaptureCount: getCaptureCount(template, "duo", "b"),
  };
}

function isExpired(room: { expires_at: string }) {
  return new Date(room.expires_at).getTime() <= Date.now();
}

function matchesTokenHash(token: string, hash: string | null): boolean {
  if (!token || !hash) return false;
  return safeEqual(hash, hashToken(token));
}

/** Hapus semua shot room (host maupun guest) lalu metadata setelah Storage sukses. */
async function cleanupRoomShots(roomId: string): Promise<boolean> {
  const shots = await findDuoShots(roomId);
  const removed = await removeDuoRawPaths(shots.map((shot) => shot.image_path));
  if (!removed) return false;
  return deleteDuoShotsForRoom(roomId);
}

/** Rollback khusus submission yang gagal/race loser; bukan untuk room selesai. */
async function cleanupFailedSubmission(submissionId: string, uploadedPaths: string[]): Promise<void> {
  const removed = await removeDuoRawPaths(uploadedPaths);
  if (!removed) return;
  await deleteDuoShotsForSubmission(submissionId);
}

/** Peserta A membuat room. Jepretan A tetap di perangkatnya, tidak diunggah. */
export async function createDuoRoomFromTemplate(templateSlug: string) {
  const template = await assertTemplateForDuo(templateSlug);
  const code = generateRoomCode();
  const hostToken = generateOwnerToken();
  const room = await createDuoRoom(code, template.slug, hashToken(hostToken));
  const counts = captureCounts(template);
  return { code: room.code, template, hostToken, expiresAt: room.expires_at, ...counts };
}

/**
 * Tampilan room. Signed URL foto B hanya diberikan bila peminta membawa token host.
 */
export async function getDuoRoomView(code: string, hostToken?: string): Promise<DuoRoomView> {
  assertCode(code);
  const room = await findDuoRoomByCode(code);
  if (!room) throw new AppError("Room duo tidak ditemukan", 404, "ROOM_NOT_FOUND");

  if (hostToken && !matchesTokenHash(hostToken, room.host_token_hash)) {
    throw new AppError("Token host tidak valid", 403, "HOST_AUTH_FAILED");
  }

  const template = await findActiveTemplate(room.template_slug);
  if (!template) throw new AppError("Template room tidak ditemukan", 404, "TEMPLATE_NOT_FOUND");
  const counts = captureCounts(template);

  if ((room.status === "waiting" || room.status === "submitted") && isExpired(room)) {
    const cleaned = await cleanupRoomShots(room.id);
    if (cleaned) await markRoomExpired(room.id);
    return {
      code: room.code,
      status: "expired",
      template,
      expiresAt: room.expires_at,
      ...counts,
    };
  }

  const isHost = Boolean(hostToken);
  let guestShots: string[] | undefined;
  if (isHost && room.status === "submitted" && room.guest_submission_id) {
    const shots = await findDuoGuestShots(room.id, room.guest_submission_id);
    const paths = shots.map((shot) => shot.image_path);
    guestShots = await createSignedRawUrls(paths);
  }

  return {
    code: room.code,
    status: room.status,
    template,
    expiresAt: room.expires_at,
    ...counts,
    ...(guestShots ? { guestShots } : {}),
  };
}

/** Peserta B mengunggah jepretannya ke room; hasil akhir tetap disusun di perangkat A. */
export async function submitGuestShots(code: string, files: File[]) {
  assertCode(code);
  const room = await findDuoRoomByCode(code);
  if (!room) throw new AppError("Room duo tidak ditemukan", 404, "ROOM_NOT_FOUND");
  if (room.status === "expired" || isExpired(room)) {
    if (room.status !== "expired") {
      const cleaned = await cleanupRoomShots(room.id);
      if (cleaned) await markRoomExpired(room.id);
    }
    throw new AppError("Room duo sudah kedaluwarsa. Minta pasanganmu membuat room baru", 410, "ROOM_EXPIRED");
  }
  if (room.status === "submitted") {
    throw new AppError("Foto untuk room ini sudah dikirim", 409, "ROOM_ALREADY_SUBMITTED");
  }
  if (room.status === "complete") {
    throw new AppError("Room duo sudah selesai", 409, "ROOM_COMPLETE");
  }

  const template = await findActiveTemplate(room.template_slug);
  if (!template) throw new AppError("Template room tidak ditemukan", 404, "TEMPLATE_NOT_FOUND");
  if (!isTemplateAvailable(template, "duo")) {
    throw new AppError("Template room tidak lagi mendukung mode duo", 400, "WRONG_TEMPLATE_MODE");
  }
  const { guestCaptureCount } = captureCounts(template);
  if (files.length !== guestCaptureCount) {
    throw new AppError(`Room ini membutuhkan ${guestCaptureCount} foto dari peserta B`, 400, "INVALID_SHOT_COUNT");
  }

  const validated = [];
  for (const file of files) validated.push(await validateUpload(file));

  const submissionId = randomUUID();
  const uploaded: string[] = [];
  try {
    for (let index = 0; index < validated.length; index += 1) {
      const item = validated[index];
      const path = await uploadDuoRawShot(room.id, submissionId, "b", index, item.bytes, item.mime, item.extension);
      uploaded.push(path);
    }
  } catch (error) {
    await cleanupFailedSubmission(submissionId, uploaded);
    throw error;
  }

  const result = await submitDuoShotsTransaction(code, submissionId, uploaded);
  if (result.outcome === "claimed") {
    return { code, status: "submitted" as const };
  }
  if (result.outcome === "unclaimed") {
    await cleanupFailedSubmission(submissionId, uploaded);
    throw new AppError("Foto untuk room ini sudah dikirim atau room sudah tidak tersedia", 409, "ROOM_ALREADY_SUBMITTED");
  }
  if (result.outcome === "rolled_back") {
    await cleanupFailedSubmission(submissionId, uploaded);
    throw new AppError("Gagal menyimpan data jepretan. Coba lagi", 502, "SHOT_INSERT_FAILED");
  }

  // Error jaringan/5xx ambigu: jangan hapus path karena transaksi mungkin sudah commit.
  throw new AppError("Status pengiriman foto belum pasti. Muat ulang room untuk memeriksa", 502, "ROOM_SUBMIT_UNCERTAIN");
}

/** Host A menandai selesai; semua foto mentah room langsung dihapus. */
export async function completeDuoRoomByHost(code: string, hostToken: string) {
  assertCode(code);
  if (!hostToken) throw new AppError("Token host tidak valid", 403, "HOST_AUTH_FAILED");
  const room = await findDuoRoomByCode(code);
  if (!room) throw new AppError("Room duo tidak ditemukan", 404, "ROOM_NOT_FOUND");
  if (!matchesTokenHash(hostToken, room.host_token_hash)) {
    throw new AppError("Token host tidak valid", 403, "HOST_AUTH_FAILED");
  }

  if (room.status === "complete") {
    const cleaned = await cleanupRoomShots(room.id);
    if (!cleaned) {
      throw new AppError("Gagal membersihkan foto room. Coba lagi", 502, "ROOM_CLEANUP_FAILED");
    }
    return { code, status: "complete" as const };
  }
  if (room.status === "expired" || isExpired(room)) {
    if (room.status !== "expired") {
      const cleaned = await cleanupRoomShots(room.id);
      if (cleaned) await markRoomExpired(room.id);
    }
    throw new AppError("Room duo sudah kedaluwarsa", 410, "ROOM_EXPIRED");
  }
  if (room.status === "waiting") {
    throw new AppError("Peserta B belum mengirim foto ke room ini", 409, "ROOM_NOT_SUBMITTED");
  }

  const updated = await markRoomComplete(code);
  if (!updated) {
    const latest = await findDuoRoomByCode(code);
    if (latest?.status === "complete") {
      const cleaned = await cleanupRoomShots(latest.id);
      if (!cleaned) {
        throw new AppError("Gagal membersihkan foto room. Coba lagi", 502, "ROOM_CLEANUP_FAILED");
      }
      return { code, status: "complete" as const };
    }
    if (latest && (latest.status === "expired" || isExpired(latest))) {
      const cleaned = await cleanupRoomShots(latest.id);
      if (cleaned && latest.status !== "expired") await markRoomExpired(latest.id);
      throw new AppError("Room duo sudah kedaluwarsa", 410, "ROOM_EXPIRED");
    }
    throw new AppError("Gagal menyelesaikan room duo. Coba lagi", 502, "ROOM_COMPLETE_FAILED");
  }

  const cleaned = await cleanupRoomShots(room.id);
  if (!cleaned) {
    throw new AppError("Gagal membersihkan foto room. Coba lagi", 502, "ROOM_CLEANUP_FAILED");
  }
  return { code, status: "complete" as const };
}

/** Bersihkan foto mentah room yang lewat 48 jam. */
export async function cleanupExpiredDuoRooms() {
  const rooms = await findExpiredDuoRooms();
  let cleaned = 0;

  for (const room of rooms) {
    const success = await cleanupRoomShots(room.id);
    if (!success) continue;
    await markRoomExpired(room.id);
    cleaned += 1;
  }

  return { checked: rooms.length, cleaned };
}

/** Rollback room yang gagal dibuat (tidak umum, disediakan untuk API). */
export async function rollbackDuoRoom(roomId: string) {
  await deleteDuoRoom(roomId);
}
