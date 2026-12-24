import { describe, expect, it } from "vitest";
import { generateOwnerToken, generateResultSlug, generateRoomCode, hashToken } from "@/lib/ids";

describe("generator ID", () => {
  it("slug hasil cocok dengan check constraint database", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(generateResultSlug()).toMatch(/^[A-Za-z0-9_-]{8,32}$/);
    }
  });

  it("kode room 8 karakter tanpa huruf/angka ambigu", () => {
    for (let i = 0; i < 50; i += 1) {
      const code = generateRoomCode();
      expect(code).toMatch(/^[A-Z0-9]{8}$/);
      expect(code).not.toMatch(/[01IO]/);
    }
  });

  it("token pemilik acak dan hash SHA-256 deterministik", () => {
    const token = generateOwnerToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{24,64}$/);
    expect(token).not.toBe(generateOwnerToken());
    const hash = hashToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hash);
    expect(hash).not.toContain(token);
  });
});
