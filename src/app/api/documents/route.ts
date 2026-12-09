import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";

async function ensureDocumentsTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS employee_documents (
      id SERIAL PRIMARY KEY,
      doc_number VARCHAR(50) UNIQUE NOT NULL,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      doc_type VARCHAR(40) NOT NULL, -- 'work_cert' | 'salary_cert'
      title VARCHAR(200) NOT NULL,
      purpose TEXT DEFAULT '',
      status VARCHAR(30) DEFAULT 'pending', -- 'pending' | 'issued' | 'rejected'
      issued_by VARCHAR(150) DEFAULT '',
      issued_at TIMESTAMPTZ,
      snapshot_json JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureDocumentsTable();

    const employeeId = req.nextUrl.searchParams.get("employeeId");

    // 1. ดึงเฉพาะงวดเงินเดือนที่สถานะ "จ่ายแล้ว" (paid) เป็นสลิปเงินเดือนและประวัติรายได้
    const payslipSql = employeeId
      ? `SELECT p.*, e.full_name, e.emp_code, e.position, e.hire_date,
                e.bank_name, e.bank_account_no, d.name AS department_name
         FROM payroll_records p
         JOIN employees e ON p.employee_id = e.id
         LEFT JOIN departments d ON e.department_id = d.id
         WHERE p.employee_id = $1 AND p.status = 'paid'
         ORDER BY p.period_end DESC, p.id DESC`
      : `SELECT p.*, e.full_name, e.emp_code, e.position, e.hire_date,
                e.bank_name, e.bank_account_no, d.name AS department_name
         FROM payroll_records p
         JOIN employees e ON p.employee_id = e.id
         LEFT JOIN departments d ON e.department_id = d.id
         WHERE p.status = 'paid'
         ORDER BY p.period_end DESC, p.id DESC LIMIT 200`;

    const payslipsRes = await query(payslipSql, employeeId ? [Number(employeeId)] : []);

    // 2. ดึงคำขอและหนังสือรับรองที่ออกแล้วทั้งหมด
    const docsSql = employeeId
      ? `SELECT doc.*, e.full_name, e.emp_code, e.position, e.hire_date,
                e.base_salary, e.position_allowance, d.name AS department_name
         FROM employee_documents doc
         JOIN employees e ON doc.employee_id = e.id
         LEFT JOIN departments d ON e.department_id = d.id
         WHERE doc.employee_id = $1
         ORDER BY doc.created_at DESC`
      : `SELECT doc.*, e.full_name, e.emp_code, e.position, e.hire_date,
                e.base_salary, e.position_allowance, d.name AS department_name
         FROM employee_documents doc
         JOIN employees e ON doc.employee_id = e.id
         LEFT JOIN departments d ON e.department_id = d.id
         ORDER BY doc.created_at DESC LIMIT 200`;

    const docsRes = await query(docsSql, employeeId ? [Number(employeeId)] : []);

    return NextResponse.json({
      ok: true,
      paidPayslips: payslipsRes.rows,
      documents: docsRes.rows,
    });
  } catch (error) {
    console.error("Documents GET error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load documents" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureDocumentsTable();

    const body = await req.json();
    const { action } = body;

    // พนักงานยื่นขอหนังสือรับรอง หรือ HR ออกให้โดยตรง
    if (action === "request_certificate" || action === "issue_direct_certificate") {
      const {
        employeeId,
        docType = "work_cert",
        purpose = "",
        issuedBy = "",
      } = body;

      if (!employeeId) {
        return NextResponse.json({ ok: false, error: "กรุณาระบุพนักงาน" }, { status: 400 });
      }

      const empRes = await query(
        `SELECT e.*, d.name AS department_name
         FROM employees e
         LEFT JOIN departments d ON e.department_id = d.id
         WHERE e.id = $1`,
        [Number(employeeId)]
      );
      if (empRes.rows.length === 0) {
        return NextResponse.json({ ok: false, error: "ไม่พบข้อมูลพนักงาน" }, { status: 404 });
      }
      const emp = empRes.rows[0];

      const isDirect = action === "issue_direct_certificate";
      const prefix = docType === "salary_cert" ? "SAL" : "WRK";
      const docNumber = `${prefix}-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(
        1000 + Math.random() * 9000
      )}`;
      const title =
        docType === "salary_cert"
          ? "หนังสือรับรองเงินเดือนและรายได้ (Salary Certificate)"
          : "หนังสือรับรองการทำงาน (Certificate of Employment)";

      const snapshot = {
        emp_code: emp.emp_code,
        full_name: emp.full_name,
        position: emp.position || "-",
        department_name: emp.department_name || "-",
        hire_date: emp.hire_date,
        base_salary: Number(emp.base_salary || 0),
        position_allowance: Number(emp.position_allowance || 0),
        total_monthly_income: Number(emp.base_salary || 0) + Number(emp.position_allowance || 0),
      };

      const insertRes = await query(
        `INSERT INTO employee_documents (
          doc_number, employee_id, doc_type, title, purpose, status, issued_by, issued_at, snapshot_json
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
        RETURNING *`,
        [
          docNumber,
          emp.id,
          docType,
          title,
          purpose,
          isDirect ? "issued" : "pending",
          isDirect ? issuedBy || "ฝ่ายทรัพยากรบุคคล (HR)" : "",
          isDirect ? new Date().toISOString() : null,
          JSON.stringify(snapshot),
        ]
      );

      // แจ้งเตือนฝ่าย HR เมื่อพนักงานขอเอกสาร หรือแจ้งเตือนพนักงานเมื่อ HR ออกเอกสารให้
      await query(
        `INSERT INTO notifications (employee_id, title, message, type)
         VALUES ($1, $2, $3, 'info')`,
        isDirect
          ? [
              emp.id,
              `ได้รับเอกสารใหม่: ${title}`,
              `HR ออกเอกสารเลขที่ ${docNumber} ส่งเข้าหน้า "บัญชี / โปรไฟล์" ของคุณเรียบร้อยแล้ว`,
            ]
          : [
              1,
              `คำขอเอกสารใหม่ (${emp.emp_code})`,
              `${emp.full_name} ยื่นขอ${title} ${purpose ? `(${purpose})` : ""}`,
            ]
      );

      return NextResponse.json({ ok: true, document: insertRes.rows[0] });
    }

    // HR อนุมัติและส่งเอกสารเข้าหน้า บัญชี / โปรไฟล์ ของพนักงาน
    if (action === "approve_certificate") {
      const { id, issuedBy = "ฝ่ายทรัพยากรบุคคล (HR)" } = body;
      const res = await query(
        `UPDATE employee_documents
         SET status = 'issued', issued_by = $1, issued_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [issuedBy, Number(id)]
      );
      if (res.rows.length > 0) {
        const doc = res.rows[0];
        await query(
          `INSERT INTO notifications (employee_id, title, message, type)
           VALUES ($1, $2, $3, 'success')`,
          [
            doc.employee_id,
            `อนุมัติเอกสารแล้ว: ${doc.doc_number}`,
            `${doc.title} ถูกส่งเข้าหน้า "บัญชี / โปรไฟล์" ของคุณพร้อมดาวน์โหลดแล้ว`,
          ]
        );
      }
      return NextResponse.json({ ok: true, document: res.rows[0] });
    }

    return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Documents POST error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to process document" },
      { status: 500 }
    );
  }
}