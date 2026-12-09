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
  const cfg = await getLineConfig();
  if (!cfg.loginChannelId || !cfg.loginChannelSecret) {
    return NextResponse.redirect(
      new URL("/?line_error=not_configured", getOrigin(req))
    );
  }

  const origin = getOrigin(req);
  const redirectUri = `${origin}/api/auth/line/callback`;
  const linkToken = req.nextUrl.searchParams.get("linkToken") || "";
  const state = linkToken
    ? `link_${linkToken}`
    : crypto.randomBytes(16).toString("hex");

  const authUrl = new URL("https://access.line.me/oauth2/v2.1/authorize");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", cfg.loginChannelId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("scope", "profile openid");

  return NextResponse.redirect(authUrl.toString());
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { action, idToken, loginToken } = body;

    // 1. แลก line_login_token จาก OAuth callback เป็นข้อมูลพนักงาน
    if (action === "exchange_login_token" && loginToken) {
      const tokRes = await query(
        `SELECT employee_id FROM line_link_tokens WHERE token = $1 AND expires_at > NOW()`,
        [String(loginToken)]
      );
      if (tokRes.rows.length === 0) {
        return NextResponse.json(
          { ok: false, error: "โทเคนเข้าสู่ระบบ LINE หมดอายุแล้ว กรุณาลองใหม่" },
          { status: 401 }
        );
      }
      const empId = Number(tokRes.rows[0].employee_id);
      await query(`DELETE FROM line_link_tokens WHERE token = $1`, [String(loginToken)]);

      const empRes = await query(
        `SELECT e.*, d.name AS department_name, c.name AS company_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         LEFT JOIN companies c ON e.company_id = c.id
         WHERE e.id = $1`,
        [empId]
      );
      if (empRes.rows.length === 0) {
        return NextResponse.json({ ok: false, error: "ไม่พบข้อมูลพนักงาน" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, employee: empRes.rows[0] });
    }

    // 2. ล็อกอินอัตโนมัติผ่าน LIFF idToken (เมื่อเปิดแอปใน LINE)
    if (idToken) {
      const verified = await verifyLineIdToken(String(idToken));
      if (!verified.ok || !verified.sub) {
        return NextResponse.json(
          { ok: false, error: verified.error || "LINE idToken ไม่ถูกต้อง" },
          { status: 401 }
        );
      }

      const empRes = await query(
        `SELECT e.*, d.name AS department_name, c.name AS company_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         LEFT JOIN companies c ON e.company_id = c.id
         WHERE e.line_user_id = $1 LIMIT 1`,
        [verified.sub]
      );
      if (empRes.rows.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            notLinked: true,
            error: "บัญชี LINE นี้ยังไม่ได้เชื่อมต่อกับรหัสพนักงาน กรุณาล็อกอินด้วย PIN ในเว็บแล้วกด 'เชื่อมต่อ LINE'",
          },
          { status: 404 }
        );
      }
      const emp = empRes.rows[0];
      if (emp.status === "resigned" || emp.employment_status === "resigned") {
        return NextResponse.json(
          { ok: false, error: "บัญชีพนักงานนี้พ้นสภาพแล้ว ไม่สามารถเข้าสู่ระบบได้" },
          { status: 403 }
        );
      }

      await query(
        `INSERT INTO audit_logs (actor_name, entity_type, entity_id, action, new_data)
         VALUES ($1, 'auth', $2, 'LOGIN_LINE_LIFF', $3)`,
        [emp.full_name, String(emp.id), `LINE: ${verified.sub}`]
      );

      return NextResponse.json({ ok: true, employee: emp });
    }

    return NextResponse.json({ ok: false, error: "Missing LINE auth payload" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "LINE auth error" },
      { status: 500 }
    );
  }
}
