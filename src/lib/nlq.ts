import { flattenLaunches, flattenModels, formatNumberID } from "./analytics";
import type {
  AskFilterApplied,
  AskResponse,
  CompetitorBrand,
  LiveNewsItem,
  Powertrain,
  Segment,
} from "./types";

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePriceValue(rawNum: string, rawUnit?: string): number {
  const num = parseFloat(rawNum.replace(",", "."));
  if (Number.isNaN(num)) return 0;
  if (rawUnit && /^m/i.test(rawUnit)) {
    return num * 1000;
  }
  return num;
}

const STOPWORDS = new Set([
  "apa",
  "saja",
  "mana",
  "yang",
  "dan",
  "atau",
  "di",
  "ke",
  "dari",
  "untuk",
  "dengan",
  "tentang",
  "soal",
  "berita",
  "news",
  "terbaru",
  "live",
  "realtime",
  "mobil",
  "harga",
  "bawah",
  "atas",
  "antara",
  "sampai",
  "hingga",
  "juta",
  "miliar",
  "bandingkan",
  "daftar",
  "sebutkan",
  "cari",
  "tolong",
  "berapa",
  "paling",
  "mengancam",
  "suzuki",
  "kompetitor",
  "indonesia",
  "launching",
  "rilis",
  "meluncur",
]);

export function parseNaturalLanguageQuery(
  question: string,
  brands: CompetitorBrand[]
): AskFilterApplied {
  const qRaw = question.trim();
  // Remove "ICE BSD" venue mention before checking ICE combustion powertrain
  const qNoVenue = qRaw.replace(/\bice\s+bsd\b/gi, " ");
  const qLower = qNoVenue.toLowerCase();

  // 1. Brands & excluded brands
  const detectedBrands = new Set<string>();
  const excludedBrands = new Set<string>();

  const brandAliases: { pattern: RegExp; canonical: string }[] = brands.map((b) => {
    if (b.brand === "Aion (GAC)") {
      return { pattern: /\b(aion|gac)\b/i, canonical: b.brand };
    }
    if (b.brand === "Lepas") {
      return {
        pattern: /\b(?:lepas\s+(?:e\d|l\d|ev|suv|indonesia|motors)|merek\s+lepas|mobil\s+lepas|lepas)\b/i,
        canonical: b.brand,
      };
    }
    return {
      pattern: new RegExp(`\\b${escapeRegex(b.brand)}\\b`, "i"),
      canonical: b.brand,
    };
  });

  // Check negated brand mentions like "selain BYD" or "kecuali Wuling"
  const negationPattern =
    /\b(?:selain|kecuali|bukan)\s+([a-z0-9()]+(?:\s+[a-z0-9()]+)?)/gi;
  let negMatch: RegExpExecArray | null;
  while ((negMatch = negationPattern.exec(qNoVenue)) !== null) {
    const phrase = negMatch[1];
    for (const alias of brandAliases) {
      if (alias.pattern.test(phrase)) {
        excludedBrands.add(alias.canonical);
      }
    }
  }

  for (const alias of brandAliases) {
    if (alias.pattern.test(qNoVenue) && !excludedBrands.has(alias.canonical)) {
      detectedBrands.add(alias.canonical);
    }
  }

  // 2. Segments
  const segments: Segment[] = [];
  const segmentMatchers: { pattern: RegExp; segment: Segment }[] = [
    { pattern: /\bsuv\b/i, segment: "SUV" },
    { pattern: /\bmpv\b/i, segment: "MPV" },
    { pattern: /\bhatchback\b/i, segment: "Hatchback" },
    { pattern: /\bcity\s*car\b/i, segment: "City Car" },
    { pattern: /\bsedan\b/i, segment: "Sedan" },
    { pattern: /\b(?:niaga|komersial)\b/i, segment: "Niaga" },
    { pattern: /\broadster\b/i, segment: "Roadster" },
  ];
  for (const sm of segmentMatchers) {
    if (sm.pattern.test(qNoVenue)) {
      segments.push(sm.segment);
    }
  }

  // 3. Powertrains (strict word boundaries so "ev" never matches "phev" or "nevo")
  const powertrains: Powertrain[] = [];
  if (/\bphev\b|plug[\s-]?in/i.test(qNoVenue)) {
    powertrains.push("PHEV");
  }
  if (/\b(?:ev|bev)\b|listrik|elektrik/i.test(qNoVenue)) {
    powertrains.push("EV");
  }
  if (/\b(?:hybrid|hev)\b|hibrida/i.test(qNoVenue)) {
    powertrains.push("Hybrid");
  }
  if (/\bice\b|\bbensin\b|\bkonvensional\b/i.test(qNoVenue)) {
    powertrains.push("ICE");
  }

  // 4. Price bounds (in juta Rupiah)
  let minPrice: number | undefined;
  let maxPrice: number | undefined;

  const rangeMatch = qNoVenue.match(
    /(?:antara\s+)?(?:rp\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|miliar|milyar|m)?\s*(?:-|–|—|sampai|hingga|s\/d)\s*(?:rp\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|miliar|milyar)\b/i
  );
  if (rangeMatch) {
    const firstUnit = rangeMatch[2] || rangeMatch[4];
    const p1 = parsePriceValue(rangeMatch[1], firstUnit);
    const p2 = parsePriceValue(rangeMatch[3], rangeMatch[4]);
    minPrice = Math.min(p1, p2);
    maxPrice = Math.max(p1, p2);
  } else {
    const upperMatch = qNoVenue.match(
      /(?:di\s*bawah|dibawah|kurang\s+dari|maksimal|maks|under|budget|<=?)\s*(?:rp\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|miliar|milyar)?/i
    );
    if (upperMatch) {
      maxPrice = parsePriceValue(upperMatch[1], upperMatch[2]);
    }

    const lowerMatch = qNoVenue.match(
      /(?:di\s*atas|diatas|lebih\s+dari|minimal|min|mulai|over|>=?)\s*(?:rp\s*)?(\d+(?:[.,]\d+)?)\s*(jt|juta|miliar|milyar)?/i
    );
    if (lowerMatch) {
      minPrice = parsePriceValue(lowerMatch[1], lowerMatch[2]);
    }
  }

  // 5. Sort direction
  const sortBy: "priceAsc" | "priceDesc" =
    /\b(termahal|paling\s+mahal|mewah|tertinggi)\b/i.test(qLower)
      ? "priceDesc"
      : "priceAsc";

  // 6. Launch & news intent
  const includeLaunches =
    /\b(launching|rilis|luncur|peluncuran|pameran|gaw|giias|rumor|terbaru)\b|\bice\s+bsd\b/i.test(
      qRaw
    );

  let eventFilter: string | undefined;
  if (/\bgaw\b|\bice\s+bsd\b/i.test(qRaw)) {
    eventFilter = "GAW 2026";
  } else if (/\bgiias\b/i.test(qRaw)) {
    eventFilter = "GIIAS 2026";
  }

  const rumorOnly = /\brumor\b/i.test(qRaw) && !/\bresmi\b/i.test(qRaw);

  // 7. Summary chips
  const summaryChips: string[] = [];
  const brandsArr = Array.from(detectedBrands);
  const excludeArr = Array.from(excludedBrands);

  if (brandsArr.length > 0) summaryChips.push(`Merek: ${brandsArr.join(", ")}`);
  if (excludeArr.length > 0) summaryChips.push(`Kecuali: ${excludeArr.join(", ")}`);
  if (segments.length > 0) summaryChips.push(`Segmen: ${segments.join(", ")}`);
  if (powertrains.length > 0) summaryChips.push(`Powertrain: ${powertrains.join(", ")}`);

  if (minPrice !== undefined && maxPrice !== undefined) {
    summaryChips.push(`Harga: Rp${formatNumberID(minPrice)}–${formatNumberID(maxPrice)} jt`);
  } else if (maxPrice !== undefined) {
    summaryChips.push(`Harga ≤ Rp${formatNumberID(maxPrice)} jt`);
  } else if (minPrice !== undefined) {
    summaryChips.push(`Harga ≥ Rp${formatNumberID(minPrice)} jt`);
  }

  if (eventFilter) summaryChips.push(`Event: ${eventFilter}`);
  else if (includeLaunches) summaryChips.push("Fokus: Launching & Berita");
  if (rumorOnly) summaryChips.push("Status: Rumor");
  if (/\b(?:promo|diskon|cashback)\b/i.test(qRaw)) summaryChips.push("Fokus: Promo & Diskon");
  if (/\b(?:berita|news|kabar|isu|update)\b/i.test(qRaw)) summaryChips.push("Fokus: Berita Live");
  if (sortBy === "priceDesc") summaryChips.push("Urutan: Termahal");

  if (summaryChips.length === 0) {
    const hasCatalogPhrase =
      /\b(termurah|paling\s+murah|termahal|paling\s+mahal|daftar\s+mobil|semua\s+mobil|mobil\s+china|tipe\s+apa|harga\s+mobil)\b/i.test(
        qRaw
      );
    if (hasCatalogPhrase) {
      const totalModels = brands.reduce((s, b) => s + b.models.length, 0);
      summaryChips.push(`Data Realtime (${totalModels} tipe)`);
    } else {
      summaryChips.push("Pertanyaan Global (AI)");
    }
  }

  return {
    brands: brandsArr,
    excludeBrands: excludeArr,
    segments,
    powertrains,
    minPrice,
    maxPrice,
    sortBy,
    includeLaunches,
    eventFilter,
    rumorOnly: rumorOnly || undefined,
    summaryChips,
  };
}

function extractQueryKeywords(question: string): string[] {
  return question
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOPWORDS.has(tok) && !/^\d+$/.test(tok));
}

export function executeNlqFilter(
  question: string,
  brands: CompetitorBrand[],
  newsItems: LiveNewsItem[] = [],
  realtimeUrlByModelId?: Map<string, { url?: string; priceStatus?: "realtime" | "referensi" | "unannounced" }>
): {
  appliedFilter: AskFilterApplied;
  matchedModels: AskResponse["matchedModels"];
  matchedLaunches: AskResponse["matchedLaunches"];
  matchedNews: NonNullable<AskResponse["matchedNews"]>;
} {
  const appliedFilter = parseNaturalLanguageQuery(question, brands);
  const allModels = flattenModels(brands);
  const allLaunches = flattenLaunches(brands);

  const hasBroadModelCriteria =
    appliedFilter.segments.length > 0 ||
    appliedFilter.powertrains.length > 0 ||
    appliedFilter.minPrice !== undefined ||
    appliedFilter.maxPrice !== undefined;

  const directModelIds = new Set<string>();
  if (!hasBroadModelCriteria) {
    const qClean = question.toLowerCase();
    for (const m of allModels) {
      const fullCombo = `${m.brand.replace(" (GAC)", "")} ${m.name}`.toLowerCase();
      if (qClean.includes(fullCombo)) {
        directModelIds.add(m.id);
        continue;
      }
      if (m.name.length >= 3) {
        const nameRegex = new RegExp(`\\b${escapeRegex(m.name)}\\b`, "i");
        if (nameRegex.test(question)) {
          directModelIds.add(m.id);
        }
      }
    }
  }

  const isNewsHeavyQuery =
    /\b(?:berita|news|promo|diskon|cashback|isu|recall|flash\s*charging|v2l|v2v|kabar|update)\b/i.test(
      question
    ) &&
    !hasBroadModelCriteria &&
    directModelIds.size === 0;

  const isPureLaunchQuery =
    appliedFilter.includeLaunches &&
    !hasBroadModelCriteria &&
    directModelIds.size === 0;

  const hasSpecificCatalogIntent =
    appliedFilter.brands.length > 0 ||
    appliedFilter.excludeBrands.length > 0 ||
    hasBroadModelCriteria ||
    directModelIds.size > 0 ||
    /\b(termurah|paling\s+murah|termahal|paling\s+mahal|daftar\s+mobil|semua\s+mobil|mobil\s+china|tipe\s+apa|harga\s+mobil)\b/i.test(
      question
    );

  let matchedModels: AskResponse["matchedModels"] = [];

  if (!isPureLaunchQuery && !isNewsHeavyQuery && hasSpecificCatalogIntent) {
    const hasPriceFilter =
      appliedFilter.minPrice !== undefined || appliedFilter.maxPrice !== undefined;

    const filtered = allModels.filter((m) => {
      if (
        appliedFilter.brands.length > 0 &&
        !appliedFilter.brands.includes(m.brand)
      ) {
        return false;
      }
      if (appliedFilter.excludeBrands.includes(m.brand)) {
        return false;
      }
      if (
        appliedFilter.segments.length > 0 &&
        !appliedFilter.segments.includes(m.segment)
      ) {
        return false;
      }
      if (
        appliedFilter.powertrains.length > 0 &&
        !appliedFilter.powertrains.includes(m.powertrain)
      ) {
        return false;
      }
      if (hasPriceFilter && m.priceMin <= 0) {
        return false;
      }
      if (
        appliedFilter.minPrice !== undefined &&
        m.priceMin < appliedFilter.minPrice
      ) {
        return false;
      }
      if (
        appliedFilter.maxPrice !== undefined &&
        m.priceMin > appliedFilter.maxPrice
      ) {
        return false;
      }
      if (directModelIds.size > 0 && !directModelIds.has(m.id)) {
        return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const aUnpriced = a.priceMin <= 0;
      const bUnpriced = b.priceMin <= 0;
      if (aUnpriced !== bUnpriced) return aUnpriced ? 1 : -1;
      return appliedFilter.sortBy === "priceDesc"
        ? b.priceMin - a.priceMin
        : a.priceMin - b.priceMin;
    });

    matchedModels = filtered.map((m) => {
      const extra = realtimeUrlByModelId?.get(m.id);
      return {
        id: m.id,
        brand: m.brand,
        name: m.name,
        segment: m.segment,
        powertrain: m.powertrain,
        priceMin: m.priceMin,
        priceMax: m.priceMax,
        source: m.source ?? "OTR Jakarta",
        updatedAt: m.updatedAt,
        latestNewsUrl: extra?.url,
        priceStatus: extra?.priceStatus,
      };
    });
  }

  let matchedLaunches: AskResponse["matchedLaunches"] = [];
  if (appliedFilter.includeLaunches) {
    matchedLaunches = allLaunches
      .filter((l) => {
        if (
          appliedFilter.brands.length > 0 &&
          !appliedFilter.brands.includes(l.brand)
        ) {
          return false;
        }
        if (appliedFilter.excludeBrands.includes(l.brand)) {
          return false;
        }
        if (appliedFilter.eventFilter && l.event !== appliedFilter.eventFilter) {
          return false;
        }
        if (appliedFilter.rumorOnly && l.status !== "Rumor") {
          return false;
        }
        return true;
      })
      .map((l) => ({
        id: l.id,
        brand: l.brand,
        model: l.model,
        event: l.event,
        date: l.date,
        price: l.price,
        status: l.status ?? "Resmi",
        note: l.note,
      }));
  }

  // Match relevant real-time news articles for grounding
  const keywords = extractQueryKeywords(question);
  const directModelNames = matchedModels.slice(0, 6).map((m) => m.name.toLowerCase());

  const scoredNews = newsItems
    .filter((item) => {
      if (
        appliedFilter.brands.length > 0 &&
        !item.brands.some((b) => appliedFilter.brands.includes(b))
      ) {
        return false;
      }
      if (
        appliedFilter.excludeBrands.length > 0 &&
        item.brands.every((b) => appliedFilter.excludeBrands.includes(b))
      ) {
        return false;
      }
      return true;
    })
    .map((item) => {
      const hay = `${item.title} ${item.snippet}`.toLowerCase();
      let score = 0;

      for (const nm of directModelNames) {
        if (hay.includes(nm)) score += 5;
      }
      if (appliedFilter.eventFilter) {
        const evToken = appliedFilter.eventFilter.split(" ")[0].toLowerCase();
        if (hay.includes(evToken)) score += 4;
      }
      if (/\b(?:promo|diskon|cashback)\b/i.test(question) && /(?:promo|diskon|cashback)/i.test(hay)) {
        score += 5;
      }
      for (const kw of keywords) {
        if (hay.includes(kw)) score += 2;
      }
      if (appliedFilter.brands.some((b) => item.brands.includes(b))) {
        score += 1;
      }
      if (item.bucket === "live") score += 0.5;

      return { item, score };
    })
    .filter(({ score }) => {
      if (!hasSpecificCatalogIntent && !appliedFilter.includeLaunches && !isNewsHeavyQuery) {
        return score >= 4;
      }
      return score >= (keywords.length > 0 || directModelNames.length > 0 ? 2 : 1);
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (
        new Date(b.item.publishedAt).getTime() -
        new Date(a.item.publishedAt).getTime()
      );
    })
    .slice(0, 4)
    .map(({ item }) => ({
      id: item.id,
      title: item.title,
      source: item.source,
      link: item.link,
      publishedAt: item.publishedAt,
      brands: item.brands,
      category: item.category,
      snippet: item.snippet,
    }));

  return {
    appliedFilter,
    matchedModels,
    matchedLaunches,
    matchedNews: scoredNews,
  };
}
