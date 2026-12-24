export type TemplateMode = "single" | "duo";

/** Kompatibilitas yang ditentukan dari folder aset: solo, duo, atau keduanya. */
export type TemplateCompatibility = "solo" | "duo" | "both";

export type SlotOwner = "a" | "b";

export interface TemplateSlot {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Rotasi searah jarum jam dalam derajat, diputar di sekitar titik tengah slot. */
  rotation?: number;
  /** Radius sudut khusus slot (opsional, dipakai saat membangun mask). */
  radius?: number;
  /** Mask PNG RGBA untuk clip foto/placeholder ke bentuk frame presisi. */
  maskPath?: string;
  moment: number;
  owner?: SlotOwner;
}

export interface Template {
  slug: string;
  name: string;
  category: string;
  /** Mode default: template duo memakai "duo", solo/both memakai "single". */
  mode: TemplateMode;
  compatibility: TemplateCompatibility;
  description: string;
  canvasWidth: number;
  canvasHeight: number;
  radius: number;
  slots: TemplateSlot[];
  backgroundPath: string;
  overlayPath: string;
  thumbnailPath: string;
  sortOrder: number;
}

export interface TemplateRow {
  slug: string;
  name: string;
  category: string;
  mode: TemplateMode;
  compatibility?: TemplateCompatibility | null;
  description: string;
  canvas_width: number;
  canvas_height: number;
  radius: number;
  slots: TemplateSlot[] | unknown;
  background_path: string;
  overlay_path: string;
  thumbnail_path: string;
  sort_order: number;
}

export interface PhotoResult {
  slug: string;
  templateSlug: string;
  templateName: string;
  imageUrl: string;
  downloadUrl: string;
  width: number;
  height: number;
  createdAt: string;
  expiresAt: string | null;
}

export type DuoRoomStatus = "waiting" | "submitted" | "complete" | "expired";

export interface DuoRoomView {
  code: string;
  status: DuoRoomStatus;
  template: Template;
  expiresAt: string;
  /** Hanya diisi untuk host yang membawa token host (URL signed sementara). */
  guestShots?: string[];
  /** Jumlah momen yang harus diambil peserta B. */
  guestCaptureCount: number;
  /** Jumlah momen yang harus diambil host A. */
  hostCaptureCount: number;
}
