"use client";

import { useEffect, useRef, type RefObject } from "react";
import Link from "next/link";
import gsap from "gsap";
import { Camera, CameraOff, LoaderCircle } from "lucide-react";
import type { CameraStatus } from "@/hooks/use-camera";
import type { CameraErrorInfo, FacingMode } from "@/lib/camera";

export type CameraPermissionState = CameraStatus;

interface CameraViewportProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  error: CameraErrorInfo | null;
  facingMode: FacingMode;
  onStart: () => void;
  countdown: number | null;
  flashKey: number;
  progressLabel: string;
}

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function CountdownNumber({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!ref.current || reducedMotion()) return;
    const tween = gsap.fromTo(
      ref.current,
      { scale: 0.65, autoAlpha: 0 },
      { scale: 1, autoAlpha: 1, duration: 0.28, ease: "back.out(1.7)" },
    );
    return () => {
      tween.kill();
    };
  }, [value]);

  return (
    <span ref={ref} className="block font-heading text-[92px] font-semibold leading-none text-on-primary sm:text-[120px]">
      {value}
    </span>
  );
}

export function CameraViewport({
  videoRef,
  status,
  error,
  facingMode,
  onStart,
  countdown,
  flashKey,
  progressLabel,
}: CameraViewportProps) {
  const flashRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!flashKey || !flashRef.current) return;
    const target = flashRef.current;
    if (reducedMotion()) {
      target.style.opacity = "0";
      return;
    }
    const tween = gsap.fromTo(target, { opacity: 0.85 }, { opacity: 0, duration: 0.5, ease: "power1.out" });
    return () => {
      tween.kill();
    };
  }, [flashKey]);

  const mirror = facingMode === "user";

  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden rounded-base border border-neutral-200 bg-primary-500 sm:aspect-[4/3] lg:aspect-auto lg:h-[min(72svh,680px)]">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label="Pratinjau kamera"
        className={`h-full w-full object-cover transition-opacity duration-300 ${mirror ? "-scale-x-100" : ""} ${
          status === "ready" ? "opacity-100" : "opacity-0"
        }`}
      />

      {status === "ready" && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3 sm:p-4">
            <span className="rounded-full bg-background px-3 py-1.5 text-xs font-medium text-neutral-900 shadow-card">
              {progressLabel}
            </span>
            <span className="rounded-full bg-background px-3 py-1.5 text-xs font-medium text-neutral-600 shadow-card">
              {facingMode === "user" ? "Kamera depan" : "Kamera belakang"}
            </span>
          </div>
          <div className="pointer-events-none absolute inset-x-6 bottom-6 top-16 rounded-[4px] border border-on-primary/30 sm:inset-x-10" aria-hidden="true" />
        </>
      )}

      {status === "idle" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-background p-6 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-900">
            <Camera size={26} aria-hidden="true" />
          </span>
          <h2 className="mt-5 font-heading text-2xl font-semibold tracking-[-0.02em] text-neutral-900">Izinkan kamera</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-neutral-500">
            Kamu perlu memberi izin kamera untuk memotret. Foto baru dikirim saat kamu memilih untuk membagikannya.
          </p>
          <button type="button" className="btn btn-primary mt-5" onClick={onStart}>
            <Camera size={16} aria-hidden="true" />
            Aktifkan kamera
          </button>
        </div>
      )}

      {status === "requesting" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-background p-6 text-center">
          <LoaderCircle size={30} className="animate-spin text-neutral-900" aria-hidden="true" />
          <h2 className="mt-4 font-heading text-xl font-semibold text-neutral-900">Menyiapkan kamera</h2>
          <p className="mt-2 max-w-sm text-sm text-neutral-500">
            Kalau browser menampilkan permintaan izin, pilih <span className="font-medium text-neutral-900">Izinkan</span>.
          </p>
        </div>
      )}

      {status === "error" && error && (
        <div className="absolute inset-0 flex flex-col justify-center overflow-y-auto bg-background p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-full bg-neutral-100 text-neutral-900">
            <CameraOff size={22} aria-hidden="true" />
          </span>
          <h2 className="mt-4 font-heading text-2xl font-semibold tracking-[-0.02em] text-neutral-900">{error.title}</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-neutral-600">{error.message}</p>
          <ul className="mt-4 max-w-md list-disc space-y-1.5 pl-5 text-sm leading-6 text-neutral-500">
            {error.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" onClick={onStart}>
              Coba lagi
            </button>
            <Link href="/#template" className="btn btn-secondary">
              Pilih template lain
            </Link>
          </div>
        </div>
      )}

      {status === "ready" && countdown !== null && (
        <div className="absolute inset-0 grid place-items-center bg-primary-950/55" aria-live="assertive" aria-label={`Hitungan mundur ${countdown}`}>
          <div className="grid size-40 place-items-center rounded-full border-4 border-on-primary/85 sm:size-48">
            <CountdownNumber value={countdown} />
          </div>
        </div>
      )}

      <div ref={flashRef} className="pointer-events-none absolute inset-0 bg-background opacity-0" aria-hidden="true" />
    </div>
  );
}
