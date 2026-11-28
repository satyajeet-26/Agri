import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  ADMIN_SESSION_COOKIE,
  isAdminRequest,
} from "@/lib/admin-auth";
import {
  getFarmerSession,
} from "@/lib/farmer-auth";
import { farmerScheduleView } from "@/lib/schedule-progress";

function hasCookie(request: Request, name: string): boolean {
  return (request.headers.get("cookie") || "")
    .split(";")
    .some((part) => part.trim().startsWith(`${name}=`));
}

function jsonResponse(body: object): NextResponse {
  return NextResponse.json(body, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request) {
  const db = await getDb();

  if (
    hasCookie(request, ADMIN_SESSION_COOKIE) &&
    isAdminRequest(request, db)
  ) {
    return jsonResponse({
      success: true,
      authenticated: true,
      role: "ADMIN",
      user: {
        email: db.admin.email,
        name: db.shop.ownerName || "Admin",
        shopName: db.shop.name,
      },
    });
  }

  const farmerSession = getFarmerSession(request, db);
  if (farmerSession) {
    const farmer = db.farmers.find(
      (candidate) =>
        candidate.id === farmerSession.farmerId && candidate.isActive
    );

    if (farmer) {
      return jsonResponse({
        success: true,
        authenticated: true,
        role: "FARMER",
        user: {
          id: farmer.id,
          name: farmer.name,
          mobile: farmer.mobile,
          whatsapp: farmer.whatsapp,
          village: farmer.village,
          taluka: farmer.taluka,
          district: farmer.district,
          plots: farmerScheduleView(farmer, db.scheduleProgress).plots,
        },
      });
    }
  }

  return jsonResponse({ success: true, authenticated: false });
}
