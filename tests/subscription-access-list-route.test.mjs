import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

const activeExpiry = "2099-12-31T00:00:00Z";
const { GET } = loadTypeScriptModule(
  "../src/app/api/admin/subscriptions/access/route.ts",
  {
    "next/server": {
      NextResponse: { json: (body, init) => Response.json(body, init) },
    },
    "@/lib/db": {
      getDb: async () => ({
        farmers: [{ id: "farmer-1" }, { id: "farmer-2" }],
      }),
    },
    "@/lib/admin-auth": {
      isAdminRequest: () => true,
      unauthorizedAdminResponse: () => Response.json({ success: false }, { status: 401 }),
    },
    "@/lib/subscription-store": {
      listFarmerSubscriptions: async () => [
        { farmer_id: "farmer-1", status: "active", expiry_date: activeExpiry },
        { farmer_id: "farmer-2", status: "active", expiry_date: activeExpiry },
        { farmer_id: "farmer-3", status: "active", expiry_date: activeExpiry },
      ],
      listFarmerSubscriptionGrantReferences: async () => [
        { farmer_id: "farmer-1", new_expiry_date: activeExpiry },
        { farmer_id: "farmer-2", new_expiry_date: "2098-12-31T00:00:00Z" },
        { farmer_id: "farmer-3", new_expiry_date: activeExpiry },
      ],
      SubscriptionStorageNotConfiguredError: class extends Error {},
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

test("access list includes only farmers with a matching active admin grant", async () => {
  const response = await GET(
    new Request("https://agri.example/api/admin/subscriptions/access")
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(result.farmerIds, ["farmer-1"]);
});
