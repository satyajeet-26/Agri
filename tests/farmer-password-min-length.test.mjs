import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

let db;

function resetDb() {
  db = {
    admin: { email: "admin@example.test" },
    farmers: [
      {
        id: "farmer-1",
        name: "Test Farmer",
        mobile: "1234567890",
        username: "test-farmer",
        passwordHash: "old-hash",
        plots: [],
      },
    ],
    masterSchedules: [],
  };
}

const commonStubs = {
  "next/server": {
    NextResponse: { json: (body, init) => Response.json(body, init) },
  },
  "@/lib/db": {
    getDb: async () => db,
    saveDb: async () => {},
    cloneMasterScheduleForPlot: () => ({ spray: [], fertilizer: [] }),
    toPublicFarmer: (farmer) => ({ id: farmer.id }),
  },
  "@/lib/admin-auth": {
    isAdminRequest: () => true,
    unauthorizedAdminResponse: () => Response.json({ success: false }, { status: 401 }),
  },
  "@/lib/area": { calculateTotalGuntha: () => 0 },
  "@/lib/farmer-private-data": {
    encryptAadhaarNumber: (value) => value,
    decryptAadhaarNumber: (value) => value,
    isValidFarmerPhotoDataUrl: () => true,
    normalizeAadhaarNumber: (value) => value,
  },
  "@/lib/password": { hashPassword: async (value) => `hashed:${value}` },
  "@/lib/schedule-progress": {
    farmerScheduleView: (farmer) => farmer,
    getScheduleDayNumber: () => 0,
    updateScheduleProgressStatuses: () => false,
  },
  "@/lib/farmer-auth": { isFarmerRequest: () => false },
  "@/lib/subscription-auth": {
    farmerSubscriptionAccessResponse: async () => null,
    isSubscriptionActive: () => false,
    subscriptionStorageErrorResponse: () => Response.json({ success: false }, { status: 503 }),
  },
  "@/lib/subscription-store": { getFarmerSubscription: async () => null },
  "@/lib/schedule-date": { getDateInIndia: () => "2026-12-09" },
};

const { POST: createFarmer } = loadTypeScriptModule(
  "../src/app/api/farmers/route.ts",
  commonStubs
);
const { PUT: updateFarmer } = loadTypeScriptModule(
  "../src/app/api/farmers/[id]/route.ts",
  commonStubs
);

beforeEach(resetDb);

test("farmer creation accepts a four-character password and rejects shorter passwords", async () => {
  const shortResponse = await createFarmer(
    new Request("https://agri.example/api/farmers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "New Farmer", mobile: "1234567891", password: "123" }),
    })
  );
  assert.equal(shortResponse.status, 400);

  const validResponse = await createFarmer(
    new Request("https://agri.example/api/farmers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "New Farmer", mobile: "1234567891", password: "1234" }),
    })
  );
  assert.equal(validResponse.status, 200);
});

test("farmer password changes accept four characters and reject shorter passwords", async () => {
  const shortResponse = await updateFarmer(
    new Request("https://agri.example/api/farmers/farmer-1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "123" }),
    }),
    { params: Promise.resolve({ id: "farmer-1" }) }
  );
  assert.equal(shortResponse.status, 400);

  const validResponse = await updateFarmer(
    new Request("https://agri.example/api/farmers/farmer-1", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "1234" }),
    }),
    { params: Promise.resolve({ id: "farmer-1" }) }
  );
  assert.equal(validResponse.status, 200);
});
