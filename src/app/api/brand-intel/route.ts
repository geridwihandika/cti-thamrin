import { NextRequest, NextResponse } from "next/server";
import { getLatestSnapshotDate } from "@/lib/analytics";
import { callLlmJson, getLlmConfig, hashPayload, loadCompetitorsData } from "@/lib/llm";
import { fetchLiveCompetitorNews } from "@/lib/news";
import {
  buildMergedDashboardData,
  isIsoWithinDateRange,
  toJakartaYmd,
} from "@/lib/realtimeModels";
import type { BrandIntelResponse } from "@/lib/types";

export const maxDuration = 60;

const brandCache = new Map<string, BrandIntelResponse>();

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      brand?: string;
      dateFrom?: string;
      dateTo?: string;
    };
    const brandName = body.brand?.trim();
    const dateFrom = typeof body.dateFrom === "string" ? body.dateFrom.trim() : "";
    const dateTo = typeof body.dateTo === "string" ? body.dateTo.trim() : "";

    if (!brandName) {
      return NextResponse.json(
        { error: "Parameter 'brand' wajib diisi." },
        { status: 400 }
      );
    }

    const rawBrands = loadCompetitorsData();
    const newsResp = await fetchLiveCompetitorNews(false).catch(() => null);
    const allNewsItems = newsResp?.items ?? [];
    const { mergedBrands } = buildMergedDashboardData(
      rawBrands,
      allNewsItems,
      dateFrom,
      dateTo
    );
    const snapshotDate =
      (newsResp?.fetchedAt ? toJakartaYmd(newsResp.fetchedAt) : "") ||
      getLatestSnapshotDate(mergedBrands);

    const target = mergedBrands.find(
      (b) => b.brand.toLowerCase() === brandName.toLowerCase()
    );

    if (!target) {
      return NextResponse.json(
        { error: `Merek '${brandName}' tidak ditemukan di data.` },
        { status: 404 }
      );
    }

    const { configured } = getLlmConfig();
    if (!configured) {
      return NextResponse.json<BrandIntelResponse>({
        configured: false,
        brand: target.brand,
        snapshotDate,
        message: "Fitur AI belum aktif — isi LLM_API_KEY di .env.local",
      });
    }

    const isDateFiltered = Boolean(dateFrom || dateTo);
    const brandNewsHeadlines = allNewsItems
      .filter(
        (item) =>
          (!isDateFiltered ||
            isIsoWithinDateRange(item.publishedAt, dateFrom, dateTo)) &&
          item.brands.some(
            (b) => b.toLowerCase() === target.brand.toLowerCase()
          )
      )
      .slice(0, 6)
      .map((item) => ({
        title: item.title,
        source: item.source,
        category: item.category,
        publishedAt: item.publishedAt,
      }));

    const cacheKey = `${target.brand}:${dateFrom}:${dateTo}:${hashPayload({
      target,
      brandNewsHeadlines,
    })}`;
    const cached = brandCache.get(cacheKey);
    if (cached) {
      return NextResponse.json<BrandIntelResponse>({
        ...cached,
        cached: true,
      });
    }

    const systemPrompt = `Kamu adalah analis intelijen kompetitor otomotif untuk Thamrin Group (dealer resmi Suzuki & Yamaha di Indonesia).
Analisis data gabungan katalog & berita realtime satu merek mobil kompetitor berikut, lalu tulis kartu intelijen ringkas dalam Bahasa Indonesia.

ATURAN KETAT:
1. HANYA gunakan angka, harga OTR Jakarta (juta Rupiah), nama model, dan berita yang ada di data JSON yang diberikan.
2. JANGAN mengarang model atau harga baru.
3. Jawab HANYA dalam format JSON valid:
{
  "strategiHarga": "Ringkasan posisi & strategi harga merek ini (mis. agresif entry-level, value mid-range, atau premium) dengan menyebut rentang harga dari data.",
  "segmenSasaran": "Segmen utama yang disasar berdasarkan daftar model dan powertrain di data.",
  "kekuatanUtama": "Keunggulan portofolio yang terlihat dari data (jumlah model, variasi powertrain, launching terbaru, atau sorotan berita realtime).",
  "tingkatAncaman": "Rendah" | "Sedang" | "Tinggi",
  "alasanAncaman": "1-2 kalimat alasan tingkat ancaman bagi lini Suzuki (Ertiga, XL7, Fronx, Baleno, Grand Vitara, S-Presso, New Carry) berdasarkan irisan segmen & harga."
}`;

    const dateScopeText = isDateFiltered
      ? ` (filter tanggal ${dateFrom || "..."} s.d. ${dateTo || "..."})`
      : "";
    const userPrompt = `Data gabungan katalog & berita realtime per ${snapshotDate}${dateScopeText}:\n\n${JSON.stringify(
      { ...target, recentNewsHeadlines: brandNewsHeadlines },
      null,
      2
    )}\n\nHasilkan JSON kartu intelijen merek.`;

    const parsed = await callLlmJson<NonNullable<BrandIntelResponse["intel"]>>(
      systemPrompt,
      userPrompt
    );

    const response: BrandIntelResponse = {
      configured: true,
      cached: false,
      brand: target.brand,
      snapshotDate,
      intel: parsed,
    };

    brandCache.set(cacheKey, response);
    return NextResponse.json<BrandIntelResponse>(response);
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Gagal memanggil LLM";
    return NextResponse.json<BrandIntelResponse>(
      {
        configured: false,
        brand: "",
        snapshotDate: getLatestSnapshotDate(),
        message: `Gagal menganalisis merek (${errMsg}). Pastikan konfigurasi LLM di .env.local sudah benar.`,
      },
      { status: 200 }
    );
  }
}
