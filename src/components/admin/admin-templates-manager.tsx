"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  LoaderCircle,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  compatibilityLabel,
  type AdminTemplate,
  type UploadFinalizeResponse,
  type UploadInitResponse,
} from "@/lib/admin-types";
import { ApiClientError, deleteJsonWithBody, getJson, postJson } from "@/lib/client-api";
import type { TemplateCompatibility } from "@/lib/types";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

export function AdminTemplatesManager() {
  const router = useRouter();
  const [templates, setTemplates] = useState<AdminTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "draft">("all");

  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [compatibility, setCompatibility] = useState<TemplateCompatibility>("solo");
  const [radius, setRadius] = useState("2");
  const [sortOrder, setSortOrder] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadStep, setUploadStep] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<AdminTemplate | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getJson<{ templates: AdminTemplate[] }>("/api/admin/templates");
      setTemplates(data.templates);
    } catch (error) {
      setLoadError(error instanceof ApiClientError ? error.message : "Gagal memuat daftar template");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeCount = useMemo(() => templates.filter((template) => template.isActive).length, [templates]);
  const draftCount = templates.length - activeCount;
  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredTemplates = useMemo(
    () =>
      templates.filter((template) => {
        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "active" ? template.isActive : !template.isActive);
        const matchesQuery =
          !normalizedQuery ||
          [template.name, template.slug, template.category].some((value) =>
            value.toLowerCase().includes(normalizedQuery),
          );
        return matchesStatus && matchesQuery;
      }),
    [templates, statusFilter, normalizedQuery],
  );
  const filtersActive = normalizedQuery.length > 0 || statusFilter !== "all";
  const resetListFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
  };

  const resetUploadForm = () => {
    setFile(null);
    setName("");
    setSlug("");
    setSlugTouched(false);
    setCategory("");
    setDescription("");
    setCompatibility("solo");
    setRadius("2");
    setSortOrder("");
    setUploadStep("");
  };

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (uploading) return;
    setUploadError(null);
    setMessage(null);

    if (!file) {
      setUploadError("Pilih gambar template terlebih dahulu");
      return;
    }
    if (!ALLOWED_MIME.has(file.type)) {
      setUploadError("Format gambar harus JPG, PNG, atau WebP");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError("Ukuran gambar maksimal 10 MB");
      return;
    }
    const cleanName = name.trim();
    const cleanCategory = category.trim();
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanName) {
      setUploadError("Nama template wajib diisi");
      return;
    }
    if (!cleanCategory) {
      setUploadError("Kategori wajib diisi");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug) || cleanSlug.length < 3 || cleanSlug.length > 48) {
      setUploadError("Slug hanya boleh huruf kecil, angka, dan tanda hubung (3-48 karakter)");
      return;
    }
    const radiusNumber = Number(radius);
    if (!Number.isInteger(radiusNumber) || radiusNumber < 0 || radiusNumber > 100) {
      setUploadError("Radius harus bilangan bulat 0-100");
      return;
    }
    let sortOrderNumber: number | undefined;
    if (sortOrder.trim() !== "") {
      sortOrderNumber = Number(sortOrder);
      if (!Number.isInteger(sortOrderNumber)) {
        setUploadError("Urutan harus bilangan bulat");
        return;
      }
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !anonKey) {
      setUploadError("Supabase belum dikonfigurasi di halaman ini");
      return;
    }

    setUploading(true);
    try {
      const metadata = {
        slug: cleanSlug,
        name: cleanName,
        category: cleanCategory,
        description: description.trim(),
        compatibility,
        radius: radiusNumber,
        ...(sortOrderNumber !== undefined ? { sortOrder: sortOrderNumber } : {}),
      };

      setUploadStep("Menyiapkan upload aman...");
      const init = await postJson<UploadInitResponse>("/api/admin/templates/init", {
        ...metadata,
        file: { name: file.name, type: file.type, size: file.size },
      });

      setUploadStep("Mengunggah gambar sumber...");
      const storage = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { error: uploadStorageError } = await storage.storage
        .from("template-sources")
        .uploadToSignedUrl(init.path, init.token, file, { contentType: file.type });
      if (uploadStorageError) {
        throw new ApiClientError(`Gagal mengunggah gambar: ${uploadStorageError.message}`, 500, "UPLOAD_FAILED");
      }

      setUploadStep("Memproses background, mask, dan thumbnail...");
      const result = await postJson<UploadFinalizeResponse>("/api/admin/templates", {
        ...metadata,
        sourcePath: init.path,
      });

      resetUploadForm();
      await load();
      if (result.status === "draft") {
        router.push(`/admin/kalibrasi?slug=${encodeURIComponent(result.template.slug)}`);
        return;
      }
      setMessage({
        type: "success",
        text: `Template "${result.template.name}" berhasil diproses dan langsung tayang (${result.placeholderCount} area placeholder terdeteksi)`,
      });
    } catch (error) {
      setUploadError(
        error instanceof ApiClientError ? error.message : "Gagal memproses template. Coba lagi sebentar lagi",
      );
    } finally {
      setUploading(false);
      setUploadStep("");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteJsonWithBody<{ ok: boolean; slug: string }>(
        `/api/admin/templates/${encodeURIComponent(deleteTarget.slug)}`,
        { confirm: confirmText },
      );
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      setConfirmText("");
      await load();
      setMessage({ type: "success", text: `Template "${deletedName}" dihapus permanen` });
    } catch (error) {
      setDeleteError(error instanceof ApiClientError ? error.message : "Gagal menghapus template");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="container-page py-6 sm:py-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="section-kicker">Panel admin</p>
          <h1 className="mt-2 font-heading text-[28px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[34px]">
            Kelola template
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">
            Upload template baru akan diproses otomatis ke Supabase Storage dan langsung tampil di production bila
            lolos validasi. Template yang butuh kalibrasi masuk sebagai draft
          </p>
        </div>
        <button type="button" className="btn btn-secondary self-start lg:self-auto" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={16} className={loading ? "animate-spin" : undefined} aria-hidden="true" />
          Muat ulang
        </button>
      </div>

      {message && (
        <div
          role={message.type === "error" ? "alert" : "status"}
          className={`mt-5 flex items-start gap-2.5 rounded-base border p-3.5 text-sm leading-6 ${
            message.type === "error"
              ? "border-neutral-200 bg-neutral-50 text-neutral-700"
              : "border-success/30 bg-success/5 text-neutral-700"
          }`}
        >
          {message.type === "error" ? (
            <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
          )}
          <p>{message.text}</p>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-12 lg:items-start lg:gap-8">
        <section className="lg:sticky lg:top-20 lg:col-span-5 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
          <div className="card p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <span className="grid size-9 place-items-center rounded-base bg-neutral-100 text-neutral-900">
                <Upload size={17} aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-heading text-lg font-semibold text-neutral-900">Upload template baru</h2>
                <p className="text-xs text-neutral-500">JPG, PNG, atau WebP · maksimal 10 MB</p>
              </div>
            </div>

            <form onSubmit={(event) => void handleUpload(event)} className="mt-4 grid gap-3">
              {uploadError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-base border border-neutral-200 bg-neutral-50 p-2.5 text-sm leading-5 text-neutral-700"
                >
                  <AlertCircle size={17} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                  <p>{uploadError}</p>
                </div>
              )}

              <label className="grid gap-1 text-xs font-medium text-neutral-600">
                Gambar sumber
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    setFile(event.target.files?.[0] ?? null);
                    setUploadError(null);
                  }}
                  className="field-input py-1.5 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-neutral-100 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-neutral-900"
                  disabled={uploading}
                />
                {file && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-normal text-neutral-500">
                    <FileImage size={13} aria-hidden="true" />
                    {file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB
                  </span>
                )}
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1 text-xs font-medium text-neutral-600">
                  Nama template
                  <input
                    value={name}
                    maxLength={80}
                    required
                    onChange={(event) => {
                      const value = event.target.value;
                      setName(value);
                      if (!slugTouched) setSlug(slugify(value));
                      setUploadError(null);
                    }}
                    className="field-input min-w-0"
                    placeholder="Contoh: Summer Polaroid"
                    disabled={uploading}
                  />
                </label>

                <label className="grid min-w-0 gap-1 text-xs font-medium text-neutral-600">
                  Slug
                  <input
                    value={slug}
                    maxLength={48}
                    required
                    onChange={(event) => {
                      setSlugTouched(true);
                      setSlug(event.target.value.toLowerCase());
                      setUploadError(null);
                    }}
                    className="field-input min-w-0 font-mono text-sm"
                    placeholder="summer-polaroid"
                    disabled={uploading}
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="grid min-w-0 gap-1 text-xs font-medium text-neutral-600">
                  Kategori
                  <input
                    value={category}
                    maxLength={40}
                    required
                    onChange={(event) => setCategory(event.target.value)}
                    className="field-input min-w-0"
                    placeholder="Polaroid"
                    disabled={uploading}
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-medium text-neutral-600">
                  Kompatibilitas
                  <select
                    value={compatibility}
                    onChange={(event) => setCompatibility(event.target.value as TemplateCompatibility)}
                    className="field-input"
                    disabled={uploading}
                  >
                    <option value="solo">Solo</option>
                    <option value="duo">Duo</option>
                    <option value="both">Solo &amp; Duo</option>
                  </select>
                </label>
              </div>

              <label className="grid gap-1 text-xs font-medium text-neutral-600">
                Deskripsi
                <textarea
                  value={description}
                  maxLength={400}
                  rows={2}
                  onChange={(event) => setDescription(event.target.value)}
                  className="field-input resize-y py-2"
                  placeholder="Deskripsi singkat tampilan template"
                  disabled={uploading}
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="grid min-w-0 gap-1 text-xs font-medium text-neutral-600">
                  Radius sudut
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={radius}
                    onChange={(event) => setRadius(event.target.value)}
                    className="field-input min-w-0"
                    disabled={uploading}
                  />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-medium text-neutral-600">
                  Urutan (opsional)
                  <input
                    type="number"
                    value={sortOrder}
                    onChange={(event) => setSortOrder(event.target.value)}
                    className="field-input min-w-0"
                    placeholder="Otomatis"
                    disabled={uploading}
                  />
                </label>
              </div>

              <button type="submit" className="btn btn-primary w-full" disabled={uploading}>
                {uploading ? (
                  <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Upload size={16} aria-hidden="true" />
                )}
                {uploading ? uploadStep || "Memproses..." : "Upload & proses"}
              </button>
              <p className="text-[11px] leading-4 text-neutral-500">
                Placeholder abu-abu pada template solo langsung tayang; template duo atau tanpa placeholder masuk draft
                untuk kalibrasi
              </p>
            </form>
          </div>
        </section>

        <section className="min-w-0 lg:col-span-7">
          <div className="card overflow-hidden">
            <div className="border-b border-neutral-200 p-4 sm:px-5">
              <div>
                <h2 className="font-heading text-lg font-semibold text-neutral-900">Daftar template</h2>
                <p className="text-xs text-neutral-500">
                  {loading
                    ? "Memuat template..."
                    : filtersActive
                      ? `Menampilkan ${filteredTemplates.length} dari ${templates.length} template`
                      : `${templates.length} template · ${activeCount} aktif · ${draftCount} draft`}
                </p>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
                    aria-hidden="true"
                  />
                  <input
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="field-input pl-9 pr-10 text-sm"
                    placeholder="Cari nama, slug, atau kategori"
                    aria-label="Cari template"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Hapus pencarian"
                      className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-base text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <select
                  value={statusFilter}
                  onChange={(event) =>
                    setStatusFilter(event.target.value as "all" | "active" | "draft")
                  }
                  className="field-input w-full text-sm sm:w-36"
                  aria-label="Filter status template"
                >
                  <option value="all">Semua status</option>
                  <option value="active">Aktif</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center gap-3 p-6 text-sm text-neutral-500">
                <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
                Memuat template...
              </div>
            ) : loadError ? (
              <div className="p-6 text-sm text-neutral-700">
                <div className="flex items-start gap-2.5">
                  <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                  <p>{loadError}</p>
                </div>
                <button type="button" className="btn btn-secondary mt-4" onClick={() => void load()}>
                  Coba lagi
                </button>
              </div>
            ) : templates.length === 0 ? (
              <div className="p-6 text-sm text-neutral-500">Belum ada template di Supabase</div>
            ) : filteredTemplates.length === 0 ? (
              <div className="p-6 text-sm text-neutral-500">
                <p>Tidak ada template yang cocok dengan pencarian atau filter</p>
                <button type="button" className="btn btn-secondary mt-4" onClick={resetListFilters}>
                  Reset filter
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-neutral-200">
                {filteredTemplates.map((template) => (
                  <li key={template.slug} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:px-5">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <img
                        src={template.thumbnailPath}
                        alt=""
                        className="h-16 w-12 shrink-0 rounded-[6px] border border-neutral-200 bg-neutral-100 object-cover"
                        loading="lazy"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-medium text-neutral-900">{template.name}</p>
                          <span className={`badge ${template.isActive ? "badge-blue" : ""}`}>
                            {template.isActive ? "Aktif" : "Draft"}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-neutral-500">
                          <span className="font-mono">{template.slug}</span> · {compatibilityLabel(template.compatibility)} ·{" "}
                          {template.slots.length} slot
                        </p>
                        <p className="mt-0.5 text-[11px] text-neutral-400">Diperbarui {formatDate(template.updatedAt)}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={`/admin/kalibrasi?slug=${encodeURIComponent(template.slug)}`}
                        className="btn btn-secondary px-3"
                      >
                        <SlidersHorizontal size={15} aria-hidden="true" />
                        {template.isActive ? "Kalibrasi / edit" : "Lanjutkan kalibrasi"}
                      </Link>
                      <button
                        type="button"
                        className="btn btn-ghost px-2.5 text-danger"
                        title={`Hapus permanen ${template.name}`}
                        aria-label={`Hapus permanen ${template.name}`}
                        onClick={() => {
                          setDeleteTarget(template);
                          setConfirmText("");
                          setDeleteError(null);
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/50 p-4" role="dialog" aria-modal="true">
          <div className="card w-full max-w-md bg-background p-5 shadow-overlay">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="section-kicker text-danger">Hapus permanen</p>
                <h2 className="mt-1 font-heading text-xl font-semibold text-neutral-900">{deleteTarget.name}</h2>
                <p className="mt-1 text-xs text-neutral-500">
                  <span className="font-mono">{deleteTarget.slug}</span>
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost px-2"
                aria-label="Tutup dialog"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="mt-4 rounded-base border border-neutral-200 bg-neutral-50 p-3 text-xs leading-5 text-neutral-600">
              Tindakan ini menghapus baris template dan aset di bucket <code>template-assets</code>/<code>template-sources</code>{" "}
              secara permanen dan tidak bisa dibatalkan. Template yang masih dipakai hasil/room duo akan ditolak
            </p>
            {deleteError && (
              <p role="alert" className="mt-3 flex items-start gap-2 text-xs leading-5 text-danger">
                <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                {deleteError}
              </p>
            )}
            <label className="mt-4 grid gap-1.5 text-xs font-medium text-neutral-900">
              Ketik <span className="font-mono">{deleteTarget.slug}</span> untuk konfirmasi
              <input
                autoFocus
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                className="field-input font-mono text-sm"
                placeholder={deleteTarget.slug}
                disabled={deleting}
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Batal
              </button>
              <button
                type="button"
                className="btn bg-danger text-white hover:bg-danger/90"
                onClick={() => void handleDelete()}
                disabled={deleting || confirmText !== deleteTarget.slug}
              >
                {deleting ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                {deleting ? "Menghapus..." : "Hapus permanen"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
