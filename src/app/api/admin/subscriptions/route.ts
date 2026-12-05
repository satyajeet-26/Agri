import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  ensureSubscriptionFarmerReferences,
  getSubscriptionPlan,
  listFarmerSubscriptions,
  listSubscriptionAdminAudit,
  listSubscriptionPayments,
  SubscriptionStorageNotConfiguredError,
  updateSubscriptionPlan,
} from "@/lib/subscription-store";
import { subscriptionStorageErrorResponse } from "@/lib/subscription-auth";

export async function GET(request: Request) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    await ensureSubscriptionFarmerReferences(db.farmers.map((farmer) => farmer.id));
    const [plan, subscriptions, payments, audit] = await Promise.all([
      getSubscriptionPlan(),
      listFarmerSubscriptions(),
      listSubscriptionPayments(),
      listSubscriptionAdminAudit(),
    ]);
    const subscriptionsByFarmer = new Map(
      subscriptions.map((subscription) => [subscription.farmer_id, subscription])
    );
    const now = Date.now();
    const farmers = db.farmers.map((farmer) => {
      const subscription = subscriptionsByFarmer.get(farmer.id) || null;
      const active =
        subscription?.status === "active" &&
        Date.parse(subscription.expiry_date) > now;
      const daysRemaining = active
        ? Math.ceil((Date.parse(subscription.expiry_date) - now) / 86_400_000)
        : 0;
      return {
        id: farmer.id,
        name: farmer.name,
        mobile: farmer.mobile,
        village: farmer.village,
        active: Boolean(active),
        status: !subscription ? "none" : !active ? "expired" : daysRemaining <= 30 ? "expiring" : "active",
        daysRemaining,
        subscription,
      };
    });
    const nowTimestamp = Date.now();
    const capturedAmount =
      Math.round(
        payments
          .filter((payment) => payment.payment_status === "captured")
          .reduce((sum, payment) => sum + Number(payment.amount), 0) *
          100
      ) / 100;

    return NextResponse.json(
      {
        success: true,
        plan: {
          amount: Number(plan.plan_amount),
          currency: plan.currency,
          durationYears: plan.duration_years,
          updatedAt: plan.updated_at,
          updatedBy: plan.updated_by,
        },
        farmers,
        payments: payments.map((payment) => ({
          ...payment,
          amount: Number(payment.amount),
          farmerName: db.farmers.find((farmer) => farmer.id === payment.farmer_id)?.name || "Former farmer",
          farmerMobile: db.farmers.find((farmer) => farmer.id === payment.farmer_id)?.mobile || "",
        })),
        audit: audit.map((entry) => ({
          ...entry,
          farmerName: db.farmers.find((farmer) => farmer.id === entry.farmer_id)?.name || "Former farmer",
        })),
        metrics: {
          farmers: farmers.length,
          active: farmers.filter((farmer) => farmer.status === "active").length,
          expiring: farmers.filter((farmer) => farmer.status === "expiring").length,
          expired: farmers.filter((farmer) => farmer.status === "expired").length,
          notSubscribed: farmers.filter((farmer) => farmer.status === "none").length,
          capturedAmount,
          pendingPayments: payments.filter((payment) => payment.payment_status === "pending").length,
          failedPayments: payments.filter((payment) => payment.payment_status === "failed").length,
          generatedAt: nowTimestamp,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    if (error instanceof SubscriptionStorageNotConfiguredError) {
      return NextResponse.json(
        { success: false, message: error.message, code: error.name },
        { status: 503 }
      );
    }
    return subscriptionStorageErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, message: "A valid JSON plan update is required." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: "A valid plan update is required." }, { status: 400 });
    }
    const amount = (body as Record<string, unknown>).amount;
    if (
      typeof amount !== "number" ||
      !Number.isFinite(amount) ||
      amount < 1 ||
      amount > 1_000_000 ||
      Number(amount.toFixed(2)) !== amount
    ) {
      return NextResponse.json(
        { success: false, message: "Enter a price from ₹1 to ₹10,00,000 with up to two decimals." },
        { status: 400 }
      );
    }
    const plan = await updateSubscriptionPlan(amount, db.admin.email);
    return NextResponse.json({
      success: true,
      plan: { amount: Number(plan.plan_amount), updatedAt: plan.updated_at },
    });
  } catch (error: unknown) {
    if (error instanceof SubscriptionStorageNotConfiguredError) {
      return NextResponse.json(
        { success: false, message: error.message, code: error.name },
        { status: 503 }
      );
    }
    return subscriptionStorageErrorResponse(error);
  }
}
