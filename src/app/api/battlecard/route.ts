import { NextRequest, NextResponse } from "next/server";
import {
  flattenModels,
  formatNumberID,
  formatPriceRange,
  getLatestSnapshotDate,
} from "@/lib/analytics";
import { buildSalesBattlecardTemplate } from "@/lib/digest";
import {
  callLlmJson,
  getLlmConfig,
  hashPayload,
  loadCompetitorsData,
  SUZUKI_ENGINE_FACT_RULE,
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

    const brands = loadCompetitorsData();
    const snapshotDate = getLatestSnapshotDate(brands);
    const allCatalogModels = flattenModels(brands);
    const pricedSegmentModels = allCatalogModels
      .filter((m) => m.segment === targetModel!.segment && m.priceMin > 0)
      .sort((a, b) => a.priceMin - b.priceMin);
    const cheapestInSegmentModel = pricedSegmentModels[0] ?? null;

    const rawPeers = Array.isArray(body.peers) && body.peers.length > 0
      ? body.peers.filter((p) => p.priceMin > 0).slice(0, 6)
      : pricedSegmentModels
          .filter((m) => m.id !== targetModel!.id)
          .sort((a, b) =>
            targetModel!.priceMin > 0
              ? Math.abs(a.priceMin - targetModel!.priceMin) -
                Math.abs(b.priceMin - targetModel!.priceMin)
              : a.priceMin - b.priceMin
          )
          .slice(0, 6);

    const rival = getSuzukiRivalInfo(targetModel);
    const fallbackCard = buildSalesBattlecardTemplate(
      targetModel,
      regionLabel,
      otrOffsetJuta,
      rawPeers,
      cheapestInSegmentModel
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
      v: 2,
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

    const exactDiffVsCheapest =
      cheapestInSegmentModel && targetModel.priceMin > 0
        ? Number((targetModel.priceMin - cheapestInSegmentModel.priceMin).toFixed(1))
        : null;

    const selisihVsTermurahSegmenFinal =
      targetModel.priceMin <= 0
        ? "Belum diumumkan"
        : !cheapestInSegmentModel || exactDiffVsCheapest === null || exactDiffVsCheapest <= 0
          ? `${targetModel.brand} ${targetModel.name} adalah model termurah di segmen ${targetModel.segment} (selisih Rp0 jt)`
          : `${targetModel.brand} ${targetModel.name} terpaut +Rp${formatNumberID(exactDiffVsCheapest)} jt di atas model termurah segmen ${targetModel.segment} yaitu ${cheapestInSegmentModel.brand} ${cheapestInSegmentModel.name} (${formatPriceRange(cheapestInSegmentModel.priceMin, cheapestInSegmentModel.priceMax)})`;

    const peersWithExactDiff = rawPeers.map((p) => {
      let selisihHargaFinalDariKode = "Belum diumumkan";
      if (targetModel!.priceMin > 0 && p.priceMin > 0) {
        const diff = Number((targetModel!.priceMin - p.priceMin).toFixed(1));
        if (diff > 0) {
          selisihHargaFinalDariKode = `${targetModel!.brand} ${targetModel!.name} +Rp${formatNumberID(diff)} jt lebih mahal vs ${p.brand} ${p.name} (${formatPriceRange(p.priceMin, p.priceMax)})`;
        } else if (diff < 0) {
          selisihHargaFinalDariKode = `${targetModel!.brand} ${targetModel!.name} -Rp${formatNumberID(Math.abs(diff))} jt lebih murah vs ${p.brand} ${p.name} (${formatPriceRange(p.priceMin, p.priceMax)})`;
        } else {
          selisihHargaFinalDariKode = `Harga mulai setara (selisih Rp0 jt) vs ${p.brand} ${p.name} (${formatPriceRange(p.priceMin, p.priceMax)})`;
        }
      }
      return {
        brand: p.brand,
        name: p.name,
        powertrain: p.powertrain,
        priceLabel: formatPriceRange(p.priceMin, p.priceMax),
        selisihHargaFinalDariKode,
      };
    });

    const systemPrompt = `Kamu adalah Sales Coach & Product Strategist senior untuk Thamrin Group (grup dealer resmi Suzuki di Indonesia).
Tugasmu menyusun BATTLECARD SALES 1-HALAMAN yang tajam, praktis, dan langsung bisa dipakai sales Suzuki di showroom maupun disalin ke WhatsApp grup cabang.

${SUZUKI_ENGINE_FACT_RULE}

ATURAN KETAT PERHITUNGAN & DATA:
1. HANYA gunakan angka harga OTR, nama model, segmen, powertrain, dan berita yang tertulis di JSON data masukan.
2. DILARANG KERAS menghitung pengurangan atau selisih harga sendiri! Jika menyebut selisih harga terhadap termurah segmen atau kompetitor terdekat, WAJIB menyalin persis angka dari field "selisihVsTermurahSegmenFinal" atau "nearestSegmentPeers[].selisihHargaFinalDariKode" apa adanya (jangan pernah menukar angka selisih milik model A ke model B!).
3. JANGAN mengarang harga resmi Suzuki, spesifikasi baterai/HP, atau program promo yang tidak ada di data.
4. Jawab HANYA JSON valid dengan struktur persis berikut:
{
  "posisiHarga": "1-2 kalimat perbandingan posisi harga model kompetitor menggunakan angka selisih persis dari 'selisihVsTermurahSegmenFinal' dan/atau 'selisihHargaFinalDariKode'.",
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
            : "Belum diumumkan",
        selisihVsTermurahSegmenFinal,
        latestNewsTitle: targetModel.latestNewsTitle ?? null,
      },
      suzukiRival: rival,
      otrRegion: { regionLabel, offsetVsJakartaJuta: otrOffsetJuta },
      nearestSegmentPeers: peersWithExactDiff,
    };

    const aiPartial = await callLlmJson<Partial<SalesBattlecard>>(
      systemPrompt,
      `Susun battlecard sales Thamrin Group untuk data berikut:\n${JSON.stringify(contextPayload)}`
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
        : "Belum diumumkan";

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
