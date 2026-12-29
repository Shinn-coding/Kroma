import { describe, expect, it } from "vitest";
import { safeEqual } from "@/lib/secure-compare";

describe("perbandingan secret constant-time", () => {
  it("menerima nilai sama dan menolak nilai berbeda atau panjang berbeda", () => {
    expect(safeEqual("secret-sama", "secret-sama")).toBe(true);
    expect(safeEqual("secret-sama", "secret-bedaa")).toBe(false);
    expect(safeEqual("pendek", "lebih-panjang")).toBe(false);
  });

  it("selalu menolak secret kosong", () => {
    expect(safeEqual("", "")).toBe(false);
    expect(safeEqual("", "isi")).toBe(false);
    expect(safeEqual("isi", "")).toBe(false);
  });
});
