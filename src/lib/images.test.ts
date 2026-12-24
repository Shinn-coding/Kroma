import { describe, expect, it } from "vitest";
import { detectImageMime, ImageValidationError, validateImageFile } from "@/lib/images";

describe("deteksi tipe gambar", () => {
  it("mengenali JPEG, PNG, dan WebP dari magic bytes", () => {
    expect(detectImageMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      detectImageMime(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])),
    ).toBe("image/png");
    expect(
      detectImageMime(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])),
    ).toBe("image/webp");
  });

  it("menolak data yang bukan gambar", () => {
    expect(detectImageMime(Uint8Array.from([0x3c, 0x73, 0x76, 0x67]))).toBeNull();
    expect(detectImageMime(new Uint8Array())).toBeNull();
  });

  it("memvalidasi File dan menolak file kosong atau format salah", async () => {
    const valid = new File([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00])], "foto.jpg", { type: "image/jpeg" });
    await expect(validateImageFile(valid)).resolves.toMatchObject({ mime: "image/jpeg", extension: "jpg" });

    const empty = new File([], "kosong.jpg", { type: "image/jpeg" });
    await expect(validateImageFile(empty)).rejects.toBeInstanceOf(ImageValidationError);

    const fake = new File(["bukan gambar"], "palsu.jpg", { type: "image/jpeg" });
    await expect(validateImageFile(fake)).rejects.toBeInstanceOf(ImageValidationError);
  });
});
