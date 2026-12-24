"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, Download, ExternalLink, RotateCcw } from "lucide-react";
import { copyToClipboard } from "@/lib/client-api";

interface ResultActionsProps {
  slug: string;
  templateSlug: string;
  downloadUrl: string;
  imageUrl: string;
  filename: string;
}

export function ResultActions({ slug, templateSlug, downloadUrl, imageUrl, filename }: ResultActionsProps) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setUrl(`${window.location.origin}/r/${slug}`);
  }, [slug]);

  const handleCopy = async () => {
    if (!url) return;
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopied(true);
      setError(null);
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      setError("Gagal menyalin otomatis. Pilih teks link lalu salin manual.");
    }
  };

  return (
    <div>
      <div className="flex flex-col gap-2.5">
        <a href={downloadUrl} download={filename} className="btn btn-primary w-full">
          <Download size={17} aria-hidden="true" />
          Unduh foto
        </a>
        <a href={imageUrl} target="_blank" rel="noreferrer" className="btn btn-outline w-full">
          <ExternalLink size={16} aria-hidden="true" />
          Buka gambar ukuran penuh
        </a>
      </div>

      <div className="mt-6 border-t border-neutral-200 pt-5">
        <label htmlFor="result-link" className="field-label">
          Link hasil foto
        </label>
        <div className="flex gap-2">
          <input
            id="result-link"
            readOnly
            value={url}
            placeholder={`/r/${slug}`}
            onFocus={(event) => event.currentTarget.select()}
            className="field-input min-w-0 flex-1 text-sm"
          />
          <button type="button" className="btn btn-secondary shrink-0" onClick={() => void handleCopy()} disabled={!url}>
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copied ? "Tersalin" : "Salin"}
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <Link href={`/studio/${templateSlug}`} className="btn btn-secondary flex-1">
          <RotateCcw size={16} aria-hidden="true" />
          Foto lagi
        </Link>
        <Link href="/#template" className="btn btn-ghost flex-1">
          Template lain
        </Link>
      </div>
    </div>
  );
}
