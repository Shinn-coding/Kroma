import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Kromatik — Photobooth web gratis",
    template: "%s · Kromatik",
  },
  description:
    "Photobooth web gratis tanpa login. Pilih template, jepret langsung dari kamera, lalu bagikan link dan unduh hasilnya",
  applicationName: "Kromatik",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={inter.variable}>
      <body className="min-h-dvh bg-background font-sans text-neutral-900 antialiased">{children}</body>
    </html>
  );
}
