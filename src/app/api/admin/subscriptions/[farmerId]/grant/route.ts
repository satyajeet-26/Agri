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
    const reason =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>).reason
        : null;
    if (typeof reason !== "string" || reason.trim().length < 10 || reason.length > 500) {
      return NextResponse.json(
        { success: false, message: "Enter an audit reason between 10 and 500 characters." },
        { status: 400 }
      );
    }
    await ensureSubscriptionFarmerReferences([farmerId]);
    const result = await grantFarmerSubscription({
      farmerId,
      adminEmail: db.admin.email,
      reason: reason.trim(),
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
