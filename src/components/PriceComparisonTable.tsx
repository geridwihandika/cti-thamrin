"use client";

import {
  ArrowUpDown,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Filter,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatPriceRange,
  POWERTRAIN_META,
  PRICE_BANDS,
} from "@/lib/analytics";
import type { FlatModel, Powertrain, PriceBandKey, Segment } from "@/lib/types";

type SortField =
  | "name"
  | "brand"
  | "segment"
  | "powertrain"
  | "priceMin";
type SortDir = "asc" | "desc";

const PAGE_SIZE = 10;

export interface NewsSyncMeta {
  loading: boolean;
  refreshing: boolean;
  fetchedAt: string | null;
  totalNews: number;
  liveNews: number;
  onRefresh: () => void;
}

interface PriceComparisonTableProps {
  models: FlatModel[];
  allBrands: string[];
  allSegments: Segment[];
  selectedBrand: string;
  onSelectBrand: (brand: string) => void;
  selectedPowertrain: string;
  onSelectPowertrain: (pt: string) => void;
  selectedPriceBand: string;
  onSelectPriceBand: (band: string) => void;
  selectedSegment: string;
  onSelectSegment: (seg: string) => void;
  onResetFilters: () => void;
  onOpenModelDetail: (model: FlatModel) => void;
  onAnalyzeBrand: (brand: string) => void;
  onOpenSummary?: () => void;
  newsSyncMeta?: NewsSyncMeta;
}

const BRAND_AVATAR_STYLES = [
  "bg-[#EBF4FB] text-[#003F73]",
  "bg-[#E6F7F5] text-[#0F766E]",
  "bg-[#FEF2F2] text-[#C8102E]",
  "bg-[#E8F4FE] text-[#0369A1]",
  "bg-[#F1F5F9] text-[#334155]",
];

function getBrandAvatarClass(brand: string) {
  let hash = 0;
  for (let i = 0; i < brand.length; i++) {
    hash = brand.charCodeAt(i) + ((hash << 5) - hash);
  }
  return BRAND_AVATAR_STYLES[Math.abs(hash) % BRAND_AVATAR_STYLES.length];
}

function getBrandInitials(brand: string) {
  const parts = brand.replace(/\(.*?\)/g, "").trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return brand.slice(0, 2).toUpperCase();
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

function formatGroupPriceSummary(items: FlatModel[]): string {
  const priced = items.filter((i) => i.priceMin > 0);
  if (priced.length === 0) return "Belum diumumkan";
  const minPrice = Math.min(...priced.map((i) => i.priceMin));
  const maxPrice = Math.max(...priced.map((i) => i.priceMax));
  return formatPriceRange(minPrice, maxPrice);
}

function getPaginationRange(
  current: number,
  total: number
): (number | "ellipsis")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages = new Set<number>([1, total]);
  for (let p = current - 1; p <= current + 1; p++) {
    if (p > 1 && p < total) pages.add(p);
  }
  const sorted = Array.from(pages).sort((a, b) => a - b);
  const result: (number | "ellipsis")[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
      result.push("ellipsis");
    }
    result.push(sorted[i]);
  }
  return result;
}

export function PriceComparisonTable({
  models,
  allBrands,
  allSegments,
  selectedBrand,
  onSelectBrand,
  selectedPowertrain,
  onSelectPowertrain,
  selectedPriceBand,
  onSelectPriceBand,
  selectedSegment,
  onSelectSegment,
  onResetFilters,
  onOpenModelDetail,
  onAnalyzeBrand,
  onOpenSummary,
  newsSyncMeta,
}: PriceComparisonTableProps) {
  const [search, setSearch] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [groupByBrand, setGroupByBrand] = useState(false);
  const [sortField, setSortField] = useState<SortField>("priceMin");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    new Set()
  );

  const tableTopRef = useRef<HTMLElement | null>(null);

  const activeFilterCount = [
    selectedBrand !== "all",
    selectedPowertrain !== "all",
    selectedPriceBand !== "all",
    selectedSegment !== "all",
  ].filter(Boolean).length;

  const isLoadingInitial = Boolean(newsSyncMeta?.loading && models.length === 0);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    search,
    selectedBrand,
    selectedPowertrain,
    selectedPriceBand,
    selectedSegment,
    sortField,
    sortDir,
    groupByBrand,
    models.length,
  ]);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = models.filter((m) => {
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
      if (q) {
        const hay =
          `${m.brand} ${m.name} ${m.segment} ${m.powertrain} ${m.source ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortField === "priceMin") {
        const aUnpriced = a.priceMin <= 0;
        const bUnpriced = b.priceMin <= 0;
        if (aUnpriced !== bUnpriced) return aUnpriced ? 1 : -1;
        const cmp = a.priceMin - b.priceMin;
        return sortDir === "asc" ? cmp : -cmp;
      }
      const cmp = a[sortField].localeCompare(b[sortField], "id");
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [
    models,
    search,
    selectedBrand,
    selectedPowertrain,
    selectedPriceBand,
    selectedSegment,
    sortField,
    sortDir,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredModels.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;

  const visibleModels = useMemo(
    () =>
      groupByBrand
        ? filteredModels
        : filteredModels.slice(startIndex, startIndex + PAGE_SIZE),
    [groupByBrand, filteredModels, startIndex]
  );

  const paginationRange = useMemo(
    () => getPaginationRange(safePage, totalPages),
    [safePage, totalPages]
  );

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    tableTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const groupedModels = useMemo(() => {
    if (!groupByBrand) return null;
    const map = new Map<string, FlatModel[]>();
    for (const m of filteredModels) {
      const arr = map.get(m.brand) ?? [];
      arr.push(m);
      map.set(m.brand, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [filteredModels, groupByBrand]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const toggleGroupCollapse = (brand: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(brand)) next.delete(brand);
      else next.add(brand);
      return next;
    });
  };

  const renderSourceMeta = (m: FlatModel) => {
    const sourceBase = m.source ?? "OTR Jakarta";
    const hasNewsLink = Boolean(m.latestNewsUrl && m.latestNewsUrl !== "#");

    return (
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B7280]">
        <span className="text-[#9CA3AF]">{sourceBase}</span>
        {hasNewsLink && (
          <a
            href={m.latestNewsUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={m.latestNewsTitle ?? "Baca berita terkait"}
            className="inline-flex items-center gap-0.5 font-medium text-[#003F73] hover:text-[#0284C7] hover:underline"
          >
            <span>Berita{m.newsCount && m.newsCount > 1 ? ` (${m.newsCount})` : ""}</span>
            <ArrowUpRight className="h-3 w-3 shrink-0" />
          </a>
        )}
      </div>
    );
  };

  const renderModelStatusBadge = (m: FlatModel) => {
    if (m.isNewFromNews) {
      return (
        <span className="rounded bg-[#EBF4FB] px-1.5 py-0.5 text-[10px] font-semibold text-[#003F73]">
          Baru · News
        </span>
      );
    }
    if (m.priceStatus === "realtime") {
      return (
        <span className="rounded bg-[#E6F7EF] px-1.5 py-0.5 text-[10px] font-semibold text-[#168A5B]">
          Update News
        </span>
      );
    }
    return null;
  };

  const renderPriceCell = (m: FlatModel) => {
    if (m.priceMin <= 0 || m.priceStatus === "unannounced") {
      return (
        <span className="inline-flex items-center rounded-md bg-[#F3F4F6] px-2 py-0.5 text-[11.5px] font-medium text-[#6B7280]">
          Belum diumumkan
        </span>
      );
    }

    return (
      <div className="font-semibold text-[#111827]">
        {formatPriceRange(m.priceMin, m.priceMax)}
      </div>
    );
  };

  const renderRow = (m: FlatModel) => {
    const ptMeta = POWERTRAIN_META[m.powertrain];

    return (
      <tr
        key={m.id}
        className="border-b border-[#F1F5F9] transition-colors last:border-b-0 hover:bg-[#F8FAFC]"
      >
        <td className="py-3.5 pl-5 pr-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium text-[#111827]">{m.name}</span>
            {renderModelStatusBadge(m)}
          </div>
          {renderSourceMeta(m)}
        </td>
        <td className="py-3.5 pr-4">
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${getBrandAvatarClass(
                m.brand
              )}`}
            >
              {getBrandInitials(m.brand)}
            </span>
            <span className="text-[13px] text-[#374151]">{m.brand}</span>
          </div>
        </td>
        <td className="py-3.5 pr-4">
          <span
            className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-[11.5px] font-medium ${ptMeta.bgClass} ${ptMeta.textClass}`}
          >
            {ptMeta.label}
          </span>
        </td>
        <td className="py-3.5 pr-4 text-[13px] text-[#374151]">{m.segment}</td>
        <td className="py-3.5 pr-4">{renderPriceCell(m)}</td>
        <td className="py-3.5 pl-2 pr-5 text-right">
          <button
            type="button"
            onClick={() => onOpenModelDetail(m)}
            title={`Insight AI untuk ${m.brand} ${m.name}`}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-3 py-1.5 text-[11.5px] font-medium text-[#003F73] transition-colors hover:bg-[#DCEBF8]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            Insight AI
          </button>
        </td>
      </tr>
    );
  };

  const renderMobileCard = (m: FlatModel) => {
    const ptMeta = POWERTRAIN_META[m.powertrain];

    return (
      <div
        key={m.id}
        className="border-b border-[#F1F5F9] bg-white p-3.5 last:border-b-0"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-[14px] font-semibold text-[#111827]">
                {m.name}
              </span>
              {renderModelStatusBadge(m)}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#6B7280]">
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold ${getBrandAvatarClass(
                  m.brand
                )}`}
              >
                {getBrandInitials(m.brand)}
              </span>
              <span className="font-medium text-[#374151]">{m.brand}</span>
              <span>·</span>
              <span>{m.segment}</span>
              <span
                className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10.5px] font-medium ${ptMeta.bgClass} ${ptMeta.textClass}`}
              >
                {ptMeta.label}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenModelDetail(m)}
            title={`Insight AI untuk ${m.brand} ${m.name}`}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-2.5 py-1 text-[11px] font-medium text-[#003F73] transition-colors hover:bg-[#DCEBF8]"
          >
            <Sparkles className="h-3 w-3 shrink-0" />
            Insight AI
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[14px]">{renderPriceCell(m)}</div>
          {renderSourceMeta(m)}
        </div>
      </div>
    );
  };

  return (
    <section ref={tableTopRef} className="scroll-mt-4 space-y-3.5">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-[16px] font-semibold text-[#111827]">
            Daftar Tipe Kompetitor
          </h2>
          <span className="rounded-full bg-[#F3F4F6] px-2.5 py-0.5 text-[11.5px] font-medium text-[#4B5563]">
            {isLoadingInitial ? "Memuat..." : `${filteredModels.length} tipe`}
          </span>

          {newsSyncMeta && (
            <div className="inline-flex flex-wrap items-center gap-2">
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

      </div>

      {/* Streamlined Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Search Input */}
          <div className="relative flex w-full items-center sm:w-auto">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari tipe, merek, segmen..."
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white pl-3 pr-9 text-[13px] text-[#111827] placeholder-[#9CA3AF] shadow-[0_1px_2px_rgba(16,24,40,0.02)] focus:border-[#003F73] focus:outline-none sm:w-64 lg:w-72"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 text-[#9CA3AF] hover:text-[#4B5563]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <Search className="pointer-events-none absolute right-2.5 h-4 w-4 text-[#9CA3AF]" />
            )}
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* Filter Button */}
            <button
              type="button"
              onClick={() => setShowFilters((s) => !s)}
              className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors sm:flex-none ${
                showFilters || activeFilterCount > 0
                  ? "border-[#003F73] bg-[#EBF4FB] text-[#003F73]"
                  : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F9FAFB]"
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              Filter
              {activeFilterCount > 0 && (
                <span className="ml-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#003F73] px-1 text-[10px] font-semibold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {/* Group Toggle Button */}
            <button
              type="button"
              onClick={() => setGroupByBrand((g) => !g)}
              className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-[13px] font-medium transition-colors sm:flex-none ${
                groupByBrand
                  ? "border-[#003F73] bg-[#EBF4FB] text-[#003F73]"
                  : "border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F9FAFB]"
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              Kelompokan per Merek
            </button>

            {/* Summary Button beside Kelompokan per Merek */}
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

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[12.5px] font-medium text-[#003F73] hover:underline"
            >
              Reset filter
            </button>
          )}
        </div>
      </div>

      {/* Expandable Filter Controls */}
      {showFilters && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-[#6B7280]">
              Merek
            </label>
            <select
              value={selectedBrand}
              onChange={(e) => onSelectBrand(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[13px] text-[#111827] focus:border-[#003F73] focus:outline-none"
            >
              <option value="all">Semua Merek</option>
              {allBrands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-[#6B7280]">
              Powertrain
            </label>
            <select
              value={selectedPowertrain}
              onChange={(e) => onSelectPowertrain(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[13px] text-[#111827] focus:border-[#003F73] focus:outline-none"
            >
              <option value="all">Semua Powertrain</option>
              {(["EV", "ICE", "Hybrid", "PHEV"] as Powertrain[]).map((pt) => (
                <option key={pt} value={pt}>
                  {pt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-[#6B7280]">
              Rentang Harga
            </label>
            <select
              value={selectedPriceBand}
              onChange={(e) =>
                onSelectPriceBand(e.target.value as PriceBandKey | "all")
              }
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[13px] text-[#111827] focus:border-[#003F73] focus:outline-none"
            >
              <option value="all">Semua Rentang Harga</option>
              {PRICE_BANDS.map((band) => (
                <option key={band.key} value={band.key}>
                  {band.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] font-medium text-[#6B7280]">
              Segmen
            </label>
            <select
              value={selectedSegment}
              onChange={(e) => onSelectSegment(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[13px] text-[#111827] focus:border-[#003F73] focus:outline-none"
            >
              <option value="all">Semua Segmen</option>
              {allSegments.map((seg) => (
                <option key={seg} value={seg}>
                  {seg}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Clean White Table Card */}
      <div className="overflow-hidden rounded-xl border border-[#EAECF0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.03)]">
        {/* Mobile Card View (md:hidden) */}
        <div className="md:hidden">
          <div className="flex items-center justify-end gap-1.5 border-b border-[#EAECF0] bg-[#F9FAFB] px-3.5 py-2.5 text-[12px]">
            <span className="text-[11.5px] text-[#6B7280]">Urutkan:</span>
            <select
              value={`${sortField}:${sortDir}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split(":") as [
                  SortField,
                  SortDir,
                ];
                setSortField(f);
                setSortDir(d);
              }}
              aria-label="Urutkan tipe"
              className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-2 text-[12px] font-medium text-[#111827] focus:border-[#003F73] focus:outline-none"
            >
              <option value="priceMin:asc">Harga Termurah</option>
              <option value="priceMin:desc">Harga Termahal</option>
              <option value="name:asc">Nama A–Z</option>
              <option value="brand:asc">Merek A–Z</option>
            </select>
          </div>

          {isLoadingInitial ? (
            <div className="divide-y divide-[#F1F5F9]">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="animate-pulse space-y-2 p-3.5">
                  <div className="h-4 w-40 rounded bg-[#F3F4F6]" />
                  <div className="h-3.5 w-28 rounded bg-[#F3F4F6]" />
                  <div className="h-4 w-32 rounded bg-[#F3F4F6]" />
                </div>
              ))}
            </div>
          ) : filteredModels.length === 0 ? (
            <div className="px-4 py-10 text-center text-[13px] text-[#6B7280]">
              Tidak ada tipe yang cocok dengan filter saat ini.
            </div>
          ) : groupByBrand && groupedModels ? (
            groupedModels.map(([brand, items]) => {
              const isCollapsed = collapsedGroups.has(brand);
              return (
                <div
                  key={brand}
                  className="border-b border-[#EAECF0] last:border-b-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAECF0] bg-[#F8F9FC] px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapse(brand)}
                      className="flex items-center gap-1.5 text-left text-[13px] font-semibold text-[#111827]"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-[#6B7280]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#6B7280]" />
                      )}
                      <span>{brand}</span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#4B5563] ring-1 ring-[#E5E7EB]">
                        {items.length} · {formatGroupPriceSummary(items)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAnalyzeBrand(brand)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-[#003F73] hover:bg-[#EBF4FB]"
                    >
                      <Sparkles className="h-3 w-3" />
                      Analisis Merek
                    </button>
                  </div>
                  {!isCollapsed && items.map(renderMobileCard)}
                </div>
              );
            })
          ) : (
            visibleModels.map(renderMobileCard)
          )}
        </div>

        {/* Desktop Table View (hidden on mobile) */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[12px] font-medium text-[#4B5563]">
                <th className="py-3 pl-5 pr-4">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className="inline-flex items-center gap-1 hover:text-[#111827]"
                  >
                    Tipe
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 pr-4">
                  <button
                    type="button"
                    onClick={() => toggleSort("brand")}
                    className="inline-flex items-center gap-1 hover:text-[#111827]"
                  >
                    Merek
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 pr-4">
                  <button
                    type="button"
                    onClick={() => toggleSort("powertrain")}
                    className="inline-flex items-center gap-1 hover:text-[#111827]"
                  >
                    Powertrain
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 pr-4">
                  <button
                    type="button"
                    onClick={() => toggleSort("segment")}
                    className="inline-flex items-center gap-1 hover:text-[#111827]"
                  >
                    Segmen
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="py-3 pr-4">
                  <button
                    type="button"
                    onClick={() => toggleSort("priceMin")}
                    className="inline-flex items-center gap-1 hover:text-[#111827]"
                  >
                    Harga
                    <ArrowUpDown className="h-3 w-3 text-[#9CA3AF]" />
                  </button>
                </th>
                <th className="whitespace-nowrap py-3 pl-2 pr-5 text-right">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoadingInitial ? (
                [1, 2, 3, 4, 5].map((n) => (
                  <tr key={n} className="animate-pulse border-b border-[#F1F5F9]">
                    <td colSpan={6} className="px-5 py-4">
                      <div className="h-4 w-full rounded bg-[#F3F4F6]" />
                    </td>
                  </tr>
                ))
              ) : filteredModels.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-12 text-center text-[13px] text-[#6B7280]"
                  >
                    Tidak ada tipe yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : groupByBrand && groupedModels ? (
                groupedModels.map(([brand, items]) => {
                  const isCollapsed = collapsedGroups.has(brand);
                  return (
                    <GroupRows
                      key={brand}
                      brand={brand}
                      items={items}
                      isCollapsed={isCollapsed}
                      onToggle={() => toggleGroupCollapse(brand)}
                      onAnalyzeBrand={onAnalyzeBrand}
                      renderRow={renderRow}
                    />
                  );
                })
              ) : (
                visibleModels.map(renderRow)
              )}
            </tbody>
          </table>
        </div>

        {/* Numbered Pagination Footer (10 model per halaman saat mode datar) */}
        {!isLoadingInitial && !groupByBrand && filteredModels.length > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-[#EAECF0] bg-[#F8FAFC] px-4 py-3 sm:flex-row">
            <span className="text-[12px] text-[#6B7280]">
              Menampilkan{" "}
              <strong className="font-semibold text-[#111827]">
                {startIndex + 1}–
                {Math.min(startIndex + PAGE_SIZE, filteredModels.length)}
              </strong>{" "}
              dari{" "}
              <strong className="font-semibold text-[#111827]">
                {filteredModels.length}
              </strong>{" "}
              tipe
            </span>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-1">
                <button
                  type="button"
                  onClick={() => handlePageChange(safePage - 1)}
                  disabled={safePage <= 1}
                  aria-label="Halaman tipe sebelumnya"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[12px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sebelumnya</span>
                </button>

                {paginationRange.map((entry, idx) =>
                  entry === "ellipsis" ? (
                    <span
                      key={`ellipsis-${idx}`}
                      className="px-1.5 text-[12px] text-[#9CA3AF]"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={entry}
                      type="button"
                      onClick={() => handlePageChange(entry)}
                      aria-current={entry === safePage ? "page" : undefined}
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2.5 text-[12px] font-medium transition-colors ${
                        entry === safePage
                          ? "bg-[#003F73] text-white shadow-2xs"
                          : "border border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F9FAFB]"
                      }`}
                    >
                      {entry}
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => handlePageChange(safePage + 1)}
                  disabled={safePage >= totalPages}
                  aria-label="Halaman tipe berikutnya"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[12px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="hidden sm:inline">Berikutnya</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function GroupRows({
  brand,
  items,
  isCollapsed,
  onToggle,
  onAnalyzeBrand,
  renderRow,
}: {
  brand: string;
  items: FlatModel[];
  isCollapsed: boolean;
  onToggle: () => void;
  onAnalyzeBrand: (brand: string) => void;
  renderRow: (m: FlatModel) => React.ReactNode;
}) {
  return (
    <>
      <tr className="border-b border-[#EAECF0] bg-[#F8F9FC]">
        <td colSpan={6} className="px-5 py-2.5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onToggle}
              className="flex items-center gap-2 text-left text-[13px] font-semibold text-[#111827]"
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4 text-[#6B7280]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#6B7280]" />
              )}
              <span>{brand}</span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#4B5563] ring-1 ring-[#E5E7EB]">
                {items.length} tipe · {formatGroupPriceSummary(items)}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onAnalyzeBrand(brand)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-[#003F73] hover:bg-[#EBF4FB]"
            >
              <Sparkles className="h-3 w-3" />
              Analisis Merek
            </button>
          </div>
        </td>
      </tr>
      {!isCollapsed && items.map(renderRow)}
    </>
  );
}
