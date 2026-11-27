"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AiConversation, AiMessage } from "@/types/ai";

export default function AdminAiConversationPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const [conversationId, setConversationId] = useState("");
  const [conversation, setConversation] =
    useState<(AiConversation & { farmerName: string; farmerVillage: string }) | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void params.then((value) => setConversationId(value.conversationId));
  }, [params]);

  useEffect(() => {
    if (!conversationId) return;
    const loadConversation = async () => {
      setLoading(true);
      try {
        const response = await fetch(
          `/api/admin/ai/conversations/${encodeURIComponent(conversationId)}`,
          { credentials: "same-origin", cache: "no-store" }
        );
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Unable to load conversation.");
        setConversation(data.conversation);
        setMessages(data.messages || []);
      } catch (loadError: unknown) {
        setError(loadError instanceof Error ? loadError.message : "Unable to load conversation.");
      } finally {
        setLoading(false);
      }
    };
    void loadConversation();
  }, [conversationId]);

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-b-2 border-emerald-700" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Link href="/admin/ai" className="inline-flex items-center gap-2 text-sm font-bold text-emerald-800">
        <ArrowLeft className="h-4 w-4" />
        Back to AI Insights
      </Link>
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {conversation && (
        <div className="rounded-xl border border-stone-200 bg-white p-5">
          <h1 className="text-xl font-black text-slate-900">{conversation.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {conversation.farmerName}
            {conversation.farmerVillage ? ` · ${conversation.farmerVillage}` : ""}
          </p>
        </div>
      )}
      <div className="rounded-xl border border-stone-200 bg-white p-4">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`mb-3 flex ${message.role === "farmer" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm ${
                message.role === "farmer"
                  ? "bg-emerald-700 text-white"
                  : message.role === "admin"
                    ? "bg-amber-100 text-amber-950"
                    : "bg-slate-100 text-slate-900"
              }`}
            >
              {message.content}
            </div>
          </div>
        ))}
        {messages.length === 0 && (
          <p className="text-sm text-slate-500">No messages in this conversation.</p>
        )}
      </div>
    </div>
  );
}
