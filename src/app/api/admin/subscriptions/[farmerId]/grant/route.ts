import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  ensureSubscriptionFarmerReferences,
  grantFarmerSubscription,
  SubscriptionStorageNotConfiguredError,
} from "@/lib/subscription-store";
import { subscriptionStorageErrorResponse } from "@/lib/subscription-auth";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ farmerId: string }> }
) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    const { farmerId } = await params;
    const farmer = db.farmers.find((candidate) => candidate.id === farmerId);
    if (!farmer) {
      return NextResponse.json({ success: false, message: "Farmer not found." }, { status: 404 });
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false, message: "A valid JSON request is required." }, { status: 400 });
    }
    const requestBody =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : null;
    const requestedReason = requestBody?.reason;
    const requestedDuration = requestBody?.durationMonths;
    const isCustomDurationGrant = requestedDuration !== undefined;
    const durationMonths = requestedDuration === undefined ? 12 : requestedDuration;
    if (
      (requestedReason !== undefined && typeof requestedReason !== "string") ||
      (typeof requestedReason === "string" && requestedReason.trim().length > 500) ||
      (!isCustomDurationGrant &&
        (typeof requestedReason !== "string" || requestedReason.trim().length < 10))
    ) {
      return NextResponse.json(
        {
          success: false,
          message: isCustomDurationGrant
            ? "Enter an audit reason of at most 500 characters."
            : "Enter an audit reason between 10 and 500 characters.",
        },
        { status: 400 }
      );
    }
    if (
      typeof durationMonths !== "number" ||
      !Number.isInteger(durationMonths) ||
      durationMonths < 1 ||
      durationMonths > 120
    ) {
      return NextResponse.json(
        { success: false, message: "Choose a whole-number duration from 1 to 120 months." },
        { status: 400 }
      );
    }
    const trimmedReason =
      typeof requestedReason === "string" ? requestedReason.trim() : "";
    const auditReason = trimmedReason
      ? trimmedReason.length < 10
        ? `Admin note: ${trimmedReason}`
        : trimmedReason
      : "Free access granted by administrator.";
    await ensureSubscriptionFarmerReferences([farmerId]);
    const result = await grantFarmerSubscription({
      farmerId,
      adminEmail: db.admin.email,
      reason: auditReason,
      durationMonths,
    });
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
