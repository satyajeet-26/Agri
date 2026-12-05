import { NextResponse } from "next/server";
import { verifyRazorpayWebhookSignature, RazorpayConfigurationError } from "@/lib/razorpay";
import {
  processSubscriptionWebhook,
  SubscriptionStorageNotConfiguredError,
} from "@/lib/subscription-store";
import { subscriptionStorageErrorResponse } from "@/lib/subscription-auth";

export const runtime = "nodejs";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function getPaymentEntity(payload: JsonRecord): JsonRecord | null {
  const payment = payload.payment;
  if (!isRecord(payment) || !isRecord(payment.entity)) return null;
  return payment.entity;
}

function toTimestamp(value: unknown): string | null {
  return typeof value === "number" && Number.isFinite(value)
    ? new Date(value * 1000).toISOString()
    : null;
}

export async function POST(request: Request) {
  try {
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (contentLength > 1_000_000) {
      return NextResponse.json({ success: false, message: "Webhook payload is too large." }, { status: 413 });
    }
    const rawBody = await request.text();
    if (rawBody.length > 1_000_000) {
      return NextResponse.json({ success: false, message: "Webhook payload is too large." }, { status: 413 });
    }
    const signature = request.headers.get("x-razorpay-signature") || "";
    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      return NextResponse.json({ success: false, message: "Invalid webhook signature." }, { status: 401 });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ success: false, message: "Invalid JSON webhook payload." }, { status: 400 });
    }
    if (!isRecord(payload) || typeof payload.event !== "string") {
      return NextResponse.json({ success: false, message: "Webhook event is missing." }, { status: 400 });
    }
    const eventId = request.headers.get("x-razorpay-event-id");
    if (!eventId || eventId.length > 200) {
      return NextResponse.json({ success: false, message: "Webhook event ID is missing or invalid." }, { status: 400 });
    }

    const entity = getPaymentEntity(isRecord(payload.payload) ? payload.payload : {});
    const orderId = typeof entity?.order_id === "string" ? entity.order_id : null;
    const paymentId = typeof entity?.id === "string" ? entity.id : null;
    const amount = typeof entity?.amount === "number" ? entity.amount / 100 : null;
    const currency = typeof entity?.currency === "string" ? entity.currency : null;
    const paidAt = toTimestamp(entity?.captured_at) || toTimestamp(entity?.created_at);
    const errorMessage =
      typeof entity?.error_description === "string"
        ? entity.error_description.slice(0, 500)
        : typeof entity?.error_reason === "string"
          ? entity.error_reason.slice(0, 500)
          : null;

    const result = await processSubscriptionWebhook({
      eventId,
      eventType: payload.event,
      orderId,
      paymentId,
      amount,
      currency,
      paidAt,
      errorMessage,
    });
    return NextResponse.json({ success: true, ...result });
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
    console.error("Razorpay webhook processing failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error ? error.message : "Unknown error",
    });
    return subscriptionStorageErrorResponse(error);
  }
}
