"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  Copy,
  Download,
  ExternalLink,
  Link2,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Send,
  SwitchCamera,
  Users,
} from "lucide-react";
import { CameraViewport } from "@/components/studio/camera-viewport";
import { ComposePreview } from "@/components/studio/compose-preview";
import { FilterPicker } from "@/components/studio/filter-picker";
import { Wordmark } from "@/components/wordmark";
import { useCamera } from "@/hooks/use-camera";
import { usePhotobooth } from "@/hooks/use-photobooth";
import { ApiClientError, copyToClipboard, postFormData, postJson } from "@/lib/client-api";
import {
  assertWithinMultipartLimit,
  compressImageBlobToBudget,
  MAX_UPLOAD_FILE_BYTES,
  uploadExtension,
} from "@/lib/client-compress";
import { composeTemplateFile, downloadBlob } from "@/lib/compose";
import type { FilterId } from "@/lib/filters";
import {
  deleteLocalResult,
  saveHostShots,
  saveLocalResult,
  updateLocalResultShare,
} from "@/lib/local-results";
import { getCaptureCount, isTemplateAvailable } from "@/lib/template-logic";
import type { Template, TemplateMode } from "@/lib/types";

type ShareState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; url: string; expiresAt: string }
  | { status: "error"; message: string };

type LocalSaveState = "idle" | "saving" | "saved" | "error";

export function PhotoboothStudio({
  template,
  initialMode,
}: {
  template: Template;
  initialMode?: TemplateMode;
}) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const availableSingle = isTemplateAvailable(template, "single");
  const availableDuo = isTemplateAvailable(template, "duo");
  const canChooseMode = availableSingle && availableDuo;

  const defaultMode: TemplateMode =
    initialMode && (initialMode === "duo" ? availableDuo : availableSingle)
      ? initialMode
      : template.mode === "duo" && availableDuo
        ? "duo"
        : availableSingle
          ? "single"
          : "duo";
  const [mode, setModeState] = useState<TemplateMode>(defaultMode);
  const [filter, setFilter] = useState<FilterId>("asli");
  const [share, setShare] = useState<ShareState>({ status: "idle" });
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [localSaveState, setLocalSaveState] = useState<LocalSaveState>("idle");
  const localIdRef = useRef<string | null>(null);

  const camera = useCamera(videoRef);
  const isDuo = mode === "duo";
  const captureCount = getCaptureCount(template, mode, isDuo ? "a" : undefined);
  const guestCaptureCount = getCaptureCount(template, "duo", "b");
  const mirror = camera.facingMode === "user";
  const session = usePhotobooth(videoRef, captureCount, mirror);

  const shotUrls = useMemo(() => session.shots.map((shot) => shot?.url ?? null), [session.shots]);
  const duoPreview = useMemo(
    () =>
      isDuo
        ? { a: shotUrls, b: Array.from({ length: guestCaptureCount }, () => null as string | null) }
        : undefined,
    [guestCaptureCount, isDuo, shotUrls],
  );

  const actionBusy = share.status === "loading" || downloadBusy;
  const words = isDuo ? { unit: "momen", cap: "Momen" } : { unit: "foto", cap: "Foto" };

  const discardLocalResult = useCallback(() => {
    const id = localIdRef.current;
    localIdRef.current = null;
    setLocalSaveState("idle");
    if (id) void deleteLocalResult(id);
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".studio-header", { y: -10, autoAlpha: 0, duration: 0.4, ease: "power2.out" });
        gsap.from(".studio-main", { y: 16, autoAlpha: 0, duration: 0.55, delay: 0.06, ease: "power2.out" });
      });
      return () => mm.revert();
    },
    { scope: rootRef },
  );

  useGSAP(
    () => {
      if (!session.reviewing) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".review-enter", { autoAlpha: 0, y: 18, duration: 0.45, ease: "power2.out" });
        gsap.from(".review-panel", { autoAlpha: 0, y: 18, duration: 0.45, delay: 0.06, ease: "power2.out" });
      });
      return () => mm.revert();
    },
    { dependencies: [session.reviewing], scope: rootRef },
  );

  // Simpan otomatis hasil mode single ke IndexedDB perangkat ini (tanpa upload).
  useEffect(() => {
    if (!session.reviewing || isDuo || !session.shots.every(Boolean)) return;
    let cancelled = false;
    setLocalSaveState("saving");
    const timer = window.setTimeout(() => {
      composeTemplateFile(template, { single: shotUrls, mode: "single", filter })
        .then(async (file) => {
          if (cancelled) return;
          const saved = await saveLocalResult({
            id: localIdRef.current ?? undefined,
            kind: "single",
            templateSlug: template.slug,
            templateName: template.name,
            image: file,
            width: template.canvasWidth,
            height: template.canvasHeight,
            filter,
          });
          if (cancelled) return;
          localIdRef.current = saved.id;
          setLocalSaveState("saved");
        })
        .catch(() => {
          if (!cancelled) setLocalSaveState("error");
        });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [filter, isDuo, session.reviewing, session.shots, shotUrls, template]);

  const handleShutter = useCallback(async () => {
    if (session.busy || camera.status !== "ready") return;
    try {
      await videoRef.current?.play();
    } catch {
      // Video sudah berjalan; abaikan penolakan autoplay.
    }
    void session.startCapture();
  }, [camera.status, session]);

  const handleModeChange = (next: TemplateMode) => {
    if (next === mode || actionBusy) return;
    if (next === "single" && !availableSingle) return;
    if (next === "duo" && !availableDuo) return;
    discardLocalResult();
    setModeState(next);
    setShare({ status: "idle" });
    setActionError(null);
    setCopied(false);
    setDownloadBusy(false);
    session.resetAll();
  };

  const handleRetake = (index: number) => {
    setShare({ status: "idle" });
    setActionError(null);
    setCopied(false);
    discardLocalResult();
    session.retake(index);
  };

  const handleReset = () => {
    setShare({ status: "idle" });
    setActionError(null);
    setCopied(false);
    setDownloadBusy(false);
    discardLocalResult();
    session.resetAll();
  };

  const handleDownload = async () => {
    if (downloadBusy || isDuo) return;
    setDownloadBusy(true);
    setActionError(null);
    try {
      const file = await composeTemplateFile(template, { single: shotUrls, mode: "single", filter });
      downloadBlob(file, `kromatik-${template.slug}.jpg`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Gagal mengunduh foto");
    } finally {
      setDownloadBusy(false);
    }
  };

  const handleShare = async () => {
    if (actionBusy || isDuo) return;
    setShare({ status: "loading" });
    setActionError(null);
    setCopied(false);
    try {
      const file = await composeTemplateFile(template, { single: shotUrls, mode: "single", filter });

      let localId = localIdRef.current;
      if (!localId) {
        const saved = await saveLocalResult({
          kind: "single",
          templateSlug: template.slug,
          templateName: template.name,
          image: file,
          width: template.canvasWidth,
          height: template.canvasHeight,
          filter,
        });
        localId = saved.id;
        localIdRef.current = saved.id;
        setLocalSaveState("saved");
      }

      const uploadBlob = await compressImageBlobToBudget(file, MAX_UPLOAD_FILE_BYTES);
      assertWithinMultipartLimit([uploadBlob]);
      const form = new FormData();
      form.append("templateSlug", template.slug);
      form.append("mode", "single");
      form.append(
        "image",
        new File([uploadBlob], `kromatik-${template.slug}.${uploadExtension(uploadBlob)}`, {
          type: uploadBlob.type,
        }),
      );
      const data = await postFormData<{
        slug: string;
        url: string;
        deleteToken: string;
        expiresAt: string;
      }>("/api/results", form);
      const url = `${window.location.origin}${data.url}`;
      setShare({ status: "success", url, expiresAt: data.expiresAt });
      await updateLocalResultShare(localId, {
        slug: data.slug,
        url,
        deleteToken: data.deleteToken,
        expiresAt: data.expiresAt,
      });
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Gagal membuat link. Coba lagi sebentar lagi";
      setShare({ status: "error", message });
    }
  };

  const handleCreateRoom = async () => {
    if (actionBusy || !isDuo) return;
    if (session.shots.some((shot) => !shot)) {
      setActionError("Lengkapi semua momen terlebih dahulu");
      return;
    }

    setShare({ status: "loading" });
    setActionError(null);
    try {
      const data = await postJson<{ code: string; url: string; hostToken: string }>("/api/duo/rooms", {
        templateSlug: template.slug,
      });

      const blobs = session.shots.map((shot) => shot!.blob);
      await saveHostShots(data.code, blobs);
      try {
        window.localStorage.setItem(`kroma:duo-host:${data.code}`, data.hostToken);
      } catch {
        throw new Error(
          "Browser memblokir penyimpanan lokal. Izinkan penyimpanan situs atau buka di browser biasa untuk memakai room duo",
        );
      }
      router.push(data.url);
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Gagal membuat room duo. Coba lagi sebentar lagi";
      setShare({ status: "error", message });
    }
  };

  const handleCopy = async () => {
    if (share.status !== "success") return;
    const success = await copyToClipboard(share.url);
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      setActionError("Gagal menyalin otomatis. Pilih teks link lalu salin manual");
    }
  };

  const errorMessage = actionError ?? (share.status === "error" ? share.message : session.error) ?? null;

  const progressLabel =
    session.nextIndex >= 0
      ? `${words.cap} ${Math.min(session.nextIndex + 1, captureCount)} dari ${captureCount}`
      : `${session.completedCount} dari ${captureCount} ${words.unit}`;

  if (!availableSingle && !availableDuo) {
    return (
      <div className="min-h-dvh bg-background">
        <header className="border-b border-neutral-200">
          <div className="container-page flex h-16 items-center">
            <Wordmark />
          </div>
        </header>
        <main className="container-page flex min-h-[65svh] flex-col items-center justify-center py-16 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-900">
            <AlertCircle size={24} aria-hidden="true" />
          </span>
          <h1 className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.03em] text-neutral-900">
            Template belum siap dipakai
          </h1>
          <p className="mt-2 max-w-lg text-neutral-500">
            Slot template ini belum siap dipakai. Pilih template lain terlebih dahulu
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Link href="/#template" className="btn btn-primary">
              <ChevronLeft size={16} aria-hidden="true" />
              Kembali ke galeri
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="min-h-dvh bg-background">
      <header className="studio-header sticky top-0 z-40 border-b border-neutral-200 bg-background">
        <div className="container-page flex h-16 items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Link href="/#template" className="btn btn-ghost px-2.5" aria-label="Kembali ke galeri template">
              <ChevronLeft size={18} aria-hidden="true" />
              <span className="hidden sm:inline">Galeri</span>
            </Link>
            <span className="hidden h-5 w-px bg-neutral-200 sm:block" aria-hidden="true" />
            <Wordmark />
          </div>
          <div className="flex items-center gap-2">
            {canChooseMode ? (
              <div
                className="flex rounded-base border border-neutral-200 bg-neutral-50 p-0.5"
                role="group"
                aria-label="Pilih mode jepretan"
              >
                <button
                  type="button"
                  onClick={() => handleModeChange("single")}
                  disabled={actionBusy}
                  aria-pressed={!isDuo}
                  className={`rounded-[6px] px-2.5 py-1 text-xs font-medium transition ${
                    !isDuo ? "bg-primary-500 text-white" : "text-neutral-600 hover:text-neutral-900"
                  }`}
                >
                  Solo
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange("duo")}
                  disabled={actionBusy}
                  aria-pressed={isDuo}
                  className={`rounded-[6px] px-2.5 py-1 text-xs font-medium transition ${
                    isDuo ? "bg-secondary-600 text-white" : "text-neutral-600 hover:text-neutral-900"
                  }`}
                >
                  Duo
                </button>
              </div>
            ) : (
              <span className={`badge ${isDuo ? "badge-blue" : ""}`}>{isDuo ? "Duo LDR" : "Single"}</span>
            )}
            <span className="hidden max-w-[180px] truncate text-sm text-neutral-500 md:inline">{template.name}</span>
          </div>
        </div>
      </header>

      <main className="studio-main container-page py-6 sm:py-8 lg:py-10">
        <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
          {/* KIRI: kamera / hasil */}
          <div className="lg:col-span-7">
            <div className={session.reviewing ? "hidden" : "block"}>
              <CameraViewport
                videoRef={videoRef}
                status={camera.status}
                error={camera.error}
                facingMode={camera.facingMode}
                onStart={() => void camera.start()}
                countdown={session.countdown}
                flashKey={session.flashKey}
                progressLabel={progressLabel}
              />

              {camera.status === "ready" && (
                <>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={camera.toggleFacing}
                      disabled={session.busy || camera.status !== "ready"}
                    >
                      <SwitchCamera size={17} aria-hidden="true" />
                      <span className="hidden sm:inline">Ganti kamera</span>
                      <span className="sm:hidden">Ganti</span>
                    </button>

                    <button
                      type="button"
                      className="btn btn-primary min-w-[132px] px-6"
                      onClick={() => void handleShutter()}
                      disabled={session.busy || camera.status !== "ready"}
                    >
                      {session.busy ? (
                        <>
                          <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                          Menyiapkan
                        </>
                      ) : (
                        <span>
                          {session.retakeIndex !== null
                            ? "Jepret ulang"
                            : isDuo
                              ? "Jepret momen"
                              : "Jepret foto"}
                        </span>
                      )}
                    </button>

                    <div className="flex w-[76px] justify-end">
                      {session.busy || session.retakeIndex !== null ? (
                        <button type="button" className="btn btn-ghost px-2" onClick={session.cancelCapture}>
                          Batal
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2" aria-hidden="true">
                    {Array.from({ length: captureCount }, (_, index) => (
                      <span
                        key={index}
                        className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${
                          index < session.completedCount ? "bg-primary-500" : "bg-neutral-200"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="sr-only" aria-live="polite">
                    {session.completedCount} dari {captureCount} {words.unit} terisi
                  </p>
                  {session.retakeIndex !== null && (
                    <p className="mt-3 text-sm text-neutral-500">
                      Kamu sedang mengulang {words.unit} ke-{session.retakeIndex + 1}. Jepretan lain tidak berubah
                    </p>
                  )}
                </>
              )}
            </div>

            {session.reviewing && (
              <div className="review-enter">
                <ComposePreview
                  template={template}
                  single={!isDuo ? shotUrls : undefined}
                  duo={duoPreview}
                  mode={mode}
                  filter={filter}
                />
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {session.shots.map((shot, index) =>
                    shot ? (
                      <button
                        key={index}
                        type="button"
                        onClick={() => handleRetake(index)}
                        disabled={actionBusy}
                        className="group relative w-[72px] overflow-hidden rounded-base border border-neutral-200 bg-background text-left transition-colors duration-150 hover:border-neutral-400 disabled:opacity-50"
                        aria-label={`Ganti ${words.unit} ${index + 1}`}
                      >
                        <img
                          src={shot.url}
                          alt={`${words.cap} ${index + 1}`}
                          className="aspect-[4/5] w-full object-cover"
                        />
                        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-primary-900/80 py-1 text-[11px] font-medium text-on-primary">
                          <RefreshCw size={11} aria-hidden="true" />
                          Ganti {index + 1}
                        </span>
                      </button>
                    ) : null,
                  )}
                  <button type="button" className="btn btn-ghost" onClick={handleReset} disabled={actionBusy}>
                    <RotateCcw size={16} aria-hidden="true" />
                    Ulangi semua
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* KANAN: info & aksi */}
          <aside className="lg:col-span-5">
            {!session.reviewing ? (
              <div className="card p-5 sm:p-6">
                <div className="flex gap-4">
                  <div className="flex aspect-[4/5] w-[92px] shrink-0 items-center justify-center overflow-hidden rounded-base border border-neutral-200 bg-neutral-50 p-2">
                    <img
                      src={template.thumbnailPath}
                      alt={`Template ${template.name}`}
                      className="max-h-full w-auto rounded-[2px]"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="badge">{template.category}</span>
                      <span className="text-xs text-neutral-500">
                        {template.slots.length} slot · {isDuo ? "Duo" : "Solo"}
                      </span>
                    </div>
                    <h1 className="mt-2 font-heading text-[24px] font-semibold leading-tight tracking-[-0.02em] text-neutral-900">
                      {template.name}
                    </h1>
                    <p className="mt-1.5 text-sm leading-6 text-neutral-500">{template.description}</p>
                  </div>
                </div>

                {canChooseMode && (
                  <div className="mt-5 rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-sm leading-6 text-neutral-600">
                    <p className="font-medium text-neutral-900">Pilih cara pengambilan</p>
                    <p className="mt-1">
                      <strong>Solo</strong> memakai satu kamera untuk semua slot. <strong>Duo</strong> membagi slot: kamu
                      mengambil {getCaptureCount(template, "duo", "a")} momen, pasangan mengambil{" "}
                      {getCaptureCount(template, "duo", "b")} momen dari perangkatnya
                    </p>
                  </div>
                )}

                <div className="mt-6 border-t border-neutral-200 pt-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-medium text-neutral-900">Progres {words.unit}</h2>
                    <span className="text-sm text-neutral-500">
                      {session.completedCount}/{captureCount}
                    </span>
                  </div>
                  <ul className="mt-3 grid gap-2">
                    {Array.from({ length: captureCount }, (_, index) => {
                      const shot = session.shots[index];
                      return (
                        <li
                          key={index}
                          className="flex items-center justify-between gap-3 rounded-base border border-neutral-200 bg-background px-3 py-2"
                        >
                          <span className="flex items-center gap-3">
                            {shot ? (
                              <img
                                src={shot.url}
                                alt=""
                                className="size-9 rounded-[4px] border border-neutral-200 object-cover"
                              />
                            ) : (
                              <span className="grid size-9 place-items-center rounded-[4px] bg-neutral-100 text-xs font-medium text-neutral-500">
                                {index + 1}
                              </span>
                            )}
                            <span className="text-sm text-neutral-700">
                              {words.cap} {index + 1}
                            </span>
                          </span>
                          <span className={`text-xs font-medium ${shot ? "text-success" : "text-neutral-400"}`}>
                            {shot ? "Terisi" : "Belum"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {!isDuo ? (
                  <div className="mt-5 rounded-base bg-neutral-50 p-4 text-sm leading-6 text-neutral-600">
                    <p className="font-medium text-neutral-900">Sebelum mulai</p>
                    <p className="mt-1">
                      Hadapkan wajah ke cahaya dan pastikan kamera tidak tertutup. Setelah semua jepretan terisi, hasil
                      otomatis tersimpan di perangkat ini dan bisa kamu beri filter, unduh, atau bagikan lewat link
                      privat
                    </p>
                  </div>
                ) : (
                  <div className="mt-5 rounded-base bg-secondary-50 p-4 text-sm leading-6 text-neutral-600">
                    <p className="flex items-center gap-2 font-medium text-neutral-900">
                      <Users size={16} className="text-secondary-600" aria-hidden="true" />
                      Cara kerja duo
                    </p>
                    <p className="mt-1">
                      Kamu mengambil {captureCount} momen lebih dulu. Setelah selesai, buat room dan kirim link-nya ke
                      pasangan. Dia hanya mengunggah {guestCaptureCount} fotonya; jepretanmu tidak pernah dikirim ke
                      server. Hasil akhir disusun di perangkatmu, lalu kamu yang memegang hasilnya
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="review-panel card p-5 sm:p-6">
                <span className="badge badge-blue">{isDuo ? "Siap dikirim" : "Langkah terakhir"}</span>
                <h2 className="mt-3 font-heading text-[26px] font-semibold leading-tight tracking-[-0.02em] text-neutral-900">
                  {isDuo ? "Kirim ke pasanganmu" : "Hasil kamu sudah jadi"}
                </h2>
                <p className="mt-2 text-sm leading-6 text-neutral-500">
                  {isDuo
                    ? "Bagianmu sudah lengkap dan tetap tersimpan di perangkat ini. Buat room, kirim link ke pasangan untuk mengisi sisinya, lalu susun hasil akhir di perangkatmu"
                    : "Periksa hasilnya di samping. Kamu masih bisa mengganti satu foto, memilih filter instan, mengunduh langsung, atau membuat link privat untuk dibagikan"}
                </p>

                {!isDuo && (
                  <>
                    <div className="mt-4 flex items-center justify-between gap-2 rounded-base bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
                      <span className="flex items-center gap-1.5">
                        {localSaveState === "saved" ? (
                          <CheckCircle2 size={15} className="text-success" aria-hidden="true" />
                        ) : localSaveState === "saving" ? (
                          <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                        ) : localSaveState === "error" ? (
                          <AlertCircle size={15} className="text-danger" aria-hidden="true" />
                        ) : null}
                        {localSaveState === "saved"
                          ? "Tersimpan otomatis di perangkat ini (7 hari)"
                          : localSaveState === "saving"
                            ? "Menyimpan ke perangkat..."
                            : localSaveState === "error"
                              ? "Gagal menyimpan otomatis ke perangkat"
                              : "Belum disimpan"}
                      </span>
                    </div>
                    <div className="mt-4 rounded-base border border-neutral-200 p-3.5">
                      <FilterPicker value={filter} onChange={setFilter} disabled={actionBusy} />
                    </div>
                  </>
                )}

                {errorMessage && (
                  <div
                    role="alert"
                    className="mt-4 flex gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-sm leading-6 text-neutral-700"
                  >
                    <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                    <p>{errorMessage}</p>
                  </div>
                )}

                <div className="mt-5 flex flex-col gap-2.5">
                  {!isDuo ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary w-full"
                        onClick={() => void handleShare()}
                        disabled={actionBusy || share.status === "success"}
                      >
                        {share.status === "loading" ? (
                          <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Link2 size={17} aria-hidden="true" />
                        )}
                        {share.status === "loading" ? "Membuat link..." : "Buat link & bagikan"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary w-full"
                        onClick={() => void handleDownload()}
                        disabled={actionBusy}
                      >
                        {downloadBusy ? (
                          <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Download size={17} aria-hidden="true" />
                        )}
                        {downloadBusy ? "Menyiapkan file..." : "Unduh foto"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary w-full"
                      onClick={() => void handleCreateRoom()}
                      disabled={actionBusy}
                    >
                      {share.status === "loading" ? (
                        <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Send size={17} aria-hidden="true" />
                      )}
                      {share.status === "loading" ? "Membuat room..." : "Buat room & kirim ke pasangan"}
                    </button>
                  )}
                </div>

                {share.status === "success" && (
                  <div className="mt-4 rounded-base border border-neutral-200 bg-neutral-50 p-4">
                    <p className="flex items-center gap-2 text-sm font-medium text-neutral-900">
                      <CheckCircle2 size={17} className="text-success" aria-hidden="true" />
                      Link privat siap dibagikan
                    </p>
                    <div className="mt-3 flex gap-2">
                      <label htmlFor="share-url" className="sr-only">
                        Link hasil foto
                      </label>
                      <input
                        id="share-url"
                        readOnly
                        value={share.url}
                        onFocus={(event) => event.currentTarget.select()}
                        className="field-input min-w-0 flex-1 text-sm"
                      />
                      <button type="button" className="btn btn-primary shrink-0" onClick={() => void handleCopy()}>
                        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                        {copied ? "Tersalin" : "Salin"}
                      </button>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a href={share.url} className="btn btn-secondary" target="_blank" rel="noreferrer">
                        Buka halaman hasil
                        <ExternalLink size={15} aria-hidden="true" />
                      </a>
                    </div>
                    <p className="mt-3 text-xs text-neutral-500">
                      Link berlaku sampai{" "}
                      {new Date(share.expiresAt).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                      . Kamu bisa mencabutnya lewat bagian Hasil terakhir di beranda
                    </p>
                  </div>
                )}

                {share.status !== "success" && !isDuo && (
                  <p className="mt-4 text-xs leading-5 text-neutral-500">
                    Foto hasil tidak diunggah otomatis. Saat kamu membuat link, salinannya disimpan di bucket privat dan
                    hanya bisa dibuka oleh pemegang link
                  </p>
                )}
                {isDuo && (
                  <p className="mt-4 text-xs leading-5 text-neutral-500">
                    Yang dikirim ke server hanya kode room. Setelah pasangan selesai, foto mentahnya dipakai untuk
                    menyusun hasil di perangkatmu dan dihapus setelah kamu menyelesaikan room atau setelah 48 jam
                  </p>
                )}
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
