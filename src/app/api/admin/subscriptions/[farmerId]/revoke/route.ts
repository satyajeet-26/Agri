import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  getFarmerSubscription,
  getLatestFarmerSubscriptionGrant,
  revokeFarmerSubscription,
  SubscriptionStorageNotConfiguredError,
} from "@/lib/subscription-store";
import {
  isSubscriptionActive,
  subscriptionStorageErrorResponse,
} from "@/lib/subscription-auth";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ farmerId: string }> }
) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    const { farmerId } = await params;
    if (!db.farmers.some((farmer) => farmer.id === farmerId)) {
      return NextResponse.json({ success: false, message: "Farmer not found." }, { status: 404 });
    }

    const [subscription, latestGrant] = await Promise.all([
      getFarmerSubscription(farmerId),
      getLatestFarmerSubscriptionGrant(farmerId),
    ]);
    const canRevoke =
      isSubscriptionActive(subscription) &&
      Boolean(
        latestGrant &&
          subscription &&
          Date.parse(latestGrant.new_expiry_date) ===
            Date.parse(subscription.expiry_date)
      );

    return NextResponse.json(
      {
        success: true,
        canRevoke,
        expiryDate: subscription?.expiry_date || null,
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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ farmerId: string }> }
) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    const { farmerId } = await params;
    if (!db.farmers.some((farmer) => farmer.id === farmerId)) {
      return NextResponse.json({ success: false, message: "Farmer not found." }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, message: "A valid JSON request is required." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: "A valid request is required." }, { status: 400 });
    }

    const suppliedReason = (body as Record<string, unknown>).reason;
    if (
      suppliedReason !== undefined &&
      (typeof suppliedReason !== "string" || suppliedReason.trim().length > 500)
    ) {
      return NextResponse.json(
        { success: false, message: "Enter an audit reason of at most 500 characters." },
        { status: 400 }
      );
    }
    const trimmedReason =
      typeof suppliedReason === "string" ? suppliedReason.trim() : "";
    const reason = trimmedReason
      ? trimmedReason.length < 10
        ? `Admin note: ${trimmedReason}`
        : trimmedReason
      : "Free subscription access stopped by administrator.";

    const result = await revokeFarmerSubscription({
      farmerId,
      adminEmail: db.admin.email,
      reason,
    });
    if (!result.revoked) {
      return NextResponse.json(
        {
          success: false,
          message: "There is no active administrator-granted access to stop. Paid access is not affected.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true, ...result });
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
