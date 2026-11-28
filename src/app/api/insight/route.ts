import { NextRequest, NextResponse } from "next/server";
import {
  buildAggregatedSummaryForAI,
  filterCompetitorsByScope,
  getLatestSnapshotDate,
} from "@/lib/analytics";
import { callLlmJson, getLlmConfig, hashPayload, loadCompetitorsData } from "@/lib/llm";
import { fetchLiveCompetitorNews } from "@/lib/news";
import {
  buildMergedDashboardData,
  isIsoWithinDateRange,
  toJakartaYmd,
} from "@/lib/realtimeModels";
import type { InsightFilterScope, InsightResponse } from "@/lib/types";

export const maxDuration = 60;

const insightCache = new Map<string, InsightResponse>();

export async function POST(req: NextRequest) {
  try {
    const scope = (await req.json().catch(() => ({}))) as InsightFilterScope;
    const dateFrom = typeof scope?.dateFrom === "string" ? scope.dateFrom.trim() : "";
    const dateTo = typeof scope?.dateTo === "string" ? scope.dateTo.trim() : "";
    const isDateFiltered = Boolean(dateFrom || dateTo);

    const rawBrands = loadCompetitorsData();
    const newsResp = await fetchLiveCompetitorNews(false).catch(() => null);
    const liveNewsItems = newsResp?.items ?? [];
    const { mergedBrands } = buildMergedDashboardData(
      rawBrands,
      liveNewsItems,
      dateFrom,
      dateTo
    );
    const snapshotDate =
      (newsResp?.fetchedAt ? toJakartaYmd(newsResp.fetchedAt) : "") ||
      getLatestSnapshotDate(mergedBrands);

    const activeSourceBrands = isDateFiltered
      ? mergedBrands.filter((b) => b.models.length > 0)
      : mergedBrands;

    const { filteredBrands, matchedModels, scopeLabel } = filterCompetitorsByScope(
      activeSourceBrands,
      scope
    );
    const nonEmptyBrands = filteredBrands.filter((b) => b.models.length > 0);
    const activeBrandCount = nonEmptyBrands.length;
    const effectiveScopeLabel = isDateFiltered
      ? `${scopeLabel} (${dateFrom || "..."} s.d. ${dateTo || "..."})`
      : scopeLabel;

    if (matchedModels.length === 0) {
      return NextResponse.json<InsightResponse>({
        configured: false,
        snapshotDate,
        scopeLabel: effectiveScopeLabel,
        analyzedModelCount: 0,
        analyzedBrandCount: 0,
        message: "Tidak ada tipe yang cocok dengan filter aktif untuk dianalisis.",
      });
    }

    const summary = buildAggregatedSummaryForAI(nonEmptyBrands);
    const scopedNewsItems = isDateFiltered
      ? liveNewsItems.filter((n) =>
          isIsoWithinDateRange(n.publishedAt, dateFrom, dateTo)
        )
      : liveNewsItems;
    const recentNewsHeadlines = scopedNewsItems.slice(0, 8).map((n) => ({
      title: n.title,
      source: n.source,
      category: n.category,
      brands: n.brands,
      publishedAt: n.publishedAt,
    }));
    const dataHash = hashPayload({
      scopeLabel: effectiveScopeLabel,
      dateFrom,
      dateTo,
      summary,
      recentNewsHeadlines,
    });

    const { configured } = getLlmConfig();
    if (!configured) {
      return NextResponse.json<InsightResponse>({
        configured: false,
        snapshotDate,
        dataHash,
        scopeLabel: effectiveScopeLabel,
        analyzedModelCount: matchedModels.length,
        analyzedBrandCount: activeBrandCount,
        message: "Fitur AI belum aktif — isi LLM_API_KEY di .env.local",
      });
    }

    const cached = insightCache.get(dataHash);
    if (cached) {
      return NextResponse.json<InsightResponse>({
        ...cached,
        cached: true,
      });
    }

    const systemPrompt = `Kamu adalah analis intelijen pasar otomotif senior untuk Thamrin Group (grup dealer resmi Suzuki & Yamaha di Indonesia).
Tugasmu menganalisis data agregat merek mobil China di Indonesia (harga OTR Jakarta, satuan juta Rupiah) sesuai cakupan filter yang diminta dan menulis ringkasan eksekutif dalam Bahasa Indonesia yang tajam, terstruktur, dan langsung bisa ditindaklanjuti oleh tim sales & marketing Thamrin Group.

ATURAN KETAT:
1. HANYA gunakan angka, nama merek, nama model, dan rentang harga yang ada pada data JSON yang diberikan.
2. JANGAN mengarang harga, spesifikasi, angka penjualan, atau menyebut model di luar cakupan data yang diberikan.
3. Jawab HANYA dalam format JSON valid dengan struktur persis berikut:
{
  "ringkasanPasar": "2-3 kalimat ringkasan pergerakan pasar mobil China pada cakupan ini berdasarkan angka di data.",
  "segmenPalingPanas": [
    { "segmen": "Nama segmen & rentang harga", "alasan": "Alasan padat dengan menyebut jumlah model/merek dari data" }
  ],
  "tigaAncamanUtama": [
    { "judul": "Judul singkat ancaman", "detail": "Penjelasan konkret dengan angka dari data dan kaitannya dengan lini Suzuki", "dampak": "Tinggi" | "Sedang" | "Rendah" }
  ],
  "rekomendasiAksi": [
    { "target": "Tim Sales" | "Tim Marketing" | "Manajemen Cabang", "aksi": "Langkah taktis yang spesifik dan terukur", "prioritas": "Segera" | "Jangka Pendek" | "Menengah" }
  ]
}`;

    const userPrompt = `Cakupan analisis: ${effectiveScopeLabel} (${matchedModels.length} tipe dari ${activeBrandCount} merek).
Fokuskan ringkasan, segmen terpanas, ancaman utama, dan rekomendasi aksi secara ketat hanya pada data dalam cakupan ini (jangan mengarang atau memasukkan tipe di luar cakupan ini).

Berikut data gabungan katalog & berita realtime per ${snapshotDate} (juta Rupiah):\n\n${JSON.stringify(
      { ...summary, recentNewsHeadlines },
      null,
      2
    )}\n\nHasilkan analisis JSON terstruktur sesuai instruksi.`;

    const parsed = await callLlmJson<NonNullable<InsightResponse["insight"]>>(
      systemPrompt,
      userPrompt
    );

    const response: InsightResponse = {
      configured: true,
      cached: false,
      snapshotDate,
      dataHash,
      scopeLabel: effectiveScopeLabel,
      analyzedModelCount: matchedModels.length,
      analyzedBrandCount: activeBrandCount,
      insight: parsed,
    };

    insightCache.set(dataHash, response);
    return NextResponse.json<InsightResponse>(response);
  } catch (error) {
    const brands = loadCompetitorsData();
    const snapshotDate = getLatestSnapshotDate(brands);
    const errMsg = error instanceof Error ? error.message : "Gagal memanggil LLM";
    return NextResponse.json<InsightResponse>(
      {
        configured: false,
        snapshotDate,
        message: `Gagal menghasilkan insight AI (${errMsg}). Pastikan LLM_API_KEY, LLM_BASE_URL, dan LLM_MODEL di .env.local sudah benar.`,
      },
      { status: 200 }
    );
  }
}
