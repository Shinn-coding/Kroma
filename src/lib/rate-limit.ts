import { createHmac } from "node:crypto";
import { AppError } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";

interface HeaderSource {
  get(name: string): string | null;
}

interface RateLimitRow {
  allowed: boolean;
  remaining: number;
  reset_at: string;
}

export function getRateLimitSecret(): string {
  const secret = process.env.RATE_LIMIT_HMAC_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new AppError(
      "Layanan rate limit belum dikonfigurasi",
      503,
      "RATE_LIMIT_NOT_CONFIGURED",
    );
  }
  return secret;
}

export function hashRateLimitKey(secret: string, scope: string, clientId: string): string {
  return createHmac("sha256", secret).update(`${scope}\n${clientId}`).digest("hex");
}

export function getClientId(headers: HeaderSource): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export interface EnforceRateLimitInput {
  scope: string;
  headers: HeaderSource;
  limit: number;
  windowSeconds: number;
}

export async function enforceRateLimit({
  scope,
  headers,
  limit,
  windowSeconds,
}: EnforceRateLimitInput): Promise<void> {
  const secret = getRateLimitSecret();
  const key = hashRateLimitKey(secret, scope, getClientId(headers));

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new AppError("Layanan rate limit sedang tidak tersedia. Coba lagi sebentar lagi", 503, "RATE_LIMIT_UNAVAILABLE");
  }

  let data: RateLimitRow[] | null = null;
  let errorMessage: string | null = null;
  try {
    const result = await supabase.rpc("check_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (result.error) {
      errorMessage = result.error.message;
    } else {
      data = result.data as RateLimitRow[] | null;
    }
  } catch (error) {
    errorMessage = error instanceof Error ? error.message : "unknown error";
  }

  if (errorMessage || !Array.isArray(data) || data.length !== 1 || typeof data[0]?.allowed !== "boolean") {
    console.error("Rate limit RPC gagal:", errorMessage ?? "respons tidak valid");
    throw new AppError("Layanan rate limit sedang tidak tersedia. Coba lagi sebentar lagi", 503, "RATE_LIMIT_UNAVAILABLE");
  }

  if (!data[0].allowed) {
    throw new AppError("Terlalu banyak permintaan. Coba lagi sebentar lagi", 429, "RATE_LIMITED");
  }
}

export async function cleanupExpiredRateLimits(): Promise<{ cleaned: number }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new AppError("Supabase belum dikonfigurasi", 503, "SUPABASE_NOT_CONFIGURED");
  }
  const { data, error } = await supabase
    .from("rate_limits")
    .delete()
    .lt("reset_at", new Date().toISOString())
    .select("key");
  if (error) {
    console.error("Gagal membersihkan rate limit kedaluwarsa:", error.message);
    throw new AppError("Gagal membersihkan rate limit kedaluwarsa", 502, "DB_DELETE_FAILED");
  }
  return { cleaned: data?.length ?? 0 };
}
