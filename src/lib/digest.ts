import { formatNumberID, formatPriceRange } from "./analytics";
import { getSuzukiRivalInfo } from "./realtimeModels";
import type {
  FlatModel,
  LiveNewsItem,
  SalesBattlecard,
  WeeklyDigestLinePressure,
  WeeklyDigestSummary,
} from "./types";

export function formatRegionPriceTag(
  model: Pick<FlatModel, "priceMin" | "priceMax">,
  regionLabel: string
): string {
  if (model.priceMin <= 0) return `Belum diumumkan (${regionLabel})`;
  return `${formatPriceRange(model.priceMin, model.priceMax)} (${regionLabel})`;
}

export function buildSalesBattlecardTemplate(
  model: FlatModel,
  regionLabel: string,
  otrOffsetJuta: number,
  sameSegmentPeers: FlatModel[],
  explicitCheapestInSegment?: FlatModel | null
): SalesBattlecard {
  const rival = getSuzukiRivalInfo(model);
  const priceText =
    model.priceMin > 0
      ? formatPriceRange(model.priceMin, model.priceMax)
      : "Belum diumumkan";
  const cheapestPeer =
    explicitCheapestInSegment ??
    sameSegmentPeers
      .filter((p) => p.priceMin > 0)
      .sort((a, b) => a.priceMin - b.priceMin)[0];
  const exactDiffVsCheapest =
    cheapestPeer && model.priceMin > 0
      ? Number((model.priceMin - cheapestPeer.priceMin).toFixed(1))
      : model.diffFromCheapest;

  const kompetitorTerdekat = sameSegmentPeers
    .filter((p) => p.priceMin > 0)
    .slice(0, 4)
    .map((p) => {
      if (model.priceMin > 0) {
        const diff = Number((model.priceMin - p.priceMin).toFixed(1));
        const diffTag =
          diff === 0
            ? "setara"
            : diff > 0
              ? `+Rp${formatNumberID(diff)} jt`
              : `-Rp${formatNumberID(Math.abs(diff))} jt`;
        return `${p.brand} ${p.name} (${formatPriceRange(p.priceMin, p.priceMax)} · selisih ${diffTag})`;
      }
      return `${p.brand} ${p.name} (${formatPriceRange(p.priceMin, p.priceMax)})`;
    });

  const offsetDesc =
    otrOffsetJuta === 0
      ? "acuan OTR Jakarta"
      : `estimasi OTR ${regionLabel} (${otrOffsetJuta > 0 ? "+" : ""}Rp${otrOffsetJuta} jt vs Jakarta)`;

  const posisiHarga =
    model.priceMin <= 0
      ? `${model.brand} ${model.name} (${model.segment} · ${model.powertrain}) harga resminya masih Belum diumumkan di Indonesia dan masuk radar ${rival.pressureLabel.toLowerCase()} untuk lini ${rival.suzukiLine}.`
      : model.isCheapestInSegment || exactDiffVsCheapest <= 0
        ? `${model.brand} ${model.name} menjadi model termurah di segmen ${model.segment} pada ${priceText} (${offsetDesc}), menantang langsung ${rival.suzukiLine}.`
        : `${model.brand} ${model.name} dibanderol ${priceText} (${offsetDesc}), terpaut +Rp${formatNumberID(exactDiffVsCheapest)} jt di atas model termurah di segmen ${model.segment}${
            cheapestPeer
              ? ` (${cheapestPeer.brand} ${cheapestPeer.name} ${formatPriceRange(cheapestPeer.priceMin, cheapestPeer.priceMax)})`
              : ""
          }.`;

  const isElectrified =
    model.powertrain === "EV" || model.powertrain === "PHEV";

  const keunggulanSuzuki: string[] = [
    `Jaringan bengkel resmi, ketersediaan suku cadang, dan layanan purna jual Suzuki di area Thamrin Group sudah mapan untuk pemakaian harian maupun ke luar kota.`,
    isElectrified
      ? `Untuk buyer yang masih ragu soal antrean SPKLU atau infrastruktur pengisian luar kota, lini ${rival.suzukiLine} menawarkan kepraktisan isi BBM/Hybrid tanpa range anxiety.`
      : `Lini ${rival.suzukiLine} unggul di reputasi daya tahan mesin, biaya perawatan berkala yang terukur, serta likuiditas harga jual kembali (resale value).`,
    `Skema kredit, tenor leasing, dan layanan darurat/servis berkala Thamrin memudahkan total kepemilikan (Total Cost of Ownership) dibanding merek baru yang jaringannya masih berkembang.`,
  ];

  const titikWaspadaKompetitor: string[] = [
    model.priceMin > 0
      ? `Titik masuk harga ${priceText} di ${regionLabel} membuat ${model.brand} ${model.name} aktif menarik buyer yang sensitif anggaran pada segmen ${model.segment}.`
      : `Liputan media terbaru (${model.newsCount ?? 1} berita) berpotensi membuat calon buyer menunda SPK sambil menunggu pengumuman harga resmi.`,
    `${model.brand} membawa positioning ${model.powertrain} yang kerap memikat lewat daftar fitur kabin/layar modern pada impresi pertama di showroom.`,
  ];

  const skripShowroom = [
    {
      pertanyaanBuyer: `"Harga ${model.brand} ${model.name} di brosur/berita kelihatannya menarik, kenapa lebih baik pilih ${rival.suzukiLine}?"`,
      jawabanSales: `"Betul Pak/Bu, harga masuknya memang di kisaran ${priceText}. Namun kepemilikan mobil 3–5 tahun tidak berhenti di harga beli—Suzuki ${rival.suzukiLine} punya jaringan bengkel resmi yang luas, sparepart cepat tersedia, dan harga jual kembali jauh lebih stabil saat ingin tukar tambah nanti."`,
    },
    {
      pertanyaanBuyer: isElectrified
        ? `"Bukannya pakai ${model.powertrain} seperti ${model.name} jauh lebih hemat?"`
        : `"Apakah biaya operasional ${rival.suzukiLine} bisa bersaing?"`,
      jawabanSales: isElectrified
        ? `"Untuk mobilitas jarak dekat dengan home charging memang efisien, Pak/Bu. Tetapi untuk perjalanan luar kota atau saat jadwal padat tanpa sempat menunggu charging, ${rival.suzukiLine} langsung siap jalan kapan saja dan perawatannya tidak bergantung bengkel khusus di kota besar."`
        : `"Dengan efisiensi konsumsi BBM dan program promo servis/angsuran resmi Thamrin Group bulan ini, total cicilan dan biaya servis rutin ${rival.suzukiLine} sangat kompetitif dan bebas khawatir ketersediaan komponen."`,
    },
  ];

  const pesanWhatsapp = [
    `*BATTLECARD SALES THAMRIN — ${model.brand.toUpperCase()} ${model.name.toUpperCase()}*`,
    `• Lawan Lini Suzuki: *${rival.suzukiLine}* (${rival.pressureLabel})`,
    `• Segmen / Powertrain: ${model.segment} · ${model.powertrain}`,
    `• Harga (${regionLabel}): *${priceText}*`,
    ``,
    `*Posisi & Ancaman:*`,
    posisiHarga,
    ``,
    `*3 Poin Nilai Jual ${rival.suzukiLine}:*`,
    ...keunggulanSuzuki.map((k, idx) => `${idx + 1}. ${k}`),
    ``,
    `*Skrip Cepat Showroom:*`,
    ...skripShowroom.map(
      (s) => `Q: ${s.pertanyaanBuyer}\nA: ${s.jawabanSales}`
    ),
    ...(model.latestNewsUrl
      ? [``, `Sumber berita terbaru: ${model.latestNewsUrl}`]
      : []),
  ].join("\n");

  return {
    suzukiLine: rival.suzukiLine,
    pressureLabel: rival.pressureLabel,
    posisiHarga,
    kompetitorTerdekat,
    keunggulanSuzuki,
    titikWaspadaKompetitor,
    skripShowroom,
    pesanWhatsapp,
  };
}

export function buildWeeklyDigestSummary(params: {
  models: FlatModel[];
  newsItems: LiveNewsItem[];
  regionLabel: string;
  otrOffsetJuta: number;
  dateFrom?: string;
  dateTo?: string;
}): WeeklyDigestSummary {
  const { models, newsItems, regionLabel, otrOffsetJuta, dateFrom, dateTo } =
    params;

  const generatedAt = new Date().toISOString();
  const periodLabel =
    dateFrom || dateTo
      ? `${dateFrom || "Awal"} s.d. ${dateTo || "Sekarang"}`
      : "Semua Data & News Realtime Terbaru";

  const brandsSet = new Set(models.map((m) => m.brand));
  const newFromNewsCount = models.filter((m) => m.isNewFromNews).length;
  const updatedPriceCount = models.filter(
    (m) => m.priceStatus === "realtime"
  ).length;

  const topMovements = [...newsItems]
    .sort((a, b) => {
      const impScore = (x: LiveNewsItem) =>
        x.impact === "Tinggi" ? 3 : x.impact === "Sedang" ? 2 : 1;
      const diffImp = impScore(b) - impScore(a);
      if (diffImp !== 0) return diffImp;
      return (
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
      );
    })
    .slice(0, 5)
    .map((n) => ({
      title: n.title,
      source: n.source,
      date: n.publishedAt.slice(0, 10),
      brands: n.brands,
      category: n.category,
      impact: n.impact,
      link: n.link,
    }));

  const pressureMap = new Map<
    string,
    {
      totalModels: number;
      headToHeadCount: number;
      cheapest: FlatModel | null;
    }
  >();

  for (const m of models) {
    const rival = getSuzukiRivalInfo(m);
    if (rival.suzukiLine === "Non-lini Suzuki") continue;
    const entry = pressureMap.get(rival.suzukiLine) ?? {
      totalModels: 0,
      headToHeadCount: 0,
      cheapest: null,
    };
    entry.totalModels += 1;
    if (rival.pressureLabel === "Head-to-Head" || rival.pressureLabel === "Bayangi GV") {
      entry.headToHeadCount += 1;
    }
    if (
      m.priceMin > 0 &&
      (!entry.cheapest || m.priceMin < entry.cheapest.priceMin)
    ) {
      entry.cheapest = m;
    }
    pressureMap.set(rival.suzukiLine, entry);
  }

  const suzukiLinePressures: WeeklyDigestLinePressure[] = Array.from(
    pressureMap.entries()
  )
    .map(([suzukiLine, info]) => ({
      suzukiLine,
      totalModels: info.totalModels,
      headToHeadCount: info.headToHeadCount,
      cheapestModel: info.cheapest
        ? `${info.cheapest.brand} ${info.cheapest.name}`
        : "-",
      cheapestPriceMin: info.cheapest?.priceMin ?? 0,
    }))
    .sort((a, b) => b.headToHeadCount - a.headToHeadCount || b.totalModels - a.totalModels);

  const hottestLine = suzukiLinePressures[0];
  const executiveHeadline = hottestLine
    ? `Pantauan ${models.length} tipe dari ${brandsSet.size} merek kompetitor (${regionLabel}) menunjukkan tekanan tertinggi mengarah ke lini ${hottestLine.suzukiLine} (${hottestLine.totalModels} tipe; termurah ${hottestLine.cheapestModel}${hottestLine.cheapestPriceMin > 0 ? ` Rp${formatNumberID(hottestLine.cheapestPriceMin)} jt` : ""}).`
    : `Pantauan aktif mencakup ${models.length} tipe dari ${brandsSet.size} merek kompetitor pada acuan ${regionLabel}.`;

  const recommendedActions: WeeklyDigestSummary["recommendedActions"] = [
    {
      target: "Tim Sales",
      aksi: hottestLine
        ? `Siapkan battlecard & skrip TCO khusus untuk lawan ${hottestLine.suzukiLine}, terutama menghadapi ${hottestLine.cheapestModel} dengan menonjolkan keandalan jaringan servis Thamrin dan resale value Suzuki.`
        : `Gunakan battlecard 1-klik di tabel harga saat menangani prospek pembanding merek China di showroom.`,
    },
    {
      target: "Tim Marketing",
      aksi: `Tonjolkan promo DP ringan / bunga kompetitif pada lini inti (${suzukiLinePressures
        .slice(0, 2)
        .map((p) => p.suzukiLine)
        .join(" & ") || "Ertiga / XL7 & Fronx"}) untuk meredam ${updatedPriceCount} pembaruan harga & ${newFromNewsCount} tipe baru dari berita terbaru.`,
    },
    {
      target: "Manajemen Cabang",
      aksi: `Evaluasi posisi harga riil cabang pada skema harga ${regionLabel} sebelum menyetujui program diskon pameran minggu berjalan.`,
    },
  ];

  const offsetText =
    otrOffsetJuta === 0
      ? "Nasional"
      : `${otrOffsetJuta > 0 ? "+" : ""}Rp${otrOffsetJuta} jt`;

  const whatsappText = [
    `*SUMMARY KOMPETITOR — THAMRIN GROUP*`,
    `Periode: ${periodLabel}`,
    `Cakupan: ${models.length} tipe · ${brandsSet.size} merek · ${newsItems.length} berita terpantau`,
    ``,
    `*Ringkasan Eksekutif:*`,
    executiveHeadline,
    ``,
    `*Tekanan Teratas ke Lini Suzuki:*`,
    ...(suzukiLinePressures.length > 0
      ? suzukiLinePressures.slice(0, 5).map(
          (p, i) =>
            `${i + 1}. *${p.suzukiLine}*: ${p.totalModels} tipe (${p.headToHeadCount} tekanan langsung) · Termurah: ${p.cheapestModel}${p.cheapestPriceMin > 0 ? ` (Rp${formatNumberID(p.cheapestPriceMin)} jt)` : ""}`
        )
      : ["Belum ada tipe pada filter aktif."]),
    ``,
    `*Top Sinyal Berita Terbaru:*`,
    ...(topMovements.length > 0
      ? topMovements.slice(0, 3).map(
          (n, i) =>
            `${i + 1}. [${n.category}] ${n.title} (${n.source}, ${n.date})`
        )
      : ["Tidak ada berita pada rentang tanggal aktif."]),
    ``,
    `*Fokus Aksi Mingguan:*`,
    ...recommendedActions.map((a) => `• *${a.target}*: ${a.aksi}`),
  ].join("\n");

  const markdownText = [
    `# Summary Kompetitor — Thamrin Group`,
    ``,
    `- **Periode:** ${periodLabel}`,
    `- **Cakupan Data:** ${models.length} tipe dari ${brandsSet.size} merek (${updatedPriceCount} update news, ${newFromNewsCount} tipe baru dari berita, ${newsItems.length} berita)`,
    ``,
    `## Ringkasan Eksekutif`,
    executiveHeadline,
    ``,
    `## Tekanan Kompetitor per Lini Suzuki`,
    `| Lini Suzuki | Total Tipe | Tekanan Langsung | Tipe Termurah |`,
    `| --- | ---: | ---: | --- |`,
    ...suzukiLinePressures.map(
      (p) =>
        `| ${p.suzukiLine} | ${p.totalModels} | ${p.headToHeadCount} | ${p.cheapestModel}${p.cheapestPriceMin > 0 ? ` (Rp${formatNumberID(p.cheapestPriceMin)} jt)` : ""} |`
    ),
    ``,
    `## Top Pergerakan Berita`,
    ...topMovements.map(
      (n) =>
        `- **[${n.category} · ${n.impact}]** [${n.title}](${n.link}) — *${n.source}* (${n.date})`
    ),
    ``,
    `## Rekomendasi Aksi Mingguan`,
    ...recommendedActions.map((a) => `- **${a.target}:** ${a.aksi}`),
    ``,
  ].join("\n");

  return {
    generatedAt,
    periodLabel,
    regionLabel,
    otrOffsetJuta,
    totalModels: models.length,
    totalBrands: brandsSet.size,
    realtimeNewsCount: newsItems.length,
    newFromNewsCount,
    updatedPriceCount,
    topMovements,
    suzukiLinePressures,
    recommendedActions,
    executiveHeadline,
    whatsappText,
    markdownText,
  };
}

export async function copyTextToClipboard(
  text: string,
  container?: HTMLElement | null
): Promise<boolean> {
  if (typeof window === "undefined") return false;

  // Execute synchronous fallback inside the click gesture before any await
  let copiedSync = false;
  let el: HTMLTextAreaElement | null = null;
  const host = container ?? document.body;
  try {
    el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.top = "0";
    el.style.left = "0";
    el.style.width = "2em";
    el.style.height = "2em";
    el.style.padding = "0";
    el.style.border = "none";
    el.style.outline = "none";
    el.style.boxShadow = "none";
    el.style.background = "transparent";
    el.style.color = "transparent";
    el.style.caretColor = "transparent";
    host.appendChild(el);
    el.focus({ preventScroll: true });
    el.select();
    el.setSelectionRange(0, text.length);
    copiedSync = document.execCommand("copy");
  } catch {
    copiedSync = false;
  } finally {
    if (el && el.parentNode) {
      el.parentNode.removeChild(el);
    }
  }

  try {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to synchronous execCommand result when clipboard API is blocked
  }

  return copiedSync;
}
