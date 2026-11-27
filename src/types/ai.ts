export type AiLanguage = "en" | "mr" | "hi";
export type AiConversationStatus = "open" | "resolved";
export type AiMessageRole = "farmer" | "assistant" | "admin";
export type AiRecommendationStatus = "pending" | "approved" | "rejected";
export type AiRiskLevel = "low" | "medium" | "high";

export interface AiConversation {
  id: string;
  farmer_id: string;
  title: string;
  status: AiConversationStatus;
  language: AiLanguage;
  created_at: string;
  updated_at: string;
  last_message_at: string;
}

export interface AiMessage {
  id: string;
  conversation_id: string;
  role: AiMessageRole;
  content: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AiRecommendation {
  id: string;
  farmer_id: string;
  conversation_id: string;
  assistant_message_id: string | null;
  plot_id: string | null;
  risk_level: AiRiskLevel;
  recommendation: string;
  status: AiRecommendationStatus;
  admin_response: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface AiSettings {
  id: number;
  additional_instructions: string;
  supported_languages: AiLanguage[];
  updated_by: string | null;
  updated_at: string;
}

export interface FarmerAiContext {
  generatedAt: string;
  farmer: {
    id: string;
    name: string;
    village: string;
    taluka: string;
    district: string;
    state: string;
  };
  plots: Array<{
    id: string;
    name: string;
    cropName: string;
    sowingDate: string;
    area: string;
    currentCropDay: number;
    releasedDays: number;
    scheduleStatus: "NOT_RELEASED" | "ACTIVE" | "COMPLETED";
    pendingSprays: Array<Record<string, unknown>>;
    pendingFertilizers: Array<Record<string, unknown>>;
    completedSprays: Array<Record<string, unknown>>;
    completedFertilizers: Array<Record<string, unknown>>;
  }>;
  diary: {
    recentEntries: Array<Record<string, unknown>>;
    totalExpense: number;
    recentExpense: number;
  };
  marketRates: Array<Record<string, unknown>>;
  weather: Record<string, unknown> | null;
  unavailable: string[];
}
