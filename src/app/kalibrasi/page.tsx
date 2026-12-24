import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Kalibrasi template",
  robots: { index: false, follow: false },
};

/** Alat kalibrasi publik ditutup; kalibrasi hanya lewat /admin/kalibrasi. */
export default function KalibrasiPage() {
  notFound();
}
