"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { composeTemplate, type ComposeInput } from "@/lib/compose";
import type { FilterId } from "@/lib/filters";
import type { Template, TemplateMode } from "@/lib/types";

interface ComposePreviewProps {
  template: Template;
  single?: Array<string | null>;
  duo?: ComposeInput["duo"];
  mode?: TemplateMode;
  filter?: FilterId;
  className?: string;
}

export function ComposePreview({ template, single, duo, mode, filter, className = "" }: ComposePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    composeTemplate(template, { single, duo, mode, filter })
      .then((composed) => {
        if (cancelled) return;
        const target = canvasRef.current;
        if (!target) return;
        const ctx = target.getContext("2d");
        if (!ctx) throw new Error("Canvas tidak didukung browser ini.");
        target.width = template.canvasWidth;
        target.height = template.canvasHeight;
        ctx.clearRect(0, 0, target.width, target.height);
        ctx.drawImage(composed, 0, 0);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoading(false);
        setError("Pratinjau hasil gagal dimuat. Coba ulangi sesi.");
      });

    return () => {
      cancelled = true;
    };
  }, [template, single, duo, mode, filter]);

  return (
    <div className={`relative overflow-hidden rounded-base border border-neutral-200 bg-neutral-100 ${className}`}>
      <div className="flex w-full items-center justify-center p-3 sm:p-5">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Pratinjau hasil template ${template.name}`}
          width={template.canvasWidth}
          height={template.canvasHeight}
          className={`block h-auto max-h-[68svh] w-auto max-w-full rounded-[4px] shadow-card transition-opacity duration-200 ${
            loading || error ? "opacity-0" : "opacity-100"
          }`}
          style={{ aspectRatio: `${template.canvasWidth} / ${template.canvasHeight}` }}
        />
      </div>
      {loading && !error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-neutral-100 text-center text-sm text-neutral-500">
          <LoaderCircle size={24} className="animate-spin text-neutral-900" aria-hidden="true" />
          Menyusun hasil foto...
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 p-6 text-center text-sm text-danger">
          {error}
        </div>
      )}
    </div>
  );
}
