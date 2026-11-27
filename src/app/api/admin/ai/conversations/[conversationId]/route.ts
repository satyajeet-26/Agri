import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  createAiAuditLog,
  getAiConversation,
  listAiMessages,
} from "@/lib/ai-store";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ conversationId: string }> }
) {
  try {
    const { conversationId } = await params;
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    const conversation = await getAiConversation(conversationId);
    if (!conversation) {
      return NextResponse.json(
        { success: false, message: "Conversation not found." },
        { status: 404 }
      );
    }
    const farmer = db.farmers.find((entry) => entry.id === conversation.farmer_id);
    await createAiAuditLog(
      db.admin.email,
      "conversation.reviewed",
      conversationId,
      { farmerId: conversation.farmer_id }
    );
    return NextResponse.json({
      success: true,
      conversation: {
        ...conversation,
        farmerName: farmer?.name || conversation.farmer_id,
        farmerVillage: farmer?.village || "",
      },
      messages: await listAiMessages(conversationId, 200),
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to review conversation." },
      { status: 500 }
    );
  }
}
