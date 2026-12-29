import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError, apiError } from "@/lib/http";
import { assertSameOrigin } from "@/lib/admin/origin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ADMIN_LOGIN_BODY_LIMIT, parseLimitedJson } from "@/lib/request-body";
import {
  createAuthServerClient,
  isAllowedAdminEmail,
  isSupabaseAuthConfigured,
} from "@/lib/supabase/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const loginSchema = z.object({
  email: z.string().trim().email("Email tidak valid").max(254),
  password: z.string().min(1, "Password wajib diisi").max(256),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await enforceRateLimit({
      scope: "admin-login",
      headers: request.headers,
      limit: 5,
      windowSeconds: 60,
    });

    if (!isSupabaseAuthConfigured()) {
      throw new AppError(
        "Supabase Auth belum dikonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, dan ADMIN_EMAILS",
        503,
        "SUPABASE_NOT_CONFIGURED",
      );
    }

    const payload = await parseLimitedJson(request, ADMIN_LOGIN_BODY_LIMIT);
    const parsed = loginSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message ?? "Data login tidak valid", 400, "INVALID_INPUT");
    }

    const supabase = await createAuthServerClient();
    if (!supabase) throw new AppError("Supabase Auth belum dikonfigurasi", 503, "SUPABASE_NOT_CONFIGURED");

    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
    });
    if (error || !data.user?.email) {
      throw new AppError("Email atau password salah", 401, "INVALID_CREDENTIALS");
    }
    if (!isAllowedAdminEmail(data.user.email)) {
      await supabase.auth.signOut();
      throw new AppError("Akun ini tidak terdaftar sebagai admin", 403, "NOT_ADMIN");
    }

    return NextResponse.json({ ok: true, email: data.user.email }, { headers: NO_STORE });
  } catch (error) {
    return apiError(error);
  }
}
