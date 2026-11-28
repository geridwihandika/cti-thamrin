import { NextRequest, NextResponse } from "next/server";
import {
  callLlmJson,
  getLlmConfig,
  hashPayload,
  SUZUKI_ENGINE_FACT_RULE,
} from "@/lib/llm";
import { fetchLiveCompetitorNews } from "@/lib/news";
import type { LiveNewsItem, NewsBriefResponse } from "@/lib/types";

type NewsBriefInputItem = Pick<
  LiveNewsItem,
  "title" | "source" | "publishedAt" | "brands" | "category" | "impact"
>;

export const maxDuration = 60;

const briefCache = new Map<string, NewsBriefResponse>();

export async function POST(req: NextRequest) {
  const fetchedAt = new Date().toISOString();
  let scopeLabel = "Semua Berita Live";
  let articleCount = 0;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      brand?: string;
      category?: string;
      items?: NewsBriefInputItem[];
    };

    const brandFilter =
      body.brand && body.brand !== "all" ? body.brand.trim() : undefined;
    const categoryFilter =
      body.category && body.category !== "all"
        ? body.category.trim()
        : undefined;

    const parts: string[] = [];
    if (brandFilter) parts.push(`Merek: ${brandFilter}`);
    if (categoryFilter) parts.push(`Kategori: ${categoryFilter}`);
    if (parts.length > 0) scopeLabel = parts.join(" · ");

    let sourceItems: NewsBriefInputItem[] = Array.isArray(body.items)
      ? body.items
      : [];

    if (sourceItems.length === 0) {
      const liveData = await fetchLiveCompetitorNews(false);
      sourceItems = liveData.items.filter((item) => {
        if (brandFilter && !item.brands.includes(brandFilter)) return false;
        if (categoryFilter && item.category !== categoryFilter) return false;
        return true;
      });
    }

    const topItems = sourceItems.slice(0, 20);
    articleCount = topItems.length;

    if (topItems.length === 0) {
      return NextResponse.json<NewsBriefResponse>({
        configured: false,
        fetchedAt,
        scopeLabel,
        articleCount: 0,
        message: "Tidak ada berita pada cakupan filter saat ini untuk diringkas.",
      });
    }

    const { configured } = getLlmConfig();
    if (!configured) {
      return NextResponse.json<NewsBriefResponse>({
        configured: false,
        fetchedAt,
        scopeLabel,
        articleCount,
        message: "Fitur AI belum aktif — isi LLM_API_KEY di .env.local",
      });
    }

    const cacheKey = hashPayload({
      scopeLabel,
      titles: topItems.map((i) => i.title),
    });
    const cached = briefCache.get(cacheKey);
    if (cached) {
      return NextResponse.json<NewsBriefResponse>({
        ...cached,
        cached: true,
      });
    }

    const systemPrompt = `Kamu adalah analis intelijen pasar otomotif senior untuk Thamrin Group (grup dealer resmi Suzuki & Yamaha di Indonesia).
Tugasmu membaca daftar headline berita otomotif terkini tentang kompetitor mobil China di Indonesia dan menyusun briefing cepat dalam Bahasa Indonesia untuk tim sales, marketing, dan manajemen cabang.

${SUZUKI_ENGINE_FACT_RULE}

ATURAN KETAT:
1. HANYA rujuk berita, nama merek, model, acara, dan fakta yang tertulis pada daftar headline JSON yang diberikan.
2. JANGAN mengarang harga, tanggal rilis, angka penjualan, atau klaim yang tidak ada di headline.
3. Jawab HANYA dalam format JSON valid dengan struktur persis berikut:
{
  "headlineUtama": "1-2 kalimat ringkasan tren berita terpenting dari daftar headline ini.",
  "sinyalPenting": [
    {
      "merek": "Nama merek kompetitor",
      "kategori": "Launching | Harga & Promo | Strategi & Dealer | Rumor & Bocoran",
      "ringkasan": "Ringkasan singkat (1 kalimat) berdasarkan headline yang tersedia."
    }
  ],
  "tindakanSalesMarketing": [
    {
      "tim": "Tim Sales" | "Tim Marketing" | "Manajemen Cabang",
      "aksi": "Langkah antisipasi konkret untuk menghadapi berita/pergerakan tersebut bagi lini Suzuki."
    }
  ]
}`;

    const userPrompt = `Cakupan berita: ${scopeLabel} (${topItems.length} artikel terbaru).\n\nDaftar headline berita kompetitor:\n${JSON.stringify(
      topItems.map((i) => ({
        title: i.title,
        source: i.source,
        publishedAt: i.publishedAt,
        brands: i.brands,
        category: i.category,
        impact: i.impact,
      })),
      null,
      2
    )}\n\nSusun briefing JSON terstruktur sesuai instruksi.`;

    const parsed = await callLlmJson<NonNullable<NewsBriefResponse["brief"]>>(
      systemPrompt,
      userPrompt
    );

    const response: NewsBriefResponse = {
      configured: true,
      cached: false,
      fetchedAt,
      scopeLabel,
      articleCount,
      brief: parsed,
    };

    briefCache.set(cacheKey, response);
    return NextResponse.json<NewsBriefResponse>(response);
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Gagal memanggil LLM";
    return NextResponse.json<NewsBriefResponse>(
      {
        configured: false,
        fetchedAt,
        scopeLabel,
        articleCount,
        message: `Gagal merangkum berita (${errMsg}). Pastikan konfigurasi LLM di .env.local sudah benar.`,
      },
      { status: 200 }
    );
  }
}
