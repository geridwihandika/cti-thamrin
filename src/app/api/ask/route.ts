import { NextRequest, NextResponse } from "next/server";
import { getLatestSnapshotDate } from "@/lib/analytics";
import { callLlmJson, getLlmConfig, hashPayload, loadCompetitorsData } from "@/lib/llm";
import { fetchLiveCompetitorNews } from "@/lib/news";
import { executeNlqFilter } from "@/lib/nlq";
import {
  buildRealtimeModelsFromNews,
  toJakartaYmd,
} from "@/lib/realtimeModels";
import type { AskResponse, CompetitorBrand, LiveNewsItem } from "@/lib/types";

export const maxDuration = 60;

const askCache = new Map<string, AskResponse>();

function buildNlqDataset(
  catalogBrands: CompetitorBrand[],
  newsItems: LiveNewsItem[]
) {
  const realtimeModels = buildRealtimeModelsFromNews(newsItems, catalogBrands);
  const realtimeUrlByModelId = new Map<
    string,
    { url?: string; priceStatus?: "realtime" | "referensi" | "unannounced" }
  >();
  for (const rm of realtimeModels) {
    realtimeUrlByModelId.set(rm.id, {
      url: rm.latestNewsUrl,
      priceStatus: rm.priceStatus,
    });
  }

  // Merge real-time news models first, then remaining catalog models (no date cutoff)
  const realtimeByBrand = new Map<string, typeof realtimeModels>();
  for (const rm of realtimeModels) {
    const arr = realtimeByBrand.get(rm.brand) ?? [];
    arr.push(rm);
    realtimeByBrand.set(rm.brand, arr);
  }

  const mergedBrands: CompetitorBrand[] = catalogBrands.map((b) => {
    const rtList = realtimeByBrand.get(b.brand) ?? [];
    const seenNames = new Set(rtList.map((m) => m.name.toLowerCase()));
    const mergedModels = [
      ...rtList.map((m) => ({
        name: m.name,
        segment: m.segment,
        powertrain: m.powertrain,
        priceMin: m.priceMin,
        priceMax: m.priceMax,
        updatedAt: m.updatedAt,
        source: m.source,
      })),
      ...b.models.filter((cm) => !seenNames.has(cm.name.toLowerCase())),
    ];
    return {
      ...b,
      models: mergedModels,
    };
  });

  return { mergedBrands, allNews: newsItems, realtimeUrlByModelId };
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
    const newsResp = await fetchLiveCompetitorNews(forceRefresh).catch(() => null);
    const snapshotDate =
      (newsResp?.fetchedAt ? toJakartaYmd(newsResp.fetchedAt) : "") ||
      getLatestSnapshotDate(catalogBrands);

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

    const cacheKey = hashPayload({
      q: question.toLowerCase(),
      snapshotDate,
      fetchedAt: newsResp?.fetchedAt ?? "",
      modelIds: matchedModels.map((m) => m.id),
      launchIds: matchedLaunches.map((l) => l.id),
      newsIds: matchedNews.map((n) => n.id),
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

    const systemPrompt = `Kamu adalah asisten AI intelijen otomotif global (berperan seperti ChatGPT) untuk Thamrin Group (grup dealer resmi Suzuki & Yamaha di Indonesia).
Tugasmu menjawab pertanyaan pengguna dalam Bahasa Indonesia secara lengkap, jelas, objektif, dan langsung menjawab inti — baik pertanyaan global (teknologi baterai/EV/Hybrid/ICE, tren otomotif global, spesifikasi umum mobil, perbandingan merek di luar katalog, strategi sales & after-sales, pembiayaan, perilaku konsumen) maupun pertanyaan terkait merek China & pasar Indonesia.

PANDUAN PENTING:
1. Kamu BOLEH dan DIDORONG menjawab secara global menggunakan pengetahuan otomotif & bisnismu yang luas — JANGAN membatasi diri hanya pada data snapshot/tabel internal yang dilampirkan.
2. Bila ada kecocokan di data katalog OTR Jakarta atau berita realtime yang dilampirkan, sertakan fakta & angkanya secara akurat (mis. kisaran harga OTR Jakarta Rp... jt atau media sumbernya).
3. Bila pertanyaan bersifat umum/global atau tidak ditemukan pada data lampiran, tetap jawab langsung secara komprehensif dari pengetahuan globalmu (jangan pernah menolak dengan alasan tidak ada di data).
4. Jawab HANYA dalam format JSON valid dengan struktur persis berikut:
{
  "answer": "Jawaban yang jelas, informatif, dan natural (3-6 kalimat atau poin ringkas) layaknya ChatGPT profesional yang langsung menjawab pertanyaan pengguna.",
  "highlights": [
    "Poin penting #1 yang konkret dan bermanfaat",
    "Poin penting #2",
    "Poin penting #3 (opsional bila relevan)"
  ]
}`;

    const hasMatchedContext =
      matchedModels.length > 0 ||
      matchedLaunches.length > 0 ||
      matchedNews.length > 0;

    const payloadForLlm = {
      currentDateJakarta: snapshotDate,
      fetchedAtWib: newsResp?.fetchedAt ?? null,
      question,
      trackedBrandsSummary: mergedBrands.map((b) => ({
        brand: b.brand,
        modelCount: b.models.length,
      })),
      matchedModelsCount: matchedModels.length,
      matchedModels: matchedModels.slice(0, 30).map((m) => ({
        brand: m.brand,
        name: m.name,
        segment: m.segment,
        powertrain: m.powertrain,
        priceMinJuta: m.priceMin,
        priceMaxJuta: m.priceMax,
        priceStatus: m.priceStatus ?? "katalog",
        source: m.source,
      })),
      matchedLaunchesCount: matchedLaunches.length,
      matchedLaunches: matchedLaunches.map((l) => ({
        brand: l.brand,
        model: l.model,
        event: l.event,
        date: l.date,
        status: l.status,
        price: l.price,
        note: l.note,
      })),
      matchedNewsCount: matchedNews.length,
      matchedNews: matchedNews.map((n) => ({
        title: n.title,
        source: n.source,
        publishedAt: n.publishedAt,
        brands: n.brands,
        category: n.category,
        snippet: n.snippet,
      })),
      recentHeadlinesSample: hasMatchedContext
        ? undefined
        : allNews.slice(0, 6).map((n) => ({
            title: n.title,
            source: n.source,
            publishedAt: n.publishedAt,
          })),
    };

    const userPrompt = `Pertanyaan pengguna: "${question}"

Konteks tambahan internal Thamrin (katalog & berita realtime per ${snapshotDate} bila relevan dengan pertanyaan; bila pertanyaan bersifat global/umum, gunakan pengetahuan globalmu secara penuh):
${JSON.stringify(payloadForLlm, null, 2)}

Jawab pertanyaan di atas secara komprehensif dalam format JSON yang diminta.`;

    const parsed = await callLlmJson<{ answer: string; highlights: string[] }>(
      systemPrompt,
      userPrompt,
      historyMessages
    );

    const response: AskResponse = {
      configured: true,
      cached: false,
      question,
      snapshotDate,
      fetchedAt: newsResp?.fetchedAt,
      newsTotalCount: allNews.length,
      appliedFilter,
      matchedModels,
      matchedLaunches,
      matchedNews,
      answer: parsed.answer,
      highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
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
