import { describe, expect, it } from "vitest";
import { applyFilterToPixels, FILTERS, getFilterPreset, isFilterId, type FilterId } from "@/lib/filters";

function pixel(r: number, g: number, b: number, a = 255) {
  return new Uint8ClampedArray([r, g, b, a]);
}

describe("preset filter", () => {
  it("menyediakan 7 preset termasuk moody dan sinematik", () => {
    expect(FILTERS.map((item) => item.id)).toEqual([
      "asli",
      "cerah",
      "hangat",
      "film",
      "mono",
      "moody",
      "sinematik",
    ]);
    expect(getFilterPreset("moody").brightness).toBeLessThan(1);
    expect(getFilterPreset("sinematik").shadowTint).toBeDefined();
    expect(getFilterPreset("sinematik").highlightTint).toBeDefined();
    expect(isFilterId("sinematik")).toBe(true);
    expect(isFilterId("slider")).toBe(false);
  });

  it("filter asli tidak mengubah pixel", () => {
    const pixels = pixel(120, 80, 200, 180);
    applyFilterToPixels(pixels, 1, 1, "asli");
    expect(Array.from(pixels)).toEqual([120, 80, 200, 180]);
  });

  it("mono membuat channel mendekati abu-abu dan alpha tetap", () => {
    const pixels = pixel(220, 90, 40, 200);
    applyFilterToPixels(pixels, 1, 1, "mono");
    expect(Math.abs(pixels[0] - pixels[1])).toBeLessThanOrEqual(1);
    expect(Math.abs(pixels[1] - pixels[2])).toBeLessThanOrEqual(1);
    expect(pixels[3]).toBe(200);
  });

  it("moody menggelapkan foto dan sinematik menghasilkan warna berbeda", () => {
    const moody = pixel(140, 140, 140);
    const cinematic = pixel(140, 140, 140);
    applyFilterToPixels(moody, 1, 1, "moody");
    applyFilterToPixels(cinematic, 1, 1, "sinematik");
    expect(moody[0]).toBeLessThan(140);
    expect(moody[1]).toBeLessThan(140);
    expect(Array.from(moody).slice(0, 3)).not.toEqual(Array.from(cinematic).slice(0, 3));
    expect(cinematic[0]).toBeGreaterThan(130);
  });

  it("tidak crash untuk filter yang diberikan sebagai FilterId", () => {
    const ids: FilterId[] = ["cerah", "hangat", "film"];
    for (const id of ids) {
      const pixels = pixel(128, 128, 128, 255);
      applyFilterToPixels(pixels, 1, 1, id);
      expect(pixels[3]).toBe(255);
    }
  });
});
