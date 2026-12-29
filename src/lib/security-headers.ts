export interface SecurityHeader {
  key: string;
  value: string;
}

function supabaseOrigins(supabaseUrl?: string): string {
  const sources = new Set<string>(["https://*.supabase.co"]);
  if (supabaseUrl) {
    try {
      const url = new URL(supabaseUrl);
      if (url.protocol === "https:") sources.add(url.origin);
    } catch {
      // URL env tidak valid; tetap pakai wildcard Supabase.
    }
  }
  return [...sources].join(" ");
}

export function buildContentSecurityPolicyReportOnly(supabaseUrl?: string): string {
  const supabase = supabaseOrigins(supabaseUrl);
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${supabase}`,
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self' ws: wss: ${supabase}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
  ].join("; ");
}

export function buildSecurityHeaders(options: {
  vercelEnv?: string;
  supabaseUrl?: string;
}): SecurityHeader[] {
  const headers: SecurityHeader[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-XSS-Protection", value: "0" },
    {
      key: "Permissions-Policy",
      value: "camera=(self), microphone=(), geolocation=(), payment=()",
    },
    {
      key: "Content-Security-Policy-Report-Only",
      value: buildContentSecurityPolicyReportOnly(options.supabaseUrl),
    },
  ];

  if (options.vercelEnv === "production") {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains; preload",
    });
  }
  return headers;
}
