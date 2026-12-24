import { describe, expect, it } from "vitest";
import { BUILTIN_TEMPLATES, getBuiltinTemplate } from "@/lib/template-data";
import {
  getCaptureCount,
  getDuoMomentCount,
  getOrderedSlots,
  getSlotIndexesForCapture,
  getSlotsForOwner,
  getTemplateModes,
  isTemplateAvailable,
  isValidTemplate,
  supportsMode,
} from "@/lib/template-logic";
import type { Template } from "@/lib/types";

describe("template katalog", () => {
  it("memiliki katalog template aktif dengan slug unik", () => {
    expect(BUILTIN_TEMPLATES.length).toBeGreaterThan(0);
    expect(new Set(BUILTIN_TEMPLATES.map((template) => template.slug)).size).toBe(BUILTIN_TEMPLATES.length);
    expect(getBuiltinTemplate("the-1975")).toBeTruthy();
  });

  it("memetakan kompatibilitas solo, duo, dan both secara konsisten", () => {
    const solo = BUILTIN_TEMPLATES.filter((template) => template.compatibility === "solo");
    const duo = BUILTIN_TEMPLATES.filter((template) => template.compatibility === "duo");
    const both = BUILTIN_TEMPLATES.filter((template) => template.compatibility === "both");
    expect(solo.length).toBeGreaterThan(0);
    expect(duo.length).toBeGreaterThan(0);
    expect(both.length).toBeGreaterThan(0);
    expect(solo.length + duo.length + both.length).toBe(BUILTIN_TEMPLATES.length);
    for (const template of BUILTIN_TEMPLATES) {
      expect(supportsMode(template, template.mode), template.slug).toBe(true);
    }
  });

  it("semua template valid pada mode defaultnya", () => {
    for (const template of BUILTIN_TEMPLATES) {
      expect(isValidTemplate(template, template.mode), template.slug).toBe(true);
      expect(isTemplateAvailable(template, template.mode), template.slug).toBe(true);
    }
  });

  it("template solo hanya tersedia untuk single, template duo hanya untuk duo", () => {
    const solo = getBuiltinTemplate("the-1975")!;
    expect(getTemplateModes(solo)).toEqual(["single"]);
    expect(isTemplateAvailable(solo, "single")).toBe(true);
    expect(isTemplateAvailable(solo, "duo")).toBe(false);

    const duo = getBuiltinTemplate("template-02")!;
    expect(getTemplateModes(duo)).toEqual(["duo"]);
    expect(isTemplateAvailable(duo, "single")).toBe(false);
    expect(isTemplateAvailable(duo, "duo")).toBe(true);
  });

  it("template solo-duo mendukung keduanya bila slot duo lengkap", () => {
    const swan = getBuiltinTemplate("swan-vinyl")!;
    expect(swan.compatibility).toBe("both");
    expect(getTemplateModes(swan)).toEqual(["single", "duo"]);
    expect(isTemplateAvailable(swan, "single")).toBe(true);
    expect(isTemplateAvailable(swan, "duo")).toBe(true);
  });

  it("template-13 tetap tersedia untuk single tetapi duo belum siap", () => {
    const template13 = getBuiltinTemplate("template-13")!;
    expect(template13.compatibility).toBe("both");
    expect(supportsMode(template13, "duo")).toBe(true);
    expect(isTemplateAvailable(template13, "single")).toBe(true);
    expect(isValidTemplate(template13, "duo")).toBe(false);
    expect(isTemplateAvailable(template13, "duo")).toBe(false);
  });

  it("template single memakai jumlah slot sesuai aset", () => {
    expect(getCaptureCount(getBuiltinTemplate("the-1975")!)).toBe(3);
    expect(getCaptureCount(getBuiltinTemplate("vinyl-polaroid")!)).toBe(3);
    expect(getCaptureCount(getBuiltinTemplate("instax-lily")!)).toBe(2);
    expect(getCaptureCount(getBuiltinTemplate("music-player")!)).toBe(1);
    expect(getCaptureCount(getBuiltinTemplate("black-polaroid")!)).toBe(5);
  });

  it("template dengan bingkai miring menyimpan rotasi", () => {
    const the1975 = getBuiltinTemplate("the-1975")!;
    expect(the1975.slots.every((slot) => slot.rotation === 6)).toBe(true);
    expect(getBuiltinTemplate("black-polaroid")!.slots[0].rotation).toBeCloseTo(26.3, 1);
  });

  it("template duo menghitung momen per peserta, termasuk jumlah A dan B berbeda", () => {
    const swan = getBuiltinTemplate("swan-vinyl")!;
    expect(getDuoMomentCount(swan)).toBe(2);
    expect(getDuoMomentCount(swan, "a")).toBe(2);
    expect(getDuoMomentCount(swan, "b")).toBe(1);
    expect(getCaptureCount(swan, "duo")).toBe(2);
    expect(getCaptureCount(swan, "duo", "a")).toBe(2);
    expect(getCaptureCount(swan, "duo", "b")).toBe(1);
    expect(getSlotsForOwner(swan, "a")).toHaveLength(2);
    expect(getSlotsForOwner(swan, "b")).toHaveLength(1);

    const template16 = getBuiltinTemplate("template-16")!;
    expect(getCaptureCount(template16, "duo", "a")).toBe(4);
    expect(getCaptureCount(template16, "duo", "b")).toBe(4);
    expect(getSlotsForOwner(template16, "b").map((slot) => slot.moment)).toEqual([0, 1, 2, 3]);
  });

  it("slot duo selalu punya owner valid dan momen berurutan mulai 0", () => {
    for (const template of BUILTIN_TEMPLATES.filter((item) => isTemplateAvailable(item, "duo"))) {
      expect(template.slots.every((slot) => slot.owner === "a" || slot.owner === "b"), template.slug).toBe(true);
      for (const owner of ["a", "b"] as const) {
        const moments = getSlotsForOwner(template, owner).map((slot) => slot.moment);
        const unique = [...new Set(moments)].sort((a, b) => a - b);
        expect(unique.every((moment, index) => moment === index), `${template.slug} ${owner}`).toBe(true);
      }
    }
  });

  it("urutan slot dan pemetaan capture konsisten", () => {
    const the1975 = getBuiltinTemplate("the-1975")!;
    expect(getOrderedSlots(the1975).map((slot) => slot.id)).toEqual(["s1", "s2", "s3"]);
    expect(getSlotIndexesForCapture(the1975, 1)).toEqual([1]);

    const swan = getBuiltinTemplate("swan-vinyl")!;
    expect(getSlotIndexesForCapture(swan, 0, "single")).toEqual([0]);
    expect(getSlotIndexesForCapture(swan, 0, "duo", "a")).toEqual([0]);
    expect(getSlotIndexesForCapture(swan, 0, "duo", "b")).toEqual([1]);
    expect(getSlotIndexesForCapture(swan, 1, "duo", "a")).toEqual([2]);

    const template16 = getBuiltinTemplate("template-16")!;
    expect(getSlotIndexesForCapture(template16, 3, "duo", "b")).toEqual([7]);
  });

  it("menolak template dengan slot di luar kanvas atau momen tidak lengkap", () => {
    const base = getBuiltinTemplate("the-1975")!;
    const outside: Template = {
      ...base,
      slots: [{ id: "x", x: 500, y: 500, w: 900, h: 300, moment: 0 }],
    };
    expect(isValidTemplate(outside)).toBe(false);

    const swan = getBuiltinTemplate("swan-vinyl")!;
    const missingB: Template = {
      ...swan,
      slots: swan.slots.filter((slot) => slot.owner === "a"),
    };
    expect(isValidTemplate(missingB, "duo")).toBe(false);
    expect(isValidTemplate(missingB, "single")).toBe(true);
  });
});
