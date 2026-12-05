import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isFarmerRequest } from "@/lib/farmer-auth";
import { farmerSubscriptionAccessResponse } from "@/lib/subscription-auth";
import {
  AiStorageNotConfiguredError,
  getAiConsent,
  saveAiConsent,
} from "@/lib/ai-store";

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
    return NextResponse.json({
      success: true,
      consent: await getAiConsent(id),
    });
  } catch (error: unknown) {
    if (error instanceof AiStorageNotConfiguredError) {
      return NextResponse.json({ success: false, message: error.message, code: "AI_STORAGE_NOT_CONFIGURED" }, { status: 503 });
    }
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to read consent." },
      { status: 500 }
    );
  }
}

export async function POST(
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
    await saveAiConsent(id, "2026-11-27-v1");
    return NextResponse.json({ success: true, consentVersion: "2026-11-27-v1" });
  } catch (error: unknown) {
    if (error instanceof AiStorageNotConfiguredError) {
      return NextResponse.json({ success: false, message: error.message, code: "AI_STORAGE_NOT_CONFIGURED" }, { status: 503 });
    }
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to save consent." },
      { status: 500 }
    );
  }
}
