export interface AiProviderUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AiProviderMessage {
  role: "system" | "user" | "assistant";
  content:
    | string
    | Array<
        | { type: "text"; text: string }
        | { type: "image_url"; image_url: { url: string } }
      >;
}

export class AiProviderNotConfiguredError extends Error {}

export function getAiProviderConfig() {
  const apiKey = process.env.AI_API_KEY?.trim();
  if (!apiKey) {
    throw new AiProviderNotConfiguredError(
      "The AI assistant is not configured. Set AI_API_KEY in the server environment."
    );
  }

  return {
    apiKey,
    baseUrl: (process.env.AI_API_BASE_URL || "https://api.openai.com/v1")
      .trim()
      .replace(/\/+$/, ""),
    model: (process.env.AI_MODEL || "gpt-4o-mini").trim(),
  };
}

export async function generateAiAnswer(
  messages: AiProviderMessage[]
): Promise<{ content: string; usage: AiProviderUsage }> {
  const config = getAiProviderConfig();
  const url = `${config.baseUrl}/chat/completions`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60000);

  try {
    const response = await fetch(url, {
      method: "POST",
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0.2,
      }),
    });

    const value: unknown = await response.json();
    if (!response.ok) {
      throw new Error(
        typeof value === "object" &&
          value !== null &&
          "error" in value &&
          typeof (value as { error?: { message?: unknown } }).error?.message === "string"
          ? String((value as { error: { message: string } }).error.message)
          : "The AI provider returned an error."
      );
    }

    if (
      typeof value !== "object" ||
      value === null ||
      !("choices" in value) ||
      !Array.isArray((value as { choices?: unknown }).choices)
    ) {
      throw new Error("The AI provider returned an invalid response.");
    }

    const choice = (value as {
      choices: Array<{ message?: { content?: unknown } }>;
    }).choices[0];
    if (!choice?.message || typeof choice.message.content !== "string") {
      throw new Error("The AI provider did not return an answer.");
    }

    const usage =
      "usage" in value && typeof (value as { usage?: unknown }).usage === "object"
        ? (value as {
            usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
          }).usage
        : undefined;

    return {
      content: choice.message.content,
      usage: {
        inputTokens:
          typeof usage?.prompt_tokens === "number" ? usage.prompt_tokens : 0,
        outputTokens:
          typeof usage?.completion_tokens === "number"
            ? usage.completion_tokens
            : 0,
      },
    };
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("The AI response timed out. Please try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
