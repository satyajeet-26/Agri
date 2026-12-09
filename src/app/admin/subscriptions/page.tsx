"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Download, RefreshCw, Search, ShieldCheck } from "lucide-react";

interface FarmerRow {
  id: string;
  name: string;
  mobile: string;
  village: string;
  status: "active" | "expiring" | "expired" | "none";
  daysRemaining: number;
  subscription: {
    start_date: string;
    expiry_date: string;
    plan_amount: number;
  } | null;
}

interface PaymentRow {
  id: string;
  farmer_id: string;
  farmerName: string;
  farmerMobile: string;
  razorpay_order_id: string;
  amount: number;
  payment_status: string;
  created_at: string;
  captured_at: string | null;
  failure_reason: string | null;
  attempts: Array<{
    razorpay_payment_id: string;
    payment_status: string;
    failure_reason: string | null;
    created_at: string;
  }>;
}

interface AuditRow {
  farmer_id: string;
  farmerName: string;
  admin_email: string;
  action: string;
  reason: string;
  new_expiry_date: string;
  created_at: string;
}

interface AdminSubscriptionData {
  plan: { amount: number; currency: string; durationYears: number; updatedAt: string; updatedBy: string | null };
  farmers: FarmerRow[];
  payments: PaymentRow[];
  audit: AuditRow[];
  metrics: {
    farmers: number;
    active: number;
    expiring: number;
    expired: number;
    notSubscribed: number;
    capturedAmount: number;
    pendingPayments: number;
    failedPayments: number;
  };
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(date);
}

export default function AdminSubscriptionsPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminSubscriptionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [amount, setAmount] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);
  const [targetFarmer, setTargetFarmer] = useState<FarmerRow | null>(null);
  const [reason, setReason] = useState("");
  const [granting, setGranting] = useState(false);
  const [cancelTargetFarmer, setCancelTargetFarmer] = useState<FarmerRow | null>(null);
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/subscriptions", { cache: "no-store" });
      const result = await response.json();
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not load subscription records.");
      }
      setData(result as AdminSubscriptionData);
      setAmount(String(result.plan.amount));
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : "Subscription service is unavailable.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const visibleFarmers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (data?.farmers || []).filter((farmer) => {
      const matchesQuery =
        !query ||
        farmer.name.toLowerCase().includes(query) ||
        farmer.mobile.toLowerCase().includes(query) ||
        farmer.village.toLowerCase().includes(query);
      return matchesQuery && (filter === "all" || farmer.status === filter);
    });
  }, [data?.farmers, filter, search]);

  const savePlan = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingPlan(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch("/api/admin/subscriptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(amount) }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not update the subscription price.");
      }
      setNotice("Plan price saved. This applies to new payment orders only.");
      await loadData();
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : "Could not update the plan.");
    } finally {
      setSavingPlan(false);
    }
  };

  const grantSubscription = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!targetFarmer) return;
    setGranting(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch(
        `/api/admin/subscriptions/${encodeURIComponent(targetFarmer.id)}/grant`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not grant the subscription.");
      }
      setNotice(
        `${result.action === "EXTEND" ? "Subscription extended" : "Subscription granted"} for ${targetFarmer.name}.`
      );
      setTargetFarmer(null);
      setReason("");
      await loadData();
    } catch (grantError: unknown) {
      setError(grantError instanceof Error ? grantError.message : "Could not grant the subscription.");
    } finally {
      setGranting(false);
    }
  };

  const cancelSubscription = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!cancelTargetFarmer) return;
    setCancelling(true);
    setNotice("");
    setError("");
    try {
      const response = await fetch(
        `/api/admin/subscriptions/${encodeURIComponent(cancelTargetFarmer.id)}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: cancellationReason }),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Could not cancel the subscription.");
      }
      setNotice(
        `Subscription cancelled for ${cancelTargetFarmer.name}. Access ended immediately; payment history was retained and no refund was issued.`
      );
      setCancelTargetFarmer(null);
      setCancellationReason("");
      await loadData();
    } catch (cancelError: unknown) {
      setError(cancelError instanceof Error ? cancelError.message : "Could not cancel the subscription.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Membership</p>
          <h1 className="mt-1 text-2xl font-black text-slate-950">Farmer subscriptions</h1>
          <p className="mt-1 text-sm text-slate-600">Access, payments, reminders, and administrator grants.</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
          <a
            href="/api/admin/subscriptions/export"
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-3 py-2 text-sm font-semibold text-white"
          >
            <Download className="h-4 w-4" /> Export CSV
          </a>
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

      {data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Farmers", data.metrics.farmers],
              ["Active", data.metrics.active + data.metrics.expiring],
              ["Expiring within 30 days", data.metrics.expiring],
              ["Expired / not subscribed", data.metrics.expired + data.metrics.notSubscribed],
              ["Verified collections", `₹${data.metrics.capturedAmount.toLocaleString("en-IN")}`],
              ["Pending payments", data.metrics.pendingPayments],
              ["Failed orders", data.metrics.failedPayments],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold text-slate-500">{label}</p>
                <p className="mt-2 text-2xl font-black text-slate-950">{value}</p>
              </div>
            ))}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">Annual plan</h2>
            <form onSubmit={savePlan} className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-sm font-semibold text-slate-700">
                Price in INR
                <span className="mt-1 flex items-center rounded-lg border border-slate-300 bg-white px-3">
                  <span className="text-slate-500">₹</span>
                  <input
                    type="number"
                    min="1"
                    max="1000000"
                    step="0.01"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    className="w-40 border-0 px-2 py-2 outline-none focus:ring-0"
                    required
                  />
                </span>
              </label>
              <span className="pb-2 text-sm text-slate-500">for {data.plan.durationYears} year</span>
              <button
                type="submit"
                disabled={savingPlan || loading}
                className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {savingPlan ? "Saving…" : "Save price"}
              </button>
              <p className="basis-full text-xs text-slate-500">
                Price changes apply only to new orders; existing payment amounts and records remain unchanged.
              </p>
            </form>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Farmer access</h2>
                <p className="text-sm text-slate-500">Expired subscriptions do not delete farmer data.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search farmer, mobile, village"
                    className="w-64 rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
                  />
                </label>
                <select
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="expiring">Expiring soon</option>
                  <option value="expired">Expired</option>
                  <option value="none">Not subscribed</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Farmer</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Expiry</th>
                    <th className="px-5 py-3">Remaining</th>
                    <th className="px-5 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleFarmers.map((farmer) => (
                    <tr key={farmer.id}>
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{farmer.name}</p>
                        <p className="text-xs text-slate-500">{farmer.mobile} · {farmer.village}</p>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                          farmer.status === "active" ? "bg-emerald-100 text-emerald-800" :
                          farmer.status === "expiring" ? "bg-amber-100 text-amber-800" :
                          farmer.status === "expired" ? "bg-red-100 text-red-800" :
                          "bg-slate-100 text-slate-700"
                        }`}>
                          {farmer.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-700">
                        {farmer.subscription ? formatDate(farmer.subscription.expiry_date) : "—"}
                      </td>
                      <td className="px-5 py-3 text-slate-700">
                        {farmer.status === "active" || farmer.status === "expiring" ? `${farmer.daysRemaining} days` : "—"}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-2">
                          {(farmer.status === "active" || farmer.status === "expiring") && (
                            <button
                              type="button"
                              onClick={() => setCancelTargetFarmer(farmer)}
                              className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                            >
                              Cancel subscription
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setTargetFarmer(farmer)}
                            className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                          >
                            Grant / extend
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {visibleFarmers.length === 0 && (
                    <tr><td colSpan={5} className="px-5 py-8 text-center text-slate-500">No farmers match this filter.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 p-5">
              <h2 className="text-lg font-bold text-slate-900">Payment records</h2>
              <p className="text-sm text-slate-500">Only captured payments activate or renew access.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Farmer</th>
                    <th className="px-5 py-3">Order</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Attempts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.payments.map((payment) => (
                    <tr key={payment.id}>
                      <td className="px-5 py-3">
                        <p className="font-semibold">{payment.farmerName}</p>
                        <p className="text-xs text-slate-500">{payment.farmerMobile}</p>
                      </td>
                      <td className="max-w-[200px] truncate px-5 py-3 font-mono text-xs">{payment.razorpay_order_id}</td>
                      <td className="px-5 py-3">₹{payment.amount.toLocaleString("en-IN")}</td>
                      <td className="px-5 py-3 capitalize">{payment.payment_status}</td>
                      <td className="px-5 py-3">{formatDate(payment.captured_at || payment.created_at)}</td>
                      <td className="px-5 py-3">
                        <p>{payment.attempts?.length || 0}</p>
                        {payment.attempts?.map((attempt, index) => (
                          <p key={`${attempt.created_at}-${index}`} className="max-w-56 text-xs text-slate-600">
                            {attempt.payment_status}
                            {attempt.failure_reason ? `: ${attempt.failure_reason}` : ""}
                          </p>
                        ))}
                        {payment.failure_reason && <p className="max-w-48 text-xs text-red-700">{payment.failure_reason}</p>}
                      </td>
                    </tr>
                  ))}
                  {data.payments.length === 0 && (
                    <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-500">No payments recorded.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-emerald-700" /> Administrator audit history
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {data.audit.map((entry, index) => (
                <li key={`${entry.farmer_id}-${entry.created_at}-${index}`} className="py-3 text-sm">
                  <p className="font-semibold text-slate-900">
                    {entry.action}: {entry.farmerName} · expires {formatDate(entry.new_expiry_date)}
                  </p>
                  <p className="text-xs text-slate-600">{entry.reason} · {entry.admin_email} · {formatDate(entry.created_at)}</p>
                </li>
              ))}
              {data.audit.length === 0 && <li className="py-3 text-sm text-slate-500">No manual grants or extensions yet.</li>}
            </ul>
          </section>
        </>
      )}

      {loading && !data && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Loading subscription data…</div>
      )}

      {targetFarmer && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4">
          <form onSubmit={grantSubscription} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-950">Grant / extend subscription</h2>
            <p className="mt-1 text-sm text-slate-600">{targetFarmer.name} · {targetFarmer.mobile}</p>
            <label className="mt-4 block text-sm font-semibold text-slate-700">
              Required audit reason
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                minLength={10}
                maxLength={500}
                rows={4}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"
                placeholder="Explain why this subscription is being granted or extended"
              />
            </label>
            <p className="mt-1 text-xs text-slate-500">At least 10 characters. This action is recorded in the audit history.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => { setTargetFarmer(null); setReason(""); }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={granting || reason.trim().length < 10} className="rounded-lg bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                {granting ? "Saving…" : "Confirm grant"}
              </button>
            </div>
          </form>
        </div>
      )}

      {cancelTargetFarmer && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4">
          <form onSubmit={cancelSubscription} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-950">Cancel subscription immediately?</h2>
            <p className="mt-1 text-sm text-slate-600">{cancelTargetFarmer.name} · {cancelTargetFarmer.mobile}</p>
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Farmer access will end immediately. Payment history is retained; this action does not issue a refund.
            </p>
            <label className="mt-4 block text-sm font-semibold text-slate-700">
              Required audit reason
              <textarea
                value={cancellationReason}
                onChange={(event) => setCancellationReason(event.target.value)}
                minLength={10}
                maxLength={500}
                rows={4}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm"
                placeholder="Explain why this subscription is being cancelled"
              />
            </label>
            <p className="mt-1 text-xs text-slate-500">At least 10 characters. This action is recorded in the audit history.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setCancelTargetFarmer(null); setCancellationReason(""); }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                Keep subscription
              </button>
              <button
                type="submit"
                disabled={cancelling || cancellationReason.trim().length < 10}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {cancelling ? "Cancelling…" : "Confirm cancellation"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
