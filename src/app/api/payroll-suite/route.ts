import { NextRequest, NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { sendPushToAll, sendPushToRoles } from "@/lib/push";

// Progressive Thai Personal Income Tax (มาตรา 50(1))
function calculateAnnualThaiTax(netTaxableIncome: number): number {
  if (netTaxableIncome <= 150000) return 0;
  let tax = 0;
  const brackets: Array<[number, number, number]> = [
    [150000, 300000, 0.05],
    [300000, 500000, 0.1],
    [500000, 750000, 0.15],
    [750000, 1000000, 0.2],
    [1000000, 2000000, 0.25],
    [2000000, 5000000, 0.3],
    [5000000, Infinity, 0.35],
  ];
  for (const [min, max, rate] of brackets) {
    if (netTaxableIncome > min) {
      const taxableInBracket = Math.min(netTaxableIncome, max) - min;
      tax += taxableInBracket * rate;
    }
  }
  return Math.round(tax * 100) / 100;
}

let suiteTablesReady = false;

async function ensureSuiteTables() {
  if (suiteTablesReady) return;
  // 1. Company Tax & SSO Profile + Payroll Settings
  await query(`
    ALTER TABLE companies
    ADD COLUMN IF NOT EXISTS branch_code VARCHAR(10) DEFAULT '00000',
    ADD COLUMN IF NOT EXISTS branch_name VARCHAR(150) DEFAULT 'สำนักงานใหญ่',
    ADD COLUMN IF NOT EXISTS sso_account_no VARCHAR(30) DEFAULT '',
    ADD COLUMN IF NOT EXISTS sso_branch_code VARCHAR(20) DEFAULT '00',
    ADD COLUMN IF NOT EXISTS efiling_mode VARCHAR(30) DEFAULT 'export_file',
    ADD COLUMN IF NOT EXISTS efiling_api_endpoint TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS efiling_client_id VARCHAR(150) DEFAULT ''
  `);

  await query(`
    ALTER TABLE payroll_settings
    ADD COLUMN IF NOT EXISTS engine_mode VARCHAR(30) DEFAULT 'smart',
    ADD COLUMN IF NOT EXISTS pay_frequency VARCHAR(30) DEFAULT 'monthly',
    ADD COLUMN IF NOT EXISTS split_installments INTEGER DEFAULT 1,
    ADD COLUMN IF NOT EXISTS close_day_mode VARCHAR(20) DEFAULT 'auto',
    ADD COLUMN IF NOT EXISTS custom_close_day INTEGER DEFAULT 25,
    ADD COLUMN IF NOT EXISTS work_days_basis INTEGER DEFAULT 30,
    ADD COLUMN IF NOT EXISTS work_hours_per_day INTEGER DEFAULT 8
  `);
  await query(`
    ALTER TABLE payroll_records
    ADD COLUMN IF NOT EXISTS position_allowance NUMERIC(12,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS ot_hours NUMERIC(10,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS ot_pay NUMERIC(12,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS late_deduction NUMERIC(12,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS sso_deduction NUMERIC(12,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tax_deduction NUMERIC(12,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS net_salary NUMERIC(12,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'calculated'
  `);

  // 2. Payroll Period Closing & Lock Table
  await query(`
    CREATE TABLE IF NOT EXISTS payroll_periods (
      id SERIAL PRIMARY KEY,
      period_month VARCHAR(7) UNIQUE NOT NULL, -- '2026-10'
      period_label VARCHAR(100) NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      pay_date DATE NOT NULL,
      tax_pay_date DATE NOT NULL,
      status VARCHAR(20) DEFAULT 'draft', -- 'draft' | 'calculated' | 'closed'
      closed_by VARCHAR(150) DEFAULT '',
      closed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  // 3. Time Adjustment & Retroactive Employee Check-in Requests
  await query(`
    CREATE TABLE IF NOT EXISTS time_correction_requests (
      id SERIAL PRIMARY KEY,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      work_date DATE NOT NULL,
      requested_check_in VARCHAR(10) DEFAULT '',
      requested_check_out VARCHAR(10) DEFAULT '',
      reason TEXT NOT NULL,
      status VARCHAR(20) DEFAULT 'pending', -- 'pending' | 'approved' | 'rejected'
      reviewed_by VARCHAR(150) DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS attendance_edit_history (
      id SERIAL PRIMARY KEY,
      attendance_log_id INTEGER,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      work_date DATE NOT NULL,
      old_value TEXT DEFAULT '',
      new_value TEXT NOT NULL,
      reason TEXT NOT NULL,
      edited_by VARCHAR(150) NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  // 4. Business Units (Job Master, Time Frame, Employee With Job, Business Unit)
  await query(`
    CREATE TABLE IF NOT EXISTS job_masters (
      id SERIAL PRIMARY KEY,
      code VARCHAR(40) UNIQUE NOT NULL,
      title VARCHAR(150) NOT NULL,
      min_staff INTEGER DEFAULT 1,
      max_staff INTEGER DEFAULT 10,
      description TEXT DEFAULT ''
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS time_frames (
      id SERIAL PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      shift_ids_json JSONB DEFAULT '[]'::jsonb,
      description TEXT DEFAULT ''
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS employee_jobs (
      id SERIAL PRIMARY KEY,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      job_master_id INTEGER NOT NULL REFERENCES job_masters(id) ON DELETE CASCADE,
      UNIQUE(employee_id, job_master_id)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS business_units (
      id SERIAL PRIMARY KEY,
      code VARCHAR(40) UNIQUE NOT NULL,
      name VARCHAR(180) NOT NULL,
      job_master_ids_json JSONB DEFAULT '[]'::jsonb,
      time_frame_id INTEGER REFERENCES time_frames(id) ON DELETE SET NULL,
      description TEXT DEFAULT ''
    )
  `);

  // 5. Scheduled Org / Position Restructuring (Up to 10 org levels / 20 position levels)
  await query(`
    CREATE TABLE IF NOT EXISTS org_restructure_plans (
      id SERIAL PRIMARY KEY,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      new_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      new_position VARCHAR(150) NOT NULL,
      org_level INTEGER DEFAULT 1,
      position_level INTEGER DEFAULT 1,
      effective_date DATE NOT NULL,
      note TEXT DEFAULT '',
      status VARCHAR(20) DEFAULT 'scheduled', -- 'scheduled' | 'applied'
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  // 6. Onboarding Courses & Quizzes
  await query(`
    CREATE TABLE IF NOT EXISTS onboarding_courses (
      id SERIAL PRIMARY KEY,
      category VARCHAR(60) NOT NULL, -- 'culture' | 'structure' | 'job_role' | 'team'
      title VARCHAR(200) NOT NULL,
      content TEXT NOT NULL,
      quiz_question TEXT NOT NULL,
      quiz_options_json JSONB DEFAULT '[]'::jsonb,
      correct_index INTEGER DEFAULT 0,
      auto_assign_new_hires BOOLEAN DEFAULT TRUE
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS onboarding_progress (
      id SERIAL PRIMARY KEY,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES onboarding_courses(id) ON DELETE CASCADE,
      score INTEGER DEFAULT 0,
      completed BOOLEAN DEFAULT FALSE,
      completed_at TIMESTAMPTZ,
      UNIQUE(employee_id, course_id)
    )
  `);

  // 7. Probation Evaluations
  await query(`
    CREATE TABLE IF NOT EXISTS probation_reviews (
      id SERIAL PRIMARY KEY,
      employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
      evaluator_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
      due_date DATE NOT NULL,
      template_name VARCHAR(150) DEFAULT 'แบบประเมินทดลองงานมาตรฐาน 119 วัน',
      reveal_to_employee BOOLEAN DEFAULT FALSE,
      score_work INTEGER DEFAULT 0,
      score_attitude INTEGER DEFAULT 0,
      score_punctuality INTEGER DEFAULT 0,
      total_score INTEGER DEFAULT 0,
      decision VARCHAR(30) DEFAULT 'pending', -- 'pending' | 'passed' | 'failed' | 'extended'
      decision_note TEXT DEFAULT '',
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  // Seed default onboarding courses if empty
  const courseCount = await query(`SELECT COUNT(*)::int AS cnt FROM onboarding_courses`);
  if ((courseCount.rows[0]?.cnt || 0) === 0) {
    await query(
      `INSERT INTO onboarding_courses (category, title, content, quiz_question, quiz_options_json, correct_index)
       VALUES
       ('culture', 'วัฒนธรรมองค์กรและค่านิยมหลัก (Culture & Values)', 'มุ่งเน้นความโปร่งใส ทำงานเป็นทีม และส่งมอบคุณภาพงานตรงเวลา', 'หัวใจสำคัญของการทำงานร่วมกันในองค์กรคือข้อใด?', '["ทำงานคนเดียวไม่สื่อสาร","โปร่งใส ทำงานเป็นทีม และตรงเวลา","มาสายได้ทุกวัน"]', 1),
       ('structure', 'การใช้งานแอปลงเวลา GPS & การยื่นขออนุมัติ 24/7', 'พนักงานลงเวลาผ่านพิกัด GPS และถ่ายภาพสด พร้อมดูสลิปเงินเดือนและยื่นเอกสารผ่านมือถือได้ตลอดเวลา', 'หากไม่สามารถลงเวลาได้เนื่องจากเหตุสุดวิสัย พนักงานต้องทำอย่างไร?', '["ปล่อยผ่านไม่ต้องแจ้ง","ยื่นคำขอแจ้ง HR ยืนยันและลงเวลาย้อนหลังพร้อมเหตุผล","ให้เพื่อนสแกนแทน"]', 1)`
    );
  }
  suiteTablesReady = true;
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureSuiteTables();

    const scope = req.nextUrl.searchParams.get("scope") || "all";
    const periodMonth = req.nextUrl.searchParams.get("periodMonth") || "2026-10";

    if (scope === "org") {
      const [jobMasters, timeFrames, empJobs, businessUnits, restructures, courses, progress, probations] =
        await Promise.all([
          query(`SELECT * FROM job_masters ORDER BY id DESC`),
          query(`SELECT * FROM time_frames ORDER BY id DESC`),
          query(`SELECT ej.*, e.full_name, e.emp_code, jm.title AS job_title FROM employee_jobs ej JOIN employees e ON ej.employee_id = e.id JOIN job_masters jm ON ej.job_master_id = jm.id`),
          query(`SELECT bu.*, tf.name AS time_frame_name FROM business_units bu LEFT JOIN time_frames tf ON bu.time_frame_id = tf.id ORDER BY bu.id DESC`),
          query(`SELECT rp.*, e.full_name, e.emp_code, d.name AS new_dept_name FROM org_restructure_plans rp JOIN employees e ON rp.employee_id = e.id LEFT JOIN departments d ON rp.new_department_id = d.id ORDER BY rp.effective_date ASC`),
          query(`SELECT * FROM onboarding_courses ORDER BY id ASC`),
          query(`SELECT op.*, e.full_name, e.emp_code, oc.title AS course_title FROM onboarding_progress op JOIN employees e ON op.employee_id = e.id JOIN onboarding_courses oc ON op.course_id = oc.id`),
          query(`SELECT pr.*, e.full_name, e.emp_code, e.hire_date, ev.full_name AS evaluator_name FROM probation_reviews pr JOIN employees e ON pr.employee_id = e.id LEFT JOIN employees ev ON pr.evaluator_id = ev.id ORDER BY pr.due_date ASC`),
        ]);
      return NextResponse.json({
        ok: true,
        jobMasters: jobMasters.rows,
        timeFrames: timeFrames.rows,
        employeeJobs: empJobs.rows,
        businessUnits: businessUnits.rows,
        restructurePlans: restructures.rows,
        onboardingCourses: courses.rows,
        onboardingProgress: progress.rows,
        probationReviews: probations.rows,
      });
    }

    const [yr, mo] = periodMonth.split("-").map(Number);

    // Default cycle: 26th of prev month to 25th of selected month
    const prevMonth = mo === 1 ? 12 : mo - 1;
    const prevYear = mo === 1 ? yr - 1 : yr;
    const defaultStart = `${prevYear}-${String(prevMonth).padStart(2, "0")}-26`;
    const defaultEnd = `${yr}-${String(mo).padStart(2, "0")}-25`;
    const lastDay = new Date(yr, mo, 0).getDate();
    const defaultPay = `${yr}-${String(mo).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    const nextMonth = mo === 12 ? 1 : mo + 1;
    const nextYear = mo === 12 ? yr + 1 : yr;
    const defaultTaxPay = `${nextYear}-${String(nextMonth).padStart(2, "0")}-07`;

    let periodRes = await query(`SELECT * FROM payroll_periods WHERE period_month = $1`, [periodMonth]);
    if (periodRes.rows.length === 0) {
      await query(
        `INSERT INTO payroll_periods (period_month, period_label, start_date, end_date, pay_date, tax_pay_date, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'draft')
         ON CONFLICT (period_month) DO NOTHING`,
        [periodMonth, `งวดเดือน ${periodMonth}`, defaultStart, defaultEnd, defaultPay, defaultTaxPay]
      );
      periodRes = await query(`SELECT * FROM payroll_periods WHERE period_month = $1`, [periodMonth]);
    }
    const period = periodRes.rows[0];

    const [companyRes, settingsRes, employeesRes, logsRes, recordsRes, correctionRes, editHistRes] =
      await Promise.all([
        query(`SELECT * FROM companies ORDER BY id ASC LIMIT 1`),
        query(`SELECT * FROM payroll_settings ORDER BY id ASC LIMIT 1`),
        query(
          `SELECT e.id, e.emp_code, e.full_name, e.department_id, e.position, e.pay_cycle,
                  e.base_salary, e.hourly_rate, e.position_allowance, e.national_id, e.tax_allowance_amount,
                  d.name AS department_name, d.code AS department_code, s.name AS shift_name
           FROM employees e
           LEFT JOIN departments d ON e.department_id = d.id
           LEFT JOIN shifts s ON e.shift_id = s.id
           WHERE e.status != 'resigned'
           ORDER BY e.emp_code ASC`
        ),
        query(
          `SELECT al.id, al.employee_id, al.work_date, al.action_type, al.timestamp, al.status,
                  al.session_label, al.late_minutes, al.early_leave_minutes,
                  e.full_name, e.emp_code, d.name AS department_name
           FROM attendance_logs al
           JOIN employees e ON al.employee_id = e.id
           LEFT JOIN departments d ON e.department_id = d.id
           WHERE al.work_date BETWEEN $1 AND $2
           ORDER BY al.work_date DESC, al.timestamp ASC`,
          [period.start_date, period.end_date]
        ),
        query(
          `SELECT pr.*, e.full_name, e.emp_code, e.national_id, e.tax_allowance_amount,
                  d.name AS department_name
           FROM payroll_records pr
           JOIN employees e ON pr.employee_id = e.id
           LEFT JOIN departments d ON e.department_id = d.id
           WHERE pr.period_month = $1
           ORDER BY e.emp_code ASC`,
          [periodMonth]
        ),
        query(
          `SELECT tcr.*, e.full_name, e.emp_code
           FROM time_correction_requests tcr
           JOIN employees e ON tcr.employee_id = e.id
           ORDER BY tcr.created_at DESC LIMIT 60`
        ),
        query(
          `SELECT aeh.*, e.full_name, e.emp_code
           FROM attendance_edit_history aeh
           JOIN employees e ON aeh.employee_id = e.id
           ORDER BY aeh.created_at DESC LIMIT 60`
        ),
      ]);

    // Detect unpaired check-ins & holiday work
    const byEmpDate = new Map<string, Record<string, unknown>[]>();
    for (const log of logsRes.rows) {
      const key = `${log.employee_id}_${String(log.work_date).slice(0, 10)}`;
      if (!byEmpDate.has(key)) byEmpDate.set(key, []);
      byEmpDate.get(key)!.push(log);
    }

    const anomalies: Record<string, unknown>[] = [];
    for (const emp of employeesRes.rows) {
      let missingPairDays = 0;
      let holidayWorkDays = 0;
      let attendedDays = 0;

      for (const [k, dayLogs] of byEmpDate.entries()) {
        if (!k.startsWith(`${emp.id}_`)) continue;
        attendedDays += 1;
        const ins = dayLogs.filter((x) => x.action_type === "check_in").length;
        const outs = dayLogs.filter((x) => x.action_type === "check_out").length;
        if (ins !== outs) missingPairDays += 1;
        if (dayLogs.some((x) => x.session_label === "วันหยุด" || x.status === "holiday_work")) {
          holidayWorkDays += 1;
        }
      }

      const estimatedAbsentDays = Math.max(0, 22 - attendedDays);
      anomalies.push({
        employee_id: emp.id,
        emp_code: emp.emp_code,
        full_name: emp.full_name,
        department_id: emp.department_id,
        department_name: emp.department_name || "-",
        position: emp.position || "-",
        pay_cycle: emp.pay_cycle || "monthly",
        attended_days: attendedDays,
        missing_pair_days: missingPairDays,
        estimated_absent_days: estimatedAbsentDays,
        holiday_work_days: holidayWorkDays,
      });
    }

    return NextResponse.json({
      ok: true,
      company: companyRes.rows[0] || null,
      settings: settingsRes.rows[0] || null,
      period,
      employees: employeesRes.rows,
      anomalies,
      payrollRecords: recordsRes.rows,
      attendanceLogs: logsRes.rows,
      correctionRequests: correctionRes.rows,
      editHistory: editHistRes.rows,
    });
  } catch (error) {
    console.error("Payroll suite GET error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load suite" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();
    await ensureSuiteTables();
    const body = await req.json();
    const { action } = body;

    // 1. Save Company Tax/SSO Info & Payroll Engine Settings
    if (action === "save_company_and_payroll_settings") {
      const { company, settings } = body;
      if (company) {
        await query(
          `UPDATE companies
           SET name = COALESCE($1, name),
               tax_id = COALESCE($2, tax_id),
               address = COALESCE($3, address),
               phone = COALESCE($4, phone),
               branch_code = COALESCE($5, branch_code),
               branch_name = COALESCE($6, branch_name),
               sso_account_no = COALESCE($7, sso_account_no),
               sso_branch_code = COALESCE($8, sso_branch_code),
               efiling_mode = COALESCE($9, efiling_mode),
               efiling_api_endpoint = COALESCE($10, efiling_api_endpoint),
               efiling_client_id = COALESCE($11, efiling_client_id),
               default_weekly_off_days = COALESCE($12, default_weekly_off_days)
           WHERE id = (SELECT id FROM companies ORDER BY id ASC LIMIT 1)`,
          [
            company.name,
            company.tax_id,
            company.address,
            company.phone,
            company.branch_code,
            company.branch_name,
            company.sso_account_no,
            company.sso_branch_code,
            company.efiling_mode,
            company.efiling_api_endpoint,
            company.efiling_client_id,
            company.default_weekly_off_days ?? null,
          ]
        );
      }

      if (settings) {
        await query(
          `UPDATE payroll_settings
           SET engine_mode = COALESCE($1, engine_mode),
               pay_frequency = COALESCE($2, pay_frequency),
               split_installments = COALESCE($3, split_installments),
               close_day_mode = COALESCE($4, close_day_mode),
               custom_close_day = COALESCE($5, custom_close_day),
               work_days_basis = COALESCE($6, work_days_basis),
               work_hours_per_day = COALESCE($7, work_hours_per_day),
               sso_rate_employee = COALESCE($8, sso_rate_employee),
               sso_rate_employer = COALESCE($9, sso_rate_employer),
               sso_max_wage = COALESCE($10, sso_max_wage)
           WHERE id = (SELECT id FROM payroll_settings ORDER BY id ASC LIMIT 1)`,
          [
            settings.engine_mode,
            settings.pay_frequency,
            Number(settings.split_installments || 1),
            settings.close_day_mode,
            Number(settings.custom_close_day || 25),
            Number(settings.work_days_basis || 30),
            Number(settings.work_hours_per_day || 8),
            Number(settings.sso_rate_employee ?? 5),
            Number(settings.sso_rate_employer ?? 5),
            Number(settings.sso_max_wage ?? 15000),
          ]
        );
      }
      return NextResponse.json({ ok: true });
    }

    // 2. Calculate Organization / Individual Payroll (Salary + OT + SSO + Thai Progressive Tax)
    if (action === "calculate_payroll") {
      const { periodMonth = "2026-10", employeeIds = [] } = body;

      const periodRes = await query(`SELECT * FROM payroll_periods WHERE period_month = $1`, [periodMonth]);
      const period = periodRes.rows[0];
      if (period?.status === "closed") {
        return NextResponse.json(
          { ok: false, error: "งวดบัญชีนี้ปิดงวดแล้ว ไม่สามารถคำนวณทับได้" },
          { status: 400 }
        );
      }

      const settingsRes = await query(`SELECT * FROM payroll_settings ORDER BY id ASC LIMIT 1`);
      const st = settingsRes.rows[0] || {
        sso_rate_employee: 5,
        sso_max_wage: 15000,
        work_days_basis: 30,
        work_hours_per_day: 8,
      };

      const empSql =
        Array.isArray(employeeIds) && employeeIds.length > 0
          ? `SELECT * FROM employees WHERE status != 'resigned' AND id = ANY($1::int[])`
          : `SELECT * FROM employees WHERE status != 'resigned'`;
      const empRes = await query(
        empSql,
        Array.isArray(employeeIds) && employeeIds.length > 0 ? [employeeIds] : []
      );

      await withTransaction(async (client) => {
        const [otAggRes, lateAggRes] = await Promise.all([
          client.query(
            `SELECT employee_id, COALESCE(SUM(hours), 0)::numeric AS hrs
             FROM overtime_requests
             WHERE status = 'approved' AND ot_date BETWEEN $1 AND $2
             GROUP BY employee_id`,
            [period.start_date, period.end_date]
          ),
          client.query(
            `SELECT employee_id, COALESCE(SUM(late_minutes), 0)::int AS mins
             FROM attendance_logs
             WHERE work_date BETWEEN $1 AND $2
             GROUP BY employee_id`,
            [period.start_date, period.end_date]
          ),
        ]);

        const otMap = new Map<number, number>();
        for (const r of otAggRes.rows) otMap.set(Number(r.employee_id), Number(r.hrs || 0));
        const lateMap = new Map<number, number>();
        for (const r of lateAggRes.rows) lateMap.set(Number(r.employee_id), Number(r.mins || 0));

        const workDaysVal = Number(st.work_days_basis || 30);
        const workHoursVal = Number(st.work_hours_per_day || 8);
        const ssoRateEmp = Number(st.sso_rate_employee || 5) / 100;
        const ssoMaxWage = Number(st.sso_max_wage || 15000);

        const upsertQueries = empRes.rows.map((emp) => {
          const baseSalary = Number(emp.base_salary || 0);
          const posAllow = Number(emp.position_allowance || 0);
          const otHours = otMap.get(Number(emp.id)) || 0;
          const hourly = Number(emp.hourly_rate || 0) || baseSalary / (workDaysVal * workHoursVal);
          const otPay = Math.round(otHours * hourly * 1.5 * 100) / 100;
          const lateMins = lateMap.get(Number(emp.id)) || 0;
          const lateDeduction = Math.round((lateMins / 60) * hourly * 100) / 100;
          const cappedWage = Math.min(baseSalary, ssoMaxWage);
          const ssoDeduction = Math.round(cappedWage * ssoRateEmp);

          const annualGross = (baseSalary + posAllow + otPay) * 12;
          const expenseDeduction = Math.min(100000, annualGross * 0.5);
          const personalAndExtraAllowance = Number(emp.tax_allowance_amount || 60000) + ssoDeduction * 12;
          const netTaxable = Math.max(0, annualGross - expenseDeduction - personalAndExtraAllowance);
          const monthlyTax = Math.round((calculateAnnualThaiTax(netTaxable) / 12) * 100) / 100;

          const netSalary = Math.max(
            0,
            Math.round((baseSalary + posAllow + otPay - lateDeduction - ssoDeduction - monthlyTax) * 100) /
              100
          );

          return client.query(
            `INSERT INTO payroll_records (
              employee_id, period_month, work_days, base_salary, position_allowance,
              ot_hours, ot_pay, late_deduction, sso_deduction, tax_deduction, net_salary, status
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'calculated')
            ON CONFLICT (employee_id, period_month) DO UPDATE SET
              base_salary = EXCLUDED.base_salary,
              position_allowance = EXCLUDED.position_allowance,
              ot_hours = EXCLUDED.ot_hours,
              ot_pay = EXCLUDED.ot_pay,
              late_deduction = EXCLUDED.late_deduction,
              sso_deduction = EXCLUDED.sso_deduction,
              tax_deduction = EXCLUDED.tax_deduction,
              net_salary = EXCLUDED.net_salary,
              status = 'calculated'`,
            [
              emp.id,
              periodMonth,
              workDaysVal,
              baseSalary,
              posAllow,
              otHours,
              otPay,
              lateDeduction,
              ssoDeduction,
              monthlyTax,
              netSalary,
            ]
          );
        });

        await Promise.all(upsertQueries);

        await client.query(
          `UPDATE payroll_periods SET status = 'calculated' WHERE period_month = $1`,
          [periodMonth]
        );
      });

      return NextResponse.json({ ok: true });
    }

    // 3. Reset Period Calculation
    if (action === "reset_payroll") {
      const { periodMonth } = body;
      await query(`DELETE FROM payroll_records WHERE period_month = $1 AND status != 'paid'`, [periodMonth]);
      await query(`UPDATE payroll_periods SET status = 'draft' WHERE period_month = $1`, [periodMonth]);
      return NextResponse.json({ ok: true });
    }

    // 4. Close Accounting Period (Unlocks Payslips + P.N.D.1 + SSO Reports)
    if (action === "close_period") {
      const { periodMonth, payDate, taxPayDate, closedBy = "HR Admin" } = body;
      const recCheck = await query(
        `SELECT COUNT(*)::int AS cnt FROM payroll_records WHERE period_month = $1`,
        [periodMonth]
      );
      if ((recCheck.rows[0]?.cnt || 0) === 0) {
        return NextResponse.json(
          { ok: false, error: "ต้องคำนวณเงินเดือนก่อน จึงจะปิดงวดบัญชีได้" },
          { status: 400 }
        );
      }

      await query(
        `UPDATE payroll_records SET status = 'paid' WHERE period_month = $1`,
        [periodMonth]
      );
      await query(
        `UPDATE payroll_periods
         SET status = 'closed',
             pay_date = COALESCE($2, pay_date),
             tax_pay_date = COALESCE($3, tax_pay_date),
             closed_by = $4,
             closed_at = NOW()
         WHERE period_month = $1`,
        [periodMonth, payDate || null, taxPayDate || null, closedBy]
      );

      await sendPushToAll({
        title: `สลิปเงินเดือนงวด ${periodMonth} ออกแล้ว 💰`,
        body: "สามารถเปิดดูและดาวน์โหลดสลิปเงินเดือนได้ทันทีในหน้า MY PROFILE",
      });

      return NextResponse.json({ ok: true });
    }

    // 5. Employee Retroactive Time Request & HR Time Adjustment with History
    if (action === "request_time_correction") {
      const { employeeId, workDate, requestedCheckIn, requestedCheckOut, reason } = body;
      await query(
        `INSERT INTO time_correction_requests (employee_id, work_date, requested_check_in, requested_check_out, reason)
         VALUES ($1,$2,$3,$4,$5)`,
        [Number(employeeId), workDate, requestedCheckIn, requestedCheckOut, reason]
      );
      await query(
        `INSERT INTO notifications (employee_id, title, message, type)
         VALUES (1, $1, $2, 'info')`,
        [`คำขอลงเวลาย้อนหลังวันที่ ${workDate}`, `พนักงานขอปรับปรุงเวลาทำงาน: ${reason}`]
      );

      await sendPushToRoles(["hr", "admin"], {
        title: `คำขอลงเวลาย้อนหลัง (${workDate}) ⏰`,
        body: String(reason || "พนักงานขอปรับปรุงเวลาทำงาน").slice(0, 100),
      });

      return NextResponse.json({ ok: true });
    }

    if (action === "hr_adjust_attendance") {
      const { employeeId, workDate, checkInTime, checkOutTime, reason, editedBy = "HR Admin", requestId } = body;
      const prevLogs = await query(
        `SELECT action_type, timestamp FROM attendance_logs WHERE employee_id = $1 AND work_date = $2`,
        [Number(employeeId), workDate]
      );
      const oldSummary =
        prevLogs.rows.map((r) => `${r.action_type}:${new Date(r.timestamp).toTimeString().slice(0, 5)}`).join(", ") ||
        "ไม่มีข้อมูลเดิม";

      if (checkInTime) {
        await query(
          `INSERT INTO attendance_logs (employee_id, work_date, session_number, session_label, action_type, timestamp, status, notes, approved_by)
           VALUES ($1, $2, 1, 'เช้า', 'check_in', ($2 || ' ' || $3)::timestamptz, 'on_time', $4, $5)`,
          [Number(employeeId), workDate, checkInTime, `HR ปรับปรุงเวลา: ${reason}`, editedBy]
        );
      }
      if (checkOutTime) {
        await query(
          `INSERT INTO attendance_logs (employee_id, work_date, session_number, session_label, action_type, timestamp, status, notes, approved_by)
           VALUES ($1, $2, 1, 'เย็น', 'check_out', ($2 || ' ' || $3)::timestamptz, 'on_time', $4, $5)`,
          [Number(employeeId), workDate, checkOutTime, `HR ปรับปรุงเวลา: ${reason}`, editedBy]
        );
      }

      await query(
        `INSERT INTO attendance_edit_history (employee_id, work_date, old_value, new_value, reason, edited_by)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          Number(employeeId),
          workDate,
          oldSummary,
          `เข้า ${checkInTime || "-"} / ออก ${checkOutTime || "-"}`,
          reason,
          editedBy,
        ]
      );

      if (requestId) {
        await query(
          `UPDATE time_correction_requests SET status = 'approved', reviewed_by = $1 WHERE id = $2`,
          [editedBy, Number(requestId)]
        );
      }
      return NextResponse.json({ ok: true });
    }

    // 6. Business Unit / Job Master / Time Frame / Employee With Job
    if (action === "upsert_job_master") {
      const { code, title, minStaff = 1, maxStaff = 10, description = "" } = body;
      await query(
        `INSERT INTO job_masters (code, title, min_staff, max_staff, description)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (code) DO UPDATE SET title = EXCLUDED.title, min_staff = EXCLUDED.min_staff, max_staff = EXCLUDED.max_staff, description = EXCLUDED.description`,
        [code, title, Number(minStaff), Number(maxStaff), description]
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "upsert_time_frame") {
      const { name, shiftIds = [], description = "" } = body;
      await query(
        `INSERT INTO time_frames (name, shift_ids_json, description) VALUES ($1, $2::jsonb, $3)`,
        [name, JSON.stringify(shiftIds), description]
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "assign_employee_job") {
      const { employeeId, jobMasterId } = body;
      await query(
        `INSERT INTO employee_jobs (employee_id, job_master_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [Number(employeeId), Number(jobMasterId)]
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "upsert_business_unit") {
      const { code, name, jobMasterIds = [], timeFrameId = null, description = "" } = body;
      await query(
        `INSERT INTO business_units (code, name, job_master_ids_json, time_frame_id, description)
         VALUES ($1,$2,$3::jsonb,$4,$5)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, job_master_ids_json = EXCLUDED.job_master_ids_json, time_frame_id = EXCLUDED.time_frame_id, description = EXCLUDED.description`,
        [code, name, JSON.stringify(jobMasterIds), timeFrameId ? Number(timeFrameId) : null, description]
      );
      return NextResponse.json({ ok: true });
    }

    // 7. Scheduled Org / Position Restructuring (Up to 10 Org levels, 20 Position levels)
    if (action === "schedule_restructure") {
      const {
        employeeId,
        newDepartmentId,
        newPosition,
        orgLevel = 1,
        positionLevel = 1,
        effectiveDate,
        note = "",
        applyImmediately = false,
      } = body;

      const ins = await query(
        `INSERT INTO org_restructure_plans (
          employee_id, new_department_id, new_position, org_level, position_level, effective_date, note, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [
          Number(employeeId),
          newDepartmentId ? Number(newDepartmentId) : null,
          newPosition,
          Math.min(10, Math.max(1, Number(orgLevel))),
          Math.min(20, Math.max(1, Number(positionLevel))),
          effectiveDate,
          note,
          applyImmediately ? "applied" : "scheduled",
        ]
      );

      if (applyImmediately) {
        await query(
          `UPDATE employees SET department_id = COALESCE($1, department_id), position = $2 WHERE id = $3`,
          [newDepartmentId ? Number(newDepartmentId) : null, newPosition, Number(employeeId)]
        );
      }
      return NextResponse.json({ ok: true, id: ins.rows[0]?.id });
    }

    if (action === "apply_restructure") {
      const { id } = body;
      const planRes = await query(`SELECT * FROM org_restructure_plans WHERE id = $1`, [Number(id)]);
      if (planRes.rows.length > 0) {
        const p = planRes.rows[0];
        await query(
          `UPDATE employees SET department_id = COALESCE($1, department_id), position = $2 WHERE id = $3`,
          [p.new_department_id, p.new_position, p.employee_id]
        );
        await query(`UPDATE org_restructure_plans SET status = 'applied' WHERE id = $1`, [Number(id)]);
      }
      return NextResponse.json({ ok: true });
    }

    // 8. Onboarding Course & Quiz Completion
    if (action === "create_onboarding_course") {
      const { category, title, content, quizQuestion, quizOptions = [], correctIndex = 0 } = body;
      await query(
        `INSERT INTO onboarding_courses (category, title, content, quiz_question, quiz_options_json, correct_index)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6)`,
        [category, title, content, quizQuestion, JSON.stringify(quizOptions), Number(correctIndex)]
      );
      return NextResponse.json({ ok: true });
    }

    if (action === "complete_onboarding_quiz") {
      const { employeeId, courseId, score = 100 } = body;
      await query(
        `INSERT INTO onboarding_progress (employee_id, course_id, score, completed, completed_at)
         VALUES ($1,$2,$3,TRUE,NOW())
         ON CONFLICT (employee_id, course_id) DO UPDATE SET score = EXCLUDED.score, completed = TRUE, completed_at = NOW()`,
        [Number(employeeId), Number(courseId), Number(score)]
      );
      return NextResponse.json({ ok: true });
    }

    // 9. Probation Evaluation (Bulk Create + Evaluate + Pass/Fail/Extend Decision)
    if (action === "create_probation_reviews") {
      const {
        employeeIds = [],
        evaluatorId,
        dueDate,
        templateName = "แบบประเมินทดลองงานมาตรฐาน 119 วัน",
        revealToEmployee = false,
      } = body;
      for (const eid of employeeIds) {
        await query(
          `INSERT INTO probation_reviews (employee_id, evaluator_id, due_date, template_name, reveal_to_employee)
           VALUES ($1,$2,$3,$4,$5)`,
          [
            Number(eid),
            evaluatorId ? Number(evaluatorId) : null,
            dueDate,
            templateName,
            Boolean(revealToEmployee),
          ]
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (action === "submit_probation_decision") {
      const {
        id,
        scoreWork = 80,
        scoreAttitude = 85,
        scorePunctuality = 90,
        decision = "passed",
        decisionNote = "",
      } = body;
      const total = Math.round((Number(scoreWork) + Number(scoreAttitude) + Number(scorePunctuality)) / 3);
      await query(
        `UPDATE probation_reviews
         SET score_work = $1, score_attitude = $2, score_punctuality = $3,
             total_score = $4, decision = $5, decision_note = $6, updated_at = NOW()
         WHERE id = $7`,
        [
          Number(scoreWork),
          Number(scoreAttitude),
          Number(scorePunctuality),
          total,
          decision,
          decisionNote,
          Number(id),
        ]
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Unknown payroll-suite action" }, { status: 400 });
  } catch (error) {
    console.error("Payroll suite POST error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Operation failed" },
      { status: 500 }
    );
  }
}