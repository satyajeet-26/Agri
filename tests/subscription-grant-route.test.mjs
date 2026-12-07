import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

const grants = [];
const db = {
  admin: { email: "admin@example.test" },
  farmers: [{ id: "farmer-1" }],
};

class SubscriptionStorageNotConfiguredError extends Error {}

const { POST } = loadTypeScriptModule(
  "../src/app/api/admin/subscriptions/[farmerId]/grant/route.ts",
  {
    "next/server": {
      NextResponse: { json: (body, init) => Response.json(body, init) },
    },
    "@/lib/db": { getDb: async () => db },
    "@/lib/admin-auth": {
      isAdminRequest: () => true,
      unauthorizedAdminResponse: () => Response.json({ success: false }, { status: 401 }),
    },
    "@/lib/subscription-store": {
      ensureSubscriptionFarmerReferences: async () => {},
      grantFarmerSubscription: async (grant) => {
        grants.push(grant);
        return {
          subscriptionId: "subscription-1",
          action: "GRANT",
          startDate: "2026-12-07T00:00:00Z",
          expiryDate: "2027-03-07T00:00:00Z",
        };
      },
      SubscriptionStorageNotConfiguredError,
    },
    "@/lib/subscription-auth": {
      subscriptionStorageErrorResponse: () =>
        Response.json({ success: false }, { status: 503 }),
    },
  }
);

async function postGrant(body) {
  return POST(
    new Request("https://agri.example/api/admin/subscriptions/farmer-1/grant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ farmerId: "farmer-1" }) }
  );
}

test("free access can be granted without a reason and records a default audit reason", async () => {
  const response = await postGrant({ durationMonths: 3 });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.success, true);
  assert.equal(grants.at(-1).durationMonths, 3);
  assert.equal(grants.at(-1).reason, "Free access granted by administrator.");
});

test("existing subscription grant still requires an audit reason", async () => {
  const response = await postGrant({});
  const result = await response.json();

  assert.equal(response.status, 400);
  assert.equal(result.success, false);
});
