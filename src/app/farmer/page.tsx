"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  MapPin,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Phone,
  ShieldCheck,
  ChevronRight,
  BellRing,
  BookOpen,
  CloudSun,
  Store,
  Bot,
} from "lucide-react";
import { formatArea } from "@/lib/area";
import {
  formatScheduleDate,
  getDateInIndia,
  getFertilizerScheduledDate,
  getSprayScheduledDate,
} from "@/lib/schedule-date";
import { useLanguage } from "@/components/LanguageContext";
import { translateApplicationMethod } from "@/lib/translations";
import {
  Farmer,
  FarmerNotification,
  MarketRate,
  ScheduleProgress,
  ShopProfile,
} from "@/types";

type TodayScheduleNote = {
  plotId: string;
  plotName: string;
  cropName: string;
  day: number;
  note: string;
};

export default function FarmerPanelPage() {
  const router = useRouter();
  const { lang, setLang } = useLanguage();

  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [subscriptionActive, setSubscriptionActive] = useState(false);
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [scheduleProgress, setScheduleProgress] = useState<ScheduleProgress[]>([]);
  const [todayScheduleNotes, setTodayScheduleNotes] = useState<TodayScheduleNote[]>([]);
  const [farmerNotifications, setFarmerNotifications] = useState<FarmerNotification[]>([]);
  const [marketRateNotifications, setMarketRateNotifications] = useState<MarketRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const stored = localStorage.getItem("agri_user");
    if (!stored) {
      router.replace("/login");
      return;
    }

    let user: { id?: string; role?: string };
    try {
      user = JSON.parse(stored) as { id?: string; role?: string };
      if (user.role !== "FARMER" || !user.id) {
        router.replace("/login");
        return;
      }
    } catch {
      localStorage.removeItem("agri_user");
      router.replace("/login");
      return;
    }

    const farmerId = user.id;
    let cancelled = false;
    let sessionInvalid = false;
    let requestPending = false;
    let timeoutId: number | undefined;

    const refreshFarmerData = async () => {
      if (requestPending || cancelled || sessionInvalid) return;
      requestPending = true;
      const controller = new AbortController();
      timeoutId = window.setTimeout(() => controller.abort(), 15000);

      try {
        const [farmerResponse, generalResponse, marketRatesResponse] = await Promise.all([
          fetch(`/api/farmers/${encodeURIComponent(farmerId)}`, {
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal,
          }),
          fetch("/api/masters/general", {
            cache: "no-store",
            signal: controller.signal,
          }),
          fetch(
            `/api/farmers/${encodeURIComponent(farmerId)}/market-rates?date=${getDateInIndia()}`,
            {
              cache: "no-store",
              credentials: "same-origin",
              signal: controller.signal,
            }
          ),
        ]);
        const [farmerResult, generalResult, marketRatesResult] = await Promise.all([
          farmerResponse.json(),
          generalResponse.json(),
          marketRatesResponse.json(),
        ]);

        if (farmerResponse.status === 401) {
          sessionInvalid = true;
          localStorage.removeItem("agri_user");
          router.replace("/login");
          return;
        }
        if (!farmerResponse.ok || !farmerResult.success || !farmerResult.farmer) {
          throw new Error(
            farmerResult.message || farmerResult.error || "Unable to load farmer details."
          );
        }
        if (cancelled) return;

        setFarmer(farmerResult.farmer);
        setSubscriptionActive(Boolean(farmerResult.subscriptionActive));
        setScheduleProgress(farmerResult.scheduleProgress || []);
        setTodayScheduleNotes(farmerResult.todayScheduleNotes || []);
        setFarmerNotifications(farmerResult.farmerNotifications || []);
        if (marketRatesResponse.ok && marketRatesResult.success) {
          setMarketRateNotifications(marketRatesResult.rates || []);
        }
        setLoadError("");

        if (generalResponse.ok && generalResult.success && generalResult.data?.shop) {
          setShop(generalResult.data.shop);
          setLogoError(false);
        }
      } catch (error: unknown) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : "Unable to load the latest farmer information.";
        setLoadError(message);
        console.error("Farmer panel refresh failed:", error);
      } finally {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        requestPending = false;
        if (!cancelled) setLoading(false);
      }
    };

    const refreshWhenVisible = () => {
      if (!sessionInvalid && document.visibilityState === "visible") {
        void refreshFarmerData();
      }
    };

    void refreshFarmerData();
    const intervalId = window.setInterval(refreshWhenVisible, 30000);
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshKey, router]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (error: unknown) {
      console.error("Farmer logout request failed:", error);
    } finally {
      localStorage.removeItem("agri_user");
      window.location.href = "/login";
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="flex flex-col items-center space-y-2">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600"></div>
          <p className="text-xs text-slate-500 font-medium">Loading your crop advisory...</p>
        </div>
      </div>
    );
  }

  if (!farmer) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <div role="alert" className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-600" />
          <p className="text-sm text-slate-800">{loadError || "Unable to load your farmer account."}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRefreshKey((current) => current + 1);
            }}
            className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }
  const selectedPlot = (farmer.plots || [])[0];
  const selectedProgress = scheduleProgress.find(
    (progress) =>
      progress.plotId === selectedPlot?.id &&
      progress.cropId === selectedPlot?.cropName
  );

  const todayDate = getDateInIndia();
  const allSprays = selectedPlot?.spraySchedule || [];
  const allFertilizers = selectedPlot?.fertilizerSchedule || [];
  const todaysSprays = selectedPlot
    ? allSprays.filter((item) => getSprayScheduledDate(selectedPlot, item) === todayDate)
    : [];
  const todaysFertilizers = selectedPlot
    ? allFertilizers.filter((item) => getFertilizerScheduledDate(selectedPlot, item) === todayDate)
    : [];
  const hasScheduleToday = todaysSprays.length > 0 || todaysFertilizers.length > 0;
  const plotScheduleNotifications = farmer.plots.flatMap((plot) => {
    const sprays = plot.spraySchedule.filter(
      (item) => getSprayScheduledDate(plot, item) === todayDate
    );
    const fertilizers = plot.fertilizerSchedule.filter(
      (item) => getFertilizerScheduledDate(plot, item) === todayDate
    );
    const notes = todayScheduleNotes.filter((entry) => entry.plotId === plot.id);
    return sprays.length || fertilizers.length || notes.length
      ? [{ plot, sprays, fertilizers, notes }]
      : [];
  });
  const getFarmerNotificationMessage = (notification: FarmerNotification) => {
    if (notification.kind === "SCHEDULE_RELEASE") {
      return lang === "mr"
        ? `केंद्राने दिवस ${notification.fromDay} ते ${notification.toDay} चे वेळापत्रक उपलब्ध केले.`
        : `Admin released schedule Days ${notification.fromDay}–${notification.toDay}.`;
    }
    if (notification.kind === "SCHEDULE_RESET") {
      return lang === "mr"
        ? "केंद्राने या प्लॉटचे वेळापत्रक अद्ययावत केले."
        : "Admin reset this plot's schedule from the master template.";
    }
    if (notification.kind === "SCHEDULE_NOTE") {
      if (notification.action === "REMOVED") {
        return lang === "mr"
          ? `दिवस ${notification.day} साठी केंद्राची सूचना काढली.`
          : `Admin removed the note for Day ${notification.day}.`;
      }
      if (notification.action === "UPDATED") {
        return lang === "mr"
          ? `दिवस ${notification.day} साठी केंद्राची सूचना अद्ययावत केली.`
          : `Admin updated the instructions for Day ${notification.day}.`;
      }
      return lang === "mr"
        ? `दिवस ${notification.day} साठी केंद्राकडून नवीन सूचना आहे.`
        : `Admin added instructions for Day ${notification.day}.`;
    }

    const actionText =
      notification.action === "ADDED"
        ? lang === "mr" ? "जोडले" : "added"
        : notification.action === "REMOVED"
          ? lang === "mr" ? "काढले" : "removed"
          : lang === "mr" ? "बदलले" : "updated";
    const itemType =
      notification.itemType === "FERTILIZER"
        ? lang === "mr" ? "खत" : "fertilizer"
        : lang === "mr" ? "फवारणी" : "spray";
    const itemName = notification.itemName ? ` · ${notification.itemName}` : "";
    return lang === "mr"
      ? `केंद्राने दिवस ${notification.day} चे ${itemType} वेळापत्रक ${actionText}${itemName}.`
      : `Admin ${actionText} the ${itemType} schedule for Day ${notification.day}${itemName}.`;
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col text-slate-900 pb-12">
      {/* Mobile-First Header */}
      <header className="sticky top-0 z-40 bg-emerald-800 text-white shadow-md">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-12 h-12 rounded-full overflow-hidden bg-transparent ring-1 ring-white/15 shadow-xs">
              {logoError ? (
                <div className="w-full h-full bg-amber-400 flex items-center justify-center text-emerald-950 font-bold text-lg">
                  🌾
                </div>
              ) : (
                <img
                  src={shop?.logoUrl || "/logo.png"}
                  alt={`${shop?.name || "Bharathi Krushi Seva Kendra"} logo`}
                  className="w-full h-full object-cover"
                  onError={() => setLogoError(true)}
                />
              )}
            </div>
            <div>
              <h1 className="font-extrabold text-sm sm:text-base leading-tight">
                {shop?.name || "Bharathi Krushi Seva Kendra"}
              </h1>
              <p className="text-[11px] text-emerald-200">
                {lang === "mr" ? "शेतकरी सल्लागार पॅनल" : "Farmer Consultancy Portal"}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {subscriptionActive && (
              <Link
                href="/farmer/subscription"
                className="rounded-lg bg-white/10 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-white/20"
              >
                {lang === "mr" ? "सदस्यत्व" : "Subscription"}
              </Link>
            )}
            {/* Language toggle */}
            <div className="flex items-center bg-emerald-900/80 rounded-lg p-0.5 border border-emerald-700">
              <button
                onClick={() => setLang("en")}
                className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                  lang === "en" ? "bg-amber-400 text-emerald-950" : "text-emerald-200"
                }`}
              >
                EN
              </button>
              <button
                onClick={() => setLang("mr")}
                className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                  lang === "mr" ? "bg-amber-400 text-emerald-950" : "text-emerald-200"
                }`}
              >
                मराठी
              </button>
            </div>

            {/* Logout button */}
            <button
              onClick={handleLogout}
              className="p-1.5 rounded-lg bg-red-600/80 hover:bg-red-600 text-white"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-4xl mx-auto w-full px-4 pt-4 space-y-4">
        {loadError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
          >
            <span>Could not refresh the latest farmer information: {loadError}</span>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRefreshKey((current) => current + 1);
              }}
              className="shrink-0 rounded-lg bg-amber-200 px-3 py-1.5 font-bold"
            >
              Retry
            </button>
          </div>
        )}
        {/* Welcome Card & Farmer Info */}
        <div className="bg-linear-to-r from-emerald-800 to-green-700 rounded-2xl p-5 text-white shadow-md relative overflow-hidden">
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-900/60 text-amber-300">
                {lang === "mr" ? "नोंदणीकृत शेतकरी" : "Registered Farmer"}
              </span>
              <h2 className="text-xl sm:text-2xl font-black mt-1">
                {farmer.name}
              </h2>
              <p className="text-xs text-emerald-100 flex items-center space-x-2 mt-0.5">
                <span className="flex items-center space-x-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-300" />
                  <span>
                    {farmer.village}, {farmer.taluka}
                  </span>
                </span>
                <span>•</span>
                <span>📞 {farmer.mobile}</span>
              </p>
            </div>
            <div className="flex shrink-0 items-center">
              {farmer.profilePhotoDataUrl ? (
                <img
                  src={farmer.profilePhotoDataUrl}
                  alt={lang === "mr" ? "तुमचा प्रोफाइल फोटो" : "Your profile photo"}
                  className="h-20 w-20 rounded-full border-2 border-white/80 object-cover shadow-md"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-white/80 bg-white/15 text-3xl font-bold text-white"
                >
                  {farmer.name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>
          </div>
        </div>

        <section aria-label="Farmer options" className="space-y-3">
          <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === "mr" ? "नमस्कार शेतकरी मित्रा! 👋" : "Hello, farmer friend! 👋"}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {lang === "mr"
                  ? "तुमच्या शेतीचे संपूर्ण नियोजन एकाच ठिकाणी."
                  : "Complete planning for your farm, all in one place."}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Link
              href="/farmer/plots"
              className="group min-h-36 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-500 hover:shadow-md focus-visible:outline-2 focus-visible:outline-emerald-700"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <MapPin className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-sm font-extrabold text-slate-900">
                1. {lang === "mr" ? "माझे प्लॉट" : "My Plots"}
              </span>
              <span className="mt-1 block text-xs text-slate-500">
                {lang === "mr" ? "पिके आणि वेळापत्रक" : "Crops and schedules"}
              </span>
            </Link>

            <Link
              href="/farmer/diary"
              className="group min-h-36 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-500 hover:shadow-md focus-visible:outline-2 focus-visible:outline-emerald-700"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <BookOpen className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-sm font-extrabold text-slate-900">
                2. {lang === "mr" ? "शेती डायरी" : "Farm Diary"}
              </span>
              <span className="mt-1 block text-xs text-slate-500">
                {lang === "mr" ? "शेती खर्च आणि कामाच्या नोंदी" : "Farm activities and expenses"}
              </span>
            </Link>

            <Link
              href="/farmer/weather"
              className="group min-h-36 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-500 hover:shadow-md focus-visible:outline-2 focus-visible:outline-sky-700"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
                <CloudSun className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-sm font-extrabold text-slate-900">
                3. {lang === "mr" ? "हवामान" : "Weather"}
              </span>
              <span className="mt-1 block text-xs text-slate-500">
                {lang === "mr" ? "स्थानिक हवामानाचा अंदाज" : "Local weather forecast"}
              </span>
            </Link>

            <Link
              href="/farmer/market-rates"
              className="group min-h-36 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-violet-500 hover:shadow-md focus-visible:outline-2 focus-visible:outline-violet-700"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-100 text-violet-800">
                <Store className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-sm font-extrabold text-slate-900">
                4. {lang === "mr" ? "बाजार भाव" : "Market Rate"}
              </span>
              <span className="mt-1 block text-xs font-medium text-slate-500">
                {lang === "mr" ? "आजचे आणि मागील बाजारभाव" : "Today's and historical rates"}
              </span>
            </Link>

            <Link
              href="#notifications"
              className="group min-h-36 rounded-2xl border border-amber-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-md focus-visible:outline-2 focus-visible:outline-amber-700"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <BellRing className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-sm font-extrabold text-slate-900">
                5. {lang === "mr" ? "सूचना" : "Notifications"}
              </span>
              <span className="mt-1 block text-xs text-slate-500">
                {lang === "mr" ? "वेळापत्रक अपडेट" : "Schedule updates"}
              </span>
            </Link>

            <Link
              href="/farmer/ai"
              className="group min-h-36 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-600 hover:shadow-md focus-visible:outline-2 focus-visible:outline-emerald-700"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white">
                <Bot className="h-5 w-5" />
              </span>
              <span className="mt-3 block text-sm font-extrabold text-slate-900">
                6. {lang === "mr" ? "एआई शेती सहाय्यक" : "AI Farming Assistant"}
              </span>
              <span className="mt-1 block text-xs text-slate-600">
                {lang === "mr" ? "तुमच्या शेताचा वैयक्तिक सल्ला" : "Personal advice for your farm"}
              </span>
            </Link>
          </div>
        </section>

        {/* Read-Only Safety Notice */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex items-center space-x-2 text-xs text-blue-800">
          <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            {lang === "mr"
              ? "हे वेळापत्रक कृषी तज्ज्ञांनी तुमच्या शेतासाठी खास तयार केले आहे. यात बदल केवळ केंद्राकडून केला जाऊ शकतो."
              : "This schedule is personalized for your plot by your Bharathi Krushi Seva Kendra expert. (Read-Only access)"}
          </span>
        </div>

        <section
          id="notifications"
          aria-label={lang === "mr" ? "आजचे वेळापत्रक सूचना" : "Today's schedule notifications"}
          className="scroll-mt-24 space-y-2 rounded-2xl border border-emerald-400 bg-emerald-100 p-4 shadow-sm"
        >
          <h3 className="flex items-center gap-2 text-sm font-extrabold text-emerald-950">
            <BellRing className="h-4 w-4 shrink-0" />
            {lang === "mr" ? "आजच्या वेळापत्रकासाठी सूचना" : "Schedule notifications"}
          </h3>
          {plotScheduleNotifications.length === 0 ? (
            <p className="rounded-xl border border-emerald-200 bg-white p-3 text-xs text-emerald-900">
              {lang === "mr"
                ? "सध्या कोणतीही नवीन सूचना नाही."
                : "No new notifications right now."}
            </p>
          ) : (
            plotScheduleNotifications.map(({ plot, sprays, fertilizers, notes }) => (
              <Link
                key={plot.id}
                href={`/farmer/plots/${encodeURIComponent(plot.id)}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-white p-3 text-xs transition hover:border-emerald-600 hover:bg-emerald-50"
              >
                <span>
                  <strong className="block text-emerald-950">
                    {plot.plotName} · {plot.cropName}
                  </strong>
                  {(sprays.length > 0 || fertilizers.length > 0) && (
                    <span className="mt-0.5 block text-emerald-900">
                      {[
                        sprays.length > 0 &&
                          `${sprays.length} ${lang === "mr" ? "फवारणी" : sprays.length === 1 ? "spray" : "sprays"}`,
                        fertilizers.length > 0 &&
                          `${fertilizers.length} ${lang === "mr" ? "खत" : fertilizers.length === 1 ? "fertilizer" : "fertilizers"}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                  {notes.map((entry) => (
                    <span key={entry.day} className="mt-1 block whitespace-pre-wrap text-blue-800">
                      <strong>
                        {lang === "mr"
                          ? `दिवस ${entry.day} — केंद्राकडून सूचना:`
                          : `Day ${entry.day} — Admin note:`}
                      </strong>{" "}
                      {entry.note}
                    </span>
                  ))}
                  <span className="mt-1 block text-emerald-900">
                    {lang === "mr" ? "तपशील पाहण्यासाठी प्लॉट उघडा" : "Open plot to view details"}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-emerald-700" />
              </Link>
            ))
          )}
          {farmerNotifications.length > 0 && (
            <div className="space-y-2 border-t border-emerald-300 pt-3">
              <h4 className="text-xs font-extrabold text-emerald-950">
                {lang === "mr" ? "अलीकडील वेळापत्रक अपडेट" : "Recent schedule updates"}
              </h4>
              {farmerNotifications.map((notification) => (
                <Link
                  key={notification.id}
                  href={`/farmer/plots/${encodeURIComponent(notification.plotId)}`}
                  className="block rounded-xl border border-emerald-300 bg-white p-3 text-xs transition hover:border-emerald-600 hover:bg-emerald-50"
                >
                  <strong className="block text-emerald-950">
                    {notification.plotName} · {notification.cropName}
                  </strong>
                  <span className="mt-1 block text-emerald-900">
                    {getFarmerNotificationMessage(notification)}
                  </span>
                  {notification.kind === "SCHEDULE_NOTE" && notification.note && (
                    <span className="mt-1 block whitespace-pre-wrap text-slate-700">
                      {notification.note}
                    </span>
                  )}
                  <time className="mt-1 block text-[11px] text-slate-500">
                    {new Date(notification.createdAt).toLocaleString(
                      lang === "mr" ? "mr-IN" : "en-IN"
                    )}
                  </time>
                </Link>
              ))}
            </div>
          )}
          {marketRateNotifications.length > 0 && (
            <div className="space-y-2">
              <h4 className="pt-1 text-xs font-extrabold text-emerald-950">
                {lang === "mr" ? "आजचे बाजारभाव अपडेट" : "Today's market rate updates"}
              </h4>
              {marketRateNotifications.map((rate) => (
                <Link
                  key={rate.id}
                  href="/farmer/market-rates"
                  className="flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-white p-3 text-xs transition hover:border-emerald-600 hover:bg-emerald-50"
                >
                  <span>
                    <strong className="block text-emerald-950">
                      {rate.cropName}{rate.marketName ? ` · ${rate.marketName}` : ""}
                    </strong>
                    <span className="mt-0.5 block text-emerald-900">
                      {lang === "mr" ? "मोडल दर" : "Modal price"}: ₹{rate.modalPrice.toLocaleString("en-IN")} / {rate.rateUnit === "TON" ? lang === "mr" ? "टन" : "ton" : "kg"} ·{" "}
                      {formatScheduleDate(rate.rateDate, lang)}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-emerald-700" />
                </Link>
              ))}
            </div>
          )}
        </section>

        {selectedPlot && selectedProgress && (
          <div
            className={`rounded-xl border p-4 text-sm ${
              selectedProgress.status === "COMPLETED"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-emerald-200 bg-emerald-50 text-emerald-950"
            }`}
            role={selectedProgress.status === "COMPLETED" ? "status" : undefined}
          >
            <p className="font-bold">
              {selectedProgress.status === "COMPLETED"
                ? "Your current spray schedule has been completed."
                : `Released schedule: Day 1–${selectedProgress.totalDaysReleased}`}
            </p>
            {selectedProgress.status === "COMPLETED" ? (
              <p className="mt-1 text-xs">
                Please contact your Agri-Ten consultant to receive your next schedule.
                {shop?.mobile && (
                  <>
                    {" "}
                    <a className="font-bold underline" href={`tel:${shop.mobile}`}>
                      Contact consultant
                    </a>
                  </>
                )}
              </p>
            ) : (
              <p className="mt-1 text-xs">
                Day {selectedProgress.currentDay} of {selectedProgress.totalDaysReleased}
              </p>
            )}
          </div>
        )}

        {/* 1. TODAY'S SCHEDULE HIGHLIGHT CARD */}
        {selectedPlot && (
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="p-2 rounded-xl bg-amber-100 text-amber-800">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-800">
                    {lang === "mr" ? "आजचे वेळापत्रक (Today's Schedule)" : "Today's Active Schedule"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedPlot.plotName} • {selectedPlot.cropName} ({formatArea(selectedPlot.totalGuntha).formatted})
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                {formatScheduleDate(todayDate, lang)}
              </span>
            </div>

            {!hasScheduleToday ? (
              <div className="text-center py-6 text-slate-500 text-xs space-y-1">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="font-bold text-slate-700 text-sm">
                  {lang === "mr"
                    ? "आज कोणतीही फवारणी किंवा खत देण्याची गरज नाही!"
                    : "No spray or fertilizer application scheduled for today!"}
                </p>
                <p className="text-slate-400">
                  {lang === "mr"
                    ? "पुढील दिवसांचे वेळापत्रक पाहण्यासाठी खाली तपासा."
                    : "Open your plot to view its upcoming schedule."}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Today's Spray Items */}
                {todaysSprays.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl border-2 border-amber-300 bg-amber-50/60 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded bg-emerald-700 text-white">
                        {lang === "mr" ? "आजची फवारणी" : "Today's Spray"} • {formatScheduleDate(todayDate, lang)}
                      </span>
                      <span className="text-xs font-bold text-amber-900 bg-amber-200/80 px-2 py-0.5 rounded">
                        {item.time === "Morning" ? "सकाळ (Morning)" : "संध्याकाळ (Evening)"}
                      </span>
                    </div>

                    <div className="text-sm font-black text-slate-900">
                      💊 {lang === "mr" ? "औषध:" : "Medicine:"} {item.medicineName}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-white p-2.5 rounded-lg border border-amber-200">
                      <div>
                        <span className="text-slate-500 block">
                          {lang === "mr" ? "प्रमाण (Quantity):" : "Quantity:"}
                        </span>
                        <span className="font-bold text-emerald-800">
                          {item.quantity} {item.unit}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          {lang === "mr" ? "पाणी प्रमाण:" : "Water Required:"}
                        </span>
                        <span className="font-bold text-slate-800">
                          {item.waterQuantity}
                        </span>
                      </div>
                    </div>

                    {item.note && (
                      <p className="text-xs text-amber-900 italic font-medium pt-1">
                        📝 {item.note}
                      </p>
                    )}
                  </div>
                ))}

                {/* Today's Fertilizer Items */}
                {todaysFertilizers.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl border-2 border-emerald-300 bg-emerald-50/60 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded bg-emerald-800 text-white">
                        {lang === "mr" ? "आजचे खत व्यवस्थापन" : "Today's Fertilizer"} • {formatScheduleDate(todayDate, lang)}
                      </span>
                      <span className="text-xs font-bold text-emerald-900 bg-emerald-200/80 px-2 py-0.5 rounded">
                        {item.stage}
                      </span>
                    </div>

                    <div className="text-sm font-black text-slate-900">
                      🧪 {lang === "mr" ? "खताचे नाव:" : "Fertilizer:"} {item.fertilizerName}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-white p-2.5 rounded-lg border border-emerald-200">
                      <div>
                        <span className="text-slate-500 block">
                          {lang === "mr" ? "प्रमाण (Quantity):" : "Dosage:"}
                        </span>
                        <span className="font-bold text-emerald-800">
                          {item.quantity} {item.unit}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          {lang === "mr" ? "वापर पद्धत:" : "Method:"}
                        </span>
                        <span className="font-bold text-slate-800">
                          {translateApplicationMethod(item.applicationMethod, lang)}
                        </span>
                      </div>
                    </div>

                    {item.note && (
                      <p className="text-xs text-emerald-900 italic font-medium pt-1">
                        📝 {item.note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </main>
    </div>
  );
}
