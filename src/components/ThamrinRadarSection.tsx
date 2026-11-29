"use client";

import {
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  FileText,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  formatNumberID,
  formatPriceRange,
  POWERTRAIN_META,
  PRICE_BANDS,
} from "@/lib/analytics";
import { copyTextToClipboard } from "@/lib/digest";
import type {
  FlatModel,
  ThamrinBrandLineup,
  ThamrinModelConfig,
} from "@/lib/types";

export interface NewsSyncMeta {
  loading: boolean;
  refreshing: boolean;
  fetchedAt: string | null;
  totalNews: number;
  liveNews: number;
  onRefresh: () => void;
}

interface ThamrinRadarSectionProps {
  thamrinBrands: ThamrinBrandLineup[];
  competitorModels: FlatModel[];
  selectedBrand: string;
  selectedPowertrain: string;
  selectedPriceBand: string;
  selectedSegment: string;
  onResetFilters: () => void;
  onOpenModelDetail: (model: FlatModel) => void;
  onAnalyzeBrand: (brand: string) => void;
  onOpenSummary?: () => void;
  newsSyncMeta?: NewsSyncMeta;
}

function formatSyncWib(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "-";
  const formatted = new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
  return `${formatted.replace(/\./g, ":")} WIB`;
}

function isExcludedInternalModel(
  model: FlatModel,
  brandLineup: ThamrinBrandLineup
): boolean {
  if (
    brandLineup.excludeCompetitorBrands?.some(
      (eb) => eb.toLowerCase() === model.brand.toLowerCase()
    )
  ) {
    return true;
  }
  if (brandLineup.excludeCompetitorKeywords?.length) {
    const full = `${model.brand} ${model.name}`.toLowerCase();
    for (const kw of brandLineup.excludeCompetitorKeywords) {
      if (new RegExp(`\\b${kw.toLowerCase()}\\b`, "i").test(full)) {
        return true;
      }
    }
  }
  return false;
}

function getGapMeta(
  competitor: FlatModel,
  unit: ThamrinModelConfig
): {
  diffJuta: number | null;
  gapText: string;
  gapBadgeClass: string;
  pressureLabel: string;
  pressureClass: string;
} {
  if (competitor.priceMin <= 0) {
    return {
      diffJuta: null,
      gapText: "Harga belum diumumkan",
      gapBadgeClass: "bg-[#F3F4F6] text-[#6B7280]",
      pressureLabel: "Radar Baru",
      pressureClass: "bg-[#F3F4F6] text-[#4B5563]",
    };
  }

  const diff = Number((competitor.priceMin - unit.priceMin).toFixed(1));

  if (diff < 0) {
    return {
      diffJuta: diff,
      gapText: `Rp${formatNumberID(Math.abs(diff))} jt lebih murah`,
      gapBadgeClass: "bg-[#FEF2F2] text-[#B91C1C]",
      pressureLabel: "Ancaman Harga",
      pressureClass: "bg-[#FEE2E2] text-[#B91C1C]",
    };
  }

  if (diff === 0) {
    return {
      diffJuta: 0,
      gapText: "Harga mulai setara",
      gapBadgeClass: "bg-[#FFF4E5] text-[#C67414]",
      pressureLabel: "Head-to-Head",
      pressureClass: "bg-[#FFF4E5] text-[#C67414]",
    };
  }

  if (diff <= 80) {
    return {
      diffJuta: diff,
      gapText: `+Rp${formatNumberID(diff)} jt lebih mahal`,
      gapBadgeClass: "bg-[#EBF4FB] text-[#003F73]",
      pressureLabel: "Head-to-Head",
      pressureClass: "bg-[#EBF4FB] text-[#003F73]",
    };
  }

  return {
    diffJuta: diff,
    gapText: `+Rp${formatNumberID(diff)} jt di atas ${unit.name}`,
    gapBadgeClass: "bg-[#ECFDF5] text-[#047857]",
    pressureLabel: "Kelas Atas",
    pressureClass: "bg-[#F3F4F6] text-[#4B5563]",
  };
}

export function ThamrinRadarSection({
  thamrinBrands,
  competitorModels,
  selectedBrand,
  selectedPowertrain,
  selectedPriceBand,
  selectedSegment,
  onResetFilters,
  onOpenModelDetail,
  onAnalyzeBrand,
  onOpenSummary,
  newsSyncMeta,
}: ThamrinRadarSectionProps) {
  const [activeBrandIdx, setActiveBrandIdx] = useState(0);
  const [selectedModelByBrand, setSelectedModelByBrand] = useState<
    Record<string, string>
  >({});
  const [search, setSearch] = useState("");
  const [showAllSegments, setShowAllSegments] = useState(false);
  const [showAllRivals, setShowAllRivals] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);
  const sectionRef = useRef<HTMLElement | null>(null);

  const activeBrand = thamrinBrands[activeBrandIdx] ?? thamrinBrands[0];
  const selectedUnitId =
    selectedModelByBrand[activeBrand?.brand ?? ""] ??
    activeBrand?.models[0]?.id ??
    "";
  const selectedUnit =
    activeBrand?.models.find((m) => m.id === selectedUnitId) ??
    activeBrand?.models[0];

  const activeGlobalFilters = useMemo(() => {
    const chips: string[] = [];
    if (selectedBrand !== "all") chips.push(`Merek: ${selectedBrand}`);
    if (selectedPowertrain !== "all")
      chips.push(`Powertrain: ${selectedPowertrain}`);
    if (selectedPriceBand !== "all") {
      const bandLabel =
        PRICE_BANDS.find((b) => b.key === selectedPriceBand)?.label ??
        selectedPriceBand;
      chips.push(`Harga: ${bandLabel}`);
    }
    if (selectedSegment !== "all") chips.push(`Segmen: ${selectedSegment}`);
    return chips;
  }, [selectedBrand, selectedPowertrain, selectedPriceBand, selectedSegment]);

  const hasGlobalFilter = activeGlobalFilters.length > 0;

  const matchedRivals = useMemo(() => {
    if (!activeBrand || !selectedUnit) return [];
    const q = search.trim().toLowerCase();

    const filtered = competitorModels.filter((m) => {
      // Do not show Thamrin's own internal brand/models as external rivals (e.g. Omoda & Jaecoo)
      if (isExcludedInternalModel(m, activeBrand)) return false;

      // Respect global filters from header / 3 Donut cards
      if (selectedBrand !== "all" && m.brand !== selectedBrand) return false;
      if (selectedPowertrain !== "all" && m.powertrain !== selectedPowertrain)
        return false;
      if (selectedPriceBand !== "all" && m.priceBand !== selectedPriceBand)
        return false;
      if (selectedSegment !== "all") {
        if (selectedSegment === "Lainnya") {
          if (["SUV", "MPV", "Hatchback", "City Car"].includes(m.segment)) {
            return false;
          }
        } else if (m.segment !== selectedSegment) {
          return false;
        }
      }

      // Segment match for selected Thamrin unit unless user explicitly toggles all segments or sets a specific global segment/search
      if (!showAllSegments && selectedSegment === "all" && !q) {
        if (!selectedUnit.matchSegments.includes(m.segment)) return false;
      }

      if (q) {
        const hay =
          `${m.brand} ${m.name} ${m.segment} ${m.powertrain} ${m.source ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    // Sort priced rivals by closest priceMin to selected Thamrin unit, unpriced at the end
    return [...filtered].sort((a, b) => {
      const aUnpriced = a.priceMin <= 0;
      const bUnpriced = b.priceMin <= 0;
      if (aUnpriced !== bUnpriced) return aUnpriced ? 1 : -1;
      if (aUnpriced && bUnpriced) {
        return a.brand.localeCompare(b.brand, "id") || a.name.localeCompare(b.name, "id");
      }
      const distA = Math.abs(a.priceMin - selectedUnit.priceMin);
      const distB = Math.abs(b.priceMin - selectedUnit.priceMin);
      if (distA !== distB) return distA - distB;
      return a.priceMin - b.priceMin;
    });
  }, [
    activeBrand,
    selectedUnit,
    competitorModels,
    selectedBrand,
    selectedPowertrain,
    selectedPriceBand,
    selectedSegment,
    showAllSegments,
    search,
  ]);

  const radarStats = useMemo(() => {
    if (!selectedUnit) {
      return { cheaperCount: 0, headToHeadCount: 0, cheapestRival: null as FlatModel | null };
    }
    const priced = matchedRivals.filter((m) => m.priceMin > 0);
    const cheaperCount = priced.filter(
      (m) => m.priceMin < selectedUnit.priceMin
    ).length;
    const headToHeadCount = priced.filter(
      (m) => Math.abs(m.priceMin - selectedUnit.priceMin) <= 80
    ).length;
    const cheapestRival =
      [...priced].sort((a, b) => a.priceMin - b.priceMin)[0] ?? null;
    return { cheaperCount, headToHeadCount, cheapestRival };
  }, [matchedRivals, selectedUnit]);

  const visibleRivals = showAllRivals
    ? matchedRivals
    : matchedRivals.slice(0, 8);

  const handleSelectBrand = (idx: number) => {
    setActiveBrandIdx(idx);
    setShowAllRivals(false);
    setCopiedWa(false);
  };

  const handleSelectUnit = (unitId: string) => {
    if (!activeBrand) return;
    setSelectedModelByBrand((prev) => ({ ...prev, [activeBrand.brand]: unitId }));
    setShowAllRivals(false);
    setCopiedWa(false);
  };

  const handleCopyBriefingWa = async () => {
    if (!activeBrand || !selectedUnit) return;
    const topFive = matchedRivals.slice(0, 5);
    const lines = [
      `*RADAR HEAD-TO-HEAD THAMRIN — ${activeBrand.brand.toUpperCase()} ${selectedUnit.name.toUpperCase()}*`,
      `Dealer: ${activeBrand.entity} (${activeBrand.area})`,
      `Acuan OTR: *${formatPriceRange(selectedUnit.priceMin, selectedUnit.priceMax)}* · ${selectedUnit.engineNote}`,
      ``,
      `*Kompetitor Terdekat (${matchedRivals.length} lawan terpantau):*`,
      ...(topFive.length > 0
        ? topFive.map((m, idx) => {
            const gap = getGapMeta(m, selectedUnit);
            const priceText =
              m.priceMin > 0
                ? formatPriceRange(m.priceMin, m.priceMax)
                : "Belum diumumkan";
            return `${idx + 1}. *${m.brand} ${m.name}* (${m.powertrain} · ${m.segment}) — ${priceText} (${gap.gapText})`;
          })
        : ["Tidak ada kompetitor pada filter aktif."]),
      ``,
      `*Poin Jualan Utama ${activeBrand.brand} ${selectedUnit.name}:*`,
      ...selectedUnit.sellingPoints.map((pt, idx) => `${idx + 1}. ${pt}`),
    ];

    const ok = await copyTextToClipboard(lines.join("\n"), sectionRef.current);
    if (ok) {
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 2000);
    }
  };

  if (!activeBrand || !selectedUnit) return null;

  const unitPtMeta = POWERTRAIN_META[selectedUnit.powertrain];

  return (
    <section ref={sectionRef} className="scroll-mt-4 space-y-4">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="inline-flex items-center gap-2 text-[16px] font-semibold text-[#111827]">
              <Crosshair className="h-4 w-4 text-[#003F73]" />
              Radar Head-to-Head Thamrin
            </h2>
            <span className="rounded-full bg-[#EBF4FB] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#003F73]">
              {matchedRivals.length} lawan
            </span>

            {newsSyncMeta && (
              <div className="inline-flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-medium text-[#047857]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                  <span>
                    News Realtime
                    {newsSyncMeta.fetchedAt
                      ? ` · ${formatSyncWib(newsSyncMeta.fetchedAt)}`
                      : ""}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={newsSyncMeta.onRefresh}
                  disabled={newsSyncMeta.refreshing || newsSyncMeta.loading}
                  className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${newsSyncMeta.refreshing ? "animate-spin" : ""}`}
                  />
                  Refresh
                </button>
              </div>
            )}
          </div>
          <p className="text-[12px] text-[#64748B]">
            Pilih merek &amp; unit internal Thamrin Group untuk membandingkan lawan terdekat, selisih harga langsung, dan argumen showroom.
          </p>
        </div>

        {onOpenSummary && (
          <button
            type="button"
            onClick={onOpenSummary}
            className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-3 text-[13px] font-medium text-[#003F73] transition-colors hover:bg-[#DCEBF8]"
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            Summary
          </button>
        )}
      </div>

      {/* Main Radar Card */}
      <div className="overflow-hidden rounded-xl border border-[#EAECF0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.03)]">
        {/* Step 1: Multi-Brand Thamrin Tabs */}
        <div className="border-b border-[#EAECF0] bg-[#F8FAFC] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            {thamrinBrands.map((tb, idx) => {
              const isActive = idx === activeBrandIdx;
              return (
                <button
                  key={tb.brand}
                  type="button"
                  onClick={() => handleSelectBrand(idx)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold transition-all ${
                    isActive
                      ? "border-[#003F73] bg-[#003F73] text-white shadow-2xs"
                      : "border-[#E5E7EB] bg-white text-[#374151] hover:border-[#BFD9EF] hover:bg-[#F4F9FD]"
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{tb.brand}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10.5px] font-medium ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-[#F3F4F6] text-[#6B7280]"
                    }`}
                  >
                    {tb.models.length}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 text-[11.5px] text-[#64748B]">
            <strong className="font-medium text-[#374151]">
              {activeBrand.entity}
            </strong>{" "}
            · {activeBrand.area}
          </div>
        </div>

        {/* Step 2: Unit Selector Bar */}
        <div className="border-b border-[#F1F5F9] px-4 py-3 sm:px-5">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
            Pilih Unit {activeBrand.brand}
          </div>
          <div className="flex flex-wrap gap-2">
            {activeBrand.models.map((unit) => {
              const isSelected = unit.id === selectedUnit.id;
              return (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => handleSelectUnit(unit.id)}
                  className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-all ${
                    isSelected
                      ? "border-[#003F73] bg-[#EBF4FB] ring-1 ring-[#003F73]/20"
                      : "border-[#EAECF0] bg-white hover:border-[#BFD9EF] hover:bg-[#F8FAFC]"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[12.5px] font-semibold ${
                        isSelected ? "text-[#003F73]" : "text-[#111827]"
                      }`}
                    >
                      {unit.name}
                    </span>
                    <span className="rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-medium text-[#4B5563] ring-1 ring-[#E5E7EB]">
                      {unit.segment}
                    </span>
                  </div>
                  <span className="mt-0.5 text-[11px] font-medium text-[#6B7280]">
                    {formatPriceRange(unit.priceMin, unit.priceMax)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Selected Unit Spotlight + Quick Stats + Copy Briefing WA */}
        <div className="border-b border-[#EAECF0] bg-gradient-to-r from-[#F4F9FD] to-white px-4 py-4 sm:px-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-2.5 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15.5px] font-bold text-[#003F73]">
                  {activeBrand.brand} {selectedUnit.name}
                </span>
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${unitPtMeta.bgClass} ${unitPtMeta.textClass}`}
                >
                  {selectedUnit.powertrain}
                </span>
                <span className="rounded-md bg-white px-2 py-0.5 text-[11.5px] font-semibold text-[#111827] ring-1 ring-[#E2E8F0]">
                  Acuan OTR: {formatPriceRange(selectedUnit.priceMin, selectedUnit.priceMax)}
                </span>
              </div>
              <p className="text-[12px] text-[#4B5563]">
                {selectedUnit.engineNote} · Segmen cocok:{" "}
                <strong className="font-medium text-[#111827]">
                  {selectedUnit.matchSegments.join(", ")}
                </strong>
              </p>
              <ul className="space-y-1 text-[12px] text-[#374151]">
                {selectedUnit.sellingPoints.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0D9488]" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col justify-between gap-3 lg:col-span-5">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-[#EAECF0] bg-white p-2.5 text-center">
                  <div className="text-[16px] font-bold text-[#111827]">
                    {radarStats.headToHeadCount}
                  </div>
                  <div className="text-[10.5px] text-[#6B7280]">
                    Head-to-Head
                  </div>
                </div>
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2]/60 p-2.5 text-center">
                  <div className="text-[16px] font-bold text-[#B91C1C]">
                    {radarStats.cheaperCount}
                  </div>
                  <div className="text-[10.5px] text-[#991B1B]">
                    Lebih Murah
                  </div>
                </div>
                <div className="rounded-lg border border-[#EAECF0] bg-white p-2.5 text-center">
                  <div className="truncate text-[12.5px] font-bold leading-6 text-[#003F73]">
                    {radarStats.cheapestRival
                      ? `Rp${formatNumberID(radarStats.cheapestRival.priceMin)} jt`
                      : "-"}
                  </div>
                  <div className="truncate text-[10.5px] text-[#6B7280]">
                    {radarStats.cheapestRival
                      ? `${radarStats.cheapestRival.brand} ${radarStats.cheapestRival.name}`
                      : "Termurah"}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleCopyBriefingWa()}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#003F73] px-3.5 text-[12.5px] font-medium text-white shadow-2xs transition-colors hover:bg-[#002F57]"
              >
                {copiedWa ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Briefing WA Tersalin!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Salin Briefing WA ({selectedUnit.name})
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Step 4: Rival Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#F1F5F9] px-4 py-3 sm:px-5">
          <div className="relative flex w-full items-center sm:w-64 lg:w-72">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#9CA3AF]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari lawan, merek, powertrain..."
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white pl-8.5 pr-8 text-[12.5px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#003F73] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Hapus pencarian lawan"
                className="absolute right-2.5 text-[#9CA3AF] hover:text-[#374151]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAllSegments((v) => !v);
                setShowAllRivals(false);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors ${
                showAllSegments
                  ? "border-[#003F73] bg-[#EBF4FB] text-[#003F73]"
                  : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F9FAFB]"
              }`}
            >
              {showAllSegments
                ? `Semua Segmen (${matchedRivals.length})`
                : `Segmen Cocok (${selectedUnit.matchSegments.join(" / ")})`}
            </button>

            {hasGlobalFilter && (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeGlobalFilters.map((chip) => (
                  <span
                    key={chip}
                    className="rounded-md bg-[#EBF4FB] px-2 py-0.5 text-[11px] font-medium text-[#003F73]"
                  >
                    {chip}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="text-[11.5px] font-medium text-[#003F73] hover:underline"
                >
                  Reset filter
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Step 5: Head-to-Head Rival Cards */}
        <div className="p-4 sm:p-5">
          {matchedRivals.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#D0D5DD] bg-[#F9FAFB] px-4 py-10 text-center text-[13px] text-[#6B7280]">
              Tidak ada kompetitor yang cocok untuk{" "}
              <strong className="text-[#111827]">
                {activeBrand.brand} {selectedUnit.name}
              </strong>{" "}
              dengan filter aktif saat ini.
              <div className="mt-2.5 flex flex-wrap justify-center gap-2">
                {!showAllSegments && (
                  <button
                    type="button"
                    onClick={() => setShowAllSegments(true)}
                    className="rounded-lg border border-[#BFD9EF] bg-white px-3 py-1.5 text-[12px] font-medium text-[#003F73] hover:bg-[#EBF4FB]"
                  >
                    Lihat Semua Segmen
                  </button>
                )}
                {hasGlobalFilter && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="rounded-lg bg-[#003F73] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#002F57]"
                  >
                    Reset Filter Global
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {visibleRivals.map((m) => {
                  const ptMeta = POWERTRAIN_META[m.powertrain];
                  const gap = getGapMeta(m, selectedUnit);
                  const hasNewsLink = Boolean(
                    m.latestNewsUrl && m.latestNewsUrl !== "#"
                  );

                  return (
                    <div
                      key={m.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-[#EAECF0] bg-white p-3.5 transition-colors hover:border-[#BFD9EF] hover:bg-[#FCFDFE]"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[14px] font-semibold text-[#111827]">
                                {m.brand} {m.name}
                              </span>
                              <span
                                className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium ${ptMeta.bgClass} ${ptMeta.textClass}`}
                              >
                                {ptMeta.label}
                              </span>
                              <span className="rounded bg-[#F3F4F6] px-1.5 py-0.5 text-[10.5px] font-medium text-[#4B5563]">
                                {m.segment}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                              <span>{m.source ?? "OTR Jakarta"}</span>
                              {hasNewsLink && (
                                <a
                                  href={m.latestNewsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={m.latestNewsTitle ?? "Baca berita terkait"}
                                  className="inline-flex items-center gap-0.5 font-medium text-[#003F73] hover:text-[#0284C7] hover:underline"
                                >
                                  <span>
                                    Berita
                                    {m.newsCount && m.newsCount > 1
                                      ? ` (${m.newsCount})`
                                      : ""}
                                  </span>
                                  <ArrowUpRight className="h-3 w-3 shrink-0" />
                                </a>
                              )}
                            </div>
                          </div>

                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${gap.pressureClass}`}
                          >
                            {gap.pressureLabel === "Ancaman Harga" && (
                              <ShieldAlert className="h-3 w-3" />
                            )}
                            {gap.pressureLabel}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] px-3 py-2">
                          <div>
                            <div className="text-[10.5px] text-[#6B7280]">
                              Harga Kompetitor
                            </div>
                            <div className="text-[13.5px] font-semibold text-[#111827]">
                              {m.priceMin > 0 ? (
                                formatPriceRange(m.priceMin, m.priceMax)
                              ) : (
                                <span className="text-[12px] font-medium text-[#6B7280]">
                                  Belum diumumkan
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`inline-flex items-center rounded-md px-2.5 py-1 text-[11.5px] font-semibold ${gap.gapBadgeClass}`}
                          >
                            {gap.gapText}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5">
                        <button
                          type="button"
                          onClick={() => onAnalyzeBrand(m.brand)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#003F73]"
                        >
                          <Building2 className="h-3.5 w-3.5" />
                          Analisis Merek {m.brand}
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenModelDetail(m)}
                          title={`Insight AI untuk ${m.brand} ${m.name}`}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-3 py-1.5 text-[11.5px] font-medium text-[#003F73] transition-colors hover:bg-[#DCEBF8]"
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0" />
                          Insight AI
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {matchedRivals.length > 8 && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllRivals((v) => !v)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-4 text-[12.5px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB]"
                  >
                    {showAllRivals
                      ? "Tampilkan Lebih Ringkas (8 lawan)"
                      : `Tampilkan Semua (${matchedRivals.length} lawan)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
