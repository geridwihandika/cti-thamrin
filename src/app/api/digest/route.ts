import { NextRequest, NextResponse } from "next/server";
import { formatNumberID } from "@/lib/analytics";
import { buildWeeklyDigestSummary } from "@/lib/digest";
import {
  callLlmJson,
  getLlmConfig,
  hashPayload,
  SUZUKI_ENGINE_FACT_RULE,
} from "@/lib/llm";
import type {
  FlatModel,
  LiveNewsItem,
  WeeklyDigestResponse,
  WeeklyDigestSummary,
} from "@/lib/types";

export const maxDuration = 60;

const digestCache = new Map<string, WeeklyDigestResponse>();

export async function POST(req: NextRequest) {
  let baseDigest: WeeklyDigestSummary | null = null;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      models?: FlatModel[];
      newsItems?: LiveNewsItem[];
      regionLabel?: string;
      otrOffsetJuta?: number;
      dateFrom?: string;
      dateTo?: string;
      enhanceWithAi?: boolean;
    };

    const models = Array.isArray(body.models) ? body.models : [];
    const newsItems = Array.isArray(body.newsItems) ? body.newsItems : [];
    const regionLabel = body.regionLabel?.trim() || "Nasional";
    const otrOffsetJuta = Number.isFinite(body.otrOffsetJuta)
      ? Number(body.otrOffsetJuta)
      : 0;

    baseDigest = buildWeeklyDigestSummary({
      models,
      newsItems,
      regionLabel,
      otrOffsetJuta,
      dateFrom: body.dateFrom,
      dateTo: body.dateTo,
    });

    const { configured } = getLlmConfig();
    if (!body.enhanceWithAi || !configured) {
      return NextResponse.json<WeeklyDigestResponse>({
        configured,
        sourceMode: "template",
        digest: baseDigest,
      });
    }

    const cacheKey = hashPayload({
      periodLabel: baseDigest.periodLabel,
      regionLabel,
      otrOffsetJuta,
      totalModels: baseDigest.totalModels,
      topTitles: baseDigest.topMovements.map((m) => m.title),
      pressures: baseDigest.suzukiLinePressures,
    });

    const cached = digestCache.get(cacheKey);
    if (cached) {
      return NextResponse.json<WeeklyDigestResponse>({
        ...cached,
        cached: true,
      });
    }

    const systemPrompt = `Kamu adalah Direktur Strategi Pasar untuk Thamrin Group (dealer resmi Suzuki).
Susun ringkasan eksekutif mingguan (Weekly Competitor Digest) yang ringkas, berbasis angka faktual dari JSON, dan siap dibaca Kepala Cabang / Tim Marketing / Tim Sales.

${SUZUKI_ENGINE_FACT_RULE}

ATURAN KETAT:
1. HANYA gunakan angka, nama model, nama lini Suzuki, wilayah OTR, dan judul berita yang ada di JSON masukan.
2. Jawab HANYA JSON valid:
{
  "executiveHeadline": "2 kalimat ringkasan situasi pasar minggu ini untuk rapat manajemen Thamrin.",
  "recommendedActions": [
    { "target": "Tim Sales", "aksi": "Langkah konkret & spesifik minggu ini" },
    { "target": "Tim Marketing", "aksi": "Langkah promo / komunikasi minggu ini" },
    { "target": "Manajemen Cabang", "aksi": "Kebijakan stok / pameran / harga minggu ini" }
  ]
}`;

    const aiPayload = {
      periodLabel: baseDigest.periodLabel,
      regionLabel: baseDigest.regionLabel,
      otrOffsetJuta: baseDigest.otrOffsetJuta,
      totalModels: baseDigest.totalModels,
      totalBrands: baseDigest.totalBrands,
      newFromNewsCount: baseDigest.newFromNewsCount,
      updatedPriceCount: baseDigest.updatedPriceCount,
      suzukiLinePressures: baseDigest.suzukiLinePressures,
      topMovements: baseDigest.topMovements.map((m) => ({
        title: m.title,
        category: m.category,
        impact: m.impact,
        brands: m.brands,
      })),
    };

    const parsed = await callLlmJson<{
      executiveHeadline?: string;
      recommendedActions?: WeeklyDigestSummary["recommendedActions"];
    }>(
      systemPrompt,
      `Buat ringkasan eksekutif & aksi mingguan dari data berikut:\n${JSON.stringify(aiPayload, null, 2)}`
    );

    const headline =
      parsed.executiveHeadline?.trim() || baseDigest.executiveHeadline;
    const actions =
      Array.isArray(parsed.recommendedActions) &&
      parsed.recommendedActions.length > 0
        ? parsed.recommendedActions
        : baseDigest.recommendedActions;

    const offsetText =
      otrOffsetJuta === 0
        ? "Basis Jakarta"
        : `${otrOffsetJuta > 0 ? "+" : ""}Rp${otrOffsetJuta} jt`;

    const enhancedDigest: WeeklyDigestSummary = {
      ...baseDigest,
      executiveHeadline: headline,
      recommendedActions: actions,
      whatsappText: [
        `*SUMMARY KOMPETITOR — THAMRIN GROUP*`,
        `Periode: ${baseDigest.periodLabel}`,
        `Cakupan: ${baseDigest.totalModels} tipe · ${baseDigest.totalBrands} merek · ${baseDigest.realtimeNewsCount} berita terpantau`,
        ``,
        `*Ringkasan Eksekutif (AI):*`,
        headline,
        ``,
        `*Tekanan Teratas ke Lini Suzuki:*`,
        ...baseDigest.suzukiLinePressures.slice(0, 5).map(
          (p, i) =>
            `${i + 1}. *${p.suzukiLine}*: ${p.totalModels} tipe (${p.headToHeadCount} tekanan langsung) · Termurah: ${p.cheapestModel}${p.cheapestPriceMin > 0 ? ` (Rp${formatNumberID(p.cheapestPriceMin)} jt)` : ""}`
        ),
        ``,
        `*Fokus Aksi Mingguan:*`,
        ...actions.map((a) => `• *${a.target}*: ${a.aksi}`),
      ].join("\n"),
      markdownText: [
        `# Summary Kompetitor — Thamrin Group`,
        ``,
        `- **Periode:** ${baseDigest.periodLabel}`,
        `- **Cakupan Data:** ${baseDigest.totalModels} tipe dari ${baseDigest.totalBrands} merek`,
        ``,
        `## Ringkasan Eksekutif`,
        headline,
        ``,
        `## Tekanan Kompetitor per Lini Suzuki`,
        `| Lini Suzuki | Total Tipe | Tekanan Langsung | Tipe Termurah |`,
        `| --- | ---: | ---: | --- |`,
        ...baseDigest.suzukiLinePressures.map(
          (p) =>
            `| ${p.suzukiLine} | ${p.totalModels} | ${p.headToHeadCount} | ${p.cheapestModel}${p.cheapestPriceMin > 0 ? ` (Rp${formatNumberID(p.cheapestPriceMin)} jt)` : ""} |`
        ),
        ``,
        `## Rekomendasi Aksi Mingguan`,
        ...actions.map((a) => `- **${a.target}:** ${a.aksi}`),
        ``,
      ].join("\n"),
    };

    const result: WeeklyDigestResponse = {
      configured: true,
      sourceMode: "ai",
      cached: false,
      digest: enhancedDigest,
    };
    digestCache.set(cacheKey, result);
    return NextResponse.json<WeeklyDigestResponse>(result);
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Gagal memanggil AI";
    if (baseDigest) {
      return NextResponse.json<WeeklyDigestResponse>({
        configured: false,
        sourceMode: "template",
        message: `Menggunakan ringkasan terstruktur (${errMsg})`,
        digest: baseDigest,
      });
    }
    return NextResponse.json(
      { error: "Gagal menyusun Weekly Digest." },
      { status: 500 }
    );
  }
}
