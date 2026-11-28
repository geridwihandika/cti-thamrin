"use client";

import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Flame,
  Info,
  Loader2,
  MessageSquareText,
  Newspaper,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { copyTextToClipboard } from "@/lib/digest";
import { isIsoWithinDateRange } from "@/lib/realtimeModels";
import type {
  LiveNewsItem,
  LiveNewsResponse,
  NewsBriefResponse,
  NewsCategory,
  NewsItemAnalysisResponse,
} from "@/lib/types";

interface LiveNewsSectionProps {
  selectedBrand: string;
  dateFrom?: string;
  dateTo?: string;
  externalNewsData?: LiveNewsResponse | null;
  onNewsCountChange?: (count: number) => void;
  onNewsSynced?: (data: LiveNewsResponse) => void;
}

const PAGE_SIZE = 5;
const AUTO_REFRESH_SECONDS = 60;
const FALLBACK_IMAGE_URL = "/thamrin-logo.jpg";

const CATEGORY_ORDER: NewsCategory[] = [
  "Launching",
  "Harga & Promo",
  "Strategi & Dealer",
  "Rumor & Bocoran",
  "Lainnya",
];

const CATEGORY_STYLE: Record<NewsCategory, string> = {
  Launching: "bg-[#E6F7F5] text-[#0F766E]",
  "Harga & Promo": "bg-[#FFF4E5] text-[#C67414]",
  "Strategi & Dealer": "bg-[#EBF4FB] text-[#003F73]",
  "Rumor & Bocoran": "bg-[#FEF2F2] text-[#C8102E]",
  Lainnya: "bg-[#F1F5F9] text-[#475569]",
};

function formatRelativeTimeID(isoDate: string): string {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return isoDate;
  const diffMs = Date.now() - ts;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Baru saja";
  if (diffMin < 60) return `${diffMin} menit lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} hari lalu`;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(ts));
}

function formatWibTime(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "-";
  return `${new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d)} WIB`;
}

function formatWibTimeWithSeconds(isoDate: string): string {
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

function formatAbsoluteDateID(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  const formatted = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
  return `${formatted} WIB`;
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

export function LiveNewsSection({
  selectedBrand,
  dateFrom,
  dateTo,
  externalNewsData,
  onNewsCountChange,
  onNewsSynced,
}: LiveNewsSectionProps) {
  const [newsData, setNewsData] = useState<LiveNewsResponse | null>(
    externalNewsData ?? null
  );
  const [loading, setLoading] = useState(!externalNewsData);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Filters & navigation state
  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<NewsCategory | "all">(
    "all"
  );
  const [highImpactOnly, setHighImpactOnly] = useState(false);
  const [localBrandFilter, setLocalBrandFilter] = useState<string>("all");

  // Real-time auto-refresh state
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [countdown, setCountdown] = useState(AUTO_REFRESH_SECONDS);
  const [refreshStatus, setRefreshStatus] = useState<string | null>(null);

  // AI News Briefing state
  const [briefData, setBriefData] = useState<NewsBriefResponse | null>(null);
  const [briefLoading, setBriefLoading] = useState(false);

  // Per-item News AI Analysis Modal state
  const [selectedNewsItem, setSelectedNewsItem] = useState<LiveNewsItem | null>(
    null
  );
  const [itemAnalysisCache, setItemAnalysisCache] = useState<
    Record<string, NewsItemAnalysisResponse>
  >({});
  const [itemAnalysisLoading, setItemAnalysisLoading] = useState(false);
  const [copiedSalesPoint, setCopiedSalesPoint] = useState(false);
  const newsModalRef = useRef<HTMLDivElement | null>(null);

  // Track failed image URLs so broken CDN photos fall back cleanly
  const [failedImgUrls, setFailedImgUrls] = useState<Set<string>>(new Set());

  const seenIdsRef = useRef<Set<string>>(new Set());
  const feedTopRef = useRef<HTMLDivElement | null>(null);

  const markImageFailed = useCallback((url: string) => {
    setFailedImgUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  const loadNews = useCallback(
    async (forceRefresh = false, silent = false) => {
      if (silent || forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setFetchError(null);

      try {
        const res = await fetch(
          forceRefresh ? "/api/news?refresh=1" : "/api/news",
          {
            cache: "no-store",
          }
        );
        if (!res.ok) {
          throw new Error(`Gagal memuat berita (${res.status})`);
        }
        const data = (await res.json()) as LiveNewsResponse;
        const liveItems = data.items.filter((i) => i.bucket !== "history");

        if (forceRefresh) {
          const newCount =
            seenIdsRef.current.size > 0
              ? liveItems.filter((i) => !seenIdsRef.current.has(i.id)).length
              : 0;
          setRefreshStatus(
            newCount > 0
              ? `+${newCount} berita baru`
              : `Terkini · ${formatWibTimeWithSeconds(data.fetchedAt)}`
          );
        }

        seenIdsRef.current = new Set(data.items.map((i) => i.id));
        setNewsData(data);
        onNewsCountChange?.(data.items.length);
        onNewsSynced?.(data);
      } catch (err) {
        setFetchError(
          err instanceof Error ? err.message : "Gagal memuat berita live."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
        setCountdown(AUTO_REFRESH_SECONDS);
      }
    },
    [onNewsCountChange, onNewsSynced]
  );

  useEffect(() => {
    if (externalNewsData) {
      setNewsData(externalNewsData);
      setLoading(false);
      seenIdsRef.current = new Set(externalNewsData.items.map((i) => i.id));
    }
  }, [externalNewsData]);

  useEffect(() => {
    if (!externalNewsData) {
      void loadNews(false, false);
    }
  }, [loadNews, externalNewsData]);

  // 1-second countdown interval when Auto-Refresh is active
  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [autoRefresh]);

  // Trigger silent background refresh when countdown hits zero
  useEffect(() => {
    if (autoRefresh && countdown === 0 && !refreshing && !loading) {
      void loadNews(true, true);
    }
  }, [autoRefresh, countdown, refreshing, loading, loadNews]);

  // Reset pagination to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    search,
    categoryFilter,
    highImpactOnly,
    localBrandFilter,
    selectedBrand,
    dateFrom,
    dateTo,
  ]);

  const effectiveBrand =
    localBrandFilter !== "all" ? localBrandFilter : selectedBrand;

  // Date-filtered news strictly ordered newest-first (page 1 #1 = most recent)
  const baseItems = useMemo(() => {
    const items = newsData?.items ?? [];
    const dateScoped =
      dateFrom || dateTo
        ? items.filter((item) =>
            isIsoWithinDateRange(item.publishedAt, dateFrom, dateTo)
          )
        : items;
    return [...dateScoped].sort(
      (a, b) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
  }, [newsData, dateFrom, dateTo]);

  // Scoped by brand (global dropdown or local Share-of-Voice click)
  const brandScopedItems = useMemo(() => {
    if (effectiveBrand === "all") return baseItems;
    return baseItems.filter((item) => item.brands.includes(effectiveBrand));
  }, [baseItems, effectiveBrand]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brandScopedItems.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }
      if (highImpactOnly && item.impact !== "Tinggi") {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.snippet} ${item.source} ${item.brands.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [brandScopedItems, categoryFilter, highImpactOnly, search]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const pageItems = filteredItems.slice(startIndex, startIndex + PAGE_SIZE);
  const paginationRange = useMemo(
    () => getPaginationRange(safePage, totalPages),
    [safePage, totalPages]
  );

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    feedTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // KPI metrics calculated from brand-scoped items
  const kpiStats = useMemo(() => {
    const highCount = brandScopedItems.filter(
      (i) => i.impact === "Tinggi"
    ).length;

    const catFreq: Record<NewsCategory, number> = {
      Launching: 0,
      "Harga & Promo": 0,
      "Strategi & Dealer": 0,
      "Rumor & Bocoran": 0,
      Lainnya: 0,
    };

    for (const item of brandScopedItems) {
      catFreq[item.category] += 1;
    }

    return {
      totalCount: brandScopedItems.length,
      highCount,
      catFreq,
    };
  }, [brandScopedItems]);

  // Share of Voice top 8 brands across active date-filtered news
  const shareOfVoice = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of baseItems) {
      for (const b of item.brands) {
        counts[b] = (counts[b] ?? 0) + 1;
      }
    }
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const maxCount = entries[0]?.[1] ?? 1;
    return entries.slice(0, 8).map(([brand, count]) => ({
      brand,
      count,
      pct: Math.max(8, Math.round((count / maxCount) * 100)),
    }));
  }, [baseItems]);

  const handleGenerateBrief = async () => {
    setBriefLoading(true);
    try {
      const res = await fetch("/api/news-brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brand: effectiveBrand,
          category: categoryFilter,
          items: filteredItems.slice(0, 20).map((i) => ({
            title: i.title,
            source: i.source,
            publishedAt: i.publishedAt,
            brands: i.brands,
            category: i.category,
            impact: i.impact,
          })),
        }),
      });
      const data = (await res.json()) as NewsBriefResponse;
      setBriefData(data);
    } catch {
      setBriefData({
        configured: false,
        fetchedAt: new Date().toISOString(),
        scopeLabel: "Live News",
        articleCount: filteredItems.length,
        message: "Gagal menghubungi endpoint /api/news-brief.",
      });
    } finally {
      setBriefLoading(false);
    }
  };

  const handleAnalyzeNewsItem = async (
    item: LiveNewsItem,
    forceRefresh = false
  ) => {
    setSelectedNewsItem(item);
    setCopiedSalesPoint(false);
    if (!forceRefresh && itemAnalysisCache[item.id]?.configured) {
      return;
    }

    setItemAnalysisLoading(true);
    try {
      const res = await fetch("/api/news-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: {
            id: item.id,
            title: item.title,
            source: item.source,
            publishedAt: item.publishedAt,
            brands: item.brands,
            category: item.category,
            impact: item.impact,
            snippet: item.snippet,
            link: item.link,
          },
          forceRefresh,
        }),
      });
      const data = (await res.json()) as NewsItemAnalysisResponse;
      setItemAnalysisCache((prev) => ({ ...prev, [item.id]: data }));
    } catch {
      setItemAnalysisCache((prev) => ({
        ...prev,
        [item.id]: {
          configured: false,
          fetchedAt: new Date().toISOString(),
          itemId: item.id,
          message: "Gagal menghubungi endpoint /api/news-analyze.",
        },
      }));
    } finally {
      setItemAnalysisLoading(false);
    }
  };

  const handleCopySalesPoint = async (text: string) => {
    const ok = await copyTextToClipboard(text, newsModalRef.current);
    if (ok) {
      setCopiedSalesPoint(true);
      window.setTimeout(() => setCopiedSalesPoint(false), 2000);
    }
  };

  const activeItemAnalysis = selectedNewsItem
    ? itemAnalysisCache[selectedNewsItem.id] ?? null
    : null;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Row 1: 2 Live KPI Cards (only 2 cards retained) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        {/* KPI 1: Berita Live Terpantau */}
        <div className="rounded-xl border border-[#EAECF0] bg-white p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-4">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-[#6B7280]">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                newsData?.isFallback
                  ? "bg-[#D97706]"
                  : "animate-pulse bg-[#0D9488]"
              }`}
            />
            <span className="truncate">Total Berita Terpantau</span>
          </div>
          <div className="text-[20px] font-semibold text-[#111827] sm:text-[22px]">
            {loading ? "..." : `${kpiStats.totalCount} artikel`}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-[#6B7280]">
            {newsData
              ? newsData.isFallback
                ? "Mode Fallback Lokal"
                : `Update ${formatWibTimeWithSeconds(newsData.fetchedAt)} · Terbaru di urutan #1`
              : "Memuat feed RSS..."}
          </div>
        </div>

        {/* KPI 2: Prioritas Tinggi */}
        <button
          type="button"
          onClick={() => setHighImpactOnly((prev) => !prev)}
          className={`rounded-xl border p-3.5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.03)] transition-colors sm:p-4 ${
            highImpactOnly
              ? "border-[#FCA5A5] bg-[#FEF2F2]"
              : "border-[#EAECF0] bg-white hover:bg-[#F8FAFC]"
          }`}
        >
          <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-[#6B7280]">
            <Flame className="h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
            <span className="truncate">Prioritas Tinggi</span>
          </div>
          <div className="text-[20px] font-semibold text-[#111827] sm:text-[22px]">
            {loading ? "..." : `${kpiStats.highCount} berita`}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-[#6B7280]">
            {highImpactOnly
              ? "Filter aktif · klik reset"
              : "Launching & harga resmi"}
          </div>
        </button>
      </div>

      {/* Row 2: Briefing Berita AI + Real-Time Controls */}
      <section className="rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EBF4FB] text-[#003F73]">
                <Sparkles className="h-4 w-4" />
              </span>
              <h2 className="text-[15.5px] font-semibold text-[#111827]">
                Briefing Berita AI (Thamrin Group)
              </h2>
              {refreshStatus && (
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    refreshStatus.startsWith("+")
                      ? "bg-[#E6F7EF] text-[#168A5B]"
                      : "bg-[#F3F4F6] text-[#4B5563]"
                  }`}
                >
                  {refreshStatus}
                </span>
              )}
            </div>
            <p className="text-[12.5px] text-[#6B7280]">
              Rangkum cepat sinyal launching, promo, dan langkah antisipasi sales dari{" "}
              <strong className="text-[#374151]">
                {Math.min(20, filteredItems.length)} headline
              </strong>{" "}
              terbaru sesuai filter aktif.
            </p>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <button
              type="button"
              onClick={() =>
                setAutoRefresh((prev) => {
                  const next = !prev;
                  if (next) setCountdown(AUTO_REFRESH_SECONDS);
                  return next;
                })
              }
              title={
                autoRefresh
                  ? "Matikan auto-refresh setiap 60 detik"
                  : "Aktifkan auto-refresh setiap 60 detik"
              }
              className={`inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-[12px] font-medium transition-colors ${
                autoRefresh
                  ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5]"
                  : "border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F9FAFB]"
              }`}
            >
              {autoRefresh ? (
                <>
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#10B981]" />
                  <span>Auto {countdown}d</span>
                </>
              ) : (
                <>
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>Auto Off</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => loadNews(true, false)}
              disabled={refreshing || loading}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-3 text-[12.5px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB] disabled:opacity-60 sm:flex-none"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 shrink-0 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh Live
            </button>

            <button
              type="button"
              onClick={handleGenerateBrief}
              disabled={briefLoading || loading || filteredItems.length === 0}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#003F73] px-3.5 text-[12.5px] font-medium text-white shadow-xs transition-colors hover:bg-[#002F57] disabled:opacity-60 sm:flex-none"
            >
              {briefLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                  Merangkum...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  Ringkas Berita (AI)
                </>
              )}
            </button>
          </div>
        </div>

        {/* AI Briefing Result */}
        {briefLoading && (
          <div className="mt-4 flex items-center gap-2.5 rounded-lg bg-[#F8FAFC] p-4 text-[12.5px] text-[#4B5563]">
            <Loader2 className="h-4 w-4 animate-spin text-[#003F73]" />
            Menyusun briefing berita kompetitor untuk tim sales &amp; marketing...
          </div>
        )}

        {!briefLoading && briefData && !briefData.configured && (
          <div className="mt-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-[12.5px] text-[#B45309]">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {briefData.message}
              </span>
            </div>
          </div>
        )}

        {!briefLoading && briefData?.configured && briefData.brief && (
          <div className="mt-4 space-y-4 border-t border-[#F1F5F9] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6B7280]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 font-medium text-[#168A5B]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Cakupan: {briefData.scopeLabel} ({briefData.articleCount} berita)
                </span>
                {briefData.cached && (
                  <span className="rounded bg-[#EBF4FB] px-2 py-0.5 text-[10.5px] font-medium text-[#003F73]">
                    Cache
                  </span>
                )}
              </div>
              <span>{formatWibTime(briefData.fetchedAt)}</span>
            </div>

            <div className="rounded-lg border border-[#EAECF0] bg-[#F8FAFC] p-3.5">
              <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-[#003F73]">
                Headline Utama
              </div>
              <p className="text-[13px] leading-relaxed text-[#111827]">
                {briefData.brief.headlineUtama}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Sinyal Penting */}
              <div className="space-y-2.5">
                <div className="text-[12.5px] font-semibold text-[#111827]">
                  Sinyal Penting Kompetitor
                </div>
                <div className="space-y-2">
                  {briefData.brief.sinyalPenting.map((sig, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] p-3 text-[12px]"
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[#EBF4FB] px-2 py-0.5 text-[11px] font-semibold text-[#003F73]">
                          {sig.merek}
                        </span>
                        <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-[#4B5563] ring-1 ring-[#E5E7EB]">
                          {sig.kategori}
                        </span>
                      </div>
                      <p className="text-[#374151]">{sig.ringkasan}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tindakan Sales & Marketing */}
              <div className="space-y-2.5">
                <div className="text-[12.5px] font-semibold text-[#111827]">
                  Rekomendasi Tindakan Tim Thamrin
                </div>
                <div className="space-y-2">
                  {briefData.brief.tindakanSalesMarketing.map((act, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC] p-3 text-[12px]"
                    >
                      <div className="mb-0.5 font-semibold text-[#168A5B]">
                        {act.tim}
                      </div>
                      <p className="text-[#374151]">{act.aksi}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Row 3: Search, Filter & Category Bar */}
      <div className="space-y-3 rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)]">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex w-full items-center lg:max-w-sm">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari berita, tipe, atau media..."
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white pl-3 pr-9 text-[13px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#003F73] focus:outline-none"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 text-[#9CA3AF] hover:text-[#4B5563]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <Search className="pointer-events-none absolute right-2.5 h-4 w-4 text-[#9CA3AF]" />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {localBrandFilter !== "all" && (
              <button
                type="button"
                onClick={() => setLocalBrandFilter("all")}
                className="inline-flex items-center gap-1 rounded-full border border-[#003F73] bg-[#EBF4FB] px-2.5 py-1 text-[11.5px] font-medium text-[#003F73]"
              >
                Merek: {localBrandFilter}
                <X className="h-3 w-3" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setHighImpactOnly((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
                highImpactOnly
                  ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                  : "border-[#E5E7EB] bg-[#F8FAFC] text-[#374151] hover:bg-[#F3F4F6]"
              }`}
            >
              <Flame className="h-3 w-3" />
              Prioritas Tinggi Saja
            </button>

            {newsData && (
              <span className="text-[11.5px] text-[#6B7280]">
                Sumber aktif: {newsData.activeSources.length} media
              </span>
            )}
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
              categoryFilter === "all"
                ? "bg-[#EBF4FB] text-[#003F73]"
                : "bg-[#F9FAFB] text-[#4B5563] hover:bg-[#F3F4F6]"
            }`}
          >
            Semua ({brandScopedItems.length})
          </button>
          {CATEGORY_ORDER.map((cat) => {
            const count = kpiStats.catFreq[cat] ?? 0;
            const isActive = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(isActive ? "all" : cat)}
                className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  isActive
                    ? "bg-[#EBF4FB] text-[#003F73]"
                    : "bg-[#F9FAFB] text-[#4B5563] hover:bg-[#F3F4F6]"
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 4: 2-Column Workspace (Feed Left + Radar & Launch Calendar Right) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Live / Histori News Feed (xl:col-span-8) */}
        <div ref={feedTopRef} className="scroll-mt-4 space-y-3 xl:col-span-8">
          {fetchError && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-[13px] text-[#B91C1C]">
              {fetchError}
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="animate-pulse rounded-xl border border-[#EAECF0] bg-white p-4"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                    <div className="h-44 w-full shrink-0 rounded-lg bg-[#F3F4F6] sm:h-[136px] sm:w-[216px] md:h-[144px] md:w-[230px]" />
                    <div className="flex-1 space-y-2.5">
                      <div className="flex gap-2">
                        <div className="h-5 w-20 rounded bg-[#F3F4F6]" />
                        <div className="h-5 w-16 rounded bg-[#F3F4F6]" />
                      </div>
                      <div className="h-5 w-3/4 rounded bg-[#F3F4F6]" />
                      <div className="h-4 w-full rounded bg-[#F3F4F6]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-[#EAECF0] bg-white px-6 py-12 text-center">
              <Newspaper className="mx-auto mb-2.5 h-8 w-8 text-[#9CA3AF]" />
              <div className="text-[14px] font-semibold text-[#111827]">
                Tidak ada berita yang cocok
              </div>
              <p className="mt-1 text-[12.5px] text-[#6B7280]">
                Ubah kata kunci pencarian, rentang tanggal, kategori, atau reset filter merek untuk melihat berita lainnya.
              </p>
            </div>
          ) : (
            <>
              {/* Unified News Cards (5 berita per halaman dengan ukuran foto seragam) */}
              {pageItems.map((item) => {
                const isFallbackImg = failedImgUrls.has(item.imageUrl);
                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] transition-shadow hover:shadow-[0_4px_12px_rgba(16,24,40,0.05)]"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                      <div className="relative h-44 w-full shrink-0 overflow-hidden rounded-lg bg-[#F3F4F6] sm:h-[136px] sm:w-[216px] md:h-[144px] md:w-[230px]">
                        <img
                          src={
                            isFallbackImg ? FALLBACK_IMAGE_URL : item.imageUrl
                          }
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          onError={() => {
                            if (!isFallbackImg) {
                              markImageFailed(item.imageUrl);
                            }
                          }}
                          className="h-full w-full object-cover"
                        />
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${CATEGORY_STYLE[item.category]}`}
                              >
                                {item.category}
                              </span>
                              {item.impact === "Tinggi" && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
                                  <Flame className="h-3 w-3" />
                                  Prioritas Tinggi
                                </span>
                              )}
                              {item.brands.map((brand) => (
                                <button
                                  key={brand}
                                  type="button"
                                  onClick={() =>
                                    setLocalBrandFilter((prev) =>
                                      prev === brand ? "all" : brand
                                    )
                                  }
                                  className="rounded-md bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-medium text-[#374151] transition-colors hover:bg-[#EBF4FB] hover:text-[#003F73]"
                                >
                                  {brand}
                                </button>
                              ))}
                            </div>

                            <span className="text-[11.5px] text-[#6B7280]">
                              <strong className="font-medium text-[#374151]">
                                {item.source}
                              </strong>{" "}
                              · {formatAbsoluteDateID(item.publishedAt)}
                            </span>
                          </div>

                          {item.link && item.link !== "#" ? (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block line-clamp-2 text-[15px] font-semibold leading-snug text-[#111827] hover:text-[#003F73] sm:text-[15.5px]"
                            >
                              {item.title}
                            </a>
                          ) : (
                            <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-[#111827] sm:text-[15.5px]">
                              {item.title}
                            </h3>
                          )}

                          <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-[#4B5563]">
                            {item.snippet}
                          </p>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F8FAFC] pt-2.5 text-[12px]">
                          {item.link && item.link !== "#" ? (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#003F73] hover:underline"
                            >
                              Baca artikel
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </a>
                          ) : (
                            <span className="text-[11.5px] text-[#9CA3AF]">
                              Arsip riset lokal
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => void handleAnalyzeNewsItem(item)}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-3 py-1 text-[11.5px] font-medium text-[#003F73] transition-colors hover:bg-[#DCEBF8]"
                          >
                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                            Analisis News AI
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}

              {/* Numbered Pagination Bar (5 berita per page) */}
              <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-[#EAECF0] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:flex-row">
                <span className="text-[12px] text-[#6B7280]">
                  Menampilkan{" "}
                  <strong className="font-semibold text-[#111827]">
                    {startIndex + 1}–
                    {Math.min(startIndex + PAGE_SIZE, filteredItems.length)}
                  </strong>{" "}
                  dari{" "}
                  <strong className="font-semibold text-[#111827]">
                    {filteredItems.length}
                  </strong>{" "}
                  berita
                </span>

                {totalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-1">
                    <button
                      type="button"
                      onClick={() => handlePageChange(safePage - 1)}
                      disabled={safePage <= 1}
                      aria-label="Halaman sebelumnya"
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
                      aria-label="Halaman berikutnya"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[12px] font-medium text-[#374151] transition-colors hover:bg-[#F9FAFB] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span className="hidden sm:inline">Berikutnya</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Right Rail (xl:col-span-4) */}
        <aside className="space-y-5 xl:col-span-4">
          {/* 1. Radar Merek Teraktif (Share of Voice) */}
          <div className="rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-5">
            <div className="mb-3.5">
              <h3 className="text-[14.5px] font-semibold text-[#111827]">
                Radar Merek Teraktif (Share of Voice)
              </h3>
              <p className="text-[12px] text-[#6B7280]">
                Klik merek untuk memfilter feed berita secara instan
              </p>
            </div>

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-6 animate-pulse rounded bg-[#F3F4F6]"
                  />
                ))}
              </div>
            ) : shareOfVoice.length === 0 ? (
              <p className="text-[12.5px] text-[#6B7280]">
                Belum ada data merek terdeteksi.
              </p>
            ) : (
              <div className="space-y-2.5">
                {shareOfVoice.map((row) => {
                  const isActive = effectiveBrand === row.brand;
                  return (
                    <button
                      key={row.brand}
                      type="button"
                      onClick={() =>
                        setLocalBrandFilter((prev) =>
                          prev === row.brand ? "all" : row.brand
                        )
                      }
                      className={`block w-full rounded-lg p-1.5 text-left transition-colors ${
                        isActive ? "bg-[#EBF4FB]" : "hover:bg-[#F9FAFB]"
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between text-[12px]">
                        <span
                          className={`font-medium ${
                            isActive ? "text-[#003F73]" : "text-[#111827]"
                          }`}
                        >
                          {row.brand}
                        </span>
                        <span className="font-semibold text-[#374151]">
                          {row.count} berita
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F3F4F6]">
                        <div
                          className="h-full rounded-full bg-[#003F73]"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

        </aside>
      </div>

      {/* Per-News AI Analysis Modal */}
      {selectedNewsItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-3 backdrop-blur-[1px] sm:p-4"
          onClick={() => setSelectedNewsItem(null)}
        >
          <div
            ref={newsModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="news-ai-modal-title"
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#EAECF0] bg-white p-4 shadow-xl sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#F1F5F9] pb-3.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EBF4FB] text-[#003F73]">
                  <Sparkles className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      id="news-ai-modal-title"
                      className="text-[15.5px] font-semibold text-[#111827]"
                    >
                      Analisis News AI
                    </h3>
                    {activeItemAnalysis?.configured && (
                      <span className="rounded-full bg-[#EBF4FB] px-2 py-0.5 text-[10.5px] font-semibold text-[#003F73]">
                        {activeItemAnalysis.cached ? "Cache" : "AI"}
                      </span>
                    )}
                    <span
                      className={`rounded px-2 py-0.5 text-[10.5px] font-semibold ${CATEGORY_STYLE[selectedNewsItem.category]}`}
                    >
                      {selectedNewsItem.category}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] font-medium leading-snug text-[#003F73]">
                    {selectedNewsItem.title}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#6B7280]">
                    {selectedNewsItem.source} ·{" "}
                    {formatAbsoluteDateID(selectedNewsItem.publishedAt)}
                    {selectedNewsItem.brands.length > 0
                      ? ` · ${selectedNewsItem.brands.join(", ")}`
                      : ""}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedNewsItem(null)}
                aria-label="Tutup analisis berita"
                className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#F3F4F6] hover:text-[#374151]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            {itemAnalysisLoading ? (
              <div className="flex flex-col items-center justify-center rounded-xl bg-[#F8FAFC] px-6 py-10 text-center">
                <Loader2 className="mb-2.5 h-6 w-6 animate-spin text-[#003F73]" />
                <p className="text-[13px] font-medium text-[#374151]">
                  Menganalisis dampak berita untuk Thamrin Group...
                </p>
              </div>
            ) : activeItemAnalysis?.configured && activeItemAnalysis.analysis ? (
              <div className="space-y-3.5 text-[13px]">
                {/* Intisari */}
                <div className="rounded-lg border border-[#EAECF0] bg-[#F8FAFC] p-3.5">
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#003F73]">
                    Intisari Berita
                  </div>
                  <p className="leading-relaxed text-[#111827]">
                    {activeItemAnalysis.analysis.ringkasanInti}
                  </p>
                </div>

                {/* Dampak Pasar + Ancaman Lini Suzuki */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#EAECF0] bg-white p-3.5">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                        Dampak Pasar
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10.5px] font-semibold ${
                          activeItemAnalysis.analysis.dampakLevel === "Tinggi"
                            ? "bg-[#FEE2E2] text-[#B91C1C]"
                            : activeItemAnalysis.analysis.dampakLevel === "Sedang"
                              ? "bg-[#FFF4E5] text-[#C67414]"
                              : "bg-[#E6F7F5] text-[#0F766E]"
                        }`}
                      >
                        Dampak {activeItemAnalysis.analysis.dampakLevel}
                      </span>
                    </div>
                    <p className="text-[12.5px] leading-relaxed text-[#374151]">
                      {activeItemAnalysis.analysis.dampakPasar}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#FEE2E2] bg-[#FEF2F2]/60 p-3.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#B91C1C]">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Singgungan Lini Suzuki
                    </div>
                    <p className="text-[12.5px] leading-relaxed text-[#374151]">
                      {activeItemAnalysis.analysis.ancamanLiniSuzuki}
                    </p>
                  </div>
                </div>

                {/* Rekomendasi Aksi */}
                {activeItemAnalysis.analysis.rekomendasiAksi.length > 0 && (
                  <div className="rounded-lg border border-[#EAECF0] bg-white p-3.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#003F73]">
                      <Target className="h-3.5 w-3.5" />
                      Rekomendasi Aksi Tim Thamrin
                    </div>
                    <ul className="list-disc space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-[#374151]">
                      {activeItemAnalysis.analysis.rekomendasiAksi.map(
                        (act, idx) => (
                          <li key={idx}>{act}</li>
                        )
                      )}
                    </ul>
                  </div>
                )}

                {/* Poin Bicara Sales */}
                <div className="rounded-lg border border-[#BFD9EF] bg-[#EBF4FB]/60 p-3.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#003F73]">
                      <MessageSquareText className="h-3.5 w-3.5" />
                      Poin Bicara Sales di Showroom
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopySalesPoint(
                          activeItemAnalysis.analysis!.poinBicaraSales
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[#BFD9EF] bg-white px-2 py-0.5 text-[11px] font-medium text-[#003F73] hover:bg-[#DCEBF8]"
                    >
                      {copiedSalesPoint ? (
                        <>
                          <Check className="h-3 w-3 text-[#0D9488]" />
                          Tersalin
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Salin
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-[12.5px] leading-relaxed text-[#111827]">
                    &ldquo;{activeItemAnalysis.analysis.poinBicaraSales}&rdquo;
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3.5 text-[12.5px] text-[#B45309]">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                  <span>
                    {activeItemAnalysis?.message ||
                      "Fitur AI belum aktif — isi LLM_API_KEY di .env.local."}
                  </span>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] pt-3.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleAnalyzeNewsItem(selectedNewsItem, true)
                  }
                  disabled={itemAnalysisLoading}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#BFD9EF] bg-[#EBF4FB] px-3 text-[12px] font-medium text-[#003F73] transition-colors hover:bg-[#DCEBF8] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${itemAnalysisLoading ? "animate-spin" : ""}`}
                  />
                  Analisis Ulang
                </button>
                {selectedNewsItem.link && selectedNewsItem.link !== "#" && (
                  <a
                    href={selectedNewsItem.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 text-[12px] font-medium text-[#374151] transition-colors hover:bg-[#F8FAFC]"
                  >
                    Baca Artikel
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedNewsItem(null)}
                className="inline-flex h-8 items-center rounded-lg bg-[#003F73] px-4 text-[12px] font-medium text-white transition-colors hover:bg-[#002F57]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
