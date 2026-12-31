"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

function getScrollTop() {
  return window.scrollY || document.documentElement.scrollTop || 0;
}

export function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(getScrollTop() > 480);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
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
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-30 grid h-11 w-11 place-items-center rounded-full border border-neutral-900 bg-neutral-900 text-white shadow-overlay transition-colors hover:bg-neutral-700 hover:border-neutral-700 sm:bottom-6 sm:right-6"
    >
      <ArrowUp size={18} aria-hidden="true" />
    </button>
  );
}
