import { AppError } from "@/lib/http";
import { generateOwnerToken, generateRoomCode, hashToken } from "@/lib/ids";
import { ImageValidationError, validateImageFile } from "@/lib/images";
import {
  createDuoRoom,
  createSignedRawUrls,
  deleteDuoRoom,
  deleteDuoShotsForRoom,
  findDuoRoomByCode,
  findDuoShots,
  findExpiredDuoRooms,
  insertDuoShots,
  markRoomComplete,
  markRoomExpired,
  markRoomSubmitted,
  removeDuoRawPaths,
  uploadDuoRawShot,
} from "@/lib/repositories/duo";
import { findActiveTemplate } from "@/lib/repositories/templates";
import { getCaptureCount, isTemplateAvailable } from "@/lib/template-logic";
import type { DuoRoomView, Template } from "@/lib/types";

function assertCode(code: string) {
  if (!/^[A-Z0-9]{8}$/.test(code)) {
    throw new AppError("Kode room tidak valid.", 400, "INVALID_ROOM_CODE");
  }
}

async function assertTemplateForDuo(templateSlug: string): Promise<Template> {
  const template = await findActiveTemplate(templateSlug);
  if (!template) throw new AppError("Template tidak ditemukan.", 404, "TEMPLATE_NOT_FOUND");
  if (!isTemplateAvailable(template, "duo")) {
    throw new AppError("Template ini belum siap untuk mode duo.", 400, "WRONG_TEMPLATE_MODE");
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
  return new Date(room.expires_at).getTime() < Date.now();
}

async function cleanupRoomShots(roomId: string) {
  const shots = await findDuoShots(roomId);
  await removeDuoRawPaths(shots.map((shot) => shot.image_path));
  await deleteDuoShotsForRoom(roomId);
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
  if (!room) throw new AppError("Room duo tidak ditemukan.", 404, "ROOM_NOT_FOUND");

  if (hostToken && (!room.host_token_hash || hashToken(hostToken) !== room.host_token_hash)) {
    throw new AppError("Token host tidak valid.", 403, "HOST_AUTH_FAILED");
  }

  const template = await findActiveTemplate(room.template_slug);
  if (!template) throw new AppError("Template room tidak ditemukan.", 404, "TEMPLATE_NOT_FOUND");
  const counts = captureCounts(template);

  if ((room.status === "waiting" || room.status === "submitted") && isExpired(room)) {
    await cleanupRoomShots(room.id);
    await markRoomExpired(room.id);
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
  if (isHost && room.status === "submitted") {
    const shots = (await findDuoShots(room.id)).filter((shot) => shot.participant === "b");
    const paths = shots.sort((a, b) => a.shot_index - b.shot_index).map((shot) => shot.image_path);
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
  if (!room) throw new AppError("Room duo tidak ditemukan.", 404, "ROOM_NOT_FOUND");
  if (room.status === "expired" || isExpired(room)) {
    if (room.status !== "expired") {
      await cleanupRoomShots(room.id);
      await markRoomExpired(room.id);
    }
    throw new AppError("Room duo sudah kedaluwarsa. Minta pasanganmu membuat room baru.", 410, "ROOM_EXPIRED");
  }
  if (room.status === "submitted") {
    throw new AppError("Foto untuk room ini sudah dikirim.", 409, "ROOM_ALREADY_SUBMITTED");
  }
  if (room.status === "complete") {
    throw new AppError("Room duo sudah selesai.", 409, "ROOM_COMPLETE");
  }

  const template = await findActiveTemplate(room.template_slug);
  if (!template) throw new AppError("Template room tidak ditemukan.", 404, "TEMPLATE_NOT_FOUND");
  if (!isTemplateAvailable(template, "duo")) {
    throw new AppError("Template room tidak lagi mendukung mode duo.", 400, "WRONG_TEMPLATE_MODE");
  }
  const { guestCaptureCount } = captureCounts(template);
  if (files.length !== guestCaptureCount) {
    throw new AppError(`Room ini membutuhkan ${guestCaptureCount} foto dari peserta B.`, 400, "INVALID_SHOT_COUNT");
  }

  const validated = [];
  for (const file of files) validated.push(await validateUpload(file));

  const uploaded: string[] = [];
  try {
    for (let index = 0; index < validated.length; index += 1) {
      const item = validated[index];
      const path = await uploadDuoRawShot(room.id, "b", index, item.bytes, item.mime, item.extension);
      uploaded.push(path);
    }
    await insertDuoShots(
      uploaded.map((path, index) => ({
        room_id: room.id,
        participant: "b" as const,
        shot_index: index,
        image_path: path,
      })),
    );
    const updated = await markRoomSubmitted(code);
    if (!updated) {
      await removeDuoRawPaths(uploaded);
      await deleteDuoShotsForRoom(room.id);
      throw new AppError("Gagal mengirim foto ke room. Coba lagi.", 409, "ROOM_SUBMIT_FAILED");
    }
  } catch (error) {
    if (!(error instanceof AppError && error.code === "ROOM_SUBMIT_FAILED")) {
      await removeDuoRawPaths(uploaded);
      await deleteDuoShotsForRoom(room.id);
    }
    throw error;
  }

  return { code, status: "submitted" as const };
}

/** Host A menandai selesai; foto mentah B langsung dihapus. */
export async function completeDuoRoomByHost(code: string, hostToken: string) {
  assertCode(code);
  if (!hostToken) throw new AppError("Token host tidak valid.", 403, "HOST_AUTH_FAILED");
  const room = await findDuoRoomByCode(code);
  if (!room) throw new AppError("Room duo tidak ditemukan.", 404, "ROOM_NOT_FOUND");
  if (!room.host_token_hash || hashToken(hostToken) !== room.host_token_hash) {
    throw new AppError("Token host tidak valid.", 403, "HOST_AUTH_FAILED");
  }
  if (room.status === "complete") {
    await cleanupRoomShots(room.id).catch((error) => {
      console.error("Gagal membersihkan sisa foto raw room duo yang sudah selesai:", error);
    });
    return { code, status: "complete" as const };
  }
  if (room.status === "expired" || isExpired(room)) {
    await cleanupRoomShots(room.id);
    await markRoomExpired(room.id);
    throw new AppError("Room duo sudah kedaluwarsa.", 410, "ROOM_EXPIRED");
  }

  const updated = await markRoomComplete(code);
  if (!updated) {
    const latest = await findDuoRoomByCode(code);
    if (latest?.status === "complete") return { code, status: "complete" as const };
    throw new AppError("Gagal menyelesaikan room duo. Coba lagi.", 502, "ROOM_COMPLETE_FAILED");
  }
  await cleanupRoomShots(room.id);
  return { code, status: "complete" as const };
}

/** Bersihkan foto mentah room yang lewat 48 jam. */
export async function cleanupExpiredDuoRooms() {
  const rooms = await findExpiredDuoRooms();
  let cleaned = 0;

  for (const room of rooms) {
    await cleanupRoomShots(room.id);
    await markRoomExpired(room.id);
    cleaned += 1;
  }

  return { checked: rooms.length, cleaned };
}

/** Rollback room yang gagal dibuat (tidak umum, disediakan untuk API). */
export async function rollbackDuoRoom(roomId: string) {
  await deleteDuoRoom(roomId);
}
