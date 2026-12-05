import { NextResponse } from "next/server";
import { getAuthenticatedFarmer, subscriptionStorageErrorResponse } from "@/lib/subscription-auth";
import { listSubscriptionPayments } from "@/lib/subscription-store";

export async function GET(request: Request) {
  try {
    const authenticated = await getAuthenticatedFarmer(request);
    if (!authenticated) {
      return NextResponse.json(
        { success: false, message: "Farmer authentication is required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }
    const payments = await listSubscriptionPayments(authenticated.farmer.id);
    return NextResponse.json(
      {
        success: true,
        payments: payments.map((payment) => ({
          amount: Number(payment.amount),
          currency: payment.currency,
          status: payment.payment_status,
          createdAt: payment.created_at,
          capturedAt: payment.captured_at,
          failureReason: payment.failure_reason,
          attempts: (payment.attempts || []).map((attempt) => ({
            status: attempt.payment_status,
            createdAt: attempt.created_at,
            capturedAt: attempt.captured_at,
            failureReason: attempt.failure_reason,
          })),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    return subscriptionStorageErrorResponse(error);
  }
}
