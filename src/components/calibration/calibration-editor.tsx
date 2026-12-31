"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  LoaderCircle,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Trash2,
} from "lucide-react";
import {
  compatibilityLabel,
  isDuoReady,
  type AdminTemplate,
} from "@/lib/admin-types";
import {
  moveSlot,
  resizeSlot,
  rotationFromDrag,
  type ResizeCorner,
} from "@/lib/calibration-geometry";
import { ApiClientError, getJson, putJson } from "@/lib/client-api";
import type { SlotOwner, TemplateSlot } from "@/lib/types";

type DragMode = "move" | "resize" | "rotate";

interface DragState {
  mode: DragMode;
  pointerId: number;
  slug: string;
  slotId: string;
  startX: number;
  startY: number;
  stageLeft: number;
  stageTop: number;
  scale: number;
  canvasWidth: number;
  canvasHeight: number;
  original: TemplateSlot;
  corner?: ResizeCorner;
  centerX?: number;
  centerY?: number;
  startPointerAngle?: number;
  startRotation?: number;
}

function slotRadius(slot: TemplateSlot, templateRadius: number): number {
  return Math.min(Math.max(0, slot.radius ?? templateRadius), slot.w / 2, slot.h / 2);
}

const RESIZE_HANDLES: Array<{ key: string; corner: ResizeCorner; position: string }> = [
  {
    key: "top-left",
    corner: { x: -1, y: -1 },
    position: "left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
  },
  {
    key: "top-right",
    corner: { x: 1, y: -1 },
    position: "left-full top-0 -translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
  },
  {
    key: "bottom-left",
    corner: { x: -1, y: 1 },
    position: "left-0 top-full -translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
  },
  {
    key: "bottom-right",
    corner: { x: 1, y: 1 },
    position: "left-full top-full -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
  },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatDegrees(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

function stepValue(raw: string) {
  if (raw.trim() === "") return 0;
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

export function CalibrationEditor({ initialSlug }: { initialSlug?: string }) {
  const [templates, setTemplates] = useState<AdminTemplate[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [showOverlay, setShowOverlay] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState<"draft" | "publish" | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getJson<{ templates: AdminTemplate[] }>("/api/admin/templates");
      setTemplates(data.templates);
      setSelectedSlug((current) => {
        if (current && data.templates.some((template) => template.slug === current)) return current;
        if (initialSlug && data.templates.some((template) => template.slug === initialSlug)) return initialSlug;
        return data.templates[0]?.slug ?? "";
      });
      setSelectedSlotId(null);
    } catch (error) {
      setLoadError(error instanceof ApiClientError ? error.message : "Gagal memuat data template");
    } finally {
      setLoading(false);
    }
  }, [initialSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedTemplate = useMemo(
    () => templates.find((template) => template.slug === selectedSlug) ?? null,
    [selectedSlug, templates],
  );
  const selectedSlot = useMemo(
    () => selectedTemplate?.slots.find((slot) => slot.id === selectedSlotId) ?? null,
    [selectedSlotId, selectedTemplate],
  );

  const updateTemplate = useCallback((slug: string, updater: (template: AdminTemplate) => AdminTemplate) => {
    setTemplates((current) => current.map((template) => (template.slug === slug ? updater(template) : template)));
  }, []);

  const updateSlot = useCallback(
    (slug: string, slotId: string, updater: (slot: TemplateSlot) => TemplateSlot) => {
      updateTemplate(slug, (template) => ({
        ...template,
        slots: template.slots.map((slot) => (slot.id === slotId ? updater(slot) : slot)),
      }));
    },
    [updateTemplate],
  );

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      if (drag.mode === "move") {
        const dx = (event.clientX - drag.startX) / drag.scale;
        const dy = (event.clientY - drag.startY) / drag.scale;
        const next = moveSlot(drag.original, dx, dy, drag.canvasWidth, drag.canvasHeight);
        updateSlot(drag.slug, drag.slotId, (slot) => ({ ...slot, x: next.x, y: next.y }));
        return;
      }
      const px = (event.clientX - drag.stageLeft) / drag.scale;
      const py = (event.clientY - drag.stageTop) / drag.scale;
      if (drag.mode === "resize" && drag.corner) {
        const next = resizeSlot(drag.original, drag.corner, px, py, drag.canvasWidth, drag.canvasHeight);
        updateSlot(drag.slug, drag.slotId, (slot) => ({
          ...slot,
          x: next.x,
          y: next.y,
          w: next.w,
          h: next.h,
        }));
        return;
      }
      if (drag.mode === "rotate") {
        const pointerAngle = Math.atan2(py - (drag.centerY ?? 0), px - (drag.centerX ?? 0));
        const rotation = rotationFromDrag(
          drag.startRotation ?? 0,
          drag.startPointerAngle ?? 0,
          pointerAngle,
          event.shiftKey,
        );
        updateSlot(drag.slug, drag.slotId, (slot) => ({
          ...slot,
          ...(rotation ? { rotation } : { rotation: undefined }),
        }));
      }
    };
    const onPointerUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [updateSlot]);

  const startDrag = (
    event: React.PointerEvent,
    slot: TemplateSlot,
    mode: DragMode,
    corner?: ResizeCorner,
  ) => {
    if (!selectedTemplate || !stageRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const slotElement = (event.currentTarget as HTMLElement).closest("[data-slot-id]") as HTMLElement | null;
    slotElement?.focus({ preventScroll: true });
    setSelectedSlotId(slot.id);
    setMessage(null);
    const rect = stageRef.current.getBoundingClientRect();
    const scale = rect.width / selectedTemplate.canvasWidth || 1;
    const base = {
      pointerId: event.pointerId,
      slug: selectedTemplate.slug,
      slotId: slot.id,
      startX: event.clientX,
      startY: event.clientY,
      stageLeft: rect.left,
      stageTop: rect.top,
      scale,
      canvasWidth: selectedTemplate.canvasWidth,
      canvasHeight: selectedTemplate.canvasHeight,
      original: { ...slot },
    };
    if (mode === "resize" && corner) {
      dragRef.current = { ...base, mode, corner };
      return;
    }
    if (mode === "rotate") {
      const centerX = slot.x + slot.w / 2;
      const centerY = slot.y + slot.h / 2;
      const px = (event.clientX - rect.left) / scale;
      const py = (event.clientY - rect.top) / scale;
      dragRef.current = {
        ...base,
        mode,
        centerX,
        centerY,
        startRotation: slot.rotation ?? 0,
        startPointerAngle: Math.atan2(py - centerY, px - centerX),
      };
      return;
    }
    dragRef.current = { ...base, mode: "move" };
  };

  const addSlot = () => {
    if (!selectedTemplate) return;
    const { slug, canvasWidth, canvasHeight, slots, compatibility } = selectedTemplate;
    let nextNumber = 1;
    while (slots.some((slot) => slot.id === `s${nextNumber}`)) nextNumber += 1;
    const id = `s${nextNumber}`;

    let owner: SlotOwner | undefined;
    let moment = 0;
    if (compatibility !== "solo") {
      const aMoments = [...new Set(slots.filter((slot) => slot.owner === "a").map((slot) => slot.moment))];
      const bMoments = [...new Set(slots.filter((slot) => slot.owner === "b").map((slot) => slot.moment))];
      if (!aMoments.includes(0)) {
        owner = "a";
        moment = 0;
      } else if (!bMoments.includes(0)) {
        owner = "b";
        moment = 0;
      } else {
        owner = aMoments.length <= bMoments.length ? "a" : "b";
        const list = owner === "a" ? aMoments : bMoments;
        moment = Math.max(...list) + 1;
      }
    }

    const w = Math.min(360, Math.round(canvasWidth * 0.42));
    const h = Math.min(420, Math.round(canvasHeight * 0.28));
    const slot: TemplateSlot = {
      id,
      x: Math.round((canvasWidth - w) / 2),
      y: Math.round((canvasHeight - h) / 2),
      w,
      h,
      moment,
      ...(owner ? { owner } : {}),
    };
    updateTemplate(slug, (template) => ({ ...template, slots: [...template.slots, slot] }));
    setSelectedSlotId(id);
    setMessage(null);
  };

  const deleteSelectedSlot = () => {
    if (!selectedTemplate || !selectedSlot || selectedTemplate.slots.length <= 1) return;
    updateTemplate(selectedTemplate.slug, (template) => ({
      ...template,
      slots: template.slots.filter((slot) => slot.id !== selectedSlot.id),
    }));
    setSelectedSlotId(null);
    setMessage(null);
  };

  const duplicateSelectedSlot = () => {
    if (!selectedTemplate || !selectedSlot) return;
    const { slug, canvasWidth, canvasHeight, slots } = selectedTemplate;
    let nextNumber = 1;
    while (slots.some((slot) => slot.id === `s${nextNumber}`)) nextNumber += 1;
    const id = `s${nextNumber}`;
    const maxMoment = Math.max(0, ...slots.map((slot) => slot.moment));
    const copy: TemplateSlot = {
      ...selectedSlot,
      id,
      x: Math.round(clamp(selectedSlot.x + 24, 0, Math.max(0, canvasWidth - selectedSlot.w))),
      y: Math.round(clamp(selectedSlot.y + 24, 0, Math.max(0, canvasHeight - selectedSlot.h))),
      moment: maxMoment + 1,
      ...(selectedSlot.maskPath ? { maskPath: undefined } : {}),
    };
    updateTemplate(slug, (template) => ({ ...template, slots: [...template.slots, copy] }));
    setSelectedSlotId(id);
    setMessage(null);
  };

  const handleSave = async (publish: boolean) => {
    if (!selectedTemplate || savingAction) return;
    if (selectedTemplate.slots.length === 0) {
      setMessage({ type: "error", text: "Minimal harus ada 1 slot sebelum menyimpan" });
      return;
    }
    setSavingAction(publish ? "publish" : "draft");
    setMessage(null);
    try {
      const result = await putJson<{ template: AdminTemplate }>(
        `/api/admin/templates/${encodeURIComponent(selectedTemplate.slug)}/calibrate`,
        {
          name: selectedTemplate.name,
          category: selectedTemplate.category,
          description: selectedTemplate.description,
          radius: Math.round(selectedTemplate.radius),
          sortOrder: Math.round(selectedTemplate.sortOrder),
          slots: selectedTemplate.slots.map((slot) => ({
            id: slot.id,
            x: slot.x,
            y: slot.y,
            w: slot.w,
            h: slot.h,
            moment: slot.moment,
            ...(slot.rotation ? { rotation: slot.rotation } : {}),
            ...(slot.radius ? { radius: slot.radius } : {}),
            ...(slot.owner ? { owner: slot.owner } : {}),
          })),
          publish,
        },
      );
      setTemplates((current) =>
        current.map((template) => (template.slug === result.template.slug ? result.template : template)),
      );
      setMessage({
        type: "success",
        text: result.template.isActive
          ? "Template tersimpan, aset dibangun ulang, dan sudah aktif di production"
          : "Draft template tersimpan. Publish jika posisi slot sudah siap tampil",
      });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof ApiClientError ? error.message : "Gagal menyimpan perubahan template",
      });
    } finally {
      setSavingAction(null);
    }
  };

  const needsDuoWarning =
    selectedTemplate &&
    selectedTemplate.compatibility !== "solo" &&
    !isDuoReady(selectedTemplate.slots);
  const selectedRotation = selectedSlot ? formatDegrees(selectedSlot.rotation ?? 0) : "0";

  return (
    <main className="container-page py-6 sm:py-8">
      <div>
        <p className="section-kicker">Admin · kalibrasi</p>
        <h1 className="mt-2 font-heading text-[28px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[34px]">
          Kalibrasi posisi slot
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-500">
          Geser kotak untuk memindahkan slot, tarik salah satu pegangan sudut untuk mengubah ukuran, atau tarik
          pegangan bundar di atas slot untuk memutar. Tahan Shift saat memutar untuk snap 15° dan gunakan tombol panah
          untuk geser 1 px (Shift 10 px). Menyimpan akan membangun ulang background, mask, thumbnail, lalu
          menyinkronkan ke Supabase
        </p>
      </div>

      <div className="mt-5 border-b border-neutral-200 bg-background py-2.5 lg:sticky lg:top-16 lg:z-30 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <select
            aria-label="Pilih template"
            value={selectedSlug}
            onChange={(event) => {
              setSelectedSlug(event.target.value);
              setSelectedSlotId(null);
              setMessage(null);
            }}
            className="field-input min-w-0 max-w-full flex-1 truncate lg:max-w-sm"
            disabled={loading || templates.length === 0 || Boolean(savingAction)}
          >
            {templates.map((template) => (
              <option key={template.slug} value={template.slug}>
                {template.sortOrder}. {template.name} ({template.slug}){template.isActive ? "" : " · draft"}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-secondary shrink-0"
            onClick={() => void load()}
            disabled={loading || Boolean(savingAction)}
          >
            <RotateCcw size={16} aria-hidden="true" />
            Muat ulang
          </button>
          {selectedTemplate && !selectedTemplate.isActive && (
            <button
              type="button"
              className="btn btn-secondary shrink-0"
              onClick={() => void handleSave(false)}
              disabled={Boolean(savingAction) || loading}
            >
              {savingAction === "draft" ? (
                <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <Save size={16} aria-hidden="true" />
              )}
              {savingAction === "draft" ? "Menyimpan..." : "Simpan draft"}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary shrink-0"
            onClick={() => void handleSave(true)}
            disabled={Boolean(savingAction) || loading || !selectedTemplate}
            title={
              selectedTemplate && !selectedTemplate.isActive ? "Validasi lalu aktifkan di production" : "Simpan & perbarui"
            }
          >
            {savingAction === "publish" ? (
              <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <Save size={16} aria-hidden="true" />
            )}
            {savingAction === "publish"
              ? "Menyimpan..."
              : selectedTemplate?.isActive
                ? "Simpan perubahan"
                : "Simpan & publish"}
          </button>
        </div>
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

      {loading ? (
        <div className="mt-10 flex items-center gap-3 rounded-base border border-neutral-200 p-8 text-sm text-neutral-500">
          <LoaderCircle size={20} className="animate-spin" aria-hidden="true" />
          Memuat data template...
        </div>
      ) : loadError ? (
        <div className="mt-10 flex items-start gap-3 rounded-base border border-neutral-200 p-6 text-sm text-neutral-700">
          <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
          <div>
            <p>{loadError}</p>
            <button type="button" className="btn btn-secondary mt-4" onClick={() => void load()}>
              Coba lagi
            </button>
          </div>
        </div>
      ) : !selectedTemplate ? (
        <div className="mt-10 rounded-base border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500">
          Belum ada template. Upload template baru dari halaman kelola template
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12 lg:gap-8">
          <section className="lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge">{compatibilityLabel(selectedTemplate.compatibility)}</span>
                <span className="badge">{selectedTemplate.slots.length} slot</span>
                <span className={`badge ${selectedTemplate.isActive ? "badge-blue" : ""}`}>
                  {selectedTemplate.isActive ? "Aktif di production" : "Draft"}
                </span>
                <span className="text-xs text-neutral-500">
                  Kanvas {selectedTemplate.canvasWidth} × {selectedTemplate.canvasHeight}
                </span>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-neutral-600">
                <input
                  type="checkbox"
                  checked={showOverlay}
                  onChange={(event) => setShowOverlay(event.target.checked)}
                  className="size-4 accent-neutral-900"
                />
                Tampilkan overlay
              </label>
            </div>

            <div className="rounded-base border border-neutral-200 bg-neutral-100 p-3 sm:p-5">
              <div
                ref={stageRef}
                className="relative mx-auto w-full max-w-[560px] select-none rounded-[4px] bg-white shadow-card"
                style={{ aspectRatio: `${selectedTemplate.canvasWidth} / ${selectedTemplate.canvasHeight}` }}
                onPointerDown={() => setSelectedSlotId(null)}
              >
                <img
                  src={selectedTemplate.backgroundPath}
                  alt={`Background ${selectedTemplate.name}`}
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full rounded-[4px] object-fill"
                />
                {showOverlay && (
                  <img
                    src={selectedTemplate.overlayPath}
                    alt=""
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full rounded-[4px] object-fill opacity-70"
                  />
                )}
                {selectedSlot && (
                  <div className="pointer-events-none absolute right-2 top-2 z-30 rounded-base bg-neutral-900/85 px-2.5 py-1.5 font-mono text-[11px] leading-none text-white shadow-sm">
                    {selectedSlot.id} · X {selectedSlot.x} · Y {selectedSlot.y} · {selectedSlot.w}×{selectedSlot.h} ·{" "}
                    {selectedRotation}°
                  </div>
                )}
                {selectedTemplate.slots.map((slot, index) => {
                  const active = slot.id === selectedSlotId;
                  return (
                    <div
                      key={slot.id}
                      data-slot-id={slot.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`Slot ${slot.id}${slot.owner ? ` owner ${slot.owner}` : ""} momen ${slot.moment}`}
                      onPointerDown={(event) => startDrag(event, slot, "move")}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedSlotId(slot.id);
                          return;
                        }
                        const step = event.shiftKey ? 10 : 1;
                        const dx =
                          event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
                        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
                        if (dx === 0 && dy === 0) return;
                        event.preventDefault();
                        setSelectedSlotId(slot.id);
                        updateSlot(selectedTemplate.slug, slot.id, (current) => {
                          const next = moveSlot(
                            current,
                            dx,
                            dy,
                            selectedTemplate.canvasWidth,
                            selectedTemplate.canvasHeight,
                          );
                          return { ...current, x: next.x, y: next.y };
                        });
                        setMessage(null);
                      }}
                      className={`absolute touch-none border-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 ${
                        active
                          ? "z-20 cursor-grab border-cyan-500 bg-cyan-400/20 active:cursor-grabbing"
                          : "z-10 cursor-grab border-primary-500/80 bg-primary-500/10 hover:border-primary-700 active:cursor-grabbing"
                      }`}
                      style={{
                        left: `${(slot.x / selectedTemplate.canvasWidth) * 100}%`,
                        top: `${(slot.y / selectedTemplate.canvasHeight) * 100}%`,
                        width: `${(slot.w / selectedTemplate.canvasWidth) * 100}%`,
                        height: `${(slot.h / selectedTemplate.canvasHeight) * 100}%`,
                        borderRadius: `${(slotRadius(slot, selectedTemplate.radius) / slot.w) * 100}% / ${(slotRadius(slot, selectedTemplate.radius) / slot.h) * 100}%`,
                        transform: slot.rotation ? `rotate(${slot.rotation}deg)` : undefined,
                      }}
                    >
                      <span
                        className={`pointer-events-none absolute left-1 top-1 rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none ring-1 ring-white/60 ${
                          active ? "bg-cyan-600 text-white" : "bg-primary-600 text-white"
                        }`}
                      >
                        {slot.owner ? `${slot.owner.toUpperCase()}${slot.moment}` : `${index + 1}`}
                      </span>
                      {active && (
                        <>
                          <span className="pointer-events-none absolute left-1/2 top-0 h-6 w-px -translate-x-1/2 -translate-y-full bg-cyan-600/60" />
                          <span
                            role="presentation"
                            onPointerDown={(event) => startDrag(event, slot, "rotate")}
                            className="absolute left-1/2 top-[-24px] z-30 flex size-6 -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab items-center justify-center active:cursor-grabbing"
                            title="Tarik untuk memutar (Shift untuk snap 15°)"
                          >
                            <span className="flex size-4 items-center justify-center rounded-full border-2 border-white bg-cyan-600 text-white shadow-sm">
                              <RotateCw size={9} aria-hidden="true" />
                            </span>
                          </span>
                          {RESIZE_HANDLES.map((handle) => (
                            <span
                              key={handle.key}
                              role="presentation"
                              onPointerDown={(event) =>
                                startDrag(event, slot, "resize", handle.corner)
                              }
                              className={`absolute z-30 flex size-6 touch-none items-center justify-center ${handle.position}`}
                            >
                              <span className="size-2.5 rounded-sm border-2 border-white bg-cyan-600 shadow-sm" />
                            </span>
                          ))}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="mt-3 text-xs leading-5 text-neutral-500">
              Latar dan overlay diambil dari aset template yang tersimpan. Setelah menyimpan, aset baru diunggah ke
              Supabase Storage dengan versi cache baru dan langsung dipakai production
            </p>
          </section>

          <aside className="lg:col-span-4">
            <div className="grid gap-5">
              <div className="card p-5">
                <h2 className="font-heading text-lg font-semibold text-neutral-900">Info template</h2>
                <div className="mt-4 grid gap-3">
                  <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                    Slug
                    <input readOnly value={selectedTemplate.slug} className="field-input bg-neutral-50 font-mono text-sm text-neutral-500" />
                  </label>
                  <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                    Nama
                    <input
                      value={selectedTemplate.name}
                      maxLength={80}
                      onChange={(event) => {
                        const value = event.target.value;
                        updateTemplate(selectedTemplate.slug, (template) => ({ ...template, name: value }));
                        setMessage(null);
                      }}
                      className="field-input"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                      Kategori
                      <input
                        value={selectedTemplate.category}
                        maxLength={40}
                        onChange={(event) => {
                          const value = event.target.value;
                          updateTemplate(selectedTemplate.slug, (template) => ({ ...template, category: value }));
                          setMessage(null);
                        }}
                        className="field-input"
                      />
                    </label>
                    <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                      Urutan
                      <input
                        type="number"
                        value={selectedTemplate.sortOrder}
                        onChange={(event) => {
                          const value = Math.round(stepValue(event.target.value));
                          updateTemplate(selectedTemplate.slug, (template) => ({ ...template, sortOrder: value }));
                          setMessage(null);
                        }}
                        className="field-input"
                      />
                    </label>
                  </div>
                  <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                    Deskripsi
                    <textarea
                      value={selectedTemplate.description}
                      maxLength={400}
                      rows={3}
                      onChange={(event) => {
                        const value = event.target.value;
                        updateTemplate(selectedTemplate.slug, (template) => ({ ...template, description: value }));
                        setMessage(null);
                      }}
                      className="field-input resize-y"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                      Radius sudut
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={selectedTemplate.radius}
                        onChange={(event) => {
                          const value = clamp(stepValue(event.target.value), 0, 100);
                          updateTemplate(selectedTemplate.slug, (template) => ({ ...template, radius: value }));
                          setMessage(null);
                        }}
                        className="field-input"
                      />
                    </label>
                    <div className="grid gap-1.5 text-xs font-medium text-neutral-600">
                      Kompatibilitas
                      <div className="field-input flex items-center bg-neutral-50 text-neutral-500">
                        {compatibilityLabel(selectedTemplate.compatibility)}
                      </div>
                    </div>
                  </div>
                  {needsDuoWarning && (
                    <p className="rounded-base border border-neutral-200 bg-neutral-50 p-3 text-xs leading-5 text-neutral-600">
                      {selectedTemplate.compatibility === "duo"
                        ? "Template duo wajib punya slot owner A dan B dengan momen berurutan mulai 0 sebelum bisa disimpan"
                        : "Slot duo belum lengkap (owner A dan B momen berurutan). Template tetap bisa tampil mode solo; lengkapi bila ingin mode duo"}
                    </p>
                  )}
                </div>
              </div>

              <div className="card p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-heading text-lg font-semibold text-neutral-900">Slot terpilih</h2>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      className="btn btn-secondary px-2.5"
                      onClick={addSlot}
                      disabled={selectedTemplate.slots.length >= 32}
                      title="Tambah slot"
                      aria-label="Tambah slot"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary px-2.5"
                      onClick={duplicateSelectedSlot}
                      disabled={!selectedSlot || selectedTemplate.slots.length >= 32}
                      title="Duplikat slot terpilih"
                      aria-label="Duplikat slot terpilih"
                    >
                      <Copy size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost px-2.5 text-danger"
                      onClick={deleteSelectedSlot}
                      disabled={!selectedSlot || selectedTemplate.slots.length <= 1}
                      title="Hapus slot terpilih"
                      aria-label="Hapus slot terpilih"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {!selectedSlot ? (
                  <p className="mt-4 text-sm leading-6 text-neutral-500">
                    Klik salah satu kotak slot di pratinjau untuk mengedit posisi, ukuran, rotasi, owner, dan momen.
                    Gunakan tombol + untuk menambah slot baru dan tombol panah untuk menggeser slot terpilih
                  </p>
                ) : (
                  <div className="mt-4 grid gap-3">
                    <div className="flex items-center justify-between gap-2 rounded-base bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
                      <span className="font-mono font-medium text-neutral-900">{selectedSlot.id}</span>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-neutral-600 hover:text-neutral-900"
                        onClick={() => updateSlot(selectedTemplate.slug, selectedSlot.id, (slot) => ({ ...slot, rotation: 0 }))}
                        title="Reset rotasi ke 0"
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        Reset rotasi
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {(["x", "y", "w", "h"] as const).map((field) => (
                        <label key={field} className="grid gap-1.5 text-xs font-medium text-neutral-600">
                          {field === "x" ? "X" : field === "y" ? "Y" : field === "w" ? "Lebar" : "Tinggi"}
                          <input
                            type="number"
                            value={selectedSlot[field]}
                            onChange={(event) => {
                              const value = stepValue(event.target.value);
                              updateSlot(selectedTemplate.slug, selectedSlot.id, (slot) => ({ ...slot, [field]: value }));
                              setMessage(null);
                            }}
                            className="field-input"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                        Rotasi (derajat)
                        <input
                          type="number"
                          step="0.1"
                          value={selectedSlot.rotation ?? 0}
                          onChange={(event) => {
                            const value = stepValue(event.target.value);
                            updateSlot(selectedTemplate.slug, selectedSlot.id, (slot) => ({
                              ...slot,
                              ...(value ? { rotation: value } : { rotation: undefined }),
                            }));
                            setMessage(null);
                          }}
                          className="field-input"
                        />
                      </label>
                      <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                        Momen
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={selectedSlot.moment}
                          onChange={(event) => {
                            const value = Math.max(0, Math.round(stepValue(event.target.value)));
                            updateSlot(selectedTemplate.slug, selectedSlot.id, (slot) => ({ ...slot, moment: value }));
                            setMessage(null);
                          }}
                          className="field-input"
                        />
                      </label>
                    </div>
                    {selectedTemplate.compatibility !== "solo" && (
                      <label className="grid gap-1.5 text-xs font-medium text-neutral-600">
                        Owner
                        <select
                          value={selectedSlot.owner ?? ""}
                          onChange={(event) => {
                            const value = event.target.value;
                            updateSlot(selectedTemplate.slug, selectedSlot.id, (slot) => {
                              const next = { ...slot };
                              if (value === "a" || value === "b") next.owner = value;
                              else delete next.owner;
                              return next;
                            });
                            setMessage(null);
                          }}
                          className="field-input"
                        >
                          <option value="">(tanpa owner)</option>
                          <option value="a">A — pembuat room (host)</option>
                          <option value="b">B — pasangan (guest)</option>
                        </select>
                      </label>
                    )}
                  </div>
                )}

                <ul className="mt-5 max-h-56 space-y-1 overflow-y-auto border-t border-neutral-200 pt-4">
                  {selectedTemplate.slots.map((slot, index) => (
                    <li key={slot.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedSlotId(slot.id)}
                        className={`flex w-full items-center justify-between gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-xs transition ${
                          slot.id === selectedSlotId
                            ? "bg-neutral-900 text-white"
                            : "text-neutral-600 hover:bg-neutral-100"
                        }`}
                      >
                        <span className="font-mono font-medium">{slot.id}</span>
                        <span className={slot.id === selectedSlotId ? "text-neutral-300" : "text-neutral-500"}>
                          {slot.owner ? `${slot.owner.toUpperCase()} · m${slot.moment}` : `slot ${index + 1}`} ·{" "}
                          {Math.round(slot.x)},{Math.round(slot.y)} {Math.round(slot.w)}×{Math.round(slot.h)}
                          {slot.rotation ? ` · ${slot.rotation}°` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-base border border-neutral-200 bg-neutral-50 p-4 text-xs leading-5 text-neutral-600">
                <p className="font-medium text-neutral-900">Draft vs publish</p>
                <p className="mt-2">
                  Draft disimpan di Supabase tanpa mengubah tampilan production. Publish mengaktifkan template dan
                  asetnya langsung muncul di galeri publik
                </p>
                <p className="mt-2">
                  Template dengan mask placeholder mengikuti bentuk area abu-abu di gambar sumber; jumlah slot harus
                  sama dengan jumlah area placeholder saat menyimpan
                </p>
              </div>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
