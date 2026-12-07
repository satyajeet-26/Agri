import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  listFarmerSubscriptionGrantReferences,
  listFarmerSubscriptions,
  SubscriptionStorageNotConfiguredError,
} from "@/lib/subscription-store";
import {
  isSubscriptionActive,
  subscriptionStorageErrorResponse,
} from "@/lib/subscription-auth";

export async function GET(request: Request) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();

    const [subscriptions, grants] = await Promise.all([
      listFarmerSubscriptions(),
      listFarmerSubscriptionGrantReferences(),
    ]);
    const latestGrantByFarmer = new Map<string, string>();
    for (const grant of grants) {
      if (!latestGrantByFarmer.has(grant.farmer_id)) {
        latestGrantByFarmer.set(grant.farmer_id, grant.new_expiry_date);
      }
    }

    const farmerIds = subscriptions
      .filter(
        (subscription) =>
          isSubscriptionActive(subscription) &&
          latestGrantByFarmer.get(subscription.farmer_id) ===
            subscription.expiry_date
      )
      .map((subscription) => subscription.farmer_id)
      .filter((farmerId) => db.farmers.some((farmer) => farmer.id === farmerId));

    return NextResponse.json(
      { success: true, farmerIds },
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
