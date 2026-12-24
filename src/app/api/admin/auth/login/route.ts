import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, apiError } from "@/lib/http";
import { assertRequestBodySize, assertSameOrigin } from "@/lib/admin/origin";
import {
  createAuthServerClient,
  isAllowedAdminEmail,
  isSupabaseAuthConfigured,
} from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const loginSchema = z.object({
  email: z.string().trim().email("Email tidak valid.").max(254),
  password: z.string().min(1, "Password wajib diisi.").max(256),
});

interface Attempt {
  count: number;
  resetAt: number;
}

const attempts = new Map<string, Attempt>();

function clientKey(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  );
}

function checkRateLimit(key: string) {
  const now = Date.now();
  if (attempts.size > 2000) {
    for (const [entryKey, entry] of attempts) {
      if (entry.resetAt <= now) attempts.delete(entryKey);
    }
  }
  const current = attempts.get(key);
  if (current && current.resetAt > now && current.count >= 6) {
    throw new AppError("Terlalu banyak percobaan login. Coba lagi sebentar lagi.", 429, "RATE_LIMITED");
  }
}

function recordFailure(key: string) {
  const now = Date.now();
  const current = attempts.get(key);
  if (!current || current.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + 60_000 });
  } else {
    current.count += 1;
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    assertRequestBodySize(request, 4096);
    if (!isSupabaseAuthConfigured()) {
      throw new AppError(
        "Supabase Auth belum dikonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, dan ADMIN_EMAILS.",
        503,
        "SUPABASE_NOT_CONFIGURED",
      );
    }

    const key = clientKey(request);
    checkRateLimit(key);

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      throw new AppError("Format JSON tidak valid.", 400, "INVALID_JSON");
    }
    const parsed = loginSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Data login tidak valid.", 400, "INVALID_INPUT");
    }

    const supabase = await createAuthServerClient();
    if (!supabase) throw new AppError("Supabase Auth belum dikonfigurasi.", 503, "SUPABASE_NOT_CONFIGURED");

    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
    });
    if (error || !data.user?.email) {
      recordFailure(key);
      throw new AppError("Email atau password salah.", 401, "INVALID_CREDENTIALS");
    }
    if (!isAllowedAdminEmail(data.user.email)) {
      recordFailure(key);
      await supabase.auth.signOut();
      throw new AppError("Akun ini tidak terdaftar sebagai admin.", 403, "NOT_ADMIN");
    }

    attempts.delete(key);
    return NextResponse.json({ ok: true, email: data.user.email }, { headers: NO_STORE });
  } catch (error) {
    return apiError(error);
  }
}
