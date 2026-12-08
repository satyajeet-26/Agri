import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

let db;
let saveCount;

const scheduleDate = loadTypeScriptModule("../src/lib/schedule-date.ts");
const { PUT } = loadTypeScriptModule(
  "../src/app/api/farmers/[id]/plots/[plotId]/schedule/route.ts",
  {
    "next/server": {
      NextResponse: { json: (body, init) => Response.json(body, init) },
    },
    "@/lib/db": {
      getDb: async () => db,
      saveDb: async () => {
        saveCount += 1;
      },
      cloneMasterScheduleForPlot: () => ({ spray: [], fertilizer: [] }),
    },
    "@/lib/admin-auth": {
      isAdminRequest: () => true,
      unauthorizedAdminResponse: () => Response.json({ success: false }, { status: 401 }),
    },
    "@/lib/farmer-auth": { isFarmerRequest: () => false },
    "@/lib/subscription-auth": { farmerSubscriptionAccessResponse: async () => null },
    "@/lib/schedule-date": scheduleDate,
    "@/lib/schedule-progress": {
      farmerScheduleView: () => null,
      getScheduleDayNumber: () => 1,
      updateScheduleProgressStatuses: () => false,
    },
    "@/lib/farmer-notifications": {
      addFarmerNotification: (database, notification) => {
        database.farmerNotifications.push(notification);
      },
    },
  }
);

function makeDb() {
  return {
    farmers: [
      {
        id: "farmer-1",
        plots: [
          {
            id: "plot-1",
            plotName: "North plot",
            cropName: "Tomato",
            sowingDate: "2026-01-01",
            spraySchedule: [
              {
                id: "spray-source",
                day: 1,
                time: "Morning",
                medicineId: "medicine-1",
                medicineName: "Source spray",
                quantity: "10",
                unit: "ml",
                waterQuantity: "15 Litres",
                note: "Apply carefully",
                isCompleted: true,
              },
              {
                id: "spray-target",
                day: 2,
                time: "Evening",
                medicineId: "medicine-2",
                medicineName: "Old spray",
                quantity: "5",
                unit: "ml",
                waterQuantity: "10 Litres",
                note: "",
              },
              {
                id: "spray-other",
                day: 3,
                time: "Morning",
                medicineId: "medicine-3",
                medicineName: "Unchanged spray",
                quantity: "3",
                unit: "ml",
                waterQuantity: "5 Litres",
                note: "",
              },
            ],
            fertilizerSchedule: [
              {
                id: "fertilizer-source",
                day: 1,
                stage: "Growth",
                fertilizerId: "fertilizer-1",
                fertilizerName: "Source fertilizer",
                quantity: "2",
                unit: "kg",
                applicationMethod: "Drip",
                waterQuantity: "10 Litres",
                note: "Evenly spread",
                isCompleted: true,
              },
              {
                id: "fertilizer-target",
                day: 2,
                stage: "Growth",
                fertilizerId: "fertilizer-2",
                fertilizerName: "Old fertilizer",
                quantity: "1",
                unit: "kg",
                applicationMethod: "Drip",
                waterQuantity: "",
                note: "",
              },
            ],
          },
        ],
      },
    ],
    scheduleProgress: [
      {
        farmerId: "farmer-1",
        plotId: "plot-1",
        cropId: "Tomato",
        masterScheduleId: "Tomato",
        totalDaysReleased: 3,
        scheduleStartDate: "2026-01-01",
      },
    ],
    scheduleDayNotes: [
      {
        id: "note-source",
        farmerId: "farmer-1",
        plotId: "plot-1",
        day: 1,
        note: "Source admin note",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "note-target",
        farmerId: "farmer-1",
        plotId: "plot-1",
        day: 2,
        note: "Old admin note",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "note-other",
        farmerId: "farmer-1",
        plotId: "plot-1",
        day: 3,
        note: "Unchanged note",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    farmerNotifications: [],
  };
}

async function copyDays(sourceDay, targetDay) {
  return PUT(
    new Request("https://agri.example/api/farmers/farmer-1/plots/plot-1/schedule", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "COPY_DAY", sourceDay, targetDay }),
    }),
    { params: Promise.resolve({ id: "farmer-1", plotId: "plot-1" }) }
  );
}

test("moving a day replaces the destination and clears the source schedule and note", async () => {
  db = makeDb();
  saveCount = 0;

  const response = await copyDays(1, 2);
  const result = await response.json();
  const plot = db.farmers[0].plots[0];
  const copiedSpray = plot.spraySchedule.find((item) => item.day === 2);
  const copiedFertilizer = plot.fertilizerSchedule.find((item) => item.day === 2);

  assert.equal(response.status, 200);
  assert.equal(result.success, true);
  assert.equal(copiedSpray.medicineName, "Source spray");
  assert.notEqual(copiedSpray.id, "spray-source");
  assert.equal(copiedSpray.scheduledDate, "2026-01-02");
  assert.equal(copiedSpray.isCompleted, false);
  assert.equal(copiedFertilizer.fertilizerName, "Source fertilizer");
  assert.notEqual(copiedFertilizer.id, "fertilizer-source");
  assert.equal(copiedFertilizer.scheduledDate, "2026-01-02");
  assert.equal(copiedFertilizer.isCompleted, false);
  assert.equal(plot.spraySchedule.some((item) => item.day === 1), false);
  assert.equal(plot.fertilizerSchedule.some((item) => item.day === 1), false);
  assert.equal(plot.spraySchedule.some((item) => item.id === "spray-other"), true);
  assert.equal(plot.spraySchedule.some((item) => item.id === "spray-target"), false);
  assert.equal(plot.fertilizerSchedule.some((item) => item.id === "fertilizer-target"), false);
  assert.equal(db.scheduleDayNotes.some((note) => note.day === 1), false);
  assert.equal(db.scheduleDayNotes.find((note) => note.day === 2).note, "Source admin note");
  assert.equal(db.scheduleDayNotes.find((note) => note.day === 3).note, "Unchanged note");
  assert.equal(db.farmerNotifications.length, 8);
  assert.equal(saveCount, 1);
});

test("copy day rejects identical source and destination days without saving", async () => {
  db = makeDb();
  saveCount = 0;

  const response = await copyDays(2, 2);

  assert.equal(response.status, 400);
  assert.equal(saveCount, 0);
  assert.equal(db.farmers[0].plots[0].spraySchedule.find((item) => item.id === "spray-target").medicineName, "Old spray");
});
