"use client";

import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export type DateRangePreset =
  | "all"
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "thisMonth"
  | "lastMonth"
  | "custom";

interface DateRangePickerProps {
  preset: DateRangePreset;
  dateFrom: string;
  dateTo: string;
  todayYmd: string;
  onApply: (next: {
    preset: DateRangePreset;
    dateFrom: string;
    dateTo: string;
  }) => void;
}

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const WEEKDAYS_SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getMonthBounds(year: number, monthIndex: number): {
  start: string;
  end: string;
} {
  const startDt = new Date(Date.UTC(year, monthIndex, 1));
  const endDt = new Date(Date.UTC(year, monthIndex + 1, 0));
  return {
    start: startDt.toISOString().slice(0, 10),
    end: endDt.toISOString().slice(0, 10),
  };
}

function addMonthsYM(
  ym: { year: number; month: number },
  delta: number
): { year: number; month: number } {
  const d = new Date(Date.UTC(ym.year, ym.month + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

function formatSlashYmd(ymd: string): string {
  return ymd.replace(/-/g, "/");
}

function formatShortDisplay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return `${d} ${MONTH_SHORT_ID[m - 1] ?? ""} ${y}`;
}

interface CalendarCell {
  ymd: string;
  day: number;
  inCurrentMonth: boolean;
}

function buildCalendarGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDayDt = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = firstDayDt.getUTCDay(); // 0 = Sun
  const gridStartDt = new Date(Date.UTC(year, monthIndex, 1 - startWeekday));

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDt = new Date(
      Date.UTC(
        gridStartDt.getUTCFullYear(),
        gridStartDt.getUTCMonth(),
        gridStartDt.getUTCDate() + i
      )
    );
    const ymd = cellDt.toISOString().slice(0, 10);
    cells.push({
      ymd,
      day: cellDt.getUTCDate(),
      inCurrentMonth:
        cellDt.getUTCFullYear() === year && cellDt.getUTCMonth() === monthIndex,
    });
  }
  return cells;
}

const PRESET_LIST: { key: DateRangePreset; label: string }[] = [
  { key: "all", label: "Semua Tanggal" },
  { key: "today", label: "Hari Ini" },
  { key: "yesterday", label: "Kemarin" },
  { key: "7d", label: "7 Hari Terakhir" },
  { key: "30d", label: "30 Hari Terakhir" },
  { key: "thisMonth", label: "Bulan Ini" },
  { key: "lastMonth", label: "Bulan Lalu" },
  { key: "custom", label: "Custom Range" },
];

export function DateRangePicker({
  preset,
  dateFrom,
  dateTo,
  todayYmd,
  onApply,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [draftPreset, setDraftPreset] = useState<DateRangePreset>(preset);
  const [draftFrom, setDraftFrom] = useState<string>(dateFrom);
  const [draftTo, setDraftTo] = useState<string>(dateTo);
  const [hoveredYmd, setHoveredYmd] = useState<string | null>(null);

  const todayYM = useMemo(() => {
    const [y, m] = todayYmd.split("-").map(Number);
    return { year: y || 2026, month: (m || 11) - 1 };
  }, [todayYmd]);

  const [leftYM, setLeftYM] = useState<{ year: number; month: number }>(
    todayYM
  );
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync draft state each time popover opens
  useEffect(() => {
    if (!open) return;
    setDraftPreset(preset);
    setDraftFrom(dateFrom);
    setDraftTo(dateTo);
    setHoveredYmd(null);

    const anchor = dateFrom || todayYmd;
    const [ay, am] = anchor.split("-").map(Number);
    if (ay && am) {
      setLeftYM({ year: ay, month: am - 1 });
    } else {
      setLeftYM(todayYM);
    }
  }, [open, preset, dateFrom, dateTo, todayYmd, todayYM]);

  // Close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const rightYM = useMemo(() => addMonthsYM(leftYM, 1), [leftYM]);
  const leftCells = useMemo(
    () => buildCalendarGrid(leftYM.year, leftYM.month),
    [leftYM]
  );
  const rightCells = useMemo(
    () => buildCalendarGrid(rightYM.year, rightYM.month),
    [rightYM]
  );

  const computePresetRange = (
    key: DateRangePreset
  ): { from: string; to: string } => {
    if (key === "all") return { from: "", to: "" };
    if (key === "today") return { from: todayYmd, to: todayYmd };
    if (key === "yesterday") {
      const yest = shiftYmd(todayYmd, -1);
      return { from: yest, to: yest };
    }
    if (key === "7d") {
      return { from: shiftYmd(todayYmd, -6), to: todayYmd };
    }
    if (key === "30d") {
      return { from: shiftYmd(todayYmd, -29), to: todayYmd };
    }
    if (key === "thisMonth") {
      const { start, end } = getMonthBounds(todayYM.year, todayYM.month);
      return { from: start, to: end };
    }
    if (key === "lastMonth") {
      const prev = addMonthsYM(todayYM, -1);
      const { start, end } = getMonthBounds(prev.year, prev.month);
      return { from: start, to: end };
    }
    return {
      from: draftFrom || shiftYmd(todayYmd, -1),
      to: draftTo || todayYmd,
    };
  };

  const handleSelectPreset = (key: DateRangePreset) => {
    setDraftPreset(key);
    const { from, to } = computePresetRange(key);
    setDraftFrom(from);
    setDraftTo(to);
    setHoveredYmd(null);

    if (from) {
      const [fy, fm] = from.split("-").map(Number);
      if (fy && fm) setLeftYM({ year: fy, month: fm - 1 });
    } else {
      setLeftYM(todayYM);
    }
  };

  const handleDayClick = (ymd: string) => {
    setDraftPreset("custom");
    if (!draftFrom || (draftFrom && draftTo)) {
      setDraftFrom(ymd);
      setDraftTo("");
      return;
    }
    if (ymd < draftFrom) {
      setDraftTo(draftFrom);
      setDraftFrom(ymd);
    } else {
      setDraftTo(ymd);
    }
    setHoveredYmd(null);
  };

  const previewEnd = draftTo || (draftFrom && hoveredYmd ? hoveredYmd : draftFrom);
  const rangeMin =
    draftFrom && previewEnd
      ? draftFrom <= previewEnd
        ? draftFrom
        : previewEnd
      : "";
  const rangeMax =
    draftFrom && previewEnd
      ? draftFrom <= previewEnd
        ? previewEnd
        : draftFrom
      : "";

  const isFiltered = Boolean(dateFrom || dateTo);

  const triggerLabel = useMemo(() => {
    if (!isFiltered) return "Semua Tanggal";
    if (preset !== "custom") {
      const found = PRESET_LIST.find((p) => p.key === preset);
      if (found) return found.label;
    }
    if (dateFrom && dateTo) {
      if (dateFrom === dateTo) return formatShortDisplay(dateFrom);
      return `${formatShortDisplay(dateFrom)} – ${formatShortDisplay(dateTo)}`;
    }
    return dateFrom ? `Mulai ${formatShortDisplay(dateFrom)}` : `s.d. ${formatShortDisplay(dateTo)}`;
  }, [isFiltered, preset, dateFrom, dateTo]);

  const footerRangeText = useMemo(() => {
    if (!draftFrom && !draftTo) return "Semua Tanggal";
    if (draftFrom && draftTo) {
      return `${formatSlashYmd(draftFrom)} - ${formatSlashYmd(draftTo)}`;
    }
    return `${formatSlashYmd(draftFrom)} - ...`;
  }, [draftFrom, draftTo]);

  const handleApplyClick = () => {
    const finalFrom = draftFrom;
    const finalTo = draftTo || draftFrom;
    const finalPreset: DateRangePreset =
      !finalFrom && !finalTo ? "all" : draftPreset;
    onApply({
      preset: finalPreset,
      dateFrom: finalFrom,
      dateTo: finalTo,
    });
    setOpen(false);
  };

  const renderMonthGrid = (
    ym: { year: number; month: number },
    cells: CalendarCell[],
    side: "left" | "right"
  ) => (
    <div className="w-full min-w-[238px] flex-1">
      {/* Month Header */}
      <div className="mb-2.5 flex items-center justify-between px-1">
        {side === "left" ? (
          <button
            type="button"
            onClick={() => setLeftYM((prev) => addMonthsYM(prev, -1))}
            aria-label="Bulan sebelumnya"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        ) : (
          <span className="w-7" />
        )}

        <div className="text-[13px] font-semibold text-[#111827]">
          {MONTH_SHORT_ID[ym.month]} {ym.year}
        </div>

        {side === "right" ? (
          <button
            type="button"
            onClick={() => setLeftYM((prev) => addMonthsYM(prev, 1))}
            aria-label="Bulan berikutnya"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setLeftYM((prev) => addMonthsYM(prev, 1))}
            aria-label="Bulan berikutnya"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827] sm:invisible"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Weekday Row */}
      <div className="mb-1 grid grid-cols-7 text-center text-[11.5px] font-semibold text-[#111827]">
        {WEEKDAYS_SHORT.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>

      {/* Days Grid */}
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[12px]">
        {cells.map((cell) => {
          const isStart = Boolean(rangeMin && cell.ymd === rangeMin);
          const isEnd = Boolean(rangeMax && cell.ymd === rangeMax);
          const isInBetween = Boolean(
            rangeMin &&
              rangeMax &&
              cell.ymd > rangeMin &&
              cell.ymd < rangeMax
          );
          const isEndpoint = isStart || isEnd;

          return (
            <button
              key={cell.ymd}
              type="button"
              onClick={() => handleDayClick(cell.ymd)}
              onMouseEnter={() => {
                if (draftFrom && !draftTo) setHoveredYmd(cell.ymd);
              }}
              className={`flex h-8 items-center justify-center font-medium transition-colors ${
                isEndpoint
                  ? "rounded-md bg-[#003F73] font-semibold text-white"
                  : isInBetween
                    ? "bg-[#EBF4FB] text-[#003F73]"
                    : cell.inCurrentMonth
                      ? "rounded-md text-[#111827] hover:bg-[#F3F4F6]"
                      : "rounded-md text-[#9CA3AF] hover:bg-[#F9FAFB]"
              }`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative flex-1 sm:flex-none">
      {/* Trigger Pill Button */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Filter rentang tanggal"
        className={`group inline-flex h-10 w-full items-center justify-between gap-2 rounded-xl border px-2.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all sm:min-w-[186px] sm:w-auto ${
          isFiltered || open
            ? "border-[#BFD9EF] bg-[#EBF4FB] text-[#003F73]"
            : "border-[#E5E7EB] bg-white text-[#111827] hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
              isFiltered || open
                ? "bg-[#DCEBF8] text-[#003F73]"
                : "bg-[#F1F5F9] text-[#003F73] group-hover:bg-[#EBF4FB]"
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
          </span>
          <span className="truncate text-[12.5px] font-semibold">
            {triggerLabel}
          </span>
        </div>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${
            open ? "rotate-180 text-[#003F73]" : "text-[#6B7280]"
          }`}
        />
      </button>

      {/* Dual-Month Date Range Popover */}
      {open && (
        <div
          role="dialog"
          aria-label="Pemilih rentang tanggal"
          className="fixed left-3 right-3 top-28 z-50 overflow-hidden rounded-xl border border-[#EAECF0] bg-white shadow-[0_14px_38px_rgba(16,24,40,0.14)] sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-[680px]"
        >
          <div className="flex flex-col sm:flex-row">
            {/* Left Presets Rail */}
            <div className="grid grid-cols-2 gap-1 border-b border-[#EAECF0] bg-[#F8FAFC] p-2 sm:flex sm:w-[162px] sm:shrink-0 sm:flex-col sm:gap-0.5 sm:border-b-0 sm:border-r sm:bg-white sm:px-0 sm:py-2.5">
              {PRESET_LIST.map((item) => {
                const isActive = draftPreset === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectPreset(item.key)}
                    className={`rounded-md px-3 py-2 text-left text-[12.5px] transition-colors sm:rounded-none sm:px-4 ${
                      isActive
                        ? "bg-[#003F73] font-semibold text-white"
                        : "font-medium text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Right Dual Month Calendars */}
            <div className="flex flex-1 flex-col justify-between p-3.5 sm:p-4">
              <div className="flex flex-col gap-5 sm:flex-row">
                {renderMonthGrid(leftYM, leftCells, "left")}
                <div className="hidden sm:flex sm:flex-1">
                  {renderMonthGrid(rightYM, rightCells, "right")}
                </div>
              </div>
            </div>
          </div>

          {/* Footer: Active Range Text + Cancel & Apply */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAECF0] bg-white px-4 py-2.5">
            <span className="text-[12px] font-medium text-[#374151]">
              {footerRangeText}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-4 text-[12.5px] font-medium text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyClick}
                className="inline-flex h-8 items-center justify-center rounded-lg bg-[#003F73] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#002F57]"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
