import { describe, expect, it } from "vitest";
import { assertSameOrigin, parseAppOrigin } from "@/lib/admin/origin";
import { AppError } from "@/lib/http";

type EnvKey = "APP_ORIGIN" | "VERCEL_ENV";

function withEnv(values: Partial<Record<EnvKey, string | undefined>>, fn: () => void) {
  const previous: Partial<Record<EnvKey, string | undefined>> = {};
  for (const key of Object.keys(values) as EnvKey[]) {
    previous[key] = process.env[key];
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(values) as EnvKey[]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

function expectAppError(fn: () => void, status: number, code: string) {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppError);
  expect(caught).toMatchObject({ status, code });
}

describe("validasi APP_ORIGIN", () => {
  it("menerima origin HTTPS production/preview dan origin lokal http", () => {
    expect(parseAppOrigin("https://kromatik-photo.vercel.app", "production")).toBe(
      "https://kromatik-photo.vercel.app",
    );
    expect(parseAppOrigin("https://preview.example.com/", "preview")).toBe("https://preview.example.com");
    expect(parseAppOrigin("http://localhost:3000", undefined)).toBe("http://localhost:3000");
    expect(parseAppOrigin("http://localhost:3000", "development")).toBe("http://localhost:3000");
  });

  it("menolak http di production/preview dan URL dengan path, query, hash, atau credential", () => {
    expect(parseAppOrigin("http://localhost:3000", "production")).toBeNull();
    expect(parseAppOrigin("http://preview.example.com", "preview")).toBeNull();
    expect(parseAppOrigin("https://example.com/admin", "production")).toBeNull();
    expect(parseAppOrigin("https://example.com?a=1", "production")).toBeNull();
    expect(parseAppOrigin("https://example.com#hash", "production")).toBeNull();
    expect(parseAppOrigin("https://user:pass@example.com", "production")).toBeNull();
    expect(parseAppOrigin("ftp://example.com", undefined)).toBeNull();
    expect(parseAppOrigin("", "production")).toBeNull();
    expect(parseAppOrigin("bukan url", "production")).toBeNull();
  });
});

describe("assertSameOrigin untuk mutasi admin", () => {
  it("mewajibkan Origin dan menolak request lintas situs", () => {
    withEnv({ APP_ORIGIN: "https://kromatik-photo.vercel.app", VERCEL_ENV: "production" }, () => {
      expectAppError(
        () => assertSameOrigin(new Request("https://kromatik-photo.vercel.app/api/admin/templates", { method: "POST" })),
        403,
        "CSRF_REJECTED",
      );

      expectAppError(
        () =>
          assertSameOrigin(
            new Request("https://kromatik-photo.vercel.app/api/admin/templates", {
              method: "POST",
              headers: {
                origin: "https://kromatik-photo.vercel.app",
                "sec-fetch-site": "cross-site",
              },
            }),
          ),
        403,
        "CSRF_REJECTED",
      );
    });
  });

  it("menerima Origin yang cocok dengan APP_ORIGIN atau host publik", () => {
    withEnv({ APP_ORIGIN: "https://kromatik-photo.vercel.app", VERCEL_ENV: "production" }, () => {
      expect(() =>
        assertSameOrigin(
          new Request("https://kromatik-photo.vercel.app/api/admin/templates", {
            method: "POST",
            headers: { origin: "https://kromatik-photo.vercel.app" },
          }),
        ),
      ).not.toThrow();

      expect(() =>
        assertSameOrigin(
          new Request("http://internal.local/api/admin/templates", {
            method: "POST",
            headers: {
              origin: "https://preview.example.com",
              "x-forwarded-host": "preview.example.com",
              "x-forwarded-proto": "https",
            },
          }),
        ),
      ).not.toThrow();
    });
  });

  it("menolak Origin lain, Origin dengan path/credential, dan APP_ORIGIN tidak valid", () => {
    withEnv({ APP_ORIGIN: "https://kromatik-photo.vercel.app", VERCEL_ENV: "production" }, () => {
      for (const origin of [
        "https://evil.example",
        "https://kromatik-photo.vercel.app/path",
        "https://user:pass@kromatik-photo.vercel.app",
      ]) {
        expectAppError(
          () =>
            assertSameOrigin(
              new Request("https://kromatik-photo.vercel.app/api/admin/templates", {
                method: "POST",
                headers: { origin },
              }),
            ),
          403,
          "CSRF_REJECTED",
        );
      }
    });

    withEnv({ APP_ORIGIN: "http://kromatik-photo.vercel.app", VERCEL_ENV: "production" }, () => {
      expectAppError(
        () =>
          assertSameOrigin(
            new Request("https://kromatik-photo.vercel.app/api/admin/templates", {
              method: "POST",
              headers: { origin: "https://kromatik-photo.vercel.app" },
            }),
          ),
        503,
        "APP_ORIGIN_INVALID",
      );
    });

    withEnv({ APP_ORIGIN: undefined, VERCEL_ENV: undefined }, () => {
      expectAppError(
        () =>
          assertSameOrigin(
            new Request("http://localhost:3000/api/admin/templates", {
              method: "POST",
              headers: { origin: "http://localhost:3000" },
            }),
          ),
        503,
        "APP_ORIGIN_INVALID",
      );
    });
  });
});
