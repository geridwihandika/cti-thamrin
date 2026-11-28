"use client";

import { Building2, Check, ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CompetitorBrand } from "@/lib/types";

interface BrandFilterPopoverProps {
  brands: CompetitorBrand[];
  totalBrandsCount: number;
  selectedBrand: string;
  onSelectBrand: (brand: string) => void;
}

export function BrandFilterPopover({
  brands,
  totalBrandsCount,
  selectedBrand,
  onSelectBrand,
}: BrandFilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setSearch("");
      return;
    }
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

  const filteredBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return brands;
    return brands.filter((b) => b.brand.toLowerCase().includes(q));
  }, [brands, search]);

  const activeBrandObj = useMemo(
    () => brands.find((b) => b.brand === selectedBrand),
    [brands, selectedBrand]
  );

  const isFiltered = selectedBrand !== "all";
  const triggerLabel = isFiltered
    ? `${selectedBrand} (${activeBrandObj?.models.length ?? 0} tipe)`
    : `Semua Merek (${totalBrandsCount})`;

  return (
    <div ref={containerRef} className="relative w-full sm:w-auto">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Filter merek global"
        className={`group inline-flex h-10 w-full items-center justify-between gap-2 rounded-xl border px-2.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all sm:min-w-[200px] sm:w-auto ${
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
            <Building2 className="h-3.5 w-3.5" />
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

      {open && (
        <div
          role="dialog"
          aria-label="Daftar pilihan merek"
          className="fixed left-3 right-3 top-40 z-50 overflow-hidden rounded-xl border border-[#EAECF0] bg-white shadow-[0_14px_38px_rgba(16,24,40,0.14)] sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+8px)] sm:w-[272px]"
        >
          {/* Search Bar inside Popover */}
          <div className="border-b border-[#F1F5F9] p-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#9CA3AF]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari merek..."
                className="h-8 w-full rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] pl-8 pr-2.5 text-[12px] text-[#111827] placeholder-[#9CA3AF] focus:border-[#003F73] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-[280px] overflow-y-auto py-1">
            {!search.trim() && (
              <button
                type="button"
                onClick={() => {
                  onSelectBrand("all");
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between px-3.5 py-2 text-left text-[12.5px] transition-colors ${
                  selectedBrand === "all"
                    ? "bg-[#003F73] font-semibold text-white"
                    : "font-medium text-[#374151] hover:bg-[#F3F4F6]"
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <span>Semua Merek</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] ${
                    selectedBrand === "all" ? "text-white/90" : "text-[#6B7280]"
                  }`}
                >
                  {totalBrandsCount} merek
                  {selectedBrand === "all" && <Check className="h-3.5 w-3.5" />}
                </span>
              </button>
            )}

            {filteredBrands.length === 0 ? (
              <div className="px-4 py-4 text-center text-[12px] text-[#6B7280]">
                Merek tidak ditemukan
              </div>
            ) : (
              filteredBrands.map((b) => {
                const isActive = selectedBrand === b.brand;
                return (
                  <button
                    key={b.brand}
                    type="button"
                    onClick={() => {
                      onSelectBrand(b.brand);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between px-3.5 py-2 text-left text-[12.5px] transition-colors ${
                      isActive
                        ? "bg-[#003F73] font-semibold text-white"
                        : "font-medium text-[#374151] hover:bg-[#F3F4F6]"
                    }`}
                  >
                    <span className="truncate">{b.brand}</span>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${
                        isActive
                          ? "bg-white/15 text-white"
                          : "bg-[#F3F4F6] text-[#6B7280]"
                      }`}
                    >
                      {b.models.length} tipe
                      {isActive && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
