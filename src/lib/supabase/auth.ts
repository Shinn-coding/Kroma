import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { AppError } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

export function getSupabaseAuthConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function getAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getAdminEmails().includes(email.trim().toLowerCase());
}

export interface AdminUser {
  id: string;
  email: string;
}

export async function createAuthServerClient() {
  const config = getSupabaseAuthConfig();
  if (!config) return null;
  const cookieStore = await cookies();

  return createServerClient(config.url, config.anonKey, {
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Component tidak boleh menulis cookie; middleware yang menyegarkan sesi.
        }
      },
    },
  });
}

export async function getAdminUser(): Promise<AdminUser | null> {
  const supabase = await createAuthServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email || !isAllowedAdminEmail(data.user.email)) return null;
  return { id: data.user.id, email: data.user.email };
}

export async function requireAdminApi(): Promise<{ user: AdminUser; supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>> }> {
  if (!isSupabaseAuthConfigured()) {
    throw new AppError(
      "Supabase belum dikonfigurasi. Isi NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, dan ADMIN_EMAILS.",
      503,
      "SUPABASE_NOT_CONFIGURED",
    );
  }
  const user = await getAdminUser();
  if (!user) throw new AppError("Akses admin diperlukan. Silakan login ulang.", 401, "UNAUTHORIZED");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new AppError("Supabase service role belum dikonfigurasi.", 503, "SUPABASE_NOT_CONFIGURED");
  return { user, supabase };
}

