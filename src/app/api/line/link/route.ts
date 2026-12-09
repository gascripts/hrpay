import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { verifyLineIdToken } from "@/lib/line";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { action } = body;

    if (action === "create_token") {
      const employeeId = Number(body.employeeId || 0);
      if (!employeeId) {
        return NextResponse.json({ ok: false, error: "Missing employeeId" }, { status: 400 });
      }
      const token = crypto.randomBytes(24).toString("hex");
      await query(`DELETE FROM line_link_tokens WHERE expires_at <= NOW()`);
      await query(
        `INSERT INTO line_link_tokens (token, employee_id, expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '5 minutes')`,
        [token, employeeId]
      );
      return NextResponse.json({ ok: true, linkToken: token });
    }

    if (action === "verify_liff") {
      const { linkToken, idToken } = body;
      if (!linkToken || !idToken) {
        return NextResponse.json(
          { ok: false, error: "ข้อมูลไม่ครบถ้วน (linkToken / idToken)" },
          { status: 400 }
        );
      }

      const tokenRes = await query(
        `SELECT employee_id FROM line_link_tokens WHERE token = $1 AND expires_at > NOW()`,
        [String(linkToken)]
      );
      if (tokenRes.rows.length === 0) {
        return NextResponse.json(
          { ok: false, error: "ลิงก์เชื่อมต่อหมดอายุแล้ว กรุณากดเชื่อมต่อใหม่จากหน้าโปรไฟล์" },
          { status: 400 }
        );
      }
      const employeeId = Number(tokenRes.rows[0].employee_id);

      const verified = await verifyLineIdToken(String(idToken));
      if (!verified.ok || !verified.sub) {
        return NextResponse.json(
          { ok: false, error: verified.error || "ยืนยันตัวตน LINE ไม่สำเร็จ" },
          { status: 401 }
        );
      }

      // ตรวจสอบว่า line_user_id นี้ไม่ได้ผูกกับพนักงานคนอื่นอยู่
      const existing = await query(
        `SELECT id, full_name FROM employees WHERE line_user_id = $1 AND id != $2`,
        [verified.sub, employeeId]
      );
      if (existing.rows.length > 0) {
        return NextResponse.json(
          { ok: false, error: `บัญชี LINE นี้ผูกอยู่กับ ${existing.rows[0].full_name} แล้ว` },
          { status: 409 }
        );
      }

      await query(
        `UPDATE employees
         SET line_user_id = $1, line_display_name = $2, line_linked_at = NOW()
         WHERE id = $3`,
        [verified.sub, verified.name || "LINE User", employeeId]
      );
      await query(`DELETE FROM line_link_tokens WHERE token = $1`, [String(linkToken)]);

      return NextResponse.json({
        ok: true,
        lineUserId: verified.sub,
        lineDisplayName: verified.name || "LINE User",
      });
    }

    if (action === "unlink") {
      const employeeId = Number(body.employeeId || 0);
      if (!employeeId) {
        return NextResponse.json({ ok: false, error: "Missing employeeId" }, { status: 400 });
      }
      await query(
        `UPDATE employees SET line_user_id = NULL, line_display_name = '', line_linked_at = NULL WHERE id = $1`,
        [employeeId]
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Invalid LINE link action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "LINE link error" },
      { status: 500 }
    );
  }
}
