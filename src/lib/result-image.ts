import sharp from "sharp";
import { AppError } from "@/lib/http";

export const MAX_RESULT_INPUT_PIXELS = 25_000_000;

export interface ReencodedResultImage {
  bytes: Buffer;
  contentType: "image/webp";
  extension: "webp";
}

export async function reencodeResultImage(bytes: Uint8Array): Promise<ReencodedResultImage> {
  try {
    const output = await sharp(bytes, {
      limitInputPixels: MAX_RESULT_INPUT_PIXELS,
      failOn: "error",
    })
      .rotate()
      .webp({ quality: 82 })
      .toBuffer();

    return { bytes: output, contentType: "image/webp", extension: "webp" };
  } catch {
    throw new AppError("Gambar tidak dapat diproses. Coba foto lain", 400, "INVALID_IMAGE");
  }
}
