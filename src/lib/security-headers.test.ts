import { describe, expect, it } from "vitest";
import { buildSecurityHeaders } from "@/lib/security-headers";

function headerMap(headers: Array<{ key: string; value: string }>) {
  return new Map(headers.map((header) => [header.key, header.value]));
}

describe("security headers", () => {
  it("memasang header dasar, Permissions-Policy, dan CSP Report-Only", () => {
    const map = headerMap(buildSecurityHeaders({ vercelEnv: "production", supabaseUrl: "https://proyek.supabase.co" }));
    expect(map.get("X-Content-Type-Options")).toBe("nosniff");
    expect(map.get("X-Frame-Options")).toBe("DENY");
    expect(map.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(map.get("Permissions-Policy")).toBe(
      "camera=(self), microphone=(), geolocation=(), payment=()",
    );
    expect(map.has("Content-Security-Policy")).toBe(false);
    const csp = map.get("Content-Security-Policy-Report-Only") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("https://proyek.supabase.co");
  });

  it("HSTS hanya dikirim di production", () => {
    const production = headerMap(buildSecurityHeaders({ vercelEnv: "production" }));
    expect(production.get("Strict-Transport-Security")).toContain("max-age=63072000");

    const preview = headerMap(buildSecurityHeaders({ vercelEnv: "preview" }));
    expect(preview.has("Strict-Transport-Security")).toBe(false);

    const local = headerMap(buildSecurityHeaders({}));
    expect(local.has("Strict-Transport-Security")).toBe(false);
  });
});
