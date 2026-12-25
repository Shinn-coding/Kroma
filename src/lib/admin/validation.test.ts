import { describe, expect, it } from "vitest";
import {
  assertCompatibilitySlots,
  calibrationSchema,
  duoSlotsReady,
  parseOrThrow,
  slugSchema,
  slotSchema,
  uploadInitSchema,
} from "@/lib/admin/validation";

describe("validasi admin template", () => {
  it("slug hanya menerima huruf kecil, angka, dan tanda hubung", () => {
    expect(slugSchema.safeParse("summer-polaroid-2").success).toBe(true);
    expect(slugSchema.safeParse("Summer Polaroid").success).toBe(false);
    expect(slugSchema.safeParse("ab").success).toBe(false);
    expect(slugSchema.safeParse("../etc").success).toBe(false);
  });

  it("upload init menolak tipe file dan ukuran berbahaya", () => {
    const base = {
      slug: "summer-polaroid",
      name: "Summer Polaroid",
      category: "Polaroid",
      description: "",
      compatibility: "solo",
      radius: 2,
      file: { name: "template.png", type: "image/png", size: 1024 },
    };
    expect(uploadInitSchema.safeParse(base).success).toBe(true);
    expect(uploadInitSchema.safeParse({ ...base, file: { ...base.file, type: "image/svg+xml" } }).success).toBe(false);
    expect(uploadInitSchema.safeParse({ ...base, file: { ...base.file, size: 50 * 1024 * 1024 } }).success).toBe(false);
  });

  it("deskripsi dibersihkan dari titik di akhir saat upload dan kalibrasi", () => {
    const base = {
      slug: "summer-polaroid",
      name: "Summer Polaroid",
      category: "Polaroid",
      compatibility: "solo" as const,
      radius: 2,
      file: { name: "template.png", type: "image/png" as const, size: 1024 },
    };
    const uploaded = uploadInitSchema.parse({ ...base, description: "Bingkai seru untuk berdua..." });
    expect(uploaded.description).toBe("Bingkai seru untuk berdua");
    expect(uploadInitSchema.parse({ ...base, description: undefined }).description).toBe("");

    const calibrated = calibrationSchema.parse({
      name: "Summer Polaroid",
      category: "Polaroid",
      description: "Bingkai seru untuk berdua.",
      radius: 2,
      sortOrder: 1,
      slots: [{ id: "s1", x: 0, y: 0, w: 100, h: 100, moment: 0 }],
    });
    expect(calibrated.description).toBe("Bingkai seru untuk berdua");
  });

  it("validasi slot dan duo berurutan", () => {
    expect(slotSchema.safeParse({ id: "s1", x: 0, y: 0, w: 100, h: 100, moment: 0 }).success).toBe(true);
    expect(slotSchema.safeParse({ id: "x y", x: 0, y: 0, w: 100, h: 100, moment: 0 }).success).toBe(false);
    expect(() => parseOrThrow(slugSchema, "INVALID", "INVALID_INPUT")).toThrow();
    const slots = [
      { id: "s1", x: 0, y: 0, w: 100, h: 100, moment: 0, owner: "a" as const },
      { id: "s2", x: 200, y: 0, w: 100, h: 100, moment: 0, owner: "b" as const },
    ];
    expect(duoSlotsReady(slots)).toBe(true);
    expect(duoSlotsReady(slots.map((slot) => ({ ...slot, moment: slot.moment + 1 })))).toBe(false);
  });

  it("template duo boleh disimpan sebagai draft tetapi tidak bisa dipublish sebelum lengkap", () => {
    const incomplete = [
      { id: "s1", x: 0, y: 0, w: 100, h: 100, moment: 0, owner: "a" as const },
      { id: "s2", x: 200, y: 0, w: 100, h: 100, moment: 1, owner: "a" as const },
    ];
    expect(() => assertCompatibilitySlots("duo-test", "duo", incomplete, false)).not.toThrow();
    expect(() => assertCompatibilitySlots("duo-test", "duo", incomplete, true)).toThrow();
    const complete = [
      ...incomplete,
      { id: "s3", x: 0, y: 200, w: 100, h: 100, moment: 0, owner: "b" as const },
    ];
    expect(() => assertCompatibilitySlots("duo-test", "duo", complete, true)).not.toThrow();
  });
});
