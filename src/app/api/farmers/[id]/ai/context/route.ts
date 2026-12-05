import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isFarmerRequest } from "@/lib/farmer-auth";
import { farmerSubscriptionAccessResponse } from "@/lib/subscription-auth";
import { buildFarmerAiContext } from "@/lib/ai-context";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const db = await getDb();
    if (!isFarmerRequest(request, id, db)) {
      return NextResponse.json(
        { success: false, message: "Farmer authentication is required." },
        { status: 401 }
      );
    }
    const subscriptionResponse = await farmerSubscriptionAccessResponse(id);
    if (subscriptionResponse) return subscriptionResponse;
    const farmer = db.farmers.find((entry) => entry.id === id);
    if (!farmer || !farmer.isActive) {
      return NextResponse.json(
        { success: false, message: "Active farmer account not found." },
        { status: 404 }
      );
    }
    const context = await buildFarmerAiContext(id);
    return NextResponse.json({ success: true, context });
  } catch (error: unknown) {
    console.error("GET AI farmer context failed:", error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Unable to build the farming assistant context.",
      },
      { status: 500 }
    );
  }
}
