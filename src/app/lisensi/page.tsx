import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, Scale } from "lucide-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Lisensi",
  description: "Lisensi MIT untuk Kromatik, beserta izin penggunaan, syarat, dan batasan",
};

const permissions = [
  "Memakai Kromatik untuk keperluan pribadi maupun komersial",
  "Menyalin dan mendistribusikan kode sumber",
  "Mengubah, menggabungkan, dan mengembangkan kode",
  "Menerbitkan ulang karya turunan dengan lisensi yang sama",
];

const conditions = [
  "Sertakan hak cipta dan izin lisensi pada setiap salinan atau bagian penting",
  "Jangan menghapus atau menyembunyikan pemberitahuan lisensi",
  "Gunakan perangkat lunak apa adanya tanpa jaminan dari pembuat",
];

const licenseText = `MIT License

Copyright (c) 2026 Kromatik

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export default function LicensePage() {
  return (
    <>
      <SiteHeader />
      <main className="container-page py-10 sm:py-14">
        <div className="max-w-3xl">
          <span className="grid size-12 place-items-center rounded-base bg-neutral-100 text-neutral-900">
            <Scale size={22} aria-hidden="true" />
          </span>
          <p className="section-kicker mt-5">Lisensi</p>
          <h1 className="mt-2 font-heading text-[32px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[40px]">
            Lisensi MIT
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-neutral-600">
            Kromatik dirilis dengan lisensi MIT. Kamu bebas memakai, menyalin, mengubah, dan mendistribusikan kode ini
            selama pemberitahuan hak cipta dan lisensi tetap disertakan
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="badge badge-blue">MIT License</span>
            <span className="badge">© 2026 Kromatik</span>
          </div>
        </div>

        <div className="mt-9 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="card overflow-hidden">
            <div className="border-b border-neutral-200 px-5 py-4 sm:px-6">
              <h2 className="font-heading text-lg font-semibold text-neutral-900">Teks lisensi</h2>
            </div>
            <pre className="whitespace-pre-wrap break-words px-5 py-5 font-sans text-sm leading-6 text-neutral-700 sm:px-6">
              {licenseText}
            </pre>
          </section>

          <aside className="grid content-start gap-5">
            <section className="card p-5">
              <h2 className="font-heading text-lg font-semibold text-neutral-900">Yang kamu dapat</h2>
              <ul className="mt-3 grid gap-2.5 text-sm leading-6 text-neutral-600">
                {permissions.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check size={16} className="mt-1 shrink-0 text-neutral-900" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card p-5">
              <h2 className="font-heading text-lg font-semibold text-neutral-900">Syarat dan batasan</h2>
              <ul className="mt-3 grid gap-2.5 text-sm leading-6 text-neutral-600">
                {conditions.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-neutral-400" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 border-t border-neutral-200 pt-3 text-xs leading-5 text-neutral-500">
                Ringkasan ini bukan pengganti teks lisensi lengkap
              </p>
            </section>

            <Link href="/" className="btn btn-secondary">
              <ArrowLeft size={16} aria-hidden="true" />
              Kembali ke beranda
            </Link>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
