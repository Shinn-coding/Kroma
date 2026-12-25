import type { TemplateSlot } from "@/lib/types";

export const MIN_SLOT_SIZE = 24;

export type ResizeCorner = { x: -1 | 1; y: -1 | 1 };
export type SlotBox = Pick<TemplateSlot, "x" | "y" | "w" | "h" | "rotation">;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function normalizeRotation(degrees: number) {
  let normalized = (((degrees + 180) % 360) + 360) % 360 - 180;
  if (Math.abs(normalized) < 0.05) normalized = 0;
  return normalized;
}

export function moveSlot<T extends SlotBox>(
  slot: T,
  dx: number,
  dy: number,
  canvasWidth: number,
  canvasHeight: number,
): T {
  return {
    ...slot,
    x: Math.round(clamp(slot.x + dx, 0, Math.max(0, canvasWidth - slot.w))),
    y: Math.round(clamp(slot.y + dy, 0, Math.max(0, canvasHeight - slot.h))),
  };
}

export function resizeSlot<T extends SlotBox>(
  slot: T,
  corner: ResizeCorner,
  pointerX: number,
  pointerY: number,
  canvasWidth: number,
  canvasHeight: number,
): T {
  const radians = ((slot.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const centerX = slot.x + slot.w / 2;
  const centerY = slot.y + slot.h / 2;

  // Titik sudut seberang tetap menjadi jangkar saat sudut aktif digeser.
  const anchorLocalX = -corner.x * (slot.w / 2);
  const anchorLocalY = -corner.y * (slot.h / 2);
  const anchorX = centerX + anchorLocalX * cos - anchorLocalY * sin;
  const anchorY = centerY + anchorLocalX * sin + anchorLocalY * cos;

  const px = clamp(pointerX, 0, canvasWidth);
  const py = clamp(pointerY, 0, canvasHeight);
  const dx = px - anchorX;
  const dy = py - anchorY;
  const localX = dx * cos + dy * sin;
  const localY = -dx * sin + dy * cos;

  const nextW = clamp(corner.x * localX, MIN_SLOT_SIZE, Math.max(MIN_SLOT_SIZE, canvasWidth));
  const nextH = clamp(corner.y * localY, MIN_SLOT_SIZE, Math.max(MIN_SLOT_SIZE, canvasHeight));
  const halfW = nextW / 2;
  const halfH = nextH / 2;
  const nextCenterX = anchorX + corner.x * halfW * cos - corner.y * halfH * sin;
  const nextCenterY = anchorY + corner.x * halfW * sin + corner.y * halfH * cos;

  const w = Math.round(nextW);
  const h = Math.round(nextH);
  return {
    ...slot,
    x: Math.round(clamp(nextCenterX - w / 2, 0, Math.max(0, canvasWidth - w))),
    y: Math.round(clamp(nextCenterY - h / 2, 0, Math.max(0, canvasHeight - h))),
    w,
    h,
  };
}

export function rotationFromDrag(
  startRotation: number,
  startPointerAngle: number,
  pointerAngle: number,
  snap: boolean,
): number {
  const raw = startRotation + ((pointerAngle - startPointerAngle) * 180) / Math.PI;
  if (snap) return normalizeRotation(Math.round(raw / 15) * 15);
  const rounded = Math.round(raw * 10) / 10;
  if (Math.abs(rounded) <= 1) return 0;
  return normalizeRotation(rounded);
}
