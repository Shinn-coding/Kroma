import { createHash, randomBytes, randomInt } from "node:crypto";

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Slug acak 12 karakter yang aman untuk URL dan lolos check constraint DB. */
export function generateResultSlug(): string {
  return randomBytes(9).toString("base64url");
}

/** Token rahasia untuk pemilik hasil atau host room (tidak pernah disimpan mentah di DB). */
export function generateOwnerToken(): string {
  return randomBytes(24).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Kode room 8 karakter tanpa karakter ambigu (0/O, 1/I). */
export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < 8; i += 1) {
    code += ROOM_ALPHABET[randomInt(0, ROOM_ALPHABET.length)];
  }
  return code;
}
