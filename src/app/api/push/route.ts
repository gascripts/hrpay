import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { ensurePushTable, getPushDiagnostics, sendPushToEmployee } from "@/lib/push";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensurePushTable();
    const body = await req.json();
    const { action, employeeId, subscription } = body;

    if (action === "subscribe") {
      if (!employeeId || !subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
        return NextResponse.json({ ok: false, error: "ข้อมูล Push Subscription ไม่ครบถ้วน" }, { status: 400 });
      }
      const ua = req.headers.get("user-agent") || "";
      await query(
        `INSERT INTO push_subscriptions (employee_id, endpoint, p256dh, auth, user_agent, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (endpoint) DO UPDATE SET
           employee_id = EXCLUDED.employee_id,
           p256dh = EXCLUDED.p256dh,
           auth = EXCLUDED.auth,
           user_agent = EXCLUDED.user_agent,
           updated_at = NOW()`,
        [
          Number(employeeId),
          subscription.endpoint,
          subscription.keys.p256dh,
          subscription.keys.auth,
          ua.slice(0, 250),
        ]
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "unsubscribe") {
      if (subscription?.endpoint) {
        await query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [subscription.endpoint]);
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "test") {
      if (!employeeId) {
        return NextResponse.json({ ok: false, error: "Missing employeeId" }, { status: 400 });
      }
      const countRes = await query(
        `SELECT COUNT(*)::int AS cnt FROM push_subscriptions WHERE employee_id = $1`,
        [Number(employeeId)]
      );
      const sent = await sendPushToEmployee(Number(employeeId), {
        title: "ทดสอบการแจ้งเตือน HRPay Pulse 🔔",
        body: "ระบบแจ้งเตือนแบบแอป (PWA Push) พร้อมใช้งานบนเครื่องนี้แล้ว!",
        url: "/",
      });
      return NextResponse.json({
        ok: true,
        sent,
        subscriptionsFound: countRes.rows[0]?.cnt ?? 0,
        diagnostics: getPushDiagnostics(),
      });
    }

    return NextResponse.json({ ok: false, error: "Invalid push action" }, { status: 400 });
  } catch (error) {
    console.error("Push API error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Push API failed" },
      { status: 500 }
    );
  }
}