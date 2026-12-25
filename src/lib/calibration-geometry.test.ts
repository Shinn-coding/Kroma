import { describe, expect, it } from "vitest";
import { MIN_SLOT_SIZE, moveSlot, resizeSlot, rotationFromDrag } from "@/lib/calibration-geometry";

const base = { id: "s1", x: 100, y: 100, w: 200, h: 100, moment: 0 };

describe("geometri kalibrasi slot", () => {
  it("menggeser slot dan menjaganya di dalam kanvas", () => {
    expect(moveSlot(base, 20, -30, 1080, 1920)).toMatchObject({ x: 120, y: 70 });
    expect(moveSlot(base, -500, 5000, 1080, 1920)).toMatchObject({ x: 0, y: 1820 });
  });

  it("resize sudut kanan bawah mempertahankan jangkar kiri atas", () => {
    const next = resizeSlot(base, { x: 1, y: 1 }, 400, 350, 1080, 1920);
    expect(next).toMatchObject({ x: 100, y: 100, w: 300, h: 250 });
  });

  it("resize sudut kiri atas menggeser posisi dan mempertahankan sisi kanan bawah", () => {
    const next = resizeSlot(base, { x: -1, y: -1 }, 50, 60, 1080, 1920);
    expect(next).toMatchObject({ x: 50, y: 60, w: 250, h: 140 });
    expect(next.x + next.w).toBe(300);
    expect(next.y + next.h).toBe(200);
  });

  it("resize tidak membuat slot lebih kecil dari ukuran minimum", () => {
    const next = resizeSlot(base, { x: 1, y: 1 }, 0, 0, 1080, 1920);
    expect(next.w).toBe(MIN_SLOT_SIZE);
    expect(next.h).toBe(MIN_SLOT_SIZE);
  });

  it("resize slot berotasi mempertahankan titik sudut seberang", () => {
    const rotated = { ...base, rotation: 90 };
    const next = resizeSlot(rotated, { x: 1, y: 1 }, 100, 350, 1080, 1920);
    expect(next).toMatchObject({ x: 25, y: 125, w: 300, h: 150, rotation: 90 });

    const radians = Math.PI / 2;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const anchor = (slot: typeof rotated) => {
      const cx = slot.x + slot.w / 2;
      const cy = slot.y + slot.h / 2;
      const lx = -slot.w / 2;
      const ly = -slot.h / 2;
      return { x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos };
    };
    const before = anchor(rotated);
    const after = anchor(next);
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
  });

  it("rotasi mengikuti arah pointer, snap 15 derajat, dan lurus di dekat 0", () => {
    expect(rotationFromDrag(0, -Math.PI / 2, 0, false)).toBe(90);
    expect(rotationFromDrag(0, -Math.PI / 2, 0, true)).toBe(90);
    expect(rotationFromDrag(0, 0, (44 * Math.PI) / 180, true)).toBe(45);
    expect(rotationFromDrag(2, 0, (-1 * Math.PI) / 180, false)).toBe(0);
    expect(rotationFromDrag(0, 0, (200 * Math.PI) / 180, false)).toBe(-160);
  });
});
