"use client";

import {
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { formatNumberID } from "@/lib/analytics";
import { copyTextToClipboard } from "@/lib/digest";
import type { WeeklyDigestResponse } from "@/lib/types";

interface WeeklyDigestModalProps {
  open: boolean;
  data: WeeklyDigestResponse | null;
  loading: boolean;
  onClose: () => void;
  onEnhanceAi: () => void;
}

export function WeeklyDigestModal({
  open,
  data,
  loading,
  onClose,
  onEnhanceAi,
}: WeeklyDigestModalProps) {
  const [copied, setCopied] = useState(false);
  const [showManualWa, setShowManualWa] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  if (!open || !data) return null;

  const { digest, sourceMode } = data;

  const handleCopyWhatsapp = async () => {
    const ok = await copyTextToClipboard(
      digest.whatsappText,
      dialogRef.current
    );
    if (ok) {
      setCopied(true);
      setShowManualWa(false);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setShowManualWa(true);
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([digest.markdownText], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `thamrin-weekly-digest-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-3 sm:p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="weekly-digest-title"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#EAECF0] bg-white p-4 shadow-xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#F1F5F9] pb-3.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EBF4FB] text-[#003F73]">
              <FileText className="h-4 w-4" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="weekly-digest-title"
                  className="text-[15.5px] font-semibold text-[#111827]"
                >
                  Summary Pasar &amp; Kompetitor — Thamrin Group
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    sourceMode === "ai"
                      ? "bg-[#EBF4FB] text-[#003F73]"
                      : "bg-[#F3F4F6] text-[#4B5563]"
                  }`}
                >
                  {sourceMode === "ai" ? "Narasi AI" : "Ringkasan Otomatis"}
                </span>
              </div>
              <p className="mt-0.5 text-[11.5px] text-[#6B7280]">
                Periode: <strong className="text-[#374151]">{digest.periodLabel}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Weekly Digest"
            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#374151]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary Metrics Row */}
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-[#EAECF0] bg-[#F8FAFC] px-3 py-2">
            <div className="text-[10.5px] text-[#6B7280]">Total Tipe</div>
            <div className="text-[15px] font-semibold text-[#111827]">
              {digest.totalModels} ({digest.totalBrands} merek)
            </div>
          </div>
          <div className="rounded-lg border border-[#EAECF0] bg-[#F8FAFC] px-3 py-2">
            <div className="text-[10.5px] text-[#6B7280]">Berita Terpantau</div>
            <div className="text-[15px] font-semibold text-[#111827]">
              {digest.realtimeNewsCount} artikel
            </div>
          </div>
          <div className="rounded-lg border border-[#D1FAE5] bg-[#ECFDF5]/60 px-3 py-2">
            <div className="text-[10.5px] text-[#047857]">Update Harga News</div>
            <div className="text-[15px] font-semibold text-[#168A5B]">
              {digest.updatedPriceCount} tipe
            </div>
          </div>
          <div className="rounded-lg border border-[#BFD9EF] bg-[#EBF4FB]/70 px-3 py-2">
            <div className="text-[10.5px] text-[#003F73]">Tipe Baru News</div>
            <div className="text-[15px] font-semibold text-[#003F73]">
              {digest.newFromNewsCount} tipe
            </div>
          </div>
        </div>

        {/* Headline */}
        <div className="mb-4 rounded-lg border border-[#BFD9EF] bg-[#F4F9FD] p-3 text-[13px] leading-relaxed text-[#1F2937]">
          <div className="mb-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#003F73]">
            Ringkasan Eksekutif
          </div>
          {digest.executiveHeadline}
        </div>

        {/* Pressure per Suzuki Line */}
        <div className="mb-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
            Tekanan Kompetitor per Lini Suzuki
          </div>
          <div className="overflow-x-auto rounded-lg border border-[#EAECF0]">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-[#EAECF0] bg-[#F8FAFC] text-[#6B7280]">
                <tr>
                  <th className="px-3 py-2 font-medium">Lini Suzuki</th>
                  <th className="px-3 py-2 text-right font-medium">Total Tipe</th>
                  <th className="px-3 py-2 text-right font-medium">Tekanan Langsung</th>
                  <th className="px-3 py-2 font-medium">Kompetitor Termurah</th>
                </tr>
              </thead>
              <tbody>
                {digest.suzukiLinePressures.map((line) => (
                  <tr
                    key={line.suzukiLine}
                    className="border-b border-[#F1F5F9] last:border-b-0"
                  >
                    <td className="px-3 py-2 font-semibold text-[#111827]">
                      {line.suzukiLine}
                    </td>
                    <td className="px-3 py-2 text-right text-[#374151]">
                      {line.totalModels}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className="rounded bg-[#FEE2E2] px-1.5 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
                        {line.headToHeadCount}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-[#374151]">
                      {line.cheapestModel}
                      {line.cheapestPriceMin > 0
                        ? ` (Rp${formatNumberID(line.cheapestPriceMin)} jt)`
                        : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recommended Actions */}
        <div className="mb-4">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
            Fokus Aksi Cabang Minggu Ini
          </div>
          <div className="space-y-2">
            {digest.recommendedActions.map((act, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-[#EAECF0] bg-[#F8FAFC] px-3 py-2 text-[12.5px]"
              >
                <span className="font-semibold text-[#003F73]">
                  {act.target}:
                </span>{" "}
                <span className="text-[#374151]">{act.aksi}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Optional manual WhatsApp copy box if browser blocks clipboard */}
        {showManualWa && (
          <div className="mb-4 rounded-lg border border-[#D1FAE5] bg-[#ECFDF5]/60 p-3">
            <div className="mb-1.5 flex items-center justify-between text-[11.5px] font-semibold text-[#047857]">
              <span>Format WhatsApp Siap Salin (Tekan Ctrl+C)</span>
              <button
                type="button"
                onClick={() => setShowManualWa(false)}
                className="text-[11px] font-medium text-[#6B7280] hover:underline"
              >
                Tutup
              </button>
            </div>
            <textarea
              readOnly
              value={digest.whatsappText}
              rows={5}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-md border border-[#A7F3D0] bg-white p-2 font-mono text-[11.5px] text-[#111827] focus:outline-none"
            />
          </div>
        )}

        {/* Footer Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3.5">
          <button
            type="button"
            onClick={onEnhanceAi}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-3 text-[12.5px] font-medium text-[#003F73] transition-colors hover:bg-[#DCEBF8] disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Mempertajam AI...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                {sourceMode === "ai" ? "Perbarui Narasi AI" : "Pertajam dengan AI"}
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 text-[12.5px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB]"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh .md
            </button>

            <button
              type="button"
              onClick={handleCopyWhatsapp}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-medium text-white transition-colors ${
                copied ? "bg-[#168A5B]" : "bg-[#10B981] hover:bg-[#059669]"
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Tersalin untuk WA
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Salin Format WhatsApp
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
