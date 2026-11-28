"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { POWERTRAIN_META, PRICE_BANDS } from "@/lib/analytics";
import type { CompetitorBrand, FlatModel, Powertrain } from "@/lib/types";

interface ChartsSectionProps {
  brands: CompetitorBrand[];
  models: FlatModel[];
}

export function ChartsSection({ brands, models }: ChartsSectionProps) {
  // 1. Price Distribution Data (including unannounced bucket)
  const priceDistData = PRICE_BANDS.map((band) => ({
    name: band.shortLabel,
    fullLabel: band.label,
    jumlah: models.filter((m) => m.priceBand === band.key).length,
    color: band.color,
  }));

  // 2. Powertrain Composition per Brand (only brands with >= 1 priced model)
  const brandPowertrainData = brands
    .filter((b) => b.models.length > 0)
    .map((b) => {
      const counts: Record<Powertrain, number> = { EV: 0, ICE: 0, Hybrid: 0, PHEV: 0 };
      for (const m of b.models) {
        counts[m.powertrain] += 1;
      }
      return {
        brand: b.brand.replace(" (GAC)", ""),
        total: b.models.length,
        ...counts,
      };
    })
    .sort((a, b) => b.total - a.total);

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Chart 1: Distribusi Harga */}
      <div className="rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-5">
        <div className="mb-4">
          <h3 className="text-[14.5px] font-semibold text-[#111827]">
            Distribusi Tipe per Rentang Harga
          </h3>
          <p className="text-[12px] text-[#6B7280]">
            Jumlah tipe berdasarkan rentang harga mulai dari (juta Rupiah)
          </p>
        </div>

        <div className="h-[240px] w-full sm:h-[280px] lg:h-[310px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={priceDistData}
              margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11.5, fill: "#6B7280" }}
                axisLine={{ stroke: "#EAECF0" }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11.5, fill: "#6B7280" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: "#F6F8FB" }}
                formatter={(value: number) => [`${value} tipe`, "Jumlah Tipe"]}
                contentStyle={{
                  borderRadius: "8px",
                  border: "1px solid #EAECF0",
                  fontSize: "12px",
                  boxShadow: "0 4px 12px rgba(16,24,40,0.08)",
                }}
              />
              <Bar dataKey="jumlah" radius={[6, 6, 0, 0]} maxBarSize={48}>
                {priceDistData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 2: Komposisi Powertrain per Merek */}
      <div className="rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-5">
        <div className="mb-4">
          <h3 className="text-[14.5px] font-semibold text-[#111827]">
            Komposisi Powertrain per Merek
          </h3>
          <p className="text-[12px] text-[#6B7280]">
            Perbandingan lini EV, ICE, Hybrid, dan PHEV tiap merek China
          </p>
        </div>

        <div className="h-[240px] w-full sm:h-[280px] lg:h-[310px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={brandPowertrainData}
              margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
              <XAxis
                dataKey="brand"
                tick={{ fontSize: 11, fill: "#6B7280" }}
                axisLine={{ stroke: "#EAECF0" }}
                tickLine={false}
                interval={0}
                angle={-25}
                textAnchor="end"
                height={52}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11.5, fill: "#6B7280" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: "#F6F8FB" }}
                contentStyle={{
                  borderRadius: "8px",
                  border: "1px solid #EAECF0",
                  fontSize: "12px",
                  boxShadow: "0 4px 12px rgba(16,24,40,0.08)",
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: "11.5px", paddingTop: "4px" }}
                iconType="square"
                iconSize={9}
              />
              <Bar dataKey="EV" stackId="a" fill={POWERTRAIN_META.EV.color} />
              <Bar dataKey="ICE" stackId="a" fill={POWERTRAIN_META.ICE.color} />
              <Bar dataKey="Hybrid" stackId="a" fill={POWERTRAIN_META.Hybrid.color} />
              <Bar
                dataKey="PHEV"
                stackId="a"
                fill={POWERTRAIN_META.PHEV.color}
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
