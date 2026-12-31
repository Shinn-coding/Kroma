"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Images,
  Link2,
  ShieldCheck,
  Users,
} from "lucide-react";
import { RecentResults } from "@/components/landing/recent-results";
import { isTemplateAvailable } from "@/lib/template-logic";
import type { Template } from "@/lib/types";

type Filter = "all" | "single" | "duo";

const TEMPLATE_PAGE_SIZE = 12;

const workflow = [
  {
    title: "Pilih template",
    body: "Tentukan bingkai, rasio, dan jumlah slot foto yang kamu mau",
  },
  {
    title: "Jepret dari kamera",
    body: "Izinkan kamera, ikuti hitungan mundur, lalu ulangi satu jepretan kalau perlu",
  },
  {
    title: "Bagikan atau unduh",
    body: "Hasil otomatis tersimpan di perangkatmu. Pilih filter instan, unduh, atau buat link privat secara eksplisit",
  },
];

const duoSteps = [
  "Kamu jepret momenmu dulu—fotomu tetap di perangkatmu",
  "Salin link room dan kirim ke pasangan",
  "Dia jepret lalu unggah fotonya ke room kapan pun siap",
  "Kamu susun hasil dengan filter instan di perangkatmu, lalu bagikan manual bila mau",
];

export function LandingExperience({ templates }: { templates: Template[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [category, setCategory] = useState("all");
  const [visibleCount, setVisibleCount] = useState(TEMPLATE_PAGE_SIZE);
  const [step, setStep] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);

  const heroTemplates = useMemo(() => {
    const pick = (slug: string) => templates.find((template) => template.slug === slug);
    const duoReady = templates.filter((template) => isTemplateAvailable(template, "duo"));
    return {
      strip: pick("the-1975") ?? templates[0],
      polaroid: pick("vinyl-polaroid") ?? templates[1] ?? templates[0],
      duo: duoReady[0] ?? templates[0],
    };
  }, [templates]);

  const duoPrimary = heroTemplates.duo;
  const duoSecondary = useMemo(
    () =>
      templates.find(
        (template) => isTemplateAvailable(template, "duo") && template.slug !== duoPrimary?.slug,
      ) ?? duoPrimary,
    [templates, duoPrimary],
  );

  const modeFiltered = useMemo(
    () =>
      templates.filter((template) => {
        if (filter === "all") return true;
        return isTemplateAvailable(template, filter);
      }),
    [filter, templates],
  );

  const categoryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    modeFiltered.forEach((template) => {
      counts.set(template.category, (counts.get(template.category) ?? 0) + 1);
    });
    return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) =>
      a.name.localeCompare(b.name, "id"),
    );
  }, [modeFiltered]);

  const filtered = useMemo(
    () =>
      category === "all"
        ? modeFiltered
        : modeFiltered.filter((template) => template.category === category),
    [category, modeFiltered],
  );
  const visibleTemplates = filtered.slice(0, visibleCount);

  const handleModeChange = (next: Filter) => {
    setFilter(next);
    const nextModeTemplates =
      next === "all" ? templates : templates.filter((template) => isTemplateAvailable(template, next));
    if (category !== "all" && !nextModeTemplates.some((template) => template.category === category)) {
      setCategory("all");
    }
    setVisibleCount(TEMPLATE_PAGE_SIZE);
  };

  const handleCategoryChange = (next: string) => {
    setCategory(next);
    setVisibleCount(TEMPLATE_PAGE_SIZE);
  };

  const resetFilters = () => {
    setFilter("all");
    setCategory("all");
    setVisibleCount(TEMPLATE_PAGE_SIZE);
  };

  useGSAP(
    () => {
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const heroTimeline = gsap.timeline({ defaults: { ease: "power3.out" } });
        heroTimeline
          .from(".hero-line-inner", { yPercent: 112, duration: 0.9, stagger: 0.09 }, 0.05)
          .from(".hero-fade", { autoAlpha: 0, y: 14, duration: 0.6, stagger: 0.08 }, 0.35)
          .from(
            ".hero-frame",
            { autoAlpha: 0, y: 48, scale: 0.94, duration: 0.9, stagger: 0.12 },
            0.2,
          );

        document.querySelectorAll<HTMLElement>(".hero-frame").forEach((frame, index) => {
          const rotation = Number(frame.dataset.rotation ?? 0);
          gsap.set(frame, { rotation });
          gsap.to(frame, {
            yPercent: -6 - index * 3,
            ease: "none",
            scrollTrigger: {
              trigger: ".hero-stage",
              start: "top top",
              end: "bottom top",
              scrub: true,
            },
          });
        });

        gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((element) => {
          gsap.from(element, {
            autoAlpha: 0,
            y: 26,
            duration: 0.7,
            ease: "power2.out",
            scrollTrigger: { trigger: element, start: "top 86%", once: true },
          });
        });

        gsap.from(".duo-card", {
          autoAlpha: 0,
          y: 34,
          duration: 0.8,
          stagger: 0.12,
          ease: "power3.out",
          scrollTrigger: { trigger: ".duo-stage", start: "top 78%", once: true },
        });
      });

      return () => mm.revert();
    },
    { scope: rootRef },
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => ScrollTrigger.refresh());
    return () => cancelAnimationFrame(frame);
  }, [filter, category, visibleCount]);

  const goPrev = () => setStep((current) => Math.max(0, current - 1));
  const goNext = () => setStep((current) => Math.min(workflow.length - 1, current + 1));

  return (
    <div ref={rootRef}>
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-neutral-200">
        <div className="container-page grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-12 lg:gap-8 lg:py-24">
          <div className="lg:col-span-6">
            <div className="hero-fade badge badge-blue">
              <ShieldCheck size={15} aria-hidden="true" />
              Gratis, tanpa login
            </div>
            <h1 className="mt-5 font-heading text-[38px] font-bold leading-[1.08] tracking-[-0.04em] text-neutral-900 sm:text-[52px] lg:text-[60px]">
              <span className="block overflow-hidden pb-1">
                <span className="hero-line-inner block">Photobooth gratis,</span>
              </span>
              <span className="block overflow-hidden pb-1">
                <span className="hero-line-inner block">langsung dari browser</span>
              </span>
            </h1>
            <p className="hero-fade mt-5 max-w-lg text-base leading-7 text-neutral-500 sm:text-lg">
              Pilih template, jepret dari kamera, pilih filter instan, lalu unduh atau bagikan link privat. Hasilmu
              tersimpan di perangkatmu, bukan diunggah otomatis
            </p>
            <div className="hero-fade mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="#template" className="btn btn-primary">
                Pilih template
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link href="#duo" className="btn btn-outline">
                <Users size={16} aria-hidden="true" />
                Coba duo LDR
              </Link>
            </div>
            <div className="hero-fade mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-neutral-500">
              {["Tanpa aplikasi", "Filter instan di foto", "Hasil tersimpan lokal"].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <Check size={15} className="text-neutral-900" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
          </div>

          <div className="hero-stage relative mx-auto h-[390px] w-full max-w-[520px] sm:h-[470px] lg:col-span-6 lg:h-[520px]">
            <div className="pointer-events-none absolute inset-x-8 top-10 bottom-10 rounded-[32px] border border-neutral-200" aria-hidden="true" />
            {heroTemplates.polaroid && (
              <div
                className="hero-frame absolute left-0 top-[15%] w-[39%] max-w-[200px] sm:left-[4%]"
                data-rotation="-7"
              >
                <div className="overflow-hidden rounded-base border border-neutral-200 bg-white p-2 shadow-card">
                  <img
                    src={heroTemplates.polaroid.thumbnailPath}
                    alt={`Contoh template ${heroTemplates.polaroid.name}`}
                    className="h-auto w-full rounded-[4px]"
                    width={heroTemplates.polaroid.canvasWidth}
                    height={heroTemplates.polaroid.canvasHeight}
                  />
                </div>
              </div>
            )}
            {heroTemplates.strip && (
              <div
                className="hero-frame absolute left-1/2 top-1/2 z-10 w-[35%] max-w-[190px] -translate-x-1/2 -translate-y-1/2 sm:w-[31%]"
                data-rotation="2"
              >
                <div className="overflow-hidden rounded-base border border-neutral-200 bg-white p-2 shadow-overlay">
                  <img
                    src={heroTemplates.strip.thumbnailPath}
                    alt={`Contoh template ${heroTemplates.strip.name}`}
                    className="h-auto w-full rounded-[4px]"
                    width={heroTemplates.strip.canvasWidth}
                    height={heroTemplates.strip.canvasHeight}
                  />
                </div>
              </div>
            )}
            {heroTemplates.duo && (
              <div
                className="hero-frame absolute right-0 top-[22%] w-[40%] max-w-[205px] sm:right-[4%]"
                data-rotation="7"
              >
                <div className="overflow-hidden rounded-base border border-neutral-200 bg-white p-2 shadow-card">
                  <img
                    src={heroTemplates.duo.thumbnailPath}
                    alt={`Contoh template ${heroTemplates.duo.name}`}
                    className="h-auto w-full rounded-[4px]"
                    width={heroTemplates.duo.canvasWidth}
                    height={heroTemplates.duo.canvasHeight}
                  />
                </div>
              </div>
            )}
            <div className="hero-fade absolute bottom-2 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-2 rounded-full border border-neutral-200 bg-background px-3.5 py-1.5 text-xs font-medium text-neutral-600 shadow-card">
              <Camera size={14} aria-hidden="true" />
              Template siap dipakai
            </div>
          </div>
        </div>
      </section>

      {/* HASIL TERAKHIR LOKAL */}
      <RecentResults />

      {/* CARA KERJA — stepper klik, tanpa scroll-pin & tanpa auto-advance */}
      <section id="cara-kerja" className="scroll-mt-24 border-b border-neutral-200">
        <div className="container-page grid w-full gap-10 py-16 lg:grid-cols-12 lg:items-center lg:gap-8">
          <div className="lg:col-span-5">
            <p className="section-kicker">Cara kerja</p>
            <h2 className="mt-3 max-w-md font-heading text-[30px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[38px]">
              Tiga langkah, selesai di bawah dua menit
            </h2>
            <p className="mt-4 max-w-md text-neutral-500">
              Tidak perlu install apa pun. Semua berjalan dari browser, termasuk saat mau mengulang jepretan
            </p>

            <div className="mt-8 grid gap-3" role="tablist" aria-label="Langkah cara kerja" aria-orientation="vertical">
              {workflow.map((item, index) => {
                const active = step === index;
                return (
                  <button
                    key={item.title}
                    id={`workflow-tab-${index}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-controls={`workflow-panel-${index}`}
                    onClick={() => setStep(index)}
                    className={`flex w-full items-start gap-4 rounded-base border p-4 text-left transition ${
                      active
                        ? "border-neutral-900 bg-neutral-50 shadow-card"
                        : "border-neutral-200 bg-background hover:border-neutral-300"
                    }`}
                  >
                    <span
                      className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full border text-xs font-semibold ${
                        active
                          ? "border-neutral-900 bg-neutral-900 text-white"
                          : "border-neutral-200 bg-background text-neutral-700"
                      }`}
                    >
                      0{index + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-heading text-base font-semibold text-neutral-900">
                        {item.title}
                      </span>
                      <span className="mt-1 block max-w-sm text-sm leading-6 text-neutral-500">{item.body}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={goPrev}
                  disabled={step === 0}
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                  Sebelumnya
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={goNext}
                  disabled={step === workflow.length - 1}
                >
                  Berikutnya
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
              <span className="text-xs font-medium text-neutral-500" aria-live="polite">
                Langkah {step + 1} dari {workflow.length}
              </span>
            </div>
          </div>

          <div className="relative min-h-[430px] lg:col-span-7">
            <div className="absolute inset-0 rounded-[32px] border border-neutral-200 bg-neutral-50" aria-hidden="true" />
            <div className="relative flex min-h-[430px] flex-col p-4 sm:p-8">
              <div
                key={step}
                id={`workflow-panel-${step}`}
                role="tabpanel"
                aria-labelledby={`workflow-tab-${step}`}
                className="flex min-h-[398px] flex-1 flex-col justify-between rounded-base border border-neutral-200 bg-background p-5 shadow-card sm:p-6"
              >
                {step === 0 && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="badge">Langkah 1</span>
                      <Images size={18} className="text-neutral-500" aria-hidden="true" />
                    </div>
                    <div className="my-5">
                      <h3 className="font-heading text-2xl font-semibold tracking-[-0.02em] text-neutral-900">
                        Pilih bingkai yang paling kamu suka
                      </h3>
                      <p className="mt-2 max-w-md text-sm text-neutral-500">
                        Setiap template punya rasio, jumlah slot, dan overlay sendiri. Template solo-duo bisa dipakai
                        sendiri atau berdua jarak jauh
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      {templates.slice(0, 3).map((template, index) => (
                        <div
                          key={template.slug}
                          className={`flex h-32 items-center justify-center rounded-base border bg-neutral-50 p-2 ${
                            index === 0 ? "border-primary-500 ring-1 ring-primary-500" : "border-neutral-200"
                          }`}
                        >
                          <img src={template.thumbnailPath} alt="" className="max-h-full w-auto rounded-[2px]" />
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {step === 1 && (
                  <div className="flex flex-1 flex-col justify-between rounded-base bg-primary-500 p-1 text-on-primary">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-600 px-3 py-1 text-xs font-medium">
                        Langkah 2
                      </span>
                      <span className="text-xs text-primary-200">Slot 2 / 3</span>
                    </div>
                    <div className="flex flex-1 flex-col items-center justify-center gap-6 py-6 sm:flex-row sm:gap-8">
                      <div className="relative grid h-44 w-32 place-items-center overflow-hidden rounded-base border border-primary-400 bg-primary-700">
                        <span className="absolute inset-x-4 inset-y-5 rounded-[2px] border border-primary-400/70" aria-hidden="true" />
                        <div className="relative grid size-20 place-items-center rounded-full border-2 border-on-primary">
                          <span className="font-heading text-4xl font-semibold">2</span>
                        </div>
                      </div>
                      <div className="w-full max-w-[240px] space-y-3">
                        <p className="font-heading text-2xl font-semibold leading-tight">
                          Siap? Lihat kamera dan ikuti hitungan
                        </p>
                        <div className="space-y-1.5 text-sm text-primary-200">
                          <p>Hitungan mundur muncul di layar</p>
                          <p>Satu jepretan bisa diulang tanpa mulai dari awal</p>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-primary-400 pt-4 text-xs text-primary-200">
                      <span>Kamera depan / belakang</span>
                      <span className="inline-flex items-center gap-1.5 text-on-primary">
                        <Camera size={15} aria-hidden="true" />
                        Kromatik
                      </span>
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <>
                    <div className="flex items-center justify-between">
                      <span className="badge">Langkah 3</span>
                      <Download size={18} className="text-neutral-500" aria-hidden="true" />
                    </div>
                    <div className="my-5 flex flex-col items-center gap-6 sm:flex-row">
                      <div className="flex h-52 shrink-0 items-center justify-center rounded-base border border-neutral-200 bg-neutral-50 p-3">
                        <img
                          src={heroTemplates.polaroid?.thumbnailPath}
                          alt=""
                          className="max-h-full w-auto rounded-[3px]"
                        />
                      </div>
                      <div className="flex-1">
                        <h3 className="font-heading text-2xl font-semibold tracking-[-0.02em] text-neutral-900">
                          Hasil siap dibagikan
                        </h3>
                        <p className="mt-2 text-sm leading-6 text-neutral-500">
                          Hasil tersimpan lokal di perangkatmu. Pilih filter instan, unduh file fotonya, atau buat link
                          privat secara eksplisit agar orang lain bisa melihat hasil yang sama
                        </p>
                        <div className="mt-5 flex items-center gap-2 rounded-base border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-sm text-neutral-600">
                          <Link2 size={16} aria-hidden="true" />
                          <span className="flex-1 truncate">kromatik.app/r/momen-kamu</span>
                          <span className="grid size-7 place-items-center rounded-base bg-primary-500 text-on-primary">
                            <Copy size={14} aria-hidden="true" />
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-neutral-200 pt-4 text-xs text-neutral-500">
                      <span>Tersimpan lokal · 7 hari</span>
                      <span className="font-medium text-neutral-900">Selesai</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* GALERI TEMPLATE */}
      <section id="template" className="scroll-mt-24 border-b border-neutral-200">
        <div className="container-page py-16 sm:py-20">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div data-reveal className="max-w-xl">
              <p className="section-kicker">Galeri template</p>
              <h2 className="mt-3 font-heading text-[30px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[38px]">
                Pilih bingkai favoritmu
              </h2>
              <p className="mt-3 text-neutral-500">
                Template solo untuk dipakai sendiri, template duo untuk momen berdua jarak jauh, dan template solo-duo
                yang bisa dipakai keduanya
              </p>
            </div>
            <div
              data-reveal
              className="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end lg:w-auto lg:justify-end"
            >
              <label className="grid w-full gap-1.5 text-xs font-medium text-neutral-600 sm:w-56">
                Kategori
                <select
                  value={category}
                  onChange={(event) => handleCategoryChange(event.target.value)}
                  className="field-input w-full"
                >
                  <option value="all">Semua kategori ({modeFiltered.length})</option>
                  {categoryOptions.map((option) => (
                    <option key={option.name} value={option.name}>
                      {option.name} ({option.count})
                    </option>
                  ))}
                </select>
              </label>
              <div
                className="flex w-full flex-wrap gap-2 sm:w-auto"
                role="group"
                aria-label="Filter mode template"
              >
                {(
                  [
                    ["all", "Semua"],
                    ["single", "Solo"],
                    ["duo", "Duo LDR"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => handleModeChange(value)}
                    aria-pressed={filter === value}
                    className={`btn flex-1 sm:flex-none ${
                      filter === value ? "btn-primary" : "btn-secondary"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="mt-10 rounded-base border border-dashed border-neutral-300 p-10 text-center">
              <p className="font-medium text-neutral-900">Belum ada template untuk filter ini</p>
              <button type="button" className="btn btn-secondary mt-4" onClick={resetFilters}>
                Reset filter
              </button>
            </div>
          ) : (
            <>
              <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleTemplates.map((template) => {
                  const badgeLabel =
                    template.compatibility === "both"
                      ? "Solo / Duo"
                      : template.compatibility === "duo"
                        ? "Duo LDR"
                        : "Solo";
                  const badgeClass =
                    template.compatibility === "duo"
                      ? "border border-neutral-900 bg-neutral-900 text-white"
                      : template.compatibility === "both"
                        ? "border border-neutral-300 bg-neutral-100 text-neutral-800"
                        : "border border-neutral-400 bg-background text-neutral-900";
                  return (
                    <Link
                      key={template.slug}
                      href={`/studio/${template.slug}`}
                      className="group card flex flex-col overflow-hidden transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-neutral-400 hover:shadow-card"
                    >
                      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden border-b border-neutral-200 bg-neutral-50 p-5">
                        <img
                          src={template.thumbnailPath}
                          alt={`Preview template ${template.name}`}
                          loading="lazy"
                          className="max-h-full w-auto max-w-[75%] rounded-[3px] shadow-card transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <span className={`badge absolute left-3 top-3 ${badgeClass}`}>
                          {template.compatibility === "duo" && <Users size={13} aria-hidden="true" />}
                          {badgeLabel}
                        </span>
                      </div>
                    <div className="flex flex-1 flex-col p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-heading text-lg font-semibold tracking-[-0.01em] text-neutral-900">
                          {template.name}
                        </h3>
                        <span className="badge shrink-0">{template.slots.length} slot</span>
                      </div>
                      <p className="mt-2 line-clamp-2 text-sm leading-6 text-neutral-500">{template.description}</p>
                      <div className="mt-4 flex items-center justify-between border-t border-neutral-200 pt-4">
                        <span className="text-sm text-neutral-500">{template.category}</span>
                        <span className="inline-flex items-center gap-1 text-sm font-medium text-neutral-900">
                          Pakai template
                          <ArrowUpRight
                            size={16}
                            className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                    </div>
                    </Link>
                  );
                })}
              </div>
              {visibleCount < filtered.length && (
                <div className="mt-8 flex justify-center">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setVisibleCount(filtered.length)}
                  >
                    Lihat semua template ({filtered.length})
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* DUO LDR */}
      <section id="duo" className="scroll-mt-24 border-b border-neutral-200">
        <div className="container-page grid items-center gap-12 py-16 sm:py-20 lg:grid-cols-12 lg:gap-10">
          <div data-reveal className="lg:col-span-6">
            <span className="badge badge-blue">
              <Users size={15} aria-hidden="true" />
              Mode duo LDR
            </span>
            <h2 className="mt-5 max-w-lg font-heading text-[30px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[38px]">
              Beda kota? Tetap bisa foto bareng
            </h2>
            <p className="mt-4 max-w-lg text-neutral-500">
              Kamu dan pasangan tidak perlu berada di depan kamera yang sama. Kamu memegang jepretanmu dan menyusun
              hasil akhir di perangkatmu; pasangan hanya mengunggah fotonya ke room. Hasil tidak otomatis terkirim ke
              siapa pun
            </p>
            <ol className="mt-7 grid gap-3 sm:grid-cols-2">
              {duoSteps.map((item, index) => (
                <li key={item} className="flex gap-3 rounded-base border border-neutral-200 bg-background p-4">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary-50 text-xs font-semibold text-secondary-700">
                    {index + 1}
                  </span>
                  <span className="text-sm leading-6 text-neutral-700">{item}</span>
                </li>
              ))}
            </ol>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="#template" onClick={() => handleModeChange("duo")} className="btn btn-primary">
                Pilih template duo
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              {duoPrimary && (
                <Link href={`/studio/${duoPrimary.slug}?mode=duo`} className="btn btn-outline">
                  Mulai duo sekarang
                </Link>
              )}
            </div>
          </div>

          <div className="duo-stage relative mx-auto flex w-full max-w-[500px] items-center justify-center gap-4 pb-8 sm:gap-6 lg:col-span-6">
            <div className="pointer-events-none absolute inset-8 rounded-full bg-neutral-100" aria-hidden="true" />
            {duoPrimary && (
              <div className="duo-card relative z-10 w-[44%] max-w-[210px] -rotate-3">
                <div className="rounded-base border border-neutral-200 bg-white p-2 shadow-card">
                  <img
                    src={duoPrimary.thumbnailPath}
                    alt={`Template duo ${duoPrimary.name}`}
                    className="h-auto w-full rounded-[3px]"
                    loading="lazy"
                  />
                </div>
              </div>
            )}
            <div className="relative z-20 grid size-11 shrink-0 place-items-center rounded-full border-4 border-background bg-secondary-500 text-on-primary shadow-card">
              <span className="text-xl font-medium leading-none">+</span>
            </div>
            {duoSecondary && (
              <div className="duo-card relative z-10 w-[44%] max-w-[210px] rotate-3">
                <div className="rounded-base border border-neutral-200 bg-white p-2 shadow-card">
                  <img
                    src={duoSecondary.thumbnailPath}
                    alt={`Template duo ${duoSecondary.name}`}
                    className="h-auto w-full rounded-[3px]"
                    loading="lazy"
                  />
                </div>
              </div>
            )}
            <p className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs text-neutral-500">
              Dua orang, dua kamera, satu hasil di perangkat A
            </p>
          </div>
        </div>
      </section>

      {/* CTA PENUTUP */}
      <section className="border-b border-neutral-200">
        <div className="container-page py-16 sm:py-20">
          <div data-reveal className="flex flex-col items-start justify-between gap-6 rounded-[24px] border border-neutral-200 bg-neutral-50 p-7 sm:p-10 lg:flex-row lg:items-center">
            <div>
              <h2 className="max-w-xl font-heading text-[28px] font-semibold leading-tight tracking-[-0.03em] text-neutral-900 sm:text-[36px]">
                Momennya sekarang, bingkainya tinggal dipilih
              </h2>
              <p className="mt-3 max-w-lg text-neutral-500">Mulai dari template mana pun. Tanpa daftar akun, tanpa biaya</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link href="#template" className="btn btn-primary">
                Pilih template
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link href="#duo" className="btn btn-secondary">
                Lihat mode duo
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
