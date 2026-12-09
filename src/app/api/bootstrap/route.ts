import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureDatabaseInitialized } from "@/lib/schema";
import { resolveEmployeePermissions } from "@/lib/permissions";
import { Employee } from "@/types/hr";

interface StaticRefData {
  companies: unknown[];
  departments: unknown[];
  shifts: unknown[];
  locations: unknown[];
  holidays: unknown[];
  leaveTypes: unknown[];
  payrollSettings: unknown;
  approvalWorkflows: unknown[];
  allowanceRules: unknown[];
  evaluationTemplates: unknown[];
  empCodeConfig: unknown;
}

interface StaticRefCache {
  expiresAt: number;
  data: StaticRefData;
}

declare global {
  var __bootstrapStaticCache: StaticRefCache | undefined;
  var __lastResignCheckAt: number | undefined;
}

async function getStaticReferenceData(forceFresh = false): Promise<StaticRefData> {
  const now = Date.now();
  if (!forceFresh && globalThis.__bootstrapStaticCache && globalThis.__bootstrapStaticCache.expiresAt > now) {
    return globalThis.__bootstrapStaticCache.data;
  }

  // Single SQL round-trip for all 11 static reference tables
  const res = await query(`
    SELECT
      COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM companies t), '[]'::json) AS companies,
      COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM departments t), '[]'::json) AS departments,
      COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM shifts t), '[]'::json) AS shifts,
      COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM geofence_locations t), '[]'::json) AS locations,
      COALESCE((SELECT json_agg(t ORDER BY t.holiday_date ASC) FROM holidays t), '[]'::json) AS holidays,
      COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM leave_types t), '[]'::json) AS leave_types,
      (SELECT row_to_json(t) FROM payroll_settings t WHERE t.id = 1) AS payroll_settings,
      COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM approval_workflows t), '[]'::json) AS approval_workflows,
      COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM allowance_rules t), '[]'::json) AS allowance_rules,
      COALESCE((SELECT json_agg(t ORDER BY t.id ASC) FROM evaluation_templates t), '[]'::json) AS evaluation_templates,
      (SELECT row_to_json(t) FROM emp_code_config t WHERE t.id = 1) AS emp_code_config
  `);

  const row = res.rows[0] || {};
  const data: StaticRefData = {
    companies: row.companies || [],
    departments: row.departments || [],
    shifts: row.shifts || [],
    locations: row.locations || [],
    holidays: row.holidays || [],
    leaveTypes: row.leave_types || [],
    payrollSettings: row.payroll_settings || null,
    approvalWorkflows: row.approval_workflows || [],
    allowanceRules: row.allowance_rules || [],
    evaluationTemplates: row.evaluation_templates || [],
    empCodeConfig: row.emp_code_config || null,
  };

  globalThis.__bootstrapStaticCache = { expiresAt: now + 300_000, data };
  return data;
}

export async function GET(req: NextRequest) {
  try {
    await ensureDatabaseInitialized();

    const empIdParam = Number(req.nextUrl.searchParams.get("employeeId") || 0);
    const scopeParam = req.nextUrl.searchParams.get("scope") || ""; // "employee" | "admin" | ""
    const forceFresh = req.nextUrl.searchParams.get("fresh") === "1";

    // Auto-finalize approved resignations at most once every 5 minutes (non-blocking if recent)
    const nowTs = Date.now();
    if (!globalThis.__lastResignCheckAt || nowTs - globalThis.__lastResignCheckAt > 300_000) {
      globalThis.__lastResignCheckAt = nowTs;
      void query(
        `UPDATE employees
         SET status = 'resigned',
             employment_status = 'resigned',
             resigned_at = COALESCE(resigned_at, NOW())
         WHERE resign_effective_date IS NOT NULL
           AND resign_effective_date < CURRENT_DATE
           AND (status != 'resigned' OR employment_status != 'resigned')`
      ).catch(() => {});
    }

    const staticDataPromise = getStaticReferenceData(forceFresh);

    // Fetch caller's authoritative role & permissions from DB when empIdParam > 0
    const callerRes = empIdParam > 0
      ? await query(
          `SELECT id, role, hr_level, admin_permissions, department_id
           FROM employees WHERE id = $1 LIMIT 1`,
          [empIdParam]
        )
      : { rows: [] };
    const caller = (callerRes.rows[0] || null) as (Pick<Employee, "id" | "role" | "hr_level" | "admin_permissions" | "department_id">) | null;
    const perms = resolveEmployeePermissions(caller);

    // =========================================================================
    // FAST PATH 1: EMPLOYEE PORTAL (`/` or LIFF — `scope=employee`)
    // =========================================================================
    if (scopeParam === "employee" && empIdParam > 0) {
      const isTeamLeadOrHr =
        caller?.role === "supervisor" ||
        caller?.role === "manager" ||
        caller?.role === "hr" ||
        caller?.role === "admin";
      const isHrOrAdmin = caller?.role === "hr" || caller?.role === "admin";
      const callerDeptId = caller?.department_id ?? null;

      const [
        staticData,
        employeesRes,
        empLocationsRes,
        leaveRequestsRes,
        attendanceRes,
        payrollRecordsRes,
        documentsRes,
        notificationsRes,
        overtimeRes,
        timeBankRes,
        expensesRes,
        announcementsRes,
        warningsRes,
        loansRes,
        offsiteRes,
      ] = await Promise.all([
        staticDataPromise,
        query(
          `SELECT e.id, e.company_id, e.emp_code, e.full_name, e.nickname, e.email, e.phone, e.role,
                  e.hr_level, e.admin_permissions, e.emp_level, e.employment_status, e.manager_id,
                  e.department_id, e.position, e.hire_date,
                  CASE WHEN e.id = $1 THEN e.base_salary ELSE 0 END AS base_salary,
                  CASE WHEN e.id = $1 THEN e.hourly_rate ELSE 0 END AS hourly_rate,
                  e.pay_cycle,
                  CASE WHEN e.id = $1 THEN e.position_allowance ELSE 0 END AS position_allowance,
                  e.probation_days, e.probation_end_date, e.probation_status, e.shift_id,
                  e.verification_mode, e.allow_fingerprint, e.device_policy, e.registered_device_id, e.registered_device_name,
                  e.skills, e.education, e.work_location_name, e.weekly_off_days, e.attendance_channel,
                  e.profile_photo_url, e.time_bank_hours,
                  e.annual_leave_quota, e.sick_leave_quota, e.personal_leave_quota,
                  e.accumulated_holiday_quota, e.special_leave_quota,
                  e.maternity_leave_quota, e.ordination_leave_quota,
                  e.training_leave_quota, e.unpaid_leave_quota,
                  e.line_user_id, e.line_display_name, e.line_linked_at,
                  e.avatar_color, e.status, e.resign_effective_date, e.resigned_at, e.resign_reason,
                  CASE WHEN e.id = $1 THEN e.attachments_json ELSE '{}'::jsonb END AS attachments_json,
                  CASE WHEN e.id = $1 THEN e.bank_name ELSE '' END AS bank_name,
                  CASE WHEN e.id = $1 THEN e.bank_account_no ELSE '' END AS bank_account_no,
                  CASE WHEN e.id = $1 THEN e.sso_number ELSE '' END AS sso_number,
                  d.name AS department_name, d.code AS department_code,
                  d.verification_mode AS dept_verification_mode, d.device_policy AS dept_device_policy,
                  c.name AS company_name, m.full_name AS manager_name,
                  s.name AS shift_name, s.start_time AS shift_start_time, s.end_time AS shift_end_time,
                  s.grace_minutes AS shift_grace_minutes, s.early_leave_alert_minutes AS shift_early_leave_minutes,
                  s.shift_allowance AS shift_allowance, s.shift_type AS shift_type
           FROM employees e
           LEFT JOIN departments d ON e.department_id = d.id
           LEFT JOIN companies c ON e.company_id = c.id
           LEFT JOIN employees m ON e.manager_id = m.id
           LEFT JOIN shifts s ON e.shift_id = s.id
           WHERE e.id = $1
              OR ($2::boolean = TRUE AND e.status != 'resigned')
              OR (e.role IN ('hr', 'admin') AND e.status != 'resigned')
           ORDER BY e.id ASC`,
          [empIdParam, isTeamLeadOrHr]
        ),
        query(
          `SELECT el.*, g.name AS location_name, g.latitude, g.longitude, g.radius_meters
           FROM employee_locations el
           JOIN geofence_locations g ON el.location_id = g.id
           WHERE el.employee_id = $1 OR el.employee_id IS NULL
           ORDER BY el.id ASC`,
          [empIdParam]
        ),
        isTeamLeadOrHr
          ? query(
              `SELECT lr.*, e.full_name AS employee_name, e.emp_code
               FROM leave_requests lr
               JOIN employees e ON lr.employee_id = e.id
               WHERE lr.employee_id = $1
                  OR ($2::boolean = TRUE AND (lr.status = 'pending' OR lr.end_date >= CURRENT_DATE))
                  OR (e.department_id = $3 AND (lr.status = 'pending' OR lr.end_date >= CURRENT_DATE))
                  OR (e.manager_id = $1 AND (lr.status = 'pending' OR lr.end_date >= CURRENT_DATE))
               ORDER BY lr.created_at DESC LIMIT 80`,
              [empIdParam, isHrOrAdmin, callerDeptId]
            )
          : query(
              `SELECT lr.*, e.full_name AS employee_name, e.emp_code
               FROM leave_requests lr
               JOIN employees e ON lr.employee_id = e.id
               WHERE lr.employee_id = $1
               ORDER BY lr.created_at DESC LIMIT 40`,
              [empIdParam]
            ),
        isTeamLeadOrHr
          ? query(
              `SELECT al.id, al.employee_id, al.company_id, al.branch_name, al.work_date, al.session_number,
                      al.session_label, al.action_type, al.timestamp, al.status, al.late_minutes,
                      al.early_leave_minutes, al.latitude, al.longitude, al.location_id, al.location_name,
                      al.distance_meters, al.device_id, al.device_name, al.device_mismatch, al.notes,
                      al.approved_by, al.created_at,
                      NULL AS photo_data_url,
                      COALESCE(al.has_photo, FALSE) AS has_photo,
                      e.full_name AS employee_name, e.emp_code, e.avatar_color, d.name AS department_name,
                      COALESCE(al.company_id, e.company_id) AS company_id,
                      c.name AS company_name,
                      COALESCE(NULLIF(al.branch_name, ''), c.branch_name) AS branch_name
               FROM attendance_logs al
               JOIN employees e ON al.employee_id = e.id
               LEFT JOIN departments d ON e.department_id = d.id
               LEFT JOIN companies c ON COALESCE(al.company_id, e.company_id) = c.id
               WHERE al.employee_id = $1
                  OR (al.work_date = CURRENT_DATE AND ($2::boolean = TRUE OR e.department_id = $3 OR e.manager_id = $1))
               ORDER BY al.timestamp DESC LIMIT 100`,
              [empIdParam, isHrOrAdmin, callerDeptId]
            )
          : query(
              `SELECT al.id, al.employee_id, al.company_id, al.branch_name, al.work_date, al.session_number,
                      al.session_label, al.action_type, al.timestamp, al.status, al.late_minutes,
                      al.early_leave_minutes, al.latitude, al.longitude, al.location_id, al.location_name,
                      al.distance_meters, al.device_id, al.device_name, al.device_mismatch, al.notes,
                      al.approved_by, al.created_at,
                      NULL AS photo_data_url,
                      COALESCE(al.has_photo, FALSE) AS has_photo,
                      e.full_name AS employee_name, e.emp_code, e.avatar_color, d.name AS department_name,
                      COALESCE(al.company_id, e.company_id) AS company_id,
                      c.name AS company_name,
                      COALESCE(NULLIF(al.branch_name, ''), c.branch_name) AS branch_name
               FROM attendance_logs al
               JOIN employees e ON al.employee_id = e.id
               LEFT JOIN departments d ON e.department_id = d.id
               LEFT JOIN companies c ON COALESCE(al.company_id, e.company_id) = c.id
               WHERE al.employee_id = $1
               ORDER BY al.timestamp DESC LIMIT 40`,
              [empIdParam]
            ),
        query(
          `SELECT pr.*, e.full_name AS employee_name, e.emp_code, e.position, d.name AS department_name
           FROM payroll_records pr
           JOIN employees e ON pr.employee_id = e.id
           LEFT JOIN departments d ON e.department_id = d.id
           WHERE pr.employee_id = $1
           ORDER BY pr.period_month DESC LIMIT 24`,
          [empIdParam]
        ),
        query(
          `SELECT dr.*, e.full_name AS employee_name, e.emp_code
           FROM document_requests dr
           JOIN employees e ON dr.employee_id = e.id
           WHERE dr.employee_id = $1
           ORDER BY dr.created_at DESC LIMIT 25`,
          [empIdParam]
        ),
        query(
          `SELECT * FROM notifications WHERE employee_id IS NULL OR employee_id = $1 ORDER BY created_at DESC LIMIT 25`,
          [empIdParam]
        ),
        query(
          `SELECT ot.*, e.full_name AS employee_name, e.emp_code
           FROM overtime_requests ot
           LEFT JOIN employees e ON ot.employee_id = e.id
           WHERE ot.employee_id = $1
           ORDER BY ot.created_at DESC LIMIT 30`,
          [empIdParam]
        ),
        query(
          `SELECT tb.*, e.full_name AS employee_name
           FROM time_bank_logs tb
           JOIN employees e ON tb.employee_id = e.id
           WHERE tb.employee_id = $1
           ORDER BY tb.created_at DESC LIMIT 25`,
          [empIdParam]
        ),
        query(
          `SELECT ex.*, e.full_name AS employee_name, e.emp_code
           FROM expense_claims ex
           JOIN employees e ON ex.employee_id = e.id
           WHERE ex.employee_id = $1
           ORDER BY ex.created_at DESC LIMIT 25`,
          [empIdParam]
        ),
        query(`SELECT * FROM announcements ORDER BY created_at DESC LIMIT 15`),
        query(
          `SELECT wl.*, e.full_name AS employee_name
           FROM warning_letters wl
           JOIN employees e ON wl.employee_id = e.id
           WHERE wl.employee_id = $1
           ORDER BY wl.issued_date DESC LIMIT 20`,
          [empIdParam]
        ),
        query(
          `SELECT el.*, e.full_name AS employee_name
           FROM employee_loans el
           JOIN employees e ON el.employee_id = e.id
           WHERE el.employee_id = $1
           ORDER BY el.created_at DESC`,
          [empIdParam]
        ),
        query(
          `SELECT o.*, e.full_name AS employee_name, e.emp_code
           FROM offsite_requests o
           JOIN employees e ON o.employee_id = e.id
           WHERE o.employee_id = $1
           ORDER BY o.created_at DESC LIMIT 25`,
          [empIdParam]
        ),
      ]);

      return NextResponse.json({
        ok: true,
        companies: staticData.companies,
        employees: employeesRes.rows,
        departments: staticData.departments,
        shifts: staticData.shifts,
        locations: staticData.locations,
        employeeLocations: empLocationsRes.rows,
        holidays: staticData.holidays,
        leaveTypes: staticData.leaveTypes,
        leaveRequests: leaveRequestsRes.rows,
        attendanceLogs: attendanceRes.rows,
        payrollSettings: staticData.payrollSettings,
        payrollRecords: payrollRecordsRes.rows,
        documentRequests: documentsRes.rows,
        notifications: notificationsRes.rows,
        overtimeRequests: overtimeRes.rows,
        timeBankLogs: timeBankRes.rows,
        expenseClaims: expensesRes.rows,
        shiftRosters: [],
        shiftSwaps: [],
        announcements: announcementsRes.rows,
        companyPolicies: [],
        employeeDocuments: [],
        hrActions: [],
        warningLetters: warningsRes.rows,
        employeeLoans: loansRes.rows,
        dailyMoods: [],
        kpiEvaluations: [],
        jobPostings: [],
        jobApplicants: [],
        auditLogs: [],
        approvalWorkflows: staticData.approvalWorkflows,
        allowanceRules: staticData.allowanceRules,
        offsiteRequests: offsiteRes.rows,
        evaluationTemplates: [],
        probationEvaluations: [],
        empCodeConfig: null,
      });
    }

    // =========================================================================
    // PATH 2: ADMIN CONSOLE (`/admin` — `scope=admin`) OR LEGACY CALLS
    // =========================================================================
    if (scopeParam === "admin" && (!caller || !perms.access_admin)) {
      return NextResponse.json(
        { ok: false, error: "คุณไม่มีสิทธิ์เข้าถึงระบบหลังบ้าน (/admin)" },
        { status: 403 }
      );
    }

    const isFastPhase = req.nextUrl.searchParams.get("phase") === "fast";
    const isHrOrAdmin = !caller || caller.role === "hr" || caller.role === "admin";
    const canViewSalary = !caller || perms.employees_view_salary;
    const canEditEmployees = !isFastPhase && (!caller || perms.employees_create_edit);
    const canManagePayroll = !isFastPhase && (!caller || perms.payroll_manage);
    const canManageAts = !isFastPhase && (!caller || perms.compliance_ats_manage);
    const canManageShifts = !caller || perms.shifts_locations_manage;
    const callerDeptId = caller?.department_id ?? null;

    // Non-HR Supervisor / Manager only sees their own department / direct reports
    const deptFilterSql = !isHrOrAdmin && empIdParam > 0
      ? `WHERE (e.id = ${empIdParam} OR e.manager_id = ${empIdParam} OR (${callerDeptId ? `e.department_id = ${Number(callerDeptId)}` : "FALSE"}))`
      : "";
    const joinFilterSql = !isHrOrAdmin && empIdParam > 0
      ? `WHERE (e.id = ${empIdParam} OR e.manager_id = ${empIdParam} OR (${callerDeptId ? `e.department_id = ${Number(callerDeptId)}` : "FALSE"}))`
      : "";

    const [
      staticData,
      employeesRes,
      empLocationsRes,
      leaveRequestsRes,
      attendanceRes,
      payrollRecordsRes,
      documentsRes,
      notificationsRes,
      overtimeRes,
      timeBankRes,
      expensesRes,
      rostersRes,
      swapsRes,
      announcementsRes,
      policiesRes,
      empDocsRes,
      hrActionsRes,
      warningsRes,
      loansRes,
      moodsRes,
      kpisRes,
      jobsRes,
      applicantsRes,
      auditRes,
      offsiteRes,
      probationEvalsRes,
    ] = await Promise.all([
      staticDataPromise,
      query(`
        SELECT e.id, e.company_id, e.emp_code, e.full_name, e.nickname, e.email, e.phone, e.role,
               e.hr_level, e.admin_permissions, e.emp_level, e.employment_status, e.manager_id,
               e.department_id, e.position, e.hire_date,
               ${canViewSalary ? "e.base_salary, e.hourly_rate, e.position_allowance," : `CASE WHEN e.id = ${empIdParam} THEN e.base_salary ELSE 0 END AS base_salary, CASE WHEN e.id = ${empIdParam} THEN e.hourly_rate ELSE 0 END AS hourly_rate, CASE WHEN e.id = ${empIdParam} THEN e.position_allowance ELSE 0 END AS position_allowance,`}
               e.pay_cycle, e.probation_days, e.probation_end_date, e.probation_status, e.shift_id,
               e.verification_mode, e.allow_fingerprint, e.device_policy, e.registered_device_id, e.registered_device_name,
               e.skills, e.education, e.work_location_name, e.weekly_off_days, e.attendance_channel,
               e.profile_photo_url, e.time_bank_hours,
               e.annual_leave_quota, e.sick_leave_quota, e.personal_leave_quota,
               e.accumulated_holiday_quota, e.special_leave_quota,
               e.maternity_leave_quota, e.ordination_leave_quota,
               e.training_leave_quota, e.unpaid_leave_quota,
               e.line_user_id, e.line_display_name, e.line_linked_at,
               e.custom_approval_chain,
               e.avatar_color, e.status, e.resign_effective_date, e.resigned_at, e.resign_reason,
               ${canEditEmployees ? "e.attachments_json," : "'{}'::jsonb AS attachments_json,"}
               ${canViewSalary || canEditEmployees ? "e.bank_name, e.bank_account_no, e.sso_number," : "'' AS bank_name, '' AS bank_account_no, '' AS sso_number,"}
               d.name AS department_name, d.code AS department_code,
               d.verification_mode AS dept_verification_mode, d.device_policy AS dept_device_policy,
               c.name AS company_name, m.full_name AS manager_name,
               s.name AS shift_name, s.start_time AS shift_start_time, s.end_time AS shift_end_time,
               s.grace_minutes AS shift_grace_minutes, s.early_leave_alert_minutes AS shift_early_leave_minutes,
               s.shift_allowance AS shift_allowance, s.shift_type AS shift_type
        FROM employees e
        LEFT JOIN departments d ON e.department_id = d.id
        LEFT JOIN companies c ON e.company_id = c.id
        LEFT JOIN employees m ON e.manager_id = m.id
        LEFT JOIN shifts s ON e.shift_id = s.id
        ${deptFilterSql}
        ORDER BY e.id ASC
      `),
      canManageShifts
        ? query(`
            SELECT el.*, g.name AS location_name, g.latitude, g.longitude, g.radius_meters
            FROM employee_locations el
            JOIN geofence_locations g ON el.location_id = g.id
            ORDER BY el.id ASC
          `)
        : Promise.resolve({ rows: [] }),
      query(`
        SELECT lr.*, e.full_name AS employee_name, e.emp_code
        FROM leave_requests lr
        JOIN employees e ON lr.employee_id = e.id
        ${joinFilterSql}
        ORDER BY lr.created_at DESC LIMIT 100
      `),
      query(`
        SELECT al.id, al.employee_id, al.company_id, al.branch_name, al.work_date, al.session_number,
               al.session_label, al.action_type, al.timestamp, al.status, al.late_minutes,
               al.early_leave_minutes, al.latitude, al.longitude, al.location_id, al.location_name,
               al.distance_meters, al.device_id, al.device_name, al.device_mismatch, al.notes,
               al.approved_by, al.created_at,
               NULL AS photo_data_url,
               COALESCE(al.has_photo, FALSE) AS has_photo,
               e.full_name AS employee_name, e.emp_code, e.avatar_color, d.name AS department_name,
               COALESCE(al.company_id, e.company_id) AS company_id,
               c.name AS company_name,
               COALESCE(NULLIF(al.branch_name, ''), c.branch_name) AS branch_name
        FROM attendance_logs al
        JOIN employees e ON al.employee_id = e.id
        LEFT JOIN departments d ON e.department_id = d.id
        LEFT JOIN companies c ON COALESCE(al.company_id, e.company_id) = c.id
        ${joinFilterSql}
        ORDER BY al.timestamp DESC LIMIT 150
      `),
      canManagePayroll
        ? query(`
            SELECT pr.*, e.full_name AS employee_name, e.emp_code, e.position, d.name AS department_name
            FROM payroll_records pr
            JOIN employees e ON pr.employee_id = e.id
            LEFT JOIN departments d ON e.department_id = d.id
            ORDER BY pr.period_month DESC, pr.employee_id ASC
          `)
        : Promise.resolve({ rows: [] }),
      !isFastPhase && isHrOrAdmin
        ? query(`
            SELECT dr.*, e.full_name AS employee_name, e.emp_code
            FROM document_requests dr
            JOIN employees e ON dr.employee_id = e.id
            ORDER BY dr.created_at DESC LIMIT 50
          `)
        : Promise.resolve({ rows: [] }),
      query(`SELECT * FROM notifications ORDER BY created_at DESC LIMIT 30`),
      query(`
        SELECT ot.*, e.full_name AS employee_name, e.emp_code
        FROM overtime_requests ot
        LEFT JOIN employees e ON ot.employee_id = e.id
        ${joinFilterSql}
        ORDER BY ot.created_at DESC LIMIT 80
      `),
      !isFastPhase && isHrOrAdmin
        ? query(`
            SELECT tb.*, e.full_name AS employee_name
            FROM time_bank_logs tb
            JOIN employees e ON tb.employee_id = e.id
            ORDER BY tb.created_at DESC LIMIT 60
          `)
        : Promise.resolve({ rows: [] }),
      query(`
        SELECT ex.*, e.full_name AS employee_name, e.emp_code
        FROM expense_claims ex
        JOIN employees e ON ex.employee_id = e.id
        ${joinFilterSql}
        ORDER BY ex.created_at DESC LIMIT 60
      `),
      canManageShifts
        ? query(`
            SELECT sr.*, e.full_name AS employee_name, s.code AS shift_code, s.name AS shift_name, s.color AS shift_color
            FROM shift_rosters sr
            JOIN employees e ON sr.employee_id = e.id
            JOIN shifts s ON sr.shift_id = s.id
            ORDER BY sr.roster_date ASC
          `)
        : Promise.resolve({ rows: [] }),
      query(`
        SELECT ss.*, r.full_name AS requester_name, t.full_name AS target_name
        FROM shift_swaps ss
        JOIN employees r ON ss.requester_id = r.id
        JOIN employees t ON ss.target_employee_id = t.id
        ORDER BY ss.created_at DESC LIMIT 40
      `),
      query(`SELECT * FROM announcements ORDER BY created_at DESC LIMIT 20`),
      canManageAts ? query(`SELECT * FROM company_policies ORDER BY id ASC`) : Promise.resolve({ rows: [] }),
      canManageAts
        ? query(`
            SELECT ed.*, e.full_name AS employee_name
            FROM employee_documents ed
            JOIN employees e ON ed.employee_id = e.id
            ORDER BY ed.created_at DESC
          `)
        : Promise.resolve({ rows: [] }),
      canEditEmployees
        ? query(`
            SELECT ha.*, e.full_name AS employee_name
            FROM hr_actions ha
            JOIN employees e ON ha.employee_id = e.id
            ORDER BY ha.created_at DESC LIMIT 40
          `)
        : Promise.resolve({ rows: [] }),
      canManageAts
        ? query(`
            SELECT wl.*, e.full_name AS employee_name
            FROM warning_letters wl
            JOIN employees e ON wl.employee_id = e.id
            ORDER BY wl.issued_date DESC
          `)
        : Promise.resolve({ rows: [] }),
      canManagePayroll
        ? query(`
            SELECT el.*, e.full_name AS employee_name
            FROM employee_loans el
            JOIN employees e ON el.employee_id = e.id
            ORDER BY el.created_at DESC
          `)
        : Promise.resolve({ rows: [] }),
      canManageAts
        ? query(`
            SELECT dm.*, e.full_name AS employee_name
            FROM daily_moods dm
            JOIN employees e ON dm.employee_id = e.id
            ORDER BY dm.mood_date DESC LIMIT 30
          `)
        : Promise.resolve({ rows: [] }),
      canManageAts
        ? query(`
            SELECT ke.*, e.full_name AS employee_name
            FROM kpi_evaluations ke
            JOIN employees e ON ke.employee_id = e.id
            ORDER BY ke.id DESC
          `)
        : Promise.resolve({ rows: [] }),
      canManageAts ? query(`SELECT * FROM job_postings ORDER BY id DESC`) : Promise.resolve({ rows: [] }),
      canManageAts
        ? query(`
            SELECT ja.*, jp.title AS job_title
            FROM job_applicants ja
            JOIN job_postings jp ON ja.job_id = jp.id
            ORDER BY ja.ai_match_score DESC
          `)
        : Promise.resolve({ rows: [] }),
      !isFastPhase && (perms.rbac_manage || perms.company_system_settings)
        ? query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50`)
        : Promise.resolve({ rows: [] }),
      query(`
        SELECT o.*, e.full_name AS employee_name, e.emp_code
        FROM offsite_requests o
        JOIN employees e ON o.employee_id = e.id
        ${joinFilterSql}
        ORDER BY o.created_at DESC LIMIT 80
      `),
      canManageAts
        ? query(`
            SELECT pe.*, e.full_name AS employee_name, e.emp_code
            FROM probation_evaluations pe
            JOIN employees e ON pe.employee_id = e.id
            ORDER BY pe.evaluated_at DESC LIMIT 50
          `)
        : Promise.resolve({ rows: [] }),
    ]);

    return NextResponse.json({
      ok: true,
      permissions: perms,
      companies: staticData.companies,
      employees: employeesRes.rows,
      departments: staticData.departments,
      shifts: staticData.shifts,
      locations: staticData.locations,
      employeeLocations: empLocationsRes.rows,
      holidays: staticData.holidays,
      leaveTypes: staticData.leaveTypes,
      leaveRequests: leaveRequestsRes.rows,
      attendanceLogs: attendanceRes.rows,
      payrollSettings: canManagePayroll ? staticData.payrollSettings : null,
      payrollRecords: payrollRecordsRes.rows,
      documentRequests: documentsRes.rows,
      notifications: notificationsRes.rows,
      overtimeRequests: overtimeRes.rows,
      timeBankLogs: timeBankRes.rows,
      expenseClaims: expensesRes.rows,
      shiftRosters: rostersRes.rows,
      shiftSwaps: swapsRes.rows,
      announcements: announcementsRes.rows,
      companyPolicies: policiesRes.rows,
      employeeDocuments: empDocsRes.rows,
      hrActions: hrActionsRes.rows,
      warningLetters: warningsRes.rows,
      employeeLoans: loansRes.rows,
      dailyMoods: moodsRes.rows,
      kpiEvaluations: kpisRes.rows,
      jobPostings: jobsRes.rows,
      jobApplicants: applicantsRes.rows,
      auditLogs: auditRes.rows,
      approvalWorkflows: staticData.approvalWorkflows,
      allowanceRules: staticData.allowanceRules,
      offsiteRequests: offsiteRes.rows,
      evaluationTemplates: canManageAts ? staticData.evaluationTemplates : [],
      probationEvaluations: probationEvalsRes.rows,
      empCodeConfig: staticData.empCodeConfig,
    });
  } catch (error) {
    console.error("Bootstrap error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Database error" },
      { status: 500 }
    );
  }
}
