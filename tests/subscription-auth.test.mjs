import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

const nextServerStub = { NextResponse: { json: () => ({}) } };
const { isAdminRequest } = loadTypeScriptModule("../src/lib/admin-auth.ts", {
  "next/server": nextServerStub,
});
const { isFarmerRequest } = loadTypeScriptModule("../src/lib/farmer-auth.ts", {
  "next/server": nextServerStub,
});

process.env.FARMER_SESSION_SECRET = "test-farmer-secret";
process.env.ADMIN_SESSION_SECRET = "test-admin-secret";
delete process.env.SUPABASE_SECRET_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const db = {
  admin: {
    sessionSecret: "test-database-session",
    passwordHash: "unused-test-hash",
  },
};

function sign(value, key, prefix) {
  return createHmac("sha256", key).update(`${prefix}:${value}`).digest("hex");
}

function farmerRequest(farmerId, expiresAt = Math.floor(Date.now() / 1000) + 60) {
  const payload = Buffer.from(JSON.stringify({ farmerId, expiresAt })).toString("base64url");
  const signature = sign(
    payload,
    `${process.env.FARMER_SESSION_SECRET}:${db.admin.sessionSecret}`,
    "farmer"
  );
  return new Request("https://agri.example/api/farmers/farmer-a", {
    headers: { cookie: `agri_farmer_session=${payload}.${signature}` },
  });
}

function adminRequest(expiresAt = String(Math.floor(Date.now() / 1000) + 60)) {
  const signature = sign(
    expiresAt,
    `${process.env.ADMIN_SESSION_SECRET}:${db.admin.sessionSecret}`,
    "admin"
  );
  return new Request("https://agri.example/api/admin/subscriptions", {
    headers: { cookie: `agri_admin_session=${expiresAt}.${signature}` },
  });
}

test("farmer sessions cannot be used to access another farmer ID", () => {
  const request = farmerRequest("farmer-a");
  assert.equal(isFarmerRequest(request, "farmer-a", db), true);
  assert.equal(isFarmerRequest(request, "farmer-b", db), false);
});

test("expired farmer sessions are rejected", () => {
  const request = farmerRequest("farmer-a", Math.floor(Date.now() / 1000) - 1);
  assert.equal(isFarmerRequest(request, "farmer-a", db), false);
});

test("admin session is accepted only with its signed cookie", () => {
  assert.equal(isAdminRequest(adminRequest(), db), true);
  assert.equal(isAdminRequest(new Request("https://agri.example/api/admin/subscriptions"), db), false);
});
