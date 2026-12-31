import Link from "next/link";
import { Aperture } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="border-t border-neutral-200">
      <div className="container-page flex flex-col gap-6 py-10 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-sm">
          <Link href="/" className="inline-flex items-center gap-2.5 rounded-base" aria-label="Kromatik — beranda">
            <span className="grid size-8 place-items-center rounded-base bg-primary-500 text-on-primary">
              <Aperture size={18} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-[-0.03em] text-neutral-900">Kromatik</span>
          </Link>
          <p className="mt-3 text-sm text-neutral-500">
            Photobooth web gratis untuk momen solo maupun berdua jarak jauh
          </p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-neutral-600">
          <Link href="/#hasil" className="rounded-base py-1 transition-colors duration-150 hover:text-neutral-900">
            Hasil terakhir
          </Link>
          <Link href="/#cara-kerja" className="rounded-base py-1 transition-colors duration-150 hover:text-neutral-900">
            Cara kerja
          </Link>
          <Link href="/#template" className="rounded-base py-1 transition-colors duration-150 hover:text-neutral-900">
            Template
          </Link>
          <Link href="/#duo" className="rounded-base py-1 transition-colors duration-150 hover:text-neutral-900">
            Duo LDR
          </Link>
          <Link href="/lisensi" className="rounded-base py-1 transition-colors duration-150 hover:text-neutral-900">
            Lisensi
          </Link>
        </div>
      </div>
      <div className="border-t border-neutral-200">
        <div className="container-page flex flex-col gap-2 pt-5 pb-20 text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between sm:py-5">
          <p>© {new Date().getFullYear()} Kromatik. Gratis, tanpa login</p>
          <p>Hasil solo tersimpan lokal; unggah hanya saat kamu membagikan link privat</p>
        </div>
      </div>
    </footer>
  );
}
