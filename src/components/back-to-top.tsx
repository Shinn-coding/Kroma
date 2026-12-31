"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

export function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > 480);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  if (!visible) return null;

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Kembali ke atas"
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-30 grid h-11 w-11 place-items-center rounded-full border border-neutral-200 bg-background text-neutral-700 shadow-card transition-colors hover:bg-neutral-100 hover:text-neutral-900 sm:bottom-6 sm:right-6"
    >
      <ArrowUp size={18} aria-hidden="true" />
    </button>
  );
}
