import * as webpushModule from "web-push";
import { query } from "@/lib/db";

type WebPushClient = typeof webpushModule;
const wp: WebPushClient =
  ((webpushModule as unknown as { default?: WebPushClient }).default || webpushModule);

const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
const rawSubject = (process.env.VAPID_SUBJECT || "mailto:admin@hrpays.app").trim();
const subject =
  rawSubject.startsWith("mailto:") || rawSubject.startsWith("https://")
    ? rawSubject
    : `mailto:${rawSubject}`;

let configured = false;
let lastPushError = "";

export function getPushDiagnostics() {
  return {
    hasPublicKey: Boolean(publicKey),
    hasPrivateKey: Boolean(privateKey),
    subject,
    lastError: lastPushError,
  };
}

function ensureVapidConfigured(): boolean {
  if (!publicKey || !privateKey) {
    lastPushError = "Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY";
    return false;
  }
  if (!wp || typeof wp.setVapidDetails !== "function" || typeof wp.sendNotification !== "function") {
    lastPushError = "web-push module failed to load in runtime";
    return false;
  }
  if (!configured) {
    try {
      wp.setVapidDetails(subject, publicKey, privateKey);
      configured = true;
      lastPushError = "";
    } catch (err) {
      lastPushError = err instanceof Error ? err.message : "Invalid VAPID configuration";
      return false;
    }
  }
  return true;
}

let tableReady = false;
export async function ensurePushTable(): Promise<void> {
  if (tableReady) return;
  await query(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id SERIAL PRIMARY KEY,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_push_sub_emp ON push_subscriptions(employee_id);
  `);
  tableReady = true;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

async function dispatchToRows(
  rows: Array<{ id: number; endpoint: string; p256dh: string; auth: string }>,
  payload: PushPayload
): Promise<number> {
  if (!ensureVapidConfigured() || rows.length === 0) return 0;

  const bodyStr = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/",
  });

  let sent = 0;
  await Promise.all(
    rows.map(async (sub) => {
      try {
        await wp.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          bodyStr,
          { TTL: 86400, headers: { Urgency: "high" } }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        const msg = err instanceof Error ? err.message : String(err);
        lastPushError = statusCode ? `HTTP ${statusCode}: ${msg}` : msg;
        if (statusCode === 404 || statusCode === 410) {
          await query(`DELETE FROM push_subscriptions WHERE id = $1`, [sub.id]).catch(() => {});
        }
      }
    })
  );
  return sent;
}

export async function sendPushToEmployees(
  employeeIds: number[],
  payload: PushPayload
): Promise<number> {
  try {
    const cleanIds = Array.from(new Set(employeeIds.map(Number).filter((n) => n > 0)));
    if (cleanIds.length === 0) return 0;
    await ensurePushTable();
    const res = await query(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE employee_id = ANY($1::int[])`,
      [cleanIds]
    );
    return await dispatchToRows(
      res.rows as Array<{ id: number; endpoint: string; p256dh: string; auth: string }>,
      payload
    );
  } catch (err) {
    lastPushError = err instanceof Error ? err.message : "sendPushToEmployees failed";
    return 0;
  }
}

export async function sendPushToEmployee(employeeId: number, payload: PushPayload): Promise<number> {
  return sendPushToEmployees([employeeId], payload);
}

export async function sendPushToRoles(roles: string[], payload: PushPayload): Promise<number> {
  try {
    await ensurePushTable();
    const res = await query(
      `SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
       FROM push_subscriptions ps
       JOIN employees e ON ps.employee_id = e.id
       WHERE e.role = ANY($1::text[]) AND e.status != 'resigned'`,
      [roles]
    );
    return await dispatchToRows(
      res.rows as Array<{ id: number; endpoint: string; p256dh: string; auth: string }>,
      payload
    );
  } catch (err) {
    lastPushError = err instanceof Error ? err.message : "sendPushToRoles failed";
    return 0;
  }
}

export async function sendPushToAll(payload: PushPayload): Promise<number> {
  try {
    await ensurePushTable();
    const res = await query(
      `SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
       FROM push_subscriptions ps
       JOIN employees e ON ps.employee_id = e.id
       WHERE e.status != 'resigned'`
    );
    return await dispatchToRows(
      res.rows as Array<{ id: number; endpoint: string; p256dh: string; auth: string }>,
      payload
    );
  } catch (err) {
    lastPushError = err instanceof Error ? err.message : "sendPushToAll failed";
    return 0;
  }
}