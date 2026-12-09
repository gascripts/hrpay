import { NextRequest, NextResponse, after } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { advanceApprovalChain, buildApprovalChain } from "@/lib/approval";
import { sendPushToEmployee, sendPushToEmployees, sendPushToRoles } from "@/lib/push";
import { buildLeaveApprovalFlex, pushLineFlex } from "@/lib/line";

const QUOTA_COLUMN_MAP: Record<string, string> = {
  annual: "annual_leave_quota",
  sick: "sick_leave_quota",
  personal: "personal_leave_quota",
  accumulated: "accumulated_holiday_quota",
  special: "special_leave_quota",
  maternity: "maternity_leave_quota",
  ordination: "ordination_leave_quota",
  training: "training_leave_quota",
  unpaid: "unpaid_leave_quota",
};

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const employeeId = req.nextUrl.searchParams.get("employeeId");
    const limitParam = Number(req.nextUrl.searchParams.get("limit") || 0);
    const hasLimit = Number.isFinite(limitParam) && limitParam > 0;
    const safeLimit = hasLimit ? Math.min(100, Math.floor(limitParam)) : null;

    if (employeeId) {
      const sql = safeLimit
        ? `SELECT lr.*, e.full_name AS employee_name, e.emp_code
           FROM leave_requests lr
           JOIN employees e ON lr.employee_id = e.id
           WHERE lr.employee_id = $1
           ORDER BY lr.created_at DESC
           LIMIT $2`
        : `SELECT lr.*, e.full_name AS employee_name, e.emp_code
           FROM leave_requests lr
           JOIN employees e ON lr.employee_id = e.id
           WHERE lr.employee_id = $1
           ORDER BY lr.created_at DESC`;
      const res = await query(
        sql,
        safeLimit ? [Number(employeeId), safeLimit] : [Number(employeeId)]
      );
      return NextResponse.json({ ok: true, leaveRequests: res.rows });
    }

    const sql = safeLimit
      ? `SELECT lr.*, e.full_name AS employee_name, e.emp_code
         FROM leave_requests lr
         JOIN employees e ON lr.employee_id = e.id
         ORDER BY lr.created_at DESC
         LIMIT $1`
      : `SELECT lr.*, e.full_name AS employee_name, e.emp_code
         FROM leave_requests lr
         JOIN employees e ON lr.employee_id = e.id
         ORDER BY lr.created_at DESC`;
    const res = await query(sql, safeLimit ? [safeLimit] : []);
    return NextResponse.json({ ok: true, leaveRequests: res.rows });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to fetch leave requests" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const {
      employeeId,
      leaveTypeId,
      leaveTypeCode,
      leaveTypeName,
      unit = "day",
      startDate,
      endDate,
      startTime,
      endTime,
      amount,
      reason = "",
    } = body;

    if (!employeeId || !leaveTypeCode || !startDate || !endDate || !amount) {
      return NextResponse.json({ ok: false, error: "กรุณากรอกข้อมูลการลาให้ครบถ้วน" }, { status: 400 });
    }

    const quotaCol = QUOTA_COLUMN_MAP[leaveTypeCode];
    const empRes = await query(`SELECT * FROM employees WHERE id = $1`, [Number(employeeId)]);
    if (empRes.rows.length === 0) {
      return NextResponse.json({ ok: false, error: "ไม่พบข้อมูลพนักงาน" }, { status: 404 });
    }
    const emp = empRes.rows[0];
    if (quotaCol && Number(emp[quotaCol]) < Number(amount)) {
      return NextResponse.json(
        { ok: false, error: `สิทธิวันลาคงเหลือไม่เพียงพอ (คงเหลือ ${emp[quotaCol]} ${unit === "hour" ? "ชม." : "วัน"})` },
        { status: 400 }
      );
    }

    const leaveRequest = await withTransaction(async (client) => {
      const { chain, totalSteps, firstApproverIds } = await buildApprovalChain(
        client,
        "leave",
        Number(employeeId)
      );

      const insertRes = await client.query(
        `INSERT INTO leave_requests (employee_id, leave_type_id, leave_type_code, leave_type_name, unit, start_date, end_date, start_time, end_time, amount, reason, status, current_step, total_steps, approval_chain)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pending', 1, $12, $13::jsonb)
         RETURNING *`,
        [
          Number(employeeId),
          leaveTypeId ? Number(leaveTypeId) : null,
          leaveTypeCode,
          leaveTypeName || leaveTypeCode,
          unit,
          startDate,
          endDate,
          startTime || null,
          endTime || null,
          Number(amount),
          reason,
          totalSteps,
          JSON.stringify(chain),
        ]
      );

      const targets = firstApproverIds.length > 0 ? firstApproverIds : [1];
      for (const targetId of targets) {
        await client.query(
          `INSERT INTO notifications (employee_id, title, message, type)
           VALUES ($1, $2, $3, 'info')`,
          [
            targetId,
            `คำขอลาใหม่จาก ${emp.full_name} (รออนุมัติขั้น 1/${totalSteps})`,
            `ขอ${leaveTypeName || leaveTypeCode} จำนวน ${amount} ${unit === "hour" ? "ชั่วโมง" : "วัน"}`,
          ]
        );
      }
      return { row: insertRes.rows[0], targets, totalSteps };
    });

    after(async () => {
      await sendPushToEmployees(leaveRequest.targets, {
        title: `คำขอลาใหม่จาก ${emp.full_name} 📅`,
        body: `ขอ${leaveTypeName || leaveTypeCode} จำนวน ${amount} ${unit === "hour" ? "ชม." : "วัน"}`,
        url: "/admin?tab=approvals",
      });
      await sendPushToRoles(["hr", "admin"], {
        title: `คำขอลาใหม่จาก ${emp.full_name} 📅`,
        body: `ขอ${leaveTypeName || leaveTypeCode} จำนวน ${amount} ${unit === "hour" ? "ชม." : "วัน"}`,
        url: "/admin?tab=approvals",
      });

      // ส่ง LINE Flex Message เฉพาะหัวหน้าที่มีสิทธิ์อนุมัติในขั้นแรก (firstApproverIds) และผูก LINE แล้ว
      try {
        const approverRes = await query(
          `SELECT id, line_user_id FROM employees WHERE id = ANY($1::int[]) AND line_user_id IS NOT NULL`,
          [leaveRequest.targets]
        );
        const unitLabel = unit === "hour" ? "ชม." : "วัน";
        for (const appUser of approverRes.rows) {
          await pushLineFlex(
            String(appUser.line_user_id),
            `คำขอลาใหม่จาก ${emp.full_name}`,
            buildLeaveApprovalFlex({
              leaveId: Number(leaveRequest.row.id),
              employeeName: String(emp.full_name),
              empCode: String(emp.emp_code || ""),
              leaveTypeName: String(leaveTypeName || leaveTypeCode),
              startDate: String(startDate).slice(0, 10),
              endDate: String(endDate).slice(0, 10),
              amountLabel: `${amount} ${unitLabel}`,
              reason: String(reason || ""),
              stepLabel: `รออนุมัติขั้น 1/${leaveRequest.totalSteps}`,
            }),
            { employeeId: Number(appUser.id), eventType: "leave_new" }
          );
        }
      } catch {
        // ignore LINE push errors
      }
    });

    return NextResponse.json({ ok: true, leaveRequest: leaveRequest.row });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to create leave request" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    const body = await req.json();
    const { id, status, reviewedBy = 1, reviewNote = "" } = body;

    if (!id || !["approved", "rejected"].includes(status)) {
      return NextResponse.json({ ok: false, error: "ข้อมูลการอนุมัติไม่ถูกต้อง" }, { status: 400 });
    }

    const result = await withTransaction(async (client) => {
      const lrRes = await client.query(`SELECT * FROM leave_requests WHERE id = $1 FOR UPDATE`, [
        Number(id),
      ]);
      if (lrRes.rows.length === 0) {
        throw new Error("ไม่พบคำขอลา");
      }
      const lr = lrRes.rows[0];
      if (lr.status !== "pending") {
        throw new Error("คำขอลานี้ถูกดำเนินการไปแล้ว");
      }

      const { newChain, nextStep, finalStatus, nextApproverIds } = await advanceApprovalChain(client, {
        existingChain: lr.approval_chain || [],
        currentStep: lr.current_step || 1,
        decision: status,
        reviewerId: reviewedBy ? Number(reviewedBy) : undefined,
        note: reviewNote,
      });

      if (finalStatus === "approved") {
        const quotaCol = QUOTA_COLUMN_MAP[lr.leave_type_code];
        if (quotaCol) {
          await client.query(
            `UPDATE employees SET ${quotaCol} = GREATEST(0, ${quotaCol} - $1) WHERE id = $2`,
            [Number(lr.amount), lr.employee_id]
          );
        }
      }

      const updRes = await client.query(
        `UPDATE leave_requests
         SET status = $1, reviewed_by = $2, reviewed_at = NOW(), review_note = $3,
             current_step = $4, approval_chain = $5::jsonb
         WHERE id = $6
         RETURNING *`,
        [finalStatus, Number(reviewedBy), reviewNote, nextStep, JSON.stringify(newChain), Number(id)]
      );

      if (finalStatus === "pending" && nextApproverIds.length > 0) {
        for (const targetId of nextApproverIds) {
          await client.query(
            `INSERT INTO notifications (employee_id, title, message, type)
             VALUES ($1, $2, $3, 'info')`,
            [
              targetId,
              `คำขอลาส่งต่อรออนุมัติ (ขั้น ${nextStep}/${lr.total_steps || newChain.length})`,
              `${lr.leave_type_name} จำนวน ${lr.amount} ${lr.unit === "hour" ? "ชม." : "วัน"}`,
            ]
          );
        }
      } else {
        await client.query(
          `INSERT INTO notifications (employee_id, title, message, type)
           VALUES ($1, $2, $3, $4)`,
          [
            lr.employee_id,
            finalStatus === "approved" ? "อนุมัติคำขอลาแล้ว ✅" : "คำขอลาไม่ผ่านการอนุมัติ ❌",
            `${lr.leave_type_name} จำนวน ${lr.amount} ${lr.unit === "hour" ? "ชม." : "วัน"} ${reviewNote ? `(${reviewNote})` : ""}`,
            finalStatus === "approved" ? "success" : "error",
          ]
        );
      }

      return updRes.rows[0];
    });

    if (result.status === "pending") {
      await sendPushToRoles(["hr", "admin"], {
        title: "คำขอลาส่งต่อรออนุมัติ 📋",
        body: `${result.leave_type_name} จำนวน ${result.amount} ${result.unit === "hour" ? "ชม." : "วัน"}`,
        url: "/?tab=hr&sub=approvals",
      });
    } else {
      await sendPushToEmployee(Number(result.employee_id), {
        title: result.status === "approved" ? "อนุมัติคำขอลาแล้ว ✅" : "คำขอลาไม่ผ่านการอนุมัติ ❌",
        body: `${result.leave_type_name} จำนวน ${result.amount} ${result.unit === "hour" ? "ชม." : "วัน"}`,
        url: "/?tab=employee",
      });
    }

    return NextResponse.json({ ok: true, leaveRequest: result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to review leave" },
      { status: 500 }
    );
  }
}