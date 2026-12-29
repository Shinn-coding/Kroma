import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Users } from "lucide-react";
import { DuoRoom } from "@/components/duo/duo-room";
import { Wordmark } from "@/components/wordmark";
import { AppError } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getDuoRoomView } from "@/lib/services/duo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Room duo",
  description: "Lengkapi sisi foto kamu dan bagikan hasil photobooth duo",
  robots: { index: false, follow: false },
};

type PageProps = { params: Promise<{ code: string }> };

export default async function DuoRoomPage({ params }: PageProps) {
  const { code } = await params;
  const normalized = code.toUpperCase();

  try {
    const requestHeaders = await headers();
    await enforceRateLimit({
      scope: "duo-room-page",
      headers: requestHeaders,
      limit: 60,
      windowSeconds: 60,
    });
    const room = await getDuoRoomView(normalized);
    return <DuoRoom key={room.code} initialRoom={room} />;
  } catch (error) {
    if (error instanceof AppError) {
      if (error.status === 400 || error.status === 404) notFound();
      return (
        <div className="min-h-dvh bg-background">
          <header className="border-b border-neutral-200">
            <div className="container-page flex h-16 items-center">
              <Wordmark />
            </div>
          </header>
          <main className="container-page flex min-h-[65svh] flex-col items-center justify-center py-16 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-900">
              <Users size={24} aria-hidden="true" />
            </span>
            <h1 className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.03em] text-neutral-900">
              Room duo belum bisa dibuka
            </h1>
            <p className="mt-2 max-w-lg text-neutral-500">{error.message}</p>
            <Link href="/#template" className="btn btn-secondary mt-6">
              <ArrowLeft size={16} aria-hidden="true" />
              Kembali ke galeri
            </Link>
          </main>
        </div>
      );
    }
    throw error;
  }
}
