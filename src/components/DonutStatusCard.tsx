"use client";

import { ChevronDown } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

interface DonutStatusCardProps {
  title: string;
  total: number;
  slices: DonutSlice[];
  activeKey?: string;
  onSelectSlice?: (key: string) => void;
}

export function DonutStatusCard({
  title,
  total,
  slices,
  activeKey,
  onSelectSlice,
}: DonutStatusCardProps) {
  const nonZeroSlices = slices.filter((s) => s.value > 0);
  const chartData =
    nonZeroSlices.length > 0
      ? nonZeroSlices
      : [{ key: "empty", label: "Kosong", value: 1, color: "#E5E7EB" }];

  return (
    <div className="rounded-xl border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[13.5px] font-semibold text-[#111827]">{title}</h2>
        {activeKey && activeKey !== "all" && onSelectSlice && (
          <button
            type="button"
            onClick={() => onSelectSlice("all")}
            className="text-[11px] font-medium text-[#003F73] hover:underline"
          >
            Reset
          </button>
        )}
      </div>

      <div className="flex items-center gap-3.5 sm:gap-5">
        {/* Donut Chart with Centered Total */}
        <div className="relative h-[108px] w-[108px] shrink-0 sm:h-[126px] sm:w-[126px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius="68%"
                outerRadius="92%"
                paddingAngle={nonZeroSlices.length > 1 ? 2 : 0}
                startAngle={90}
                endAngle={-270}
                stroke="none"
                isAnimationActive={false}
              >
                {chartData.map((entry) => {
                  const isDimmed =
                    activeKey && activeKey !== "all" && activeKey !== entry.key;
                  return (
                    <Cell
                      key={entry.key}
                      fill={entry.color}
                      fillOpacity={isDimmed ? 0.3 : 1}
                      className={onSelectSlice ? "cursor-pointer outline-none" : "outline-none"}
                      onClick={() => {
                        if (onSelectSlice && entry.key !== "empty") {
                          onSelectSlice(activeKey === entry.key ? "all" : entry.key);
                        }
                      }}
                    />
                  );
                })}
              </Pie>
              <Tooltip
                formatter={(value: number, name: string) => [`${value} tipe`, name]}
                contentStyle={{
                  borderRadius: "8px",
                  border: "1px solid #EAECF0",
                  fontSize: "12px",
                  padding: "6px 10px",
                  boxShadow: "0 4px 12px rgba(16,24,40,0.08)",
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="text-[22px] font-semibold tracking-tight text-[#111827] sm:text-[26px]">
              {total}
            </span>
          </div>
        </div>

        {/* Right-side Legend matching Kipsi layout */}
        <div className="flex flex-1 flex-col gap-2 min-w-0">
          {slices.map((slice) => {
            const isSelected = activeKey === slice.key;
            return (
              <button
                key={slice.key}
                type="button"
                onClick={() => {
                  if (onSelectSlice) {
                    onSelectSlice(isSelected ? "all" : slice.key);
                  }
                }}
                className={`group flex w-full items-center justify-between rounded-md px-1.5 py-0.5 text-left transition-colors ${
                  isSelected
                    ? "bg-[#EBF4FB]"
                    : onSelectSlice
                      ? "hover:bg-[#F8FAFC]"
                      : ""
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="truncate text-[12.5px] text-[#4B5563] group-hover:text-[#111827]">
                    {slice.label}
                  </span>
                </span>
                <span className="ml-2 flex shrink-0 items-center gap-1">
                  <span className="text-[12.5px] font-semibold text-[#111827]">
                    {slice.value}
                  </span>
                  <ChevronDown className="h-3 w-3 text-[#9CA3AF]" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
