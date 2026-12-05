import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isFarmerRequest } from "@/lib/farmer-auth";
import { farmerSubscriptionAccessResponse } from "@/lib/subscription-auth";
import {
  AiStorageNotConfiguredError,
  deleteAiConversation,
  getAiConversation,
  isAiLanguage,
  listAiMessages,
  updateAiConversation,
} from "@/lib/ai-store";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; conversationId: string }> }
) {
  try {
    const { id, conversationId } = await params;
    const db = await getDb();
    if (!isFarmerRequest(request, id, db)) {
      return NextResponse.json(
        { success: false, message: "Farmer authentication is required." },
        { status: 401 }
      );
    }
    const subscriptionResponse = await farmerSubscriptionAccessResponse(id);
    if (subscriptionResponse) return subscriptionResponse;
    const conversation = await getAiConversation(conversationId, id);
    if (!conversation) {
      return NextResponse.json(
        { success: false, message: "Conversation not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({
      success: true,
      conversation,
      messages: await listAiMessages(conversationId, 100),
    });
  } catch (error: unknown) {
    if (error instanceof AiStorageNotConfiguredError) {
      return NextResponse.json({ success: false, message: error.message, code: "AI_STORAGE_NOT_CONFIGURED" }, { status: 503 });
    }
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to load the conversation." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; conversationId: string }> }
) {
  try {
    const { id, conversationId } = await params;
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
    await updateAiConversation(conversationId, id, {
      ...(body?.status === "open" || body?.status === "resolved"
        ? { status: body.status }
        : {}),
      ...(body?.title && typeof body.title === "string"
        ? { title: body.title.trim().slice(0, 120) }
        : {}),
      ...(isAiLanguage(body?.language) ? { language: body.language } : {}),
    });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to update the conversation." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; conversationId: string }> }
) {
  try {
    const { id, conversationId } = await params;
    const db = await getDb();
    if (!isFarmerRequest(request, id, db)) {
      return NextResponse.json(
        { success: false, message: "Farmer authentication is required." },
        { status: 401 }
      );
    }
    const subscriptionResponse = await farmerSubscriptionAccessResponse(id);
    if (subscriptionResponse) return subscriptionResponse;
    await deleteAiConversation(conversationId, id);
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to clear the conversation." },
      { status: 500 }
    );
  }
}
