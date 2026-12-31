import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Wordmark } from "@/components/wordmark";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { getAdminUser, isSupabaseAuthConfigured } from "@/lib/supabase/auth";

export const metadata: Metadata = {
  title: "Login admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  if (await getAdminUser()) redirect("/admin/templates");

  const params = await searchParams;
  const configured = isSupabaseAuthConfigured();
  const initialError =
    params.error === "config"
      ? "Admin belum aktif karena konfigurasi Supabase belum lengkap"
      : params.next && !params.next.startsWith("/admin")
        ? "Tujuan setelah login tidak valid"
        : null;

  return (
    <main className="flex min-h-dvh items-center justify-center bg-neutral-50 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Wordmark />
          <div className="flex shrink-0 items-center gap-3">
            <Link
              href="/"
              className="shrink-0 whitespace-nowrap text-xs text-neutral-500 hover:text-neutral-900"
            >
              ← Web
            </Link>
            <span className="badge hidden sm:inline-flex">Khusus admin</span>
          </div>
        </div>
        <div className="card p-5 shadow-card sm:p-6">
          <span className="grid size-11 place-items-center rounded-base bg-neutral-100 text-neutral-900">
            <ShieldCheck size={21} aria-hidden="true" />
          </span>
          <h1 className="mt-4 font-heading text-2xl font-semibold tracking-[-0.03em] text-neutral-900">
            Masuk panel admin
          </h1>
          <p className="mt-2 text-sm leading-6 text-neutral-500">
            Panel ini hanya untuk admin Kromatik. Pengguna publik tidak membutuhkan akun
          </p>
          <div className="mt-5">
            {configured ? (
              <AdminLoginForm initialError={initialError} nextPath={params.next} />
            ) : (
              <div className="rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-xs leading-6 text-neutral-600">
                <p className="font-medium text-neutral-900">Supabase belum dikonfigurasi</p>
                <p className="mt-1">
                  Isi environment berikut di server/Vercel:{" "}
                  <code>NEXT_PUBLIC_SUPABASE_URL</code>, <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,{" "}
                  <code>SUPABASE_SERVICE_ROLE_KEY</code>, dan <code>ADMIN_EMAILS</code>. Lalu jalankan{" "}
                  <code>npm run db:migrate</code> dan buat user admin di Supabase Auth
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
