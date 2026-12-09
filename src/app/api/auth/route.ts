import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { createHash } from "crypto";
import { cookies } from "next/headers";

export function hashPassword(password: string): string {
  return createHash("sha256")
    .update(`hr_salt_${password}`)
    .digest("hex");
}

function generateToken(employeeId: number, role: string): string {
  const payload = `${employeeId}:${role}:${Date.now()}:${Math.random()}`;
  return Buffer.from(payload).toString("base64");
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { action } = body;

    // 1. Login
    if (action === "login") {
      const { username, password, companyId, companySlug } = body;
      if (!username || !password) {
        return NextResponse.json(
          { error: "กรุณากรอกชื่อผู้ใช้และรหัสผ่าน" },
          { status: 400 }
        );
      }

      const trimmedUser = String(username).trim();
      const hashed = hashPassword(password);

      // กรองตามบริษัทหากเข้าผ่านลิงก์เฉพาะบริษัท (/c/[companySlug])
      const params: unknown[] = [trimmedUser, hashed, password];
      let companyFilter = "";
      if (companyId) {
        params.push(String(companyId));
        companyFilter = ` AND e.company_id = $${params.length}`;
      } else if (companySlug) {
        params.push(String(companySlug).trim().toLowerCase());
        companyFilter = ` AND LOWER(c.slug) = $${params.length}`;
      }

      const res = await query(
        `SELECT e.*, b.branch_name, c.name as company_name, c.slug as company_slug
         FROM hr_employees e
         LEFT JOIN hr_branches b ON b.id = e.branch_id
         LEFT JOIN hr_companies c ON c.id = e.company_id
         WHERE (LOWER(e.username) = LOWER($1) OR LOWER(e.employee_code) = LOWER($1))
           AND (e.password_hash = $2 OR e.password_hash = $3)
           ${companyFilter}
         LIMIT 1`,
        params
      );

      if (res.rows.length === 0) {
        return NextResponse.json(
          {
            error:
              companyId || companySlug
                ? "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้องสำหรับบริษัทนี้"
                : "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง",
          },
          { status: 401 }
        );
      }

      const emp = res.rows[0];
      if (emp.status !== "active") {
        return NextResponse.json(
          { error: "บัญชีของคุณถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ" },
          { status: 403 }
        );
      }

      // ตรวจสอบสิทธิ์หน้าเว็บ (บังคับใช้สำหรับพนักงานทั่วไป แอดมินเข้าได้เสมอ)
      const isAdminRole = emp.role === "super_admin" || emp.role === "hr_admin";
      if (!isAdminRole && emp.can_web_login === false) {
        return NextResponse.json(
          { error: "บัญชีนี้ยังไม่ได้รับอนุญาตให้เข้าใช้งานผ่านหน้าเว็บ กรุณาติดต่อฝ่ายบุคคล (HR)" },
          { status: 403 }
        );
      }

      const token = generateToken(emp.id, emp.role);

      // อัปเดต last_login_at
      await query(
        `UPDATE hr_employees SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [emp.id]
      );

      // บันทึก Audit Log
      await query(
        `INSERT INTO hr_audit_logs (actor_id, actor_name, action, target_type, target_id, details)
         VALUES ($1, $2, 'LOGIN', 'employee', $3, $4)`,
        [emp.id, emp.full_name, String(emp.id), `เข้าสู่ระบบ (${emp.role})`]
      );

      // ตั้ง Cookie
      const cookieStore = await cookies();
      cookieStore.set("hr_session", JSON.stringify({
        id: emp.id,
        employeeCode: emp.employee_code,
        fullName: emp.full_name,
        role: emp.role,
        companyId: emp.company_id,
        companySlug: emp.company_slug || null,
        branchId: emp.branch_id,
        token,
      }), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7, // 7 วัน
      });

      const { password_hash: _, ...safeEmp } = emp;
      return NextResponse.json({
        success: true,
        user: safeEmp,
        token,
      });
    }

    // 2. Logout
    if (action === "logout") {
      const cookieStore = await cookies();
      cookieStore.delete("hr_session");
      return NextResponse.json({ success: true });
    }

    // 3. Check Session
    if (action === "me") {
      const cookieStore = await cookies();
      const raw = cookieStore.get("hr_session")?.value;
      if (!raw) {
        return NextResponse.json({ user: null });
      }
      try {
        const parsed = JSON.parse(raw);
        const res = await query(
          `SELECT e.*, b.branch_name, c.name as company_name, c.slug as company_slug
           FROM hr_employees e
           LEFT JOIN hr_branches b ON b.id = e.branch_id
           LEFT JOIN hr_companies c ON c.id = e.company_id
           WHERE e.id = $1 AND e.status = 'active' LIMIT 1`,
          [parsed.id]
        );
        if (res.rows.length === 0) {
          return NextResponse.json({ user: null });
        }
        const { password_hash: _, ...safeEmp } = res.rows[0];
        return NextResponse.json({ user: safeEmp });
      } catch {
        return NextResponse.json({ user: null });
      }
    }

    // 4. เปลี่ยนรหัสผ่าน
    if (action === "change_password") {
      const { employeeId, oldPassword, newPassword } = body;
      if (!employeeId || !newPassword || newPassword.length < 4) {
        return NextResponse.json(
          { error: "รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร" },
          { status: 400 }
        );
      }

      if (oldPassword) {
        const res = await query(
          `SELECT id FROM hr_employees WHERE id = $1 AND (password_hash = $2 OR password_hash = $3)`,
          [employeeId, hashPassword(oldPassword), oldPassword]
        );
        if (res.rows.length === 0) {
          return NextResponse.json(
            { error: "รหัสผ่านเดิมไม่ถูกต้อง" },
            { status: 400 }
          );
        }
      }

      await query(
        `UPDATE hr_employees SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
        [hashPassword(newPassword), employeeId]
      );

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    console.error("Auth error:", err);
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการตรวจสอบสิทธิ์" },
      { status: 500 }
    );
  }
}
