import crypto from "node:crypto";
import { query } from "@/lib/db";

export interface LineConfig {
  channelAccessToken: string;
  channelSecret: string;
  loginChannelId: string;
  loginChannelSecret: string;
  liffId: string;
  safetyCap: number;
  notifyEmployeeMode: "pwa_first" | "always_line" | "off";
}

export async function getLineConfig(): Promise<LineConfig> {
  let dbRow: Record<string, unknown> | null = null;
  try {
    const res = await query(`SELECT * FROM line_settings WHERE id = 1 LIMIT 1`);
    if (res.rows.length > 0) dbRow = res.rows[0];
  } catch {
    // Table may not exist on first boot before schema init
  }

  const channelAccessToken = String(
    dbRow?.channel_access_token || process.env.LINE_CHANNEL_ACCESS_TOKEN || ""
  ).trim();
  const channelSecret = String(
    dbRow?.channel_secret || process.env.LINE_CHANNEL_SECRET || ""
  ).trim();
  const loginChannelId = String(
    dbRow?.login_channel_id || process.env.LINE_LOGIN_CHANNEL_ID || ""
  ).trim();
  const loginChannelSecret = String(
    dbRow?.login_channel_secret || process.env.LINE_LOGIN_CHANNEL_SECRET || ""
  ).trim();
  const liffId = String(
    dbRow?.liff_id || process.env.NEXT_PUBLIC_LINE_LIFF_ID || ""
  ).trim();
  const safetyCap = Number(dbRow?.safety_cap ?? 20);
  const rawMode = String(dbRow?.notify_employee_mode || "pwa_first");
  const notifyEmployeeMode =
    rawMode === "always_line" || rawMode === "off" ? rawMode : "pwa_first";

  return {
    channelAccessToken,
    channelSecret,
    loginChannelId,
    loginChannelSecret,
    liffId,
    safetyCap: Number.isFinite(safetyCap) ? safetyCap : 20,
    notifyEmployeeMode,
  };
}

export function verifyLineSignature(
  rawBody: string,
  signature: string | null,
  channelSecret: string
): boolean {
  if (!signature || !channelSecret) return false;
  const hmac = crypto
    .createHmac("sha256", channelSecret)
    .update(rawBody)
    .digest("base64");
  const a = Buffer.from(hmac);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function verifyLineIdToken(
  idToken: string,
  loginChannelId?: string
): Promise<{ ok: boolean; sub?: string; name?: string; error?: string }> {
  const cfg = await getLineConfig();
  const clientId = (loginChannelId || cfg.loginChannelId).trim();
  if (!clientId) {
    return { ok: false, error: "ยังไม่ได้ตั้งค่า LINE Login Channel ID ในระบบ" };
  }
  const params = new URLSearchParams({
    id_token: idToken,
    client_id: clientId,
  });
  const res = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  const data = await res.json();
  if (!res.ok || !data.sub) {
    return {
      ok: false,
      error: data.error_description || data.error || "LINE idToken ไม่ถูกต้อง",
    };
  }
  return { ok: true, sub: String(data.sub), name: String(data.name || "") };
}

export interface LineQuotaStatus {
  configured: boolean;
  limit: number;
  used: number;
  remaining: number;
  safetyCap: number;
  notifyEmployeeMode: "pwa_first" | "always_line" | "off";
  safetyTriggered: boolean;
}

export async function getLineQuotaStatus(): Promise<LineQuotaStatus> {
  const cfg = await getLineConfig();
  if (!cfg.channelAccessToken) {
    return {
      configured: false,
      limit: 300,
      used: 0,
      remaining: 300,
      safetyCap: cfg.safetyCap,
      notifyEmployeeMode: cfg.notifyEmployeeMode,
      safetyTriggered: false,
    };
  }

  let limit = 300;
  let used = 0;

  try {
    const [qRes, cRes] = await Promise.all([
      fetch("https://api.line.me/v2/bot/message/quota", {
        headers: { Authorization: `Bearer ${cfg.channelAccessToken}` },
      }),
      fetch("https://api.line.me/v2/bot/message/quota/consumption", {
        headers: { Authorization: `Bearer ${cfg.channelAccessToken}` },
      }),
    ]);
    if (qRes.ok) {
      const qData = await qRes.json();
      if (qData?.type === "limited" && typeof qData.value === "number") {
        limit = qData.value;
      } else if (qData?.type === "none") {
        limit = 999999;
      }
    }
    if (cRes.ok) {
      const cData = await cRes.json();
      if (typeof cData?.totalUsage === "number") {
        used = cData.totalUsage;
      }
    }
  } catch {
    // Fallback to DB monthly count if LINE API unreachable
    try {
      const cntRes = await query(
        `SELECT COUNT(*)::int AS cnt FROM line_push_logs
         WHERE status = 'sent' AND date_trunc('month', created_at) = date_trunc('month', NOW())`
      );
      used = Number(cntRes.rows[0]?.cnt || 0);
    } catch {
      used = 0;
    }
  }

  const remaining = Math.max(0, limit - used);
  return {
    configured: true,
    limit,
    used,
    remaining,
    safetyCap: cfg.safetyCap,
    notifyEmployeeMode: cfg.notifyEmployeeMode,
    safetyTriggered: remaining <= cfg.safetyCap,
  };
}

export async function replyLineText(replyToken: string, text: string): Promise<boolean> {
  const cfg = await getLineConfig();
  if (!cfg.channelAccessToken || !replyToken) return false;
  try {
    const res = await fetch("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.channelAccessToken}`,
      },
      body: JSON.stringify({
        replyToken,
        messages: [{ type: "text", text }],
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pushLineFlex(
  lineUserId: string,
  altText: string,
  contents: Record<string, unknown>,
  meta?: { employeeId?: number; eventType?: string }
): Promise<{ sent: boolean; skippedReason?: string }> {
  const cfg = await getLineConfig();
  if (!cfg.channelAccessToken || !lineUserId) {
    return { sent: false, skippedReason: "not_configured_or_no_user" };
  }

  const quota = await getLineQuotaStatus();
  if (quota.safetyTriggered) {
    await query(
      `INSERT INTO line_push_logs (employee_id, line_user_id, event_type, status, error_message)
       VALUES ($1, $2, $3, 'skipped_safety_cap', $4)`,
      [
        meta?.employeeId ?? null,
        lineUserId,
        meta?.eventType || "leave_notify",
        `Remaining ${quota.remaining} <= safetyCap ${quota.safetyCap}`,
      ]
    ).catch(() => {});
    return { sent: false, skippedReason: "safety_cap" };
  }

  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.channelAccessToken}`,
      },
      body: JSON.stringify({
        to: lineUserId,
        messages: [{ type: "flex", altText, contents }],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      await query(
        `INSERT INTO line_push_logs (employee_id, line_user_id, event_type, status, error_message)
         VALUES ($1, $2, $3, 'failed', $4)`,
        [meta?.employeeId ?? null, lineUserId, meta?.eventType || "leave_notify", errText.slice(0, 300)]
      ).catch(() => {});
      return { sent: false, skippedReason: "api_error" };
    }

    await query(
      `INSERT INTO line_push_logs (employee_id, line_user_id, event_type, status)
       VALUES ($1, $2, $3, 'sent')`,
      [meta?.employeeId ?? null, lineUserId, meta?.eventType || "leave_notify"]
    ).catch(() => {});
    return { sent: true };
  } catch (err) {
    await query(
      `INSERT INTO line_push_logs (employee_id, line_user_id, event_type, status, error_message)
       VALUES ($1, $2, $3, 'failed', $4)`,
      [
        meta?.employeeId ?? null,
        lineUserId,
        meta?.eventType || "leave_notify",
        err instanceof Error ? err.message : "network_error",
      ]
    ).catch(() => {});
    return { sent: false, skippedReason: "network_error" };
  }
}

export async function pushLineText(
  lineUserId: string,
  text: string,
  meta?: { employeeId?: number; eventType?: string }
): Promise<{ sent: boolean; skippedReason?: string }> {
  const cfg = await getLineConfig();
  if (!cfg.channelAccessToken || !lineUserId) {
    return { sent: false, skippedReason: "not_configured_or_no_user" };
  }
  const quota = await getLineQuotaStatus();
  if (quota.safetyTriggered) {
    return { sent: false, skippedReason: "safety_cap" };
  }
  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.channelAccessToken}`,
      },
      body: JSON.stringify({
        to: lineUserId,
        messages: [{ type: "text", text }],
      }),
    });
    await query(
      `INSERT INTO line_push_logs (employee_id, line_user_id, event_type, status, error_message)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        meta?.employeeId ?? null,
        lineUserId,
        meta?.eventType || "employee_result",
        res.ok ? "sent" : "failed",
        res.ok ? "" : `HTTP ${res.status}`,
      ]
    ).catch(() => {});
    return { sent: res.ok };
  } catch {
    return { sent: false, skippedReason: "network_error" };
  }
}

export function buildLeaveApprovalFlex(opts: {
  leaveId: number;
  employeeName: string;
  empCode: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  amountLabel: string;
  reason: string;
  stepLabel: string;
}): Record<string, unknown> {
  return {
    type: "bubble",
    header: {
      type: "box",
      layout: "vertical",
      backgroundColor: "#0284C7",
      contents: [
        { type: "text", text: "📋 คำขอลางานใหม่", color: "#FFFFFF", weight: "bold", size: "md" },
        { type: "text", text: opts.stepLabel, color: "#E0F2FE", size: "xs", margin: "xs" },
      ],
    },
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        { type: "text", text: `${opts.employeeName} (${opts.empCode})`, weight: "bold", size: "sm", wrap: true },
        { type: "text", text: `ประเภท: ${opts.leaveTypeName}`, size: "xs", color: "#475569", wrap: true },
        { type: "text", text: `วันที่: ${opts.startDate} ถึง ${opts.endDate}`, size: "xs", color: "#475569", wrap: true },
        { type: "text", text: `จำนวน: ${opts.amountLabel}`, size: "xs", weight: "bold", color: "#0369A1" },
        { type: "text", text: `เหตุผล: ${opts.reason || "-"}`, size: "xs", color: "#64748B", wrap: true },
      ],
    },
    footer: {
      type: "box",
      layout: "horizontal",
      spacing: "sm",
      contents: [
        {
          type: "button",
          style: "primary",
          color: "#059669",
          action: {
            type: "postback",
            label: "✅ อนุมัติ",
            data: `action=leave_decision&id=${opts.leaveId}&decision=approved`,
            displayText: `อนุมัติใบลา #${opts.leaveId}`,
          },
        },
        {
          type: "button",
          style: "secondary",
          action: {
            type: "postback",
            label: "❌ ไม่อนุมัติ",
            data: `action=leave_decision&id=${opts.leaveId}&decision=rejected`,
            displayText: `ไม่อนุมัติใบลา #${opts.leaveId}`,
          },
        },
      ],
    },
  };
}
