import { NextRequest, NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { sendPushToEmployee, sendPushToEmployees } from "@/lib/push";

function getMonthDateBounds(periodMonth: string): { startDate: string; endDate: string } {
  const [yStr, mStr] = periodMonth.split("-");
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || new Date().getMonth() + 1;
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { startDate, endDate };
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await query(`
      ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS period_start DATE;
      ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS period_end DATE;
    `);

    const { searchParams } = new URL(req.url);
    const periodMonth = searchParams.get("periodMonth");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (periodMonth) {
      params.push(periodMonth);
      conditions.push(`pr.period_month = $${params.length}`);
    }
    if (startDate && endDate) {
      params.push(startDate, endDate);
      conditions.push(
        `(COALESCE(pr.period_start, (pr.period_month || '-01')::date) <= $${params.length}::date AND COALESCE(pr.period_end, ((pr.period_month || '-01')::date + INTERVAL '1 month - 1 day')::date) >= $${params.length - 1}::date)`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const [settings, records] = await Promise.all([
      query(`SELECT * FROM payroll_settings WHERE id = 1`),
      query(
        `
        SELECT pr.*, e.full_name AS employee_name, e.emp_code, e.position, d.name AS department_name
        FROM payroll_records pr
        JOIN employees e ON pr.employee_id = e.id
        LEFT JOIN departments d ON e.department_id = d.id
        ${whereClause}
        ORDER BY pr.period_month DESC, pr.employee_id ASC
      `,
        params
      ),
    ]);
    return NextResponse.json({
      ok: true,
      settings: settings.rows[0] ?? null,
      records: records.rows,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to fetch payroll" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await query(`
      ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS period_start DATE;
      ALTER TABLE payroll_records ADD COLUMN IF NOT EXISTS period_end DATE;
    `);

    const body = await req.json();
    const { action, payload } = body;

    if (action === "update_settings") {
      const {
        ssoRate,
        ssoMaxWage,
        pvdRate,
        taxRate,
        otMultiplier,
        holidayOtMultiplier,
        lateDeductionPerMinute,
        absentDeductionPerDay,
      } = payload;

      const res = await query(
        `UPDATE payroll_settings SET
          sso_rate = $1,
          sso_max_wage = $2,
          pvd_rate = $3,
          tax_rate = $4,
          ot_multiplier = $5,
          holiday_ot_multiplier = $6,
          late_deduction_per_minute = $7,
          absent_deduction_per_day = $8,
          updated_at = NOW()
         WHERE id = 1 RETURNING *`,
        [
          Number(ssoRate),
          Number(ssoMaxWage),
          Number(pvdRate),
          Number(taxRate),
          Number(otMultiplier),
          Number(holidayOtMultiplier),
          Number(lateDeductionPerMinute),
          Number(absentDeductionPerDay),
        ]
      );
      return NextResponse.json({ ok: true, settings: res.rows[0] });
    }

    if (action === "generate") {
      const periodMode: "month" | "range" = payload?.periodMode === "range" ? "range" : "month";
      const rawPeriodMonth: string = payload?.periodMonth || new Date().toISOString().slice(0, 7);
      const bounds = getMonthDateBounds(rawPeriodMonth);
      const startDate: string = periodMode === "range" && payload?.startDate ? payload.startDate : bounds.startDate;
      const endDate: string = periodMode === "range" && payload?.endDate ? payload.endDate : bounds.endDate;
      const periodKey: string =
        periodMode === "range" ? `${startDate}..${endDate}` : rawPeriodMonth;

      const payCycleFilter: string = payload?.payCycle || "all";
      const bonusDefault = Number(payload?.bonusDefault || 0);
      const allowanceDefault = Number(payload?.allowanceDefault || 0);

      const records = await withTransaction(async (client) => {
        const settingsRes = await client.query(`SELECT * FROM payroll_settings WHERE id = 1`);
        const cfg = settingsRes.rows[0];

        const empsRes = await client.query(`
          SELECT e.*, s.shift_allowance
          FROM employees e
          LEFT JOIN shifts s ON e.shift_id = s.id
          WHERE e.status = 'active' AND COALESCE(e.employment_status, 'active') != 'resigned'
          ORDER BY e.id ASC
        `);

        const generated = [];

        for (const emp of empsRes.rows) {
          const empPayCycle = emp.pay_cycle || "monthly";
          if (payCycleFilter !== "all" && empPayCycle !== payCycleFilter) {
            continue;
          }

          const attRes = await client.query(
            `SELECT work_date, action_type, late_minutes, early_leave_minutes, status, session_label
             FROM attendance_logs
             WHERE employee_id = $1 AND work_date BETWEEN $2::date AND $3::date`,
            [emp.id, startDate, endDate]
          );

          const rows = attRes.rows as Array<{
            work_date: string;
            late_minutes?: number;
            session_label?: string;
          }>;
          const uniqueDays = new Set(rows.map((r) => String(r.work_date).slice(0, 10)));
          const workDays = uniqueDays.size;
          const lateMinutes = rows.reduce((sum, r) => sum + Number(r.late_minutes || 0), 0);
          const holidayWorkCount = rows.filter((r) => r.session_label === "วันหยุด").length;
          const totalHours = workDays * 8;
          const absentDays = 0;

          const otReqRes = await client.query(
            `SELECT COALESCE(SUM(hours), 0)::numeric AS ot_hours
             FROM overtime_requests
             WHERE employee_id = $1 AND status = 'approved' AND reward_type = 'pay'
               AND ot_date BETWEEN $2::date AND $3::date`,
            [emp.id, startDate, endDate]
          );
          const approvedOtHours = Number(otReqRes.rows[0]?.ot_hours || 0);

          const offsiteRes = await client.query(
            `SELECT COALESCE(SUM(allowance_amount), 0)::numeric AS offsite_total
             FROM offsite_requests
             WHERE employee_id = $1 AND status = 'approved'
               AND start_datetime::date BETWEEN $2::date AND $3::date`,
            [emp.id, startDate, endDate]
          );
          const offsiteAllowance = Number(offsiteRes.rows[0]?.offsite_total || 0);

          const loanRes = await client.query(
            `SELECT COALESCE(SUM(monthly_installment), 0)::numeric AS loan_deduct
             FROM employee_loans
             WHERE employee_id = $1 AND status = 'active' AND remaining_balance > 0`,
            [emp.id]
          );
          const loanDeduction = Number(loanRes.rows[0]?.loan_deduct || 0);

          const rawSalary = Number(emp.base_salary);
          const diffDays = Math.max(
            1,
            Math.round((new Date(endDate).getTime() - new Date(startDate).getTime()) / 86400000) + 1
          );
          const baseSalary =
            empPayCycle === "daily"
              ? Math.round((rawSalary / 30) * Math.max(workDays, 0))
              : periodMode === "range" && diffDays < 28
              ? Math.round((rawSalary / 30) * diffDays)
              : empPayCycle === "weekly"
              ? Math.round(rawSalary / 4)
              : empPayCycle === "semi_monthly"
              ? Math.round(rawSalary / 2)
              : rawSalary;

          const shiftAllowance = Number(emp.shift_allowance || 0) * Math.max(workDays, 1);
          const positionAllowance = Number(emp.position_allowance || 0);
          const attendanceBonus = lateMinutes === 0 && workDays > 0 ? Number(cfg.attendance_bonus || 0) : 0;
          const otPay =
            Math.round(holidayWorkCount * 4 * Number(emp.hourly_rate) * Number(cfg.holiday_ot_multiplier)) +
            Math.round(approvedOtHours * Number(emp.hourly_rate) * Number(cfg.ot_multiplier));
          const bonus = bonusDefault + attendanceBonus;
          const otherAllowance = allowanceDefault + positionAllowance + offsiteAllowance;

          const lateDeduction = Math.round(lateMinutes * Number(cfg.late_deduction_per_minute));
          const absentDeduction = Math.round(absentDays * Number(cfg.absent_deduction_per_day));

          const ssoBase = Math.min(baseSalary, Number(cfg.sso_max_wage));
          const ssoDeduction = Math.round(ssoBase * Number(cfg.sso_rate));
          const pvdDeduction = Math.round(baseSalary * Number(cfg.pvd_rate));
          const gross = baseSalary + shiftAllowance + otPay + bonus + otherAllowance;
          const taxDeduction = Math.round(gross * Number(cfg.tax_rate));
          const otherDeduction = loanDeduction;

          const netSalary = Math.max(
            0,
            gross - lateDeduction - absentDeduction - ssoDeduction - pvdDeduction - taxDeduction - otherDeduction
          );

          const upRes = await client.query(
            `INSERT INTO payroll_records (
              employee_id, period_month, period_start, period_end, base_salary, work_days, total_hours, late_minutes, absent_days,
              shift_allowance, ot_pay, bonus, other_allowance, offsite_allowance, pay_cycle,
              late_deduction, absent_deduction, sso_deduction, pvd_deduction, tax_deduction, other_deduction,
              net_salary, status, generated_at
            ) VALUES ($1,$2,$3::date,$4::date,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,'draft',NOW())
            ON CONFLICT (employee_id, period_month) DO UPDATE SET
              period_start=$3::date, period_end=$4::date,
              base_salary=$5, work_days=$6, total_hours=$7, late_minutes=$8, absent_days=$9,
              shift_allowance=$10, ot_pay=$11, bonus=$12, other_allowance=$13, offsite_allowance=$14, pay_cycle=$15,
              late_deduction=$16, absent_deduction=$17, sso_deduction=$18, pvd_deduction=$19,
              tax_deduction=$20, other_deduction=$21, net_salary=$22, generated_at=NOW()
            RETURNING *`,
            [
              emp.id,
              periodKey,
              startDate,
              endDate,
              baseSalary,
              workDays,
              totalHours,
              lateMinutes,
              absentDays,
              shiftAllowance,
              otPay,
              bonus,
              otherAllowance,
              offsiteAllowance,
              empPayCycle,
              lateDeduction,
              absentDeduction,
              ssoDeduction,
              pvdDeduction,
              taxDeduction,
              otherDeduction,
              netSalary,
            ]
          );
          generated.push(upRes.rows[0]);
        }

        return generated;
      });

      if (records.length > 0) {
        const empIds = records.map((r) => Number(r.employee_id)).filter((id) => id > 0);
        await sendPushToEmployees(empIds, {
          title: `💰 สลิปเงินเดือนงวด ${periodKey} ออกแล้ว`,
          body: "ตรวจสอบสลิปเงินเดือนและรายได้สุทธิได้ที่เมนู บัญชี & เอกสารฉัน",
          url: "/?tab=selfservice&sub=payslips",
        });
      }

      return NextResponse.json({ ok: true, count: records.length, records });
    }

    if (action === "update_status") {
      const { id, status } = payload;
      const res = await query(
        `UPDATE payroll_records SET status = $1 WHERE id = $2 RETURNING *`,
        [status, Number(id)]
      );
      if (res.rows[0] && status === "paid") {
        await sendPushToEmployee(Number(res.rows[0].employee_id), {
          title: `💸 จ่ายเงินเดือนงวด ${res.rows[0].period_month} แล้ว`,
          body: "สามารถเปิดดูและดาวน์โหลดสลิปเงินเดือนได้ทันที",
          url: "/?tab=selfservice&sub=payslips",
        });
      }
      return NextResponse.json({ ok: true, record: res.rows[0] });
    }

    return NextResponse.json({ ok: false, error: "Invalid payroll action" }, { status: 400 });
  } catch (error) {
    console.error("Payroll error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Payroll error" },
      { status: 500 }
    );
  }
}