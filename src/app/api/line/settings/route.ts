import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { getLineConfig } from "@/lib/line";

function maskSecret(val: string): string {
  if (!val) return "";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const cfg = await getLineConfig();
    const mode = req.nextUrl.searchParams.get("mode") || "public";

    if (mode === "admin") {
      return NextResponse.json({
        ok: true,
        settings: {
          hasChannelAccessToken: Boolean(cfg.channelAccessToken),
          channelAccessTokenMasked: maskSecret(cfg.channelAccessToken),
          hasChannelSecret: Boolean(cfg.channelSecret),
          channelSecretMasked: maskSecret(cfg.channelSecret),
          loginChannelId: cfg.loginChannelId,
          hasLoginChannelSecret: Boolean(cfg.loginChannelSecret),
          loginChannelSecretMasked: maskSecret(cfg.loginChannelSecret),
          liffId: cfg.liffId,
          safetyCap: cfg.safetyCap,
          notifyEmployeeMode: cfg.notifyEmployeeMode,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      liffId: cfg.liffId,
      loginEnabled: Boolean(cfg.loginChannelId && cfg.loginChannelSecret),
      messagingEnabled: Boolean(cfg.channelAccessToken && cfg.channelSecret),
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load LINE settings" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const {
      actorRole,
      channelAccessToken,
      channelSecret,
      loginChannelId,
      loginChannelSecret,
      liffId,
      safetyCap,
      notifyEmployeeMode,
    } = body;

    if (actorRole !== "hr" && actorRole !== "admin") {
      return NextResponse.json(
        { ok: false, error: "อนุญาตเฉพาะ HR หรือ Admin เท่านั้น" },
        { status: 403 }
      );
    }

    const currentRes = await query(`SELECT * FROM line_settings WHERE id = 1`);
    const cur = currentRes.rows[0] || {};

    const nextAccessToken =
      typeof channelAccessToken === "string" && channelAccessToken.trim() && !channelAccessToken.includes("••••")
        ? channelAccessToken.trim()
        : String(cur.channel_access_token || "");
    const nextChannelSecret =
      typeof channelSecret === "string" && channelSecret.trim() && !channelSecret.includes("••••")
        ? channelSecret.trim()
        : String(cur.channel_secret || "");
    const nextLoginChannelId =
      typeof loginChannelId === "string"
        ? loginChannelId.trim()
        : String(cur.login_channel_id || "");
    const nextLoginChannelSecret =
      typeof loginChannelSecret === "string" && loginChannelSecret.trim() && !loginChannelSecret.includes("••••")
        ? loginChannelSecret.trim()
        : String(cur.login_channel_secret || "");
    const nextLiffId =
      typeof liffId === "string" ? liffId.trim() : String(cur.liff_id || "");
    const nextSafetyCap =
      safetyCap !== undefined ? Math.max(0, Number(safetyCap) || 0) : Number(cur.safety_cap ?? 20);
    const nextNotifyMode =
      notifyEmployeeMode === "always_line" || notifyEmployeeMode === "off" || notifyEmployeeMode === "pwa_first"
        ? notifyEmployeeMode
        : String(cur.notify_employee_mode || "pwa_first");

    await query(
      `INSERT INTO line_settings (
         id, channel_access_token, channel_secret, login_channel_id, login_channel_secret,
         liff_id, safety_cap, notify_employee_mode, updated_at
       ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (id) DO UPDATE SET
         channel_access_token = $1,
         channel_secret = $2,
         login_channel_id = $3,
         login_channel_secret = $4,
         liff_id = $5,
         safety_cap = $6,
         notify_employee_mode = $7,
         updated_at = NOW()`,
      [
        nextAccessToken,
        nextChannelSecret,
        nextLoginChannelId,
        nextLoginChannelSecret,
        nextLiffId,
        nextSafetyCap,
        nextNotifyMode,
      ]
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to save LINE settings" },
      { status: 500 }
    );
  }
}
