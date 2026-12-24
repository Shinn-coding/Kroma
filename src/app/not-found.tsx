import Link from "next/link";
import { Aperture, ArrowLeft } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="container-page flex min-h-[65svh] flex-col items-center justify-center py-16 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-900">
          <Aperture size={24} aria-hidden="true" />
        </span>
        <p className="section-kicker mt-5">404</p>
        <h1 className="mt-2 font-heading text-[30px] font-semibold tracking-[-0.03em] text-neutral-900">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-2 max-w-md text-neutral-500">
          Template atau halaman yang kamu cari tidak tersedia. Coba pilih template lain dari galeri.
        </p>
        <Link href="/#template" className="btn btn-primary mt-6">
          <ArrowLeft size={16} aria-hidden="true" />
          Lihat galeri template
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}
