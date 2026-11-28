import { NextRequest, NextResponse } from "next/server";
import { formatPriceRange, getLatestSnapshotDate } from "@/lib/analytics";
import {
  callLlmJson,
  getLlmConfig,
  hashPayload,
  loadCompetitorsData,
  SUZUKI_ENGINE_FACT_RULE,
} from "@/lib/llm";
import { filterBrandsByDateRange } from "@/lib/realtimeModels";
import type { BrandIntelResponse, Powertrain } from "@/lib/types";

export const maxDuration = 60;

const brandCache = new Map<string, BrandIntelResponse>();
const ALL_POWERTRAINS: Powertrain[] = ["EV", "ICE", "Hybrid", "PHEV"];

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      brand?: string;
      dateFrom?: string;
      dateTo?: string;
      newsTitles?: string[];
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
    const scopedBrands = filterBrandsByDateRange(rawBrands, [], dateFrom, dateTo);
    const snapshotDate = getLatestSnapshotDate(rawBrands);

    const target = scopedBrands.find(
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

    const pricedModels = target.models.filter((m) => m.priceMin > 0);
    const unpricedModels = target.models.filter((m) => m.priceMin <= 0);

    const actualPowertrainCounts: Record<string, number> = {};
    const actualSegmentCounts: Record<string, number> = {};
    for (const m of target.models) {
      actualPowertrainCounts[m.powertrain] =
        (actualPowertrainCounts[m.powertrain] ?? 0) + 1;
      actualSegmentCounts[m.segment] =
        (actualSegmentCounts[m.segment] ?? 0) + 1;
    }

    const actualPowertrains = Object.keys(actualPowertrainCounts) as Powertrain[];
    const absentPowertrains = ALL_POWERTRAINS.filter(
      (pt) => !actualPowertrains.includes(pt)
    );

    const sortedPriced = [...pricedModels].sort((a, b) => a.priceMin - b.priceMin);
    const cheapestModel = sortedPriced[0] ?? null;
    const highestModel =
      [...pricedModels].sort((a, b) => b.priceMax - a.priceMax)[0] ?? null;

    const aggregateContext = {
      brand: target.brand,
      totalModels: target.models.length,
      pricedModelsCount: pricedModels.length,
      unpricedModelsCount: unpricedModels.length,
      priceRangeResmi:
        cheapestModel && highestModel
          ? formatPriceRange(cheapestModel.priceMin, highestModel.priceMax)
          : "Belum diumumkan",
      cheapestModel: cheapestModel
        ? `${cheapestModel.name} (${formatPriceRange(cheapestModel.priceMin, cheapestModel.priceMax)})`
        : null,
      highestModel: highestModel
        ? `${highestModel.name} (${formatPriceRange(highestModel.priceMin, highestModel.priceMax)})`
        : null,
      actualPowertrains,
      actualPowertrainCounts,
      powertrainsTidakAdaDiData: absentPowertrains,
      actualSegmentCounts,
      modelsCompact: target.models.map(
        (m) =>
          `${m.name} (${m.segment}, ${m.powertrain}, ${
            m.priceMin > 0
              ? formatPriceRange(m.priceMin, m.priceMax)
              : "Belum diumumkan"
          })`
      ),
      recentLaunches: target.launches
        .slice(0, 3)
        .map((l) => `${l.model} (${l.event}, ${l.status ?? "Resmi"})`),
      recentNewsTitles: Array.isArray(body.newsTitles)
        ? body.newsTitles.slice(0, 3)
        : [],
    };

    const cacheKey = `${target.brand}:${dateFrom}:${dateTo}:${hashPayload(
      aggregateContext
    )}`;
    const cached = brandCache.get(cacheKey);
    if (cached) {
      return NextResponse.json<BrandIntelResponse>({
        ...cached,
        cached: true,
      });
    }

    const systemPrompt = `Kamu adalah analis intelijen kompetitor otomotif untuk Thamrin Group (dealer resmi Suzuki di Indonesia).
Analisis ringkasan agregat satu merek kompetitor berikut dan tulis kartu intelijen singkat & padat dalam Bahasa Indonesia.

${SUZUKI_ENGINE_FACT_RULE}

ATURAN KETAT DATA MEREK:
1. HANYA gunakan jumlah model, rentang harga, segmen, dan powertrain yang tertulis pada objek JSON konteks.
2. BATASI KLAIM POWERTRAIN/VARIAN HANYA pada daftar "actualPowertrains" & "actualPowertrainCounts"! DILARANG KERAS menyebut atau mengklaim merek ini memiliki powertrain yang tercantum di "powertrainsTidakAdaDiData" (mis. jika actualPowertrains hanya ["EV"], dilarang keras menyebut varian ICE/bensin/hybrid!).
3. Abaikan harga model berstatus "Belum diumumkan" saat menyebut rentang harga (jangan tulis Rp0).
4. Jawab HANYA dalam format JSON valid:
{
  "strategiHarga": "1-2 kalimat posisi harga merek ini dengan menyebut rentang harga dari priceRangeResmi.",
  "segmenSasaran": "1-2 kalimat segmen & powertrain aktual berdasarkan actualSegmentCounts dan actualPowertrainCounts.",
  "kekuatanUtama": "1-2 kalimat keunggulan portofolio sesuai data (jumlah tipe, variasi yang benar-benar ada di actualPowertrains, atau launching).",
  "tingkatAncaman": "Rendah" | "Sedang" | "Tinggi",
  "alasanAncaman": "1-2 kalimat alasan tingkat ancaman bagi lini Suzuki (Ertiga, XL7, Fronx, Baleno, Grand Vitara, S-Presso, New Carry) berdasarkan irisan segmen & harga."
}`;

    const userPrompt = `Agregat merek per ${snapshotDate}:\n${JSON.stringify(aggregateContext)}\n\nHasilkan JSON kartu intelijen merek.`;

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
