import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { createAiAuditLog, reviewAiRecommendation } from "@/lib/ai-store";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ recommendationId: string }> }
) {
  try {
    const { recommendationId } = await params;
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    const body = await request.json();
    if (body.status !== "approved" && body.status !== "rejected") {
      return NextResponse.json(
        { success: false, message: "Choose approved or rejected." },
        { status: 400 }
      );
    }
    const response =
      typeof body.response === "string" ? body.response.trim().slice(0, 4000) : "";
    const recommendation = await reviewAiRecommendation(
      recommendationId,
      body.status,
      db.admin.email,
      response
    );
    if (!recommendation) {
      return NextResponse.json(
        { success: false, message: "Recommendation was not found or already reviewed." },
        { status: 404 }
      );
    }
    await createAiAuditLog(
      db.admin.email,
      `recommendation.${body.status}`,
      recommendation.conversation_id,
      { recommendationId, response }
    );
    return NextResponse.json({ success: true, recommendation });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to review recommendation." },
      { status: 500 }
    );
  }
}
