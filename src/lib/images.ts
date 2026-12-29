/** Batas per-file untuk unggahan publik (foto hasil dan shot duo). */
export const MAX_IMAGE_BYTES = 4_000_000;

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface ValidatedImage {
  bytes: Buffer;
  mime: AllowedImageMime;
  extension: "jpg" | "png" | "webp";
}

export class ImageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageValidationError";
  }
}

export function detectImageMime(bytes: Uint8Array): AllowedImageMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function isFileValue(value: unknown): value is File {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as File).arrayBuffer === "function" &&
    typeof (value as File).size === "number"
  );
}

export async function validateImageFile(file: File): Promise<ValidatedImage> {
  if (file.size <= 0) throw new ImageValidationError("File gambar kosong");
  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageValidationError("Ukuran gambar terlalu besar (maksimal 4 MB)");
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = detectImageMime(bytes);
  if (!mime) {
    throw new ImageValidationError("Format gambar tidak didukung. Gunakan JPG, PNG, atau WebP");
  }

  return {
    bytes,
    mime,
    extension: mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp",
  };
}
