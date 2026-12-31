import sharp, { type OverlayOptions } from "sharp";
import type { TemplateCompatibility, TemplateSlot } from "@/lib/types";

export const PLACEHOLDER_RGB = 205;
export const PLACEHOLDER_TOLERANCE = 8;
export const MIN_PLACEHOLDER_AREA = 20_000;
const MASK_DILATE_PX = 1;
const MAX_INPUT_PIXELS = 50_000_000;

export type MaskMode = "placeholder" | "slot" | null;

export interface ImageInfo {
  width: number;
  height: number;
  format: string;
}

export interface PlaceholderComponent {
  bbox: { x: number; y: number; w: number; h: number };
  centerX: number;
  centerY: number;
  area: number;
  points: Int32Array;
  imageWidth: number;
  imageHeight: number;
  imageChannels: number;
}

export interface BuildTemplateInput {
  source: Buffer;
  nativeWidth: number;
  nativeHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  radius: number;
  compatibility: TemplateCompatibility;
  slots: TemplateSlot[];
  maskMode: MaskMode;
}

export interface BuiltTemplateAssets {
  background: Buffer;
  overlay: Buffer;
  thumbnail: Buffer;
  masks: Record<string, Buffer>;
  placeholderCount: number;
  emptyPlaceholderCount: number;
}

export class TemplateBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateBuildError";
  }
}

const PALETTES = {
  single: { fill: "#ECECEC", border: "#CFCFCF" },
  a: { fill: "#F1F1F1", border: "#D6D6D6" },
  b: { fill: "#E3E3E3", border: "#C6C6C6" },
} as const;

function hexRgb(value: string): [number, number, number] {
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ];
}

export async function inspectImage(source: Buffer): Promise<ImageInfo> {
  const metadata = await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  if (!metadata.width || !metadata.height || !metadata.format) {
    throw new TemplateBuildError("Gambar tidak memiliki ukuran yang valid");
  }
  return { width: metadata.width, height: metadata.height, format: metadata.format };
}

/** Normalisasi orientasi EXIF + batasi ukuran agar aman diproses di serverless. */
export async function normalizeSourceImage(
  source: Buffer,
  mime: "image/jpeg" | "image/png" | "image/webp",
  maxEdge = 2000,
): Promise<{ buffer: Buffer; mime: "image/jpeg" | "image/png" | "image/webp"; width: number; height: number }> {
  let pipeline = sharp(source, { limitInputPixels: MAX_INPUT_PIXELS }).rotate().resize({
    width: maxEdge,
    height: maxEdge,
    fit: "inside",
    withoutEnlargement: true,
  });

  if (mime === "image/jpeg") pipeline = pipeline.jpeg({ quality: 92, mozjpeg: true });
  else if (mime === "image/png") pipeline = pipeline.png({ compressionLevel: 8 });
  else pipeline = pipeline.webp({ quality: 92 });

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return {
    buffer: data,
    mime,
    width: info.width,
    height: info.height,
  };
}

async function readRgb(source: Buffer): Promise<{ data: Buffer; width: number; height: number; channels: number }> {
  const { data, info } = await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

function isPlaceholderPixel(data: Buffer, offset: number): boolean {
  const r = data[offset];
  const g = data[offset + 1];
  const b = data[offset + 2];
  return (
    Math.abs(r - PLACEHOLDER_RGB) <= PLACEHOLDER_TOLERANCE &&
    Math.abs(g - PLACEHOLDER_RGB) <= PLACEHOLDER_TOLERANCE &&
    Math.abs(b - PLACEHOLDER_RGB) <= PLACEHOLDER_TOLERANCE
  );
}

/**
 * Cari komponen terhubung area placeholder abu-abu seragam (RGB 205 ± 8).
 * Implementasi setara `grey_components` di scripts/build-template-assets.py.
 */
export function detectPlaceholderComponentsFromRgb(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): PlaceholderComponent[] {
  const total = width * height;
  const candidates = new Uint8Array(total);
  for (let i = 0, offset = 0; i < total; i += 1, offset += channels) {
    if (isPlaceholderPixel(data, offset)) candidates[i] = 1;
  }

  const visited = new Uint8Array(total);
  const stack = new Int32Array(total);
  const components: PlaceholderComponent[] = [];

  for (let start = 0; start < total; start += 1) {
    if (!candidates[start] || visited[start]) continue;

    let stackTop = 0;
    stack[stackTop++] = start;
    visited[start] = 1;
    const points: number[] = [];
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let sumX = 0;
    let sumY = 0;

    while (stackTop > 0) {
      const index = stack[--stackTop];
      points.push(index);
      const y = Math.floor(index / width);
      const x = index - y * width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      sumX += x;
      sumY += y;

      if (y > 0) {
        const next = index - width;
        if (candidates[next] && !visited[next]) {
          visited[next] = 1;
          stack[stackTop++] = next;
        }
      }
      if (y + 1 < height) {
        const next = index + width;
        if (candidates[next] && !visited[next]) {
          visited[next] = 1;
          stack[stackTop++] = next;
        }
      }
      if (x > 0) {
        const next = index - 1;
        if (candidates[next] && !visited[next]) {
          visited[next] = 1;
          stack[stackTop++] = next;
        }
      }
      if (x + 1 < width) {
        const next = index + 1;
        if (candidates[next] && !visited[next]) {
          visited[next] = 1;
          stack[stackTop++] = next;
        }
      }
    }

    if (points.length >= MIN_PLACEHOLDER_AREA) {
      components.push({
        bbox: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
        centerX: sumX / points.length,
        centerY: sumY / points.length,
        area: points.length,
        points: Int32Array.from(points),
        imageWidth: width,
        imageHeight: height,
        imageChannels: channels,
      });
    }
  }

  components.sort((a, b) => a.bbox.y - b.bbox.y || a.bbox.x - b.bbox.x);
  return components;
}

export async function detectPlaceholderComponents(source: Buffer): Promise<PlaceholderComponent[]> {
  const rgb = await readRgb(source);
  return detectPlaceholderComponentsFromRgb(rgb.data, rgb.width, rgb.height, rgb.channels);
}

function fillHolesAndDilate(component: PlaceholderComponent, dilate: number) {
  const { bbox } = component;
  const imgW = component.imageWidth;
  const imgH = component.imageHeight;
  const x0 = bbox.x;
  const y0 = bbox.y;
  const x1 = bbox.x + bbox.w - 1;
  const y1 = bbox.y + bbox.h - 1;
  const left = Math.max(0, x0 - dilate);
  const top = Math.max(0, y0 - dilate);
  const right = Math.min(imgW - 1, x1 + dilate);
  const bottom = Math.min(imgH - 1, y1 + dilate);
  const width = right - left + 1;
  const height = bottom - top + 1;
  const sub = new Uint8Array(width * height);

  for (let i = 0; i < component.points.length; i += 1) {
    const index = component.points[i];
    const y = Math.floor(index / imgW);
    const x = index - y * imgW;
    sub[(y - top) * width + (x - left)] = 1;
  }

  const outside = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const enqueue = (y: number, x: number) => {
    const index = y * width + x;
    if (!sub[index] && !outside[index]) {
      outside[index] = 1;
      queue[tail++] = index;
    }
  };

  for (let x = 0; x < width; x += 1) {
    enqueue(0, x);
    enqueue(height - 1, x);
  }
  for (let y = 0; y < height; y += 1) {
    enqueue(y, 0);
    enqueue(y, width - 1);
  }

  while (head < tail) {
    const index = queue[head++];
    const y = Math.floor(index / width);
    const x = index - y * width;
    if (y > 0) enqueue(y - 1, x);
    if (y + 1 < height) enqueue(y + 1, x);
    if (x > 0) enqueue(y, x - 1);
    if (x + 1 < width) enqueue(y, x + 1);
  }

  let filled = new Uint8Array(width * height);
  for (let i = 0; i < filled.length; i += 1) filled[i] = outside[i] ? 0 : 1;

  for (let pass = 0; pass < dilate; pass += 1) {
    const grown = filled.slice();
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x;
        if (filled[index]) continue;
        if (
          (y > 0 && filled[index - width]) ||
          (y + 1 < height && filled[index + width]) ||
          (x > 0 && filled[index - 1]) ||
          (x + 1 < width && filled[index + 1])
        ) {
          grown[index] = 1;
        }
      }
    }
    filled = grown;
  }

  return { filled, width, height };
}

async function grayscaleToMaskPng(gray: Buffer, width: number, height: number): Promise<Buffer> {
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const alpha = gray[i];
    const offset = i * 4;
    rgba[offset] = 255;
    rgba[offset + 1] = 255;
    rgba[offset + 2] = 255;
    rgba[offset + 3] = alpha;
  }
  return sharp(rgba, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function buildPlaceholderMasks(
  slots: TemplateSlot[],
  components: PlaceholderComponent[],
  canvasWidth: number,
  canvasHeight: number,
  nativeWidth: number,
  nativeHeight: number,
): Promise<Record<string, Buffer>> {
  if (components.length !== slots.length) {
    throw new TemplateBuildError(
      `Jumlah area placeholder abu-abu (${components.length}) harus sama dengan jumlah slot (${slots.length})`,
    );
  }

  const sx = canvasWidth / nativeWidth;
  const sy = canvasHeight / nativeHeight;
  const used = new Set<number>();
  const masks: Record<string, Buffer> = {};

  for (const slot of slots) {
    const cx = (slot.x + slot.w / 2) / sx;
    const cy = (slot.y + slot.h / 2) / sy;
    let best = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < components.length; index += 1) {
      if (used.has(index)) continue;
      const component = components[index];
      const dx = component.centerX - cx;
      const dy = component.centerY - cy;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    if (best < 0) throw new TemplateBuildError("Gagal mencocokkan placeholder dengan slot");
    used.add(best);

    const { filled, width, height } = fillHolesAndDilate(components[best], MASK_DILATE_PX);
    const gray = Buffer.alloc(width * height);
    for (let i = 0; i < gray.length; i += 1) gray[i] = filled[i] ? 255 : 0;
    const targetWidth = Math.max(1, Math.round(slot.w));
    const targetHeight = Math.max(1, Math.round(slot.h));
    const resized = await sharp(gray, { raw: { width, height, channels: 1 } })
      .resize(targetWidth, targetHeight, { fit: "fill", kernel: "lanczos3" })
      .toColourspace("b-w")
      .raw()
      .toBuffer();
    masks[slot.id] = await grayscaleToMaskPng(resized, targetWidth, targetHeight);
  }

  return masks;
}

async function buildSlotMasks(slots: TemplateSlot[], fallbackRadius = 0): Promise<Record<string, Buffer>> {
  const masks: Record<string, Buffer> = {};
  for (const slot of slots) {
    const width = Math.max(1, Math.round(slot.w));
    const height = Math.max(1, Math.round(slot.h));
    const radius = Math.min(
      Math.max(0, slot.radius ?? fallbackRadius),
      width / 2,
      height / 2,
    );
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`;
    masks[slot.id] = await sharp(Buffer.from(svg)).png().toBuffer();
  }
  return masks;
}

async function renderMaskedPlaceholder(
  maskPng: Buffer,
  width: number,
  height: number,
  fill: string,
  border: string,
): Promise<Buffer> {
  let maskSharp = sharp(maskPng);
  const meta = await maskSharp.metadata();
  if (meta.width !== width || meta.height !== height) {
    maskSharp = maskSharp.resize(width, height, { fit: "fill" });
  }
  const raw = await maskSharp.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (raw.info.width !== width || raw.info.height !== height) {
    throw new TemplateBuildError("Ukuran layer thumbnail dan mask tidak sama");
  }
  const [fr, fg, fb] = hexRgb(fill);
  const [br, bg, bb] = hexRgb(border);
  const output = Buffer.alloc(width * height * 4);
  const alphaAt = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : raw.data[(y * width + x) * 4 + 3];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const offset = i * 4;
      const maskAlpha = alphaAt(x, y);
      if (maskAlpha === 0) continue;
      const eroded = Math.min(
        maskAlpha,
        alphaAt(x - 1, y),
        alphaAt(x + 1, y),
        alphaAt(x, y - 1),
        alphaAt(x, y + 1),
      );
      const borderAlpha = Math.max(0, maskAlpha - eroded);
      const baseAlpha = maskAlpha / 255;
      const ringAlpha = borderAlpha / 255;
      const outAlpha = ringAlpha + baseAlpha * (1 - ringAlpha);
      if (outAlpha <= 0) continue;
      output[offset] = Math.round(
        (br * ringAlpha + fr * baseAlpha * (1 - ringAlpha)) / outAlpha,
      );
      output[offset + 1] = Math.round(
        (bg * ringAlpha + fg * baseAlpha * (1 - ringAlpha)) / outAlpha,
      );
      output[offset + 2] = Math.round(
        (bb * ringAlpha + fb * baseAlpha * (1 - ringAlpha)) / outAlpha,
      );
      output[offset + 3] = Math.round(outAlpha * 255);
    }
  }
  return sharp(output, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

function rotatedPlaceholderSvg(
  canvasWidth: number,
  canvasHeight: number,
  slot: TemplateSlot,
  fallbackRadius: number,
  fill: string,
  border: string,
): string {
  const radius = Math.min(
    Math.max(0, slot.radius ?? fallbackRadius),
    slot.w / 2,
    slot.h / 2,
  );
  const angle = Number(slot.rotation ?? 0);
  const cx = slot.x + slot.w / 2;
  const cy = slot.y + slot.h / 2;
  const transform = Math.abs(angle) > 0.001 ? ` transform="rotate(${angle} ${cx} ${cy})"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasWidth}" height="${canvasHeight}">
    <defs>
      <clipPath id="slot">
        <rect x="${slot.x}" y="${slot.y}" width="${slot.w}" height="${slot.h}" rx="${radius}" ry="${radius}"${transform}/>
      </clipPath>
    </defs>
    <g clip-path="url(#slot)">
      <rect width="${canvasWidth}" height="${canvasHeight}" fill="${fill}"/>
      <rect x="${slot.x}" y="${slot.y}" width="${slot.w}" height="${slot.h}" rx="${radius}" ry="${radius}" fill="none" stroke="${border}" stroke-width="2"${transform}/>
    </g>
  </svg>`;
}

export async function buildThumbnailBuffer(
  background: Buffer,
  options: {
    radius: number;
    compatibility: TemplateCompatibility;
    slots: TemplateSlot[];
    masks?: Record<string, Buffer>;
    overlay?: Buffer;
    preservePhotos?: boolean;
  },
): Promise<Buffer> {
  const masks = options.masks ?? {};
  const layers: OverlayOptions[] = [];
  const metadata = await sharp(background).metadata();
  const canvasWidth = metadata.width ?? 0;
  const canvasHeight = metadata.height ?? 0;

  if (!options.preservePhotos) {
    for (const slot of options.slots) {
      const width = Math.round(slot.w);
      const height = Math.round(slot.h);
      if (width <= 0 || height <= 0) continue;

      const variant =
        options.compatibility !== "solo" && (slot.owner === "a" || slot.owner === "b")
          ? slot.owner
          : "single";
      const palette = PALETTES[variant];
      const mask = masks[slot.id];
      if (mask) {
        const layer = await renderMaskedPlaceholder(
          mask,
          width,
          height,
          palette.fill,
          palette.border,
        );
        const left = Math.max(0, Math.min(Math.max(0, canvasWidth - 1), Math.round(slot.x)));
        const top = Math.max(0, Math.min(Math.max(0, canvasHeight - 1), Math.round(slot.y)));
        layers.push({ input: layer, left, top });
        continue;
      }

      const svg = rotatedPlaceholderSvg(
        canvasWidth,
        canvasHeight,
        slot,
        options.radius,
        palette.fill,
        palette.border,
      );
      const layer = await sharp(Buffer.from(svg)).png().toBuffer();
      layers.push({ input: layer, left: 0, top: 0 });
    }
  }

  if (options.overlay) {
    let overlaySharp = sharp(options.overlay);
    const overlayMeta = await overlaySharp.metadata();
    if (overlayMeta.width !== canvasWidth || overlayMeta.height !== canvasHeight) {
      overlaySharp = overlaySharp.resize(canvasWidth, canvasHeight, { fit: "fill" });
    }
    const overlay = await overlaySharp.png().toBuffer();
    layers.push({ input: overlay, left: 0, top: 0 });
  }

  let pipeline = sharp(background);
  if (layers.length > 0) pipeline = pipeline.composite(layers);
  return pipeline.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

let cachedOverlay: Buffer | null = null;
async function transparentOverlay(): Promise<Buffer> {
  if (!cachedOverlay) {
    cachedOverlay = await sharp({
      create: { width: 1, height: 1, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
  }
  return cachedOverlay;
}

export async function buildTemplateAssets(input: BuildTemplateInput): Promise<BuiltTemplateAssets> {
  const rgb = await readRgb(input.source);
  const components = detectPlaceholderComponentsFromRgb(rgb.data, rgb.width, rgb.height, rgb.channels);
  let masks: Record<string, Buffer> = {};

  if (input.maskMode === "placeholder" && input.slots.length > 0) {
    masks = await buildPlaceholderMasks(
      input.slots,
      components,
      input.canvasWidth,
      input.canvasHeight,
      input.nativeWidth,
      input.nativeHeight,
    );
  } else if (input.maskMode === "slot" && input.slots.length > 0) {
    masks = await buildSlotMasks(input.slots, input.radius);
  }

  const background = await sharp(input.source, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize(input.canvasWidth, input.canvasHeight, { fit: "fill", kernel: "lanczos3" })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();

  const overlay = await transparentOverlay();
  const thumbnail = await buildThumbnailBuffer(background, {
    radius: input.radius,
    compatibility: input.compatibility,
    slots: input.slots,
    masks,
    overlay,
    preservePhotos: input.maskMode === "slot",
  });

  return {
    background,
    overlay,
    thumbnail,
    masks,
    placeholderCount: components.length,
    emptyPlaceholderCount: input.slots.length - Object.keys(masks).length,
  };
}
