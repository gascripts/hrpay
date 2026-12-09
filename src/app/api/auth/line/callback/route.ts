import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { getLineConfig, verifyLineIdToken } from "@/lib/line";

function getOrigin(req: NextRequest): string {
  const host = (
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    req.nextUrl.host
  )
    .split(",")[0]
    .trim();
  const isLocal = host.includes("localhost") || host.startsWith("127.0.0.1");
  const proto = (
    req.headers.get("x-forwarded-proto") || (isLocal ? "http" : "https")
  )
    .split(",")[0]
    .trim();
  return `${proto}://${host}`;
}

export async function GET(req: NextRequest) {
  await ensureDatabaseInitialized();
  const origin = getOrigin(req);
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state") || "";
  const errParam = req.nextUrl.searchParams.get("error");

  if (errParam || !code) {
    return NextResponse.redirect(
      new URL(`/?line_error=${encodeURIComponent(errParam || "cancelled")}`, origin)
    );
  }

  try {
    const cfg = await getLineConfig();
    if (!cfg.loginChannelId || !cfg.loginChannelSecret) {
      return NextResponse.redirect(new URL("/?line_error=not_configured", origin));
    }

    const tokenRes = await fetch("https://api.line.me/oauth2/v2.1/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: `${origin}/api/auth/line/callback`,
        client_id: cfg.loginChannelId,
        client_secret: cfg.loginChannelSecret,
      }).toString(),
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || !tokenData.id_token) {
      return NextResponse.redirect(new URL("/?line_error=token_exchange_failed", origin));
    }

    const verified = await verifyLineIdToken(tokenData.id_token, cfg.loginChannelId);
    if (!verified.ok || !verified.sub) {
      return NextResponse.redirect(new URL("/?line_error=invalid_id_token", origin));
    }

    // กรณีเชื่อมต่อบัญชี LINE จากหน้าโปรไฟล์ (state = link_<linkToken>)
    if (state.startsWith("link_")) {
      const linkToken = state.slice(5);
      const tokenRes = await query(
        `SELECT employee_id FROM line_link_tokens WHERE token = $1 AND expires_at > NOW()`,
        [linkToken]
      );
      if (tokenRes.rows.length === 0) {
        return NextResponse.redirect(new URL("/?line_error=link_expired", origin));
      }
      const employeeId = Number(tokenRes.rows[0].employee_id);
      const existing = await query(
        `SELECT id FROM employees WHERE line_user_id = $1 AND id != $2`,
        [verified.sub, employeeId]
      );
      if (existing.rows.length > 0) {
        return NextResponse.redirect(new URL("/?line_error=already_linked", origin));
      }
      await query(
        `UPDATE employees
         SET line_user_id = $1, line_display_name = $2, line_linked_at = NOW()
         WHERE id = $3`,
        [verified.sub, verified.name || "LINE User", employeeId]
      );
      await query(`DELETE FROM line_link_tokens WHERE token = $1`, [linkToken]);
      return NextResponse.redirect(
        new URL("/?tab=selfservice&sub=profile&line_linked=1", origin)
      );
    }

    const empRes = await query(
      `SELECT id, full_name, role, status, employment_status, resign_effective_date
       FROM employees WHERE line_user_id = $1 LIMIT 1`,
      [verified.sub]
    );
    if (empRes.rows.length === 0) {
      return NextResponse.redirect(new URL("/?line_error=not_linked", origin));
    }

    const emp = empRes.rows[0];
    const todayIso = new Date().toISOString().slice(0, 10);
    const resignEff = emp.resign_effective_date
      ? new Date(emp.resign_effective_date).toISOString().slice(0, 10)
      : null;
    if (
      emp.status === "resigned" ||
      emp.employment_status === "resigned" ||
      (resignEff && resignEff < todayIso)
    ) {
      return NextResponse.redirect(new URL("/?line_error=resigned", origin));
    }

    const loginToken = `ll_${crypto.randomBytes(24).toString("hex")}`;
    await query(`DELETE FROM line_link_tokens WHERE expires_at <= NOW()`);
    await query(
      `INSERT INTO line_link_tokens (token, employee_id, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '3 minutes')`,
      [loginToken, emp.id]
    );
    await query(
      `INSERT INTO audit_logs (actor_name, entity_type, entity_id, action, new_data)
       VALUES ($1, 'auth', $2, 'LOGIN_LINE_OAUTH', $3)`,
      [emp.full_name, String(emp.id), `Role: ${emp.role}`]
    );

    return NextResponse.redirect(new URL(`/?line_login=${loginToken}`, origin));
  } catch {
    return NextResponse.redirect(new URL("/?line_error=server_error", origin));
  }
}
