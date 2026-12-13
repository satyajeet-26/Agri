import { supabaseRequest } from "@/lib/db";

export interface SubscriptionPlan {
  id: number;
  plan_amount: number;
  currency: "INR";
  duration_years: 1;
  updated_by: string | null;
  updated_at: string;
}

export interface FarmerSubscription {
  id: string;
  farmer_id: string;
  plan_amount: number;
  status: "active" | "expired";
  start_date: string;
  expiry_date: string;
  last_payment_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPayment {
  id: string;
  farmer_id: string;
  subscription_id: string | null;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  amount: number;
  currency: "INR";
  payment_status: "pending" | "authorized" | "captured" | "failed";
  failure_reason: string | null;
  captured_at: string | null;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
  attempts?: SubscriptionPaymentAttempt[];
}

export interface SubscriptionPaymentAttempt {
  id: string;
  subscription_payment_id: string;
  razorpay_payment_id: string;
  amount: number;
  currency: "INR";
  payment_status: "authorized" | "captured" | "failed";
  failure_reason: string | null;
  captured_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionNotification {
  id: string;
  farmer_id: string;
  subscription_id: string;
  notification_type: "EXPIRY_30_DAYS" | "EXPIRY_7_DAYS" | "EXPIRY_1_DAY" | "EXPIRY_DAY";
  notification_channel: "IN_APP" | "WHATSAPP";
  subscription_expiry_date: string;
  scheduled_at: string;
  sent_at: string | null;
  status: "pending" | "processing" | "sent" | "failed" | "cancelled";
  error_message: string | null;
}

export interface SubscriptionAdminAudit {
  id: string;
  farmer_id: string;
  admin_email: string;
  action: "GRANT" | "EXTEND" | "REVOKE";
  reason: string;
  previous_start_date: string | null;
  previous_expiry_date: string | null;
  new_start_date: string;
  new_expiry_date: string;
  created_at: string;
}

export class SubscriptionStorageNotConfiguredError extends Error {
  constructor() {
    super(
      "Subscription storage is not configured. Configure Supabase and apply the farmer-subscriptions migration."
    );
    this.name = "SubscriptionStorageNotConfiguredError";
  }
}

function getSubscriptionDatabaseConfig() {
  const url = (
    process.env.PAYMENT_SUPABASE_URL?.trim() || process.env.SUPABASE_URL?.trim()
  )?.replace(/\/+$/, "");
  const serviceRoleKey =
    process.env.PAYMENT_SUPABASE_SECRET_KEY?.trim() ||
    process.env.PAYMENT_SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    throw new SubscriptionStorageNotConfiguredError();
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new SubscriptionStorageNotConfiguredError();
  }
  if (parsedUrl.protocol !== "https:") {
    throw new SubscriptionStorageNotConfiguredError();
  }

  return { url, serviceRoleKey };
}

async function databaseRequest(path: string, init?: RequestInit): Promise<Response> {
  const config = getSubscriptionDatabaseConfig();
  return supabaseRequest(config.url, config.serviceRoleKey, path, init);
}

async function readRows<T>(path: string): Promise<T[]> {
  const response = await databaseRequest(path);
  const result: unknown = await response.json();
  if (!Array.isArray(result)) {
    throw new Error("Supabase returned an invalid subscription response.");
  }
  return result as T[];
}

async function readAllRows<T>(table: string, query: URLSearchParams): Promise<T[]> {
  const output: T[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const pageQuery = new URLSearchParams(query);
    pageQuery.set("limit", String(pageSize));
    pageQuery.set("offset", String(offset));
    const page = await readRows<T>(`${table}?${pageQuery.toString()}`);
    output.push(...page);
    if (page.length < pageSize) return output;
  }
}

async function insertRow<T>(table: string, value: Record<string, unknown>): Promise<T> {
  const response = await databaseRequest(`${table}?select=*`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(value),
  });
  const result: unknown = await response.json();
  if (!Array.isArray(result) || !result[0]) {
    throw new Error("Supabase did not return the saved subscription record.");
  }
  return result[0] as T;
}

async function rpc<T>(functionName: string, args: Record<string, unknown>): Promise<T> {
  const response = await databaseRequest(`rpc/${functionName}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  return (await response.json()) as T;
}

export async function ensureSubscriptionFarmerReferences(farmerIds: string[]): Promise<void> {
  const uniqueIds = [...new Set(farmerIds.filter((id) => id.trim()))];
  if (uniqueIds.length === 0) return;
  await databaseRequest("subscription_farmer_refs?on_conflict=farmer_id", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "resolution=ignore-duplicates,return=minimal",
    },
    body: JSON.stringify(uniqueIds.map((farmer_id) => ({ farmer_id }))),
  });
}

export async function getSubscriptionPlan(): Promise<SubscriptionPlan> {
  const rows = await readRows<SubscriptionPlan>(
    "subscription_plans?id=eq.1&select=id,plan_amount,currency,duration_years,updated_by,updated_at&limit=1"
  );
  if (!rows[0]) throw new Error("Subscription plan configuration was not found.");
  return rows[0];
}

export async function updateSubscriptionPlan(
  amount: number,
  adminEmail: string
): Promise<SubscriptionPlan> {
  const response = await databaseRequest("subscription_plans?id=eq.1&select=*", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      plan_amount: amount,
      currency: "INR",
      updated_by: adminEmail,
      updated_at: new Date().toISOString(),
    }),
  });
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || !rows[0]) {
    throw new Error("Subscription plan configuration could not be updated.");
  }
  return rows[0] as SubscriptionPlan;
}

export async function getFarmerSubscription(
  farmerId: string
): Promise<FarmerSubscription | null> {
  const query = new URLSearchParams({
    select: "id,farmer_id,plan_amount,status,start_date,expiry_date,last_payment_id,created_at,updated_at",
    farmer_id: `eq.${farmerId}`,
    limit: "1",
  });
  const rows = await readRows<FarmerSubscription>(`farmer_subscriptions?${query}`);
  return rows[0] || null;
}

export async function listFarmerSubscriptions(): Promise<FarmerSubscription[]> {
  const query = new URLSearchParams({
    select: "id,farmer_id,plan_amount,status,start_date,expiry_date,last_payment_id,created_at,updated_at",
    order: "expiry_date.asc",
  });
  return readAllRows<FarmerSubscription>("farmer_subscriptions", query);
}

export async function createSubscriptionPaymentOrder(input: {
  farmerId: string;
  orderId: string;
  amount: number;
  currency: "INR";
}): Promise<SubscriptionPayment> {
  return insertRow<SubscriptionPayment>("subscription_payments", {
    farmer_id: input.farmerId,
    razorpay_order_id: input.orderId,
    amount: input.amount,
    currency: input.currency,
    payment_status: "pending",
  });
}

export async function listPendingSubscriptionPayments(
  farmerId: string
): Promise<SubscriptionPayment[]> {
  const query = new URLSearchParams({
    select: "id,farmer_id,subscription_id,razorpay_order_id,razorpay_payment_id,amount,currency,payment_status,failure_reason,captured_at,activated_at,created_at,updated_at",
    farmer_id: `eq.${farmerId}`,
    payment_status: "in.(pending,authorized)",
    order: "created_at.desc",
    limit: "10",
  });
  return readRows<SubscriptionPayment>(`subscription_payments?${query}`);
}

export async function getSubscriptionPaymentByOrder(
  orderId: string,
  farmerId?: string
): Promise<SubscriptionPayment | null> {
  const query = new URLSearchParams({
    select: "id,farmer_id,subscription_id,razorpay_order_id,razorpay_payment_id,amount,currency,payment_status,failure_reason,captured_at,activated_at,created_at,updated_at",
    razorpay_order_id: `eq.${orderId}`,
    limit: "1",
  });
  if (farmerId) query.set("farmer_id", `eq.${farmerId}`);
  const rows = await readRows<SubscriptionPayment>(`subscription_payments?${query}`);
  return rows[0] || null;
}

export async function listSubscriptionPayments(
  farmerId?: string
): Promise<SubscriptionPayment[]> {
  const query = new URLSearchParams({
    select: "id,farmer_id,subscription_id,razorpay_order_id,razorpay_payment_id,amount,currency,payment_status,failure_reason,captured_at,activated_at,created_at,updated_at",
    order: "created_at.desc",
  });
  if (farmerId) query.set("farmer_id", `eq.${farmerId}`);
  const payments = await readAllRows<SubscriptionPayment>("subscription_payments", query);
  if (payments.length === 0) return payments;

  const ids = payments.map((payment) => payment.id);
  const attempts = await readAllRows<SubscriptionPaymentAttempt>(
    "subscription_payment_attempts",
    new URLSearchParams({
      select: "id,subscription_payment_id,razorpay_payment_id,amount,currency,payment_status,failure_reason,captured_at,created_at,updated_at",
      subscription_payment_id: `in.(${ids.join(",")})`,
      order: "created_at.desc",
    })
  );
  const attemptsByPayment = new Map<string, SubscriptionPaymentAttempt[]>();
  for (const attempt of attempts) {
    const existing = attemptsByPayment.get(attempt.subscription_payment_id) || [];
    existing.push(attempt);
    attemptsByPayment.set(attempt.subscription_payment_id, existing);
  }
  return payments.map((payment) => ({
    ...payment,
    attempts: attemptsByPayment.get(payment.id) || [],
  }));
}

export async function listSubscriptionNotifications(
  farmerId: string
): Promise<SubscriptionNotification[]> {
  const query = new URLSearchParams({
    select: "id,farmer_id,subscription_id,notification_type,notification_channel,subscription_expiry_date,scheduled_at,sent_at,status,error_message",
    farmer_id: `eq.${farmerId}`,
    notification_channel: "eq.IN_APP",
    status: "eq.sent",
    order: "sent_at.desc",
    limit: "30",
  });
  return readRows<SubscriptionNotification>(`subscription_notifications?${query}`);
}

export async function listSubscriptionAdminAudit(): Promise<SubscriptionAdminAudit[]> {
  const query = new URLSearchParams({
    select: "id,farmer_id,admin_email,action,reason,previous_start_date,previous_expiry_date,new_start_date,new_expiry_date,created_at",
    order: "created_at.desc",
    limit: "100",
  });
  return readRows<SubscriptionAdminAudit>(`subscription_admin_audit?${query}`);
}

export async function getLatestFarmerSubscriptionGrant(
  farmerId: string
): Promise<SubscriptionAdminAudit | null> {
  const query = new URLSearchParams({
    select: "id,farmer_id,admin_email,action,reason,previous_start_date,previous_expiry_date,new_start_date,new_expiry_date,created_at",
    farmer_id: `eq.${farmerId}`,
    action: "in.(GRANT,EXTEND)",
    order: "created_at.desc,id.desc",
    limit: "1",
  });
  const rows = await readRows<SubscriptionAdminAudit>(
    `subscription_admin_audit?${query}`
  );
  return rows[0] || null;
}

export async function listFarmerSubscriptionGrantReferences(): Promise<
  Array<Pick<SubscriptionAdminAudit, "farmer_id" | "new_expiry_date">>
> {
  const query = new URLSearchParams({
    select: "farmer_id,new_expiry_date,created_at,id",
    action: "in.(GRANT,EXTEND)",
    order: "created_at.desc,id.desc",
  });
  return readAllRows<
    Pick<SubscriptionAdminAudit, "farmer_id" | "new_expiry_date">
  >("subscription_admin_audit", query);
}

export async function activateSubscriptionPayment(input: {
  orderId: string;
  paymentId: string;
  amount: number;
  currency: string;
  paidAt: string;
}): Promise<{
  activated: boolean;
  duplicate: boolean;
  subscriptionId: string;
  startDate: string;
  expiryDate: string;
}> {
  return rpc("activate_subscription_payment", {
    p_order_id: input.orderId,
    p_payment_id: input.paymentId,
    p_amount: input.amount,
    p_currency: input.currency,
    p_paid_at: input.paidAt,
  });
}

export async function processSubscriptionWebhook(input: {
  eventId: string;
  eventType: string;
  orderId: string | null;
  paymentId: string | null;
  amount: number | null;
  currency: string | null;
  paidAt: string | null;
  errorMessage: string | null;
}): Promise<{ processed: boolean; duplicate: boolean }> {
  return rpc("process_subscription_webhook", {
    p_event_id: input.eventId,
    p_event_type: input.eventType,
    p_order_id: input.orderId,
    p_payment_id: input.paymentId,
    p_amount: input.amount,
    p_currency: input.currency,
    p_paid_at: input.paidAt,
    p_error_message: input.errorMessage,
  });
}

export async function grantFarmerSubscription(input: {
  farmerId: string;
  adminEmail: string;
  reason: string;
  durationMonths?: number;
}): Promise<{
  subscriptionId: string;
  action: "GRANT" | "EXTEND";
  startDate: string;
  expiryDate: string;
}> {
  return rpc("grant_farmer_subscription", {
    p_farmer_id: input.farmerId,
    p_admin_email: input.adminEmail,
    p_reason: input.reason,
    p_duration_months: input.durationMonths ?? 12,
  });
}

export async function revokeFarmerSubscription(input: {
  farmerId: string;
  adminEmail: string;
  reason: string;
}): Promise<{
  revoked: boolean;
  stillActive?: boolean;
  expiryDate?: string;
}> {
  return rpc("revoke_farmer_subscription", {
    p_farmer_id: input.farmerId,
    p_admin_email: input.adminEmail,
    p_reason: input.reason,
  });
}

export async function cancelFarmerSubscription(input: {
  farmerId: string;
  adminEmail: string;
  reason: string;
}): Promise<{
  cancelled: boolean;
  expiryDate?: string;
}> {
  return rpc("cancel_farmer_subscription", {
    p_farmer_id: input.farmerId,
    p_admin_email: input.adminEmail,
    p_reason: input.reason,
  });
}

export async function claimSubscriptionNotifications(
  limit: number
): Promise<SubscriptionNotification[]> {
  const response = await databaseRequest("rpc/claim_subscription_notifications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_limit: limit }),
  });
  const result: unknown = await response.json();
  if (!Array.isArray(result)) {
    throw new Error("Supabase returned an invalid reminder batch.");
  }
  return result as SubscriptionNotification[];
}

export async function finishSubscriptionNotification(
  notificationId: string,
  success: boolean,
  errorMessage?: string
): Promise<boolean> {
  return rpc("finish_subscription_notification", {
    p_notification_id: notificationId,
    p_success: success,
    p_error_message: errorMessage || null,
  });
}
