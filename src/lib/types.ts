export type Powertrain = "EV" | "PHEV" | "Hybrid" | "ICE";

export type Segment =
  | "City Car"
  | "Hatchback"
  | "Sedan"
  | "SUV"
  | "MPV"
  | "Niaga"
  | "Roadster";

export type PriceBandKey =
  | "<200"
  | "200-300"
  | "300-400"
  | "400-500"
  | ">500"
  | "unannounced";

export interface CarModel {
  name: string;
  segment: Segment;
  powertrain: Powertrain;
  priceMin: number;
  priceMax: number;
  updatedAt: string;
  source?: string;
}

export interface LaunchItem {
  model: string;
  event: string;
  date: string;
  note: string;
  price: string | null;
  status?: "Resmi" | "Rumor";
}

export interface CompetitorBrand {
  brand: string;
  country: string;
  models: CarModel[];
  launches: LaunchItem[];
}

export interface ThamrinModelConfig {
  id: string;
  name: string;
  segment: Segment;
  powertrain: Powertrain;
  engineNote: string;
  priceMin: number;
  priceMax: number;
  matchSegments: Segment[];
  sellingPoints: string[];
}

export interface ThamrinBrandLineup {
  brand: string;
  entity: string;
  area: string;
  accentColor: string;
  excludeCompetitorBrands?: string[];
  excludeCompetitorKeywords?: string[];
  models: ThamrinModelConfig[];
}

export interface FlatModel extends CarModel {
  id: string;
  brand: string;
  country: string;
  priceBand: PriceBandKey;
  cheapestInSegment: number;
  diffFromCheapest: number;
  isCheapestInSegment: boolean;
  newsCount?: number;
  latestNewsTitle?: string;
  latestNewsUrl?: string;
  latestNewsDate?: string;
  priceStatus?: "realtime" | "referensi" | "unannounced";
  isNewFromNews?: boolean;
}

export interface FlatLaunch extends LaunchItem {
  id: string;
  brand: string;
}

export interface HotSegmentInfo {
  id: string;
  title: string;
  subtitle: string;
  modelCount: number;
  brandCount: number;
  brands: string[];
  minPrice: number;
  maxPrice: number;
  heatScore: number;
  heatLevel: "Sangat Panas" | "Panas" | "Kompetitif";
  sampleModels: string[];
}

export interface InsightFilterScope {
  brand?: string;
  powertrain?: string;
  priceBand?: string;
  segment?: string;
  dateFrom?: string;
  dateTo?: string;
  forceRefresh?: boolean;
  modelIds?: string[];
  customModels?: FlatModel[];
}

export interface InsightResponse {
  configured: boolean;
  cached?: boolean;
  snapshotDate: string;
  fetchedAt?: string;
  dataHash?: string;
  scopeLabel?: string;
  analyzedModelCount?: number;
  analyzedBrandCount?: number;
  message?: string;
  insight?: {
    ringkasanPasar: string;
    segmenPalingPanas: {
      segmen: string;
      alasan: string;
    }[];
    tigaAncamanUtama: {
      judul: string;
      detail: string;
      dampak: "Tinggi" | "Sedang" | "Rendah";
    }[];
    rekomendasiAksi: {
      target: string;
      aksi: string;
      prioritas: "Segera" | "Jangka Pendek" | "Menengah";
    }[];
  };
}

export interface BrandIntelResponse {
  configured: boolean;
  cached?: boolean;
  brand: string;
  snapshotDate: string;
  message?: string;
  intel?: {
    strategiHarga: string;
    segmenSasaran: string;
    kekuatanUtama: string;
    tingkatAncaman: "Rendah" | "Sedang" | "Tinggi";
    alasanAncaman: string;
  };
}

export interface AskFilterApplied {
  brands: string[];
  excludeBrands: string[];
  segments: Segment[];
  powertrains: Powertrain[];
  minPrice?: number;
  maxPrice?: number;
  sortBy: "priceAsc" | "priceDesc";
  includeLaunches: boolean;
  eventFilter?: string;
  rumorOnly?: boolean;
  summaryChips: string[];
}

export interface AskResponse {
  configured: boolean;
  cached?: boolean;
  question: string;
  snapshotDate: string;
  appliedFilter: AskFilterApplied;
  matchedModels: {
    id: string;
    brand: string;
    name: string;
    segment: Segment;
    powertrain: Powertrain;
    priceMin: number;
    priceMax: number;
    source: string;
    updatedAt: string;
    latestNewsUrl?: string;
    priceStatus?: "realtime" | "referensi" | "unannounced";
  }[];
  matchedLaunches: {
    id: string;
    brand: string;
    model: string;
    event: string;
    date: string;
    price: string | null;
    status: string;
    note: string;
  }[];
  matchedNews?: {
    id: string;
    title: string;
    source: string;
    link: string;
    publishedAt: string;
    brands: string[];
    category: NewsCategory;
    snippet: string;
  }[];
  fetchedAt?: string;
  newsTotalCount?: number;
  answer?: string;
  highlights?: string[];
  message?: string;
}

export type NewsCategory =
  | "Launching"
  | "Harga & Promo"
  | "Strategi & Dealer"
  | "Rumor & Bocoran"
  | "Lainnya";

export type NewsImpact = "Tinggi" | "Sedang" | "Info";

export interface LiveNewsItem {
  id: string;
  title: string;
  link: string;
  source: string;
  publishedAt: string;
  snippet: string;
  imageUrl: string;
  brands: string[];
  category: NewsCategory;
  impact: NewsImpact;
  feedOrigin: string;
  bucket: "live" | "history";
}

export interface LiveNewsResponse {
  items: LiveNewsItem[];
  liveCount: number;
  historyCount: number;
  fetchedAt: string;
  cached: boolean;
  isFallback: boolean;
  activeSources: string[];
  brandCounts: Record<string, number>;
  categoryCounts: Record<NewsCategory, number>;
}

export interface NewsBriefResponse {
  configured: boolean;
  cached?: boolean;
  fetchedAt: string;
  scopeLabel: string;
  articleCount: number;
  message?: string;
  brief?: {
    headlineUtama: string;
    sinyalPenting: {
      merek: string;
      kategori: string;
      ringkasan: string;
    }[];
    tindakanSalesMarketing: {
      tim: "Tim Sales" | "Tim Marketing" | "Manajemen Cabang";
      aksi: string;
    }[];
  };
}

export type OtrRegionKey =
  | "jakarta"
  | "palembang"
  | "lampung"
  | "sumatra"
  | "jabar"
  | "custom";

export interface SalesBattlecardScript {
  pertanyaanBuyer: string;
  jawabanSales: string;
}

export interface SalesBattlecard {
  suzukiLine: string;
  pressureLabel: string;
  posisiHarga: string;
  kompetitorTerdekat?: string[];
  keunggulanSuzuki: string[];
  titikWaspadaKompetitor: string[];
  skripShowroom: SalesBattlecardScript[];
  pesanWhatsapp: string;
}

export interface BattlecardResponse {
  configured: boolean;
  sourceMode: "ai" | "template";
  cached?: boolean;
  brand: string;
  model: string;
  regionLabel: string;
  otrOffsetJuta: number;
  snapshotDate: string;
  message?: string;
  battlecard: SalesBattlecard;
}

export interface WeeklyDigestLinePressure {
  suzukiLine: string;
  totalModels: number;
  headToHeadCount: number;
  cheapestModel: string;
  cheapestPriceMin: number;
}

export interface WeeklyDigestSummary {
  generatedAt: string;
  periodLabel: string;
  regionLabel: string;
  otrOffsetJuta: number;
  totalModels: number;
  totalBrands: number;
  realtimeNewsCount: number;
  newFromNewsCount: number;
  updatedPriceCount: number;
  topMovements: {
    title: string;
    source: string;
    date: string;
    brands: string[];
    category: NewsCategory;
    impact: NewsImpact;
    link: string;
  }[];
  suzukiLinePressures: WeeklyDigestLinePressure[];
  recommendedActions: {
    target: "Tim Sales" | "Tim Marketing" | "Manajemen Cabang";
    aksi: string;
  }[];
  executiveHeadline: string;
  whatsappText: string;
  markdownText: string;
}

export interface WeeklyDigestResponse {
  configured: boolean;
  sourceMode: "ai" | "template";
  cached?: boolean;
  message?: string;
  digest: WeeklyDigestSummary;
}

export interface NewsItemAnalysis {
  ringkasanInti: string;
  dampakPasar: string;
  dampakLevel: "Tinggi" | "Sedang" | "Rendah";
  ancamanLiniSuzuki: string;
  rekomendasiAksi: string[];
  poinBicaraSales: string;
}

export interface NewsItemAnalysisResponse {
  configured: boolean;
  cached?: boolean;
  fetchedAt: string;
  itemId: string;
  message?: string;
  analysis?: NewsItemAnalysis;
}
