"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Wordmark } from "@/components/wordmark";

const navItems = [
  { id: "hasil", label: "Hasil" },
  { id: "cara-kerja", label: "Cara kerja" },
  { id: "template", label: "Template" },
  { id: "duo", label: "Duo LDR" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (pathname !== "/") {
      setActiveId(null);
      return;
    }

    const elements: Array<{ id: string; element: HTMLElement }> = [];
    navItems.forEach((item) => {
      const element = document.getElementById(item.id);
      if (element) elements.push({ id: item.id, element });
    });
    if (elements.length === 0) return;

    const visible = new Set<string>();
    const pickActive = () => {
      const atTop = window.scrollY < 120;
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atTop || atBottom) {
        setActiveId(null);
        return;
      }
      const next = elements.find(({ id }) => visible.has(id))?.id ?? null;
      setActiveId(next);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        });
        pickActive();
      },
      { threshold: 0, rootMargin: "-112px 0px -60% 0px" },
    );
    elements.forEach(({ element }) => observer.observe(element));
    window.addEventListener("scroll", pickActive, { passive: true });
    window.addEventListener("resize", pickActive);
    pickActive();

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", pickActive);
      window.removeEventListener("resize", pickActive);
    };
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200 bg-background">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Wordmark />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
          {navItems.map((item) => (
            <Link
              key={item.id}
              href={`/#${item.id}`}
              aria-current={activeId === item.id ? "location" : undefined}
              className={`rounded-base px-3 py-2 text-sm transition-colors duration-150 ${
                activeId === item.id
                  ? "bg-neutral-200 text-neutral-900"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <Link href="/#template" className="btn btn-primary">
          Mulai foto
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}
