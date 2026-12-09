import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const action = body.action || "login";
    const identifier = body.identifier || body.empCode;
    const pin = body.pin || body.pinCode;
    const { employeeId, newPin } = body;

    if (action === "login") {
      if (!identifier || !pin) {
        return NextResponse.json(
          { ok: false, error: "กรุณากรอกรหัสพนักงาน/อีเมล และรหัส PIN 6 หลัก" },
          { status: 400 }
        );
      }

      const res = await query(
        `SELECT e.*, d.name AS department_name, c.name AS company_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         LEFT JOIN companies c ON e.company_id = c.id
         WHERE LOWER(e.emp_code) = LOWER($1) OR LOWER(e.email) = LOWER($1)
         LIMIT 1`,
        [String(identifier).trim()]
      );

      if (res.rows.length === 0) {
        return NextResponse.json({ ok: false, error: "ไม่พบบัญชีพนักงานนี้ในระบบ" }, { status: 404 });
      }

      const emp = res.rows[0];

      // Auto-finalize scheduled resignation if effective date has already passed
      const todayIso = new Date().toISOString().slice(0, 10);
      const resignEff = emp.resign_effective_date
        ? new Date(emp.resign_effective_date).toISOString().slice(0, 10)
        : null;
      if (
        resignEff &&
        resignEff < todayIso &&
        emp.status !== "resigned" &&
        emp.employment_status !== "resigned"
      ) {
        await query(
          `UPDATE employees
           SET status = 'resigned', employment_status = 'resigned', resigned_at = COALESCE(resigned_at, NOW())
           WHERE id = $1`,
          [emp.id]
        );
        emp.status = "resigned";
        emp.employment_status = "resigned";
      }

      if (emp.status === "resigned" || emp.employment_status === "resigned") {
        return NextResponse.json(
          {
            ok: false,
            error: `บัญชีพนักงานนี้ลาออก / พ้นสภาพเรียบร้อยแล้ว${
              resignEff ? ` (มีผลวันที่ ${resignEff})` : ""
            } ไม่สามารถเข้าสู่ระบบได้`,
          },
          { status: 403 }
        );
      }

      if (String(emp.pin_code || "123456") !== String(pin).trim()) {
        return NextResponse.json({ ok: false, error: "รหัส PIN 6 หลักไม่ถูกต้อง" }, { status: 401 });
      }

      await query(
        `INSERT INTO audit_logs (actor_name, entity_type, entity_id, action, new_data)
         VALUES ($1, 'auth', $2, 'LOGIN', $3)`,
        [emp.full_name, String(emp.id), `Role: ${emp.role}`]
      );

      return NextResponse.json({ ok: true, employee: emp });
    }
    if (action === "verify_payslip_pin") {
      const res = await query(`SELECT payslip_pin FROM employees WHERE id = $1`, [Number(employeeId)]);
      if (res.rows.length === 0) {
        return NextResponse.json({ ok: false, error: "ไม่พบพนักงาน" }, { status: 404 });
      }
      const valid = String(res.rows[0].payslip_pin || "123456") === String(pin || "").trim();
      if (!valid) {
        return NextResponse.json({ ok: false, error: "รหัสเข้าถึงสลิปเงินเดือนไม่ถูกต้อง" }, { status: 401 });
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "update_pin") {
      if (!employeeId || !newPin || String(newPin).length !== 6) {
        return NextResponse.json({ ok: false, error: "PIN ต้องเป็นตัวเลข 6 หลัก" }, { status: 400 });
      }
      await query(`UPDATE employees SET pin_code = $1, payslip_pin = $1 WHERE id = $2`, [
        String(newPin),
        Number(employeeId),
      ]);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Invalid auth action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Auth failed" },
      { status: 500 }
    );
  }
}
