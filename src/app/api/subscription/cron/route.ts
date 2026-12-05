import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  claimSubscriptionNotifications,
  finishSubscriptionNotification,
  SubscriptionNotification,
  SubscriptionStorageNotConfiguredError,
} from "@/lib/subscription-store";
import {
  isValidCronAuthorization,
  ReminderConfigurationError,
  sendSubscriptionWhatsAppReminder,
} from "@/lib/subscription-reminders";
import { subscriptionStorageErrorResponse } from "@/lib/subscription-auth";

export const runtime = "nodejs";
export const maxDuration = 60;

async function deliverNotification(
  notification: SubscriptionNotification,
  farmersById: Map<string, Awaited<ReturnType<typeof getDb>>["farmers"][number]>
): Promise<"sent" | "failed"> {
  if (notification.notification_channel === "IN_APP") {
    const updated = await finishSubscriptionNotification(notification.id, true);
    if (!updated) throw new Error("In-app reminder could not be marked as delivered.");
    return "sent";
  }

  const farmer = farmersById.get(notification.farmer_id);
  if (!farmer) {
    await finishSubscriptionNotification(
      notification.id,
      false,
      "Farmer account is no longer available."
    );
    return "failed";
  }
  try {
    await sendSubscriptionWhatsAppReminder(notification, farmer);
    const updated = await finishSubscriptionNotification(notification.id, true);
    if (!updated) throw new Error("WhatsApp reminder could not be marked as delivered.");
    return "sent";
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "WhatsApp delivery failed.";
    await finishSubscriptionNotification(notification.id, false, message);
    console.error("WhatsApp subscription reminder was not delivered.", {
      notificationId: notification.id,
      farmerId: farmer.id,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: message,
    });
    return "failed";
  }
}

export async function GET(request: Request) {
  try {
    if (!isValidCronAuthorization(request.headers.get("authorization"))) {
      return NextResponse.json({ success: false, message: "Invalid cron authorization." }, { status: 401 });
    }
    const [db, notifications] = await Promise.all([
      getDb(),
      claimSubscriptionNotifications(50),
    ]);
    const farmersById = new Map(db.farmers.map((farmer) => [farmer.id, farmer]));
    let sent = 0;
    let failed = 0;
    for (let offset = 0; offset < notifications.length; offset += 5) {
      const batch = notifications.slice(offset, offset + 5);
      const results = await Promise.all(
        batch.map((notification) => deliverNotification(notification, farmersById))
      );
      sent += results.filter((result) => result === "sent").length;
      failed += results.filter((result) => result === "failed").length;
    }
    return NextResponse.json({
      success: true,
      claimed: notifications.length,
      sent,
      failed,
    });
  } catch (error: unknown) {
    if (
      error instanceof ReminderConfigurationError ||
      error instanceof SubscriptionStorageNotConfiguredError
    ) {
      return NextResponse.json(
        { success: false, message: error.message, code: error.name },
        { status: 503 }
      );
    }
    return subscriptionStorageErrorResponse(error);
  }
}
