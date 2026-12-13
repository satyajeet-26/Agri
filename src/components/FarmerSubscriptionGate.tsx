"use client";

import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageContext";

export function FarmerSubscriptionGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { lang } = useLanguage();
  const isSubscriptionPage = pathname === "/farmer/subscription";
  const isPlotPage =
    pathname === "/farmer/plots" || pathname.startsWith("/farmer/plots/");
  const [state, setState] = useState<"checking" | "active" | "unavailable">("checking");
  const [verifiedPath, setVerifiedPath] = useState("");
  const [daysRemaining, setDaysRemaining] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!isPlotPage) return;
    let cancelled = false;
    fetch("/api/subscription/status", {
      cache: "no-store",
      credentials: "same-origin",
    })
      .then(async (response) => {
        const result = await response.json();
        if (response.status === 401) {
          localStorage.removeItem("agri_user");
          router.replace("/login");
          return;
        }
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Subscription status is unavailable.");
        }
        if (cancelled) return;
        if (result.active) {
          setDaysRemaining(Number(result.daysRemaining));
          setVerifiedPath(pathname);
          setState("active");
        } else {
          router.replace("/farmer/subscription");
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error("Could not verify farmer subscription access.", error);
        setVerifiedPath(pathname);
        setState("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [isPlotPage, pathname, retry, router]);

  if (!isPlotPage || isSubscriptionPage) return children;
  if (state === "active" && verifiedPath === pathname) {
    const reminderMessage =
      daysRemaining !== null && daysRemaining <= 30
        ? lang === "mr"
          ? `तुमचे सदस्यत्व ${daysRemaining} दिवसांत संपत आहे.`
          : `Your subscription expires in ${daysRemaining} days.`
        : "";
    return (
      <>
        {reminderMessage && (
          <div className="mx-auto mt-3 flex max-w-4xl flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <span>{reminderMessage}</span>
            <Link href="/farmer/subscription" className="font-bold underline">
              {lang === "mr" ? "आता नूतनीकरण करा" : "Renew now"}
            </Link>
          </div>
        )}
        {children}
      </>
    );
  }
  if (state === "unavailable" && verifiedPath === pathname) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-slate-50 p-4">
        <section className="max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Plot access unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">
            My Plots stay locked until the subscription can be verified.
          </p>
          <button
            type="button"
            onClick={() => {
              setState("checking");
              setRetry((value) => value + 1);
            }}
            className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Try again
          </button>
          <a
            href="/farmer/subscription"
            className="ml-3 text-sm font-semibold text-emerald-800 underline"
          >
            Subscription
          </a>
        </section>
      </main>
    );
  }
  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-slate-50">
      <div className="h-9 w-9 animate-spin rounded-full border-4 border-emerald-700 border-t-transparent" />
    </div>
  );
}
