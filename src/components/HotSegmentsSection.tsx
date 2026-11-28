"use client";

import { Flame } from "lucide-react";
import { formatPriceRange } from "@/lib/analytics";
import type { HotSegmentInfo } from "@/lib/types";

interface HotSegmentsSectionProps {
  segments: HotSegmentInfo[];
}

const HEAT_BADGE: Record<HotSegmentInfo["heatLevel"], string> = {
  "Sangat Panas": "bg-[#FEE2E2] text-[#B91C1C]",
  Panas: "bg-[#FFF4E5] text-[#C67414]",
  Kompetitif: "bg-[#EBF4FB] text-[#003F73]",
};

export function HotSegmentsSection({ segments }: HotSegmentsSectionProps) {
  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[16px] font-semibold text-[#111827]">
            Segmen Paling Panas
          </h2>
          <p className="text-[12.5px] text-[#6B7280]">
            Dihitung otomatis dari kepadatan tipe &amp; jumlah merek China yang saling bertarung
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {segments.map((seg, idx) => (
          <div
            key={seg.id}
            className="rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-5"
          >
            <div className="mb-2.5 flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#EBF4FB] text-[12px] font-bold text-[#003F73]">
                  #{idx + 1}
                </span>
                <h3 className="text-[14px] font-semibold text-[#111827]">
                  {seg.title}
                </h3>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${HEAT_BADGE[seg.heatLevel]}`}
              >
                <Flame className="h-3 w-3" />
                {seg.heatLevel}
              </span>
            </div>

            <p className="mb-3.5 text-[12px] leading-relaxed text-[#6B7280]">
              {seg.subtitle}
            </p>

            <div className="mb-3 grid grid-cols-3 gap-2 rounded-lg bg-[#F9FAFB] p-2.5 text-center">
              <div>
                <div className="text-[15px] font-semibold text-[#111827]">
                  {seg.modelCount}
                </div>
                <div className="text-[10.5px] text-[#6B7280]">Tipe</div>
              </div>
              <div className="border-x border-[#EAECF0]">
                <div className="text-[15px] font-semibold text-[#111827]">
                  {seg.brandCount}
                </div>
                <div className="text-[10.5px] text-[#6B7280]">Merek</div>
              </div>
              <div>
                <div className="truncate text-[12px] font-semibold text-[#111827] leading-5">
                  {formatPriceRange(seg.minPrice, seg.maxPrice)}
                </div>
                <div className="text-[10.5px] text-[#6B7280]">Rentang</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {seg.sampleModels.map((modelName) => (
                <span
                  key={modelName}
                  className="rounded-md bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-medium text-[#374151]"
                >
                  {modelName}
                </span>
              ))}
              {seg.modelCount > seg.sampleModels.length && (
                <span className="rounded-md bg-[#EBF4FB] px-2 py-0.5 text-[11px] font-medium text-[#003F73]">
                  +{seg.modelCount - seg.sampleModels.length} lainnya
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
