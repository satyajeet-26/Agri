import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isFarmerRequest } from "@/lib/farmer-auth";
import { farmerSubscriptionAccessResponse } from "@/lib/subscription-auth";
import {
  AiStorageNotConfiguredError,
  createAiConversation,
  listFarmerConversations,
} from "@/lib/ai-store";
import { isAiLanguage } from "@/lib/ai-store";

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
      conversations: await listFarmerConversations(id),
    });
  } catch (error: unknown) {
    if (error instanceof AiStorageNotConfiguredError) {
      return NextResponse.json({ success: false, message: error.message, code: "AI_STORAGE_NOT_CONFIGURED" }, { status: 503 });
    }
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to load conversations." },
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
    const body = await request.json();
    const language = isAiLanguage(body?.language) ? body.language : "en";
    const title =
      typeof body?.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 120)
        : "New conversation";
    return NextResponse.json({
      success: true,
      conversation: await createAiConversation(id, title, language),
    });
  } catch (error: unknown) {
    if (error instanceof AiStorageNotConfiguredError) {
      return NextResponse.json({ success: false, message: error.message, code: "AI_STORAGE_NOT_CONFIGURED" }, { status: 503 });
    }
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to start a conversation." },
      { status: 500 }
    );
  }
}
