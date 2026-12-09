import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { sendPushToEmployee, sendPushToEmployees, sendPushToRoles } from "@/lib/push";

function calcHours(startTime?: string, endTime?: string, fallback = 2): number {
  if (!startTime || !endTime) return fallback;
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return fallback;
  let diffMin = eh * 60 + em - (sh * 60 + sm);
  if (diffMin <= 0) diffMin += 24 * 60;
  return Math.max(0.5, Math.round((diffMin / 60) * 10) / 10);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      action,
      employeeId,
      departmentId,
      otDate,
      startTime,
      endTime,
      hours,
      reason,
      status,
    } = body;

    if (!otDate) {
      return NextResponse.json({ ok: false, error: "กรุณาระบุวันที่ทำโอที" }, { status: 400 });
    }

    const computedHours = Number(hours) > 0 ? Number(hours) : calcHours(startTime, endTime, 2);
    const timeTag = startTime && endTime ? `[${startTime}-${endTime}] ` : startTime ? `[เริ่ม ${startTime}] ` : "";
    const finalReason = `${timeTag}${String(reason || "ทำงานล่วงเวลา (OT)").trim()}`;

    if (action === "assign_ot" && departmentId && !employeeId) {
      const empRes = await query(
        `SELECT id FROM employees WHERE department_id = $1`,
        [Number(departmentId)]
      );
      const empIds: number[] = empRes.rows.map((r) => Number(r.id));

      if (empIds.length === 0) {
        return NextResponse.json({ ok: false, error: "ไม่พบพนักงานในแผนกที่เลือก" }, { status: 404 });
      }

      for (const empId of empIds) {
        await query(
          `INSERT INTO overtime_requests (employee_id, ot_date, hours, reason, status)
           VALUES ($1, $2, $3, $4, $5)`,
          [empId, otDate, computedHours, finalReason, "approved"]
        );
      }

      await sendPushToEmployees(empIds, {
        title: "HR กำหนดตาราง OT / กะเพิ่ม 🌙",
        body: `วันที่ ${otDate} (${computedHours} ชม.) • ${finalReason}`,
        url: "/?tab=attendance",
      });

      return NextResponse.json({ ok: true, assignedCount: empIds.length });
    }

    if (!employeeId) {
      return NextResponse.json({ ok: false, error: "กรุณาระบุพนักงาน" }, { status: 400 });
    }

    const finalStatus = action === "assign_ot" ? "approved" : status || "pending";

    const result = await query(
      `INSERT INTO overtime_requests (employee_id, ot_date, hours, reason, status)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [Number(employeeId), otDate, computedHours, finalReason, finalStatus]
    );

    if (action === "assign_ot") {
      await sendPushToEmployee(Number(employeeId), {
        title: "HR กำหนดตาราง OT ให้คุณ 🌙",
        body: `วันที่ ${otDate} (${computedHours} ชม.) • ${finalReason}`,
        url: "/?tab=attendance",
      });
    } else {
      await sendPushToRoles(["hr", "admin", "manager"], {
        title: "มีคำขอทำ OT ใหม่ 🌙",
        body: `วันที่ ${otDate} (${computedHours} ชม.) • ${finalReason}`,
        url: "/?tab=hr&sub=approvals",
      });
    }

    return NextResponse.json({ ok: true, overtimeRequest: result.rows[0] });
  } catch (err) {
    console.error("POST /api/overtime error:", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "บันทึกข้อมูล OT ไม่สำเร็จ" },
      { status: 500 }
    );
  }
}