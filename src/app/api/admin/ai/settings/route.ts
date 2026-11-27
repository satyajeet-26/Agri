import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import {
  createAiAuditLog,
  getAiSettings,
  saveAiSettings,
  validAiSettingsLanguages,
} from "@/lib/ai-store";

export async function GET(request: Request) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    return NextResponse.json({ success: true, settings: await getAiSettings() });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to load AI settings." },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const db = await getDb();
    if (!isAdminRequest(request, db)) return unauthorizedAdminResponse();
    const body = await request.json();
    if (
      typeof body.instructions !== "string" ||
      body.instructions.length > 4000 ||
      !validAiSettingsLanguages(body.languages)
    ) {
      return NextResponse.json(
        { success: false, message: "Provide valid instructions and supported languages." },
        { status: 400 }
      );
    }
    const settings = await saveAiSettings(
      body.instructions,
      body.languages,
      db.admin.email
    );
    await createAiAuditLog(db.admin.email, "settings.updated", undefined, {
      supportedLanguages: body.languages,
    });
    return NextResponse.json({ success: true, settings });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : "Unable to save AI settings." },
      { status: 500 }
    );
  }
}
