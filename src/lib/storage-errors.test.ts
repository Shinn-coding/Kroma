import { describe, expect, it } from "vitest";
import { isStorageObjectMissingError } from "@/lib/storage-errors";

describe("klasifikasi error hapus Storage", () => {
  it("menganggap null dan objek yang sudah hilang sebagai sukses idempoten", () => {
    expect(isStorageObjectMissingError(null)).toBe(true);
    expect(isStorageObjectMissingError({ code: "NoSuchKey", status: 400 })).toBe(true);
    expect(isStorageObjectMissingError({ code: "NotFound" })).toBe(true);
    expect(isStorageObjectMissingError({ statusCode: "not_found" })).toBe(true);
    expect(isStorageObjectMissingError({ status: 404 })).toBe(true);
  });

  it("tidak menganggap bucket hilang, auth gagal, atau error server sebagai sukses", () => {
    expect(isStorageObjectMissingError({ code: "NoSuchBucket", status: 404 })).toBe(false);
    expect(isStorageObjectMissingError({ statusCode: "AccessDenied", status: 404 })).toBe(false);
    expect(isStorageObjectMissingError({ code: "InvalidJWT", status: 403 })).toBe(false);
    expect(isStorageObjectMissingError({ status: 500 })).toBe(false);
    expect(isStorageObjectMissingError({ code: "InternalError" })).toBe(false);
  });
});
