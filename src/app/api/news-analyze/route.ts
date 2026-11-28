import { NextRequest, NextResponse } from "next/server";
import {
  callLlmJson,
  getLlmConfig,
  hashPayload,
  SUZUKI_ENGINE_FACT_RULE,
} from "@/lib/llm";
import type {
  LiveNewsItem,
  NewsItemAnalysis,
  NewsItemAnalysisResponse,
} from "@/lib/types";

type NewsAnalyzeInput = Pick<
  LiveNewsItem,
  "id" | "title" | "source" | "publishedAt" | "brands" | "category" | "impact" | "snippet" | "link"
>;

export const maxDuration = 60;

const newsAnalyzeCache = new Map<string, NewsItemAnalysisResponse>();

export async function POST(req: NextRequest) {
  const fetchedAt = new Date().toISOString();
  let itemId = "";

  try {
    const body = (await req.json().catch(() => ({}))) as {
      item?: NewsAnalyzeInput;
      forceRefresh?: boolean;
    };

    const item = body.item;
    const forceRefresh = Boolean(body.forceRefresh);

    if (!item || !item.title?.trim()) {
      return NextResponse.json(
        { error: "Data berita tidak lengkap." },
        { status: 400 }
      );
    }

    itemId = item.id || hashPayload(item.title);

    const { configured } = getLlmConfig();
    if (!configured) {
      return NextResponse.json<NewsItemAnalysisResponse>({
        configured: false,
        fetchedAt,
        itemId,
        message: "Fitur AI belum aktif — isi LLM_API_KEY di .env.local",
      });
    }

    const cacheKey = hashPayload({
      id: itemId,
      title: item.title,
      snippet: item.snippet,
      brands: item.brands,
      category: item.category,
    });

    if (!forceRefresh) {
      const cached = newsAnalyzeCache.get(cacheKey);
      if (cached) {
        return NextResponse.json<NewsItemAnalysisResponse>({
          ...cached,
          cached: true,
        });
      }
    }

    const systemPrompt = `Kamu adalah analis intelijen pasar otomotif & Sales Coach senior untuk Thamrin Group (grup dealer resmi Suzuki di Indonesia, khususnya area Sumatera Selatan & Bengkulu).
Tugasmu menganalisis SATU artikel berita kompetitor otomotif yang diberikan dan menyusun insight singkat, tajam, dan langsung dapat ditindaklanjuti oleh tim sales, marketing, serta kepala cabang Thamrin Group.

${SUZUKI_ENGINE_FACT_RULE}

ATURAN KETAT:
1. Analisis berdasarkan judul, ringkasan/snippet, merek terkait, kategori, dan konteks industri otomotif Indonesia.
2. Jangan mengarang klaim angka harga resmi yang tidak tertulis di berita atau pengetahuan mapan.
3. Jawab HANYA dalam format JSON valid persis berikut:
{
  "ringkasanInti": "2-3 kalimat padat yang merangkum inti berita ini dan konteksnya di pasar Indonesia.",
  "dampakPasar": "1-2 kalimat analisis bagaimana berita ini memengaruhi persaingan segmen atau perilaku pembeli.",
  "dampakLevel": "Tinggi" | "Sedang" | "Rendah",
  "ancamanLiniSuzuki": "Penjelasan singkat lini Suzuki mana yang bersinggungan (mis. Fronx / XL7 / Grand Vitara / Ertiga / S-Presso / Carry) atau jelaskan jika tidak langsung bersinggungan.",
  "rekomendasiAksi": [
    "Langkah taktis #1 untuk tim sales / marketing / cabang Thamrin",
    "Langkah taktis #2 yang spesifik",
    "Langkah taktis #3 (opsional)"
  ],
  "poinBicaraSales": "1-2 kalimat argumen persuasif yang siap diucapkan sales Suzuki jika calon pembeli menyinggung berita ini."
}`;

    const userPrompt = `Analisis berita berikut untuk tim Thamrin Group:
${JSON.stringify(
      {
        title: item.title,
        source: item.source,
        publishedAt: item.publishedAt,
        category: item.category,
        impactHint: item.impact,
        brands: item.brands,
        snippet: item.snippet,
        link: item.link,
      },
      null,
      2
    )}

Hasilkan analisis JSON terstruktur sesuai format.`;

    const parsed = await callLlmJson<NewsItemAnalysis>(systemPrompt, userPrompt);

    const normalized: NewsItemAnalysis = {
      ringkasanInti: parsed.ringkasanInti?.trim() || item.snippet,
      dampakPasar:
        parsed.dampakPasar?.trim() ||
        "Perlu dipantau dampaknya terhadap preferensi pembeli di segmen terkait.",
      dampakLevel:
        parsed.dampakLevel === "Tinggi" ||
        parsed.dampakLevel === "Sedang" ||
        parsed.dampakLevel === "Rendah"
          ? parsed.dampakLevel
          : item.impact === "Info"
            ? "Rendah"
            : item.impact,
      ancamanLiniSuzuki:
        parsed.ancamanLiniSuzuki?.trim() ||
        "Belum menunjukkan tekanan langsung ke lini utama Suzuki.",
      rekomendasiAksi: Array.isArray(parsed.rekomendasiAksi)
        ? parsed.rekomendasiAksi.filter((s) => typeof s === "string" && s.trim().length > 0)
        : [],
      poinBicaraSales:
        parsed.poinBicaraSales?.trim() ||
        "Tekankan keunggulan jaringan purna jual, ketersediaan suku cadang, dan nilai jual kembali Suzuki bersama Thamrin Group.",
    };

    const response: NewsItemAnalysisResponse = {
      configured: true,
      cached: false,
      fetchedAt,
      itemId,
      analysis: normalized,
    };

    newsAnalyzeCache.set(cacheKey, response);
    return NextResponse.json<NewsItemAnalysisResponse>(response);
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : "Gagal memanggil LLM";
    return NextResponse.json<NewsItemAnalysisResponse>(
      {
        configured: false,
        fetchedAt,
        itemId,
        message: `Gagal menganalisis berita (${errMsg}).`,
      },
      { status: 200 }
    );
  }
}
