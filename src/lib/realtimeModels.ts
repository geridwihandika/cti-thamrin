import { buildModelId, getPriceBand } from "./analytics";
import { applyOtrOffset } from "./regions";
import type {
  CompetitorBrand,
  FlatModel,
  LiveNewsItem,
  Powertrain,
  Segment,
} from "./types";

interface ModelDefinition {
  brand: string;
  name: string;
  country: string;
  regex: RegExp;
  powertrain: Powertrain;
  segment: Segment;
  catalogMin: number;
  catalogMax: number;
}

const EXTRA_NEWS_MODEL_DEFS: Omit<
  ModelDefinition,
  "country" | "catalogMin" | "catalogMax"
>[] = [
  {
    brand: "BYD",
    name: "Titan 7 DM",
    regex: /\btitan\s*7(?:\s*dm)?\b/i,
    powertrain: "PHEV",
    segment: "SUV",
  },
  {
    brand: "BYD",
    name: "Danza B8",
    regex: /\bdanza\s*b8\b/i,
    powertrain: "PHEV",
    segment: "SUV",
  },
  {
    brand: "BYD",
    name: "Danza Z9 GT",
    regex: /\bdanza\s*z9\s*gt\b/i,
    powertrain: "EV",
    segment: "Sedan",
  },
  {
    brand: "BYD",
    name: "Danza D9",
    regex: /\bdanza\s*(?:new\s*)?d9\b/i,
    powertrain: "EV",
    segment: "MPV",
  },
  {
    brand: "BYD",
    name: "Seal 07",
    regex: /\bseal\s*07\b/i,
    powertrain: "PHEV",
    segment: "Sedan",
  },
  {
    brand: "BYD",
    name: "Atto 2",
    regex: /\batto\s*2\b/i,
    powertrain: "EV",
    segment: "SUV",
  },
  {
    brand: "BYD",
    name: "Atto 8",
    regex: /\batto\s*8\b/i,
    powertrain: "EV",
    segment: "SUV",
  },
  {
    brand: "Geely",
    name: "Okavango",
    regex: /\bokavango\b/i,
    powertrain: "ICE",
    segment: "SUV",
  },
  {
    brand: "Geely",
    name: "EX2",
    regex: /\bex2\b/i,
    powertrain: "EV",
    segment: "Hatchback",
  },
  {
    brand: "Geely",
    name: "EX5",
    regex: /\bex5\b/i,
    powertrain: "EV",
    segment: "SUV",
  },
  {
    brand: "DFSK",
    name: "E5 Plus",
    regex: /\be5\s*plus\b/i,
    powertrain: "PHEV",
    segment: "SUV",
  },
  {
    brand: "Jaecoo",
    name: "J7 SHS-P",
    regex: /\bj7\b/i,
    powertrain: "PHEV",
    segment: "SUV",
  },
  {
    brand: "BAIC",
    name: "T5 EV",
    regex: /\bt5\s*ev\b/i,
    powertrain: "EV",
    segment: "SUV",
  },
  {
    brand: "BAIC",
    name: "BJ40 Plus",
    regex: /\bbj40(?:\s*plus)?\b/i,
    powertrain: "ICE",
    segment: "SUV",
  },
  {
    brand: "Lepas",
    name: "L8 PHEV",
    regex: /\bl8\b/i,
    powertrain: "PHEV",
    segment: "SUV",
  },
  {
    brand: "Chery",
    name: "Omoda O4",
    regex: /\bomoda\s*o4\b/i,
    powertrain: "EV",
    segment: "SUV",
  },
  {
    brand: "Chery",
    name: "Omoda C7 HEV",
    regex: /\bomoda\s*c7\b/i,
    powertrain: "Hybrid",
    segment: "SUV",
  },
  {
    brand: "Chery",
    name: "Tiggo 2",
    regex: /\btiggo\s*2\b/i,
    powertrain: "ICE",
    segment: "SUV",
  },
];

function buildCatalogModelRegex(brand: string, modelName: string): RegExp {
  if (brand === "Chery" && modelName === "Q") {
    return /\b(?:chery\s+q|mobil\s+listrik\s+q|aksesori\s+resmi\s+q|unit\s+mobil\s+listrik\s+q)\b/i;
  }
  if (brand === "Aion (GAC)" && modelName === "V") {
    return /\baion\s+v\b/i;
  }
  if (brand === "Neta" && (modelName === "V" || modelName === "X")) {
    return new RegExp(`\\bneta\\s+${modelName}\\b`, "i");
  }
  if (brand === "MG" && modelName === "S6 EV") {
    return /\bmgs?6\s*ev\b/i;
  }
  if (brand === "MG" && modelName === "S5 EV") {
    return /\bmgs?5\s*ev\b/i;
  }
  if (brand === "Wuling" && modelName === "Darion EV") {
    return /\bdarion(?:\s+2026)?(?:\s+ev)?\b/i;
  }
  if (brand === "Wuling" && modelName === "Eksion EV") {
    return /\beksion\b/i;
  }
  if (brand === "Chery" && modelName === "Omoda 5 GT") {
    return /\bomoda\s*5\b/i;
  }
  if (brand === "Lepas" && modelName === "E6 EV") {
    return /\be6(?:\s*ev)?\b/i;
  }
  const escaped = modelName
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s*");
  return new RegExp(`\\b${escaped}\\b`, "i");
}

function buildModelDefinitions(catalogBrands: CompetitorBrand[]): ModelDefinition[] {
  const map = new Map<string, ModelDefinition>();
  const countryByBrand = new Map<string, string>();

  for (const b of catalogBrands) {
    countryByBrand.set(b.brand, b.country || "China");
    for (const m of b.models) {
      map.set(`${b.brand}|${m.name}`, {
        brand: b.brand,
        name: m.name,
        country: b.country || "China",
        regex: buildCatalogModelRegex(b.brand, m.name),
        powertrain: m.powertrain,
        segment: m.segment,
        catalogMin: m.priceMin,
        catalogMax: m.priceMax,
      });
    }
  }

  for (const extra of EXTRA_NEWS_MODEL_DEFS) {
    const key = `${extra.brand}|${extra.name}`;
    if (!map.has(key)) {
      map.set(key, {
        ...extra,
        country: countryByBrand.get(extra.brand) ?? "China",
        catalogMin: 0,
        catalogMax: 0,
      });
    }
  }

  return Array.from(map.values()).sort((a, b) => b.name.length - a.name.length);
}

function extractPricesWithQuality(text: string): {
  exact: number[];
  rough: number[];
} {
  const exact: number[] = [];
  const rough: number[] = [];
  const regex = /rp\s*([\d.,]+)\s*(juta(?:an)?|jt|miliar)/gi;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(text)) !== null) {
    const prefix = text.slice(Math.max(0, m.index - 36), m.index).toLowerCase();
    const suffix = text
      .slice(m.index + m[0].length, m.index + m[0].length + 22)
      .toLowerCase();

    if (
      /(?:diskon|potongan|cashback|hemat|cicilan|angsuran|\bdp\b|uang\s*muka|turun|lebih\s*murah|selisih|subs)/.test(
        prefix
      )
    ) {
      continue;
    }
    if (/^\s*(?:per\s*km|\/km|per\s*bulan|\/bulan)/.test(suffix)) {
      continue;
    }

    const rawNum = m[1].replace(/\./g, "").replace(",", ".");
    let val = parseFloat(rawNum);
    if (Number.isNaN(val)) continue;
    if (/miliar/i.test(m[2])) {
      val *= 1000;
    }
    if (val < 80 || val > 5000) continue;

    const rounded = Number(val.toFixed(1));
    const isRoughTeaser =
      /jutaan/i.test(m[2]) ||
      /(?:tembus|kisaran|sekitar)\s*$/i.test(prefix.trim());

    if (isRoughTeaser) {
      rough.push(rounded);
    } else {
      exact.push(rounded);
    }
  }

  return { exact, rough };
}

function shouldSkipShadowedMatch(modelName: string, text: string): boolean {
  if (modelName === "M6" && /\bm6\s*dm\b/i.test(text)) return true;
  if (modelName === "Seal" && /\bseal\s*07\b/i.test(text)) return true;
  if (modelName === "J6" && /\bj6t\b/i.test(text)) return true;
  if (modelName === "Darion PHEV" && !/\bdarion\s*phev\b/i.test(text)) return true;
  if (modelName === "Eksion PHEV" && !/\beksion\s*phev\b/i.test(text)) return true;
  return false;
}

function formatShortNewsDateID(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

interface ModelAccumulator {
  def: ModelDefinition;
  articles: LiveNewsItem[];
  jakartaExact: number[];
  jakartaRough: number[];
  allExact: number[];
  allRough: number[];
}

export function buildRealtimeModelsFromNews(
  items: LiveNewsItem[],
  catalogBrands: CompetitorBrand[]
): FlatModel[] {
  if (!items || items.length === 0) return [];

  const defs = buildModelDefinitions(catalogBrands);
  const accMap = new Map<string, ModelAccumulator>();

  // Ensure newest items come first regardless of caller ordering
  const sortedItems = [...items].sort(
    (a, b) =>
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );

  for (const item of sortedItems) {
    const titleText = item.title;
    const fullText = `${item.title} ${item.snippet}`;

    const matchedInTitle: ModelDefinition[] = [];
    const matchedInFull: ModelDefinition[] = [];

    for (const def of defs) {
      if (!item.brands.includes(def.brand)) continue;
      if (shouldSkipShadowedMatch(def.name, fullText)) continue;
      if (def.regex.test(fullText)) {
        matchedInFull.push(def);
        if (def.regex.test(titleText) && !shouldSkipShadowedMatch(def.name, titleText)) {
          matchedInTitle.push(def);
        }
      }
    }

    if (matchedInFull.length === 0) continue;

    const titlePrices = extractPricesWithQuality(titleText);
    const snippetPrices = extractPricesWithQuality(item.snippet);
    const isRegional =
      /\b(?:balikpapan|kalimantan|surabaya|medan|makassar|bandung|semarang)\b/i.test(
        fullText
      ) && !/\bjakarta\b/i.test(fullText);

    for (const def of matchedInFull) {
      const key = `${def.brand}|${def.name}`;
      let acc = accMap.get(key);
      if (!acc) {
        acc = {
          def,
          articles: [],
          jakartaExact: [],
          jakartaRough: [],
          allExact: [],
          allRough: [],
        };
        accMap.set(key, acc);
      }
      acc.articles.push(item);

      // Avoid leaking a headline price onto a secondary model only named in snippet
      const inTitle = matchedInTitle.some(
        (t) => t.brand === def.brand && t.name === def.name
      );
      const allowTitlePrices = matchedInTitle.length === 0 || inTitle;
      const allowSnippetPrices =
        matchedInFull.length === 1 || inTitle || matchedInTitle.length === 0;

      const exactToAdd: number[] = [];
      const roughToAdd: number[] = [];

      if (allowTitlePrices) {
        exactToAdd.push(...titlePrices.exact);
        roughToAdd.push(...titlePrices.rough);
      }
      if (allowSnippetPrices) {
        exactToAdd.push(...snippetPrices.exact);
        roughToAdd.push(...snippetPrices.rough);
      }

      for (const p of exactToAdd) {
        acc.allExact.push(p);
        if (!isRegional) acc.jakartaExact.push(p);
      }
      for (const p of roughToAdd) {
        acc.allRough.push(p);
        if (!isRegional) acc.jakartaRough.push(p);
      }
    }
  }

  interface DraftModel {
    def: ModelDefinition;
    priceMin: number;
    priceMax: number;
    priceStatus: "realtime" | "referensi" | "unannounced";
    latestArticle: LiveNewsItem;
    newsCount: number;
  }

  const drafts: DraftModel[] = [];

  for (const acc of accMap.values()) {
    const latestArticle = acc.articles[0];
    let newsPrices: number[] = [];

    if (acc.jakartaExact.length > 0) newsPrices = acc.jakartaExact;
    else if (acc.allExact.length > 0) newsPrices = acc.allExact;
    else if (acc.jakartaRough.length > 0) newsPrices = acc.jakartaRough;
    else if (acc.allRough.length > 0) newsPrices = acc.allRough;

    let priceMin = 0;
    let priceMax = 0;
    let priceStatus: "realtime" | "referensi" | "unannounced" = "unannounced";

    if (newsPrices.length > 0) {
      priceMin = Math.min(...newsPrices);
      priceMax = Math.max(...newsPrices);
      priceStatus = "realtime";
    } else if (acc.def.catalogMin > 0) {
      priceMin = acc.def.catalogMin;
      priceMax = acc.def.catalogMax;
      priceStatus = "referensi";
    }

    drafts.push({
      def: acc.def,
      priceMin,
      priceMax,
      priceStatus,
      latestArticle,
      newsCount: acc.articles.length,
    });
  }

  // Compute segment benchmark strictly over priced models
  const minBySegment: Record<string, number> = {};
  for (const d of drafts) {
    if (d.priceMin <= 0) continue;
    const seg = d.def.segment;
    if (minBySegment[seg] === undefined || d.priceMin < minBySegment[seg]) {
      minBySegment[seg] = d.priceMin;
    }
  }

  const flat: FlatModel[] = drafts.map((d) => {
    const hasPrice = d.priceMin > 0;
    const cheapest = minBySegment[d.def.segment] ?? (hasPrice ? d.priceMin : 0);
    const diff = hasPrice ? Number((d.priceMin - cheapest).toFixed(1)) : 0;
    const latestDateIso = d.latestArticle.publishedAt;
    const shortDate = formatShortNewsDateID(latestDateIso);

    return {
      id: buildModelId(d.def.brand, d.def.name),
      brand: d.def.brand,
      country: d.def.country,
      name: d.def.name,
      segment: d.def.segment,
      powertrain: d.def.powertrain,
      priceMin: d.priceMin,
      priceMax: d.priceMax,
      updatedAt: latestDateIso.slice(0, 10),
      source: `${d.latestArticle.source} · ${shortDate}`,
      priceBand: hasPrice ? getPriceBand(d.priceMin) : ">500",
      cheapestInSegment: cheapest,
      diffFromCheapest: diff,
      isCheapestInSegment: hasPrice && diff === 0,
      newsCount: d.newsCount,
      latestNewsTitle: d.latestArticle.title,
      latestNewsUrl: d.latestArticle.link,
      latestNewsDate: latestDateIso,
      priceStatus: d.priceStatus,
    };
  });

  // Sort by latest news recency, then coverage count
  flat.sort((a, b) => {
    const tA = new Date(a.latestNewsDate ?? a.updatedAt).getTime();
    const tB = new Date(b.latestNewsDate ?? b.updatedAt).getTime();
    if (tB !== tA) return tB - tA;
    return (b.newsCount ?? 0) - (a.newsCount ?? 0);
  });

  return flat;
}

export function toJakartaYmd(isoOrYmd: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)) return isoOrYmd;
  const d = new Date(isoOrYmd);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function isIsoWithinDateRange(
  isoOrYmd: string,
  dateFrom?: string,
  dateTo?: string
): boolean {
  if (!dateFrom && !dateTo) return true;
  const ymd = toJakartaYmd(isoOrYmd);
  if (!ymd) return false;
  if (dateFrom && ymd < dateFrom) return false;
  if (dateTo && ymd > dateTo) return false;
  return true;
}

export function filterBrandsByDateRange(
  catalogBrands: CompetitorBrand[],
  newsItems: LiveNewsItem[],
  dateFrom: string,
  dateTo: string
): CompetitorBrand[] {
  if (!dateFrom && !dateTo) return catalogBrands;

  const filteredNews = newsItems.filter((item) =>
    isIsoWithinDateRange(item.publishedAt, dateFrom, dateTo)
  );
  const modelsFromNews = buildRealtimeModelsFromNews(filteredNews, catalogBrands);

  const modelsByBrand = new Map<string, FlatModel[]>();
  for (const m of modelsFromNews) {
    const arr = modelsByBrand.get(m.brand) ?? [];
    arr.push(m);
    modelsByBrand.set(m.brand, arr);
  }

  return catalogBrands.map((b) => {
    const brandModels = (modelsByBrand.get(b.brand) ?? []).map((m) => ({
      name: m.name,
      segment: m.segment,
      powertrain: m.powertrain,
      priceMin: m.priceMin,
      priceMax: m.priceMax,
      updatedAt: m.updatedAt,
      source: m.source,
    }));
    const brandLaunches = b.launches.filter((l) =>
      isIsoWithinDateRange(l.date, dateFrom, dateTo)
    );
    return {
      ...b,
      models: brandModels,
      launches: brandLaunches,
    };
  });
}

export interface SuzukiRivalInfo {
  suzukiLine: string;
  pressureLabel: string;
  badgeClass: string;
}

export function getSuzukiRivalInfo(model: FlatModel): SuzukiRivalInfo {
  const { segment, priceMin } = model;

  if (segment === "City Car") {
    return {
      suzukiLine: "S-Presso",
      pressureLabel:
        priceMin > 0 && priceMin <= 230 ? "Head-to-Head" : "Di Atas S-Presso",
      badgeClass:
        priceMin > 0 && priceMin <= 230
          ? "bg-[#FEE2E2] text-[#B91C1C]"
          : "bg-[#FFF4E5] text-[#C67414]",
    };
  }

  if (segment === "Hatchback") {
    return {
      suzukiLine: "Baleno / Fronx",
      pressureLabel:
        priceMin > 0 && priceMin <= 340
          ? "Head-to-Head"
          : priceMin > 0
            ? "Di Atas Baleno"
            : "Pantauan Baru",
      badgeClass:
        priceMin > 0 && priceMin <= 340
          ? "bg-[#FEE2E2] text-[#B91C1C]"
          : "bg-[#F3F4F6] text-[#4B5563]",
    };
  }

  if (segment === "MPV") {
    if (priceMin > 0 && priceMin <= 350) {
      return {
        suzukiLine: "Ertiga / XL7",
        pressureLabel: "Head-to-Head",
        badgeClass: "bg-[#FEE2E2] text-[#B91C1C]",
      };
    }
    return {
      suzukiLine: "Ertiga / XL7",
      pressureLabel: priceMin > 0 ? "Segmen Atas" : "Pantauan Baru",
      badgeClass: "bg-[#EBF4FB] text-[#003F73]",
    };
  }

  if (segment === "SUV") {
    if (priceMin > 0 && priceMin <= 340) {
      return {
        suzukiLine: "Fronx / XL7",
        pressureLabel: "Head-to-Head",
        badgeClass: "bg-[#FEE2E2] text-[#B91C1C]",
      };
    }
    if (priceMin > 340 && priceMin <= 450) {
      return {
        suzukiLine: "Grand Vitara / XL7",
        pressureLabel: "Bayangi GV",
        badgeClass: "bg-[#FFF4E5] text-[#C67414]",
      };
    }
    return {
      suzukiLine: "Grand Vitara",
      pressureLabel: priceMin > 0 ? "Kelas Atas" : "Pantauan Baru",
      badgeClass: "bg-[#F3F4F6] text-[#4B5563]",
    };
  }

  if (segment === "Niaga") {
    return {
      suzukiLine: "New Carry",
      pressureLabel: "Head-to-Head",
      badgeClass: "bg-[#FEE2E2] text-[#B91C1C]",
    };
  }

  return {
    suzukiLine: "Non-lini Suzuki",
    pressureLabel: "Niche",
    badgeClass: "bg-[#F3F4F6] text-[#6B7280]",
  };
}

export function buildMergedDashboardData(
  catalogBrands: CompetitorBrand[],
  newsItems: LiveNewsItem[],
  dateFrom: string,
  dateTo: string,
  otrOffsetJuta = 0
): {
  mergedBrands: CompetitorBrand[];
  mergedModels: FlatModel[];
} {
  const isDateFiltered = Boolean(dateFrom || dateTo);
  const filteredNews = isDateFiltered
    ? newsItems.filter((item) =>
        isIsoWithinDateRange(item.publishedAt, dateFrom, dateTo)
      )
    : newsItems;

  const newsModels = buildRealtimeModelsFromNews(filteredNews, catalogBrands);
  const newsByKey = new Map<string, FlatModel>();
  for (const nm of newsModels) {
    newsByKey.set(`${nm.brand}|${nm.name.toLowerCase()}`, nm);
  }

  const extraByBrand = new Map<string, FlatModel[]>();
  const catalogKeys = new Set<string>();

  for (const b of catalogBrands) {
    for (const cm of b.models) {
      catalogKeys.add(`${b.brand}|${cm.name.toLowerCase()}`);
    }
  }

  for (const nm of newsModels) {
    const key = `${nm.brand}|${nm.name.toLowerCase()}`;
    if (!catalogKeys.has(key)) {
      const list = extraByBrand.get(nm.brand) ?? [];
      list.push({ ...nm, isNewFromNews: true });
      extraByBrand.set(nm.brand, list);
    }
  }

  const mergedFlatDraft: FlatModel[] = [];
  const mergedBrands: CompetitorBrand[] = catalogBrands.map((b) => {
    const brandLaunches = isDateFiltered
      ? b.launches.filter((l) => isIsoWithinDateRange(l.date, dateFrom, dateTo))
      : b.launches;

    if (isDateFiltered) {
      const dateModels = newsModels.filter((nm) => nm.brand === b.brand);
      const adjustedDateModels: FlatModel[] = dateModels.map((m) => {
        const isNew = !catalogKeys.has(`${b.brand}|${m.name.toLowerCase()}`);
        const adjMin = applyOtrOffset(m.priceMin, otrOffsetJuta);
        const adjMax = applyOtrOffset(m.priceMax, otrOffsetJuta);
        return {
          ...m,
          priceMin: adjMin,
          priceMax: adjMax,
          isNewFromNews: isNew,
        };
      });
      mergedFlatDraft.push(...adjustedDateModels);
      return {
        ...b,
        models: adjustedDateModels.map((m) => ({
          name: m.name,
          segment: m.segment,
          powertrain: m.powertrain,
          priceMin: m.priceMin,
          priceMax: m.priceMax,
          updatedAt: m.updatedAt,
          source: m.source,
        })),
        launches: brandLaunches,
      };
    }

    // Unfiltered: preserve all catalog models + merge news updates + append news-only models
    const mergedBrandModels: CompetitorBrand["models"] = [];
    for (const cm of b.models) {
      const key = `${b.brand}|${cm.name.toLowerCase()}`;
      const nm = newsByKey.get(key);

      let priceMin = cm.priceMin;
      let priceMax = cm.priceMax;
      let priceStatus: FlatModel["priceStatus"] = "referensi";

      if (nm && nm.priceStatus === "realtime" && nm.priceMin > 0) {
        priceMin = nm.priceMin;
        // Preserve catalog upper trim if news headline only mentions starting price
        priceMax =
          nm.priceMin === nm.priceMax && cm.priceMin === nm.priceMin && cm.priceMax > nm.priceMax
            ? cm.priceMax
            : nm.priceMax;
        priceStatus = "realtime";
      }

      const adjMin = applyOtrOffset(priceMin, otrOffsetJuta);
      const adjMax = applyOtrOffset(priceMax, otrOffsetJuta);
      const id = buildModelId(b.brand, cm.name);
      mergedBrandModels.push({
        name: cm.name,
        segment: cm.segment,
        powertrain: cm.powertrain,
        priceMin: adjMin,
        priceMax: adjMax,
        updatedAt: nm?.updatedAt ?? cm.updatedAt,
        source: nm?.source ?? cm.source,
      });

      mergedFlatDraft.push({
        id,
        brand: b.brand,
        country: b.country,
        name: cm.name,
        segment: cm.segment,
        powertrain: cm.powertrain,
        priceMin: adjMin,
        priceMax: adjMax,
        updatedAt: nm?.updatedAt ?? cm.updatedAt,
        source: cm.source ?? "OTR Jakarta",
        priceBand: adjMin > 0 ? getPriceBand(adjMin) : ">500",
        cheapestInSegment: 0,
        diffFromCheapest: 0,
        isCheapestInSegment: false,
        newsCount: nm?.newsCount,
        latestNewsTitle: nm?.latestNewsTitle,
        latestNewsUrl: nm?.latestNewsUrl,
        latestNewsDate: nm?.latestNewsDate,
        priceStatus,
        isNewFromNews: false,
      });
    }

    const extras = extraByBrand.get(b.brand) ?? [];
    for (const ex of extras) {
      const adjMin = applyOtrOffset(ex.priceMin, otrOffsetJuta);
      const adjMax = applyOtrOffset(ex.priceMax, otrOffsetJuta);
      mergedBrandModels.push({
        name: ex.name,
        segment: ex.segment,
        powertrain: ex.powertrain,
        priceMin: adjMin,
        priceMax: adjMax,
        updatedAt: ex.updatedAt,
        source: ex.source,
      });
      mergedFlatDraft.push({
        ...ex,
        priceMin: adjMin,
        priceMax: adjMax,
      });
    }

    return {
      ...b,
      models: mergedBrandModels,
      launches: brandLaunches,
    };
  });

  // Recompute segment cheapest benchmark across unified models
  const minBySegment: Record<string, number> = {};
  for (const m of mergedFlatDraft) {
    if (m.priceMin <= 0) continue;
    if (
      minBySegment[m.segment] === undefined ||
      m.priceMin < minBySegment[m.segment]
    ) {
      minBySegment[m.segment] = m.priceMin;
    }
  }

  const mergedModels: FlatModel[] = mergedFlatDraft.map((m) => {
    const hasPrice = m.priceMin > 0;
    const cheapest = minBySegment[m.segment] ?? (hasPrice ? m.priceMin : 0);
    const diff = hasPrice ? Number((m.priceMin - cheapest).toFixed(1)) : 0;
    return {
      ...m,
      priceBand: hasPrice ? getPriceBand(m.priceMin) : ">500",
      cheapestInSegment: cheapest,
      diffFromCheapest: diff,
      isCheapestInSegment: hasPrice && diff === 0,
    };
  });

  return { mergedBrands, mergedModels };
}
