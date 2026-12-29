import { describe, expect, it } from "vitest";
import {
  isResultContentType,
  resultContentTypeOrDefault,
  resultExtensionForContentType,
  resultFilename,
} from "@/lib/result-format";

describe("format hasil", () => {
  it("hanya mengizinkan whitelist content-type", () => {
    expect(isResultContentType("image/webp")).toBe(true);
    expect(isResultContentType("image/jpeg")).toBe(true);
    expect(isResultContentType("image/png")).toBe(true);
    expect(isResultContentType("image/svg+xml")).toBe(false);
    expect(isResultContentType("text/html")).toBe(false);
    expect(resultContentTypeOrDefault(null)).toBe("image/jpeg");
    expect(resultContentTypeOrDefault("image/gif")).toBe("image/jpeg");
    expect(resultContentTypeOrDefault("image/webp")).toBe("image/webp");
  });

  it("memetakan ekstensi dan nama unduhan sesuai content-type", () => {
    expect(resultExtensionForContentType("image/webp")).toBe("webp");
    expect(resultExtensionForContentType("image/jpeg")).toBe("jpg");
    expect(resultExtensionForContentType("image/png")).toBe("png");
    expect(resultExtensionForContentType("lainnya")).toBe("jpg");
    expect(resultFilename("abcDEF1234", "image/webp")).toBe("kromatik-abcDEF1234.webp");
    expect(resultFilename("abcDEF1234", "image/jpeg")).toBe("kromatik-abcDEF1234.jpg");
    expect(resultFilename("abcDEF1234", "image/png")).toBe("kromatik-abcDEF1234.png");
  });
});
