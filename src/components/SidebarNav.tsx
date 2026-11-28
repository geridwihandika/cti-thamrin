"use client";

import {
  LayoutDashboard,
  Menu,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  TrendingUp,
  X,
} from "lucide-react";
import { useState } from "react";

export type NavTab = "dashboard" | "launches" | "analysis" | "ai";

interface SidebarNavProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  launchBadgeCount: number;
}

const NAV_ITEMS: {
  key: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "launches", label: "Live News", icon: Newspaper },
  { key: "analysis", label: "Analisis Pasar", icon: TrendingUp },
  { key: "ai", label: "Tanya AI", icon: Sparkles },
];

export function SidebarNav({
  activeTab,
  onTabChange,
  launchBadgeCount,
}: SidebarNavProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelectTab = (key: NavTab) => {
    onTabChange(key);
    setMobileOpen(false);
  };

  return (
    <>
      {/* Desktop Left Sidebar (lg+) */}
      <aside
        className={`hidden border-r border-[#EAECF0] bg-white transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen lg:shrink-0 lg:flex-col ${
          collapsed ? "lg:w-[80px]" : "lg:w-[296px]"
        }`}
      >
        {/* Sidebar Header: Thamrin Logo + CTI + Collapse Toggle */}
        <div
          className={`flex h-[76px] items-center border-b border-[#F1F5F9] ${
            collapsed ? "justify-center px-2" : "justify-between px-3.5"
          }`}
        >
          {!collapsed && (
            <button
              type="button"
              onClick={() => handleSelectTab("dashboard")}
              aria-label="CTI — Competitor Thamrin Intelligence"
              className="flex min-w-0 items-center gap-2.5 text-left focus:outline-none"
            >
              <img
                src="/thamrin-logo.jpg"
                alt="Thamrin Group"
                className="h-10 w-auto shrink-0 object-contain"
              />
              <div className="min-w-0 border-l border-[#E2E8F0] pl-2.5">
                <div className="text-[20px] font-bold leading-none tracking-tight text-[#003F73]">
                  CTI
                </div>
                <div className="mt-0.5 text-[10px] font-medium leading-tight text-[#64748B]">
                  Competitor Thamrin Intelligence
                </div>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto p-3.5" aria-label="Menu Utama">
          {collapsed && (
            <div className="mb-3 flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={() => handleSelectTab("dashboard")}
                aria-label="CTI — Thamrin Group Dashboard"
                className="flex flex-col items-center gap-0.5 rounded-lg p-1 focus:outline-none"
              >
                <img
                  src="/thamrin-logo.jpg"
                  alt="Thamrin Group"
                  className="h-8 w-auto object-contain"
                />
                <span className="text-[11px] font-bold tracking-tight text-[#003F73]">
                  CTI
                </span>
              </button>
            </div>
          )}

          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            const showBadge = item.key === "launches" && launchBadgeCount > 0;

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectTab(item.key)}
                title={collapsed ? item.label : undefined}
                className={`relative flex w-full items-center rounded-xl py-3 text-[14.5px] transition-colors ${
                  collapsed ? "justify-center px-2" : "justify-between px-3.5"
                } ${
                  isActive
                    ? "bg-[#EBF4FB] font-semibold text-[#003F73]"
                    : "font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? "text-[#003F73]" : "text-[#64748B]"
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>

                {showBadge && !collapsed && (
                  <span className="ml-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ED1C2A] px-1.5 text-[11px] font-semibold text-white">
                    {launchBadgeCount}
                  </span>
                )}
                {showBadge && collapsed && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#ED1C2A]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Profile */}
        <div className="border-t border-[#F1F5F9] p-3.5">
          <div
            className={`flex items-center rounded-lg bg-[#F9FAFB] py-2 ${
              collapsed ? "justify-center px-2" : "gap-2.5 px-3"
            }`}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#003F73] text-[11px] font-semibold text-white">
              TG
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-semibold text-[#111827]">
                  Thamrin Group
                </div>
                <div className="truncate text-[10.5px] text-[#6B7280]">
                  Competitor Intel
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar (< lg) */}
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between gap-2 border-b border-[#EAECF0] bg-white px-3 sm:px-5 lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Buka menu navigasi"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#374151] transition-colors hover:bg-[#F3F4F6]"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab("dashboard")}
            aria-label="CTI — Competitor Thamrin Intelligence"
            className="flex min-w-0 items-center gap-2 text-left focus:outline-none"
          >
            <img
              src="/thamrin-logo.jpg"
              alt="Thamrin Group"
              className="h-9 w-auto shrink-0 object-contain"
            />
            <div className="min-w-0 border-l border-[#E2E8F0] pl-2">
              <div className="text-[17px] font-bold leading-none tracking-tight text-[#003F73]">
                CTI
              </div>
              <div className="mt-0.5 text-[9.5px] font-medium leading-tight text-[#64748B]">
                Competitor Thamrin Intelligence
              </div>
            </div>
          </button>
        </div>

        <div className="flex shrink-0 items-center">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#003F73] text-[11px] font-semibold text-white">
            TG
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Left Drawer (< lg) */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 flex h-full w-[296px] max-w-[86vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-[#F1F5F9] px-3.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src="/thamrin-logo.jpg"
                  alt="Thamrin Group"
                  className="h-9 w-auto shrink-0 object-contain"
                />
                <div className="min-w-0 border-l border-[#E2E8F0] pl-2">
                  <div className="text-[18px] font-bold leading-none tracking-tight text-[#003F73]">
                    CTI
                  </div>
                  <div className="mt-0.5 text-[9.5px] font-medium leading-tight text-[#64748B]">
                    Competitor Thamrin Intelligence
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Tutup menu"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F3F4F6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.key;
                const showBadge = item.key === "launches" && launchBadgeCount > 0;

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectTab(item.key)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-[13.5px] transition-colors ${
                      isActive
                        ? "bg-[#EBF4FB] font-semibold text-[#003F73]"
                        : "font-medium text-[#4B5563] hover:bg-[#F9FAFB] hover:text-[#111827]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? "text-[#003F73]" : "text-[#6B7280]"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {showBadge && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ED1C2A] px-1.5 text-[10.5px] font-semibold text-white">
                        {launchBadgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-[#F1F5F9] p-3">
              <div className="flex items-center gap-2.5 rounded-lg bg-[#F9FAFB] px-3 py-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#003F73] text-[11px] font-semibold text-white">
                  TG
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-semibold text-[#111827]">
                    Thamrin Group
                  </div>
                  <div className="truncate text-[10.5px] text-[#6B7280]">
                    Competitor Intel
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
