import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Aperture, ArrowLeft } from "lucide-react";
import { ResultActions } from "@/components/result/result-actions";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { AppError } from "@/lib/http";
import { resultFilename } from "@/lib/result-format";
import { getResultPageData } from "@/lib/services/results";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  try {
    const data = await getResultPageData(slug);
    if (!data) return { title: "Hasil foto", robots: { index: false, follow: false } };
    const title = `Hasil ${data.templateName}`;
    const description = `Lihat dan unduh hasil photobooth ${data.templateName} dari Kromatik`;
    return {
      title,
      description,
      robots: { index: false, follow: false },
      openGraph: {
        title: `${title} · Kromatik`,
        description,
        images: [{ url: data.imageUrl, width: data.width, height: data.height, alt: title }],
      },
      twitter: {
        card: "summary_large_image",
        title: `${title} · Kromatik`,
        description,
        images: [data.imageUrl],
      },
    };
  } catch {
    return { title: "Hasil foto", robots: { index: false, follow: false } };
  }
}

function UnavailableResult() {
  return (
    <>
      <SiteHeader />
      <main className="container-page flex min-h-[65svh] flex-col items-center justify-center py-16 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-900">
          <Aperture size={24} aria-hidden="true" />
        </span>
        <h1 className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.03em] text-neutral-900">
          Link hasil belum bisa dibuka
        </h1>
        <p className="mt-2 max-w-lg text-neutral-500">
          Fitur berbagi link membutuhkan koneksi Supabase yang sudah dikonfigurasi. Kamu tetap bisa memakai photobooth dan
          mengunduh hasil langsung dari halaman studio
        </p>
        <Link href="/#template" className="btn btn-secondary mt-6">
          <ArrowLeft size={16} aria-hidden="true" />
          Kembali ke galeri
        </Link>
      </main>
      <SiteFooter />
    </>
  );
}

export default async function ResultPage({ params }: PageProps) {
  const { slug } = await params;

  let data;
  try {
    data = await getResultPageData(slug);
  } catch (error) {
    if (error instanceof AppError && (error.code === "SUPABASE_NOT_CONFIGURED" || error.code === "DB_READ_FAILED")) {
      return <UnavailableResult />;
    }
    throw error;
  }

  if (!data) notFound();

  const filename = resultFilename(data.slug, data.contentType);
  const createdLabel = new Date(data.createdAt).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <>
      <SiteHeader />
      <main className="container-page py-8 sm:py-12">
        <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-7">
            <div className="flex min-h-[320px] items-center justify-center overflow-hidden rounded-base border border-neutral-200 bg-neutral-50 p-4 sm:p-6">
              <img
                src={data.imageUrl}
                alt={`Hasil photobooth template ${data.templateName}`}
                width={data.width}
                height={data.height}
                className="h-auto max-h-[74svh] w-auto max-w-full rounded-[4px] shadow-card"
              />
            </div>
          </div>
          <aside className="lg:col-span-5">
            <div className="card p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge badge-blue">Hasil siap</span>
                <span className="text-sm text-neutral-500">{data.templateName}</span>
              </div>
              <h1 className="mt-3 font-heading text-[30px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900">
                Momen kamu sudah jadi
              </h1>
              <p className="mt-2 text-sm leading-6 text-neutral-500">
                Unduh file fotonya atau salin link di bawah untuk dibagikan. Siapa pun yang punya link ini bisa melihat
                hasil yang sama
              </p>
              <p className="mt-3 text-xs text-neutral-500">
                Dibuat {createdLabel}
                {data.expiresAt
                  ? ` · berlaku sampai ${new Date(data.expiresAt).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}`
                  : ""}
              </p>

              <div className="mt-5">
                <ResultActions
                  slug={data.slug}
                  templateSlug={data.templateSlug}
                  downloadUrl={data.downloadUrl}
                  imageUrl={data.imageUrl}
                  filename={filename}
                />
              </div>

              <p className="mt-4 text-xs leading-5 text-neutral-500">
                Link ini bersifat privat dan tidak diindeks mesin pencari. Siapa pun yang memegang link dapat membuka
                hasilnya sampai masa berlakunya habis. Pemilik dapat mencabut link dari beranda
              </p>
            </div>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
