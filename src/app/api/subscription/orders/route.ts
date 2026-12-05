import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import {
  createRazorpayOrder,
  getRazorpayKeyId,
  RazorpayConfigurationError,
} from "@/lib/razorpay";
import {
  createSubscriptionPaymentOrder,
  ensureSubscriptionFarmerReferences,
  getSubscriptionPlan,
  SubscriptionStorageNotConfiguredError,
} from "@/lib/subscription-store";
import { getAuthenticatedFarmer, subscriptionStorageErrorResponse } from "@/lib/subscription-auth";

export async function POST(request: Request) {
  try {
    const authenticated = await getAuthenticatedFarmer(request);
    if (!authenticated) {
      return NextResponse.json(
        { success: false, message: "Farmer authentication is required." },
        { status: 401 }
      );
    }
    const plan = await getSubscriptionPlan();
    const amount = Number(plan.plan_amount);
    const amountPaise = Math.round(amount * 100);
    if (!Number.isFinite(amount) || amount <= 0 || amountPaise <= 0) {
      throw new Error("The subscription plan has an invalid amount.");
    }

    await ensureSubscriptionFarmerReferences([authenticated.farmer.id]);
    const order = await createRazorpayOrder({
      amountPaise,
      receipt: `sub-${randomUUID().replace(/-/g, "").slice(0, 24)}`,
      farmerId: authenticated.farmer.id,
    });
    if (
      !order.id ||
      order.amount !== amountPaise ||
      order.currency !== "INR"
    ) {
      throw new Error("Razorpay returned an order that does not match the subscription plan.");
    }

    await createSubscriptionPaymentOrder({
      farmerId: authenticated.farmer.id,
      orderId: order.id,
      amount: order.amount / 100,
      currency: "INR",
    });
    return NextResponse.json(
      {
        success: true,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: getRazorpayKeyId(),
        farmerName: authenticated.farmer.name,
        farmerMobile: authenticated.farmer.mobile,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    if (
      error instanceof RazorpayConfigurationError ||
      error instanceof SubscriptionStorageNotConfiguredError
    ) {
      return NextResponse.json(
        { success: false, message: error.message, code: error.name },
        { status: 503 }
      );
    }
    console.error("Unable to create subscription order.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    return subscriptionStorageErrorResponse(error);
  }
}
