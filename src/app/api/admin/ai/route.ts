import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  getAiSettings,
  listAiFarmerQuestions,
  listAiRecommendations,
  listAiUsage,
  listAllAiConversations,
} from "@/lib/ai-store";

export async function GET(request: Request) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();

    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 30);
    const [conversations, usage, questions, recommendations, settings] =
      await Promise.all([
        listAllAiConversations(),
        listAiUsage(since.toISOString()),
        listAiFarmerQuestions(),
        listAiRecommendations(),
        getAiSettings(),
      ]);

    const farmerNames = Object.fromEntries(
      db.farmers.map((farmer) => [farmer.id, farmer.name])
    );
    const uniqueUsers = new Set(usage.map((entry) => entry.farmer_id));
    const questionCounts = new Map<string, number>();
    for (const question of questions) {
      const normalized = question.content.trim().slice(0, 160).toLowerCase();
      if (normalized) {
        questionCounts.set(normalized, (questionCounts.get(normalized) || 0) + 1);
      }
    }
    const commonQuestions = [...questionCounts.entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 10)
      .map(([question, count]) => ({ question, count }));

    return NextResponse.json({
      success: true,
      stats: {
        activeUsers30Days: uniqueUsers.size,
        usage30Days: usage.length,
        successful30Days: usage.filter((entry) => entry.outcome === "success").length,
        unansweredPendingRecommendations: recommendations.filter(
          (entry) => entry.status === "pending"
        ).length,
      },
      conversations: conversations.map((conversation) => ({
        ...conversation,
        farmerName:
          farmerNames[conversation.farmer_id] ||
          `Farmer ${conversation.farmer_id}`,
      })),
      recommendations,
      commonQuestions,
      settings,
    });
  } catch (error: unknown) {
    console.error("GET admin AI data failed:", error);
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to load AI insights." },
      { status: 500 }
    );
  }
}
