import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Wordmark } from "@/components/wordmark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200 bg-background">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Wordmark />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
          <Link
            href="/#template"
            className="rounded-base px-3 py-2 text-sm text-neutral-600 transition-colors duration-150 hover:bg-neutral-100 hover:text-neutral-900"
          >
            Template
          </Link>
          <Link
            href="/#hasil"
            className="rounded-base px-3 py-2 text-sm text-neutral-600 transition-colors duration-150 hover:bg-neutral-100 hover:text-neutral-900"
          >
            Hasil
          </Link>
          <Link
            href="/#duo"
            className="rounded-base px-3 py-2 text-sm text-neutral-600 transition-colors duration-150 hover:bg-neutral-100 hover:text-neutral-900"
          >
            Duo LDR
          </Link>
          <Link
            href="/#cara-kerja"
            className="rounded-base px-3 py-2 text-sm text-neutral-600 transition-colors duration-150 hover:bg-neutral-100 hover:text-neutral-900"
          >
            Cara kerja
          </Link>
        </nav>
        <Link href="/#template" className="btn btn-primary">
          Mulai foto
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}
