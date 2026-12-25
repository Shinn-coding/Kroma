import Link from "next/link";
import { Aperture } from "lucide-react";

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 rounded-base" aria-label="Kromatik — beranda">
      <span className="grid size-9 place-items-center rounded-base bg-primary-500 text-on-primary">
        <Aperture size={20} strokeWidth={2} aria-hidden="true" />
      </span>
      {!compact && <span className="text-[20px] font-semibold tracking-[-0.03em] text-neutral-900">Kromatik</span>}
    </Link>
  );
}
