import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  ensureSubscriptionFarmerReferences,
  listFarmerSubscriptions,
  listSubscriptionPayments,
} from "@/lib/subscription-store";
import { subscriptionStorageErrorResponse } from "@/lib/subscription-auth";

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    await ensureSubscriptionFarmerReferences(db.farmers.map((farmer) => farmer.id));
    const [subscriptions, payments] = await Promise.all([
      listFarmerSubscriptions(),
      listSubscriptionPayments(),
    ]);
    const subscriptionsByFarmer = new Map(
      subscriptions.map((subscription) => [subscription.farmer_id, subscription])
    );
    const paymentsByFarmer = new Map<string, typeof payments>();
    for (const payment of payments) {
      const farmerPayments = paymentsByFarmer.get(payment.farmer_id) || [];
      farmerPayments.push(payment);
      paymentsByFarmer.set(payment.farmer_id, farmerPayments);
    }
    const rows = [[
      "Farmer name",
      "Mobile",
      "Village",
      "Subscription status",
      "Start date",
      "Expiry date",
      "Plan price INR",
      "Payment order",
      "Payment status",
      "Payment amount INR",
      "Paid at",
      "Payment attempts",
    ]];
    for (const farmer of db.farmers) {
      const subscription = subscriptionsByFarmer.get(farmer.id);
      const subscriptionActive =
        subscription?.status === "active" &&
        Date.parse(subscription.expiry_date) > Date.now();
      const farmerPayments = paymentsByFarmer.get(farmer.id) || [];
      const rowsForFarmer = farmerPayments.length ? farmerPayments : [null];
      for (const payment of rowsForFarmer) {
        rows.push([
          farmer.name,
          farmer.mobile,
          farmer.village,
          !subscription ? "not subscribed" : subscriptionActive ? "active" : "expired",
          subscription?.start_date || "",
          subscription?.expiry_date || "",
          subscription ? Number(subscription.plan_amount).toFixed(2) : "",
          payment?.razorpay_order_id || "",
          payment?.payment_status || "",
          payment ? Number(payment.amount).toFixed(2) : "",
          payment?.captured_at || "",
          payment?.attempts?.map((attempt) =>
            `${attempt.payment_status} at ${attempt.created_at}${attempt.failure_reason ? `: ${attempt.failure_reason}` : ""}`
          ).join("; ") || "",
        ]);
      }
    }
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    return new NextResponse(`\uFEFF${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="farmer-subscriptions.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error: unknown) {
    return subscriptionStorageErrorResponse(error);
  }
}
