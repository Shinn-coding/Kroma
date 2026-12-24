import type { SlotOwner, Template, TemplateMode, TemplateSlot } from "@/lib/types";

export function getTemplateModes(template: Template): TemplateMode[] {
  if (template.compatibility === "both") return ["single", "duo"];
  if (template.compatibility === "duo") return ["duo"];
  return ["single"];
}

export function supportsMode(template: Template, mode: TemplateMode): boolean {
  return getTemplateModes(template).includes(mode);
}

export function getDuoMomentCount(template: Template, owner?: SlotOwner): number {
  const slots = owner ? template.slots.filter((slot) => slot.owner === owner) : template.slots;
  return new Set(slots.map((slot) => slot.moment)).size;
}

/** Jumlah jepretan. Single = jumlah slot; duo = jumlah momen milik peserta. */
export function getCaptureCount(template: Template, mode: TemplateMode = template.mode, owner?: SlotOwner): number {
  if (mode === "single") return template.slots.length;
  if (owner) return getDuoMomentCount(template, owner);
  return Math.max(getDuoMomentCount(template, "a"), getDuoMomentCount(template, "b"));
}

export function getSlotsForOwner(template: Template, owner: SlotOwner): TemplateSlot[] {
  return template.slots
    .filter((slot) => slot.owner === owner)
    .sort((a, b) => a.moment - b.moment || a.y - b.y || a.x - b.x);
}

export function getOrderedSlots(template: Template): TemplateSlot[] {
  return template.slots.slice().sort((a, b) => a.moment - b.moment || a.y - b.y || a.x - b.x);
}

/** Slot yang diisi oleh peserta pada jepretan ke-index (dipakai untuk preview progress). */
export function getSlotIndexesForCapture(
  template: Template,
  captureIndex: number,
  mode: TemplateMode = template.mode,
  owner?: SlotOwner,
): number[] {
  const indexes: number[] = [];
  template.slots.forEach((slot, index) => {
    if (mode === "single") {
      if (index === captureIndex) indexes.push(index);
      return;
    }
    if (slot.moment === captureIndex && (!owner || slot.owner === owner)) indexes.push(index);
  });
  return indexes;
}

function hasContiguousMoments(slots: TemplateSlot[], owner: SlotOwner): boolean {
  const moments = [...new Set(slots.filter((slot) => slot.owner === owner).map((slot) => slot.moment))].sort(
    (a, b) => a - b,
  );
  if (moments.length === 0) return false;
  return moments.every((moment, index) => moment === index);
}

/**
 * Template valid untuk compositing kalau semua slot berada di dalam kanvas.
 * Mode single: minimal satu slot. Mode duo: tiap peserta punya slot dengan momen 0..n-1.
 */
export function isValidTemplate(template: Template, mode: TemplateMode = template.mode): boolean {
  if (template.canvasWidth <= 0 || template.canvasHeight <= 0 || template.slots.length === 0) return false;
  const inside = template.slots.every(
    (slot) =>
      Number.isFinite(slot.x) &&
      Number.isFinite(slot.y) &&
      Number.isFinite(slot.w) &&
      Number.isFinite(slot.h) &&
      slot.w > 0 &&
      slot.h > 0 &&
      slot.x >= 0 &&
      slot.y >= 0 &&
      slot.x + slot.w <= template.canvasWidth &&
      slot.y + slot.h <= template.canvasHeight &&
      Number.isInteger(slot.moment) &&
      slot.moment >= 0,
  );
  if (!inside) return false;

  if (mode === "single") return true;
  if (!template.slots.every((slot) => slot.owner === "a" || slot.owner === "b")) return false;
  return hasContiguousMoments(template.slots, "a") && hasContiguousMoments(template.slots, "b");
}

/** Apakah template boleh dipakai pada mode tersebut (kompatibilitas folder + slot valid). */
export function isTemplateAvailable(template: Template, mode: TemplateMode): boolean {
  return supportsMode(template, mode) && isValidTemplate(template, mode);
}
