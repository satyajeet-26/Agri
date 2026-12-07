import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

const expiry = "2099-12-31T00:00:00Z";
const revokeCalls = [];
let grantExpiry = expiry;
const db = {
  admin: { email: "admin@example.test" },
  farmers: [{ id: "farmer-1" }],
};

class SubscriptionStorageNotConfiguredError extends Error {}

const { GET, POST } = loadTypeScriptModule(
  "../src/app/api/admin/subscriptions/[farmerId]/revoke/route.ts",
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
      getFarmerSubscription: async () => ({
        farmer_id: "farmer-1",
        status: "active",
        expiry_date: expiry,
      }),
      getLatestFarmerSubscriptionGrant: async () => ({
        new_expiry_date: grantExpiry,
      }),
      revokeFarmerSubscription: async (input) => {
        revokeCalls.push(input);
        return { revoked: true, stillActive: true, expiryDate: expiry };
      },
      SubscriptionStorageNotConfiguredError,
    },
    "@/lib/subscription-auth": {
      isSubscriptionActive: (subscription) =>
        subscription?.status === "active" &&
        Date.parse(subscription.expiry_date) > Date.now(),
      subscriptionStorageErrorResponse: () =>
        Response.json({ success: false }, { status: 503 }),
    },
  }
);

function routeContext() {
  return { params: Promise.resolve({ farmerId: "farmer-1" }) };
}

test("revoke status is available only when the current expiry matches the latest grant", async () => {
  const response = await GET(
    new Request("https://agri.example/api/admin/subscriptions/farmer-1/revoke"),
    routeContext()
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.canRevoke, true);
});

test("revoke status is unavailable when a later paid period changed the expiry", async () => {
  grantExpiry = "2098-12-31T00:00:00Z";
  const response = await GET(
    new Request("https://agri.example/api/admin/subscriptions/farmer-1/revoke"),
    routeContext()
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.canRevoke, false);
  grantExpiry = expiry;
});

test("stopping free access records a reason and reports preserved paid access", async () => {
  const response = await POST(
    new Request("https://agri.example/api/admin/subscriptions/farmer-1/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }),
    routeContext()
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.stillActive, true);
  assert.equal(
    revokeCalls.at(-1).reason,
    "Free subscription access stopped by administrator."
  );
});
