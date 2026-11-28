"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  Info,
  Loader2,
  Sparkles,
  Target,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";
import type { InsightResponse } from "@/lib/types";

interface AiInsightSectionProps {
  snapshotDate: string;
  fetchedAt?: string | null;
  newsCount?: number;
  insightData: InsightResponse | null;
  loading: boolean;
  onGenerate: () => void;
  activeScopeLabel: string;
  activeModelCount: number;
  activeBrandCount: number;
  isFiltered: boolean;
  onResetScope: () => void;
  isStaleForScope: boolean;
}

function formatRealtimeWib(isoOrDate: string): string {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  const datePart = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
  const timePart = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Jakarta",
  })
    .format(d)
    .replace(/\./g, ":");
  return `${datePart}, ${timePart} WIB`;
}

const IMPACT_STYLE: Record<string, string> = {
  Tinggi: "bg-[#FEE2E2] text-[#B91C1C]",
  Sedang: "bg-[#FFF4E5] text-[#C67414]",
  Rendah: "bg-[#E6F7EF] text-[#168A5B]",
};

const PRIORITY_STYLE: Record<string, string> = {
  Segera: "bg-[#FEE2E2] text-[#B91C1C]",
  "Jangka Pendek": "bg-[#EBF4FB] text-[#003F73]",
  Menengah: "bg-[#E8F4FE] text-[#0369A1]",
};

export function AiInsightSection({
  snapshotDate,
  fetchedAt,
  newsCount = 0,
  insightData,
  loading,
  onGenerate,
  activeScopeLabel,
  activeModelCount,
  activeBrandCount,
  isFiltered,
  onResetScope,
  isStaleForScope,
}: AiInsightSectionProps) {
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const liveSnapshotLabel = fetchedAt
    ? formatRealtimeWib(fetchedAt)
    : snapshotDate;

  return (
    <section
      id="ai-insight-section"
      className="rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-6"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F1F5F9] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EBF4FB] text-[#003F73]">
              <Sparkles className="h-4 w-4" />
            </span>
            <h2 className="text-[16px] font-semibold text-[#111827]">
              Analisis AI — Ringkasan Eksekutif Thamrin Group
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-medium text-[#047857]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
              <span>
                Data Realtime
                {newsCount > 0 ? ` · ${newsCount} berita` : ""}
                {` · ${liveSnapshotLabel}`}
              </span>
            </span>
          </div>
          <p className="text-[12.5px] text-[#6B7280]">
            Menghasilkan ringkasan pasar, segmen terpanas, 3 ancaman utama, dan rekomendasi aksi sales/marketing dari data kompetitor &amp; berita realtime terverifikasi.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setRating(null);
            onGenerate();
          }}
          disabled={loading || activeModelCount === 0}
          className="inline-flex h-9 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#003F73] px-4 text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-[#002F57] disabled:opacity-60 sm:w-auto"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Menganalisis Data...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              {insightData?.configured ? "Muat Ulang Insight" : "Generate Insight"}
            </>
          )}
        </button>
      </div>

      {/* Active Scope Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EAECF0] bg-[#F8FAFC] px-3.5 py-2.5 text-[12.5px]">
        <div className="flex flex-wrap items-center gap-2 text-[#374151]">
          <span className="font-medium text-[#6B7280]">Cakupan aktif:</span>
          <span className="font-semibold text-[#111827]">{activeScopeLabel}</span>
          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#4B5563] ring-1 ring-[#E5E7EB]">
            {activeModelCount} tipe · {activeBrandCount} merek
          </span>
        </div>
        {isFiltered && (
          <button
            type="button"
            onClick={onResetScope}
            className="text-[12px] font-medium text-[#003F73] hover:underline"
          >
            Reset ke Semua Data
          </button>
        )}
      </div>

      {isStaleForScope && !loading && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-3.5 py-2 text-[12px] text-[#003F73]">
          <Info className="h-4 w-4 shrink-0" />
          <span>
            Filter atau pilihan tipe berubah sejak analisis terakhir. Klik{" "}
            <strong>Muat Ulang Insight</strong> untuk memperbarui hasil sesuai cakupan aktif.
          </span>
        </div>
      )}

      {/* Body */}
      <div className="pt-5">
        {!insightData && !loading && (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D1D5DB] bg-[#F8FAFC] px-6 py-10 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#EBF4FB] text-[#003F73]">
              <Sparkles className="h-5 w-5" />
            </div>
            <h3 className="text-[14px] font-semibold text-[#111827]">
              Siap Membuat Ringkasan Eksekutif Otomatis
            </h3>
            <p className="mt-1 max-w-md text-[12.5px] text-[#6B7280]">
              Klik tombol <strong>Generate Insight</strong> untuk menganalisis seluruh tipe,
              distribusi harga, dan berita terbaru. Hasil akan di-cache otomatis per snapshot data.
            </p>
          </div>
        )}

        {loading && (
          <div className="flex flex-col items-center justify-center rounded-xl bg-[#F8FAFC] px-6 py-12 text-center">
            <Loader2 className="mb-3 h-7 w-7 animate-spin text-[#003F73]" />
            <p className="text-[13px] font-medium text-[#374151]">
              Mengirim ringkasan pasar ke LLM...
            </p>
            <p className="mt-1 text-[12px] text-[#6B7280]">
              Memproses gabungan katalog kompetitor &amp; berita realtime terverifikasi.
            </p>
          </div>
        )}

        {!loading && insightData && !insightData.configured && (
          <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
              <div className="space-y-1.5 text-[13px]">
                <div className="font-semibold text-[#92400E]">
                  {insightData.message ||
                    "Fitur AI belum aktif — isi LLM_API_KEY di .env.local"}
                </div>
                <p className="text-[12.5px] text-[#B45309]">
                  Dashboard tetap berfungsi penuh tanpa LLM. Untuk mengaktifkan Analisis AI &amp;
                  Kartu Intelijen Merek, salin file{" "}
                  <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11.5px] text-[#92400E]">
                    .env.example
                  </code>{" "}
                  menjadi{" "}
                  <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11.5px] text-[#92400E]">
                    .env.local
                  </code>{" "}
                  lalu isi <code className="font-mono text-[11.5px]">LLM_API_KEY</code>,{" "}
                  <code className="font-mono text-[11.5px]">LLM_BASE_URL</code>, dan{" "}
                  <code className="font-mono text-[11.5px]">LLM_MODEL</code>, kemudian restart dev server.
                </p>
              </div>
            </div>
          </div>
        )}

        {!loading && insightData?.configured && insightData.insight && (
          <div className="space-y-5">
            {/* Meta + Rating Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#F9FAFB] px-4 py-2.5 text-[12px]">
              <div className="flex flex-wrap items-center gap-3 text-[#4B5563]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#168A5B]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Snapshot Data: {insightData.snapshotDate}
                  {insightData.fetchedAt
                    ? ` · Diperbarui ${formatRealtimeWib(insightData.fetchedAt)}`
                    : ""}
                </span>
                {insightData.scopeLabel && (
                  <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-[#374151] ring-1 ring-[#E5E7EB]">
                    Cakupan: {insightData.scopeLabel}
                  </span>
                )}
                {insightData.cached && (
                  <span className="rounded-md bg-[#EBF4FB] px-2 py-0.5 text-[11px] font-medium text-[#003F73]">
                    Diambil dari Cache
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[#6B7280]">
                  {rating ? "Terima kasih atas masukan Anda" : "Insight ini berguna?"}
                </span>
                <button
                  type="button"
                  onClick={() => setRating("up")}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    rating === "up"
                      ? "border-[#0D9488] bg-[#E6F7F5] text-[#0F766E]"
                      : "border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F3F4F6]"
                  }`}
                >
                  <ThumbsUp className="h-3 w-3" />
                  Berguna
                </button>
                <button
                  type="button"
                  onClick={() => setRating("down")}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    rating === "down"
                      ? "border-[#EF4444] bg-[#FEE2E2] text-[#B91C1C]"
                      : "border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F3F4F6]"
                  }`}
                >
                  <ThumbsDown className="h-3 w-3" />
                  Tidak
                </button>
              </div>
            </div>

            {/* (a) Ringkasan Pergerakan Pasar */}
            <div className="rounded-xl border border-[#EAECF0] bg-[#F8FAFC] p-4">
              <div className="mb-1.5 flex items-center gap-2 text-[13.5px] font-semibold text-[#111827]">
                <TrendingUp className="h-4 w-4 text-[#003F73]" />
                Ringkasan Pergerakan Pasar
              </div>
              <p className="text-[13px] leading-relaxed text-[#374151]">
                {insightData.insight.ringkasanPasar}
              </p>
            </div>

            {/* (b) & (c) 2-Column Grid */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Segmen Paling Panas */}
              <div className="rounded-xl border border-[#EAECF0] bg-white p-4">
                <div className="mb-3 flex items-center gap-2 text-[13.5px] font-semibold text-[#111827]">
                  <Flame className="h-4 w-4 text-[#D97706]" />
                  Segmen Paling Panas
                </div>
                <div className="space-y-3">
                  {insightData.insight.segmenPalingPanas.map((seg, i) => (
                    <div
                      key={i}
                      className="rounded-lg bg-[#F8FAFC] p-3 text-[12.5px]"
                    >
                      <div className="font-semibold text-[#111827]">{seg.segmen}</div>
                      <p className="mt-0.5 text-[#4B5563]">{seg.alasan}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tiga Ancaman Utama */}
              <div className="rounded-xl border border-[#EAECF0] bg-white p-4">
                <div className="mb-3 flex items-center gap-2 text-[13.5px] font-semibold text-[#111827]">
                  <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
                  Tiga Ancaman Utama
                </div>
                <div className="space-y-3">
                  {insightData.insight.tigaAncamanUtama.map((item, i) => (
                    <div
                      key={i}
                      className="rounded-lg bg-[#F8FAFC] p-3 text-[12.5px]"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#111827]">{item.judul}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${
                            IMPACT_STYLE[item.dampak] ?? "bg-[#F3F4F6] text-[#374151]"
                          }`}
                        >
                          Dampak {item.dampak}
                        </span>
                      </div>
                      <p className="text-[#4B5563]">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* (d) Rekomendasi Aksi */}
            <div className="rounded-xl border border-[#EAECF0] bg-white p-4">
              <div className="mb-3 flex items-center gap-2 text-[13.5px] font-semibold text-[#111827]">
                <Target className="h-4 w-4 text-[#003F73]" />
                Rekomendasi Aksi untuk Tim Sales &amp; Marketing Thamrin
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {insightData.insight.rekomendasiAksi.map((rec, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] p-3.5 text-[12.5px]"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#003F73]">{rec.target}</span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${
                          PRIORITY_STYLE[rec.prioritas] ?? "bg-[#F3F4F6] text-[#374151]"
                        }`}
                      >
                        {rec.prioritas}
                      </span>
                    </div>
                    <p className="leading-relaxed text-[#374151]">{rec.aksi}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
