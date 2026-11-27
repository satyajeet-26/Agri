import { getSupabaseConfig, supabaseRequest } from "@/lib/db";
import {
  AiConversation,
  AiLanguage,
  AiMessage,
  AiMessageRole,
  AiRecommendation,
  AiRecommendationStatus,
  AiRiskLevel,
  AiSettings,
} from "@/types/ai";

export class AiStorageNotConfiguredError extends Error {}

function getAiDatabaseConfig() {
  const config = getSupabaseConfig();
  if (!config) {
    throw new AiStorageNotConfiguredError(
      "AI conversation storage is not configured. Set SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY), then apply the AI SQL migration."
    );
  }
  return config;
}

async function aiDatabaseRequest(path: string, init?: RequestInit): Promise<Response> {
  const config = getAiDatabaseConfig();
  return supabaseRequest(config.url, config.serviceRoleKey, path, init);
}

async function readRows<T>(path: string): Promise<T[]> {
  const response = await aiDatabaseRequest(path);
  const value: unknown = await response.json();
  if (!Array.isArray(value)) {
    throw new Error("Supabase returned an invalid AI data response.");
  }
  return value as T[];
}

async function insertRow<T>(table: string, value: Record<string, unknown>): Promise<T> {
  const response = await aiDatabaseRequest(`${table}?select=*`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(value),
  });
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error("Supabase did not return the saved AI record.");
  }
  return rows[0] as T;
}

async function patchRows<T>(
  path: string,
  value: Record<string, unknown>
): Promise<T[]> {
  const response = await aiDatabaseRequest(path, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(value),
  });
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) {
    throw new Error("Supabase returned an invalid AI update response.");
  }
  return rows as T[];
}

function filter(field: string, value: string): string {
  return `${field}=eq.${encodeURIComponent(value)}`;
}

export async function ensureAiFarmerReference(farmerId: string): Promise<void> {
  await aiDatabaseRequest("ai_farmer_refs?on_conflict=farmer_id", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({ farmer_id: farmerId }),
  });
}

export async function getAiConsent(farmerId: string): Promise<{
  consentedAt: string | null;
  consentVersion: string | null;
}> {
  const query = new URLSearchParams({
    select: "consented_at,consent_version",
    farmer_id: `eq.${farmerId}`,
    limit: "1",
  });
  const rows = await readRows<{
    consented_at: string | null;
    consent_version: string | null;
  }>(`ai_farmer_refs?${query}`);
  return {
    consentedAt: rows[0]?.consented_at || null,
    consentVersion: rows[0]?.consent_version || null,
  };
}

export async function saveAiConsent(
  farmerId: string,
  version: string
): Promise<void> {
  await ensureAiFarmerReference(farmerId);
  const query = new URLSearchParams({ [filter("farmer_id", farmerId)]: "" });
  query.delete(filter("farmer_id", farmerId));
  query.set("farmer_id", `eq.${farmerId}`);
  const rows = await patchRows<unknown>(`ai_farmer_refs?${query}`, {
    consented_at: new Date().toISOString(),
    consent_version: version,
  });
  if (rows.length === 0) {
    throw new Error("Could not save AI data-sharing consent.");
  }
}

export async function createAiConversation(
  farmerId: string,
  title: string,
  language: AiLanguage
): Promise<AiConversation> {
  await ensureAiFarmerReference(farmerId);
  return insertRow<AiConversation>("ai_conversations", {
    farmer_id: farmerId,
    title,
    language,
  });
}

export async function listFarmerConversations(
  farmerId: string
): Promise<AiConversation[]> {
  const query = new URLSearchParams({
    select: "id,farmer_id,title,status,language,created_at,updated_at,last_message_at",
    farmer_id: `eq.${farmerId}`,
    order: "last_message_at.desc",
    limit: "50",
  });
  return readRows<AiConversation>(`ai_conversations?${query}`);
}

export async function listAllAiConversations(): Promise<AiConversation[]> {
  const query = new URLSearchParams({
    select: "id,farmer_id,title,status,language,created_at,updated_at,last_message_at",
    order: "last_message_at.desc",
    limit: "200",
  });
  return readRows<AiConversation>(`ai_conversations?${query}`);
}

export async function getAiConversation(
  conversationId: string,
  farmerId?: string
): Promise<AiConversation | null> {
  const query = new URLSearchParams({
    select: "id,farmer_id,title,status,language,created_at,updated_at,last_message_at",
    id: `eq.${conversationId}`,
    limit: "1",
  });
  if (farmerId) query.set("farmer_id", `eq.${farmerId}`);
  const rows = await readRows<AiConversation>(`ai_conversations?${query}`);
  return rows[0] || null;
}

export async function updateAiConversation(
  conversationId: string,
  farmerId: string,
  update: Partial<Pick<AiConversation, "title" | "language" | "status">>
): Promise<void> {
  const query = new URLSearchParams({
    id: `eq.${conversationId}`,
    farmer_id: `eq.${farmerId}`,
  });
  const rows = await patchRows<AiConversation>(`ai_conversations?${query}`, {
    ...update,
    updated_at: new Date().toISOString(),
  });
  if (rows.length === 0) {
    throw new Error("Conversation was not found or is no longer available.");
  }
}

export async function deleteAiConversation(
  conversationId: string,
  farmerId: string
): Promise<void> {
  const query = new URLSearchParams({
    id: `eq.${conversationId}`,
    farmer_id: `eq.${farmerId}`,
  });
  await aiDatabaseRequest(`ai_conversations?${query}`, {
    method: "DELETE",
  });
}

export async function listAiMessages(
  conversationId: string,
  limit = 40
): Promise<AiMessage[]> {
  const query = new URLSearchParams({
    select: "id,conversation_id,role,content,metadata,created_at",
    conversation_id: `eq.${conversationId}`,
    order: "created_at.asc",
    limit: String(limit),
  });
  return readRows<AiMessage>(`ai_messages?${query}`);
}

export async function createAiMessage(
  conversationId: string,
  role: AiMessageRole,
  content: string,
  metadata: Record<string, unknown> = {}
): Promise<AiMessage> {
  const message = await insertRow<AiMessage>("ai_messages", {
    conversation_id: conversationId,
    role,
    content,
    metadata,
  });
  const query = new URLSearchParams({ id: `eq.${conversationId}` });
  await patchRows<AiConversation>(`ai_conversations?${query}`, {
    updated_at: message.created_at,
    last_message_at: message.created_at,
  });
  return message;
}

export async function createAiUsageLog(value: {
  farmerId: string;
  conversationId?: string;
  provider: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  outcome: "success" | "error" | "blocked";
}): Promise<void> {
  await insertRow("ai_usage_logs", {
    farmer_id: value.farmerId,
    conversation_id: value.conversationId || null,
    provider: value.provider,
    model: value.model,
    input_tokens: value.inputTokens || 0,
    output_tokens: value.outputTokens || 0,
    outcome: value.outcome,
  });
}

export async function listAiRecommendations(
  status?: AiRecommendationStatus
): Promise<AiRecommendation[]> {
  const query = new URLSearchParams({
    select: "id,farmer_id,conversation_id,assistant_message_id,plot_id,risk_level,recommendation,status,admin_response,reviewed_by,reviewed_at,created_at",
    order: "created_at.desc",
    limit: "200",
  });
  if (status) query.set("status", `eq.${status}`);
  return readRows<AiRecommendation>(`ai_recommendations?${query}`);
}

export async function createAiRecommendation(value: {
  farmerId: string;
  conversationId: string;
  assistantMessageId?: string;
  plotId?: string;
  riskLevel: AiRiskLevel;
  recommendation: string;
}): Promise<AiRecommendation> {
  return insertRow<AiRecommendation>("ai_recommendations", {
    farmer_id: value.farmerId,
    conversation_id: value.conversationId,
    assistant_message_id: value.assistantMessageId || null,
    plot_id: value.plotId || null,
    risk_level: value.riskLevel,
    recommendation: value.recommendation,
  });
}

export async function reviewAiRecommendation(
  recommendationId: string,
  status: Extract<AiRecommendationStatus, "approved" | "rejected">,
  adminEmail: string,
  response: string
): Promise<AiRecommendation | null> {
  const query = new URLSearchParams({
    id: `eq.${recommendationId}`,
    status: "eq.pending",
  });
  const rows = await patchRows<AiRecommendation>(`ai_recommendations?${query}`, {
    status,
    admin_response: response,
    reviewed_by: adminEmail,
    reviewed_at: new Date().toISOString(),
  });
  return rows[0] || null;
}

export async function getAiSettings(): Promise<AiSettings | null> {
  const rows = await readRows<AiSettings>(
    "ai_settings?id=eq.1&select=id,additional_instructions,supported_languages,updated_by,updated_at&limit=1"
  );
  return rows[0] || null;
}

export async function saveAiSettings(
  instructions: string,
  languages: AiLanguage[],
  adminEmail: string
): Promise<AiSettings> {
  const query = new URLSearchParams({ id: "eq.1" });
  const rows = await patchRows<AiSettings>(`ai_settings?${query}`, {
    additional_instructions: instructions,
    supported_languages: languages,
    updated_by: adminEmail,
    updated_at: new Date().toISOString(),
  });
  if (!rows[0]) throw new Error("AI settings row is missing; apply the AI SQL migration.");
  return rows[0];
}

export async function createAiAuditLog(
  adminEmail: string,
  action: string,
  conversationId?: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  await insertRow("ai_audit_logs", {
    admin_email: adminEmail,
    conversation_id: conversationId || null,
    action,
    details,
  });
}

export async function listAiUsage(since: string): Promise<Array<{
  farmer_id: string;
  outcome: "success" | "error" | "blocked";
  created_at: string;
}>> {
  const query = new URLSearchParams({
    select: "farmer_id,outcome,created_at",
    created_at: `gte.${since}`,
    order: "created_at.desc",
    limit: "5000",
  });
  return readRows(`ai_usage_logs?${query}`);
}

export async function listAiFarmerQuestions(): Promise<AiMessage[]> {
  const query = new URLSearchParams({
    select: "id,conversation_id,role,content,metadata,created_at",
    role: "eq.farmer",
    order: "created_at.desc",
    limit: "1000",
  });
  return readRows<AiMessage>(`ai_messages?${query}`);
}

export async function logAiMessageUsage(
  conversationId: string,
  farmerId: string,
  provider: string,
  model: string,
  inputTokens: number,
  outputTokens: number,
  outcome: "success" | "error"
): Promise<void> {
  await createAiUsageLog({
    conversationId,
    farmerId,
    provider,
    model,
    inputTokens,
    outputTokens,
    outcome,
  });
}

export function isAiLanguage(value: unknown): value is AiLanguage {
  return value === "en" || value === "mr" || value === "hi";
}

export function validAiSettingsLanguages(value: unknown): value is AiLanguage[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(isAiLanguage) &&
    new Set(value).size === value.length
  );
}
