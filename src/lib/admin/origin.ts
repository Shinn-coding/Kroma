import { AppError } from "@/lib/http";

export function assertSameOrigin(request: Request): void {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site") {
    throw new AppError("Permintaan lintas situs ditolak.", 403, "CSRF_REJECTED");
  }
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const realOrigin = new URL(request.url).origin;
  const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  const expected = host ? `${proto}://${host}` : realOrigin;
  if (origin !== expected && origin !== realOrigin) {
    throw new AppError("Origin permintaan tidak valid.", 403, "CSRF_REJECTED");
  }
}

export function assertRequestBodySize(request: Request, maxBytes: number): void {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new AppError("Body permintaan terlalu besar.", 413, "PAYLOAD_TOO_LARGE");
  }
}
