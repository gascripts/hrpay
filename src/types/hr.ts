export type UserRole = "employee" | "supervisor" | "manager" | "hr" | "admin";

export type ThemeId = "sunset" | "indigo" | "emerald" | "rose" | "midnight";

export interface Company {
  id: number;
  name: string;
  code: string;
  tax_id: string;
  address: string;
  branch_code?: string;
  branch_name?: string;
  default_weekly_off_days?: string;
  parent_company_id?: number | null;
  is_active: boolean;
}

export interface Shift {
  id: number;
  name: string;
  code: string;
  shift_type: string;
  start_time: string;
  end_time: string;
  grace_minutes: number;
  early_leave_alert_minutes: number;
  shift_allowance: number;
  color?: string;
  is_no_shift?: boolean;
  break_mode?: "fixed" | "clocked" | "none";
  break_start_time?: string;
  break_end_time?: string;
  break_minutes?: number;
  allow_multiple_sessions?: boolean;
  work_periods?: string;
  is_active: boolean;
}

export interface Department {
  id: number;
  company_id?: number;
  name: string;
  code: string;
  parent_id?: number | null;
  parent_name?: string | null;
  sub_code?: string;
  default_shift_id: number | null;
  verification_mode: "both" | "gps" | "photo" | "biometric_gps" | "biometric" | "photo_or_biometric_gps" | "none";
  device_policy: "strict" | "warn" | "any";
}

export interface EmpCodeConfig {
  id: number;
  pattern: string;
  seq_digits: number;
  next_seq: number;
}

export type AttachmentDocKey =
  | "profile_photo"
  | "id_card"
  | "house_reg"
  | "education_cert"
  | "employment_contract";

export interface EmployeeAttachmentItem {
  name: string;
  url?: string;
  dataUrl?: string;
  uploadedAt?: string;
}

export interface GeofenceLocation {
  id: number;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  channel_type?: "gps" | "wifi" | "beacon" | "kiosk";
  is_active: boolean;
}

export interface EmployeeLocation {
  id: number;
  employee_id: number | null;
  department_id: number | null;
  location_id: number;
  location_name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
}

export interface Employee {
  id: number;
  company_id?: number;
  company_name?: string;
  emp_code: string;
  full_name: string;
  nickname?: string;
  email: string;
  phone: string;
  role: UserRole;
  hr_level?: "officer" | "supervisor" | "manager" | string;
  admin_permissions?: Record<string, boolean>;
  allow_fingerprint?: boolean;
  emp_level?: string;
  employment_status?: "active" | "probation" | "pending_start" | "resigned";
  manager_id?: number | null;
  manager_name?: string | null;
  department_id: number | null;
  department_name?: string;
  department_code?: string;
  dept_verification_mode?: string;
  dept_device_policy?: string;
  position: string;
  hire_date: string;
  base_salary: number;
  hourly_rate: number;
  pay_cycle?: "monthly" | "weekly" | "daily" | "semi_monthly";
  position_allowance?: number;
  probation_days?: number;
  probation_end_date?: string | null;
  probation_status?: "in_probation" | "passed" | "extended" | "failed";
  shift_id: number | null;
  shift_name?: string;
  shift_start_time?: string;
  shift_end_time?: string;
  shift_grace_minutes?: number;
  shift_early_leave_minutes?: number;
  shift_allowance?: number;
  verification_mode: "inherit" | "both" | "gps" | "photo" | "biometric_gps" | "biometric" | "photo_or_biometric_gps" | "none";
  device_policy: "inherit" | "strict" | "warn" | "any";
  registered_device_id: string | null;
  registered_device_name: string | null;
  pin_code?: string;
  payslip_pin?: string;
  skills?: string;
  education?: string;
  national_id?: string;
  birth_date?: string | null;
  gender?: string;
  address?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  work_location_name?: string;
  weekly_off_days?: string;
  attendance_channel?: "mobile_gps" | "face_scan" | "fingerprint" | "wifi" | "beacon" | "kiosk";
  bank_name?: string;
  bank_account_no?: string;
  sso_number?: string;
  tax_allowance_amount?: number;
  profile_photo_url?: string;
  attachment_notes?: string;
  attachments_json?: Partial<Record<AttachmentDocKey, EmployeeAttachmentItem>> &
    Record<string, EmployeeAttachmentItem>;
  time_bank_hours?: number;
  annual_leave_quota: number;
  sick_leave_quota: number;
  personal_leave_quota: number;
  accumulated_holiday_quota: number;
  special_leave_quota: number;
  avatar_color: string;
  status: string;
  resign_effective_date?: string | null;
  resigned_at?: string | null;
  resign_reason?: string;
}

export interface Holiday {
  id: number;
  holiday_date: string;
  name: string;
  holiday_type: "company" | "annual" | "labor_law" | "special" | "individual";
  employee_id: number | null;
  is_paid: boolean;
}

export interface LeaveType {
  id: number;
  code: string;
  name: string;
  unit: "day" | "hour";
  default_quota: number;
  is_paid: boolean;
  color: string;
}

export interface ApprovalStep {
  step: number;
  approver_type: "direct_manager" | "role" | "employee";
  approver_role?: string;
  approver_id?: number | null;
  approver_name: string;
  status: "pending" | "approved" | "rejected";
  acted_at?: string | null;
  note?: string;
}

export interface ApprovalWorkflow {
  id: number;
  request_type: "leave" | "ot" | "expense" | "offsite" | "shift_swap" | "warning" | "probation";
  name: string;
  steps_config: Array<{
    step: number;
    approver_type: "direct_manager" | "role" | "employee";
    approver_role?: string;
    approver_id?: number | null;
    label: string;
  }>;
  is_active: boolean;
}

export interface AllowanceRule {
  id: number;
  name: string;
  rule_type: "offsite_day" | "offsite_overnight" | "allowance";
  min_hours: number;
  amount: number;
  is_overnight: boolean;
  description: string;
  is_active: boolean;
}

export interface OffsiteRequest {
  id: number;
  employee_id: number;
  employee_name?: string;
  emp_code?: string;
  request_type: "offsite_day" | "offsite_overnight" | "allowance";
  destination: string;
  start_datetime: string;
  end_datetime: string;
  total_hours: number;
  is_overnight: boolean;
  allowance_rule_id?: number | null;
  allowance_amount: number;
  checkin_lat?: number | null;
  checkin_lng?: number | null;
  checkout_lat?: number | null;
  checkout_lng?: number | null;
  reason: string;
  status: "pending" | "approved" | "rejected";
  current_step?: number;
  total_steps?: number;
  approval_chain?: ApprovalStep[];
  created_at: string;
}

export interface EvaluationCriterion {
  key: string;
  label: string;
  weight: number;
  max_score: number;
}

export interface EvaluationTemplate {
  id: number;
  name: string;
  target_type: "probation" | "annual" | "kpi";
  passing_score: number;
  criteria: EvaluationCriterion[];
  is_active: boolean;
  created_at: string;
}

export interface ProbationEvaluation {
  id: number;
  employee_id: number;
  employee_name?: string;
  emp_code?: string;
  template_id: number | null;
  template_name?: string;
  evaluator_id: number | null;
  evaluator_name?: string;
  scores: Record<string, number>;
  total_score: number;
  outcome: "passed" | "extended" | "failed";
  extend_days?: number;
  feedback: string;
  evaluated_at: string;
}

export interface LeaveRequest {
  id: number;
  employee_id: number;
  employee_name?: string;
  emp_code?: string;
  leave_type_code: string;
  leave_type_name: string;
  unit: "day" | "hour";
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  amount: number;
  reason: string;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  current_step?: number;
  total_steps?: number;
  approval_chain?: ApprovalStep[];
  created_at: string;
}

export interface OvertimeRequest {
  id: number;
  employee_id: number;
  employee_name?: string;
  emp_code?: string;
  ot_date: string;
  start_time: string;
  end_time: string;
  hours: number;
  reward_type: "pay" | "time_bank";
  reason: string;
  status: "pending" | "approved" | "rejected";
  current_step?: number;
  total_steps?: number;
  approval_chain?: ApprovalStep[];
  created_at: string;
}

export interface TimeBankLog {
  id: number;
  employee_id: number;
  employee_name?: string;
  action_type: "earn_ot" | "redeem_hours" | "redeem_leave";
  hours: number;
  note: string;
  status: "approved" | "pending" | "rejected";
  created_at: string;
}

export interface ExpenseClaim {
  id: number;
  employee_id: number;
  employee_name?: string;
  emp_code?: string;
  category: string;
  amount: number;
  expense_date: string;
  description: string;
  policy_limit: number;
  status: "pending" | "approved" | "rejected" | "paid";
  current_step?: number;
  total_steps?: number;
  approval_chain?: ApprovalStep[];
  created_at: string;
}

export interface ShiftRoster {
  id: number;
  employee_id: number;
  employee_name?: string;
  roster_date: string;
  shift_id: number;
  shift_code?: string;
  shift_name?: string;
  shift_color?: string;
}

export interface ShiftSwapRequest {
  id: number;
  requester_id: number;
  requester_name?: string;
  target_employee_id: number;
  target_name?: string;
  swap_date: string;
  current_shift_code: string;
  requested_shift_code: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  current_step?: number;
  total_steps?: number;
  approval_chain?: ApprovalStep[];
  created_at: string;
}

export interface Announcement {
  id: number;
  title: string;
  content: string;
  category: "news" | "popup" | "policy";
  is_popup: boolean;
  created_by: string;
  created_at: string;
}

export interface CompanyPolicy {
  id: number;
  title: string;
  category: string;
  summary: string;
  attachment_url: string;
  acknowledged_count?: number;
  created_at: string;
}

export interface EmployeeDocument {
  id: number;
  employee_id: number;
  employee_name?: string;
  doc_name: string;
  category: string;
  expiry_date: string | null;
  status: "valid" | "expiring" | "expired";
  created_at: string;
}

export interface HrActionLog {
  id: number;
  employee_id: number;
  employee_name?: string;
  action_type: "transfer" | "promotion" | "salary_adjust" | "status_change";
  old_value: string;
  new_value: string;
  effective_date: string;
  actor_name: string;
  note: string;
  created_at: string;
}

export interface WarningLetter {
  id: number;
  employee_id: number;
  employee_name?: string;
  severity: "verbal" | "written_1" | "written_2" | "final";
  subject: string;
  details: string;
  corrective_action: string;
  issued_date: string;
  status: "issued" | "acknowledged";
}

export interface EmployeeLoan {
  id: number;
  employee_id: number;
  employee_name?: string;
  principal_amount: number;
  monthly_installment: number;
  remaining_balance: number;
  interest_rate: number;
  status: "active" | "paid_off";
  created_at: string;
}

export interface DailyMood {
  id: number;
  employee_id: number;
  employee_name?: string;
  mood_emoji: string;
  mood_label: string;
  note: string;
  mood_date: string;
}

export interface KpiEvaluation {
  id: number;
  employee_id: number;
  employee_name?: string;
  period: string;
  kpi_title: string;
  target_score: number;
  actual_score: number;
  competency_score: number;
  idp_goal: string;
  status: "draft" | "submitted" | "approved";
}

export interface JobPosting {
  id: number;
  title: string;
  department_name: string;
  employment_type: string;
  location: string;
  salary_range: string;
  description: string;
  status: "open" | "closed";
  created_at: string;
}

export interface JobApplicant {
  id: number;
  job_id: number;
  job_title?: string;
  full_name: string;
  email: string;
  phone: string;
  skills: string;
  experience_years: number;
  ai_match_score: number;
  stage: "applied" | "testing" | "interview" | "offer" | "hired" | "rejected";
  interview_date: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_name: string;
  entity_type: string;
  entity_id: string;
  action: string;
  old_data: string;
  new_data: string;
  created_at: string;
}

export interface AttendanceLog {
  id: number;
  employee_id: number;
  company_id?: number | null;
  company_name?: string;
  branch_name?: string;
  employee_name?: string;
  emp_code?: string;
  avatar_color?: string;
  department_name?: string;
  work_date: string;
  session_number: number;
  session_label: string;
  action_type: "check_in" | "check_out" | "break_out" | "break_in";
  timestamp: string;
  status: string;
  late_minutes: number;
  early_leave_minutes: number;
  latitude: number | null;
  longitude: number | null;
  location_id: number | null;
  location_name: string | null;
  distance_meters: number | null;
  photo_data_url: string | null;
  has_photo?: boolean;
  photo_hash: string | null;
  device_id: string | null;
  device_name: string | null;
  device_mismatch: boolean;
  notes: string;
}

export interface PayrollSettings {
  id: number;
  sso_rate: number;
  sso_max_wage: number;
  pvd_rate: number;
  tax_rate: number;
  ot_multiplier: number;
  holiday_ot_multiplier: number;
  late_deduction_per_minute: number;
  absent_deduction_per_day: number;
  attendance_bonus?: number;
}

export interface PayrollRecord {
  id: number;
  employee_id: number;
  employee_name?: string;
  emp_code?: string;
  position?: string;
  department_name?: string;
  period_month: string;
  period_start?: string | null;
  period_end?: string | null;
  base_salary: number;
  work_days: number;
  total_hours: number;
  late_minutes: number;
  absent_days: number;
  shift_allowance: number;
  ot_pay: number;
  bonus: number;
  other_allowance: number;
  offsite_allowance?: number;
  pay_cycle?: string;
  late_deduction: number;
  absent_deduction: number;
  sso_deduction: number;
  pvd_deduction: number;
  tax_deduction: number;
  other_deduction: number;
  net_salary: number;
  status: "draft" | "approved" | "paid";
  generated_at: string;
}

export interface DocumentRequest {
  id: number;
  employee_id: number;
  employee_name?: string;
  emp_code?: string;
  doc_type: "payslip" | "employment_cert" | "salary_cert" | "attendance_report" | "tax_50_tawi";
  purpose: string;
  status: string;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  employee_id: number | null;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error";
  is_read: boolean;
  created_at: string;
}

export interface PopupToast {
  id: string;
  title: string;
  message: string;
  type: "success" | "warning" | "error" | "info";
}