import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getFarmerSession } from "@/lib/farmer-auth";
import { Farmer } from "@/types";
import { FarmerSubscription, getFarmerSubscription } from "@/lib/subscription-store";

export async function getAuthenticatedFarmer(request: Request): Promise<{
  farmer: Farmer;
  subscription: FarmerSubscription | null;
  support: { mobile: string; whatsapp: string; email: string };
} | null> {
  const db = await getDb();
  const session = getFarmerSession(request, db);
  if (!session) return null;
  const farmer = db.farmers.find(
    (candidate) => candidate.id === session.farmerId && candidate.isActive
  );
  if (!farmer) return null;
  return {
    farmer,
    subscription: await getFarmerSubscription(farmer.id),
    support: {
      mobile: db.shop.mobile || "",
      whatsapp: db.shop.whatsapp || "",
      email: db.shop.email || "",
    },
  };
}

export function isSubscriptionActive(
  subscription: FarmerSubscription | null,
  now = Date.now()
): boolean {
  return Boolean(
    subscription &&
      subscription.status === "active" &&
      Date.parse(subscription.expiry_date) > now
  );
}

export async function farmerSubscriptionAccessResponse(
  farmerId: string
): Promise<NextResponse | null> {
  const subscription = await getFarmerSubscription(farmerId);
  if (isSubscriptionActive(subscription)) return null;
  return NextResponse.json(
    {
      success: false,
      code: "SUBSCRIPTION_REQUIRED",
      message: "An active annual subscription is required to use farmer features.",
    },
    { status: 402, headers: { "Cache-Control": "no-store" } }
  );
}

export function subscriptionStorageErrorResponse(error: unknown): NextResponse {
  console.error("Subscription storage request failed.", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorMessage: error instanceof Error ? error.message : "Unknown error",
  });
  return NextResponse.json(
    {
      success: false,
      code: "SUBSCRIPTION_STORAGE_UNAVAILABLE",
      message:
        "Subscription service is temporarily unavailable. Please contact the administrator.",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}
