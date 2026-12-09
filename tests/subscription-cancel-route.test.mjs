import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

const cancelCalls = [];
let cancelled = true;
const db = {
  admin: { email: "admin@example.test" },
  farmers: [{ id: "farmer-1" }],
};

class SubscriptionStorageNotConfiguredError extends Error {}

const { POST } = loadTypeScriptModule(
  "../src/app/api/admin/subscriptions/[farmerId]/cancel/route.ts",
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
      cancelFarmerSubscription: async (input) => {
        cancelCalls.push(input);
        return { cancelled };
      },
      SubscriptionStorageNotConfiguredError,
    },
    "@/lib/subscription-auth": {
      subscriptionStorageErrorResponse: () =>
        Response.json({ success: false }, { status: 503 }),
    },
  }
);

function routeContext(farmerId = "farmer-1") {
  return { params: Promise.resolve({ farmerId }) };
}

function cancelRequest(reason) {
  return new Request("https://agri.example/api/admin/subscriptions/farmer-1/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason }),
  });
}

test("cancellation requires a 10 to 500 character audit reason", async () => {
  const response = await POST(cancelRequest("too short"), routeContext());
  const result = await response.json();

  assert.equal(response.status, 400);
  assert.equal(result.success, false);
  assert.equal(cancelCalls.length, 0);
});

test("cancellation records the authenticated admin and trimmed reason", async () => {
  const response = await POST(
    cancelRequest("  Farmer requested account closure  "),
    routeContext()
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.success, true);
  assert.deepEqual(cancelCalls.at(-1), {
    farmerId: "farmer-1",
    adminEmail: "admin@example.test",
    reason: "Farmer requested account closure",
  });
});

test("cancellation reports a conflict when the farmer has no active subscription", async () => {
  cancelled = false;
  const response = await POST(
    cancelRequest("No longer eligible for service"),
    routeContext()
  );
  const result = await response.json();

  assert.equal(response.status, 409);
  assert.equal(result.success, false);
  assert.match(result.message, /no active subscription/i);
});

test("cancellation rejects unknown farmers", async () => {
  const response = await POST(
    cancelRequest("Farmer requested account closure"),
    routeContext("unknown-farmer")
  );

  assert.equal(response.status, 404);
  assert.equal(cancelCalls.length, 2);
});
