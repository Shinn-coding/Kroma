import { AppError } from "@/lib/http";

/** Batas multipart unggahan publik; tetap di bawah batas body Vercel 4,5 MB. */
export const PUBLIC_UPLOAD_BODY_LIMIT = 4_200_000;
export const ROOM_JSON_BODY_LIMIT = 4 * 1024;
export const ROOM_FORM_BODY_LIMIT = 8 * 1024;
export const ADMIN_LOGIN_BODY_LIMIT = 4 * 1024;

function payloadTooLarge() {
  return new AppError("Body permintaan terlalu besar", 413, "PAYLOAD_TOO_LARGE");
}

export async function readLimitedRequestBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      if (request.body) {
        try {
          await request.body.cancel();
        } catch {
          // Body mungkin sudah terkunci atau tidak bisa dibatalkan.
        }
      }
      throw payloadTooLarge();
    }
  }

  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Pembatalan stream gagal; tetap lepas lock di finally.
        }
        throw payloadTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function baseContentType(request: Request): string {
  return (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
}

export async function parseLimitedJson(request: Request, maxBytes: number): Promise<unknown> {
  if (baseContentType(request) !== "application/json") {
    throw new AppError("Content-Type harus application/json", 415, "UNSUPPORTED_MEDIA_TYPE");
  }
  const bytes = await readLimitedRequestBody(request, maxBytes);
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new AppError("Format JSON tidak valid", 400, "INVALID_JSON");
  }
}

export async function parseLimitedFormData(
  request: Request,
  maxBytes: number,
  allowedTypes: readonly string[] = ["multipart/form-data", "application/x-www-form-urlencoded"],
): Promise<FormData> {
  const contentType = request.headers.get("content-type") ?? "";
  const mime = contentType.split(";")[0].trim().toLowerCase();
  if (!mime || !allowedTypes.includes(mime)) {
    throw new AppError("Content-Type permintaan tidak didukung", 415, "UNSUPPORTED_MEDIA_TYPE");
  }
  if (mime === "multipart/form-data" && !/boundary=/i.test(contentType)) {
    throw new AppError("Format multipart tidak valid", 400, "INVALID_FORM");
  }

  const bytes = await readLimitedRequestBody(request, maxBytes);
  try {
    const copy = new Uint8Array(bytes);
    return await new Response(copy.buffer, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new AppError("Format request tidak valid", 400, "INVALID_FORM");
  }
}

export function parseLimitedMultipartFormData(request: Request, maxBytes: number): Promise<FormData> {
  return parseLimitedFormData(request, maxBytes, ["multipart/form-data"]);
}
