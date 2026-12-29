import { describe, expect, it } from "vitest";
import {
  DEFAULT_RESULT_DAILY_CAP,
  DEFAULT_RESULT_TTL_HOURS,
  parseResultDailyCap,
  parseResultTtlHours,
  startOfUtcDay,
} from "@/lib/result-config";

describe("konfigurasi hasil", () => {
  it("TTL default 48 jam dan di-clamp 24-72 jam", () => {
    expect(parseResultTtlHours(undefined)).toBe(DEFAULT_RESULT_TTL_HOURS);
    expect(parseResultTtlHours("")).toBe(48);
    expect(parseResultTtlHours("bukan-angka")).toBe(48);
    expect(parseResultTtlHours("12")).toBe(24);
    expect(parseResultTtlHours("0")).toBe(24);
    expect(parseResultTtlHours("100")).toBe(72);
    expect(parseResultTtlHours("36")).toBe(36);
    expect(parseResultTtlHours("36.6")).toBe(37);
  });

  it("daily cap default 300 dan menolak nilai tidak valid", () => {
    expect(parseResultDailyCap(undefined)).toBe(DEFAULT_RESULT_DAILY_CAP);
    expect(parseResultDailyCap("")).toBe(300);
    expect(parseResultDailyCap("abc")).toBe(300);
    expect(parseResultDailyCap("0")).toBe(300);
    expect(parseResultDailyCap("-5")).toBe(300);
    expect(parseResultDailyCap("50")).toBe(50);
    expect(parseResultDailyCap("50.9")).toBe(50);
  });

  it("awal hari dihitung dalam UTC", () => {
    expect(startOfUtcDay(new Date("2026-12-27T23:59:59.999Z")).toISOString()).toBe(
      "2026-12-27T00:00:00.000Z",
    );
    expect(startOfUtcDay(new Date("2026-12-27T00:00:00.000Z")).toISOString()).toBe(
      "2026-12-27T00:00:00.000Z",
    );
  });
});
