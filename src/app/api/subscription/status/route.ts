import { NextResponse } from "next/server";
import {
  getSubscriptionPlan,
  listSubscriptionNotifications,
} from "@/lib/subscription-store";
import { getAuthenticatedFarmer, isSubscriptionActive, subscriptionStorageErrorResponse } from "@/lib/subscription-auth";

export async function GET(request: Request) {
  try {
    const authenticated = await getAuthenticatedFarmer(request);
    if (!authenticated) {
      return NextResponse.json(
        { success: false, message: "Farmer authentication is required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [plan, notifications] = await Promise.all([
      getSubscriptionPlan(),
      listSubscriptionNotifications(authenticated.farmer.id),
    ]);
    const subscription = authenticated.subscription;
    return NextResponse.json(
      {
        success: true,
        plan: {
          amount: Number(plan.plan_amount),
          currency: plan.currency,
          durationYears: plan.duration_years,
        },
        subscription: subscription
          ? {
              status: isSubscriptionActive(subscription) ? "active" : "expired",
              startDate: subscription.start_date,
              expiryDate: subscription.expiry_date,
              amount: Number(subscription.plan_amount),
            }
          : null,
        active: isSubscriptionActive(subscription),
        support: authenticated.support,
        daysRemaining: subscription
          ? Math.max(
              0,
              Math.ceil(
                (Date.parse(subscription.expiry_date) - Date.now()) /
                  (24 * 60 * 60 * 1000)
              )
            )
          : 0,
        notifications: notifications.map((notification) => ({
          type: notification.notification_type,
          sentAt: notification.sent_at,
          expiryDate: notification.subscription_expiry_date,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    return subscriptionStorageErrorResponse(error);
  }
}
