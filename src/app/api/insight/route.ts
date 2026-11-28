import { NextRequest, NextResponse } from "next/server";
import {
  buildAggregatedSummaryForAI,
  filterCompetitorsByScope,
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
import {
  filterBrandsByDateRange,
  isIsoWithinDateRange,
} from "@/lib/realtimeModels";
import type { InsightFilterScope, InsightResponse } from "@/lib/types";

export const maxDuration = 60;

const insightCache = new Map<string, InsightResponse>();

export async function POST(req: NextRequest) {
  try {
    const scope = (await req.json().catch(() => ({}))) as InsightFilterScope;
    const dateFrom = typeof scope?.dateFrom === "string" ? scope.dateFrom.trim() : "";
    const dateTo = typeof scope?.dateTo === "string" ? scope.dateTo.trim() : "";
    const forceRefresh = Boolean(scope?.forceRefresh);
    const isDateFiltered = Boolean(dateFrom || dateTo);

    // Single source of truth for models & prices: data/competitors.json
    const rawBrands = loadCompetitorsData();
    const dateScopedCatalog = filterBrandsByDateRange(rawBrands, [], dateFrom, dateTo);
    const activeSourceBrands = isDateFiltered
      ? dateScopedCatalog.filter((b) => b.models.length > 0)
      : dateScopedCatalog;

    const snapshotDate = getLatestSnapshotDate(rawBrands);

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

    const newsResp = await fetchLiveCompetitorNews(false).catch(() => null);
    const liveNewsItems = newsResp?.items ?? [];
    const scopedNewsItems = isDateFiltered
      ? liveNewsItems.filter((n) =>
          isIsoWithinDateRange(n.publishedAt, dateFrom, dateTo)
        )
      : liveNewsItems;
    const recentNewsHeadlines = scopedNewsItems.slice(0, 6).map((n) => ({
      title: n.title,
      source: n.source,
      category: n.category,
      brands: n.brands,
      publishedAt: n.publishedAt,
    }));

    const summary = buildAggregatedSummaryForAI(nonEmptyBrands);
    const dataHash = hashPayload({
      v: 2,
      scopeLabel: effectiveScopeLabel,
      dateFrom,
      dateTo,
      summary,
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

    if (!forceRefresh) {
      const cached = insightCache.get(dataHash);
      if (cached) {
        return NextResponse.json<InsightResponse>({
          ...cached,
          cached: true,
        });
      }
    }

    const generatedAtIso = new Date().toISOString();

    const systemPrompt = `Kamu adalah analis intelijen pasar otomotif senior untuk Thamrin Group (grup dealer resmi Suzuki di Indonesia).
Tugasmu menganalisis data agregat kompetitor dari data katalog resmi dashboard CTI (harga OTR Jakarta dalam juta Rupiah) sesuai cakupan filter yang diminta dan menulis ringkasan eksekutif dalam Bahasa Indonesia yang akurat dan langsung bisa ditindaklanjuti.

${SUZUKI_ENGINE_FACT_RULE}

ATURAN KETAT AKURASI DATA (WAJIB DIPATUHI):
1. HANYA gunakan angka, jumlah tipe, jumlah merek, jumlah segmen per merek, jumlah powertrain, dan rentang harga yang tertulis persis pada JSON masukan. DILARANG mengarang atau menebak angka sendiri!
2. Jumlah segmen per merek (mis. jumlah SUV milik Chery/BYD/Wuling) WAJIB dibaca persis dari "brandSummaries[].segments" dan "bySegment.SUV.topBrands".
3. Untuk "segmenPalingPanas", WAJIB mengacu pada objek "hotSegments" di JSON masukan:
   - Kategori "Hatchback EV Rp230–420 Juta" murni hanya berisi mobil listrik (EV) — DILARANG memasukkan atau menghitung varian ICE di dalamnya!
   - Kategori "EV Entry (< Rp250 Juta)" rentang harganya wajib konsisten di bawah Rp250 juta sesuai "minPriceJuta"–"maxPriceJuta" di "hotSegments" (mis. Rp155–245 juta; JANGAN menulis rentang melewati Rp250 juta seperti Rp155–307 juta!).
   - DILARANG menulis rentang harga mulai dari Rp0 (tipe tanpa harga sudah dipisahkan ke "unpricedModelsCount" / "Belum diumumkan").
4. Jawab HANYA dalam format JSON valid dengan struktur persis berikut:
{
  "ringkasanPasar": "2-3 kalimat ringkasan pergerakan pasar pada cakupan ini berdasarkan angka persis di data.",
  "segmenPalingPanas": [
    { "segmen": "Nama segmen & rentang harga persis dari hotSegments", "alasan": "Alasan padat dengan menyebut jumlah model, jumlah merek, rentang harga, dan contoh model dari hotSegments" }
  ],
  "tigaAncamanUtama": [
    { "judul": "Judul singkat ancaman", "detail": "Penjelasan konkret dengan angka akurat dari brandSummaries/bySegment dan kaitannya dengan lini Suzuki", "dampak": "Tinggi" | "Sedang" | "Rendah" }
  ],
  "rekomendasiAksi": [
    { "target": "Tim Sales" | "Tim Marketing" | "Manajemen Cabang", "aksi": "Langkah taktis yang spesifik dan terukur", "prioritas": "Segera" | "Jangka Pendek" | "Menengah" }
  ]
}`;

    const userPrompt = `Waktu generate: ${generatedAtIso}
Cakupan analisis: ${effectiveScopeLabel} (${matchedModels.length} tipe dari ${activeBrandCount} merek).
Data agregat terverifikasi per ${snapshotDate} (satuan juta Rupiah):
${JSON.stringify({ ...summary, recentNewsHeadlines })}

Hasilkan analisis JSON terstruktur yang 100% konsisten dengan angka di atas.`;

    const parsed = await callLlmJson<NonNullable<InsightResponse["insight"]>>(
      systemPrompt,
      userPrompt,
      [],
      { temperature: forceRefresh ? 0.45 : 0.2 }
    );

    const response: InsightResponse = {
      configured: true,
      cached: false,
      snapshotDate,
      fetchedAt: generatedAtIso,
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
