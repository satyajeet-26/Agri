import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

let db;
let subscription;

const { GET } = loadTypeScriptModule("../src/app/api/farmers/[id]/route.ts", {
  "next/server": {
    NextResponse: { json: (body, init) => Response.json(body, init) },
  },
  "@/lib/db": {
    getDb: async () => db,
    saveDb: async () => {},
    cloneMasterScheduleForPlot: () => ({ spray: [], fertilizer: [] }),
    toPublicFarmer: (farmer) => farmer,
  },
  "@/lib/area": { calculateTotalGuntha: () => 0 },
  "@/lib/admin-auth": {
    isAdminRequest: () => false,
    unauthorizedAdminResponse: () => Response.json({ success: false }, { status: 401 }),
  },
  "@/lib/schedule-progress": {
    farmerScheduleView: (farmer) => farmer,
    getScheduleDayNumber: () => 3,
    updateScheduleProgressStatuses: () => false,
  },
  "@/lib/farmer-auth": { isFarmerRequest: () => true },
  "@/lib/subscription-auth": {
    isSubscriptionActive: (current) =>
      current?.status === "active" && Date.parse(current.expiry_date) > Date.now(),
    subscriptionStorageErrorResponse: () =>
      Response.json({ success: false }, { status: 503 }),
  },
  "@/lib/subscription-store": {
    getFarmerSubscription: async () => subscription,
  },
  "@/lib/schedule-date": { getDateInIndia: () => "2026-12-13" },
  "@/lib/password": { hashPassword: async () => "hash" },
  "@/lib/farmer-private-data": {
    decryptAadhaarNumber: () => "",
    encryptAadhaarNumber: () => "",
    isValidFarmerPhotoDataUrl: () => true,
    normalizeAadhaarNumber: () => "",
  },
});

function makeDb() {
  const plot = {
    id: "plot-1",
    plotName: "North plot",
    cropName: "Tomato",
    sowingDate: "2026-12-11",
    totalGuntha: 20,
    spraySchedule: [{ id: "spray-1", day: 3 }],
    fertilizerSchedule: [{ id: "fertilizer-1", day: 3 }],
  };
  return {
    farmers: [{ id: "farmer-1", name: "Test Farmer", plots: [plot] }],
    scheduleProgress: [
      {
        farmerId: "farmer-1",
        plotId: "plot-1",
        cropId: "Tomato",
        masterScheduleId: "Tomato",
        totalDaysReleased: 3,
        scheduleStartDate: "2026-12-11",
      },
    ],
    scheduleDayNotes: [
      { plotId: "plot-1", day: 3, note: "Plot note" },
    ],
    farmerNotifications: [
      { id: "notification-1", farmerId: "farmer-1", plotId: "plot-1" },
    ],
  };
}

async function loadProfile() {
  const response = await GET(
    new Request("https://agri.example/api/farmers/farmer-1"),
    { params: Promise.resolve({ id: "farmer-1" }) }
  );
  return { response, result: await response.json() };
}

test("unsubscribed farmers can load their profile without receiving plot details", async () => {
  db = makeDb();
  subscription = null;

  const { response, result } = await loadProfile();

  assert.equal(response.status, 200);
  assert.equal(result.farmer.name, "Test Farmer");
  assert.equal(result.subscriptionActive, false);
  assert.deepEqual(result.farmer.plots, []);
  assert.deepEqual(result.scheduleProgress, []);
  assert.deepEqual(result.plotCurrentDays, {});
  assert.deepEqual(result.todayScheduleNotes, []);
  assert.deepEqual(result.farmerNotifications, []);
});

test("active subscribers receive their plots and released schedule details", async () => {
  db = makeDb();
  subscription = {
    status: "active",
    expiry_date: "2099-12-31T00:00:00Z",
  };

  const { response, result } = await loadProfile();

  assert.equal(response.status, 200);
  assert.equal(result.subscriptionActive, true);
  assert.equal(result.farmer.plots[0].plotName, "North plot");
  assert.equal(result.scheduleProgress.length, 1);
  assert.deepEqual(result.plotCurrentDays, { "plot-1": 3 });
  assert.deepEqual(result.todayScheduleNotes, [
    {
      plotId: "plot-1",
      plotName: "North plot",
      cropName: "Tomato",
      day: 3,
      note: "Plot note",
    },
  ]);
  assert.equal(result.farmerNotifications.length, 1);
});
