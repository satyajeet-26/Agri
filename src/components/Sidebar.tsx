"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Settings,
  Pill,
  SprayCan,
  Wheat,
  Users,
  ChevronRight,
  Menu,
  X,
  Building2,
  Calendar,
  Ruler,
  MapPin,
  Tag,
  Flame,
  Bell,
  CalendarDays,
  Store,
  Bot,
  CreditCard,
} from "lucide-react";
import { useLanguage } from "./LanguageContext";

export function Sidebar() {
  const pathname = usePathname();
  const { t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);

  const menuItems = [
    {
      title: t("menuDashboard"),
      icon: LayoutDashboard,
      href: "/admin",
      exact: true,
      badge: t("overview"),
    },
    {
      title: `1. ${t("menuGeneralMaster")}`,
      icon: Settings,
      href: "/admin/masters/general",
      badge: t("shopLocation"),
    },
    {
      title: `2. ${t("menuMedicineMaster")}`,
      icon: Pill,
      href: "/admin/masters/medicines",
      badge: t("medicinesFertilizers"),
    },
    {
      title: `3. ${t("menuSprayMaster")}`,
      icon: SprayCan,
      href: "/admin/schedules/spray",
      badge: t("masterSpray"),
    },
    {
      title: `4. ${t("menuFertilizerMaster")}`,
      icon: Wheat,
      href: "/admin/schedules/fertilizer",
      badge: t("masterFertilizer"),
    },
    {
      title: `5. ${t("menuFarmerMaster")}`,
      icon: Users,
      href: "/admin/farmers",
      badge: t("plotsCustom"),
    },
    {
      title: "Farmer Subscriptions",
      icon: CreditCard,
      href: "/admin/subscriptions",
      badge: "Annual plan",
    },
    {
      title: `6. ${t("setDays")}`,
      icon: CalendarDays,
      href: "/admin/schedules/release",
      badge: t("setDays"),
    },
    {
      title: `7. ${t("scheduleReminders")}`,
      icon: Bell,
      href: "/admin/whatsapp-notifications",
      badge: t("manualSend"),
    },
    {
      title: `8. ${t("menuMarketRates")}`,
      icon: Store,
      href: "/admin/market-rates",
      badge: t("dailyRates"),
    },
    {
      title: "AI Insights",
      icon: Bot,
      href: "/admin/ai",
      badge: "Review",
    },
  ];

  const isActive = (item: (typeof menuItems)[0]) => {
    if (item.exact) return pathname === item.href;
    return pathname.startsWith(item.href);
  };

  return (
    <>
      {/* Mobile Toggle Button */}
      <div className="lg:hidden p-3 bg-emerald-950 text-white flex items-center justify-between shadow-sm">
        <span className="font-semibold text-sm tracking-wide">{t("adminMenu")}</span>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-1.5 rounded-lg bg-white/10 text-emerald-100 hover:text-white"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Sidebar Container */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-72 bg-white text-slate-700 transform transition-transform duration-200 ease-in-out lg:translate-x-0 lg:static lg:inset-auto flex flex-col border-r border-stone-200 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Sidebar Header */}
        <div className="p-5 border-b border-stone-200 bg-stone-50">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold tracking-[0.16em] uppercase text-emerald-800">
                {t("adminPanel")}
              </h2>
              <p className="text-xs text-slate-500 mt-1">{t("consultancyManagement")}</p>
            </div>
            <button
              onClick={() => setMobileOpen(false)}
              className="lg:hidden text-slate-400 hover:text-emerald-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1.5">
          {menuItems.map((item) => {
            const active = isActive(item);
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between px-3 py-3 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? "bg-emerald-800 text-white shadow-sm font-semibold"
                    : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"
                }`}
              >
                <div className="flex items-center space-x-3">
                  <Icon
                    className={`w-5 h-5 ${
                      active ? "text-emerald-100" : "text-emerald-700"
                    }`}
                  />
                  <span>{item.title}</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                      active
                        ? "bg-white/15 text-emerald-50"
                        : "bg-stone-100 text-slate-500"
                    }`}
                  >
                    {item.badge}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 ${
                      active ? "text-emerald-100" : "text-slate-400"
                    }`}
                  />
                </div>
              </Link>
            );
          })}
        </nav>

        {/* Quick Rule Reminder in Sidebar Footer */}
        <div className="p-4 m-3 rounded-xl bg-emerald-50 border border-emerald-100 text-xs">
          <p className="font-semibold text-emerald-900 flex items-center space-x-1">
            <span>🌾 {t("customizationRule")}</span>
          </p>
          <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
            {t("customizationDescription")}
          </p>
        </div>
      </aside>

      {/* Backdrop for mobile */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-20 bg-black/60 backdrop-blur-xs lg:hidden"
        />
      )}
    </>
  );
}
