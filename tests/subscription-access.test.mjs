import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

const subscriptionAuth = loadTypeScriptModule("../src/lib/subscription-auth.ts", {
  "next/server": { NextResponse: { json: (body, options) => ({ body, options }) } },
  "@/lib/db": { getDb: async () => ({}) },
  "@/lib/farmer-auth": { getFarmerSession: () => null },
  "@/lib/subscription-store": { getFarmerSubscription: async () => null },
});

test("subscription access requires active status and an expiry in the future", () => {
  const future = new Date(Date.now() + 60_000).toISOString();
  const past = new Date(Date.now() - 60_000).toISOString();
  assert.equal(
    subscriptionAuth.isSubscriptionActive({ status: "active", expiry_date: future }),
    true
  );
  assert.equal(
    subscriptionAuth.isSubscriptionActive({ status: "active", expiry_date: past }),
    false
  );
  assert.equal(
    subscriptionAuth.isSubscriptionActive({ status: "expired", expiry_date: future }),
    false
  );
  assert.equal(
    subscriptionAuth.isSubscriptionActive({ status: "active", expiry_date: "invalid" }),
    false
  );
});

test("missing subscription database objects produce a migration-specific error", () => {
  const response = subscriptionAuth.subscriptionStorageErrorResponse(
    new Error("Supabase database request failed (404).")
  );
  assert.match(response.body.message, /Apply all farmer-subscription migrations/);
});

test("missing Vercel Supabase configuration produces a deployment-specific error", () => {
  const response = subscriptionAuth.subscriptionStorageErrorResponse(
    new Error("Supabase is required in Vercel. Missing Supabase environment variable(s): SUPABASE_URL.")
  );
  assert.match(response.body.message, /Add the variables to the deployment environment and redeploy/);
});
