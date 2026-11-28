"use client";

import {
  Info,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  computeHotSegments,
  computeKpis,
  filterCompetitorsByScope,
  flattenModels,
  formatDateID,
  getLatestSnapshotDate,
  getPriceBand,
  getSegmentList,
  POWERTRAIN_META,
  PRICE_BANDS,
  SEGMENT_COLORS,
} from "@/lib/analytics";
import {
  buildSalesBattlecardTemplate,
  buildWeeklyDigestSummary,
} from "@/lib/digest";
import {
  buildMergedDashboardData,
  isIsoWithinDateRange,
  toJakartaYmd,
} from "@/lib/realtimeModels";
import type {
  BattlecardResponse,
  BrandIntelResponse,
  CompetitorBrand,
  FlatModel,
  InsightFilterScope,
  InsightResponse,
  LiveNewsResponse,
  Powertrain,
  WeeklyDigestResponse,
} from "@/lib/types";
import { AiInsightSection } from "./AiInsightSection";
import { AskDataSection } from "./AskDataSection";
import { BrandFilterPopover } from "./BrandFilterPopover";
import { ChartsSection } from "./ChartsSection";
import {
  type DateRangePreset,
  DateRangePicker,
} from "./DateRangePicker";
import { DonutStatusCard, type DonutSlice } from "./DonutStatusCard";
import { HotSegmentsSection } from "./HotSegmentsSection";
import { LiveNewsSection } from "./LiveNewsSection";
import { PriceComparisonTable } from "./PriceComparisonTable";
import { SalesBattlecardModal } from "./SalesBattlecardModal";
import { type NavTab, SidebarNav } from "./SidebarNav";
import { WeeklyDigestModal } from "./WeeklyDigestModal";

interface DashboardClientProps {
  brands: CompetitorBrand[];
}

function formatLiveDateTimeWib(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "-";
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

export function DashboardClient({ brands }: DashboardClientProps) {
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [globalBrand, setGlobalBrand] = useState<string>("all");
  const [selectedPowertrain, setSelectedPowertrain] = useState<string>("all");
  const [selectedPriceBand, setSelectedPriceBand] = useState<string>("all");
  const [selectedSegment, setSelectedSegment] = useState<string>("all");
  const [datePreset, setDatePreset] = useState<DateRangePreset>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");

  // AI Insight state
  const [insightData, setInsightData] = useState<InsightResponse | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [lastInsightScopeKey, setLastInsightScopeKey] = useState<string | null>(null);

  // Brand Intel Modal state
  const [brandIntelCache, setBrandIntelCache] = useState<
    Record<string, BrandIntelResponse>
  >({});
  const [modalBrand, setModalBrand] = useState<string | null>(null);
  const [modalLoading, setModalLoading] = useState(false);

  // Sales Battlecard / Insight AI Modal state
  const [battlecardModel, setBattlecardModel] = useState<FlatModel | null>(null);
  const [battlecardCache, setBattlecardCache] = useState<
    Record<string, BattlecardResponse>
  >({});
  const [battlecardLoading, setBattlecardLoading] = useState(false);

  // Weekly Executive Digest Modal state
  const [showDigestModal, setShowDigestModal] = useState(false);
  const [digestAiOverride, setDigestAiOverride] = useState<{
    key: string;
    data: WeeklyDigestResponse;
  } | null>(null);
  const [digestLoading, setDigestLoading] = useState(false);

  // Live news counter for sidebar badge & real-time Dashboard model table
  const [liveNewsCount, setLiveNewsCount] = useState<number | null>(null);
  const [realtimeNews, setRealtimeNews] = useState<LiveNewsResponse | null>(null);
  const [seenNewsIds, setSeenNewsIds] = useState<Set<string> | null>(null);
  const [realtimeNewsLoading, setRealtimeNewsLoading] = useState(true);
  const [realtimeNewsRefreshing, setRealtimeNewsRefreshing] = useState(false);
  const [clientNowIso, setClientNowIso] = useState<string | null>(null);

  const loadRealtimeNews = useCallback(
    async (forceRefresh = false, silent = false) => {
      if (silent || forceRefresh) {
        setRealtimeNewsRefreshing(true);
      } else {
        setRealtimeNewsLoading(true);
      }
      try {
        const res = await fetch(
          forceRefresh ? "/api/news?refresh=1" : "/api/news",
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as LiveNewsResponse;
        setRealtimeNews(data);
        setLiveNewsCount(data.items.length);
      } catch {
        // Non-fatal: keep existing table data on transient error
      } finally {
        setRealtimeNewsLoading(false);
        setRealtimeNewsRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    setClientNowIso(new Date().toISOString());
    void loadRealtimeNews(false, false);
    const id = window.setInterval(() => {
      void loadRealtimeNews(false, true);
    }, 60 * 1000);
    return () => window.clearInterval(id);
  }, [loadRealtimeNews]);

  const isDateFiltered = Boolean(dateFrom || dateTo);
  const todayYmd = useMemo(
    () =>
      toJakartaYmd(realtimeNews?.fetchedAt ?? clientNowIso ?? "") || "2026-11-27",
    [realtimeNews?.fetchedAt, clientNowIso]
  );

  const handleApplyDateRange = (next: {
    preset: DateRangePreset;
    dateFrom: string;
    dateTo: string;
  }) => {
    setDatePreset(next.preset);
    setDateFrom(next.dateFrom);
    setDateTo(next.dateTo);
  };

  const snapshotDate = useMemo(
    () =>
      toJakartaYmd(realtimeNews?.fetchedAt ?? clientNowIso ?? "") ||
      getLatestSnapshotDate(brands),
    [realtimeNews?.fetchedAt, clientNowIso, brands]
  );
  const allBrandsList = useMemo(
    () => brands.filter((b) => b.models.length > 0).map((b) => b.brand),
    [brands]
  );

  const dateFilteredNewsItems = useMemo(() => {
    const items = realtimeNews?.items ?? [];
    if (!isDateFiltered) return items;
    return items.filter((item) =>
      isIsoWithinDateRange(item.publishedAt, dateFrom, dateTo)
    );
  }, [realtimeNews, isDateFiltered, dateFrom, dateTo]);

  const SEEN_NEWS_STORAGE_KEY = "cti_seen_news_ids_v1";

  // Hydrate persisted seen news IDs from localStorage on client mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SEEN_NEWS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setSeenNewsIds(
          new Set(parsed.filter((v): v is string => typeof v === "string"))
        );
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  // Persist seen news IDs whenever updated
  useEffect(() => {
    if (!seenNewsIds) return;
    try {
      const capped = Array.from(seenNewsIds).slice(-600);
      window.localStorage.setItem(SEEN_NEWS_STORAGE_KEY, JSON.stringify(capped));
    } catch {
      // Ignore quota/storage errors
    }
  }, [seenNewsIds]);

  // Mark all current news IDs as seen whenever Live News tab is open
  useEffect(() => {
    if (activeTab !== "launches" || !realtimeNews) return;
    setSeenNewsIds((prev) => {
      let changed = prev === null;
      const next = new Set(prev ?? []);
      for (const item of realtimeNews.items) {
        if (!next.has(item.id)) {
          next.add(item.id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeTab, realtimeNews]);

  const unreadNewsCount = useMemo(() => {
    if (activeTab === "launches") return 0;
    const pool = isDateFiltered
      ? dateFilteredNewsItems
      : (realtimeNews?.items ?? []);
    if (!realtimeNews) return liveNewsCount ?? 0;
    if (seenNewsIds === null) return pool.length;
    let count = 0;
    for (const item of pool) {
      if (!seenNewsIds.has(item.id)) count += 1;
    }
    return count;
  }, [activeTab, isDateFiltered, dateFilteredNewsItems, realtimeNews, liveNewsCount, seenNewsIds]);

  const { mergedBrands: activeBrandsSource, mergedModels: realtimeModels } =
    useMemo(
      () =>
        buildMergedDashboardData(
          brands,
          realtimeNews?.items ?? [],
          dateFrom,
          dateTo
        ),
      [brands, realtimeNews, dateFrom, dateTo]
    );

  // Scoped brands respecting ALL global filters (brand, powertrain, priceBand, segment) consistently
  const scopedBrands = useMemo(
    () =>
      activeBrandsSource
        .filter((b) => globalBrand === "all" || b.brand === globalBrand)
        .map((b) => ({
          ...b,
          models: b.models.filter((m) => {
            if (selectedPowertrain !== "all" && m.powertrain !== selectedPowertrain) {
              return false;
            }
            if (selectedPriceBand !== "all" && getPriceBand(m.priceMin) !== selectedPriceBand) {
              return false;
            }
            if (selectedSegment !== "all") {
              if (selectedSegment === "Lainnya") {
                if (["SUV", "MPV", "Hatchback", "City Car"].includes(m.segment)) {
                  return false;
                }
              } else if (m.segment !== selectedSegment) {
                return false;
              }
            }
            return true;
          }),
        })),
    [
      activeBrandsSource,
      globalBrand,
      selectedPowertrain,
      selectedPriceBand,
      selectedSegment,
    ]
  );

  const allModels = useMemo(
    () => flattenModels(activeBrandsSource),
    [activeBrandsSource]
  );
  const scopedModels = useMemo(
    () => flattenModels(scopedBrands),
    [scopedBrands]
  );

  const realtimeBrandsList = useMemo(
    () =>
      Array.from(new Set(realtimeModels.map((m) => m.brand))).sort((a, b) =>
        a.localeCompare(b, "id")
      ),
    [realtimeModels]
  );
  const realtimeSegments = useMemo(
    () => getSegmentList(realtimeModels),
    [realtimeModels]
  );

  const kpis = useMemo(() => computeKpis(scopedBrands), [scopedBrands]);
  const globalKpis = useMemo(
    () => computeKpis(activeBrandsSource),
    [activeBrandsSource]
  );
  const hotSegments = useMemo(
    () => computeHotSegments(scopedModels),
    [scopedModels]
  );
  const allSegments = useMemo(() => getSegmentList(allModels), [allModels]);

  // Donut 1: Komposisi Powertrain
  const powertrainSlices: DonutSlice[] = useMemo(
    () =>
      (["EV", "ICE", "Hybrid", "PHEV"] as Powertrain[]).map((pt) => ({
        key: pt,
        label: pt,
        value: kpis.powertrainCounts[pt],
        color: POWERTRAIN_META[pt].color,
      })),
    [kpis]
  );

  // Donut 2: Distribusi Rentang Harga
  const priceBandSlices: DonutSlice[] = useMemo(
    () =>
      PRICE_BANDS.map((band) => ({
        key: band.key,
        label: band.label,
        value: kpis.priceBandCounts[band.key],
        color: band.color,
      })),
    [kpis]
  );

  // Donut 3: Distribusi Segmen
  const segmentSlices: DonutSlice[] = useMemo(() => {
    const mainSegs = ["SUV", "MPV", "Hatchback", "City Car"];
    const mainSlices: DonutSlice[] = mainSegs.map((seg) => ({
      key: seg,
      label: seg,
      value: kpis.segmentCounts[seg] ?? 0,
      color: SEGMENT_COLORS[seg] ?? "#94A3B8",
    }));
    const otherCount = Object.entries(kpis.segmentCounts)
      .filter(([seg]) => !mainSegs.includes(seg))
      .reduce((sum, [, c]) => sum + c, 0);

    if (otherCount > 0) {
      mainSlices.push({
        key: "Lainnya",
        label: "Lainnya",
        value: otherCount,
        color: SEGMENT_COLORS.Lainnya,
      });
    }
    return mainSlices;
  }, [kpis]);

  const activeInsightScope: InsightFilterScope = useMemo(
    () => ({
      brand: globalBrand,
      powertrain: selectedPowertrain,
      priceBand: selectedPriceBand,
      segment: selectedSegment,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      modelIds: [],
    }),
    [
      globalBrand,
      selectedPowertrain,
      selectedPriceBand,
      selectedSegment,
      dateFrom,
      dateTo,
    ]
  );

  const scopePreview = useMemo(() => {
    const source = isDateFiltered
      ? activeBrandsSource.filter((b) => b.models.length > 0)
      : activeBrandsSource;
    return filterCompetitorsByScope(source, activeInsightScope);
  }, [activeBrandsSource, activeInsightScope, isDateFiltered]);

  const activeScopeKey = useMemo(
    () => JSON.stringify(activeInsightScope),
    [activeInsightScope]
  );

  const isStaleForScope = Boolean(
    insightData?.configured &&
      lastInsightScopeKey &&
      lastInsightScopeKey !== activeScopeKey
  );

  const resetFilters = () => {
    setGlobalBrand("all");
    setSelectedPowertrain("all");
    setSelectedPriceBand("all");
    setSelectedSegment("all");
    setDatePreset("all");
    setDateFrom("");
    setDateTo("");
  };

  const handleGenerateInsight = async () => {
    const forceRefresh = Boolean(insightData?.configured);
    setInsightLoading(true);
    const scopeKeySnapshot = activeScopeKey;
    try {
      const res = await fetch("/api/insight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...activeInsightScope,
          forceRefresh,
        }),
      });
      const data = (await res.json()) as InsightResponse;
      setInsightData(data);
      if (data.configured) {
        setLastInsightScopeKey(scopeKeySnapshot);
      }
    } catch {
      setInsightData({
        configured: false,
        snapshotDate,
        message: "Gagal menghubungi endpoint /api/insight.",
      });
    } finally {
      setInsightLoading(false);
    }
  };

  const getBrandIntelCacheKey = useCallback(
    (brandName: string) => `${brandName}|${dateFrom}|${dateTo}`,
    [dateFrom, dateTo]
  );

  const handleAnalyzeBrandModal = async (brandName: string) => {
    setModalBrand(brandName);
    const cacheKey = getBrandIntelCacheKey(brandName);
    if (brandIntelCache[cacheKey]?.configured) return;

    const brandNewsTitles = dateFilteredNewsItems
      .filter((item) =>
        item.brands.some((b) => b.toLowerCase() === brandName.toLowerCase())
      )
      .slice(0, 3)
      .map((item) => item.title);

    setModalLoading(true);
    try {
      const res = await fetch("/api/brand-intel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brand: brandName,
          dateFrom,
          dateTo,
          newsTitles: brandNewsTitles,
        }),
      });
      const data = (await res.json()) as BrandIntelResponse;
      setBrandIntelCache((prev) => ({ ...prev, [cacheKey]: data }));
    } catch {
      setBrandIntelCache((prev) => ({
        ...prev,
        [cacheKey]: {
          configured: false,
          brand: brandName,
          snapshotDate,
          message: "Gagal menghubungi server analisis merek.",
        },
      }));
    } finally {
      setModalLoading(false);
    }
  };

  const getBattlecardCacheKey = useCallback(
    (model: FlatModel) =>
      `${model.id}|Nasional|${model.priceMin}|${model.priceMax}`,
    []
  );

  const handleOpenBattlecard = async (
    model: FlatModel,
    forceAi = false
  ) => {
    const key = getBattlecardCacheKey(model);
    const pricedSegmentPeers = realtimeModels.filter(
      (m) => m.segment === model.segment && m.id !== model.id && m.priceMin > 0
    );
    const peers = (
      model.priceMin > 0
        ? [...pricedSegmentPeers].sort(
            (a, b) =>
              Math.abs(a.priceMin - model.priceMin) -
              Math.abs(b.priceMin - model.priceMin)
          )
        : [...pricedSegmentPeers].sort((a, b) => a.priceMin - b.priceMin)
    ).slice(0, 6);
    const segmentCheapestModel =
      realtimeModels
        .filter((m) => m.segment === model.segment && m.priceMin > 0)
        .sort((a, b) => a.priceMin - b.priceMin)[0] ?? null;

    if (!battlecardCache[key]) {
      const templateCard = buildSalesBattlecardTemplate(
        model,
        "Nasional",
        0,
        peers,
        segmentCheapestModel
      );
      setBattlecardCache((prev) => ({
        ...prev,
        [key]: {
          configured: false,
          sourceMode: "template",
          brand: model.brand,
          model: model.name,
          regionLabel: "Nasional",
          otrOffsetJuta: 0,
          snapshotDate,
          battlecard: templateCard,
        },
      }));
    }

    setBattlecardModel(model);
    if (!forceAi) return;

    setBattlecardLoading(true);
    try {
      const res = await fetch("/api/battlecard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          peers,
          regionLabel: "Nasional",
          otrOffsetJuta: 0,
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as BattlecardResponse;
      setBattlecardCache((prev) => ({ ...prev, [key]: data }));
    } catch {
      // Keep template battlecard active on transient error
    } finally {
      setBattlecardLoading(false);
    }
  };

  const digestModels = useMemo(
    () =>
      globalBrand === "all"
        ? realtimeModels
        : realtimeModels.filter((m) => m.brand === globalBrand),
    [realtimeModels, globalBrand]
  );

  const digestScopeKey = useMemo(
    () =>
      `${globalBrand}|${dateFrom}|${dateTo}|Nasional|${digestModels.length}|${dateFilteredNewsItems.length}|${digestModels.filter((m) => m.priceStatus === "realtime").length}`,
    [
      globalBrand,
      dateFrom,
      dateTo,
      digestModels,
      dateFilteredNewsItems.length,
    ]
  );

  const activeDigestResponse: WeeklyDigestResponse = useMemo(() => {
    if (digestAiOverride && digestAiOverride.key === digestScopeKey) {
      return digestAiOverride.data;
    }
    const base = buildWeeklyDigestSummary({
      models: digestModels,
      newsItems: dateFilteredNewsItems,
      regionLabel: "Nasional",
      otrOffsetJuta: 0,
      dateFrom,
      dateTo,
    });
    return {
      configured: false,
      sourceMode: "template",
      digest: base,
    };
  }, [
    digestAiOverride,
    digestScopeKey,
    digestModels,
    dateFilteredNewsItems,
    dateFrom,
    dateTo,
  ]);

  const handleEnhanceDigestAi = async () => {
    setDigestLoading(true);
    try {
      const res = await fetch("/api/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          models: digestModels,
          newsItems: dateFilteredNewsItems,
          regionLabel: "Nasional",
          otrOffsetJuta: 0,
          dateFrom,
          dateTo,
          enhanceWithAi: true,
        }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as WeeklyDigestResponse;
      setDigestAiOverride({ key: digestScopeKey, data });
    } catch {
      // Keep template digest active
    } finally {
      setDigestLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#F6F8FB] lg:flex-row">
      <SidebarNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        launchBadgeCount={unreadNewsCount}
      />

      <div className="flex min-w-0 flex-1 flex-col pb-12">
        <main className="w-full flex-1 space-y-5 px-3 pt-4 sm:space-y-6 sm:px-6 sm:pt-6 lg:px-8">
          {/* Page Header Row (Single Clean Control Strip) */}
          <div className="space-y-2.5">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between xl:gap-4">
              <div className="min-w-0 xl:flex-1">
                <h1 className="text-[19px] font-semibold tracking-tight text-[#003F73] sm:text-[22px]">
                  {activeTab === "dashboard" && "Dashboard"}
                  {activeTab === "launches" && "Live News Kompetitor"}
                  {activeTab === "analysis" && "Analisis Pasar"}
                  {activeTab === "ai" && "Tanya AI"}
                </h1>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] leading-relaxed text-[#6B7280] sm:text-[12px]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                    <span>Update live:</span>
                    <strong className="font-medium text-[#374151]">
                      {(realtimeNews?.fetchedAt ?? clientNowIso)
                        ? formatLiveDateTimeWib(
                            (realtimeNews?.fetchedAt ?? clientNowIso) as string
                          )
                        : formatDateID(snapshotDate)}
                    </strong>
                  </span>
                  {activeTab === "launches" ? (
                    <span>
                      · Sumber:{" "}
                      {realtimeNews?.activeSources.length
                        ? realtimeNews.activeSources.join(", ")
                        : "CNN Indonesia, Liputan6, iNews, Antara News, Republika"}
                    </span>
                  ) : (
                    <span>
                      · Moladin, Oto.com, Otomotifnet, Fortune IDN
                      {realtimeNews?.activeSources.length
                        ? ` + ${realtimeNews.activeSources.length} media realtime`
                        : ""}
                    </span>
                  )}
                </p>
              </div>

              {activeTab !== "ai" && (
                <div className="flex w-full flex-wrap items-center gap-2.5 xl:w-auto xl:shrink-0 xl:flex-nowrap xl:justify-end">
                  <DateRangePicker
                    preset={datePreset}
                    dateFrom={dateFrom}
                    dateTo={dateTo}
                    todayYmd={todayYmd}
                    onApply={handleApplyDateRange}
                  />

                  <BrandFilterPopover
                    brands={activeBrandsSource.filter((b) => b.models.length > 0)}
                    totalBrandsCount={globalKpis.pricedBrandCount}
                    selectedBrand={globalBrand}
                    onSelectBrand={setGlobalBrand}
                  />
                </div>
              )}
            </div>
          </div>

        {/* DASHBOARD VIEW (3-Donut -> Main Table -> Collapsible Charts) */}
        {activeTab === "dashboard" && (
          <>
            {/* Row 1: 3 Donut Status Cards */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <DonutStatusCard
                title="Komposisi Powertrain"
                total={kpis.totalModels}
                slices={powertrainSlices}
                activeKey={selectedPowertrain}
                onSelectSlice={(key) => setSelectedPowertrain(key)}
              />
              <DonutStatusCard
                title="Distribusi Rentang Harga"
                total={kpis.totalModels}
                slices={priceBandSlices}
                activeKey={selectedPriceBand}
                onSelectSlice={(key) => setSelectedPriceBand(key)}
              />
              <DonutStatusCard
                title="Distribusi Segmen"
                total={kpis.totalModels}
                slices={segmentSlices}
                activeKey={selectedSegment}
                onSelectSlice={(key) => setSelectedSegment(key)}
              />
            </div>

            {/* Row 2: Main Searchable/Sortable/Groupable Price Comparison Table */}
            <PriceComparisonTable
              models={realtimeModels}
              allBrands={realtimeBrandsList}
              allSegments={realtimeSegments}
              selectedBrand={globalBrand}
              onSelectBrand={setGlobalBrand}
              selectedPowertrain={selectedPowertrain}
              onSelectPowertrain={setSelectedPowertrain}
              selectedPriceBand={selectedPriceBand}
              onSelectPriceBand={setSelectedPriceBand}
              selectedSegment={selectedSegment}
              onSelectSegment={setSelectedSegment}
              onResetFilters={resetFilters}
              onOpenModelDetail={(model) => void handleOpenBattlecard(model)}
              onAnalyzeBrand={handleAnalyzeBrandModal}
              onOpenSummary={() => setShowDigestModal(true)}
              newsSyncMeta={{
                loading: realtimeNewsLoading,
                refreshing: realtimeNewsRefreshing,
                fetchedAt: realtimeNews?.fetchedAt ?? null,
                totalNews: dateFilteredNewsItems.length,
                liveNews: dateFilteredNewsItems.length,
                onRefresh: () => void loadRealtimeNews(true, false),
              }}
            />

            {/* Row 3: Charts & Hot Segments (Always visible directly on Dashboard) */}
            <section id="charts-panel" className="space-y-6 pt-1">
              <div className="space-y-0.5">
                <h2 className="text-[16px] font-semibold text-[#003F73]">
                  Grafik Pasar &amp; Segmen Paling Panas
                </h2>
                <p className="text-[12px] text-[#64748B]">
                  Sebaran harga per kelas, komposisi powertrain tiap merek, dan zona persaingan terpadat
                </p>
              </div>
              <ChartsSection
                brands={scopedBrands}
                models={scopedModels}
              />
              <HotSegmentsSection segments={hotSegments} />
            </section>
          </>
        )}

        {/* FOCUSED TAB VIEWS */}

        {activeTab === "launches" && (
          <LiveNewsSection
            selectedBrand={globalBrand}
            dateFrom={dateFrom}
            dateTo={dateTo}
            externalNewsData={realtimeNews}
            onNewsCountChange={setLiveNewsCount}
            onNewsSynced={setRealtimeNews}
          />
        )}

        {activeTab === "analysis" && (
          <AiInsightSection
            snapshotDate={snapshotDate}
            fetchedAt={realtimeNews?.fetchedAt ?? clientNowIso}
            newsCount={dateFilteredNewsItems.length}
            insightData={insightData}
            loading={insightLoading}
            onGenerate={handleGenerateInsight}
            activeScopeLabel={
              isDateFiltered
                ? `${scopePreview.scopeLabel} (${dateFrom || "..."} s.d. ${dateTo || "..."})`
                : scopePreview.scopeLabel
            }
            activeModelCount={scopePreview.matchedModels.length}
            activeBrandCount={
              scopePreview.filteredBrands.filter((b) => b.models.length > 0).length
            }
            isFiltered={scopePreview.isFiltered || isDateFiltered}
            onResetScope={resetFilters}
            isStaleForScope={isStaleForScope}
          />
        )}

        {activeTab === "ai" && (
          <AskDataSection
            snapshotDate={snapshotDate}
            fetchedAt={realtimeNews?.fetchedAt ?? null}
            newsCount={realtimeNews?.items.length ?? liveNewsCount ?? 0}
          />
        )}
        </main>
      </div>

      {/* Brand Intel Quick Modal (Triggered from group header) */}
      {modalBrand && (() => {
        const activeBrandIntel =
          brandIntelCache[getBrandIntelCacheKey(modalBrand)] ?? null;
        return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[1px]"
          onClick={() => setModalBrand(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[#EAECF0] bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#F1F5F9] pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EBF4FB] text-[#003F73]">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold text-[#111827]">
                    Kartu Intelijen Merek — {modalBrand}
                  </h3>
                  <p className="text-[11.5px] text-[#6B7280]">
                    Analisis AI berbasis data realtime per {snapshotDate}
                    {isDateFiltered
                      ? ` (${dateFrom || "..."} s.d. ${dateTo || "..."})`
                      : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalBrand(null)}
                className="rounded-lg p-1 text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#374151]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalLoading ? (
              <div className="space-y-3.5 py-4" role="status" aria-live="polite">
                <div className="flex items-center gap-2.5 rounded-lg border border-[#BFD9EF] bg-[#F4F9FD] px-3.5 py-2.5">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#003F73]" />
                  <div>
                    <p className="text-[12.5px] font-semibold text-[#003F73]">
                      Menyusun analisis cepat portofolio {modalBrand}...
                    </p>
                    <p className="text-[11px] text-[#64748B]">
                      Memproses ringkasan agregat tipe, powertrain, segmen, dan rentang harga
                    </p>
                  </div>
                </div>
                <div className="animate-pulse space-y-2.5">
                  <div className="h-9 rounded-lg bg-[#F1F5F9]" />
                  <div className="h-14 rounded-lg bg-[#F8FAFC]" />
                  <div className="h-14 rounded-lg bg-[#F8FAFC]" />
                  <div className="h-14 rounded-lg bg-[#F8FAFC]" />
                </div>
              </div>
            ) : activeBrandIntel?.configured && activeBrandIntel.intel ? (
              <div className="space-y-3 text-[13px]">
                <div className="flex items-center justify-between rounded-lg bg-[#F9FAFB] px-3 py-2">
                  <span className="text-[12px] text-[#6B7280]">
                    Tingkat Ancaman bagi Lini Suzuki
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#EBF4FB] px-2.5 py-0.5 text-[12px] font-semibold text-[#003F73]">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {activeBrandIntel.intel.tingkatAncaman}
                  </span>
                </div>
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    Strategi Harga
                  </div>
                  <p className="mt-0.5 text-[#374151]">
                    {activeBrandIntel.intel.strategiHarga}
                  </p>
                </div>
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    Segmen Sasaran
                  </div>
                  <p className="mt-0.5 text-[#374151]">
                    {activeBrandIntel.intel.segmenSasaran}
                  </p>
                </div>
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    Kekuatan Utama
                  </div>
                  <p className="mt-0.5 text-[#374151]">
                    {activeBrandIntel.intel.kekuatanUtama}
                  </p>
                </div>
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    Alasan Ancaman
                  </div>
                  <p className="mt-0.5 text-[#374151]">
                    {activeBrandIntel.intel.alasanAncaman}
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-[12.5px] text-[#B45309]">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                  <span>
                    {activeBrandIntel?.message ||
                      "Fitur AI belum aktif — isi LLM_API_KEY di .env.local"}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Unified Single-Page Model Detail & Sales Battlecard Modal */}
      <SalesBattlecardModal
        model={battlecardModel}
        data={
          battlecardModel
            ? battlecardCache[getBattlecardCacheKey(battlecardModel)] ?? null
            : null
        }
        loading={battlecardLoading}
        onClose={() => setBattlecardModel(null)}
        onRetryAi={
          battlecardModel
            ? () => void handleOpenBattlecard(battlecardModel, true)
            : undefined
        }
      />

      {/* Weekly Executive Digest Modal */}
      <WeeklyDigestModal
        open={showDigestModal}
        data={activeDigestResponse}
        loading={digestLoading}
        onClose={() => setShowDigestModal(false)}
        onEnhanceAi={() => void handleEnhanceDigestAi()}
      />
    </div>
  );
}
