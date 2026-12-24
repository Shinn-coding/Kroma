import type { TemplateCompatibility, TemplateMode, TemplateSlot } from "@/lib/types";

export type AdminMaskMode = "placeholder" | "slot" | null;

export interface AdminTemplate {
  slug: string;
  name: string;
  category: string;
  mode: TemplateMode;
  compatibility: TemplateCompatibility;
  description: string;
  radius: number;
  sortOrder: number;
  canvasWidth: number;
  canvasHeight: number;
  nativeWidth: number;
  nativeHeight: number;
  slots: TemplateSlot[];
  maskMode: AdminMaskMode;
  isActive: boolean;
  hasSource: boolean;
  backgroundPath: string;
  overlayPath: string;
  thumbnailPath: string;
  updatedAt: string | null;
}

export interface UploadMetadataInput {
  slug: string;
  name: string;
  category: string;
  description: string;
  compatibility: TemplateCompatibility;
  radius: number;
  sortOrder?: number;
}

export interface AdminTemplateCalibrationInput {
  name: string;
  category: string;
  description: string;
  radius: number;
  sortOrder: number;
  slots: TemplateSlot[];
  publish?: boolean;
}

export interface UploadInitResponse {
  path: string;
  token: string;
}

export interface UploadFinalizeResponse {
  template: AdminTemplate;
  status: "published" | "draft";
  placeholderCount: number;
}

export function compatibilityLabel(compatibility: TemplateCompatibility): string {
  if (compatibility === "both") return "Solo / Duo";
  if (compatibility === "duo") return "Duo";
  return "Solo";
}

export function isDuoReady(slots: TemplateSlot[]): boolean {
  for (const owner of ["a", "b"] as const) {
    const moments = [...new Set(slots.filter((slot) => slot.owner === owner).map((slot) => slot.moment))].sort(
      (a, b) => a - b,
    );
    if (moments.length === 0 || moments.some((moment, index) => moment !== index)) return false;
  }
  return slots.every((slot) => slot.owner === "a" || slot.owner === "b");
}
