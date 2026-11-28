import { randomUUID } from "crypto";
import { DatabaseSchema, FarmerNotification, NewFarmerNotification } from "@/types";

const MAX_NOTIFICATIONS_PER_FARMER = 20;

export function addFarmerNotification(
  db: DatabaseSchema,
  notification: NewFarmerNotification
): void {
  const existingForFarmer = db.farmerNotifications.filter(
    (entry) => entry.farmerId === notification.farmerId
  );
  const retainedForFarmer = existingForFarmer.slice(
    -(MAX_NOTIFICATIONS_PER_FARMER - 1)
  );
  const others = db.farmerNotifications.filter(
    (entry) => entry.farmerId !== notification.farmerId
  );
  const nextNotification: FarmerNotification = {
    ...notification,
    id: `fn-${randomUUID()}`,
    createdAt: new Date().toISOString(),
  };

  db.farmerNotifications = [...others, ...retainedForFarmer, nextNotification];
}
