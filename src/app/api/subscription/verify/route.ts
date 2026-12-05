import { NextResponse } from "next/server";
import {
  getRazorpayPayment,
  RazorpayConfigurationError,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay";
import {
  activateSubscriptionPayment,
  getSubscriptionPaymentByOrder,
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
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "A valid JSON payment verification request is required." },
        { status: 400 }
      );
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, message: "A valid payment verification request is required." },
        { status: 400 }
      );
    }
    const values = body as Record<string, unknown>;
    const orderId = values.razorpay_order_id;
    const paymentId = values.razorpay_payment_id;
    const signature = values.razorpay_signature;
    if (
      typeof orderId !== "string" ||
      orderId.length > 100 ||
      typeof paymentId !== "string" ||
      paymentId.length > 100 ||
      typeof signature !== "string" ||
      signature.length > 200
    ) {
      return NextResponse.json(
        { success: false, message: "Payment verification details are invalid." },
        { status: 400 }
      );
    }

    const order = await getSubscriptionPaymentByOrder(orderId, authenticated.farmer.id);
    if (!order) {
      return NextResponse.json(
        { success: false, message: "The payment order does not belong to this farmer." },
        { status: 404 }
      );
    }
    if (!verifyRazorpayPaymentSignature(orderId, paymentId, signature)) {
      return NextResponse.json(
        { success: false, message: "Razorpay payment signature verification failed." },
        { status: 400 }
      );
    }

    const payment = await getRazorpayPayment(paymentId);
    if (
      payment.id !== paymentId ||
      payment.order_id !== orderId ||
      payment.status !== "captured" ||
      payment.captured !== true ||
      payment.amount !== Math.round(Number(order.amount) * 100) ||
      payment.currency !== order.currency
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Razorpay has not confirmed a captured payment for this subscription order.",
        },
        { status: 409 }
      );
    }

    const timestamp = payment.captured_at || payment.created_at || Math.floor(Date.now() / 1000);
    const activation = await activateSubscriptionPayment({
      orderId,
      paymentId,
      amount: Number(order.amount),
      currency: order.currency,
      paidAt: new Date(timestamp * 1000).toISOString(),
    });
    return NextResponse.json(
      { success: true, activation },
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
    console.error("Unable to verify subscription payment.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    return subscriptionStorageErrorResponse(error);
  }
}
