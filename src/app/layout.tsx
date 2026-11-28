import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "CTI — Competitor Thamrin Intelligence | Thamrin Group",
  description:
    "CTI (Competitor Thamrin Intelligence): Dashboard pemantauan merek mobil China di Indonesia (tipe, harga, berita terbaru, dan Analisis AI) untuk Thamrin Group.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={inter.variable}>
      <body className="min-h-screen bg-[#F6F8FB] font-sans text-[#0F172A] antialiased">
        {children}
      </body>
    </html>
  );
}
