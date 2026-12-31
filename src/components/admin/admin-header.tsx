"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutGrid, LogOut, SlidersHorizontal } from "lucide-react";
import { Wordmark } from "@/components/wordmark";

export function AdminHeader({ email }: { email: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/admin/auth/logout", { method: "POST" });
    } catch {
      // Tetap arahkan ke halaman login.
    } finally {
      router.replace("/admin/login");
      router.refresh();
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200 bg-background">
      <div className="container-page flex min-h-16 flex-wrap items-center justify-between gap-3 py-2 lg:h-16 lg:flex-nowrap lg:py-0">
        <div className="flex items-center gap-2">
          <Link href="/" className="hidden text-xs text-neutral-500 hover:text-neutral-900 sm:inline">
            ← Situs
          </Link>
          <span className="hidden h-5 w-px bg-neutral-200 sm:block" aria-hidden="true" />
          <Wordmark />
          <span className="badge badge-blue ml-1">Admin</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 lg:flex-nowrap">
          <Link
            href="/admin/templates"
            className={`btn px-3 ${
              pathname === "/admin/templates" ? "btn-secondary" : "btn-ghost"
            }`}
          >
            <LayoutGrid size={16} aria-hidden="true" />
            Template
          </Link>
          <Link
            href="/admin/kalibrasi"
            className={`btn px-3 ${
              pathname.startsWith("/admin/kalibrasi") ? "btn-secondary" : "btn-ghost"
            }`}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            Kalibrasi
          </Link>
          <span className="hidden max-w-[200px] truncate px-2 text-xs text-neutral-500 xl:inline" title={email}>
            {email}
          </span>
          <button type="button" className="btn btn-ghost px-3" onClick={() => void logout()} disabled={loggingOut}>
            <LogOut size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{loggingOut ? "Keluar..." : "Keluar"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
