export type FilterId = "asli" | "cerah" | "hangat" | "film" | "mono" | "moody" | "sinematik";

export interface FilterPreset {
  id: FilterId;
  label: string;
  hint: string;
  swatch: string;
  brightness: number;
  contrast: number;
  saturation: number;
  /** Positif = lebih hangat (merah/kuning), negatif = lebih dingin. */
  warmth: number;
  fade: number;
  vignette: number;
  shadowTint?: [number, number, number];
  highlightTint?: [number, number, number];
  /** Perkiraan CSS filter untuk fallback bila pixel processing tidak tersedia. */
  css: string;
}

export const FILTERS: FilterPreset[] = [
  {
    id: "asli",
    label: "Asli",
    hint: "Tanpa efek",
    swatch: "#d4d4d8",
    brightness: 1,
    contrast: 1,
    saturation: 1,
    warmth: 0,
    fade: 0,
    vignette: 0,
    css: "none",
  },
  {
    id: "cerah",
    label: "Cerah",
    hint: "Lebih terang & bersih",
    swatch: "#f4e7c8",
    brightness: 1.08,
    contrast: 1.04,
    saturation: 1.06,
    warmth: 0.12,
    fade: 0.02,
    vignette: 0.04,
    css: "brightness(1.08) contrast(1.04) saturate(1.06)",
  },
  {
    id: "hangat",
    label: "Hangat",
    hint: "Golden hour",
    swatch: "#e9b97d",
    brightness: 1.03,
    contrast: 1.04,
    saturation: 1.08,
    warmth: 0.85,
    fade: 0.02,
    vignette: 0.1,
    css: "brightness(1.03) contrast(1.04) saturate(1.08) sepia(0.16)",
  },
  {
    id: "film",
    label: "Film",
    hint: "Faded vintage",
    swatch: "#b7a58d",
    brightness: 1.01,
    contrast: 0.94,
    saturation: 0.82,
    warmth: 0.45,
    fade: 0.09,
    vignette: 0.18,
    css: "contrast(0.94) saturate(0.82) sepia(0.22)",
  },
  {
    id: "mono",
    label: "Hitam putih",
    hint: "Kontras klasik",
    swatch: "#8a8a8f",
    brightness: 1.02,
    contrast: 1.16,
    saturation: 0,
    warmth: 0,
    fade: 0.02,
    vignette: 0.12,
    css: "grayscale(1) contrast(1.16) brightness(1.02)",
  },
  {
    id: "moody",
    label: "Moody",
    hint: "Gelap & dramatis",
    swatch: "#3d4752",
    brightness: 0.78,
    contrast: 1.18,
    saturation: 0.72,
    warmth: -0.2,
    fade: 0.02,
    vignette: 0.36,
    shadowTint: [-0.02, 0.02, 0.06],
    css: "brightness(0.78) contrast(1.18) saturate(0.72)",
  },
  {
    id: "sinematik",
    label: "Sinematik",
    hint: "Teal & orange",
    swatch: "#355d63",
    brightness: 0.9,
    contrast: 1.16,
    saturation: 0.96,
    warmth: 0.15,
    fade: 0.04,
    vignette: 0.28,
    shadowTint: [-0.04, 0.025, 0.065],
    highlightTint: [0.055, 0.02, -0.035],
    css: "brightness(0.9) contrast(1.16) saturate(0.96) sepia(0.12)",
  },
];

export const FILTER_BY_ID = Object.fromEntries(FILTERS.map((preset) => [preset.id, preset])) as Record<
  FilterId,
  FilterPreset
>;

export function isFilterId(value: unknown): value is FilterId {
  return typeof value === "string" && value in FILTER_BY_ID;
}

export function getFilterPreset(id: FilterId | undefined): FilterPreset {
  return FILTER_BY_ID[id ?? "asli"] ?? FILTER_BY_ID.asli;
}

function clamp01(value: number) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** Terapkan preset ke pixel RGBA (0-255) secara in-place. */
export function applyFilterToPixels(pixels: Uint8ClampedArray, width: number, height: number, id: FilterId) {
  const preset = getFilterPreset(id);
  if (preset.id === "asli") return;

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const maxDist = Math.sqrt(cx * cx + cy * cy) || 1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      let r = pixels[offset] / 255;
      let g = pixels[offset + 1] / 255;
      let b = pixels[offset + 2] / 255;

      r = (r - 0.5) * preset.contrast + 0.5;
      g = (g - 0.5) * preset.contrast + 0.5;
      b = (b - 0.5) * preset.contrast + 0.5;

      r *= preset.brightness;
      g *= preset.brightness;
      b *= preset.brightness;

      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * preset.saturation;
      g = luma + (g - luma) * preset.saturation;
      b = luma + (b - luma) * preset.saturation;

      r += preset.warmth * 0.055;
      g += preset.warmth * 0.02;
      b -= preset.warmth * 0.055;

      if (preset.shadowTint) {
        const weight = (1 - clamp01(luma)) ** 2;
        r += preset.shadowTint[0] * weight;
        g += preset.shadowTint[1] * weight;
        b += preset.shadowTint[2] * weight;
      }
      if (preset.highlightTint) {
        const weight = clamp01(luma) ** 2;
        r += preset.highlightTint[0] * weight;
        g += preset.highlightTint[1] * weight;
        b += preset.highlightTint[2] * weight;
      }

      if (preset.fade > 0) {
        r = r * (1 - preset.fade) + preset.fade * 0.82;
        g = g * (1 - preset.fade) + preset.fade * 0.8;
        b = b * (1 - preset.fade) + preset.fade * 0.76;
      }

      if (preset.vignette > 0) {
        const dx = x - cx;
        const dy = y - cy;
        const distance = Math.sqrt(dx * dx + dy * dy) / maxDist;
        const edge = clamp01((distance - 0.45) / 0.55);
        const factor = 1 - preset.vignette * edge * edge;
        r *= factor;
        g *= factor;
        b *= factor;
      }

      pixels[offset] = Math.round(clamp01(r) * 255);
      pixels[offset + 1] = Math.round(clamp01(g) * 255);
      pixels[offset + 2] = Math.round(clamp01(b) * 255);
    }
  }
}
