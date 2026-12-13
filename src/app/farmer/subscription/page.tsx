"use client";

import Script from "next/script";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageContext";

interface SubscriptionStatus {
  active: boolean;
  plan: { amount: number; currency: string; durationYears: number };
  subscription: {
    status: "active" | "expired";
    startDate: string;
    expiryDate: string;
    amount: number;
  } | null;
  daysRemaining: number;
  notifications: Array<{ type: string; sentAt: string | null; expiryDate: string }>;
  support: { mobile: string; whatsapp: string; email: string };
}

interface PaymentHistoryItem {
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
  capturedAt: string | null;
  failureReason: string | null;
  attempts: Array<{
    status: string;
    createdAt: string;
    capturedAt: string | null;
    failureReason: string | null;
  }>;
}

interface SubscriptionLoadResult {
  active: boolean | null;
  hasPendingPayments: boolean;
}

interface RazorpayCheckoutResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckout {
  open(): void;
  on(event: "payment.failed", callback: (response: { error?: { description?: string } }) => void): void;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  webview_intent?: boolean;
  prefill: { name: string; contact: string };
  theme: { color: string };
  handler: (result: RazorpayCheckoutResult) => void;
  modal: { ondismiss: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayCheckout;
  }
}

function formatDate(value: string, language: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(language === "mr" ? "mr-IN" : "en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(date);
}

function bilingual(language: string, english: string, marathi: string): string {
  return language === "mr" ? marathi : english;
}

export default function FarmerSubscriptionPage() {
  const router = useRouter();
  const { lang } = useLanguage();
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const [payments, setPayments] = useState<PaymentHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reconcilingPayment, setReconcilingPayment] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [checkoutLoaded, setCheckoutLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const subscriptionExpiryDate = status?.subscription?.expiryDate;

  const loadData = useCallback(async (): Promise<SubscriptionLoadResult | null> => {
    let subscriptionActive: boolean | null = null;
    setLoading(true);
    setError("");
    try {
      const [statusResponse, historyResponse] = await Promise.all([
        fetch("/api/subscription/status", { cache: "no-store" }),
        fetch("/api/subscription/history", { cache: "no-store" }),
      ]);
      const [statusResult, historyResult] = await Promise.all([
        statusResponse.json(),
        historyResponse.json(),
      ]);
      if (statusResponse.status === 401 || historyResponse.status === 401) {
        router.replace("/login");
        return null;
      }
      if (!statusResponse.ok || !statusResult.success) {
        throw new Error(statusResult.message || "Could not load subscription status.");
      }
      const subscriptionStatus = statusResult as SubscriptionStatus;
      subscriptionActive = subscriptionStatus.active;
      setStatus(subscriptionStatus);
      if (!historyResponse.ok || !historyResult.success) {
        throw new Error(historyResult.message || "Could not load payment history.");
      }
      const paymentHistory = historyResult.payments as PaymentHistoryItem[];
      setPayments(paymentHistory);
      return {
        active: subscriptionActive,
        hasPendingPayments: paymentHistory.some(
          (payment) =>
            payment.status === "pending" || payment.status === "authorized"
        ),
      };
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : "Subscription service is unavailable.");
      return { active: subscriptionActive, hasPendingPayments: false };
    } finally {
      setLoading(false);
    }
  }, [router]);

  const recheckCapturedPayment = useCallback(async (showNotice: boolean) => {
    setReconcilingPayment(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/subscription/reconcile", {
        method: "POST",
        cache: "no-store",
      });
      const result = await response.json();
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not check the payment status.");
      }

      const latestStatus = await loadData();
      if (result.active || latestStatus?.active) {
        router.replace("/farmer");
        return;
      }
      if (showNotice) {
        setNotice(bilingual(
          lang,
          "We could not confirm a captured payment yet. Please check again shortly or contact support. Do not pay again while this payment is being checked.",
          "कॅप्चर झालेले पेमेंट अद्याप निश्चित करता आले नाही. कृपया थोड्या वेळाने पुन्हा तपासा किंवा सहाय्याशी संपर्क करा. हे पेमेंट तपासले जात असताना पुन्हा पेमेंट करू नका."
        ));
      }
    } catch (reconcileError: unknown) {
      setError(
        reconcileError instanceof Error
          ? reconcileError.message
          : "Could not check the payment status."
      );
    } finally {
      setReconcilingPayment(false);
    }
  }, [lang, loadData, router]);

  const logout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (logoutError: unknown) {
      console.error("Farmer logout request failed from subscription page.", logoutError);
    } finally {
      localStorage.removeItem("agri_user");
      router.replace("/login");
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void (async () => {
        const loaded = await loadData();
        if (loaded?.active === false && loaded.hasPendingPayments) {
          await recheckCapturedPayment(false);
        }
      })();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData, recheckCapturedPayment]);

  useEffect(() => {
    if (!subscriptionExpiryDate) return;
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [subscriptionExpiryDate]);

  const startCheckout = async () => {
    if (!checkoutLoaded || !window.Razorpay) {
      setError("Razorpay Checkout did not load. Check your internet connection and try again.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/subscription/orders", { method: "POST" });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not create a payment order.");
      }

      const checkout = new window.Razorpay({
        key: result.keyId,
        amount: result.amount,
        currency: result.currency,
        name: "Bharathi Krushi Seva Kendra",
        description: `${status?.plan.durationYears || 1}-year farmer subscription`,
        order_id: result.orderId,
        webview_intent: true,
        prefill: {
          name: result.farmerName || "",
          contact: result.farmerMobile || "",
        },
        theme: { color: "#047857" },
        handler: async (paymentResult) => {
          try {
            const verifyResponse = await fetch("/api/subscription/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(paymentResult),
            });
            const verifyResult = await verifyResponse.json();
            if (!verifyResponse.ok || !verifyResult.success) {
              throw new Error(verifyResult.message || "Payment could not be verified yet.");
            }
            const latestStatus = await loadData();
            if (latestStatus?.active) {
              router.replace("/farmer");
            } else if (latestStatus?.active === false) {
              await recheckCapturedPayment(true);
            }
          } catch (verificationError: unknown) {
            const message =
              verificationError instanceof Error
                ? verificationError.message
                : "Payment received, but verification is still pending. Please refresh shortly.";
            const latestStatus = await loadData();
            if (latestStatus?.active) {
              router.replace("/farmer");
            } else if (latestStatus?.hasPendingPayments) {
              await recheckCapturedPayment(true);
            } else {
              setError(message);
            }
          } finally {
            setBusy(false);
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.on("payment.failed", (failure) => {
        setError(failure.error?.description || "Payment failed. You can try again.");
        setBusy(false);
        void loadData();
      });
      checkout.open();
    } catch (checkoutError: unknown) {
      setError(checkoutError instanceof Error ? checkoutError.message : "Could not start checkout.");
      setBusy(false);
    }
  };

  const price = status?.plan.amount;
  const expiryTime = subscriptionExpiryDate
    ? Date.parse(subscriptionExpiryDate)
    : Number.NaN;
  const subscriptionIsActive = Boolean(
    status?.subscription?.status === "active" &&
      Number.isFinite(expiryTime) &&
      expiryTime > now
  );
  const daysRemaining = subscriptionIsActive
    ? Math.ceil((expiryTime - now) / (24 * 60 * 60 * 1000))
    : 0;
  const supportNumber = status?.support.whatsapp || status?.support.mobile || "";
  const supportDigits = supportNumber.replace(/\D/g, "");
  const whatsappNumber =
    /^\d{10}$/.test(supportDigits)
      ? `91${supportDigits}`
      : /^0\d{10}$/.test(supportDigits)
        ? `91${supportDigits.slice(1)}`
        : /^91\d{10}$/.test(supportDigits)
          ? supportDigits
          : "";
  return (
    <>
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="afterInteractive"
        onLoad={() => setCheckoutLoaded(true)}
        onError={() => setError("Razorpay Checkout failed to load. Please retry when your connection is available.")}
      />
      <main className="min-h-screen bg-slate-50 px-4 py-6 sm:py-10">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="flex items-center justify-between">
            <Link href="/farmer" className="text-sm font-semibold text-emerald-800">
              ← {bilingual(lang, "Back to farmer portal", "शेतकरी पोर्टलवर परत जा")}
            </Link>
            <button type="button" onClick={() => void logout()} className="text-sm font-semibold text-slate-600 underline">
              {bilingual(lang, "Log out", "बाहेर पडा")}
            </button>
          </div>
          <section className="rounded-3xl bg-linear-to-br from-emerald-900 to-emerald-700 p-6 text-white shadow-lg sm:p-8">
            <p className="text-sm font-semibold text-emerald-100">
              {bilingual(lang, "Farmer annual subscription", "शेतकरी वार्षिक सदस्यत्व")}
            </p>
            <h1 className="mt-2 text-3xl font-extrabold">
              {bilingual(lang, "Your farming services, year-round", "वर्षभर शेतीसाठी मार्गदर्शन")}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-emerald-50">
              {bilingual(
                lang,
                "Renew securely with Razorpay. Your farmer data is retained when a subscription expires.",
                "Razorpay द्वारे सुरक्षित नूतनीकरण करा. सदस्यत्व संपल्यावरही तुमची शेतकरी माहिती सुरक्षित राहते."
              )}
            </p>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="text-4xl font-black">
                  {price === undefined ? "—" : `₹${price.toLocaleString("en-IN")}`}
                </span>
                <span className="ml-2 text-emerald-100">
                  / {status?.plan.durationYears || 1} {bilingual(lang, "year", "वर्ष")}
                </span>
              </div>
              <button
                type="button"
                onClick={startCheckout}
                disabled={busy || loading || !status || !checkoutLoaded}
                className="rounded-xl bg-amber-300 px-5 py-3 text-sm font-extrabold text-emerald-950 shadow hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy
                  ? bilingual(lang, "Processing…", "प्रक्रिया सुरू आहे…")
                  : bilingual(lang, "Pay / Renew", "पेमेंट / नूतनीकरण")}
              </button>
            </div>
          </section>

          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
          {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">{notice}</p>}

          {loading ? (
            <div className="rounded-2xl bg-white p-6 text-sm text-slate-600 shadow-sm">
              {bilingual(lang, "Loading subscription details…", "सदस्यत्वाची माहिती लोड होत आहे…")}
            </div>
          ) : status && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                {bilingual(lang, "Subscription status", "सदस्यत्व स्थिती")}
              </h2>
              {status.subscription ? (
                <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                  <div className={`rounded-xl p-3 ${subscriptionIsActive ? "bg-emerald-50" : "bg-amber-50"}`}>
                    <p className={subscriptionIsActive ? "text-emerald-700" : "text-amber-700"}>
                      {bilingual(lang, "Status", "स्थिती")}
                    </p>
                    <p className={`mt-1 font-bold ${subscriptionIsActive ? "text-emerald-800" : "text-amber-800"}`}>
                      {subscriptionIsActive
                        ? bilingual(lang, "Active", "सक्रिय")
                        : bilingual(lang, "Expired", "कालबाह्य")}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-slate-500">{bilingual(lang, "Valid until", "वैधता")}</p>
                    <p className="mt-1 font-bold text-slate-900">{formatDate(status.subscription.expiryDate, lang)}</p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-slate-500">{bilingual(lang, "Days remaining", "उर्वरित दिवस")}</p>
                    <p className={`mt-1 font-bold ${subscriptionIsActive ? "text-emerald-800" : "text-slate-900"}`}>
                      {daysRemaining}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-600">
                  {bilingual(lang, "No subscription has been activated yet.", "अद्याप सदस्यत्व सुरू केलेले नाही.")}
                </p>
              )}
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">
              {bilingual(lang, "Payment history", "पेमेंट इतिहास")}
            </h2>
            {!subscriptionIsActive &&
              payments.some(
                (payment) =>
                  payment.status === "pending" || payment.status === "authorized"
              ) && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs text-amber-950">
                    {bilingual(
                      lang,
                      "If Razorpay captured your payment but access has not updated, check it again here. Do not pay a second time.",
                      "Razorpay ने पेमेंट कॅप्चर केले असेल पण प्रवेश सुरू झाला नसेल, तर येथे पुन्हा तपासा. दुसऱ्यांदा पेमेंट करू नका."
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => void recheckCapturedPayment(true)}
                    disabled={reconcilingPayment || busy}
                    className="shrink-0 rounded-lg bg-amber-300 px-3 py-2 text-xs font-bold text-amber-950 disabled:opacity-60"
                  >
                    {reconcilingPayment
                      ? bilingual(lang, "Checking…", "तपासत आहे…")
                      : bilingual(lang, "Check payment", "पेमेंट तपासा")}
                  </button>
                </div>
              )}
            {payments.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">{bilingual(lang, "No payments yet.", "अद्याप पेमेंट नाही.")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {payments.map((payment, index) => (
                  <li key={`${payment.createdAt}-${index}`} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-slate-900">₹{payment.amount.toLocaleString("en-IN")}</span>
                      <span className="capitalize text-slate-700">{payment.status}</span>
                      <span className="text-slate-500">{formatDate(payment.createdAt, lang)}</span>
                    </div>
                    {payment.failureReason && <p className="mt-1 text-xs text-red-700">{payment.failureReason}</p>}
                    {payment.attempts.map((attempt, attemptIndex) => (
                      <p key={`${attempt.createdAt}-${attemptIndex}`} className="mt-1 text-xs text-slate-500">
                        {bilingual(lang, "Attempt", "प्रयत्न")} {attemptIndex + 1}: {attempt.status}
                        {attempt.failureReason ? ` — ${attempt.failureReason}` : ""}
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {status?.notifications.length ? (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                {bilingual(lang, "Subscription reminders", "सदस्यत्व स्मरणपत्रे")}
              </h2>
              <ul className="mt-2 space-y-2 text-sm text-slate-600">
                {status.notifications.map((notification, index) => (
                  <li key={`${notification.type}-${notification.sentAt}-${index}`}>
                    {notification.type.replaceAll("_", " ")} · {notification.sentAt ? formatDate(notification.sentAt, lang) : ""}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <h2 className="text-lg font-bold text-emerald-950">
              {bilingual(lang, "Need help? Contact the consultancy", "मदत हवी आहे? कृषी केंद्राशी संपर्क करा")}
            </h2>
            <p className="mt-1 text-sm text-emerald-900">
              {bilingual(
                lang,
                "Your account remains available for renewal and support after expiry.",
                "सदस्यत्व संपल्यानंतरही नूतनीकरण आणि मदतीसाठी तुमचे खाते उपलब्ध राहील."
              )}
            </p>
            {supportNumber && (
              <div className="mt-3 flex flex-wrap gap-2">
                <a
                  href={`tel:${supportNumber.replace(/[^\d+]/g, "")}`}
                  className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-bold text-emerald-900"
                >
                  {bilingual(lang, "Call consultancy", "कृषी केंद्राला कॉल करा")}
                </a>
                {whatsappNumber.length >= 10 && (
                  <a
                    href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
                      bilingual(
                        lang,
                        "I need help with my farmer subscription.",
                        "माझ्या शेतकरी सदस्यत्वाबद्दल मदत हवी आहे."
                      )
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-emerald-800 px-3 py-2 text-sm font-bold text-white"
                  >
                    WhatsApp
                  </a>
                )}
              </div>
            )}
            {status?.support.email && (
              <a
                href={`mailto:${status.support.email}`}
                className="mt-3 inline-block text-sm font-semibold text-emerald-900 underline"
              >
                {bilingual(lang, "Email the consultancy", "कृषी केंद्राला ईमेल करा")}
              </a>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
