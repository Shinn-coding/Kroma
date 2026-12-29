"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  Download,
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
import { ApiClientError, copyToClipboard, getJson, postFormData, postJson } from "@/lib/client-api";
import {
  assertWithinMultipartLimit,
  compressImageBlobToBudget,
  compressImagesForMultipart,
  MAX_UPLOAD_FILE_BYTES,
  uploadExtension,
} from "@/lib/client-compress";
import { composeTemplateFile, downloadBlob } from "@/lib/compose";
import type { FilterId } from "@/lib/filters";
import {
  deleteHostShots,
  getHostShots,
  saveLocalResult,
  updateLocalResultShare,
} from "@/lib/local-results";
import type { DuoRoomView } from "@/lib/types";

type Role = "unknown" | "host" | "guest";
type AShotsState = "loading" | "ready" | "missing";

type ShareState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; url: string; expiresAt: string }
  | { status: "error"; message: string };

const HOST_TOKEN_KEY = (code: string) => `kroma:duo-host:${code}`;

export function DuoRoom({ initialRoom }: { initialRoom: DuoRoomView }) {
  const roomCode = initialRoom.code;
  const [room, setRoom] = useState<DuoRoomView>(initialRoom);
  const [role, setRole] = useState<Role>("unknown");
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [hostAuthError, setHostAuthError] = useState<string | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [roomUrl, setRoomUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const [aShotsState, setAShotsState] = useState<AShotsState>("loading");
  const [aUrls, setAUrls] = useState<string[]>([]);
  const aUrlsRef = useRef<string[]>([]);

  const [filter, setFilter] = useState<FilterId>("asli");
  const [hostError, setHostError] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [finalResult, setFinalResult] = useState<{ blob: Blob; url: string } | null>(null);
  const finalUrlRef = useRef<string | null>(null);
  const localResultIdRef = useRef<string | null>(null);
  const [localSaved, setLocalSaved] = useState(false);
  const [hostShare, setHostShare] = useState<ShareState>({ status: "idle" });
  const [hostCopied, setHostCopied] = useState(false);

  const [guestSubmitting, setGuestSubmitting] = useState(false);
  const [guestError, setGuestError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = useCamera(videoRef);
  const mirror = camera.facingMode === "user";
  const template = room.template;
  const guestSession = usePhotobooth(videoRef, room.guestCaptureCount, mirror);
  const guestShotUrls = useMemo(
    () => guestSession.shots.map((shot) => shot?.url ?? null),
    [guestSession.shots],
  );

  useEffect(() => {
    setRoomUrl(`${window.location.origin}/duo/${roomCode}`);
  }, [roomCode]);

  // Tentukan peran setelah mount: token host hanya ada di localStorage perangkat A.
  useEffect(() => {
    let token: string | null = null;
    try {
      token = window.localStorage.getItem(HOST_TOKEN_KEY(roomCode));
    } catch {
      token = null;
    }
    if (token) {
      setHostToken(token);
      setRole("host");
    } else {
      setRole("guest");
    }
  }, [roomCode]);

  const cleanupAUrls = useCallback(() => {
    aUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    aUrlsRef.current = [];
    setAUrls([]);
  }, []);

  // Host memuat jepretan A dari IndexedDB (tidak pernah diunggah ke server).
  useEffect(() => {
    if (role !== "host") return;
    let cancelled = false;
    getHostShots(roomCode)
      .then((blobs) => {
        if (cancelled) return;
        if (!blobs || blobs.length === 0) {
          setAShotsState("missing");
          return;
        }
        const urls = blobs.map((blob) => URL.createObjectURL(blob));
        aUrlsRef.current = urls;
        setAUrls(urls);
        setAShotsState("ready");
      })
      .catch(() => {
        if (!cancelled) setAShotsState("missing");
      });
    return () => {
      cancelled = true;
    };
  }, [role, roomCode]);

  useEffect(() => {
    return () => {
      aUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      if (finalUrlRef.current) URL.revokeObjectURL(finalUrlRef.current);
    };
  }, []);

  // Polling host dengan header token. Signed URL foto B hanya ikut pada respons host.
  useEffect(() => {
    if (role !== "host" || !hostToken) return;
    if (room.status !== "waiting" && room.status !== "submitted") return;
    let cancelled = false;
    let intervalId: number | null = null;

    const refresh = async () => {
      try {
        const view = await getJson<DuoRoomView>(`/api/duo/rooms/${roomCode}`, {
          "x-room-host-token": hostToken,
        });
        if (cancelled) return;
        setPollError(null);
        setRoom(view);
        if (view.status === "expired") {
          void deleteHostShots(roomCode);
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiClientError && error.status === 403) {
          setHostAuthError(error.message);
          if (intervalId !== null) window.clearInterval(intervalId);
          return;
        }
        setPollError(
          error instanceof ApiClientError ? error.message : "Gagal memperbarui status room. Mencoba lagi...",
        );
      }
    };

    void refresh();
    if (room.status === "waiting") {
      intervalId = window.setInterval(() => void refresh(), 4000);
      const onFocus = () => void refresh();
      window.addEventListener("focus", onFocus);
      return () => {
        cancelled = true;
        window.removeEventListener("focus", onFocus);
        if (intervalId !== null) window.clearInterval(intervalId);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [role, hostToken, roomCode, room.status]);

  const handleGuestShutter = useCallback(async () => {
    if (guestSession.busy || camera.status !== "ready") return;
    try {
      await videoRef.current?.play();
    } catch {
      // Video sudah berjalan; abaikan penolakan autoplay.
    }
    void guestSession.startCapture();
  }, [camera.status, guestSession]);

  const handleGuestRetake = (index: number) => {
    setGuestError(null);
    guestSession.retake(index);
  };

  const handleGuestReset = () => {
    setGuestError(null);
    guestSession.resetAll();
  };

  const handleGuestSubmit = async () => {
    if (guestSubmitting) return;
    if (guestSession.shots.some((shot) => !shot)) {
      setGuestError("Lengkapi semua foto terlebih dahulu");
      return;
    }
    setGuestSubmitting(true);
    setGuestError(null);
    try {
      const sourceBlobs = guestSession.shots.map((shot) => {
        if (!shot) throw new Error("Lengkapi semua foto terlebih dahulu");
        return shot.blob;
      });
      const compressed = await compressImagesForMultipart(sourceBlobs);
      const form = new FormData();
      compressed.forEach((blob, index) => {
        form.append(
          "shots",
          new File([blob], `b-${index + 1}.${uploadExtension(blob)}`, { type: blob.type }),
        );
      });
      await postFormData<{ code: string; status: string }>(`/api/duo/rooms/${roomCode}/shots`, form);
      setRoom((previous) => ({ ...previous, status: "submitted", guestShots: undefined }));
      guestSession.resetAll();
    } catch (error) {
      if (error instanceof ApiClientError && (error.status === 0 || error.status >= 500)) {
        try {
          const refreshed = await getJson<DuoRoomView>(`/api/duo/rooms/${roomCode}`);
          setRoom(refreshed);
          if (refreshed.status === "submitted" || refreshed.status === "complete") {
            guestSession.resetAll();
            return;
          }
        } catch {
          // Tetap tampilkan error asli bila refresh status gagal.
        }
      }
      setGuestError(
        error instanceof ApiClientError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Gagal mengirim foto. Coba lagi sebentar lagi",
      );
    } finally {
      setGuestSubmitting(false);
    }
  };

  const handleCopyRoomUrl = async () => {
    const success = await copyToClipboard(roomUrl);
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      setPollError("Gagal menyalin otomatis. Pilih teks link lalu salin manual");
    }
  };

  const buildFinalFile = async () => {
    if (!room.guestShots || room.guestShots.length === 0) {
      throw new Error("Foto peserta B belum tersedia");
    }
    return composeTemplateFile(template, {
      duo: { a: aUrls, b: room.guestShots },
      mode: "duo",
      filter,
    });
  };

  const handleHostDownload = async () => {
    if (downloadBusy || completing) return;
    setDownloadBusy(true);
    setHostError(null);
    try {
      if (finalResult) {
        downloadBlob(finalResult.blob, `kromatik-${template.slug}-duo.jpg`);
      } else {
        const file = await buildFinalFile();
        downloadBlob(file, `kromatik-${template.slug}-duo.jpg`);
      }
    } catch (error) {
      setHostError(error instanceof Error ? error.message : "Gagal mengunduh hasil");
    } finally {
      setDownloadBusy(false);
    }
  };

  const handleHostComplete = async () => {
    if (completing || !hostToken) return;
    if (room.status === "complete") return;
    setCompleting(true);
    setHostError(null);
    try {
      const file = await buildFinalFile();
      const saved = await saveLocalResult({
        id: localResultIdRef.current ?? undefined,
        kind: "duo",
        templateSlug: template.slug,
        templateName: template.name,
        image: file,
        width: template.canvasWidth,
        height: template.canvasHeight,
        filter,
      });
      localResultIdRef.current = saved.id;
      setLocalSaved(true);

      await postJson<{ code: string; status: string }>(
        `/api/duo/rooms/${roomCode}/complete`,
        {},
        { "x-room-host-token": hostToken },
      );

      if (finalUrlRef.current) URL.revokeObjectURL(finalUrlRef.current);
      const url = URL.createObjectURL(file);
      finalUrlRef.current = url;
      setFinalResult({ blob: file, url });
      setRoom((previous) => ({ ...previous, status: "complete", guestShots: undefined }));
      await deleteHostShots(roomCode);
      cleanupAUrls();
      try {
        window.localStorage.removeItem(HOST_TOKEN_KEY(roomCode));
      } catch {
        // Abaikan.
      }
    } catch (error) {
      setHostError(
        error instanceof ApiClientError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Gagal menyelesaikan room. Coba lagi",
      );
    } finally {
      setCompleting(false);
    }
  };

  const handleHostShare = async () => {
    if (hostShare.status === "loading" || !finalResult) return;
    setHostShare({ status: "loading" });
    setHostError(null);
    setHostCopied(false);
    try {
      const uploadBlob = await compressImageBlobToBudget(finalResult.blob, MAX_UPLOAD_FILE_BYTES);
      assertWithinMultipartLimit([uploadBlob]);
      const form = new FormData();
      form.append("templateSlug", template.slug);
      form.append("mode", "duo");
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
      setHostShare({ status: "success", url, expiresAt: data.expiresAt });
      if (localResultIdRef.current) {
        await updateLocalResultShare(localResultIdRef.current, {
          slug: data.slug,
          url,
          deleteToken: data.deleteToken,
          expiresAt: data.expiresAt,
        });
      }
    } catch (error) {
      setHostShare({
        status: "error",
        message:
          error instanceof ApiClientError
            ? error.message
            : error instanceof Error
              ? error.message
              : "Gagal membuat link. Coba lagi sebentar lagi",
      });
    }
  };

  const handleCopyHostShare = async () => {
    if (hostShare.status !== "success") return;
    const success = await copyToClipboard(hostShare.url);
    if (success) {
      setHostCopied(true);
      window.setTimeout(() => setHostCopied(false), 2200);
    }
  };

  const shareError = hostShare.status === "error" ? hostShare.message : null;
  const displayError = hostError ?? shareError;

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-background">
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
            <span className="badge badge-blue">Duo LDR</span>
            <span className="font-mono text-xs font-medium tracking-wider text-neutral-500">{room.code}</span>
          </div>
        </div>
      </header>

      <main className="container-page py-6 sm:py-8 lg:py-10">
        {role === "unknown" && (
          <div className="card mx-auto flex max-w-md flex-col items-center gap-3 p-8 text-center">
            <LoaderCircle size={24} className="animate-spin text-neutral-900" aria-hidden="true" />
            <p className="text-sm text-neutral-500">Membuka room...</p>
          </div>
        )}

        {role === "host" && (
          <>
            {hostAuthError ? (
              <div className="card mx-auto max-w-lg p-8 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-900">
                  <AlertCircle size={24} aria-hidden="true" />
                </span>
                <h1 className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.03em] text-neutral-900">
                  Room tidak bisa dikelola dari perangkat ini
                </h1>
                <p className="mt-2 text-sm leading-6 text-neutral-500">{hostAuthError}</p>
                <Link href="/" className="btn btn-secondary mt-6">
                  Kembali ke beranda
                </Link>
              </div>
            ) : room.status === "expired" ? (
              <div className="card mx-auto max-w-lg p-8 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-500">
                  <Clock size={24} aria-hidden="true" />
                </span>
                <h1 className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.03em] text-neutral-900">
                  Room duo sudah kedaluwarsa
                </h1>
                <p className="mt-2 text-sm leading-6 text-neutral-500">
                  Room dan foto mentah berakhir setelah 48 jam. Buat room baru dari studio untuk mencoba lagi
                </p>
                <Link href={`/studio/${template.slug}`} className="btn btn-primary mt-6">
                  Buka studio
                </Link>
              </div>
            ) : room.status === "complete" ? (
              <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
                <div className="lg:col-span-7">
                  {finalResult ? (
                    <div className="flex min-h-[320px] items-center justify-center overflow-hidden rounded-base border border-neutral-200 bg-neutral-100 p-4 sm:p-6">
                      <img
                        src={finalResult.url}
                        alt={`Hasil duo template ${template.name}`}
                        className="h-auto max-h-[70svh] w-auto max-w-full rounded-[4px] shadow-card"
                      />
                    </div>
                  ) : (
                    <div className="flex min-h-[320px] flex-col items-center justify-center rounded-base border border-neutral-200 bg-neutral-50 p-8 text-center">
                      <span className="grid size-14 place-items-center rounded-full bg-white text-success shadow-card">
                        <CheckCircle2 size={26} aria-hidden="true" />
                      </span>
                      <p className="mt-4 max-w-sm text-sm leading-6 text-neutral-600">
                        Room sudah selesai dan data mentah di server sudah dihapus. Hasil akhir tersimpan di perangkat
                        A dan dapat dibuka kembali lewat bagian Hasil terakhir di beranda
                      </p>
                    </div>
                  )}
                </div>
                <aside className="lg:col-span-5">
                  <div className="card p-5 sm:p-6">
                    <span className="badge badge-blue">Room selesai</span>
                    <h1 className="mt-3 font-heading text-[28px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900">
                      Hasil duo sudah jadi
                    </h1>
                    <p className="mt-2 text-sm leading-6 text-neutral-500">
                      Hasil akhir hanya tersimpan di perangkatmu. Pasanganmu tidak mendapat salinan otomatis; kirim file
                      atau link secara manual bila kamu ingin membagikannya
                    </p>
                    {localSaved && (
                      <p className="mt-3 flex items-center gap-2 text-xs text-success">
                        <CheckCircle2 size={15} aria-hidden="true" />
                        Tersimpan di Hasil terakhir perangkat ini
                      </p>
                    )}

                    {displayError && (
                      <div
                        role="alert"
                        className="mt-4 flex gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-sm leading-6 text-neutral-700"
                      >
                        <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                        <p>{displayError}</p>
                      </div>
                    )}

                    <div className="mt-5 flex flex-col gap-2.5">
                      {finalResult && (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary w-full"
                            onClick={() => void handleHostShare()}
                            disabled={hostShare.status === "loading" || hostShare.status === "success"}
                          >
                            {hostShare.status === "loading" ? (
                              <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Link2 size={17} aria-hidden="true" />
                            )}
                            {hostShare.status === "loading" ? "Membuat link..." : "Buat link & bagikan"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary w-full"
                            onClick={() => void handleHostDownload()}
                            disabled={downloadBusy}
                          >
                            {downloadBusy ? (
                              <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Download size={17} aria-hidden="true" />
                            )}
                            {downloadBusy ? "Menyiapkan file..." : "Unduh hasil"}
                          </button>
                        </>
                      )}
                      <Link href="/#hasil" className="btn btn-ghost w-full">
                        Buka Hasil terakhir
                      </Link>
                    </div>

                    {hostShare.status === "success" && (
                      <div className="mt-4 rounded-base border border-neutral-200 bg-neutral-50 p-4">
                        <p className="flex items-center gap-2 text-sm font-medium text-neutral-900">
                          <CheckCircle2 size={17} className="text-success" aria-hidden="true" />
                          Link privat siap dibagikan
                        </p>
                        <div className="mt-3 flex gap-2">
                          <input
                            readOnly
                            value={hostShare.url}
                            onFocus={(event) => event.currentTarget.select()}
                            aria-label="Link hasil duo"
                            className="field-input min-w-0 flex-1 text-sm"
                          />
                          <button
                            type="button"
                            className="btn btn-primary shrink-0"
                            onClick={() => void handleCopyHostShare()}
                          >
                            {hostCopied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                            {hostCopied ? "Tersalin" : "Salin"}
                          </button>
                        </div>
                        <p className="mt-3 text-xs text-neutral-500">
                          Link hanya bisa dibuka pemegang link dan berlaku sampai{" "}
                          {new Date(hostShare.expiresAt).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })}
                        </p>
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            ) : room.status === "submitted" ? (
              <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
                <div className="lg:col-span-7">
                  {aShotsState === "loading" ? (
                    <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-base border border-neutral-200 bg-neutral-50 text-sm text-neutral-500">
                      <LoaderCircle size={24} className="animate-spin" aria-hidden="true" />
                      Memuat jepretanmu...
                    </div>
                  ) : aShotsState === "missing" ? (
                    <div className="flex min-h-[320px] flex-col items-center justify-center rounded-base border border-neutral-200 bg-neutral-50 p-8 text-center">
                      <AlertCircle size={24} className="text-neutral-500" aria-hidden="true" />
                      <p className="mt-3 max-w-sm text-sm leading-6 text-neutral-600">
                        Jepretan A tidak ditemukan di perangkat ini. Karena jepretanmu tidak pernah diunggah, hasil
                        tidak bisa disusun ulang. Minta pasangan membuat room baru atau buat room baru dari perangkat
                        ini
                      </p>
                      <Link href={`/studio/${template.slug}`} className="btn btn-primary mt-5">
                        Buka studio
                      </Link>
                    </div>
                  ) : room.guestShots && room.guestShots.length > 0 ? (
                    <ComposePreview
                      template={template}
                      mode="duo"
                      duo={{ a: aUrls, b: room.guestShots }}
                      filter={filter}
                    />
                  ) : (
                    <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-base border border-neutral-200 bg-neutral-50 text-sm text-neutral-500">
                      <LoaderCircle size={24} className="animate-spin" aria-hidden="true" />
                      Menyiapkan foto pasangan...
                    </div>
                  )}

                  {aUrls.length > 0 && (
                    <div className="mt-4">
                      <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">Jepretanmu (A)</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {aUrls.map((url, index) => (
                          <img
                            key={url}
                            src={url}
                            alt={`Momen A ${index + 1}`}
                            className="aspect-[4/5] w-[64px] rounded-base border border-neutral-200 object-cover"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <aside className="lg:col-span-5">
                  <div className="card p-5 sm:p-6">
                    <span className="badge badge-blue">Foto B sudah masuk</span>
                    <h1 className="mt-3 font-heading text-[26px] font-semibold leading-tight tracking-[-0.02em] text-neutral-900">
                      Susun hasil akhirnya
                    </h1>
                    <p className="mt-2 text-sm leading-6 text-neutral-500">
                      Foto pasanganmu sudah tersimpan sementara di server. Pilih filter instan, lalu simpan hasil dan
                      selesaikan room. Setelah selesai, foto mentah pasangan langsung dihapus
                    </p>

                    <div className="mt-4 rounded-base border border-neutral-200 p-3.5">
                      <FilterPicker value={filter} onChange={setFilter} disabled={completing || downloadBusy} />
                    </div>

                    {displayError && (
                      <div
                        role="alert"
                        className="mt-4 flex gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-sm leading-6 text-neutral-700"
                      >
                        <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                        <p>{displayError}</p>
                      </div>
                    )}

                    <div className="mt-5 flex flex-col gap-2.5">
                      <button
                        type="button"
                        className="btn btn-primary w-full"
                        onClick={() => void handleHostComplete()}
                        disabled={
                          completing ||
                          downloadBusy ||
                          aShotsState !== "ready" ||
                          !room.guestShots ||
                          room.guestShots.length === 0
                        }
                      >
                        {completing ? (
                          <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 size={17} aria-hidden="true" />
                        )}
                        {completing ? "Menyimpan hasil..." : "Simpan hasil & selesaikan room"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary w-full"
                        onClick={() => void handleHostDownload()}
                        disabled={completing || downloadBusy || aShotsState !== "ready"}
                      >
                        {downloadBusy ? (
                          <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Download size={17} aria-hidden="true" />
                        )}
                        {downloadBusy ? "Menyiapkan file..." : "Unduh hasil"}
                      </button>
                    </div>

                    <p className="mt-4 text-xs leading-5 text-neutral-500">
                      Hasil akhir disimpan lokal di perangkatmu dan muncul di beranda. Pasanganmu tidak bisa mengakses
                      hasil ini kecuali kamu mengirim file atau link privat secara manual
                    </p>
                  </div>
                </aside>
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
                <div className="lg:col-span-7">
                  {aShotsState === "loading" ? (
                    <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-base border border-neutral-200 bg-neutral-50 text-sm text-neutral-500">
                      <LoaderCircle size={24} className="animate-spin" aria-hidden="true" />
                      Memuat jepretanmu...
                    </div>
                  ) : aShotsState === "missing" ? (
                    <div className="flex min-h-[320px] flex-col items-center justify-center rounded-base border border-neutral-200 bg-neutral-50 p-8 text-center">
                      <AlertCircle size={24} className="text-neutral-500" aria-hidden="true" />
                      <p className="mt-3 max-w-sm text-sm leading-6 text-neutral-600">
                        Jepretan A tidak ditemukan di perangkat ini. Buat room baru dari studio agar jepretanmu
                        tersimpan lagi
                      </p>
                      <Link href={`/studio/${template.slug}`} className="btn btn-primary mt-5">
                        Buka studio
                      </Link>
                    </div>
                  ) : (
                    <>
                      <ComposePreview
                        template={template}
                        mode="duo"
                        duo={{ a: aUrls, b: [] }}
                        filter="asli"
                      />
                      <div className="mt-4 flex flex-wrap gap-2">
                        {aUrls.map((url, index) => (
                          <img
                            key={url}
                            src={url}
                            alt={`Momen A ${index + 1}`}
                            className="aspect-[4/5] w-[64px] rounded-base border border-neutral-200 object-cover"
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <aside className="lg:col-span-5">
                  <div className="card p-5 sm:p-6">
                    <span className="badge">Menunggu pasangan</span>
                    <h1 className="mt-3 font-heading text-[26px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900">
                      Kirim link room ke pasanganmu
                    </h1>
                    <p className="mt-2 text-sm leading-6 text-neutral-500">
                      Jepretanmu tetap di perangkat ini. Pasangan hanya perlu membuka link, mengambil{" "}
                      {room.guestCaptureCount} foto, lalu mengirimnya ke room. Kamu akan otomatis melihat hasilnya masuk
                    </p>

                    <div className="mt-4 rounded-base border border-neutral-200 bg-neutral-50 p-4">
                      <label htmlFor="duo-room-url" className="text-xs font-medium uppercase tracking-wide text-neutral-500">
                        Link room
                      </label>
                      <div className="mt-2 flex gap-2">
                        <input
                          id="duo-room-url"
                          readOnly
                          value={roomUrl}
                          onFocus={(event) => event.currentTarget.select()}
                          className="field-input min-w-0 flex-1 text-sm"
                        />
                        <button
                          type="button"
                          className="btn btn-primary shrink-0"
                          onClick={() => void handleCopyRoomUrl()}
                          disabled={!roomUrl}
                        >
                          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                          {copied ? "Tersalin" : "Salin"}
                        </button>
                      </div>
                      <p className="mt-2 text-xs text-neutral-500">
                        Room berlaku sampai{" "}
                        {new Date(room.expiresAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}{" "}
                        (48 jam)
                      </p>
                    </div>

                    <div className="mt-4 flex items-start gap-2.5 rounded-base bg-secondary-50 p-3.5 text-sm leading-6 text-neutral-600">
                      {pollError ? (
                        <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                      ) : (
                        <LoaderCircle size={17} className="mt-0.5 shrink-0 animate-spin text-secondary-600" aria-hidden="true" />
                      )}
                      <p>
                        {pollError ??
                          `Menunggu pasangan mengunggah ${room.guestCaptureCount} fotonya. Halaman ini memeriksa status otomatis`}
                      </p>
                    </div>

                    {displayError && (
                      <div
                        role="alert"
                        className="mt-4 flex gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-sm leading-6 text-neutral-700"
                      >
                        <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                        <p>{displayError}</p>
                      </div>
                    )}

                    <p className="mt-4 text-xs leading-5 text-neutral-500">
                      Jangan tutup halaman sebelum hasil disimpan. Jika kamu menutupnya, buka kembali link room ini dari
                      browser yang sama untuk melanjutkan
                    </p>
                  </div>
                </aside>
              </div>
            )}
          </>
        )}

        {role === "guest" && (
          <>
            {room.status === "expired" ? (
              <div className="card mx-auto max-w-lg p-8 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-500">
                  <Clock size={24} aria-hidden="true" />
                </span>
                <h1 className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.03em] text-neutral-900">
                  Room duo sudah kedaluwarsa
                </h1>
                <p className="mt-2 text-sm leading-6 text-neutral-500">
                  Link room berlaku 48 jam. Minta pembuat room membuat room baru, lalu buka link yang baru
                </p>
                <Link href="/" className="btn btn-secondary mt-6">
                  Kembali ke beranda
                </Link>
              </div>
            ) : room.status === "submitted" ? (
              <div className="card mx-auto max-w-lg p-8 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/10 text-success">
                  <CheckCircle2 size={26} aria-hidden="true" />
                </span>
                <h1 className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.03em] text-neutral-900">
                  Fotomu sudah terkirim
                </h1>
                <p className="mt-2 text-sm leading-6 text-neutral-500">
                  Hasil akhir disusun oleh pembuat room di perangkatnya. Kamu tidak bisa melihat atau mengunduh hasil
                  dari halaman ini; minta dia mengirim salinan hasilnya secara manual ya
                </p>
                <Link href="/" className="btn btn-secondary mt-6">
                  Kembali ke beranda
                </Link>
              </div>
            ) : room.status === "complete" ? (
              <div className="card mx-auto max-w-lg p-8 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-neutral-100 text-neutral-900">
                  <Users size={24} aria-hidden="true" />
                </span>
                <h1 className="mt-5 font-heading text-[28px] font-semibold tracking-[-0.03em] text-neutral-900">
                  Room duo sudah selesai
                </h1>
                <p className="mt-2 text-sm leading-6 text-neutral-500">
                  Hasil akhir dipegang oleh pembuat room. Jika kamu ingin menyimpannya, minta pembuat room mengirim file
                  atau link privat secara manual
                </p>
                <Link href="/" className="btn btn-secondary mt-6">
                  Kembali ke beranda
                </Link>
              </div>
            ) : guestSession.reviewing ? (
              <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
                <div className="lg:col-span-7">
                  <ComposePreview
                    template={template}
                    mode="duo"
                    duo={{ a: Array.from({ length: room.hostCaptureCount }, () => null), b: guestShotUrls }}
                    filter="asli"
                  />
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {guestSession.shots.map((shot, index) =>
                      shot ? (
                        <button
                          key={index}
                          type="button"
                          onClick={() => handleGuestRetake(index)}
                          disabled={guestSubmitting}
                          className="group relative w-[64px] overflow-hidden rounded-base border border-neutral-200 bg-background text-left transition-colors duration-150 hover:border-neutral-400 disabled:opacity-50"
                          aria-label={`Ganti foto ${index + 1}`}
                        >
                          <img src={shot.url} alt={`Foto ${index + 1}`} className="aspect-[4/5] w-full object-cover" />
                          <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-primary-900/80 py-1 text-[10px] font-medium text-on-primary">
                            <RefreshCw size={10} aria-hidden="true" />
                            Ganti
                          </span>
                        </button>
                      ) : null,
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={handleGuestReset}
                      disabled={guestSubmitting}
                    >
                      <RotateCcw size={16} aria-hidden="true" />
                      Ulangi semua
                    </button>
                  </div>
                </div>

                <aside className="lg:col-span-5">
                  <div className="card p-5 sm:p-6">
                    <span className="badge badge-blue">Giliranmu</span>
                    <h1 className="mt-3 font-heading text-[26px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900">
                      Kirim fotomu ke room
                    </h1>
                    <p className="mt-2 text-sm leading-6 text-neutral-500">
                      Template <strong>{template.name}</strong> meminta {room.guestCaptureCount} foto darimu. Setelah
                      dikirim, pembuat room akan menyusun hasil akhir di perangkatnya
                    </p>

                    {guestError && (
                      <div
                        role="alert"
                        className="mt-4 flex gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-sm leading-6 text-neutral-700"
                      >
                        <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                        <p>{guestError}</p>
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn btn-primary mt-5 w-full"
                      onClick={() => void handleGuestSubmit()}
                      disabled={guestSubmitting}
                    >
                      {guestSubmitting ? (
                        <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Send size={17} aria-hidden="true" />
                      )}
                      {guestSubmitting ? "Mengirim foto..." : "Kirim foto ke room"}
                    </button>

                    <p className="mt-4 text-xs leading-5 text-neutral-500">
                      Fotomu hanya diunggah ke room ini untuk disusun oleh pembuat room, lalu dihapus setelah selesai
                      atau maksimal 48 jam. Kamu tidak bisa melihat foto pembuat room
                    </p>
                  </div>
                </aside>
              </div>
            ) : (
              <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
                <div className="lg:col-span-7">
                  <div className="relative">
                    <CameraViewport
                      videoRef={videoRef}
                      status={camera.status}
                      error={camera.error}
                      facingMode={camera.facingMode}
                      onStart={() => void camera.start()}
                      countdown={guestSession.countdown}
                      flashKey={guestSession.flashKey}
                      progressLabel={
                        guestSession.nextIndex >= 0
                          ? `Momen ${Math.min(guestSession.nextIndex + 1, room.guestCaptureCount)} dari ${room.guestCaptureCount}`
                          : `${guestSession.completedCount} dari ${room.guestCaptureCount} momen`
                      }
                    />
                    {guestSubmitting && (
                      <div className="absolute inset-0 grid place-items-center rounded-base bg-background/75">
                        <span className="flex items-center gap-2 rounded-base border border-neutral-200 bg-background px-4 py-2 text-sm text-neutral-700">
                          <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                          Mengirim foto...
                        </span>
                      </div>
                    )}
                  </div>

                  {camera.status === "ready" && (
                    <>
                      <div className="mt-4 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={camera.toggleFacing}
                          disabled={guestSession.busy || guestSubmitting}
                        >
                          <SwitchCamera size={17} aria-hidden="true" />
                          <span className="hidden sm:inline">Ganti kamera</span>
                          <span className="sm:hidden">Ganti</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary min-w-[132px] px-6"
                          onClick={() => void handleGuestShutter()}
                          disabled={guestSession.busy || guestSession.countdown !== null || guestSubmitting}
                        >
                          {guestSession.busy ? (
                            <>
                              <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
                              Menyiapkan
                            </>
                          ) : (
                            <span>{guestSession.retakeIndex !== null ? "Jepret ulang" : "Jepret foto"}</span>
                          )}
                        </button>
                        <div className="flex w-[76px] justify-end">
                          {guestSession.busy || guestSession.retakeIndex !== null ? (
                            <button type="button" className="btn btn-ghost px-2" onClick={guestSession.cancelCapture}>
                              Batal
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <div className="mt-4 flex items-center gap-2" aria-hidden="true">
                        {Array.from({ length: room.guestCaptureCount }, (_, index) => (
                          <span
                            key={index}
                            className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${
                              index < guestSession.completedCount ? "bg-primary-500" : "bg-neutral-200"
                            }`}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <aside className="lg:col-span-5">
                  <div className="card p-5 sm:p-6">
                    <div className="flex gap-4">
                      <div className="flex aspect-[4/5] w-[88px] shrink-0 items-center justify-center overflow-hidden rounded-base border border-neutral-200 bg-neutral-50 p-2">
                        <img
                          src={template.thumbnailPath}
                          alt={`Template ${template.name}`}
                          className="max-h-full w-auto rounded-[2px]"
                        />
                      </div>
                      <div className="min-w-0">
                        <span className="badge badge-blue">Peserta B</span>
                        <h1 className="mt-2 font-heading text-[22px] font-semibold leading-tight tracking-[-0.02em] text-neutral-900">
                          {template.name}
                        </h1>
                        <p className="mt-1 text-sm leading-6 text-neutral-500">
                          Ambil {room.guestCaptureCount} foto sesuai slotmu. Kamu tidak perlu login
                        </p>
                      </div>
                    </div>

                    <div className="mt-5 rounded-base bg-secondary-50 p-4 text-sm leading-6 text-neutral-600">
                      <p className="flex items-center gap-2 font-medium text-neutral-900">
                        <Users size={16} className="text-secondary-600" aria-hidden="true" />
                        Cara kerja room duo
                      </p>
                      <p className="mt-1">
                        Pembuat room sudah mengambil bagiannya di perangkatnya sendiri. Di sini kamu hanya mengambil dan
                        mengirim fotomu. Hasil akhir akan disusun oleh pembuat room, dan hanya dia yang memegang hasilnya
                        sampai dia mengirim salinan untukmu
                      </p>
                    </div>

                    {guestError && (
                      <div
                        role="alert"
                        className="mt-4 flex gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-sm leading-6 text-neutral-700"
                      >
                        <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                        <p>{guestError}</p>
                      </div>
                    )}

                    <ul className="mt-4 grid gap-2">
                      {Array.from({ length: room.guestCaptureCount }, (_, index) => {
                        const shot = guestSession.shots[index];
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
                              <span className="text-sm text-neutral-700">Foto {index + 1}</span>
                            </span>
                            <span className={`text-xs font-medium ${shot ? "text-success" : "text-neutral-400"}`}>
                              {shot ? "Terisi" : "Belum"}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </aside>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
