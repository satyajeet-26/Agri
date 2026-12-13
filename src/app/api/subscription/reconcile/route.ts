import { NextResponse } from "next/server";
import {
  getRazorpayOrderPayments,
  RazorpayConfigurationError,
} from "@/lib/razorpay";
import {
  activateSubscriptionPayment,
  getFarmerSubscription,
  listPendingSubscriptionPayments,
  SubscriptionStorageNotConfiguredError,
} from "@/lib/subscription-store";
import {
  getAuthenticatedFarmer,
  isSubscriptionActive,
  subscriptionStorageErrorResponse,
} from "@/lib/subscription-auth";

export async function POST(request: Request) {
  try {
    const authenticated = await getAuthenticatedFarmer(request);
    if (!authenticated) {
      return NextResponse.json(
        { success: false, message: "Farmer authentication is required." },
        { status: 401 }
      );
    }

    if (isSubscriptionActive(authenticated.subscription)) {
      return NextResponse.json(
        { success: true, active: true },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const pendingPayments = await listPendingSubscriptionPayments(
      authenticated.farmer.id
    );
    for (const order of pendingPayments) {
      const { items } = await getRazorpayOrderPayments(order.razorpay_order_id);
      if (!Array.isArray(items)) {
        throw new Error("Razorpay returned an invalid order payment list.");
      }

      const capturedPayment = items.find(
        (payment) =>
          payment.order_id === order.razorpay_order_id &&
          payment.status === "captured" &&
          payment.captured === true
      );
      if (!capturedPayment) continue;

      if (
        capturedPayment.amount !== Math.round(Number(order.amount) * 100) ||
        capturedPayment.currency !== order.currency
      ) {
        throw new Error("Captured payment does not match the subscription order.");
      }

      const paidAt =
        capturedPayment.captured_at ||
        capturedPayment.created_at ||
        Math.floor(Date.now() / 1000);
      const activation = await activateSubscriptionPayment({
        orderId: order.razorpay_order_id,
        paymentId: capturedPayment.id,
        amount: Number(order.amount),
        currency: order.currency,
        paidAt: new Date(paidAt * 1000).toISOString(),
      });
      if (activation.activated) {
        return NextResponse.json(
          { success: true, active: true },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    const subscription = await getFarmerSubscription(authenticated.farmer.id);
    return NextResponse.json(
      { success: true, active: isSubscriptionActive(subscription) },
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
    if (error instanceof Error && error.message.includes("Razorpay")) {
      console.error("Unable to reconcile a farmer subscription payment.", {
        errorName: error.name,
        errorMessage: error.message,
      });
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 502 }
      );
    }
    return subscriptionStorageErrorResponse(error);
  }
}
