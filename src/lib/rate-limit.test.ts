import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSupabaseAdmin: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseAdmin: mocks.getSupabaseAdmin,
}));

import {
  cleanupExpiredRateLimits,
  enforceRateLimit,
  getRateLimitSecret,
  hashRateLimitKey,
} from "@/lib/rate-limit";

const originalSecret = process.env.RATE_LIMIT_HMAC_SECRET;
const headers = new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" });

beforeEach(() => {
  process.env.RATE_LIMIT_HMAC_SECRET = "test-secret-yang-cukup-panjang-untuk-hmac";
  mocks.getSupabaseAdmin.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalSecret === undefined) delete process.env.RATE_LIMIT_HMAC_SECRET;
  else process.env.RATE_LIMIT_HMAC_SECRET = originalSecret;
});

describe("rate limit HMAC", () => {
  it("menolak secret kosong atau hanya spasi", () => {
    delete process.env.RATE_LIMIT_HMAC_SECRET;
    expect(() => getRateLimitSecret()).toThrowError(expect.objectContaining({ status: 503, code: "RATE_LIMIT_NOT_CONFIGURED" }));
    process.env.RATE_LIMIT_HMAC_SECRET = "   ";
    expect(() => getRateLimitSecret()).toThrowError(expect.objectContaining({ status: 503, code: "RATE_LIMIT_NOT_CONFIGURED" }));
  });

  it("menghasilkan HMAC-SHA256 deterministik per scope dan IP", () => {
    const first = hashRateLimitKey("secret-a", "results", "203.0.113.7");
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRateLimitKey("secret-a", "results", "203.0.113.7")).toBe(first);
    expect(hashRateLimitKey("secret-b", "results", "203.0.113.7")).not.toBe(first);
    expect(hashRateLimitKey("secret-a", "duo-shots", "203.0.113.7")).not.toBe(first);
    expect(hashRateLimitKey("secret-a", "results", "203.0.113.8")).not.toBe(first);
  });
});

describe("enforceRateLimit", () => {
  it("memanggil RPC check_rate_limit dengan key HMAC dan parameter yang benar", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ allowed: true, remaining: 9, reset_at: new Date().toISOString() }],
      error: null,
    });
    mocks.getSupabaseAdmin.mockReturnValue({ rpc });

    await enforceRateLimit({ scope: "results", headers, limit: 10, windowSeconds: 60 });

    expect(rpc).toHaveBeenCalledWith("check_rate_limit", {
      p_key: hashRateLimitKey(process.env.RATE_LIMIT_HMAC_SECRET!, "results", "203.0.113.7"),
      p_limit: 10,
      p_window_seconds: 60,
    });
  });

  it("mengembalikan 429 saat kuota habis", async () => {
    mocks.getSupabaseAdmin.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: [{ allowed: false, remaining: 0, reset_at: new Date().toISOString() }],
        error: null,
      }),
    });
    await expect(
      enforceRateLimit({ scope: "results", headers, limit: 10, windowSeconds: 60 }),
    ).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED" });
  });

  it("fail-closed 503 saat secret kosong, Supabase tidak ada, RPC error, atau respons tidak valid", async () => {
    delete process.env.RATE_LIMIT_HMAC_SECRET;
    await expect(
      enforceRateLimit({ scope: "results", headers, limit: 10, windowSeconds: 60 }),
    ).rejects.toMatchObject({ status: 503, code: "RATE_LIMIT_NOT_CONFIGURED" });
    expect(mocks.getSupabaseAdmin).not.toHaveBeenCalled();

    process.env.RATE_LIMIT_HMAC_SECRET = "test-secret-yang-cukup-panjang-untuk-hmac";
    mocks.getSupabaseAdmin.mockReturnValue(null);
    await expect(
      enforceRateLimit({ scope: "results", headers, limit: 10, windowSeconds: 60 }),
    ).rejects.toMatchObject({ status: 503, code: "RATE_LIMIT_UNAVAILABLE" });

    mocks.getSupabaseAdmin.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "db down" } }),
    });
    await expect(
      enforceRateLimit({ scope: "results", headers, limit: 10, windowSeconds: 60 }),
    ).rejects.toMatchObject({ status: 503, code: "RATE_LIMIT_UNAVAILABLE" });

    mocks.getSupabaseAdmin.mockReturnValue({
      rpc: vi.fn().mockRejectedValue(new Error("network")),
    });
    await expect(
      enforceRateLimit({ scope: "results", headers, limit: 10, windowSeconds: 60 }),
    ).rejects.toMatchObject({ status: 503, code: "RATE_LIMIT_UNAVAILABLE" });

    mocks.getSupabaseAdmin.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    });
    await expect(
      enforceRateLimit({ scope: "results", headers, limit: 10, windowSeconds: 60 }),
    ).rejects.toMatchObject({ status: 503, code: "RATE_LIMIT_UNAVAILABLE" });
  });
});

describe("cleanupExpiredRateLimits", () => {
  it("menghapus baris rate limit yang reset_at-nya sudah lewat", async () => {
    const select = vi.fn().mockResolvedValue({ data: [{ key: "a" }, { key: "b" }], error: null });
    const lt = vi.fn().mockReturnValue({ select });
    const remove = vi.fn().mockReturnValue({ lt });
    const from = vi.fn().mockReturnValue({ delete: remove });
    mocks.getSupabaseAdmin.mockReturnValue({ from });

    await expect(cleanupExpiredRateLimits()).resolves.toEqual({ cleaned: 2 });
    expect(from).toHaveBeenCalledWith("rate_limits");
    expect(remove).toHaveBeenCalledTimes(1);
    expect(lt).toHaveBeenCalledWith("reset_at", expect.any(String));
    expect(select).toHaveBeenCalledWith("key");
  });

  it("mengembalikan 502 saat pembersihan gagal", async () => {
    const select = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });
    const lt = vi.fn().mockReturnValue({ select });
    const from = vi.fn().mockReturnValue({ delete: vi.fn().mockReturnValue({ lt }) });
    mocks.getSupabaseAdmin.mockReturnValue({ from });
    await expect(cleanupExpiredRateLimits()).rejects.toMatchObject({ status: 502, code: "DB_DELETE_FAILED" });
  });
});
