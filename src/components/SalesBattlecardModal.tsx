"use client";

import {
  Check,
  Copy,
  Loader2,
  MessageSquareText,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatPriceRange, POWERTRAIN_META } from "@/lib/analytics";
import { copyTextToClipboard } from "@/lib/digest";
import type { BattlecardResponse, FlatModel } from "@/lib/types";

interface SalesBattlecardModalProps {
  model: FlatModel | null;
  data: BattlecardResponse | null;
  loading: boolean;
  onClose: () => void;
  onRetryAi?: () => void;
}

export function SalesBattlecardModal({
  model,
  data,
  loading,
  onClose,
  onRetryAi,
}: SalesBattlecardModalProps) {
  const [copied, setCopied] = useState(false);
  const [showManualWa, setShowManualWa] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCopied(false);
    setShowManualWa(false);
  }, [model?.id]);

  if (!model || !data) return null;

  const { battlecard, sourceMode } = data;
  const ptMeta = POWERTRAIN_META[model.powertrain];

  const handleCopyWhatsapp = async () => {
    const ok = await copyTextToClipboard(
      battlecard.pesanWhatsapp,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-3 sm:p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="battlecard-modal-title"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#EAECF0] bg-white p-4 shadow-xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-3.5 flex items-start justify-between gap-3 border-b border-[#F1F5F9] pb-3.5">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EBF4FB] text-[#003F73]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="battlecard-modal-title"
                  className="text-[15.5px] font-semibold text-[#111827]"
                >
                  Insight AI — {model.brand} {model.name}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    sourceMode === "ai"
                      ? "bg-[#EBF4FB] text-[#003F73]"
                      : "bg-[#F3F4F6] text-[#4B5563]"
                  }`}
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Menyusun AI...
                    </>
                  ) : sourceMode === "ai" ? (
                    <>
                      <Sparkles className="h-3 w-3" />
                      AI Sumopod
                    </>
                  ) : (
                    "Siap Pakai"
                  )}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#6B7280]">
                <span
                  className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium ${ptMeta.bgClass} ${ptMeta.textClass}`}
                >
                  {model.powertrain}
                </span>
                <span>· {model.segment}</span>
                <span>
                  ·{" "}
                  <strong className="font-semibold text-[#111827]">
                    {model.priceMin > 0
                      ? formatPriceRange(model.priceMin, model.priceMax)
                      : "Belum rilis harga"}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail tipe"
            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#374151]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Target Suzuki Line Banner */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FEE2E2] bg-[#FEF2F2] px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-[12.5px]">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#B91C1C]" />
            <span className="text-[#7F1D1D]">Lawan di Lini Suzuki:</span>
            <strong className="font-semibold text-[#111827]">
              {battlecard.suzukiLine}
            </strong>
          </div>
          <span className="rounded border border-[#FECACA] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
            {battlecard.pressureLabel}
          </span>
        </div>

        {/* Unified Single-Page Battlecard & Price Context */}
        <div className="space-y-4 text-[13px]">
          <div className="rounded-lg border border-[#EAECF0] bg-[#F8FAFC] p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#003F73]">
              Posisi Harga &amp; Kompetitor Terdekat
            </div>
            <p className="mt-1 leading-relaxed text-[#374151]">
              {battlecard.posisiHarga}
            </p>
            {battlecard.kompetitorTerdekat &&
              battlecard.kompetitorTerdekat.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {battlecard.kompetitorTerdekat.map((peer, idx) => (
                    <span
                      key={idx}
                      className="rounded-md bg-white px-2.5 py-1 text-[11px] font-medium text-[#374151] ring-1 ring-[#E2E8F0]"
                    >
                      {peer}
                    </span>
                  ))}
                </div>
              )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-[#D1FAE5] bg-[#ECFDF5]/60 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#047857]">
                Keunggulan {battlecard.suzukiLine} &amp; Thamrin
              </div>
              <ul className="mt-1.5 list-disc space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-[#1F2937]">
                {battlecard.keunggulanSuzuki.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB]/70 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#B45309]">
                Titik Waspada Kompetitor
              </div>
              <ul className="mt-1.5 list-disc space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-[#1F2937]">
                {battlecard.titikWaspadaKompetitor.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
              <MessageSquareText className="h-3.5 w-3.5 text-[#003F73]" />
              Skrip Objection Handling di Showroom
            </div>
            <div className="space-y-2.5">
              {battlecard.skripShowroom.map((script, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#EAECF0] bg-[#F8FAFC] p-3 text-[12.5px]"
                >
                  <div className="font-semibold text-[#111827]">
                    Buyer: {script.pertanyaanBuyer}
                  </div>
                  <div className="mt-1 leading-relaxed text-[#374151]">
                    <span className="font-semibold text-[#003F73]">
                      Sales:
                    </span>{" "}
                    {script.jawabanSales}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {showManualWa && (
          <div className="mt-4 rounded-lg border border-[#D1FAE5] bg-[#ECFDF5]/60 p-3">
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
              value={battlecard.pesanWhatsapp}
              rows={5}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full rounded-md border border-[#A7F3D0] bg-white p-2 font-mono text-[11.5px] text-[#111827] focus:outline-none"
            />
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#F1F5F9] pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {onRetryAi && (
              <button
                type="button"
                onClick={onRetryAi}
                disabled={loading}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-3.5 text-[12.5px] font-medium text-[#003F73] transition-colors hover:bg-[#DCEBF8] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Mempertajam AI...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Pertajam Dengan AI
                  </>
                )}
              </button>
            )}
            {data.message && (
              <span className="text-[11.5px] text-[#B45309]">
                {data.message}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopyWhatsapp}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-medium text-white transition-colors ${
              copied
                ? "bg-[#168A5B]"
                : "bg-[#10B981] hover:bg-[#059669]"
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
  );
}
