import { NextResponse } from "next/server";
import { getDb, saveDb, cloneMasterScheduleForPlot } from "@/lib/db";
import { isAdminRequest, unauthorizedAdminResponse } from "@/lib/admin-auth";
import { isFarmerRequest } from "@/lib/farmer-auth";
import { farmerSubscriptionAccessResponse } from "@/lib/subscription-auth";
import { PersonalizedSprayItem, PersonalizedFertilizerItem } from "@/types";
import {
  dateFromCropDay,
  getDateInIndia,
  getFertilizerScheduledDate,
  getSprayScheduledDate,
  isValidScheduleDate,
} from "@/lib/schedule-date";
import {
  farmerScheduleView,
  getScheduleDayNumber,
  updateScheduleProgressStatuses,
} from "@/lib/schedule-progress";
import { addFarmerNotification } from "@/lib/farmer-notifications";
import { NewFarmerNotification, ScheduleDayStatus } from "@/types";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string; plotId: string }> }
) {
  try {
    const { id, plotId } = await params;
    const db = await getDb();
    const isAdmin = isAdminRequest(req, db);
    if (!isAdmin && !isFarmerRequest(req, id, db)) {
      return NextResponse.json(
        { success: false, message: "Authentication is required." },
        { status: 401 }
      );
    }
    if (!isAdmin) {
      const subscriptionResponse = await farmerSubscriptionAccessResponse(id);
      if (subscriptionResponse) return subscriptionResponse;
    }

    const farmer = db.farmers.find((entry) => entry.id === id);
    if (!farmer) {
      return NextResponse.json({ success: false, message: "Farmer not found." }, { status: 404 });
    }
    const plot = farmer.plots.find((entry) => entry.id === plotId);
    if (!plot) {
      return NextResponse.json({ success: false, message: "Plot not found." }, { status: 404 });
    }
    if (!isAdmin && plot.isActive === false) {
      return NextResponse.json(
        { success: false, message: "This plot is inactive. Its schedule is unavailable." },
        { status: 403 }
      );
    }

    if (updateScheduleProgressStatuses(db.scheduleProgress, db.farmers)) {
      await saveDb(db);
    }

    const progress =
      db.scheduleProgress.find(
        (entry) =>
          entry.farmerId === id &&
          entry.plotId === plotId &&
          entry.cropId === plot.cropName &&
          entry.masterScheduleId === plot.cropName
      ) || null;
    const totalDaysReleased = progress?.totalDaysReleased ?? 0;
    const currentDate = getDateInIndia();
    const scheduleStartDate = progress?.scheduleStartDate || plot.sowingDate;
    const currentDay = progress?.currentDay ??
      getScheduleDayNumber(scheduleStartDate, currentDate);
    const visiblePlot = isAdmin
      ? plot
      : farmerScheduleView(farmer, db.scheduleProgress).plots.find(
          (entry) => entry.id === plotId
        );
    if (!visiblePlot) {
      return NextResponse.json({ success: false, message: "Plot not found." }, { status: 404 });
    }
    const days = Array.from({ length: totalDaysReleased }, (_, index) => {
      const day = index + 1;
      const cropDayDate = dateFromCropDay(scheduleStartDate, day) || scheduleStartDate;
      const sprays = visiblePlot.spraySchedule.filter((item) => item.day === day);
      const fertilizers = visiblePlot.fertilizerSchedule.filter((item) => item.day === day);
      const scheduledDates = [
        ...sprays.map((item) => getSprayScheduledDate({ sowingDate: scheduleStartDate }, item)),
        ...fertilizers.map((item) => getFertilizerScheduledDate({ sowingDate: scheduleStartDate }, item)),
      ].filter((scheduledDate): scheduledDate is string => scheduledDate !== null);
      const date =
        scheduledDates.length > 0 &&
        scheduledDates.every((scheduledDate) => scheduledDate === scheduledDates[0])
          ? scheduledDates[0]
          : cropDayDate;
      const status: ScheduleDayStatus =
        date < currentDate ? "COMPLETED" : date === currentDate ? "TODAY" : "UPCOMING";
      return {
        day,
        date,
        status,
        sprays,
        fertilizers,
        note:
          db.scheduleDayNotes.find(
            (entry) =>
              entry.farmerId === id && entry.plotId === plotId && entry.day === day
          )?.note || "",
      };
    });

    return NextResponse.json({
      success: true,
      farmerName: farmer.name,
      timeline: {
        plot: {
          id: plot.id,
          plotName: plot.plotName,
          isActive: plot.isActive !== false,
          cropName: plot.cropName,
          sowingDate: plot.sowingDate,
          areaAcre: plot.areaAcre,
          areaGuntha: plot.areaGuntha,
          totalGuntha: plot.totalGuntha,
        },
        progress,
        currentDate,
        currentDay,
        totalDaysReleased,
        remainingDays: Math.max(0, totalDaysReleased - currentDay),
        status: progress?.status || "NOT_RELEASED",
        days,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to load plot schedule.";
    console.error("GET plot schedule failed:", error);
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string; plotId: string }> }
) {
  try {
    const { id, plotId } = await params;
    const db = await getDb();
    if (!isAdminRequest(req, db)) return unauthorizedAdminResponse();
    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "A valid JSON request body is required." },
        { status: 400 }
      );
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { success: false, message: "A valid schedule operation is required." },
        { status: 400 }
      );
    }

    const farmer = db.farmers.find((f) => f.id === id);
    if (!farmer) {
      return NextResponse.json({ success: false, message: "Farmer not found" }, { status: 404 });
    }

    const plot = farmer.plots.find((p) => p.id === plotId);
    if (!plot) {
      return NextResponse.json({ success: false, message: "Plot not found" }, { status: 404 });
    }
    const totalDaysReleased =
      db.scheduleProgress.find(
        (entry) =>
          entry.farmerId === id &&
          entry.plotId === plotId &&
          entry.cropId === plot.cropName &&
          entry.masterScheduleId === plot.cropName
      )?.totalDaysReleased ?? 0;

    // Action types:
    // 1. "UPDATE_SPRAY": replace or update a spray schedule item
    // 2. "ADD_SPRAY": add a new day to spray schedule
    // 3. "DELETE_SPRAY": delete a day from spray schedule
    // 4. "UPDATE_FERTILIZER": update a fertilizer schedule item
    // 5. "ADD_FERTILIZER": add a day to fertilizer schedule
    // 6. "DELETE_FERTILIZER": delete a day from fertilizer schedule
    // 7. "RESET_TO_MASTER": re-clone standard template for this plot
    // 8. "SAVE_DAY_NOTE": save or clear an admin note for a released day

    const { action, item, itemId, type } = body;
    const notificationContext = {
      farmerId: id,
      plotId,
      plotName: plot.plotName,
      cropName: plot.cropName,
    };
    const getVisibleNotificationDay = (
      nextDay: number,
      previousDay?: number
    ): number | undefined => {
      if (nextDay <= totalDaysReleased) return nextDay;
      if (previousDay !== undefined && previousDay <= totalDaysReleased) {
        return previousDay;
      }
      return undefined;
    };
    let scheduleNotification: NewFarmerNotification | null = null;
    const supportedActions = [
      "UPDATE_SPRAY",
      "ADD_SPRAY",
      "DELETE_SPRAY",
      "UPDATE_FERTILIZER",
      "ADD_FERTILIZER",
      "DELETE_FERTILIZER",
      "RESET_TO_MASTER",
      "TOGGLE_COMPLETED",
      "SAVE_DAY_NOTE",
      "COPY_DAY",
    ];
    if (!supportedActions.includes(action)) {
      return NextResponse.json(
        { success: false, message: "Unsupported plot schedule action." },
        { status: 400 }
      );
    }

    if (
      ["ADD_SPRAY", "UPDATE_SPRAY", "ADD_FERTILIZER", "UPDATE_FERTILIZER"].includes(action) &&
      (!item ||
        typeof item !== "object" ||
        !Number.isInteger(Number(item.day)) ||
        Number(item.day) < 1 ||
        (item.scheduledDate !== undefined && !isValidScheduleDate(item.scheduledDate)))
    ) {
      return NextResponse.json(
        { success: false, message: "A positive whole-number day and valid scheduled date are required." },
        { status: 400 }
      );
    }

    if (action === "COPY_DAY") {
      const sourceDay = Number(body.sourceDay);
      const targetDay = Number(body.targetDay);
      if (
        !Number.isInteger(sourceDay) ||
        !Number.isInteger(targetDay) ||
        sourceDay < 1 ||
        targetDay < 1 ||
        sourceDay > totalDaysReleased ||
        targetDay > totalDaysReleased ||
        sourceDay === targetDay
      ) {
        return NextResponse.json(
          { success: false, message: "Choose two different released schedule days." },
          { status: 400 }
        );
      }

      const scheduleStartDate =
        db.scheduleProgress.find(
          (entry) =>
            entry.farmerId === id &&
            entry.plotId === plotId &&
            entry.cropId === plot.cropName &&
            entry.masterScheduleId === plot.cropName
        )?.scheduleStartDate || plot.sowingDate;
      const scheduledDate = dateFromCropDay(scheduleStartDate, targetDay);
      if (!scheduledDate) {
        return NextResponse.json(
          { success: false, message: "The destination schedule day has no valid date." },
          { status: 400 }
        );
      }

      const removedSprays = plot.spraySchedule.filter((entry) => entry.day === targetDay);
      const removedFertilizers = plot.fertilizerSchedule.filter((entry) => entry.day === targetDay);
      const movedSprays = plot.spraySchedule.filter((entry) => entry.day === sourceDay);
      const movedFertilizers = plot.fertilizerSchedule.filter((entry) => entry.day === sourceDay);
      const copiedSprays: PersonalizedSprayItem[] = plot.spraySchedule
        .filter((entry) => entry.day === sourceDay)
        .map((entry) => ({
          ...entry,
          id: `psp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          day: targetDay,
          scheduledDate,
          isCompleted: false,
        }));
      const copiedFertilizers: PersonalizedFertilizerItem[] = plot.fertilizerSchedule
        .filter((entry) => entry.day === sourceDay)
        .map((entry) => ({
          ...entry,
          id: `pfr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          day: targetDay,
          scheduledDate,
          isCompleted: false,
        }));

      plot.spraySchedule = [
        ...plot.spraySchedule.filter(
          (entry) => entry.day !== targetDay && entry.day !== sourceDay
        ),
        ...copiedSprays,
      ].sort((a, b) =>
        (getSprayScheduledDate(plot, a) || "").localeCompare(
          getSprayScheduledDate(plot, b) || ""
        )
      );
      plot.fertilizerSchedule = [
        ...plot.fertilizerSchedule.filter(
          (entry) => entry.day !== targetDay && entry.day !== sourceDay
        ),
        ...copiedFertilizers,
      ].sort((a, b) =>
        (getFertilizerScheduledDate(plot, a) || "").localeCompare(
          getFertilizerScheduledDate(plot, b) || ""
        )
      );

      for (const entry of removedSprays) {
        addFarmerNotification(db, {
          ...notificationContext,
          kind: "SCHEDULE_ITEM",
          action: "REMOVED",
          itemType: "SPRAY",
          day: targetDay,
          itemName: entry.medicineName,
        });
      }
      for (const entry of removedFertilizers) {
        addFarmerNotification(db, {
          ...notificationContext,
          kind: "SCHEDULE_ITEM",
          action: "REMOVED",
          itemType: "FERTILIZER",
          day: targetDay,
          itemName: entry.fertilizerName,
        });
      }
      for (const entry of movedSprays) {
        addFarmerNotification(db, {
          ...notificationContext,
          kind: "SCHEDULE_ITEM",
          action: "REMOVED",
          itemType: "SPRAY",
          day: sourceDay,
          itemName: entry.medicineName,
        });
      }
      for (const entry of movedFertilizers) {
        addFarmerNotification(db, {
          ...notificationContext,
          kind: "SCHEDULE_ITEM",
          action: "REMOVED",
          itemType: "FERTILIZER",
          day: sourceDay,
          itemName: entry.fertilizerName,
        });
      }
      for (const entry of copiedSprays) {
        addFarmerNotification(db, {
          ...notificationContext,
          kind: "SCHEDULE_ITEM",
          action: "ADDED",
          itemType: "SPRAY",
          day: targetDay,
          itemName: entry.medicineName,
        });
      }
      for (const entry of copiedFertilizers) {
        addFarmerNotification(db, {
          ...notificationContext,
          kind: "SCHEDULE_ITEM",
          action: "ADDED",
          itemType: "FERTILIZER",
          day: targetDay,
          itemName: entry.fertilizerName,
        });
      }

      const sourceNote =
        db.scheduleDayNotes.find(
          (entry) =>
            entry.farmerId === id && entry.plotId === plotId && entry.day === sourceDay
        )?.note.trim() || "";
      const targetNoteIndex = db.scheduleDayNotes.findIndex(
        (entry) =>
          entry.farmerId === id && entry.plotId === plotId && entry.day === targetDay
      );
      const previousNote =
        targetNoteIndex === -1 ? "" : db.scheduleDayNotes[targetNoteIndex].note;
      if (sourceNote) {
        const copiedNote = {
          id:
            targetNoteIndex === -1
              ? `sdn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
              : db.scheduleDayNotes[targetNoteIndex].id,
          farmerId: id,
          plotId,
          day: targetDay,
          note: sourceNote,
          updatedAt: new Date().toISOString(),
        };
        if (targetNoteIndex === -1) {
          db.scheduleDayNotes.push(copiedNote);
        } else {
          db.scheduleDayNotes[targetNoteIndex] = copiedNote;
        }
      } else if (targetNoteIndex !== -1) {
        db.scheduleDayNotes.splice(targetNoteIndex, 1);
      }

      const remainingSourceNoteIndex = db.scheduleDayNotes.findIndex(
        (entry) =>
          entry.farmerId === id && entry.plotId === plotId && entry.day === sourceDay
      );
      if (remainingSourceNoteIndex !== -1) {
        db.scheduleDayNotes.splice(remainingSourceNoteIndex, 1);
      }

      if (previousNote !== sourceNote) {
        addFarmerNotification(db, {
          ...notificationContext,
          kind: "SCHEDULE_NOTE",
          action: !previousNote ? "ADDED" : !sourceNote ? "REMOVED" : "UPDATED",
          day: targetDay,
          note: sourceNote || undefined,
        });
      }
      if (sourceNote) {
        addFarmerNotification(db, {
          ...notificationContext,
          kind: "SCHEDULE_NOTE",
          action: "REMOVED",
          day: sourceDay,
        });
      }

      await saveDb(db);
      return NextResponse.json({
        success: true,
        message: "Schedule day moved, replacing the destination day.",
        plot,
      });
    }

    if (action === "SAVE_DAY_NOTE") {
      const day = Number(body.day);
      if (!Number.isInteger(day) || day < 1 || day > totalDaysReleased) {
        return NextResponse.json(
          { success: false, message: "Choose a released schedule day." },
          { status: 400 }
        );
      }
      if (typeof body.note !== "string" || body.note.length > 2000) {
        return NextResponse.json(
          { success: false, message: "A note of up to 2,000 characters is allowed." },
          { status: 400 }
        );
      }

      const existingNoteIndex = db.scheduleDayNotes.findIndex(
        (entry) =>
          entry.farmerId === id && entry.plotId === plotId && entry.day === day
      );
      const previousNote =
        existingNoteIndex === -1
          ? ""
          : db.scheduleDayNotes[existingNoteIndex].note;
      const note = body.note.trim();
      if (!note) {
        if (existingNoteIndex !== -1) {
          db.scheduleDayNotes.splice(existingNoteIndex, 1);
        }
      } else {
        const savedNote = {
          id:
            existingNoteIndex !== -1
              ? db.scheduleDayNotes[existingNoteIndex].id
              : `sdn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          farmerId: id,
          plotId,
          day,
          note,
          updatedAt: new Date().toISOString(),
        };
        if (existingNoteIndex !== -1) {
          db.scheduleDayNotes[existingNoteIndex] = savedNote;
        } else {
          db.scheduleDayNotes.push(savedNote);
        }
      }

      if (previousNote !== note) {
        addFarmerNotification(db, {
          farmerId: id,
          plotId,
          plotName: plot.plotName,
          cropName: plot.cropName,
          kind: "SCHEDULE_NOTE",
          action: !previousNote ? "ADDED" : !note ? "REMOVED" : "UPDATED",
          day,
          note: note || undefined,
        });
      }

      await saveDb(db);
      return NextResponse.json({
        success: true,
        message: "Schedule day note saved.",
        plot,
      });
    }

    if (action === "RESET_TO_MASTER") {
      const cloned = cloneMasterScheduleForPlot(
        plot.cropName,
        plot.sowingDate,
        db.masterSchedules
      );
      plot.spraySchedule = cloned.spray;
      plot.fertilizerSchedule = cloned.fertilizer;
      if (totalDaysReleased > 0) {
        addFarmerNotification(db, {
          farmerId: id,
          plotId,
          plotName: plot.plotName,
          cropName: plot.cropName,
          kind: "SCHEDULE_RESET",
        });
      }
      await saveDb(db);
      return NextResponse.json({
        success: true,
        message: "Plot schedule reset to master template",
        plot,
      });
    }

    if (action === "ADD_SPRAY") {
      const newItem: PersonalizedSprayItem = {
        id: `psp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        day: Number(item.day),
        scheduledDate: isValidScheduleDate(item.scheduledDate) ? item.scheduledDate : undefined,
        time: item.time || "Morning",
        medicineId: item.medicineId || "",
        medicineName: item.medicineName || "",
        quantity: String(item.quantity || "0"),
        unit: item.unit || "ml",
        waterQuantity: item.waterQuantity || "15 Litres",
        note: item.note || "",
        isCompleted: false,
      };
      plot.spraySchedule.push(newItem);
      scheduleNotification = {
        ...notificationContext,
        kind: "SCHEDULE_ITEM",
        action: "ADDED",
        itemType: "SPRAY",
        day: newItem.day,
        itemName: newItem.medicineName,
      };
      // Sort by day ascending
      plot.spraySchedule.sort((a, b) =>
        (getSprayScheduledDate(plot, a) || "").localeCompare(
          getSprayScheduledDate(plot, b) || ""
        )
      );
    } else if (action === "UPDATE_SPRAY") {
      const index = plot.spraySchedule.findIndex((s) => s.id === item.id);
      if (index === -1) {
        return NextResponse.json(
          { success: false, message: "Spray schedule item was not found." },
          { status: 404 }
        );
      }
      const previousItem = plot.spraySchedule[index];
      const notificationDay = getVisibleNotificationDay(
        Number(item.day),
        previousItem.day
      );
      plot.spraySchedule[index] = {
        ...plot.spraySchedule[index],
        ...item,
        day: Number(item.day),
        scheduledDate: isValidScheduleDate(item.scheduledDate) ? item.scheduledDate : undefined,
      };
      scheduleNotification =
        notificationDay === undefined
          ? null
          : {
              ...notificationContext,
              kind: "SCHEDULE_ITEM",
              action: "UPDATED",
              itemType: "SPRAY",
              day: notificationDay,
              itemName:
                plot.spraySchedule[index].day <= totalDaysReleased
                  ? plot.spraySchedule[index].medicineName
                  : undefined,
            };
      plot.spraySchedule.sort((a, b) =>
        (getSprayScheduledDate(plot, a) || "").localeCompare(
          getSprayScheduledDate(plot, b) || ""
        )
      );
    } else if (action === "DELETE_SPRAY") {
      const deletedItem = plot.spraySchedule.find((s) => s.id === itemId);
      const originalLength = plot.spraySchedule.length;
      plot.spraySchedule = plot.spraySchedule.filter((s) => s.id !== itemId);
      if (plot.spraySchedule.length === originalLength) {
        return NextResponse.json(
          { success: false, message: "Spray schedule item was not found." },
          { status: 404 }
        );
      }
      if (deletedItem) {
        scheduleNotification = {
          ...notificationContext,
          kind: "SCHEDULE_ITEM",
          action: "REMOVED",
          itemType: "SPRAY",
          day: deletedItem.day,
          itemName: deletedItem.medicineName,
        };
      }
    } else if (action === "ADD_FERTILIZER") {
      const newItem: PersonalizedFertilizerItem = {
        id: `pfr-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        day: Number(item.day),
        scheduledDate: isValidScheduleDate(item.scheduledDate) ? item.scheduledDate : undefined,
        stage: item.stage || "Growth",
        fertilizerId: item.fertilizerId || "",
        fertilizerName: item.fertilizerName || "",
        quantity: String(item.quantity || "0"),
        unit: item.unit || "kg",
        applicationMethod: item.applicationMethod || "Drip Irrigation",
        waterQuantity: item.waterQuantity || "",
        note: item.note || "",
        isCompleted: false,
      };
      plot.fertilizerSchedule.push(newItem);
      scheduleNotification = {
        ...notificationContext,
        kind: "SCHEDULE_ITEM",
        action: "ADDED",
        itemType: "FERTILIZER",
        day: newItem.day,
        itemName: newItem.fertilizerName,
      };
      plot.fertilizerSchedule.sort((a, b) =>
        (getFertilizerScheduledDate(plot, a) || "").localeCompare(
          getFertilizerScheduledDate(plot, b) || ""
        )
      );
    } else if (action === "UPDATE_FERTILIZER") {
      const index = plot.fertilizerSchedule.findIndex((f) => f.id === item.id);
      if (index === -1) {
        return NextResponse.json(
          { success: false, message: "Fertilizer schedule item was not found." },
          { status: 404 }
        );
      }
      const previousItem = plot.fertilizerSchedule[index];
      const notificationDay = getVisibleNotificationDay(
        Number(item.day),
        previousItem.day
      );
      plot.fertilizerSchedule[index] = {
        ...plot.fertilizerSchedule[index],
        ...item,
        day: Number(item.day),
        scheduledDate: isValidScheduleDate(item.scheduledDate) ? item.scheduledDate : undefined,
      };
      scheduleNotification =
        notificationDay === undefined
          ? null
          : {
              ...notificationContext,
              kind: "SCHEDULE_ITEM",
              action: "UPDATED",
              itemType: "FERTILIZER",
              day: notificationDay,
              itemName:
                plot.fertilizerSchedule[index].day <= totalDaysReleased
                  ? plot.fertilizerSchedule[index].fertilizerName
                  : undefined,
            };
      plot.fertilizerSchedule.sort((a, b) =>
        (getFertilizerScheduledDate(plot, a) || "").localeCompare(
          getFertilizerScheduledDate(plot, b) || ""
        )
      );
    } else if (action === "DELETE_FERTILIZER") {
      const deletedItem = plot.fertilizerSchedule.find((f) => f.id === itemId);
      const originalLength = plot.fertilizerSchedule.length;
      plot.fertilizerSchedule = plot.fertilizerSchedule.filter((f) => f.id !== itemId);
      if (plot.fertilizerSchedule.length === originalLength) {
        return NextResponse.json(
          { success: false, message: "Fertilizer schedule item was not found." },
          { status: 404 }
        );
      }
      if (deletedItem) {
        scheduleNotification = {
          ...notificationContext,
          kind: "SCHEDULE_ITEM",
          action: "REMOVED",
          itemType: "FERTILIZER",
          day: deletedItem.day,
          itemName: deletedItem.fertilizerName,
        };
      }
    } else if (action === "TOGGLE_COMPLETED") {
      if (type !== "spray" && type !== "fertilizer") {
        return NextResponse.json(
          { success: false, message: "Schedule type must be spray or fertilizer." },
          { status: 400 }
        );
      }
      if (type === "spray") {
        const target = plot.spraySchedule.find((s) => s.id === itemId);
        if (!target) {
          return NextResponse.json(
            { success: false, message: "Spray schedule item was not found." },
            { status: 404 }
          );
        }
        target.isCompleted = !target.isCompleted;
      } else {
        const target = plot.fertilizerSchedule.find((f) => f.id === itemId);
        if (!target) {
          return NextResponse.json(
            { success: false, message: "Fertilizer schedule item was not found." },
            { status: 404 }
          );
        }
        target.isCompleted = !target.isCompleted;
      }
    }

    if (
      scheduleNotification?.kind === "SCHEDULE_ITEM" &&
      scheduleNotification.day <= totalDaysReleased
    ) {
      addFarmerNotification(db, scheduleNotification);
    }

    await saveDb(db);

    return NextResponse.json({
      success: true,
      message: "Personalized schedule updated successfully for this plot only",
      plot,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
