import { constantTimeStringEqual } from "@/lib/subscription-crypto";
import { Farmer } from "@/types";
import { SubscriptionNotification } from "@/lib/subscription-store";

export class ReminderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReminderConfigurationError";
  }
}

export function isValidCronAuthorization(header: string | null): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    throw new ReminderConfigurationError("Subscription reminders are not configured. Set CRON_SECRET.");
  }
  if (!header?.startsWith("Bearer ")) return false;
  const provided = header.slice("Bearer ".length);
  return constantTimeStringEqual(provided, secret);
}

function getWhatsAppConfig() {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const templateName = process.env.WHATSAPP_SUBSCRIPTION_TEMPLATE?.trim();
  const language = process.env.WHATSAPP_SUBSCRIPTION_LANGUAGE?.trim() || "mr";
  const apiVersion = process.env.WHATSAPP_GRAPH_API_VERSION?.trim();
  if (!accessToken || !phoneNumberId || !templateName || !apiVersion) {
    throw new ReminderConfigurationError(
      "WhatsApp reminders are not configured. Set WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_SUBSCRIPTION_TEMPLATE, and WHATSAPP_GRAPH_API_VERSION."
    );
  }
  if (
    !/^[a-z0-9_]{1,100}$/.test(templateName) ||
    !/^v\d+\.\d+$/.test(apiVersion) ||
    !/^[a-z]{2}(?:_[A-Z]{2})?$/.test(language)
  ) {
    throw new ReminderConfigurationError(
      "WhatsApp template name, language code, or Graph API version is invalid."
    );
  }
  return { accessToken, phoneNumberId, templateName, language, apiVersion };
}

function getWhatsAppRecipient(farmer: Farmer): string {
  const input = farmer.whatsapp?.trim() || farmer.mobile?.trim() || "";
  const digits = input.replace(/\D/g, "");
  if (/^\d{10}$/.test(digits)) return `91${digits}`;
  if (/^0\d{10}$/.test(digits)) return `91${digits.slice(1)}`;
  if (/^91\d{10}$/.test(digits)) return digits;
  throw new Error("Farmer does not have a valid Indian WhatsApp number.");
}

export async function sendSubscriptionWhatsAppReminder(
  notification: SubscriptionNotification,
  farmer: Farmer
): Promise<void> {
  const config = getWhatsAppConfig();
  const to = getWhatsAppRecipient(farmer);
  const expiryDate = new Intl.DateTimeFormat(
    config.language === "mr" ? "mr-IN" : "en-IN",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    }
  ).format(new Date(notification.subscription_expiry_date));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  let response: Response;
  try {
    response = await fetch(
      `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(config.phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name: config.templateName,
            language: { code: config.language },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: farmer.name.slice(0, 100) || "Farmer" },
                  { type: "text", text: expiryDate },
                ],
              },
            ],
          },
        }),
        signal: controller.signal,
      }
    );
  } catch (error: unknown) {
    console.error("WhatsApp subscription reminder request failed.", {
      farmerId: farmer.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    throw new Error("WhatsApp Cloud API could not be reached.");
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    console.error("WhatsApp Cloud API rejected a subscription reminder.", {
      farmerId: farmer.id,
      status: response.status,
    });
    throw new Error(`WhatsApp Cloud API rejected delivery (${response.status}).`);
  }
}
