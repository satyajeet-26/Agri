import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

const requests = [];
const subscriptionStore = loadTypeScriptModule("../src/lib/subscription-store.ts", {
  "@/lib/db": {
    supabaseRequest: async (url, key, path) => {
      requests.push({ url, key, path });
      return Response.json([
        {
          id: 1,
          plan_amount: 500,
          currency: "INR",
          duration_years: 1,
          updated_by: null,
          updated_at: "2026-12-07T00:00:00Z",
        },
      ]);
    },
  },
});

const envKeys = [
  "SUPABASE_URL",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "PAYMENT_SUPABASE_URL",
  "PAYMENT_SUPABASE_SECRET_KEY",
  "PAYMENT_SUPABASE_SERVICE_ROLE_KEY",
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

test.after(() => {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

test("subscription storage uses the main Supabase settings by default", async () => {
  for (const key of envKeys) delete process.env[key];
  process.env.SUPABASE_URL = "https://primary.supabase.co/";
  process.env.SUPABASE_SECRET_KEY = "primary-secret";

  await subscriptionStore.getSubscriptionPlan();

  assert.deepEqual(requests.at(-1), {
    url: "https://primary.supabase.co",
    key: "primary-secret",
    path: "subscription_plans?id=eq.1&select=id,plan_amount,currency,duration_years,updated_by,updated_at&limit=1",
  });
});

test("subscription-specific Supabase settings override the main project", async () => {
  process.env.PAYMENT_SUPABASE_URL = "https://payments.supabase.co";
  process.env.PAYMENT_SUPABASE_SECRET_KEY = "payment-secret";

  await subscriptionStore.getSubscriptionPlan();

  assert.equal(requests.at(-1).url, "https://payments.supabase.co");
  assert.equal(requests.at(-1).key, "payment-secret");
});
