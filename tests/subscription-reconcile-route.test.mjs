import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

let pendingPayments;
let razorpayPayments;
let activationInput;

const { POST } = loadTypeScriptModule(
  "../src/app/api/subscription/reconcile/route.ts",
  {
    "next/server": {
      NextResponse: { json: (body, init) => Response.json(body, init) },
    },
    "@/lib/razorpay": {
      getRazorpayOrderPayments: async () => ({ items: razorpayPayments }),
      RazorpayConfigurationError: class extends Error {},
    },
    "@/lib/subscription-store": {
      activateSubscriptionPayment: async (input) => {
        activationInput = input;
        return { activated: true };
      },
      getFarmerSubscription: async () => null,
      listPendingSubscriptionPayments: async () => pendingPayments,
      SubscriptionStorageNotConfiguredError: class extends Error {},
    },
    "@/lib/subscription-auth": {
      getAuthenticatedFarmer: async () => ({
        farmer: { id: "farmer-1" },
        subscription: null,
      }),
      isSubscriptionActive: (subscription) =>
        subscription?.status === "active" &&
        Date.parse(subscription.expiry_date) > Date.now(),
      subscriptionStorageErrorResponse: () =>
        Response.json({ success: false }, { status: 503 }),
    },
  }
);

const order = {
  razorpay_order_id: "order-1",
  amount: 200,
  currency: "INR",
};

async function reconcile() {
  const response = await POST(
    new Request("https://agri.example/api/subscription/reconcile", {
      method: "POST",
    })
  );
  return { response, result: await response.json() };
}

test("reconciliation activates a captured Razorpay payment for the farmer's order", async () => {
  pendingPayments = [order];
  razorpayPayments = [
    {
      id: "payment-1",
      order_id: "order-1",
      amount: 20000,
      currency: "INR",
      status: "captured",
      captured: true,
      captured_at: 1_800_000_000,
    },
  ];
  activationInput = null;

  const { response, result } = await reconcile();

  assert.equal(response.status, 200);
  assert.equal(result.active, true);
  assert.deepEqual(activationInput, {
    orderId: "order-1",
    paymentId: "payment-1",
    amount: 200,
    currency: "INR",
    paidAt: new Date(1_800_000_000 * 1000).toISOString(),
  });
});

test("reconciliation does not activate an authorized but uncaptured payment", async () => {
  pendingPayments = [order];
  razorpayPayments = [
    {
      id: "payment-1",
      order_id: "order-1",
      amount: 20000,
      currency: "INR",
      status: "authorized",
      captured: false,
    },
  ];
  activationInput = null;

  const { response, result } = await reconcile();

  assert.equal(response.status, 200);
  assert.equal(result.active, false);
  assert.equal(activationInput, null);
});
