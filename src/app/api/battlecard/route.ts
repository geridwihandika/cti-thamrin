import { NextRequest, NextResponse } from "next/server";
import { formatPriceRange, getLatestSnapshotDate } from "@/lib/analytics";
import { buildSalesBattlecardTemplate } from "@/lib/digest";
import {
  callLlmJson,
  getLlmConfig,
  hashPayload,
  loadCompetitorsData,
} from "@/lib/llm";
import { getSuzukiRivalInfo } from "@/lib/realtimeModels";
import type {
  BattlecardResponse,
  FlatModel,
  SalesBattlecard,
} from "@/lib/types";

export const maxDuration = 60;

const battlecardCache = new Map<string, BattlecardResponse>();

export async function POST(req: NextRequest) {
  let targetModel: FlatModel | undefined;
  let regionLabel = "Nasional";
  let otrOffsetJuta = 0;

  try {
    const body = (await req.json().catch(() => ({}))) as {
      model?: FlatModel;
      peers?: FlatModel[];
      regionLabel?: string;
      otrOffsetJuta?: number;
    };

    targetModel = body.model;
    if (!targetModel || !targetModel.brand || !targetModel.name) {
      return NextResponse.json(
        { error: "Data model tidak lengkap." },
        { status: 400 }
      );
    }

    regionLabel = body.regionLabel?.trim() || "Nasional";
    otrOffsetJuta = Number.isFinite(body.otrOffsetJuta)
      ? Number(body.otrOffsetJuta)
      : 0;
    const peers = Array.isArray(body.peers) ? body.peers.slice(0, 6) : [];

    const brands = loadCompetitorsData();
    const snapshotDate = getLatestSnapshotDate(brands);
    const rival = getSuzukiRivalInfo(targetModel);
    const fallbackCard = buildSalesBattlecardTemplate(
      targetModel,
      regionLabel,
      otrOffsetJuta,
      peers
    );

    const { configured } = getLlmConfig();
    if (!configured) {
      return NextResponse.json<BattlecardResponse>({
        configured: false,
        sourceMode: "template",
        brand: targetModel.brand,
        model: targetModel.name,
        regionLabel,
        otrOffsetJuta,
        snapshotDate,
        message: "Mode template aktif (LLM_API_KEY belum dikonfigurasi).",
        battlecard: fallbackCard,
      });
    }

    const cacheKey = hashPayload({
      id: targetModel.id,
      priceMin: targetModel.priceMin,
      priceMax: targetModel.priceMax,
      regionLabel,
      otrOffsetJuta,
      newsTitle: targetModel.latestNewsTitle ?? "",
    });
    const cached = battlecardCache.get(cacheKey);
    if (cached) {
      return NextResponse.json<BattlecardResponse>({
        ...cached,
        cached: true,
      });
    }

    const systemPrompt = `Kamu adalah Sales Coach & Product Strategist senior untuk Thamrin Group (grup dealer resmi Suzuki di Indonesia).
Tugasmu menyusun BATTLECARD SALES 1-HALAMAN yang tajam, praktis, dan langsung bisa dipakai sales Suzuki di showroom maupun disalin ke WhatsApp grup cabang.

ATURAN KETAT:
1. HANYA gunakan angka harga OTR, nama model, segmen, powertrain, dan berita yang tertulis di JSON data masukan.
2. JANGAN mengarang harga resmi Suzuki, spesifikasi baterai/HP, atau program promo yang tidak ada di data.
3. Jawab HANYA JSON valid dengan struktur persis berikut:
{
  "posisiHarga": "1-2 kalimat perbandingan posisi harga model kompetitor di wilayah aktif vs model termurah segmennya.",
  "keunggulanSuzuki": ["Poin 1 kekuatan Suzuki + after-sales Thamrin", "Poin 2", "Poin 3"],
  "titikWaspadaKompetitor": ["Poin 1 daya tarik kompetitor yang perlu diantisipasi sales", "Poin 2"],
  "skripShowroom": [
    { "pertanyaanBuyer": "Keberatan umum calon pembeli di showroom", "jawabanSales": "Jawaban persuasif dan elegan untuk sales Suzuki" },
    { "pertanyaanBuyer": "Pertanyaan kedua", "jawabanSales": "Jawaban kedua" }
  ]
}`;

    const contextPayload = {
      model: {
        brand: targetModel.brand,
        name: targetModel.name,
        segment: targetModel.segment,
        powertrain: targetModel.powertrain,
        priceLabel:
          targetModel.priceMin > 0
            ? formatPriceRange(targetModel.priceMin, targetModel.priceMax)
            : "Belum rilis harga resmi",
        priceMinJuta: targetModel.priceMin,
        priceMaxJuta: targetModel.priceMax,
        diffFromCheapestJuta: targetModel.diffFromCheapest,
        isCheapestInSegment: targetModel.isCheapestInSegment,
        latestNewsTitle: targetModel.latestNewsTitle ?? null,
      },
      suzukiRival: rival,
      otrRegion: { regionLabel, offsetVsJakartaJuta: otrOffsetJuta },
      nearestSegmentPeers: peers.map((p) => ({
        brand: p.brand,
        name: p.name,
        powertrain: p.powertrain,
        priceMinJuta: p.priceMin,
        priceMaxJuta: p.priceMax,
      })),
    };

    const aiPartial = await callLlmJson<Partial<SalesBattlecard>>(
      systemPrompt,
      `Susun battlecard sales Thamrin Group untuk data berikut:\n${JSON.stringify(contextPayload, null, 2)}`
    );

    const mergedCard: SalesBattlecard = {
      suzukiLine: rival.suzukiLine,
      pressureLabel: rival.pressureLabel,
      posisiHarga: aiPartial.posisiHarga?.trim() || fallbackCard.posisiHarga,
      kompetitorTerdekat: fallbackCard.kompetitorTerdekat,
      keunggulanSuzuki:
        Array.isArray(aiPartial.keunggulanSuzuki) &&
        aiPartial.keunggulanSuzuki.length > 0
          ? aiPartial.keunggulanSuzuki
          : fallbackCard.keunggulanSuzuki,
      titikWaspadaKompetitor:
        Array.isArray(aiPartial.titikWaspadaKompetitor) &&
        aiPartial.titikWaspadaKompetitor.length > 0
          ? aiPartial.titikWaspadaKompetitor
          : fallbackCard.titikWaspadaKompetitor,
      skripShowroom:
        Array.isArray(aiPartial.skripShowroom) &&
        aiPartial.skripShowroom.length > 0
          ? aiPartial.skripShowroom
          : fallbackCard.skripShowroom,
      pesanWhatsapp: "",
    };

    const priceTag =
      targetModel.priceMin > 0
        ? formatPriceRange(targetModel.priceMin, targetModel.priceMax)
        : "Belum rilis harga";

    mergedCard.pesanWhatsapp = [
      `*BATTLECARD SALES THAMRIN — ${targetModel.brand.toUpperCase()} ${targetModel.name.toUpperCase()}*`,
      `• Lawan Lini Suzuki: *${mergedCard.suzukiLine}* (${mergedCard.pressureLabel})`,
      `• Segmen / Powertrain: ${targetModel.segment} · ${targetModel.powertrain}`,
      `• Harga (${regionLabel}): *${priceTag}*`,
      ``,
      `*Posisi Harga:*`,
      mergedCard.posisiHarga,
      ``,
      `*Keunggulan Lini Suzuki & Thamrin:*`,
      ...mergedCard.keunggulanSuzuki.map((k, idx) => `${idx + 1}. ${k}`),
      ``,
      `*Skrip Cepat Showroom:*`,
      ...mergedCard.skripShowroom.map(
        (s) => `Q: ${s.pertanyaanBuyer}\nA: ${s.jawabanSales}`
      ),
      ...(targetModel.latestNewsUrl
        ? [``, `Sumber berita: ${targetModel.latestNewsUrl}`]
        : []),
    ].join("\n");

    const result: BattlecardResponse = {
      configured: true,
      sourceMode: "ai",
      cached: false,
      brand: targetModel.brand,
      model: targetModel.name,
      regionLabel,
      otrOffsetJuta,
      snapshotDate,
      battlecard: mergedCard,
    };

    battlecardCache.set(cacheKey, result);
    return NextResponse.json<BattlecardResponse>(result);
  } catch (error) {
    if (!targetModel) {
      return NextResponse.json(
        { error: "Gagal memproses battlecard." },
        { status: 500 }
      );
    }
    const brands = loadCompetitorsData();
    const snapshotDate = getLatestSnapshotDate(brands);
    const fallbackCard = buildSalesBattlecardTemplate(
      targetModel,
      regionLabel,
      otrOffsetJuta,
      []
    );
    const errMsg = error instanceof Error ? error.message : "LLM tidak tersedia";
    return NextResponse.json<BattlecardResponse>({
      configured: false,
      sourceMode: "template",
      brand: targetModel.brand,
      model: targetModel.name,
      regionLabel,
      otrOffsetJuta,
      snapshotDate,
      message: `Fallback template (${errMsg})`,
      battlecard: fallbackCard,
    });
  }
}
