import { describe, expect, it } from "vitest";
import {
  assertWithinMultipartLimit,
  compressCanvasToBudget,
  compressImagesForMultipart,
  encodeCanvasWithFallback,
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_TOTAL_BYTES,
  MULTIPART_OVERHEAD_BYTES,
  multipartTotalWithOverhead,
  perFileUploadBudget,
  uploadExtension,
} from "@/lib/client-compress";

function sizedBlob(size: number, type = "image/webp"): Blob {
  return { size, type } as Blob;
}

function fakeCanvas(handler: (type?: string, quality?: number) => Blob | null) {
  const calls: Array<{ type?: string; quality?: number }> = [];
  const canvas = {
    toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number) {
      calls.push({ type, quality });
      callback(handler(type, quality));
    },
  };
  return { canvas, calls };
}

describe("kompresi client", () => {
  it("menghitung budget per file agar total multipart <= 4 MB untuk 12 shot", () => {
    expect(perFileUploadBudget(1)).toBe(MAX_UPLOAD_FILE_BYTES);
    expect(perFileUploadBudget(0)).toBe(MAX_UPLOAD_FILE_BYTES);
    const budget = perFileUploadBudget(12);
    expect(budget * 12 + MULTIPART_OVERHEAD_BYTES).toBeLessThanOrEqual(MAX_UPLOAD_TOTAL_BYTES);
    expect(multipartTotalWithOverhead(Array.from({ length: 12 }, () => sizedBlob(budget)))).toBeLessThanOrEqual(
      MAX_UPLOAD_TOTAL_BYTES,
    );
  });

  it("menolak total multipart di atas batas", () => {
    expect(() => assertWithinMultipartLimit([sizedBlob(MAX_UPLOAD_FILE_BYTES)])).not.toThrow();
    expect(() =>
      assertWithinMultipartLimit([sizedBlob(MAX_UPLOAD_FILE_BYTES), sizedBlob(1)]),
    ).toThrow("Total ukuran foto melebihi batas unggah");
  });

  it("memakai WebP hanya jika blob bertipe image/webp, lalu fallback JPEG", async () => {
    const webp = fakeCanvas((type) => new Blob(["w"], { type: type ?? "text/plain" }));
    const webpResult = await encodeCanvasWithFallback(webp.canvas, 0.82);
    expect(webpResult.type).toBe("image/webp");
    expect(webp.calls.map((call) => call.type)).toEqual(["image/webp"]);

    const fallback = fakeCanvas((type) =>
      type === "image/webp" ? new Blob(["p"], { type: "image/png" }) : new Blob(["j"], { type: "image/jpeg" }),
    );
    const jpegResult = await encodeCanvasWithFallback(fallback.canvas, 0.68);
    expect(jpegResult.type).toBe("image/jpeg");
    expect(fallback.calls.map((call) => call.type)).toEqual(["image/webp", "image/jpeg"]);
    expect(fallback.calls[0]?.quality).toBe(0.68);
  });

  it("melempar error jika WebP dan JPEG sama-sama gagal atau bertipe salah", async () => {
    const empty = fakeCanvas(() => null);
    await expect(encodeCanvasWithFallback(empty.canvas, 0.82)).rejects.toThrow(
      "Gagal membuat file gambar. Coba lagi",
    );

    const wrong = fakeCanvas(() => new Blob(["x"], { type: "image/png" }));
    await expect(encodeCanvasWithFallback(wrong.canvas, 0.82)).rejects.toThrow(
      "Gagal membuat file gambar. Coba lagi",
    );
  });

  it("menurunkan kualitas bertahap sampai ukuran di bawah budget", async () => {
    const source = {
      width: 100,
      height: 100,
      toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number) {
        const size = (quality ?? 1) > 0.5 ? 20 : 8;
        callback(new Blob([new Uint8Array(size)], { type: type === "image/webp" ? "image/webp" : "image/jpeg" }));
      },
    } as unknown as HTMLCanvasElement;

    const result = await compressCanvasToBudget(source, 10);
    expect(result.size).toBe(8);
    expect(result.type).toBe("image/webp");
  });

  it("memetakan ekstensi file dan menolak daftar kosong atau lebih dari 12", async () => {
    expect(uploadExtension(new Blob(["a"], { type: "image/webp" }))).toBe("webp");
    expect(uploadExtension(new Blob(["a"], { type: "image/jpeg" }))).toBe("jpg");
    await expect(compressImagesForMultipart([])).rejects.toThrow("Tidak ada foto untuk diunggah");
    await expect(compressImagesForMultipart(Array.from({ length: 13 }, () => sizedBlob(1)))).rejects.toThrow(
      "Maksimal 12 foto untuk sekali unggah",
    );
  });
});
