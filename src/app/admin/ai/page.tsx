"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bot, CheckCircle2, MessageSquareText, Users, XCircle } from "lucide-react";
import { AiConversation, AiRecommendation, AiSettings } from "@/types/ai";

export default function AdminAiPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [stats, setStats] = useState({
    activeUsers30Days: 0,
    usage30Days: 0,
    successful30Days: 0,
    unansweredPendingRecommendations: 0,
  });
  const [conversations, setConversations] = useState<
    Array<AiConversation & { farmerName: string }>
  >([]);
  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([]);
  const [commonQuestions, setCommonQuestions] = useState<
    Array<{ question: string; count: number }>
  >([]);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [instructions, setInstructions] = useState("");
  const [languages, setLanguages] = useState<string[]>(["en", "mr", "hi"]);
  const [responses, setResponses] = useState<Record<string, string>>({});

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/ai", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load AI insights.");
      setStats(data.stats);
      setConversations(data.conversations || []);
      setRecommendations(data.recommendations || []);
      setCommonQuestions(data.commonQuestions || []);
      setSettings(data.settings);
      setInstructions(data.settings?.additional_instructions || "");
      setLanguages(data.settings?.supported_languages || ["en", "mr", "hi"]);
    } catch (loadError: unknown) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load AI insights.");
    } finally {
      setLoading(false);
    }
  }

  const saveSettings = async () => {
    setError("");
    try {
      const response = await fetch("/api/admin/ai/settings", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructions, languages }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save settings.");
      setSettings(data.settings);
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save settings.");
    }
  };

  const review = async (
    recommendationId: string,
    status: "approved" | "rejected"
  ) => {
    setError("");
    try {
      const response = await fetch(
        `/api/admin/ai/recommendations/${encodeURIComponent(recommendationId)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status,
            response: responses[recommendationId] || "",
          }),
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to review recommendation.");
      await load();
    } catch (reviewError: unknown) {
      setError(reviewError instanceof Error ? reviewError.message : "Unable to review recommendation.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-b-2 border-emerald-700" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
          <Bot className="h-6 w-6" />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">AI</p>
          <h1 className="text-2xl font-black text-slate-900">AI Insights</h1>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Active farmers", stats.activeUsers30Days, Users],
          ["AI requests", stats.usage30Days, MessageSquareText],
          ["Successful responses", stats.successful30Days, CheckCircle2],
          ["Pending reviews", stats.unansweredPendingRecommendations, XCircle],
        ].map(([label, value, Icon]) => {
          const MetricIcon = Icon as typeof Users;
          return (
            <div key={String(label)} className="rounded-xl border border-stone-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500">{String(label)}</p>
                  <p className="mt-2 text-3xl font-black text-slate-900">{String(value)}</p>
                </div>
                <MetricIcon className="h-7 w-7 text-emerald-700" />
              </div>
            </div>
          );
        })}
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-lg font-black text-slate-900">Recent conversations</h2>
          <div className="mt-4 space-y-2">
            {conversations.length === 0 && (
              <p className="text-sm text-slate-500">No AI conversations yet.</p>
            )}
            {conversations.map((conversation) => (
              <Link
                key={conversation.id}
                href={`/admin/ai/${encodeURIComponent(conversation.id)}`}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-3 hover:border-emerald-300"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-800">
                    {conversation.farmerName}
                  </p>
                  <p className="truncate text-xs text-slate-500">{conversation.title}</p>
                </div>
                <span className="ml-3 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase text-slate-600">
                  {conversation.language}
                </span>
              </Link>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-lg font-black text-slate-900">Common questions</h2>
          <div className="mt-4 space-y-2">
            {commonQuestions.map((item) => (
              <div
                key={item.question}
                className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2"
              >
                <p className="line-clamp-2 text-xs text-slate-700">{item.question}</p>
                <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-800">
                  {item.count}
                </span>
              </div>
            ))}
            {commonQuestions.length === 0 && (
              <p className="text-sm text-slate-500">No questions recorded yet.</p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-lg font-black text-slate-900">Recommendations needing review</h2>
        <div className="mt-4 space-y-3">
          {recommendations.filter((item) => item.status === "pending").map((item) => (
            <article key={item.id} className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-amber-200 px-2 py-1 text-[10px] font-black uppercase text-amber-900">
                  {item.risk_level} risk
                </span>
                <span className="text-xs text-slate-500">
                  {new Date(item.created_at).toLocaleString("en-IN")}
                </span>
              </div>
              <p className="mt-3 line-clamp-4 text-sm text-slate-800">{item.recommendation}</p>
              <textarea
                value={responses[item.id] || ""}
                onChange={(event) =>
                  setResponses((current) => ({
                    ...current,
                    [item.id]: event.target.value,
                  }))
                }
                rows={3}
                placeholder="Corrected expert response..."
                className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => void review(item.id, "approved")}
                  className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => void review(item.id, "rejected")}
                  className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-bold text-white"
                >
                  Reject
                </button>
              </div>
            </article>
          ))}
          {recommendations.filter((item) => item.status === "pending").length === 0 && (
            <p className="text-sm text-slate-500">No recommendations are pending.</p>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="text-lg font-black text-slate-900">AI instructions</h2>
        {settings && (
          <p className="mt-1 text-xs text-slate-500">
            Updated {new Date(settings.updated_at).toLocaleString("en-IN")}
          </p>
        )}
        <textarea
          value={instructions}
          onChange={(event) => setInstructions(event.target.value)}
          rows={5}
          className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <div className="mt-3 flex flex-wrap gap-3">
          {(["en", "mr", "hi"] as const).map((language) => (
            <label key={language} className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={languages.includes(language)}
                onChange={(event) =>
                  setLanguages((current) =>
                    event.target.checked
                      ? [...new Set([...current, language])]
                      : current.filter((item) => item !== language)
                  )
                }
              />
              {language === "mr" ? "मराठी" : language === "hi" ? "हिन्दी" : "English"}
            </label>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void saveSettings()}
          className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white"
        >
          Save AI settings
        </button>
      </section>
    </div>
  );
}
