export const MAX_UPLOAD_TOTAL_BYTES = 4_000_000;
/** Ruang aman untuk boundary, header multipart, dan field form. */
export const MULTIPART_OVERHEAD_BYTES = 16_384;
export const MAX_UPLOAD_FILE_BYTES = MAX_UPLOAD_TOTAL_BYTES - MULTIPART_OVERHEAD_BYTES;

export type UploadImageType = "image/webp" | "image/jpeg";
export type UploadImageBlob = Blob & { type: UploadImageType };

interface CanvasLike {
  width: number;
  height: number;
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

const QUALITY_STEPS = [0.82, 0.68, 0.54, 0.4, 0.28, 0.18];
const SCALE_STEPS = [1, 0.85, 0.7, 0.55, 0.4, 0.3, 0.22, 0.15];

function canvasToBlob(canvas: Pick<CanvasLike, "toBlob">, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Coba WebP hanya jika canvas benar-benar menghasilkan blob image/webp.
 * Browser yang tidak mendukung WebP bisa mengembalikan PNG/null; baru it fallback ke JPEG
 * dengan pengecekan blob.type === "image/jpeg". Jika keduanya gagal, lempar error.
 */
export async function encodeCanvasWithFallback(
  canvas: Pick<CanvasLike, "toBlob">,
  quality: number,
): Promise<UploadImageBlob> {
  const webp = await canvasToBlob(canvas, "image/webp", quality);
  if (webp && webp.type === "image/webp") return webp as UploadImageBlob;

  const jpeg = await canvasToBlob(canvas, "image/jpeg", quality);
  if (jpeg && jpeg.type === "image/jpeg") return jpeg as UploadImageBlob;

  throw new Error("Gagal membuat file gambar. Coba lagi");
}

export function perFileUploadBudget(fileCount: number): number {
  const count = Math.max(1, Math.min(12, Math.floor(fileCount)));
  return Math.floor(MAX_UPLOAD_FILE_BYTES / count);
}

export function multipartTotalWithOverhead(blobs: readonly Blob[]): number {
  return blobs.reduce((total, blob) => total + blob.size, 0) + MULTIPART_OVERHEAD_BYTES;
}

export function assertWithinMultipartLimit(blobs: readonly Blob[]): void {
  if (multipartTotalWithOverhead(blobs) > MAX_UPLOAD_TOTAL_BYTES) {
    throw new Error("Total ukuran foto melebihi batas unggah");
  }
}

export function uploadExtension(blob: Blob): "webp" | "jpg" {
  return blob.type === "image/webp" ? "webp" : "jpg";
}

function scaleCanvas(source: HTMLCanvasElement, scale: number): HTMLCanvasElement {
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas tidak didukung browser ini");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

export async function compressCanvasToBudget(
  source: HTMLCanvasElement,
  maxBytes: number,
): Promise<UploadImageBlob> {
  for (const scale of SCALE_STEPS) {
    // Selalu skala dari kanvas asli agar kualitas tidak turun berlapis.
    const canvas = scale === 1 ? source : scaleCanvas(source, scale);
    for (const quality of QUALITY_STEPS) {
      const blob = await encodeCanvasWithFallback(canvas, quality);
      if (blob.size <= maxBytes) return blob;
    }
  }
  throw new Error("Foto terlalu besar untuk dikirim. Coba ambil ulang foto");
}

function loadBlobAsImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gagal membaca foto"));
    };
    image.src = url;
  });
}

export async function compressImageBlobToBudget(blob: Blob, maxBytes: number): Promise<UploadImageBlob> {
  const image = await loadBlobAsImage(blob);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error("Gagal membaca foto");

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas tidak didukung browser ini");
  context.drawImage(image, 0, 0, width, height);
  return compressCanvasToBudget(canvas, maxBytes);
}

export async function compressImagesForMultipart(blobs: readonly Blob[]): Promise<UploadImageBlob[]> {
  if (blobs.length === 0) throw new Error("Tidak ada foto untuk diunggah");
  if (blobs.length > 12) throw new Error("Maksimal 12 foto untuk sekali unggah");
  const budget = perFileUploadBudget(blobs.length);
  const compressed: UploadImageBlob[] = [];
  for (const blob of blobs) {
    compressed.push(await compressImageBlobToBudget(blob, budget));
  }
  assertWithinMultipartLimit(compressed);
  return compressed;
}
