import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isFarmerRequest } from "@/lib/farmer-auth";
import { farmerSubscriptionAccessResponse } from "@/lib/subscription-auth";
import { buildFarmerAiContext } from "@/lib/ai-context";
import { buildAiSystemPrompt, detectRecommendationRisk } from "@/lib/ai-prompt";
import { generateAiAnswer, AiProviderNotConfiguredError } from "@/lib/ai-provider";
import {
  AiStorageNotConfiguredError,
  createAiMessage,
  createAiRecommendation,
  createAiUsageLog,
  getAiConsent,
  getAiConversation,
  getAiSettings,
  listAiMessages,
  logAiMessageUsage,
  updateAiConversation,
} from "@/lib/ai-store";

function isValidImageDataUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match =
    /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0 || bytes.length > 1024 * 1024) return false;
  if (match[1] === "jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (match[1] === "png") {
    return (
      bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      )
    );
  }
  return (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  );
}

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
      messages: await listAiMessages(conversationId, 100),
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to load messages." },
      { status: 500 }
    );
  }
}

export async function POST(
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
    const farmer = db.farmers.find((entry) => entry.id === id);
    if (!farmer || !farmer.isActive) {
      return NextResponse.json(
        { success: false, message: "Active farmer account not found." },
        { status: 404 }
      );
    }
    const consent = await getAiConsent(id);
    if (!consent.consentedAt) {
      return NextResponse.json(
        {
          success: false,
          message: "Please accept the AI data-sharing consent before asking questions.",
          code: "AI_CONSENT_REQUIRED",
        },
        { status: 403 }
      );
    }
    const conversation = await getAiConversation(conversationId, id);
    if (!conversation) {
      return NextResponse.json(
        { success: false, message: "Conversation not found." },
        { status: 404 }
      );
    }

    const body = await request.json();
    const content =
      typeof body?.message === "string" ? body.message.trim() : "";
    if (!content && !body?.imageDataUrl) {
      return NextResponse.json(
        { success: false, message: "Enter a question or upload a crop photo." },
        { status: 400 }
      );
    }
    if (content.length > 4000) {
      return NextResponse.json(
        { success: false, message: "The question must be 4,000 characters or fewer." },
        { status: 400 }
      );
    }
    if (body?.imageDataUrl && !isValidImageDataUrl(body.imageDataUrl)) {
      return NextResponse.json(
        { success: false, message: "Upload a JPG, PNG, or WebP image smaller than 1 MB." },
        { status: 400 }
      );
    }

    const farmerMessage = await createAiMessage(
      conversationId,
      "farmer",
      content || "[Crop image uploaded]",
      {
        hasImage: Boolean(body.imageDataUrl),
        language: conversation.language,
      }
    );

    const context = await buildFarmerAiContext(id);
    const settings = await getAiSettings();
    const previousMessages = await listAiMessages(conversationId, 24);
    const recentProviderMessages = previousMessages
      .filter((message) => message.id !== farmerMessage.id)
      .map((message) => ({
        role:
          message.role === "farmer"
            ? ("user" as const)
            : message.role === "assistant"
              ? ("assistant" as const)
              : ("assistant" as const),
        content: message.content,
      }));

    const userContent: Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    > = [
      {
        type: "text",
        text:
          content ||
          "Please examine this crop photo. Describe only possible visible symptoms and ask relevant follow-up questions.",
      },
    ];
    if (body?.imageDataUrl) {
      userContent.push({
        type: "image_url",
        image_url: { url: body.imageDataUrl },
      });
    }

    let answer: string;
    let inputTokens = 0;
    let outputTokens = 0;
    try {
      const providerResult = await generateAiAnswer([
        {
          role: "system",
          content: buildAiSystemPrompt(
            context,
            conversation.language,
            settings?.additional_instructions || ""
          ),
        },
        ...recentProviderMessages,
        { role: "user", content: userContent },
      ]);
      answer = providerResult.content;
      inputTokens = providerResult.usage.inputTokens;
      outputTokens = providerResult.usage.outputTokens;
    } catch (error: unknown) {
      await createAiUsageLog({
        farmerId: id,
        conversationId,
        provider: process.env.AI_API_BASE_URL || "ai",
        model: process.env.AI_MODEL || "configured-model",
        outcome: "error",
      });
      if (error instanceof AiProviderNotConfiguredError) {
        return NextResponse.json(
          { success: false, message: error.message, code: "AI_PROVIDER_NOT_CONFIGURED" },
          { status: 503 }
        );
      }
      throw error;
    }

    const assistantMessage = await createAiMessage(
      conversationId,
      "assistant",
      answer,
      {
        provider: "server",
        model: process.env.AI_MODEL || "configured-model",
        inputTokens,
        outputTokens,
        hasImageInput: Boolean(body.imageDataUrl),
      }
    );

    const risk = detectRecommendationRisk(content, answer);
    if (risk && risk !== "low") {
      await createAiRecommendation({
        farmerId: id,
        conversationId,
        assistantMessageId: assistantMessage.id,
        plotId:
          typeof body?.plotId === "string" &&
          context.plots.some((plot) => plot.id === body.plotId)
            ? body.plotId
            : null,
        riskLevel: risk,
        recommendation: answer.slice(0, 4000),
      });
    }

    await logAiMessageUsage(
      conversationId,
      id,
      process.env.AI_API_BASE_URL || "ai",
      process.env.AI_MODEL || "configured-model",
      inputTokens,
      outputTokens,
      "success"
    );

    if (conversation.title === "New conversation" && content) {
      await updateAiConversation(conversationId, id, {
        title: content.slice(0, 60),
      });
    }

    return NextResponse.json({
      success: true,
      message: assistantMessage,
      riskLevel: risk,
    });
  } catch (error: unknown) {
    if (error instanceof AiStorageNotConfiguredError) {
      return NextResponse.json(
        { success: false, message: error.message, code: "AI_STORAGE_NOT_CONFIGURED" },
        { status: 503 }
      );
    }
    console.error("POST AI message failed:", error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "The AI assistant could not answer right now.",
      },
      { status: 502 }
    );
  }
}
