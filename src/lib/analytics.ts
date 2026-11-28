import type {
  CompetitorBrand,
  FlatLaunch,
  FlatModel,
  HotSegmentInfo,
  InsightFilterScope,
  Powertrain,
  PriceBandKey,
  Segment,
} from "./types";

export const PRICE_BANDS: { key: PriceBandKey; label: string; shortLabel: string; color: string }[] = [
  { key: "<200", label: "< Rp200 jt", shortLabel: "<200 jt", color: "#2FA1FF" },
  { key: "200-300", label: "Rp200–300 jt", shortLabel: "200–300 jt", color: "#0284C7" },
  { key: "300-400", label: "Rp300–400 jt", shortLabel: "300–400 jt", color: "#003F73" },
  { key: "400-500", label: "Rp400–500 jt", shortLabel: "400–500 jt", color: "#0D9488" },
  { key: ">500", label: "> Rp500 jt", shortLabel: ">500 jt", color: "#D97706" },
  { key: "unannounced", label: "Belum diumumkan", shortLabel: "Belum ada", color: "#94A3B8" },
];

export const POWERTRAIN_META: Record<
  Powertrain,
  { label: string; color: string; bgClass: string; textClass: string }
> = {
  EV: {
    label: "EV",
    color: "#003F73",
    bgClass: "bg-[#EBF4FB]",
    textClass: "text-[#003F73]",
  },
  ICE: {
    label: "ICE",
    color: "#475569",
    bgClass: "bg-[#F1F5F9]",
    textClass: "text-[#334155]",
  },
  Hybrid: {
    label: "Hybrid",
    color: "#0D9488",
    bgClass: "bg-[#E6F7F5]",
    textClass: "text-[#0F766E]",
  },
  PHEV: {
    label: "PHEV",
    color: "#2FA1FF",
    bgClass: "bg-[#E8F4FE]",
    textClass: "text-[#0369A1]",
  },
};

export const SEGMENT_COLORS: Record<string, string> = {
  SUV: "#003F73",
  MPV: "#2FA1FF",
  Hatchback: "#0D9488",
  "City Car": "#D97706",
  Lainnya: "#94A3B8",
};

export function getPriceBand(priceMin: number): PriceBandKey {
  if (priceMin <= 0) return "unannounced";
  if (priceMin < 200) return "<200";
  if (priceMin < 300) return "200-300";
  if (priceMin < 400) return "300-400";
  if (priceMin < 500) return "400-500";
  return ">500";
}

export function formatNumberID(num: number): string {
  const isInt = Number.isInteger(num);
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: isInt ? 0 : 1,
    maximumFractionDigits: 1,
  }).format(num);
}

export function formatPriceRange(min: number, max: number): string {
  if (min <= 0) {
    return "Belum diumumkan";
  }
  if (min === max) {
    return `Rp${formatNumberID(min)} jt`;
  }
  return `Rp${formatNumberID(min)}–${formatNumberID(max)} jt`;
}

export function formatDateID(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function buildModelId(brand: string, modelName: string): string {
  return `${brand}-${modelName}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

export function flattenModels(brands: CompetitorBrand[]): FlatModel[] {
  const minBySegment: Record<string, number> = {};
  for (const b of brands) {
    for (const m of b.models) {
      if (
        m.priceMin > 0 &&
        (minBySegment[m.segment] === undefined ||
          m.priceMin < minBySegment[m.segment])
      ) {
        minBySegment[m.segment] = m.priceMin;
      }
    }
  }

  const flat: FlatModel[] = [];
  for (const b of brands) {
    for (const m of b.models) {
      const hasPrice = m.priceMin > 0;
      const cheapest = minBySegment[m.segment] ?? (hasPrice ? m.priceMin : 0);
      const diff = hasPrice ? Number((m.priceMin - cheapest).toFixed(1)) : 0;
      flat.push({
        ...m,
        id: buildModelId(b.brand, m.name),
        brand: b.brand,
        country: b.country,
        priceBand: getPriceBand(m.priceMin),
        cheapestInSegment: cheapest,
        diffFromCheapest: diff,
        isCheapestInSegment: hasPrice && diff === 0,
      });
    }
  }
  return flat;
}

export function flattenLaunches(brands: CompetitorBrand[]): FlatLaunch[] {
  const launches: FlatLaunch[] = [];
  for (const b of brands) {
    for (const l of b.launches) {
      launches.push({
        ...l,
        id: `${b.brand}-${l.model}-${l.event}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        brand: b.brand,
      });
    }
  }
  return launches.sort((a, b) => b.date.localeCompare(a.date));
}

export function getLatestSnapshotDate(brands: CompetitorBrand[] = []): string {
  const todayJakarta = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  let latest = todayJakarta || "2026-11-26";
  for (const b of brands) {
    for (const m of b.models) {
      if (m.updatedAt > latest) latest = m.updatedAt;
    }
  }
  return latest;
}

export function computeKpis(brands: CompetitorBrand[]) {
  const models = flattenModels(brands);
  const launches = flattenLaunches(brands);
  const activeBrands = brands.filter((b) => b.models.length > 0 || b.launches.length > 0);
  const pricedBrands = brands.filter((b) => b.models.length > 0);

  const evModels = models.filter((m) => m.powertrain === "EV" && m.priceMin > 0);
  const cheapestEv = evModels.reduce<FlatModel | null>((acc, cur) => {
    if (!acc || cur.priceMin < acc.priceMin) return cur;
    return acc;
  }, null);

  const novLaunches = launches.filter((l) => l.date.startsWith("2026-11"));
  const officialNovLaunches = novLaunches.filter((l) => l.status !== "Rumor");
  const rumorNovLaunches = novLaunches.filter((l) => l.status === "Rumor");

  const powertrainCounts: Record<Powertrain, number> = {
    EV: 0,
    ICE: 0,
    Hybrid: 0,
    PHEV: 0,
  };
  for (const m of models) {
    powertrainCounts[m.powertrain] += 1;
  }

  const priceBandCounts: Record<PriceBandKey, number> = {
    "<200": 0,
    "200-300": 0,
    "300-400": 0,
    "400-500": 0,
    ">500": 0,
    unannounced: 0,
  };
  for (const m of models) {
    priceBandCounts[m.priceBand] += 1;
  }

  const segmentCounts: Record<string, number> = {};
  for (const m of models) {
    segmentCounts[m.segment] = (segmentCounts[m.segment] ?? 0) + 1;
  }

  return {
    totalBrands: activeBrands.length,
    pricedBrandCount: pricedBrands.length,
    totalModels: models.length,
    cheapestEv,
    totalLaunches: launches.length,
    launchesThisMonth: novLaunches.length,
    officialLaunchesThisMonth: officialNovLaunches.length,
    rumorLaunchesThisMonth: rumorNovLaunches.length,
    powertrainCounts,
    priceBandCounts,
    segmentCounts,
  };
}

export function computeHotSegments(models: FlatModel[]): HotSegmentInfo[] {
  const buckets: {
    id: string;
    title: string;
    subtitle: string;
    filter: (m: FlatModel) => boolean;
  }[] = [
    {
      id: "suv-300-500",
      title: "SUV Rp300–500 Juta",
      subtitle: "Medan tempur utama beririsan langsung dengan Suzuki Grand Vitara, XL7 & Fronx",
      filter: (m) => m.segment === "SUV" && m.priceMin >= 300 && m.priceMax <= 500,
    },
    {
      id: "ev-under-250",
      title: "EV Entry (< Rp250 Juta)",
      subtitle: "Perang harga mobil listrik termurah yang menggerus pembeli mobil pertama",
      filter: (m) => m.powertrain === "EV" && m.priceMin > 0 && m.priceMax < 250,
    },
    {
      id: "mpv-180-450",
      title: "MPV Keluarga Rp180–450 Juta",
      subtitle: "Kompetisi MPV ICE, EV & PHEV yang membayangi segmen Ertiga & XL7",
      filter: (m) => m.segment === "MPV" && m.priceMin >= 180 && m.priceMax <= 450,
    },
    {
      id: "hatchback-ev-230-420",
      title: "Hatchback EV Rp230–420 Juta",
      subtitle: "Pilihan hatchback listrik urban yang bersaing di kelas Baleno & compact car",
      filter: (m) =>
        m.segment === "Hatchback" &&
        m.powertrain === "EV" &&
        m.priceMin >= 230 &&
        m.priceMax <= 420,
    },
    {
      id: "suv-premium-500",
      title: "SUV Menengah-Atas (> Rp500 Juta)",
      subtitle: "Ekspansi SUV EV & Hybrid jarak jauh dengan fitur flagship",
      filter: (m) => m.segment === "SUV" && m.priceMin > 500,
    },
  ];

  const results: HotSegmentInfo[] = buckets
    .map((bucket) => {
      const matched = models.filter(bucket.filter);
      const priced = matched.filter((m) => m.priceMin > 0);
      const uniqueBrands = Array.from(new Set(priced.map((m) => m.brand)));
      const minPrice = priced.length ? Math.min(...priced.map((m) => m.priceMin)) : 0;
      const maxPrice = priced.length ? Math.max(...priced.map((m) => m.priceMax)) : 0;
      const heatScore = priced.length * 10 + uniqueBrands.length * 15;
      const heatLevel: HotSegmentInfo["heatLevel"] =
        priced.length >= 10 || uniqueBrands.length >= 6
          ? "Sangat Panas"
          : priced.length >= 5
            ? "Panas"
            : "Kompetitif";

      return {
        id: bucket.id,
        title: bucket.title,
        subtitle: bucket.subtitle,
        modelCount: priced.length,
        brandCount: uniqueBrands.length,
        brands: uniqueBrands,
        minPrice,
        maxPrice,
        heatScore,
        heatLevel,
        sampleModels: [...priced]
          .sort((a, b) => a.priceMin - b.priceMin)
          .slice(0, 4)
          .map((m) => `${m.brand} ${m.name}`),
      };
    })
    .filter((b) => b.modelCount > 0 && b.minPrice > 0)
    .sort((a, b) => b.heatScore - a.heatScore);

  return results;
}

export function filterCompetitorsByScope(
  brands: CompetitorBrand[],
  scope?: InsightFilterScope
): {
  filteredBrands: CompetitorBrand[];
  matchedModels: FlatModel[];
  scopeLabel: string;
  isFiltered: boolean;
} {
  const sourceBrands: CompetitorBrand[] =
    scope?.customModels && !(scope?.modelIds && scope.modelIds.length > 0)
      ? brands.map((b) => ({
          ...b,
          models: scope.customModels!
            .filter((cm) => cm.brand === b.brand)
            .map((cm) => ({
              name: cm.name,
              segment: cm.segment,
              powertrain: cm.powertrain,
              priceMin: cm.priceMin,
              priceMax: cm.priceMax,
              updatedAt: cm.updatedAt,
              source: cm.source,
            })),
        }))
      : brands;

  const allFlat = flattenModels(sourceBrands);

  if (scope?.modelIds && scope.modelIds.length > 0) {
    const idSet = new Set(scope.modelIds);
    const catalogMatched = allFlat.filter((m) => idSet.has(m.id));
    const customMatched = (scope.customModels ?? []).filter(
      (cm) => idSet.has(cm.id) && !catalogMatched.some((m) => m.id === cm.id)
    );
    const matchedModels = [...catalogMatched, ...customMatched];

    const byBrand = new Map<string, FlatModel[]>();
    for (const m of matchedModels) {
      const list = byBrand.get(m.brand) ?? [];
      list.push(m);
      byBrand.set(m.brand, list);
    }

    const filteredBrands: CompetitorBrand[] = [];
    for (const [brandName, keptFlat] of byBrand.entries()) {
      const baseBrand = brands.find((b) => b.brand === brandName);
      const keptNamesLower = keptFlat.map((m) => m.name.toLowerCase());
      filteredBrands.push({
        brand: brandName,
        country: baseBrand?.country ?? keptFlat[0]?.country ?? "China",
        models: keptFlat.map((m) => ({
          name: m.name,
          segment: m.segment,
          powertrain: m.powertrain,
          priceMin: m.priceMin,
          priceMax: m.priceMax,
          updatedAt: m.updatedAt,
          source: m.source,
        })),
        launches: (baseBrand?.launches ?? []).filter((l) =>
          keptNamesLower.some((nm) => l.model.toLowerCase().includes(nm))
        ),
      });
    }

    const previewNames = matchedModels
      .slice(0, 3)
      .map((m) => `${m.brand} ${m.name}`)
      .join(", ");
    const extra =
      matchedModels.length > 3 ? `, +${matchedModels.length - 3} lainnya` : "";
    const scopeLabel =
      matchedModels.length > 0
        ? `Pilihan khusus (${matchedModels.length} tipe: ${previewNames}${extra})`
        : "Pilihan khusus (0 tipe)";

    return {
      filteredBrands,
      matchedModels,
      scopeLabel,
      isFiltered: true,
    };
  }

  const brand = scope?.brand && scope.brand !== "all" ? scope.brand : undefined;
  const powertrain =
    scope?.powertrain && scope.powertrain !== "all" ? scope.powertrain : undefined;
  const priceBand =
    scope?.priceBand && scope.priceBand !== "all" ? scope.priceBand : undefined;
  const segment =
    scope?.segment && scope.segment !== "all" ? scope.segment : undefined;

  const isFiltered = Boolean(brand || powertrain || priceBand || segment);
  if (!isFiltered) {
    return {
      filteredBrands: sourceBrands,
      matchedModels: allFlat,
      scopeLabel: scope?.customModels ? "Data Terfilter Tanggal" : "Semua Pasar",
      isFiltered: Boolean(scope?.customModels),
    };
  }

  const matchedModels = allFlat.filter((m) => {
    if (brand && m.brand !== brand) return false;
    if (powertrain && m.powertrain !== powertrain) return false;
    if (priceBand && m.priceBand !== priceBand) return false;
    if (segment) {
      if (segment === "Lainnya") {
        if (["SUV", "MPV", "Hatchback", "City Car"].includes(m.segment)) {
          return false;
        }
      } else if (m.segment !== segment) {
        return false;
      }
    }
    return true;
  });

  const matchedIds = new Set(matchedModels.map((m) => m.id));
  const hasNarrowerModelFilter = Boolean(powertrain || priceBand || segment);
  const filteredBrands: CompetitorBrand[] = [];

  for (const b of sourceBrands) {
    if (brand && b.brand !== brand) continue;
    const keptModels = b.models.filter((cm) =>
      matchedIds.has(buildModelId(b.brand, cm.name))
    );
    if (keptModels.length > 0 || (brand === b.brand && !hasNarrowerModelFilter)) {
      const keptNamesLower = keptModels.map((m) => m.name.toLowerCase());
      filteredBrands.push({
        ...b,
        models: keptModels,
        launches: hasNarrowerModelFilter
          ? b.launches.filter((l) =>
              keptNamesLower.some((nm) => l.model.toLowerCase().includes(nm))
            )
          : b.launches,
      });
    }
  }

  const parts: string[] = [];
  if (brand) parts.push(`Merek: ${brand}`);
  if (powertrain) parts.push(`Powertrain: ${powertrain}`);
  if (priceBand) {
    const bandLabel = PRICE_BANDS.find((p) => p.key === priceBand)?.label ?? priceBand;
    parts.push(`Harga: ${bandLabel}`);
  }
  if (segment) parts.push(`Segmen: ${segment}`);

  return {
    filteredBrands,
    matchedModels,
    scopeLabel: parts.join(" · "),
    isFiltered: true,
  };
}

export function buildAggregatedSummaryForAI(brands: CompetitorBrand[]) {
  const models = flattenModels(brands);
  const launches = flattenLaunches(brands);
  const kpis = computeKpis(brands);
  const hotSegments = computeHotSegments(models);

  const bySegment: Record<
    string,
    {
      count: number;
      pricedCount: number;
      unpricedCount: number;
      minPrice: number | null;
      maxPrice: number | null;
      byPowertrain: Record<Powertrain, number>;
      topBrands: Record<string, number>;
    }
  > = {};

  for (const m of models) {
    if (!bySegment[m.segment]) {
      bySegment[m.segment] = {
        count: 0,
        pricedCount: 0,
        unpricedCount: 0,
        minPrice: null,
        maxPrice: null,
        byPowertrain: { EV: 0, ICE: 0, Hybrid: 0, PHEV: 0 },
        topBrands: {},
      };
    }
    const seg = bySegment[m.segment];
    seg.count += 1;
    seg.byPowertrain[m.powertrain] += 1;
    seg.topBrands[m.brand] = (seg.topBrands[m.brand] ?? 0) + 1;
    if (m.priceMin > 0) {
      seg.pricedCount += 1;
      seg.minPrice = seg.minPrice === null ? m.priceMin : Math.min(seg.minPrice, m.priceMin);
      seg.maxPrice = seg.maxPrice === null ? m.priceMax : Math.max(seg.maxPrice, m.priceMax);
    } else {
      seg.unpricedCount += 1;
    }
  }

  const brandSummaries = brands
    .filter((b) => b.models.length > 0)
    .map((b) => {
      const priced = b.models.filter((m) => m.priceMin > 0);
      const mins = priced.map((m) => m.priceMin);
      const maxs = priced.map((m) => m.priceMax);
      const pt: Record<string, number> = {};
      const segs: Record<string, number> = {};
      const segPt: Record<string, Record<string, number>> = {};
      for (const m of b.models) {
        pt[m.powertrain] = (pt[m.powertrain] ?? 0) + 1;
        segs[m.segment] = (segs[m.segment] ?? 0) + 1;
        if (!segPt[m.segment]) segPt[m.segment] = {};
        segPt[m.segment][m.powertrain] =
          (segPt[m.segment][m.powertrain] ?? 0) + 1;
      }
      return {
        brand: b.brand,
        modelCount: b.models.length,
        pricedCount: priced.length,
        unpricedCount: b.models.length - priced.length,
        priceRangeJuta:
          priced.length > 0
            ? `${Math.min(...mins)}-${Math.max(...maxs)}`
            : "Belum diumumkan",
        powertrain: pt,
        segments: segs,
        segmentPowertrain: segPt,
      };
    })
    .sort((a, b) => b.modelCount - a.modelCount);

  return {
    snapshotDate: getLatestSnapshotDate(brands),
    totalBrands: kpis.pricedBrandCount,
    totalModels: kpis.totalModels,
    pricedModelsCount: models.filter((m) => m.priceMin > 0).length,
    unpricedModelsCount: models.filter((m) => m.priceMin <= 0).length,
    cheapestEv: kpis.cheapestEv
      ? {
          brand: kpis.cheapestEv.brand,
          model: kpis.cheapestEv.name,
          priceMinJuta: kpis.cheapestEv.priceMin,
          priceMaxJuta: kpis.cheapestEv.priceMax,
        }
      : null,
    powertrainCounts: kpis.powertrainCounts,
    priceBandCounts: kpis.priceBandCounts,
    bySegment,
    hotSegments: hotSegments.map((h) => ({
      title: h.title,
      modelCount: h.modelCount,
      brandCount: h.brandCount,
      minPriceJuta: h.minPrice,
      maxPriceJuta: h.maxPrice,
      sampleModels: h.sampleModels,
    })),
    brandSummaries,
    ...(models.length <= 25
      ? {
          modelsDetail: models.map((m) => ({
            brand: m.brand,
            name: m.name,
            segment: m.segment,
            powertrain: m.powertrain,
            priceLabel: m.priceMin > 0 ? formatPriceRange(m.priceMin, m.priceMax) : "Belum diumumkan",
            priceMinJuta: m.priceMin > 0 ? m.priceMin : null,
            priceMaxJuta: m.priceMax > 0 ? m.priceMax : null,
            diffFromCheapestInSegmentJuta: m.priceMin > 0 ? m.diffFromCheapest : null,
          })),
        }
      : {}),
    recentLaunchesNov2026: launches
      .filter((l) => l.date.startsWith("2026-11"))
      .map((l) => ({
        brand: l.brand,
        model: l.model,
        event: l.event,
        status: l.status ?? "Resmi",
        price: l.price,
        note: l.note,
      })),
  };
}

export function getSegmentList(models: FlatModel[]): Segment[] {
  return Array.from(new Set(models.map((m) => m.segment))) as Segment[];
}
