import { AppError } from "@/lib/http";

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (url.pathname !== "/" || url.search || url.hash) return null;
    if (!url.origin || url.origin === "null") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Validasi APP_ORIGIN. Di Vercel production/preview wajib https; lokal boleh
 * http agar `npm run start` dengan http://localhost:3000 tetap berfungsi.
 */
export function parseAppOrigin(value: string | undefined, vercelEnv: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.pathname !== "/" || url.search || url.hash) return null;
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if ((vercelEnv === "production" || vercelEnv === "preview") && url.protocol !== "https:") return null;
  return url.origin;
}

export function getAppOrigin(): string {
  const origin = parseAppOrigin(process.env.APP_ORIGIN, process.env.VERCEL_ENV);
  if (!origin) {
    throw new AppError("Konfigurasi APP_ORIGIN tidak valid", 503, "APP_ORIGIN_INVALID");
  }
  return origin;
}

function requestPublicOrigin(request: Request): string | null {
  let requestUrl: URL | null = null;
  try {
    requestUrl = new URL(request.url);
  } catch {
    requestUrl = null;
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  if (!host) return requestUrl?.origin ?? null;

  const protoHeader = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const proto = protoHeader || (requestUrl ? requestUrl.protocol.replace(":", "") : "https");
  return normalizeOrigin(`${proto}://${host}`);
}

/** Mutasi admin wajib membawa Origin yang cocok dengan APP_ORIGIN atau host publik. */
export function assertSameOrigin(request: Request): void {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    throw new AppError("Permintaan lintas situs ditolak", 403, "CSRF_REJECTED");
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    throw new AppError("Origin permintaan wajib ada", 403, "CSRF_REJECTED");
  }
  const origin = normalizeOrigin(originHeader);
  if (!origin) {
    throw new AppError("Origin permintaan tidak valid", 403, "CSRF_REJECTED");
  }

  const appOrigin = getAppOrigin();
  const publicOrigin = requestPublicOrigin(request);
  if (origin !== appOrigin && origin !== publicOrigin) {
    throw new AppError("Origin permintaan tidak valid", 403, "CSRF_REJECTED");
  }
}
