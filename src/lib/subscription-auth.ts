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
      message: "An active subscription is required to use farmer features.",
    },
    { status: 402, headers: { "Cache-Control": "no-store" } }
  );
}

export function subscriptionStorageErrorResponse(error: unknown): NextResponse {
  const errorMessage = error instanceof Error ? error.message : "Unknown error";
  const statusMatch = errorMessage.match(/Supabase database request failed \((\d{3})\)\./);
  const status = statusMatch?.[1];
  const missingAppConfiguration =
    errorMessage.includes("Missing Supabase environment variable") ||
    errorMessage.includes("Supabase is required in Vercel");
  const message = missingAppConfiguration
    ? "This Vercel deployment is missing SUPABASE_URL or its server-side key. Add the variables to the deployment environment and redeploy."
    : status === "404"
      ? "Subscription tables or functions are missing. Apply all farmer-subscription migrations to the Supabase project configured for this app."
      : status === "401" || status === "403"
        ? "Supabase rejected the subscription storage credentials. Check the server-side Supabase key and table permissions."
        : "Subscription service is temporarily unavailable. Please contact the administrator.";

  console.error("Subscription storage request failed.", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    errorMessage,
  });
  return NextResponse.json(
    {
      success: false,
      code: "SUBSCRIPTION_STORAGE_UNAVAILABLE",
      message,
    },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}
