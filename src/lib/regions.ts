import type { OtrRegionKey } from "./types";

export interface OtrRegionOption {
  key: OtrRegionKey;
  label: string;
  shortLabel: string;
  defaultOffsetJuta: number;
  note: string;
}

export const OTR_REGIONS: OtrRegionOption[] = [
  {
    key: "jakarta",
    label: "DKI Jakarta (Basis)",
    shortLabel: "Jakarta",
    defaultOffsetJuta: 0,
    note: "Harga acuan OTR Jakarta tanpa penyesuaian daerah",
  },
  {
    key: "palembang",
    label: "Palembang / Sumsel (+Rp 12 jt)",
    shortLabel: "Palembang / Sumsel",
    defaultOffsetJuta: 12,
    note: "Estimasi penyesuaian BBNKB & distribusi Sumatera Selatan",
  },
  {
    key: "lampung",
    label: "Lampung / Bengkulu (+Rp 13 jt)",
    shortLabel: "Lampung / Bengkulu",
    defaultOffsetJuta: 13,
    note: "Estimasi penyesuaian OTR wilayah Sumbagsel lainnya",
  },
  {
    key: "sumatra",
    label: "Medan / Sumatra Lainnya (+Rp 15 jt)",
    shortLabel: "Sumatra Lainnya",
    defaultOffsetJuta: 15,
    note: "Estimasi penyesuaian logistik & BBNKB luar Sumsel",
  },
  {
    key: "jabar",
    label: "Jawa Barat / Banten (+Rp 5 jt)",
    shortLabel: "Jabar / Banten",
    defaultOffsetJuta: 5,
    note: "Estimasi penyesuaian OTR wilayah penyangga Jakarta",
  },
  {
    key: "custom",
    label: "Offset Wilayah Kustom...",
    shortLabel: "Wilayah Kustom",
    defaultOffsetJuta: 0,
    note: "Penyesuaian manual dalam juta Rupiah",
  },
];

export function resolveOtrRegion(
  regionKey: OtrRegionKey,
  customOffsetJuta = 0
): {
  option: OtrRegionOption;
  offsetJuta: number;
  displayLabel: string;
} {
  const found =
    OTR_REGIONS.find((r) => r.key === regionKey) ?? OTR_REGIONS[0];
  const rawOffset =
    found.key === "custom" ? customOffsetJuta : found.defaultOffsetJuta;
  const clamped = Math.max(-30, Math.min(80, Math.round(rawOffset * 10) / 10));
  const offsetTag =
    clamped === 0
      ? "Basis"
      : `${clamped > 0 ? "+" : ""}Rp${clamped} jt`;

  return {
    option: found,
    offsetJuta: clamped,
    displayLabel:
      found.key === "custom"
        ? `Wilayah Kustom (${offsetTag})`
        : `${found.shortLabel} (${offsetTag})`,
  };
}

export function applyOtrOffset(priceJuta: number, offsetJuta: number): number {
  if (priceJuta <= 0) return 0;
  return Math.max(50, Math.round((priceJuta + offsetJuta) * 10) / 10);
}
