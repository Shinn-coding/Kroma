import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_RESULT_INPUT_PIXELS, reencodeResultImage } from "@/lib/result-image";

describe("re-encode gambar hasil", () => {
  it("menggunakan limit 25 juta piksel", () => {
    expect(MAX_RESULT_INPUT_PIXELS).toBe(25_000_000);
  });

  it("mengubah gambar valid menjadi WebP", async () => {
    const input = await sharp({
      create: { width: 4, height: 4, channels: 3, background: { r: 240, g: 100, b: 50 } },
    })
      .png()
      .toBuffer();

    const output = await reencodeResultImage(input);
    expect(output.contentType).toBe("image/webp");
    expect(output.extension).toBe("webp");
    expect(output.bytes.length).toBeGreaterThan(0);
    expect(String.fromCharCode(...output.bytes.subarray(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...output.bytes.subarray(8, 12))).toBe("WEBP");
    const metadata = await sharp(output.bytes).metadata();
    expect(metadata.format).toBe("webp");
  });

  it("menolak data yang bukan gambar valid", async () => {
    await expect(reencodeResultImage(Buffer.from("bukan gambar"))).rejects.toMatchObject({
      status: 400,
      code: "INVALID_IMAGE",
    });
  });
});
