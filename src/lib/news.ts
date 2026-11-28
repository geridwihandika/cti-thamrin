import crypto from "crypto";
import fs from "fs";
import path from "path";
import { flattenLaunches } from "./analytics";
import { loadCompetitorsData } from "./llm";
import type {
  CompetitorBrand,
  LiveNewsItem,
  LiveNewsResponse,
  NewsCategory,
  NewsImpact,
} from "./types";

const CACHE_TTL_MS = 30 * 1000;
const LIVE_WINDOW_MS = 72 * 60 * 60 * 1000;
const ARCHIVE_START_DATE = "2026-10-01";
const MIN_PUBLISHED_MS = new Date(`${ARCHIVE_START_DATE}T00:00:00+07:00`).getTime();
const MIN_LIVE_ITEMS = 5;
const MAX_STORED_ITEMS = 800;
const ARCHIVE_FETCH_CONCURRENCY = 14;

const SEED_HISTORY_PATH = path.join(process.cwd(), "data", "news-seed.json");
const CACHE_DIR =
  process.env.VERCEL === "1"
    ? path.join("/tmp", "cti-cache")
    : path.join(process.cwd(), ".next", "cache");
const HISTORY_FILE_PATH = path.join(CACHE_DIR, "news-history.json");
const BACKFILL_META_PATH = path.join(CACHE_DIR, "news-backfill-meta.json");
const FALLBACK_IMAGE_URL = "/thamrin-logo.jpg";

let cachedNews: { timestamp: number; data: LiveNewsResponse } | null = null;
let lastSavedHistoryJson: string | null = null;
let activeBackfillPromise: Promise<LiveNewsItem[]> | null = null;

interface BackfillMeta {
  completedDates: string[];
}

const RSS_FEEDS: { name: string; url: string }[] = [
  {
    name: "CNN Indonesia Otomotif",
    url: "https://www.cnnindonesia.com/otomotif/rss",
  },
  {
    name: "Liputan6 Otomotif",
    url: "https://feed.liputan6.com/rss/otomotif",
  },
  {
    name: "iNews Otomotif",
    url: "https://www.inews.id/feed/otomotif",
  },
  {
    name: "Antara News Otomotif",
    url: "https://www.antaranews.com/rss/otomotif.xml",
  },
  {
    name: "Republika Otomotif",
    url: "https://www.republika.co.id/rss/otomotif",
  },
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isNaN(code) ? "" : String.fromCharCode(code);
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isNaN(code) ? "" : String.fromCharCode(code);
    });
}

function stripHtmlAndWhitespace(input: string): string {
  const decoded = decodeHtmlEntities(input);
  return decoded
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const regex = new RegExp(
    `<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`,
    "i"
  );
  const match = block.match(regex);
  return match ? match[1].trim() : "";
}

function buildBrandMatchers(
  brands: CompetitorBrand[]
): { brand: string; regex: RegExp }[] {
  const customPatterns: Record<string, RegExp> = {
    "Aion (GAC)": /\b(?:aion|gac)\b/i,
    BYD: /\b(?:byd|denza)\b/i,
    Chery: /\b(?:chery|omoda)\b/i,
    GWM: /\b(?:gwm|ora|great\s+wall)\b/i,
    MG: /\b(?:mg|mg4|mg5|cyberster)\b/i,
    // Guard against the common Indonesian verb/adjective "lepas"
    Lepas: /\b(?:lepas\s+(?:e\d|l\d|ev|suv|indonesia|motors)|merek\s+lepas|mobil\s+lepas|sub-?brand\s+lepas)\b/i,
  };

  return brands.map((b) => {
    if (customPatterns[b.brand]) {
      return { brand: b.brand, regex: customPatterns[b.brand] };
    }
    const escaped = b.brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return { brand: b.brand, regex: new RegExp(`\\b${escaped}\\b`, "i") };
  });
}

function detectBrands(
  text: string,
  matchers: { brand: string; regex: RegExp }[]
): string[] {
  const matched: string[] = [];
  for (const m of matchers) {
    if (m.regex.test(text)) {
      matched.push(m.brand);
    }
  }
  return matched;
}

function classifyCategory(text: string): NewsCategory {
  if (
    /\b(?:(?:me)?luncur\w*|launching|(?:di)?rilis\w*|debut|(?:di)?perkenal\w*|pameran|gaw|giias|gjaw|iims|resmi\s+hadir|masuk\s+indonesia)\b/i.test(
      text
    )
  ) {
    return "Launching";
  }
  if (
    /\b(?:harga|otr|rp\s?\d|juta|miliar|diskon|promo|cashback|subsidi|cicilan|dp\s+ringan|insentif|ppnbm|banting\s+harga|turun\s+harga|termurah|murah|terjangkau)\b/i.test(
      text
    )
  ) {
    return "Harga & Promo";
  }
  if (
    /\b(?:rumor|bocoran|spy\s?shot|tease\w*|diduga|kabarnya|sinyal|bakal\s+masuk|rencana\s+masuk|segera\s+hadir|uji\s+coba|terpantau)\b/i.test(
      text
    )
  ) {
    return "Rumor & Bocoran";
  }
  if (
    /\b(?:dealer|diler|pabrik|tkdn|produksi|ekspor|investasi|penjualan|wholesales|retail|gaikindo|purnajual|aftersales|servis|layanan|jaringan|strategi|ekspansi|target|spesifikasi|jarak\s+tempuh|baterai)\b/i.test(
      text
    )
  ) {
    return "Strategi & Dealer";
  }
  return "Lainnya";
}

function classifyImpact(category: NewsCategory, text: string): NewsImpact {
  if (category === "Launching") return "Tinggi";
  if (
    category === "Harga & Promo" &&
    /\b(?:harga|otr|diskon|promo|resmi|(?:me)?luncur\w*|launching|(?:di)?rilis\w*|debut|gaw|giias|murah)\b/i.test(
      text
    )
  ) {
    return "Tinggi";
  }
  if (
    category === "Harga & Promo" ||
    category === "Strategi & Dealer" ||
    category === "Rumor & Bocoran"
  ) {
    return "Sedang";
  }
  return "Info";
}

async function fetchText(url: string, acceptHeader: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: acceptHeader,
      },
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFeedXml(url: string): Promise<string> {
  return fetchText(
    url,
    "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
  );
}

function extractImageUrl(block: string): string | undefined {
  const patterns = [
    /<enclosure[^>]+url=["']([^"']+)["']/i,
    /<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i,
    /<img[^>]+src=["']([^"']+)["']/i,
  ];
  for (const re of patterns) {
    const match = block.match(re);
    if (match?.[1]) {
      const cleaned = decodeHtmlEntities(match[1]).trim();
      if (/^https?:\/\//i.test(cleaned)) {
        return cleaned;
      }
    }
  }
  return undefined;
}

function buildNewsItemId(title: string, source: string): string {
  return crypto
    .createHash("sha1")
    .update(`${title.toLowerCase()}|${source}`)
    .digest("hex")
    .slice(0, 12);
}

function parseRssItems(
  xml: string,
  feed: { name: string },
  matchers: { brand: string; regex: RegExp }[]
): LiveNewsItem[] {
  const items: LiveNewsItem[] = [];
  const itemMatches = xml.match(/<item(?:\s+[^>]*)?>[\s\S]*?<\/item>/gi) ?? [];

  for (const block of itemMatches) {
    const rawTitle = stripHtmlAndWhitespace(extractTag(block, "title"));
    const rawLink = decodeHtmlEntities(extractTag(block, "link")).trim();
    const rawPubDate = stripHtmlAndWhitespace(extractTag(block, "pubDate"));
    const rawDescTag = extractTag(block, "description");
    const rawDesc = stripHtmlAndWhitespace(rawDescTag);
    const rawSource = stripHtmlAndWhitespace(extractTag(block, "source"));
    const imageUrl =
      extractImageUrl(block) ?? extractImageUrl(decodeHtmlEntities(rawDescTag));

    // Skip articles without a valid photo so 100% of cards display real editorial imagery
    if (!rawTitle || !rawLink || !imageUrl) continue;

    const cleanTitle = rawTitle;
    const source = rawSource || feed.name;

    let snippet = rawDesc;
    if (snippet.length < 15) {
      snippet = `Liputan ${source} terkait pergerakan merek kompetitor otomotif di Indonesia.`;
    }
    if (snippet.length > 210) {
      snippet = `${snippet.slice(0, 207).trim()}...`;
    }

    const searchText = `${cleanTitle} ${snippet}`;
    const detectedBrands = detectBrands(searchText, matchers);
    if (detectedBrands.length === 0) continue;

    const parsedDate = new Date(rawPubDate);
    const isoDate = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    const category = classifyCategory(searchText);
    const impact = classifyImpact(category, searchText);

    items.push({
      id: buildNewsItemId(cleanTitle, source),
      title: cleanTitle,
      link: rawLink,
      source,
      publishedAt: isoDate,
      snippet,
      imageUrl,
      brands: detectedBrands,
      category,
      impact,
      feedOrigin: feed.name,
      bucket: "live",
    });
  }

  return items;
}

function parseLiputan6IndexHtml(
  html: string,
  matchers: { brand: string; regex: RegExp }[]
): LiveNewsItem[] {
  const items: LiveNewsItem[] = [];
  const blocks =
    html.match(/<article class="articles--rows--item"[\s\S]*?<\/article>/gi) ??
    [];

  for (const block of blocks) {
    const linkMatch =
      block.match(
        /class="articles--rows--item__title-link"[^>]*href=["']([^"']+)["']/i
      ) ??
      block.match(
        /href=["'](https:\/\/www\.liputan6\.com\/otomotif\/read\/[^"']+)["']/i
      );
    const rawLink = linkMatch?.[1]
      ? decodeHtmlEntities(linkMatch[1]).trim()
      : "";

    const titleMatch =
      block.match(/data-template-var=["']title["']>([\s\S]*?)<\/span>/i) ??
      block.match(
        /class="articles--rows--item__title-link"[^>]*title=["']([^"']+)["']/i
      );
    const cleanTitle = titleMatch?.[1]
      ? stripHtmlAndWhitespace(titleMatch[1])
      : "";

    const imgMatch = block.match(
      /<img[^>]+(?:data-src|src)=["'](https?:\/\/[^"']+)["']/i
    );
    const imageUrl = imgMatch?.[1]
      ? decodeHtmlEntities(imgMatch[1]).trim()
      : "";

    const dtMatch = block.match(/datetime=["']([^"']+)["']/i);
    const parsedDate = dtMatch?.[1] ? new Date(dtMatch[1]) : null;
    if (!parsedDate || Number.isNaN(parsedDate.getTime())) continue;
    if (!cleanTitle || !rawLink || !imageUrl) continue;

    const sumMatch = block.match(
      /data-template-var=["']summary["']>([\s\S]*?)<\/div>/i
    );
    let snippet = sumMatch?.[1] ? stripHtmlAndWhitespace(sumMatch[1]) : "";
    const source = "Liputan6 Otomotif";

    if (snippet.length < 15) {
      snippet = `Liputan ${source} terkait pergerakan merek kompetitor otomotif di Indonesia.`;
    }
    if (snippet.length > 210) {
      snippet = `${snippet.slice(0, 207).trim()}...`;
    }

    const searchText = `${cleanTitle} ${snippet}`;
    const detectedBrands = detectBrands(searchText, matchers);
    if (detectedBrands.length === 0) continue;

    const category = classifyCategory(searchText);
    const impact = classifyImpact(category, searchText);

    items.push({
      id: buildNewsItemId(cleanTitle, source),
      title: cleanTitle,
      link: rawLink,
      source,
      publishedAt: parsedDate.toISOString(),
      snippet,
      imageUrl,
      brands: detectedBrands,
      category,
      impact,
      feedOrigin: "Liputan6 Otomotif Indeks",
      bucket: "history",
    });
  }

  return items;
}

function getJakartaDateStr(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function listDatesInclusive(startStr: string, endStr: string): string[] {
  const out: string[] = [];
  const cur = new Date(`${startStr}T00:00:00Z`);
  const end = new Date(`${endStr}T00:00:00Z`);
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

function loadBackfillMeta(): BackfillMeta {
  try {
    if (!fs.existsSync(BACKFILL_META_PATH)) return { completedDates: [] };
    const parsed = JSON.parse(fs.readFileSync(BACKFILL_META_PATH, "utf-8"));
    if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray(parsed.completedDates)
    ) {
      return {
        completedDates: parsed.completedDates.filter(
          (d: unknown): d is string => typeof d === "string"
        ),
      };
    }
    return { completedDates: [] };
  } catch {
    return { completedDates: [] };
  }
}

function saveBackfillMeta(meta: BackfillMeta): void {
  try {
    fs.mkdirSync(path.dirname(BACKFILL_META_PATH), { recursive: true });
    fs.writeFileSync(
      BACKFILL_META_PATH,
      JSON.stringify(meta, null, 2),
      "utf-8"
    );
  } catch {
    // Non-fatal
  }
}

async function fetchArchiveDateItems(
  dateStr: string,
  matchers: { brand: string; regex: RegExp }[]
): Promise<{ items: LiveNewsItem[]; ok: boolean }> {
  const [y, m, d] = dateStr.split("-");
  const lipUrl = `https://www.liputan6.com/otomotif/indeks/${y}/${m}/${d}`;

  try {
    const html = await fetchText(
      lipUrl,
      "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8"
    );
    return { items: parseLiputan6IndexHtml(html, matchers), ok: true };
  } catch {
    return { items: [], ok: false };
  }
}

async function fetchMissingArchiveDates(
  matchers: { brand: string; regex: RegExp }[]
): Promise<LiveNewsItem[]> {
  const todayWib = getJakartaDateStr(new Date());
  const allDates = listDatesInclusive(ARCHIVE_START_DATE, todayWib);
  const meta = loadBackfillMeta();
  const completedSet = new Set(meta.completedDates);

  // Past dates before today are only fetched once; today is always checked live
  let datesToFetch = allDates.filter((d) => !completedSet.has(d));
  if (datesToFetch.length === 0) return [];

  // Cap cold-start archive scraping on serverless (Vercel) so /api/news stays well inside function timeouts
  if (process.env.VERCEL === "1" && datesToFetch.length > 7) {
    datesToFetch = datesToFetch.slice(-7);
  }

  const collected: LiveNewsItem[] = [];
  let completedChanged = false;
  const deadlineMs = Date.now() + (process.env.VERCEL === "1" ? 5500 : 20000);

  for (let i = 0; i < datesToFetch.length; i += ARCHIVE_FETCH_CONCURRENCY) {
    if (Date.now() > deadlineMs) break;
    const chunk = datesToFetch.slice(i, i + ARCHIVE_FETCH_CONCURRENCY);
    const results = await Promise.all(
      chunk.map(async (dateStr) => ({
        dateStr,
        ...(await fetchArchiveDateItems(dateStr, matchers)),
      }))
    );

    for (const r of results) {
      collected.push(...r.items);
      if (r.ok && r.dateStr < todayWib && !completedSet.has(r.dateStr)) {
        completedSet.add(r.dateStr);
        completedChanged = true;
      }
    }
  }

  if (completedChanged) {
    saveBackfillMeta({ completedDates: Array.from(completedSet).sort() });
  }

  return collected;
}

function isValidStoredNewsItem(item: unknown): item is LiveNewsItem {
  return (
    Boolean(item) &&
    typeof item === "object" &&
    typeof (item as LiveNewsItem).id === "string" &&
    typeof (item as LiveNewsItem).title === "string" &&
    typeof (item as LiveNewsItem).publishedAt === "string" &&
    typeof (item as LiveNewsItem).imageUrl === "string" &&
    /^https?:\/\//i.test((item as LiveNewsItem).imageUrl) &&
    Array.isArray((item as LiveNewsItem).brands)
  );
}

function readNewsJsonFile(filePath: string): LiveNewsItem[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    if (filePath === HISTORY_FILE_PATH) {
      lastSavedHistoryJson = raw;
    }
    return parsed.filter(isValidStoredNewsItem);
  } catch {
    return [];
  }
}

function loadNewsHistory(): LiveNewsItem[] {
  const seedItems = readNewsJsonFile(SEED_HISTORY_PATH);
  const runtimeItems = readNewsJsonFile(HISTORY_FILE_PATH);
  const memItems = cachedNews?.data.items ?? [];
  return [...memItems, ...runtimeItems, ...seedItems];
}

function saveNewsHistory(items: LiveNewsItem[]): void {
  try {
    const serialized = JSON.stringify(
      items.slice(0, MAX_STORED_ITEMS),
      null,
      2
    );
    if (serialized === lastSavedHistoryJson) return;
    fs.mkdirSync(path.dirname(HISTORY_FILE_PATH), { recursive: true });
    fs.writeFileSync(HISTORY_FILE_PATH, serialized, "utf-8");
    lastSavedHistoryJson = serialized;
  } catch {
    // Non-fatal: in-memory response still succeeds even if filesystem write fails
  }
}

function buildCounts(items: LiveNewsItem[]) {
  const brandCounts: Record<string, number> = {};
  const categoryCounts: Record<NewsCategory, number> = {
    Launching: 0,
    "Harga & Promo": 0,
    "Strategi & Dealer": 0,
    "Rumor & Bocoran": 0,
    Lainnya: 0,
  };

  for (const item of items) {
    categoryCounts[item.category] += 1;
    for (const b of item.brands) {
      brandCounts[b] = (brandCounts[b] ?? 0) + 1;
    }
  }

  return { brandCounts, categoryCounts };
}

function buildFallbackResponse(brands: CompetitorBrand[]): LiveNewsResponse {
  const launches = flattenLaunches(brands);
  const unsorted: LiveNewsItem[] = launches.map((l) => {
    const isRumor = l.status === "Rumor";
    const category: NewsCategory = isRumor ? "Rumor & Bocoran" : "Launching";
    const impact: NewsImpact = isRumor ? "Sedang" : "Tinggi";
    return {
      id: `fallback-${l.id}`,
      title: `${l.model} (${l.event})${l.price ? ` — ${l.price}` : ""}`,
      link: "#",
      source: "Arsip Riset Thamrin (Offline Fallback)",
      publishedAt: new Date(`${l.date}T09:00:00+07:00`).toISOString(),
      snippet: l.note,
      imageUrl: FALLBACK_IMAGE_URL,
      brands: [l.brand],
      category,
      impact,
      feedOrigin: "Data Lokal",
      bucket: "live",
    };
  });

  unsorted.sort((a, b) => {
    const tA = new Date(a.publishedAt).getTime();
    const tB = new Date(b.publishedAt).getTime();
    return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
  });

  const items: LiveNewsItem[] = unsorted.map((item, idx) => ({
    ...item,
    bucket: idx < MIN_LIVE_ITEMS ? "live" : "history",
  }));

  const liveCount = items.filter((i) => i.bucket === "live").length;
  const historyCount = items.length - liveCount;
  const { brandCounts, categoryCounts } = buildCounts(items);

  return {
    items,
    liveCount,
    historyCount,
    fetchedAt: new Date().toISOString(),
    cached: false,
    isFallback: true,
    activeSources: ["Arsip Riset Thamrin"],
    brandCounts,
    categoryCounts,
  };
}

export async function fetchLiveCompetitorNews(
  forceRefresh = false
): Promise<LiveNewsResponse> {
  if (
    !forceRefresh &&
    cachedNews &&
    Date.now() - cachedNews.timestamp < CACHE_TTL_MS
  ) {
    return {
      ...cachedNews.data,
      cached: true,
    };
  }

  const brands = loadCompetitorsData();
  const matchers = buildBrandMatchers(brands);

  if (!activeBackfillPromise) {
    activeBackfillPromise = fetchMissingArchiveDates(matchers).finally(() => {
      activeBackfillPromise = null;
    });
  }

  const [feedResults, archiveItems] = await Promise.all([
    Promise.allSettled(
      RSS_FEEDS.map(async (feed) => {
        const xml = await fetchFeedXml(feed.url);
        return {
          feedName: feed.name,
          items: parseRssItems(xml, feed, matchers),
        };
      })
    ),
    activeBackfillPromise,
  ]);

  const freshItems: LiveNewsItem[] = [...archiveItems];
  const activeSources: string[] = [];

  for (const res of feedResults) {
    if (res.status === "fulfilled") {
      activeSources.push(res.value.feedName);
      freshItems.push(...res.value.items);
    }
  }

  const historyItems = loadNewsHistory();

  if (freshItems.length === 0 && historyItems.length === 0) {
    return buildFallbackResponse(brands);
  }

  const mergedItems = [...freshItems, ...historyItems].filter((item) => {
    const ts = new Date(item.publishedAt).getTime();
    return !Number.isNaN(ts) && ts >= MIN_PUBLISHED_MS;
  });

  if (mergedItems.length === 0) {
    return buildFallbackResponse(brands);
  }

  // Sort newest first before deduping so the freshest article/URL (e.g. RSS 673x379 over index 200x112) wins
  mergedItems.sort((a, b) => {
    const tA = new Date(a.publishedAt).getTime();
    const tB = new Date(b.publishedAt).getTime();
    return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
  });

  const seenKeys = new Set<string>();
  const deduped: LiveNewsItem[] = [];

  for (const item of mergedItems) {
    const key = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 65);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(item);
    if (deduped.length >= MAX_STORED_ITEMS) break;
  }

  const cutoffMs = Date.now() - LIVE_WINDOW_MS;
  const bucketed: LiveNewsItem[] = deduped.map((item, idx) => {
    const ts = new Date(item.publishedAt).getTime();
    const isLive =
      (!Number.isNaN(ts) && ts >= cutoffMs) || idx < MIN_LIVE_ITEMS;
    return {
      ...item,
      bucket: isLive ? "live" : "history",
    };
  });

  if (freshItems.length > 0) {
    saveNewsHistory(bucketed);
  }

  const liveCount = bucketed.filter((i) => i.bucket === "live").length;
  const historyCount = bucketed.length - liveCount;
  const { brandCounts, categoryCounts } = buildCounts(bucketed);

  const response: LiveNewsResponse = {
    items: bucketed,
    liveCount,
    historyCount,
    fetchedAt: new Date().toISOString(),
    cached: false,
    isFallback: false,
    activeSources:
      activeSources.length > 0 ? activeSources : ["Arsip Histori Lokal"],
    brandCounts,
    categoryCounts,
  };

  cachedNews = {
    timestamp: Date.now(),
    data: response,
  };

  return response;
}
