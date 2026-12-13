import "server-only";
import { verifyHmacSignature } from "@/lib/subscription-crypto";

export class RazorpayConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RazorpayConfigurationError";
  }
}

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}

export interface RazorpayPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  captured_at?: number;
  created_at?: number;
}

interface RazorpayOrderPayments {
  items: RazorpayPayment[];
}

function getCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new RazorpayConfigurationError(
      "Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET."
    );
  }
  return { keyId, keySecret };
}

export function getRazorpayKeyId(): string {
  return getCredentials().keyId;
}

async function razorpayRequest<T>(
  path: string,
  init: RequestInit
): Promise<T> {
  const { keyId, keySecret } = getCredentials();
  const authorization = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  let response: Response;
  try {
    response = await fetch(`https://api.razorpay.com/v1/${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        Authorization: `Basic ${authorization}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });
  } catch (error: unknown) {
    console.error("Razorpay API request failed before receiving a response.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new Error("Unable to reach Razorpay. Please try again.");
  }

  if (!response.ok) {
    console.error("Razorpay API request was rejected.", {
      path,
      status: response.status,
    });
    throw new Error(`Razorpay request failed (${response.status}).`);
  }
  return (await response.json()) as T;
}

export async function createRazorpayOrder(input: {
  amountPaise: number;
  receipt: string;
  farmerId: string;
}): Promise<RazorpayOrder> {
  return razorpayRequest<RazorpayOrder>("orders", {
    method: "POST",
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: "INR",
      receipt: input.receipt,
      notes: { farmer_id: input.farmerId },
    }),
  });
}

export async function getRazorpayPayment(paymentId: string): Promise<RazorpayPayment> {
  return razorpayRequest<RazorpayPayment>(`payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
  });
}

export async function getRazorpayOrderPayments(
  orderId: string
): Promise<RazorpayOrderPayments> {
  return razorpayRequest<RazorpayOrderPayments>(
    `orders/${encodeURIComponent(orderId)}/payments`,
    { method: "GET" }
  );
}

export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  const { keySecret } = getCredentials();
  return verifyHmacSignature(`${orderId}|${paymentId}`, signature, keySecret);
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string
): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!secret) {
    throw new RazorpayConfigurationError(
      "Razorpay webhooks are not configured. Set RAZORPAY_WEBHOOK_SECRET."
    );
  }
  return verifyHmacSignature(rawBody, signature, secret);
}
