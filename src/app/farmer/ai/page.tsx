"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Bot, ImagePlus, Mic, Plus, Send, Trash2 } from "lucide-react";
import { AiConversation, AiLanguage, AiMessage, FarmerAiContext } from "@/types/ai";

type SpeechRecognitionWindow = Window &
  typeof globalThis & {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      onresult: ((event: {
        results: ArrayLike<{ 0: { transcript: string } }>;
      }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      onresult: ((event: {
        results: ArrayLike<{ 0: { transcript: string } }>;
      }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
  };

const suggestedQuestions: Record<AiLanguage, string[]> = {
  en: [
    "What work should I do on my farm today?",
    "When is my next spray scheduled?",
    "Which fertilizer was applied previously?",
    "Why are my crop leaves turning yellow?",
  ],
  mr: [
    "आज माझ्या शेतात कोणते काम करावे?",
    "माझे पुढचे फवारणीचे नियोजन कधी आहे?",
    "आधी कोणते खत दिले होते?",
    "माझ्या पिकाची पाने पिवळी का होत आहेत?",
  ],
  hi: [
    "आज मेरे खेत में क्या काम करना चाहिए?",
    "मेरे अगले स्प्रे का समय कब है?",
    "पहले कौन सा खाद उपयोग किया गया था?",
    "मेरी फसल की पत्तियां पीली क्यों हो रही हैं?",
  ],
};

export default function FarmerAiPage() {
  const router = useRouter();
  const [farmerId] = useState(() => {
    if (typeof window === "undefined") return "";
    const stored = window.localStorage.getItem("agri_user");
    if (!stored) return "";
    try {
      const user = JSON.parse(stored) as { id?: string; role?: string };
      return user.role === "FARMER" && user.id ? user.id : "";
    } catch {
      return "";
    }
  });
  const [language, setLanguage] = useState<AiLanguage>("en");
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [conversation, setConversation] = useState<AiConversation | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [context, setContext] = useState<FarmerAiContext | null>(null);
  const [message, setMessage] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [consented, setConsented] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, sending]);

  useEffect(() => {
    const stored = localStorage.getItem("agri_user");
    if (!stored) {
      router.replace("/login");
      return;
    }
    try {
      const user = JSON.parse(stored) as { id?: string; role?: string };
      if (user.role !== "FARMER" || !user.id) {
        router.replace("/login");
        return;
      }
    } catch {
      localStorage.removeItem("agri_user");
      router.replace("/login");
    }
  }, [router]);

  useEffect(() => {
    if (!farmerId) return;

    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [consentResponse, conversationResponse, contextResponse] =
          await Promise.all([
            fetch(`/api/farmers/${encodeURIComponent(farmerId)}/ai/consent`, {
              credentials: "same-origin",
            }),
            fetch(
              `/api/farmers/${encodeURIComponent(farmerId)}/ai/conversations`,
              { credentials: "same-origin" }
            ),
            fetch(`/api/farmers/${encodeURIComponent(farmerId)}/ai/context`, {
              credentials: "same-origin",
            }),
          ]);
        const [consent, conversationData, contextData] = await Promise.all([
          consentResponse.json(),
          conversationResponse.json(),
          contextResponse.json(),
        ]);
        setConsented(
          consentResponse.ok &&
            Boolean(consent.consent?.consentedAt)
        );
        setConversations(
          conversationResponse.ok ? conversationData.conversations || [] : []
        );
        if (contextResponse.ok) setContext(contextData.context);
        const latest = conversationResponse.ok
          ? (conversationData.conversations || [])[0]
          : null;
        if (latest) {
          setConversation(latest);
          setLanguage(latest.language);
          const messagesResponse = await fetch(
            `/api/farmers/${encodeURIComponent(farmerId)}/ai/conversations/${encodeURIComponent(latest.id)}`,
            { credentials: "same-origin" }
          );
          const messagesData = await messagesResponse.json();
          if (messagesResponse.ok) {
            setMessages(messagesData.messages || []);
          }
        } else if (conversationResponse.ok) {
          const createResponse = await fetch(
            `/api/farmers/${encodeURIComponent(farmerId)}/ai/conversations`,
            {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ language: "en" }),
            }
          );
          const createData = await createResponse.json();
          if (createResponse.ok) {
            setConversation(createData.conversation);
            setConversations([createData.conversation]);
            setMessages([]);
          }
        }
      } catch (loadError: unknown) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load the AI assistant."
        );
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [farmerId]);

  const openConversation = async (selected: AiConversation) => {
    setConversation(selected);
    setLanguage(selected.language);
    try {
      const response = await fetch(
        `/api/farmers/${encodeURIComponent(farmerId)}/ai/conversations/${encodeURIComponent(selected.id)}`,
        { credentials: "same-origin" }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to open conversation.");
      setMessages(data.messages || []);
    } catch (openError: unknown) {
      setError(openError instanceof Error ? openError.message : "Unable to open conversation.");
    }
  };

  const acceptConsent = async () => {
    setError("");
    try {
      const response = await fetch(
        `/api/farmers/${encodeURIComponent(farmerId)}/ai/consent`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Consent could not be saved.");
      setConsented(true);
    } catch (consentError: unknown) {
      setError(consentError instanceof Error ? consentError.message : "Consent could not be saved.");
    }
  };

  const startConversation = async () => {
    setError("");
    try {
      const response = await fetch(
        `/api/farmers/${encodeURIComponent(farmerId)}/ai/conversations`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language }),
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to start chat.");
      setConversations((current) => [data.conversation, ...current]);
      setConversation(data.conversation);
      setMessages([]);
    } catch (newError: unknown) {
      setError(newError instanceof Error ? newError.message : "Unable to start chat.");
    }
  };

  const clearConversation = async () => {
    if (!conversation) return;
    if (!window.confirm("Clear this conversation?")) return;
    try {
      const response = await fetch(
        `/api/farmers/${encodeURIComponent(farmerId)}/ai/conversations/${encodeURIComponent(conversation.id)}`,
        { method: "DELETE", credentials: "same-origin" }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to clear chat.");
      setConversations((current) => current.filter((item) => item.id !== conversation.id));
      setConversation(null);
      setMessages([]);
    } catch (clearError: unknown) {
      setError(clearError instanceof Error ? clearError.message : "Unable to clear chat.");
    }
  };

  const sendMessage = async (text = message) => {
    const question = text.trim();
    if ((!question && !imageDataUrl) || !conversation || sending) return;
    setSending(true);
    setError("");
    setMessage("");
    const temporary = question || "[Crop image uploaded]";
    setMessages((current) => [
      ...current,
      {
        id: `local-${Date.now()}`,
        conversation_id: conversation.id,
        role: "farmer",
        content: temporary,
        metadata: { pending: true, hasImage: Boolean(imageDataUrl) },
        created_at: new Date().toISOString(),
      },
    ]);
    try {
      const response = await fetch(
        `/api/farmers/${encodeURIComponent(farmerId)}/ai/conversations/${encodeURIComponent(conversation.id)}/messages`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: question,
            imageDataUrl: imageDataUrl || undefined,
          }),
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "The assistant could not answer.");
      setMessages((current) =>
        [
          ...current.filter((item) => !String(item.id).startsWith("local-")),
          {
            id: `farmer-${Date.now()}`,
            conversation_id: conversation.id,
            role: "farmer",
            content: temporary,
            metadata: {},
            created_at: new Date().toISOString(),
          },
          data.message,
        ]
      );
      setImageDataUrl("");
    } catch (sendError: unknown) {
      setError(sendError instanceof Error ? sendError.message : "Unable to send your question.");
      setMessages((current) => current.filter((item) => !String(item.id).startsWith("local-")));
    } finally {
      setSending(false);
    }
  };

  const onImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please upload a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 1024 * 1024) {
      setError("The image must be smaller than 1 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageDataUrl(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
  };

  const startVoice = () => {
    const speechWindow = window as SpeechRecognitionWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setError("Voice input is not supported by this browser.");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = language === "mr" ? "mr-IN" : language === "hi" ? "hi-IN" : "en-IN";
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) setMessage(transcript);
    };
    recognition.onend = () => undefined;
    recognition.start();
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-emerald-700" />
      </main>
    );
  }

  if (consented === false) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
        <section className="max-w-lg rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm">
          <Bot className="h-9 w-9 text-emerald-700" />
          <h1 className="mt-3 text-xl font-black text-slate-900">
            AI Farming Assistant consent
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Your plot, schedule, diary and market records may be sent securely to the configured AI provider to answer your questions. Aadhaar numbers and passwords are never included.
          </p>
          {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <button
            type="button"
            onClick={acceptConsent}
            className="mt-5 w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white"
          >
            I understand and agree
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col bg-slate-100">
      <header className="sticky top-0 z-30 bg-emerald-800 text-white shadow-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link href="/farmer" className="inline-flex items-center gap-2 text-sm font-bold">
            <ArrowLeft className="h-4 w-4" />
            Dashboard
          </Link>
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-emerald-200" />
            <span className="text-sm font-black">AI Farming Assistant</span>
          </div>
          <button
            type="button"
            onClick={startConversation}
            className="rounded-lg bg-white/10 p-2"
            aria-label="New conversation"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-5xl flex-1 gap-4 px-3 py-4">
        <aside className="hidden w-64 shrink-0 space-y-2 md:block">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <label className="text-xs font-bold text-slate-500">Language</label>
            <select
              value={language}
              onChange={async (event) => {
                const nextLanguage = event.target.value as AiLanguage;
                setLanguage(nextLanguage);
                if (conversation) {
                  await fetch(
                    `/api/farmers/${encodeURIComponent(farmerId)}/ai/conversations/${encodeURIComponent(conversation.id)}`,
                    {
                      method: "PATCH",
                      credentials: "same-origin",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        title: conversation.title,
                        language: nextLanguage,
                      }),
                    }
                  );
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="en">English</option>
              <option value="mr">मराठी</option>
              <option value="hi">हिन्दी</option>
            </select>
          </div>
          {conversations.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void openConversation(item)}
              className={`w-full rounded-xl border p-3 text-left text-xs ${
                conversation?.id === item.id
                  ? "border-emerald-500 bg-emerald-50"
                  : "border-slate-200 bg-white"
              }`}
            >
              <span className="block truncate font-bold text-slate-800">{item.title}</span>
            </button>
          ))}
        </aside>

        <section className="flex min-h-[calc(100vh-80px)] flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {context && (
            <div className="border-b border-slate-100 px-4 py-3 text-xs text-slate-600">
              <strong className="text-emerald-800">{context.farmer.name}</strong>
              {" · "}
              {context.plots.map((plot) => `${plot.name}: ${plot.cropName}`).join(" · ") ||
                "No released plot information"}
            </div>
          )}

          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
            {messages.length === 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {suggestedQuestions[language].map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => void sendMessage(question)}
                    disabled={!conversation || sending}
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-left text-sm font-semibold text-emerald-950"
                  >
                    {question}
                  </button>
                ))}
              </div>
            )}
            {messages.map((item) => (
              <div
                key={item.id}
                className={`mb-3 flex ${item.role === "farmer" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 ${
                    item.role === "farmer"
                      ? "rounded-br-md bg-emerald-700 text-white"
                      : "rounded-bl-md bg-slate-100 text-slate-900"
                  }`}
                >
                  {item.content}
                </div>
              </div>
            ))}
            {sending && (
              <div className="mb-3 flex justify-start">
                <div className="rounded-2xl rounded-bl-md bg-slate-100 px-4 py-3">
                  <span className="inline-flex gap-1">
                    <i className="h-2 w-2 animate-bounce rounded-full bg-slate-400" />
                    <i className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                    <i className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
                  </span>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="mx-4 mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          {imageDataUrl && (
            <div className="mx-4 mb-2 flex items-center justify-between rounded-lg border border-sky-200 bg-sky-50 p-2">
              <span className="text-xs font-bold text-sky-800">Crop photo attached</span>
              <button type="button" onClick={() => setImageDataUrl("")} className="text-xs text-sky-700">
                Remove
              </button>
            </div>
          )}
          <div className="border-t border-slate-200 p-3">
            <div className="flex items-end gap-2">
              <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-600">
                <ImagePlus className="h-5 w-5" />
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onImage} className="hidden" />
              </label>
              <button
                type="button"
                onClick={startVoice}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600"
                aria-label="Voice input"
              >
                <Mic className="h-5 w-5" />
              </button>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void sendMessage();
                  }
                }}
                rows={1}
                placeholder={
                  language === "mr"
                    ? "आपला प्रश्न लिहा..."
                    : language === "hi"
                      ? "अपना प्रश्न लिखें..."
                      : "Ask about your farm..."
                }
                className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                onClick={() => void sendMessage()}
                disabled={sending || (!message.trim() && !imageDataUrl) || !conversation}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white disabled:opacity-50"
                aria-label="Send"
              >
                <Send className="h-5 w-5" />
              </button>
            </div>
            {conversation && (
              <button
                type="button"
                onClick={() => void clearConversation()}
                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-slate-500"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear conversation
              </button>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
