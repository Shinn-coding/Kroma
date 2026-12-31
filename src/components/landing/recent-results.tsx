"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Images,
  Link2,
  LoaderCircle,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { ApiClientError, copyToClipboard, deleteJson } from "@/lib/client-api";
import { downloadBlob } from "@/lib/compose";
import { getFilterPreset } from "@/lib/filters";
import {
  clearLocalResultShare,
  deleteLocalResult,
  listLocalResults,
  type LocalResult,
} from "@/lib/local-results";

interface ResultItem {
  record: LocalResult;
  url: string;
}

export function RecentResults() {
  const [items, setItems] = useState<ResultItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const urlsRef = useRef<Map<string, string>>(new Map());

  const reload = useCallback(async () => {
    const records = await listLocalResults();
    const nextIds = new Set(records.map((record) => record.id));
    urlsRef.current.forEach((url, id) => {
      if (!nextIds.has(id)) {
        URL.revokeObjectURL(url);
        urlsRef.current.delete(id);
      }
    });
    const nextItems = records.map((record) => {
      let url = urlsRef.current.get(record.id);
      if (!url) {
        url = URL.createObjectURL(record.image);
        urlsRef.current.set(record.id, url);
      }
      return { record, url };
    });
    setItems(nextItems);
    setLoaded(true);
  }, []);

  useEffect(() => {
    const urls = urlsRef.current;
    void reload();
    const onFocus = () => void reload();
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, [reload]);

  const selected = items.find((item) => item.record.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  const handleCopyShare = async (shareUrl: string) => {
    const success = await copyToClipboard(shareUrl);
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      setError("Gagal menyalin otomatis. Pilih teks link lalu salin manual");
    }
  };

  const handleDelete = async (record: LocalResult) => {
    const activeShare = record.share?.deleteToken ? record.share : null;
    const question = activeShare
      ? "Hasil ini punya link berbagi aktif. Hapus dari perangkat sekaligus cabut link berbaginya?"
      : "Hapus hasil ini dari perangkat? Tindakan ini tidak bisa dibatalkan";
    if (!window.confirm(question)) return;
    setError(null);
    if (activeShare?.deleteToken) {
      setBusyId(record.id);
      try {
        await deleteJson<{ slug: string }>(`/api/results/${encodeURIComponent(activeShare.slug)}`, {
          "x-owner-token": activeShare.deleteToken,
        });
        await clearLocalResultShare(record.id);
      } catch (caught) {
        setError(
          caught instanceof ApiClientError
            ? caught.message
            : "Gagal mencabut link berbagi. Hasil belum dihapus dari perangkat",
        );
        setBusyId(null);
        return;
      }
      setBusyId(null);
    }
    await deleteLocalResult(record.id);
    const url = urlsRef.current.get(record.id);
    if (url) {
      URL.revokeObjectURL(url);
      urlsRef.current.delete(record.id);
    }
    if (selectedId === record.id) setSelectedId(null);
    await reload();
  };

  const handleRevoke = async (record: LocalResult) => {
    const share = record.share;
    if (!share?.deleteToken) return;
    if (!window.confirm("Cabut link berbagi? Link tidak akan bisa dibuka lagi")) return;
    setBusyId(record.id);
    setError(null);
    try {
      await deleteJson<{ slug: string }>(`/api/results/${encodeURIComponent(share.slug)}`, {
        "x-owner-token": share.deleteToken,
      });
      await clearLocalResultShare(record.id);
      await reload();
    } catch (caught) {
      setError(caught instanceof ApiClientError ? caught.message : "Gagal mencabut link. Coba lagi");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section id="hasil" className="scroll-mt-24 border-b border-neutral-200">
      <div className="container-page py-12 sm:py-16">
        <div data-reveal className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl">
            <p className="section-kicker">Di perangkat ini</p>
            <h2 className="mt-3 font-heading text-[28px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[34px]">
              Hasil terakhir
            </h2>
            <p className="mt-2 text-sm leading-6 text-neutral-500 sm:text-base">
              Hasil solo dan duo yang kamu selesaikan muncul di sini. Tersimpan lokal di browser ini selama 7 hari
              (maksimal 3 hasil terakhir); tidak ada yang diunggah otomatis
            </p>
          </div>
        </div>

        {error && !selected && (
          <div
            role="alert"
            className="mt-6 flex gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-sm leading-6 text-neutral-700"
          >
            <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        {!loaded ? (
          <div className="mt-6 flex items-center gap-2 text-sm text-neutral-500">
            <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
            Memuat hasil lokal...
          </div>
        ) : items.length === 0 ? (
          <div className="mt-6 flex items-center gap-3 rounded-base border border-dashed border-neutral-300 p-5 text-sm text-neutral-500">
            <Images size={18} aria-hidden="true" />
            Belum ada hasil di perangkat ini. Selesaikan sesi solo atau room duo untuk melihatnya di sini
          </div>
        ) : (
          <div
            className={
              items.length === 1
                ? "mt-7 max-w-3xl"
                : items.length === 2
                  ? "mt-7 grid gap-5 sm:grid-cols-2"
                  : "mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
            }
          >
            {items.map(({ record, url }) => {
              const single = items.length === 1;
              return (
              <article
                key={record.id}
                className={`card flex overflow-hidden ${single ? "flex-col sm:flex-row" : "flex-col"}`}
              >
                <div
                  className={
                    single
                      ? "flex h-56 shrink-0 items-center justify-center overflow-hidden border-b border-neutral-200 bg-neutral-50 p-4 sm:h-72 sm:w-64 sm:border-b-0 sm:border-r"
                      : "flex aspect-[4/3] items-center justify-center overflow-hidden border-b border-neutral-200 bg-neutral-50 p-4"
                  }
                >
                  <img
                    src={url}
                    alt={`Hasil ${record.templateName}`}
                    className="max-h-full w-auto max-w-full rounded-[3px] object-contain shadow-card"
                  />
                </div>
                <div className={`flex flex-1 flex-col p-4 ${single ? "justify-center sm:p-5" : ""}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`badge ${record.kind === "duo" ? "badge-blue" : ""}`}>
                      {record.kind === "duo" ? (
                        <>
                          <Users size={13} aria-hidden="true" />
                          Duo
                        </>
                      ) : (
                        "Solo"
                      )}
                    </span>
                    <span className="badge">{getFilterPreset(record.filter).label}</span>
                    {record.share && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-secondary-700">
                        <Link2 size={13} aria-hidden="true" />
                        Link aktif
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 font-heading text-lg font-semibold tracking-[-0.01em] text-neutral-900">
                    {record.templateName}
                  </h3>
                  <p className="mt-1 text-xs text-neutral-500">
                    {new Date(record.createdAt).toLocaleString("id-ID", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                  <div className="mt-4 flex items-center gap-2 border-t border-neutral-200 pt-4">
                    <button
                      type="button"
                      className="btn btn-secondary flex-1"
                      onClick={() => {
                        setError(null);
                        setCopied(false);
                        setSelectedId(record.id);
                      }}
                    >
                      Lihat hasil
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost px-2.5"
                      onClick={() => void handleDelete(record)}
                      aria-label={`Hapus hasil ${record.templateName} dari perangkat`}
                    >
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        )}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-primary-950/60 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Hasil ${selected.record.templateName}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedId(null);
          }}
        >
          <div className="max-h-[92svh] w-full max-w-5xl overflow-y-auto rounded-base border border-neutral-200 bg-background shadow-overlay">
            <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <p className="truncate font-heading text-base font-semibold text-neutral-900">
                  {selected.record.templateName}
                </p>
                <p className="text-xs text-neutral-500">
                  {selected.record.kind === "duo" ? "Duo" : "Solo"} · {getFilterPreset(selected.record.filter).label} ·
                  tersimpan di perangkat ini
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost px-2"
                onClick={() => setSelectedId(null)}
                aria-label="Tutup pratinjau"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-12">
              <div className="flex min-h-[240px] items-center justify-center overflow-hidden rounded-base border border-neutral-200 bg-neutral-100 p-3 lg:col-span-7">
                <img
                  src={selected.url}
                  alt={`Hasil ${selected.record.templateName}`}
                  className="h-auto max-h-[68svh] w-auto max-w-full rounded-[4px] shadow-card"
                />
              </div>

              <div className="lg:col-span-5">
                {error && (
                  <div
                    role="alert"
                    className="mb-4 flex gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-3 text-sm leading-6 text-neutral-700"
                  >
                    <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                    <p>{error}</p>
                  </div>
                )}

                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    className="btn btn-primary w-full"
                    onClick={() =>
                      downloadBlob(
                        selected.record.image,
                        `kromatik-${selected.record.templateSlug}-${selected.record.kind}.jpg`,
                      )
                    }
                  >
                    <Download size={17} aria-hidden="true" />
                    Unduh JPG
                  </button>

                  {selected.record.share ? (
                    <div className="rounded-base border border-neutral-200 bg-neutral-50 p-4">
                      <p className="flex items-center gap-2 text-sm font-medium text-neutral-900">
                        <Link2 size={16} className="text-secondary-600" aria-hidden="true" />
                        Link privat aktif
                      </p>
                      <div className="mt-3 flex gap-2">
                        <label htmlFor="local-share-url" className="sr-only">
                          Link hasil foto
                        </label>
                        <input
                          id="local-share-url"
                          readOnly
                          value={selected.record.share.url}
                          onFocus={(event) => event.currentTarget.select()}
                          className="field-input min-w-0 flex-1 text-sm"
                        />
                        <button
                          type="button"
                          className="btn btn-primary shrink-0"
                          onClick={() => void handleCopyShare(selected.record.share!.url)}
                        >
                          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                          {copied ? "Tersalin" : "Salin"}
                        </button>
                      </div>
                      <p className="mt-2 text-xs leading-5 text-neutral-500">
                        Berlaku sampai{" "}
                        {new Date(selected.record.share.expiresAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                        . Siapa pun yang punya link ini bisa membuka hasilnya
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <a
                          href={selected.record.share.url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-secondary"
                        >
                          Buka link
                          <ExternalLink size={15} aria-hidden="true" />
                        </a>
                        {selected.record.share.deleteToken && (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => void handleRevoke(selected.record)}
                            disabled={busyId === selected.record.id}
                          >
                            {busyId === selected.record.id ? (
                              <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 size={16} aria-hidden="true" />
                            )}
                            Cabut link
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="rounded-base border border-neutral-200 bg-neutral-50 p-3.5 text-xs leading-5 text-neutral-500">
                      Hasil ini belum dibagikan ke server. Gunakan tombol buat link di studio atau room duo bila ingin
                      membagikannya secara eksplisit
                    </p>
                  )}

                  <button
                    type="button"
                    className="btn btn-ghost w-full text-danger"
                    onClick={() => void handleDelete(selected.record)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    Hapus dari perangkat
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
