import { applyFilterToPixels, getFilterPreset, type FilterId } from "@/lib/filters";
import type { Template, TemplateMode } from "@/lib/types";

export type ImageSource = HTMLImageElement | ImageBitmap | HTMLCanvasElement;

export interface DuoImageInput {
  a: Array<string | null>;
  b: Array<string | null>;
}

export interface ComposeInput {
  single?: Array<string | null>;
  duo?: DuoImageInput;
  mode?: TemplateMode;
  filter?: FilterId;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (/^https?:\/\//i.test(src)) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Gagal memuat gambar."));
    image.src = src;
  });
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function applySlotRotation(
  ctx: CanvasRenderingContext2D,
  slot: { x: number; y: number; w: number; h: number; rotation?: number },
) {
  const rotation = slot.rotation ?? 0;
  if (!rotation) return;
  const cx = slot.x + slot.w / 2;
  const cy = slot.y + slot.h / 2;
  ctx.translate(cx, cy);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.translate(-cx, -cy);
}

function sourceDimensions(image: ImageSource) {
  const naturalWidth = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const naturalHeight = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  return { naturalWidth, naturalHeight };
}

/** Salin foto ke canvas sementara (cover crop) lalu terapkan filter pixel. */
function buildFilteredPhoto(
  image: ImageSource,
  slot: { w: number; h: number },
  filterId: FilterId,
): HTMLCanvasElement | null {
  const { naturalWidth, naturalHeight } = sourceDimensions(image);
  if (!naturalWidth || !naturalHeight) return null;

  const width = Math.max(1, Math.round(slot.w));
  const height = Math.max(1, Math.round(slot.h));
  const temp = document.createElement("canvas");
  temp.width = width;
  temp.height = height;
  const tempCtx = temp.getContext("2d", { willReadFrequently: true });
  if (!tempCtx) return null;

  const scale = Math.max(width / naturalWidth, height / naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (naturalWidth - sourceWidth) / 2;
  const sourceY = (naturalHeight - sourceHeight) / 2;
  tempCtx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);

  const preset = getFilterPreset(filterId);
  if (preset.id === "asli") return temp;

  try {
    const imageData = tempCtx.getImageData(0, 0, width, height);
    applyFilterToPixels(imageData.data, width, height, filterId);
    tempCtx.putImageData(imageData, 0, 0);
  } catch {
    // Fallback: canvas ter-taint (CORS) atau ImageData tidak tersedia.
    const fallback = document.createElement("canvas");
    fallback.width = width;
    fallback.height = height;
    const fallbackCtx = fallback.getContext("2d");
    if (!fallbackCtx) return temp;
    fallbackCtx.filter = preset.css;
    fallbackCtx.drawImage(temp, 0, 0);
    return fallback;
  }
  return temp;
}

function drawPhoto(
  ctx: CanvasRenderingContext2D,
  image: ImageSource,
  slot: { x: number; y: number; w: number; h: number; rotation?: number; radius: number },
  filterId: FilterId,
) {
  if (!sourceDimensions(image).naturalWidth) return;

  ctx.save();
  applySlotRotation(ctx, slot);
  roundedRectPath(ctx, slot.x, slot.y, slot.w, slot.h, slot.radius);
  ctx.clip();

  if (getFilterPreset(filterId).id === "asli") {
    const { naturalWidth, naturalHeight } = sourceDimensions(image);
    const scale = Math.max(slot.w / naturalWidth, slot.h / naturalHeight);
    const sourceWidth = slot.w / scale;
    const sourceHeight = slot.h / scale;
    const sourceX = (naturalWidth - sourceWidth) / 2;
    const sourceY = (naturalHeight - sourceHeight) / 2;
    ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, slot.x, slot.y, slot.w, slot.h);
  } else {
    const filtered = buildFilteredPhoto(image, slot, filterId);
    if (filtered) ctx.drawImage(filtered, slot.x, slot.y, slot.w, slot.h);
  }

  ctx.restore();
}

/** Tempel layer foto/placeholder ke kanvas utama hanya pada area alpha mask. */
function drawMaskedLayer(
  ctx: CanvasRenderingContext2D,
  layer: ImageSource,
  mask: ImageSource,
  slot: { x: number; y: number; w: number; h: number },
) {
  const width = Math.max(1, Math.round(slot.w));
  const height = Math.max(1, Math.round(slot.h));
  const temp = document.createElement("canvas");
  temp.width = width;
  temp.height = height;
  const tempCtx = temp.getContext("2d");
  if (!tempCtx) return;

  tempCtx.drawImage(layer, 0, 0, width, height);
  tempCtx.globalCompositeOperation = "destination-in";
  tempCtx.drawImage(mask, 0, 0, width, height);
  tempCtx.globalCompositeOperation = "source-over";
  ctx.drawImage(temp, slot.x, slot.y, width, height);
}

function makeEmptySlotLayer(slot: { w: number; h: number }): HTMLCanvasElement | null {
  const width = Math.max(1, Math.round(slot.w));
  const height = Math.max(1, Math.round(slot.h));
  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  const layerCtx = layer.getContext("2d");
  if (!layerCtx) return null;
  layerCtx.fillStyle = "#F0F0F1";
  layerCtx.fillRect(0, 0, width, height);
  return layer;
}

/**
 * Menggambar hasil final di canvas: background -> foto ke tiap slot -> overlay.
 * Filter hanya diterapkan ke foto di dalam slot, bukan bingkai atau overlay.
 */
export async function composeTemplate(template: Template, input: ComposeInput): Promise<HTMLCanvasElement> {
  const mode = input.mode ?? template.mode;
  const filterId = input.filter ?? "asli";

  const canvas = document.createElement("canvas");
  canvas.width = template.canvasWidth;
  canvas.height = template.canvasHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak didukung browser ini.");

  const [background, overlay] = await Promise.all([
    loadImage(template.backgroundPath),
    loadImage(template.overlayPath),
  ]);

  ctx.drawImage(background, 0, 0, template.canvasWidth, template.canvasHeight);

  const cache = new Map<string, HTMLImageElement>();
  const maskCache = new Map<string, HTMLImageElement>();
  await Promise.all(
    template.slots.map(async (slot) => {
      if (!slot.maskPath || maskCache.has(slot.maskPath)) return;
      maskCache.set(slot.maskPath, await loadImage(slot.maskPath));
    }),
  );
  const getSource = async (src: string | null | undefined) => {
    if (!src) return null;
    if (!cache.has(src)) cache.set(src, await loadImage(src));
    return cache.get(src) ?? null;
  };

  for (let index = 0; index < template.slots.length; index += 1) {
    const slot = template.slots[index];
    let src: string | null | undefined;
    if (mode === "single") {
      src = input.single?.[index];
    } else if (slot.owner === "a") {
      src = input.duo?.a[slot.moment];
    } else if (slot.owner === "b") {
      src = input.duo?.b[slot.moment];
    }

    const image = await getSource(src);
    const mask = slot.maskPath ? maskCache.get(slot.maskPath) : null;
    if (mask) {
      if (image) {
        if (sourceDimensions(image).naturalWidth) {
          const layer = buildFilteredPhoto(image, slot, filterId);
          if (layer) drawMaskedLayer(ctx, layer, mask, slot);
        }
      } else {
        const layer = makeEmptySlotLayer(slot);
        if (layer) drawMaskedLayer(ctx, layer, mask, slot);
      }
      continue;
    }

    if (image) {
      drawPhoto(ctx, image, { ...slot, radius: template.radius }, filterId);
    } else {
      ctx.save();
      applySlotRotation(ctx, slot);
      roundedRectPath(ctx, slot.x, slot.y, slot.w, slot.h, template.radius);
      ctx.fillStyle = "#F0F0F1";
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.drawImage(overlay, 0, 0, template.canvasWidth, template.canvasHeight);
  return canvas;
}

export function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Gagal membuat file gambar."))),
      "image/jpeg",
      quality,
    );
  });
}

export async function composeTemplateFile(template: Template, input: ComposeInput): Promise<File> {
  const canvas = await composeTemplate(template, input);
  const blob = await canvasToJpegBlob(canvas);
  return new File([blob], `kroma-${template.slug}.jpg`, { type: "image/jpeg" });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Ambil frame dari elemen video ke Blob JPEG. Mirror untuk kamera depan. */
export function captureVideoFrame(video: HTMLVideoElement, mirror: boolean): Promise<Blob> {
  if (!video.videoWidth || !video.videoHeight) {
    return Promise.reject(new Error("Preview kamera belum siap. Tunggu sebentar lalu coba lagi."));
  }

  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.round(video.videoWidth * scale);
  const height = Math.round(video.videoHeight * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas tidak didukung browser ini."));

  if (mirror) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Gagal mengambil foto."))),
      "image/jpeg",
      0.9,
    );
  });
}
