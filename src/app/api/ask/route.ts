import { NextRequest, NextResponse } from "next/server";
import {
  computeKpis,
  flattenModels,
  formatPriceRange,
  getLatestSnapshotDate,
} from "@/lib/analytics";
import {
  callLlmJson,
  getLlmConfig,
  hashPayload,
  loadCompetitorsData,
  SUZUKI_ENGINE_FACT_RULE,
} from "@/lib/llm";
import { fetchLiveCompetitorNews } from "@/lib/news";
import { executeNlqFilter } from "@/lib/nlq";
import { buildRealtimeModelsFromNews } from "@/lib/realtimeModels";
import type { AskResponse, CompetitorBrand, LiveNewsItem } from "@/lib/types";

export const maxDuration = 60;

const askCache = new Map<string, AskResponse>();

function buildNlqDataset(
  catalogBrands: CompetitorBrand[],
  newsItems: LiveNewsItem[]
) {
  // News is used strictly to attach article URLs to catalog models;
  // catalogBrands (data/competitors.json) remains the sole source of truth for models & prices.
  const newsMatches = buildRealtimeModelsFromNews(newsItems, catalogBrands);
  const realtimeUrlByModelId = new Map<
    string,
    { url?: string; priceStatus?: "realtime" | "referensi" | "unannounced" }
  >();
  for (const rm of newsMatches) {
    realtimeUrlByModelId.set(rm.id, {
      url: rm.latestNewsUrl,
      priceStatus: "referensi",
    });
  }

  return { mergedBrands: catalogBrands, allNews: newsItems, realtimeUrlByModelId };
}

function buildLiveDashboardAggregateContext(catalogBrands: CompetitorBrand[]) {
  const allModels = flattenModels(catalogBrands);
  const kpis = computeKpis(catalogBrands);
  const pricedCount = allModels.filter((m) => m.priceMin > 0).length;
  const unpricedCount = allModels.length - pricedCount;

  const brandAggregateTable = catalogBrands
    .filter((b) => b.models.length > 0)
    .map((b) => {
      const priced = b.models.filter((m) => m.priceMin > 0);
      const byPowertrain: Record<string, number> = {};
      const bySegment: Record<string, number> = {};
      for (const m of b.models) {
        byPowertrain[m.powertrain] = (byPowertrain[m.powertrain] ?? 0) + 1;
        bySegment[m.segment] = (bySegment[m.segment] ?? 0) + 1;
      }
      const minPrice = priced.length
        ? Math.min(...priced.map((m) => m.priceMin))
        : 0;
      const maxPrice = priced.length
        ? Math.max(...priced.map((m) => m.priceMax))
        : 0;
      return {
        brand: b.brand,
        totalModels: b.models.length,
        pricedModels: priced.length,
        unpricedModels: b.models.length - priced.length,
        priceRangeResmi:
          priced.length > 0
            ? formatPriceRange(minPrice, maxPrice)
            : "Belum diumumkan",
        byPowertrain,
        bySegment,
      };
    })
    .sort((a, b) => b.totalModels - a.totalModels)
    .map((row, idx) => ({
      rank: idx + 1,
      ...row,
    }));

  return {
    totalModels: kpis.totalModels,
    pricedModelsCount: pricedCount,
    unpricedModelsCount: unpricedCount,
    totalBrandsWithModels: kpis.pricedBrandCount,
    countsByPowertrain: kpis.powertrainCounts,
    countsBySegment: kpis.segmentCounts,
    countsByPriceBand: kpis.priceBandCounts,
    brandAggregateTable,
  };
}

export async function POST(req: NextRequest) {
  let question = "";

  try {
    const body = (await req.json().catch(() => ({}))) as {
      question?: string;
      forceRefresh?: boolean;
      history?: { role?: string; content?: string }[];
    };
    question = body.question?.trim() || "";
    const forceRefresh = Boolean(body.forceRefresh);
    const historyMessages = Array.isArray(body.history)
      ? body.history
          .filter(
            (h): h is { role: "user" | "assistant"; content: string } =>
              (h?.role === "user" || h?.role === "assistant") &&
              typeof h?.content === "string" &&
              h.content.trim().length > 0
          )
          .slice(-6)
          .map((h) => ({
            role: h.role,
            content: h.content.trim().slice(0, 1500),
          }))
      : [];

    if (!question) {
      return NextResponse.json(
        { error: "Pertanyaan wajib diisi." },
        { status: 400 }
      );
    }

    if (question.length > 300) {
      return NextResponse.json(
        { error: "Pertanyaan maksimal 300 karakter." },
        { status: 400 }
      );
    }

    const catalogBrands = loadCompetitorsData();
    const snapshotDate = getLatestSnapshotDate(catalogBrands);
    const newsResp = await fetchLiveCompetitorNews(forceRefresh).catch(() => null);

    const { mergedBrands, allNews, realtimeUrlByModelId } = buildNlqDataset(
      catalogBrands,
      newsResp?.items ?? []
    );

    const { appliedFilter, matchedModels, matchedLaunches, matchedNews } =
      executeNlqFilter(
        question,
        mergedBrands,
        allNews,
        realtimeUrlByModelId
      );

    const { configured } = getLlmConfig();
    if (!configured) {
      return NextResponse.json<AskResponse>({
        configured: false,
        question,
        snapshotDate,
        fetchedAt: newsResp?.fetchedAt,
        newsTotalCount: allNews.length,
        appliedFilter,
        matchedModels,
        matchedLaunches,
        matchedNews,
        message:
          "Fitur AI belum aktif — isi LLM_API_KEY di .env.local (hasil pencocokan data internal tetap ditampilkan di bawah bila ada).",
      });
    }

    const dashboardStats = buildLiveDashboardAggregateContext(catalogBrands);

    const cacheKey = hashPayload({
      v: 3,
      q: question.toLowerCase(),
      snapshotDate,
      totalModels: dashboardStats.totalModels,
      modelIds: matchedModels.map((m) => m.id),
      newsIds: matchedNews.slice(0, 4).map((n) => n.id),
    });

    if (!forceRefresh && historyMessages.length === 0) {
      const cached = askCache.get(cacheKey);
      if (cached) {
        return NextResponse.json<AskResponse>({
          ...cached,
          cached: true,
        });
      }
    }

    const systemPrompt = `Kamu adalah asisten AI intelijen kompetitor otomotif untuk dashboard CTI (Competitor Thamrin Intelligence) milik Thamrin Group (grup dealer resmi Suzuki di Indonesia).

${SUZUKI_ENGINE_FACT_RULE}

GUARDRAIL TOPIK & AKURASI DATA (ATURAN KERAS):
1. GUARDRAIL TOPIK: Kamu HANYA menjawab pertanyaan seputar otomotif, pasar kendaraan, merek/tipe kompetitor, lini Suzuki, teknologi mobil (EV, Hybrid, PHEV, ICE, baterai), harga OTR, segmen, berita otomotif, pembiayaan, purna jual, atau strategi sales/marketing dealer Thamrin Group (termasuk pertanyaan lanjutan yang relevan dengan riwayat chat otomotif).
   - Jika pertanyaan pengguna DI LUAR topik otomotif / data dashboard CTI (misalnya resep masakan, cuaca, politik umum, selebriti, olahraga, koding/pemrograman umum, tugas matematika acak, dll.), WAJIB set "offTopic": true, tolak dengan sopan dalam 1-2 kalimat Bahasa Indonesia, arahkan pengguna kembali untuk bertanya seputar data kompetitor otomotif atau strategi sales di dashboard CTI, dan isi "highlights": [].
2. ATURAN ANGKA DASHBOARD (WAJIB PERSIS KONTEKS):
   - Untuk semua angka data dashboard (total tipe, jumlah per merek, urutan merek terbanyak, jumlah per powertrain, jumlah per segmen, dan harga model), WAJIB HANYA memakai angka dari objek "dashboardStats" dan "matchedModels" yang dikirim pada konteks!
   - DILARANG KERAS mengarang, menebak, atau memakai angka dari memori luar untuk data dashboard! Periksa "dashboardStats.brandAggregateTable" (sudah diurutkan dari terbanyak #1 ke terkecil), "dashboardStats.totalModels", "dashboardStats.countsByPowertrain", dan "dashboardStats.countsBySegment" sebelum menulis angka apa pun.
   - Untuk model yang harganya "Belum diumumkan" (priceMin = 0), sebut statusnya "Belum diumumkan" (jangan tulis Rp0).
3. Untuk pertanyaan teknologi/strategi otomotif umum (mis. perbandingan DM-i vs Hybrid, baterai LFP vs NMC, taktik sales showroom), jawab secara tajam dan objektif dengan tetap mematuhi angka "dashboardStats" bila menyinggung data kompetitor.
4. Jawab HANYA dalam format JSON valid dengan struktur persis berikut:
{
  "offTopic": false,
  "answer": "Jawaban jelas, akurat, dan terstruktur (2-5 kalimat Bahasa Indonesia).",
  "highlights": [
    "Poin penting #1 yang konkret dan akurat sesuai konteks",
    "Poin penting #2",
    "Poin penting #3 (opsional; kosongkan array [] jika offTopic true)"
  ]
}`;

    const hasMatchedContext =
      matchedModels.length > 0 ||
      matchedLaunches.length > 0 ||
      matchedNews.length > 0;

    const payloadForLlm = {
      snapshotDate,
      question,
      dashboardStats,
      matchedModelsCount: matchedModels.length,
      matchedModels: matchedModels.slice(0, 35).map((m) => ({
        brand: m.brand,
        name: m.name,
        segment: m.segment,
        powertrain: m.powertrain,
        priceLabel:
          m.priceMin > 0
            ? formatPriceRange(m.priceMin, m.priceMax)
            : "Belum diumumkan",
        source: m.source,
      })),
      matchedNewsCount: matchedNews.length,
      matchedNews: matchedNews.slice(0, 4).map((n) => ({
        title: n.title,
        source: n.source,
        publishedAt: n.publishedAt,
        brands: n.brands,
        category: n.category,
        snippet: n.snippet,
      })),
      recentHeadlinesSample: hasMatchedContext
        ? undefined
        : allNews.slice(0, 5).map((n) => ({
            title: n.title,
            source: n.source,
            publishedAt: n.publishedAt,
          })),
    };

    const userPrompt = `Pertanyaan pengguna: "${question}"

Data resmi dashboard CTI & konteks berita per ${snapshotDate}:
${JSON.stringify(payloadForLlm)}

Jawab sesuai aturan guardrail & akurasi angka dalam format JSON yang diminta.`;

    const parsed = await callLlmJson<{
      offTopic?: boolean;
      answer: string;
      highlights: string[];
    }>(systemPrompt, userPrompt, historyMessages);

    const isOffTopic = Boolean(parsed.offTopic);

    const response: AskResponse = {
      configured: true,
      cached: false,
      question,
      snapshotDate,
      fetchedAt: newsResp?.fetchedAt,
      newsTotalCount: allNews.length,
      appliedFilter: isOffTopic
        ? {
            ...appliedFilter,
            summaryChips: ["Di Luar Topik Dashboard"],
          }
        : appliedFilter,
      matchedModels: isOffTopic ? [] : matchedModels,
      matchedLaunches: isOffTopic ? [] : matchedLaunches,
      matchedNews: isOffTopic ? [] : matchedNews,
      answer: parsed.answer,
      highlights: isOffTopic
        ? []
        : Array.isArray(parsed.highlights)
          ? parsed.highlights
          : [],
    };

    if (historyMessages.length === 0) {
      askCache.set(cacheKey, response);
    }
    return NextResponse.json<AskResponse>(response);
  } catch (error) {
    const catalogBrands = loadCompetitorsData();
    const snapshotDate = getLatestSnapshotDate(catalogBrands);
    const { appliedFilter, matchedModels, matchedLaunches, matchedNews } = question
      ? executeNlqFilter(question, catalogBrands)
      : {
          appliedFilter: {
            brands: [],
            excludeBrands: [],
            segments: [],
            powertrains: [],
            sortBy: "priceAsc" as const,
            includeLaunches: false,
            summaryChips: ["Error"],
          },
          matchedModels: [],
          matchedLaunches: [],
          matchedNews: [],
        };

    const errMsg = error instanceof Error ? error.message : "Gagal memanggil LLM";
    return NextResponse.json<AskResponse>(
      {
        configured: false,
        question,
        snapshotDate,
        appliedFilter,
        matchedModels,
        matchedLaunches,
        matchedNews,
        message: `Gagal menghasilkan jawaban AI (${errMsg}), namun hasil filter data tetap ditampilkan di bawah.`,
      },
      { status: 200 }
    );
  }
}
