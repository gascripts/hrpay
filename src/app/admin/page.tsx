"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Bell,
  BellRing,
  Building2,
  Calculator,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  KeyRound,
  LogOut,
  Menu,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  AllowanceRule,
  Announcement,
  ApprovalWorkflow,
  AttendanceLog,
  AuditLog,
  Company,
  Department,
  EmpCodeConfig,
  Employee,
  EmployeeDocument,
  EmployeeLoan,
  EmployeeLocation,
  EvaluationTemplate,
  ExpenseClaim,
  GeofenceLocation,
  Holiday,
  HrActionLog,
  JobApplicant,
  JobPosting,
  KpiEvaluation,
  LeaveRequest,
  NotificationItem,
  OffsiteRequest,
  OvertimeRequest,
  PayrollRecord,
  PayrollSettings,
  PopupToast as PopupToastItem,
  ProbationEvaluation,
  Shift,
  ShiftRoster,
  ShiftSwapRequest,
  WarningLetter,
} from "@/types/hr";
import { AnimeTabBanner } from "@/components/AnimeTabBanner";
import { EmployeeAvatar } from "@/components/EmployeeAvatar";
import { EmployeeNameDisplay } from "@/components/EmployeeNameDisplay";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import { PopupToastContainer } from "@/components/PopupToast";
import { TeamCommsDrawer } from "@/components/TeamCommsDrawer";
import { APP_VERSION, BUILD_TIME } from "@/lib/build-info";
import { getRoleDisplayLabel, resolveEmployeePermissions } from "@/lib/permissions";

const SESSION_KEY = "hrpay_logged_in_user";

type SkyPeriod = "day" | "afternoon" | "night";

const SKY_THEMES: Record<
  SkyPeriod,
  {
    label: string;
    shellBg: string;
    sidebarBg: string;
    isNight: boolean;
  }
> = {
  day: {
    label: "กลางวัน",
    shellBg: "from-[#BFEBF8] via-[#D8F4FC] to-[#B7E7F7]",
    sidebarBg: "bg-white/82 border-white/90 text-slate-800",
    isNight: false,
  },
  afternoon: {
    label: "บ่าย-เย็น",
    shellBg: "from-[#FDE0C0] via-[#FBD0B8] to-[#F7C2BA]",
    sidebarBg: "bg-white/82 border-white/90 text-slate-800",
    isNight: false,
  },
  night: {
    label: "กลางคืน",
    shellBg: "from-[#131C3A] via-[#1C2852] to-[#262F61]",
    sidebarBg: "bg-[#1A244D]/88 border-indigo-300/20 text-white",
    isNight: true,
  },
};

function getAutoPeriod(hour: number): SkyPeriod {
  if (hour >= 6 && hour < 14) return "day";
  if (hour >= 14 && hour < 18) return "afternoon";
  return "night";
}

const PanelFallback = () => (
  <div className="glass-card rounded-[2rem] p-12">
    <LoadingSpinner />
  </div>
);

const AttendanceAnalyticsDashboard = dynamic(
  () => import("@/components/AttendanceAnalyticsDashboard").then((m) => m.AttendanceAnalyticsDashboard),
  { loading: PanelFallback }
);
const HrControlPanel = dynamic(
  () => import("@/components/HrControlPanel").then((m) => m.HrControlPanel),
  { loading: PanelFallback }
);
const EnterpriseHubPanel = dynamic(
  () => import("@/components/EnterpriseHubPanel").then((m) => m.EnterpriseHubPanel),
  { loading: PanelFallback }
);
const PayrollPanel = dynamic(
  () => import("@/components/PayrollPanel").then((m) => m.PayrollPanel),
  { loading: PanelFallback }
);
const AdminRbacPanel = dynamic(
  () => import("@/components/AdminRbacPanel").then((m) => m.AdminRbacPanel),
  { loading: PanelFallback }
);
const ManagerSummaryPopup = dynamic(
  () => import("@/components/ManagerSummaryPopup").then((m) => m.ManagerSummaryPopup),
  { ssr: false }
);

type AdminSectionId =
  | "approvals"
  | "analytics"
  | "employees"
  | "shifts_locations"
  | "compliance_ats"
  | "payroll"
  | "company_line"
  | "rbac";

interface AdminStepItem {
  id: string;
  label: string;
  pendingCount?: number;
  pendingLabel?: string;
}

interface AdminNavItem {
  id: AdminSectionId;
  label: string;
  shortLabel: string;
  hint: string;
  bannerTab: "analytics" | "hr" | "enterprise" | "payroll";
  icon: typeof ShieldCheck;
  badge?: number;
  steps: AdminStepItem[];
}

export default function AdminBackofficePage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [loggedInUser, setLoggedInUser] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentHour, setCurrentHour] = useState(10);

  const [toasts, setToasts] = useState<PopupToastItem[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [commsOpen, setCommsOpen] = useState(false);
  const [commsCounts, setCommsCounts] = useState({ unread: 0, tasks: 0 });
  const [managerSummaryOpen, setManagerSummaryOpen] = useState(false);

  const [activeSection, setActiveSection] = useState<AdminSectionId>("approvals");
  const [expandedMenu, setExpandedMenu] = useState<AdminSectionId | null>("approvals");
  const [hrSubTab, setHrSubTab] = useState<string>("approvals");
  const [entSubTab, setEntSubTab] = useState<string>("recruitment");
  const [complianceMode, setComplianceMode] = useState<"enterprise" | "compliance">("enterprise");
  const [payrollSubTab, setPayrollSubTab] = useState<string>("dashboard");

  const fullLoadedRef = useRef(false);

  // Scoped Admin Data States
  const [companies, setCompanies] = useState<Company[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [locations, setLocations] = useState<GeofenceLocation[]>([]);
  const [employeeLocations, setEmployeeLocations] = useState<EmployeeLocation[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings | null>(null);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
  const [overtimeRequests, setOvertimeRequests] = useState<OvertimeRequest[]>([]);
  const [expenseClaims, setExpenseClaims] = useState<ExpenseClaim[]>([]);
  const [shiftRosters, setShiftRosters] = useState<ShiftRoster[]>([]);
  const [shiftSwaps, setShiftSwaps] = useState<ShiftSwapRequest[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [employeeDocuments, setEmployeeDocuments] = useState<EmployeeDocument[]>([]);
  const [hrActions, setHrActions] = useState<HrActionLog[]>([]);
  const [warningLetters, setWarningLetters] = useState<WarningLetter[]>([]);
  const [employeeLoans, setEmployeeLoans] = useState<EmployeeLoan[]>([]);
  const [kpiEvaluations, setKpiEvaluations] = useState<KpiEvaluation[]>([]);
  const [jobPostings, setJobPostings] = useState<JobPosting[]>([]);
  const [jobApplicants, setJobApplicants] = useState<JobApplicant[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [approvalWorkflows, setApprovalWorkflows] = useState<ApprovalWorkflow[]>([]);
  const [allowanceRules, setAllowanceRules] = useState<AllowanceRule[]>([]);
  const [offsiteRequests, setOffsiteRequests] = useState<OffsiteRequest[]>([]);
  const [evaluationTemplates, setEvaluationTemplates] = useState<EvaluationTemplate[]>([]);
  const [probationEvaluations, setProbationEvaluations] = useState<ProbationEvaluation[]>([]);
  const [empCodeConfig, setEmpCodeConfig] = useState<EmpCodeConfig | null>(null);

  useEffect(() => {
    setCurrentHour(new Date().getHours());
    const t = setInterval(() => setCurrentHour(new Date().getHours()), 60_000);
    return () => clearInterval(t);
  }, []);

  const notify = useCallback(
    (title: string, message: string, type: "success" | "warning" | "error" | "info" = "info") => {
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((prev) => [...prev, { id, title, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const applyAdminPayload = useCallback((data: Record<string, unknown>, isFull: boolean) => {
    setCompanies((data.companies as Company[]) || []);
    setEmployees((data.employees as Employee[]) || []);
    setDepartments((data.departments as Department[]) || []);
    setShifts((data.shifts as Shift[]) || []);
    setLocations((data.locations as GeofenceLocation[]) || []);
    setEmployeeLocations((data.employeeLocations as EmployeeLocation[]) || []);
    setHolidays((data.holidays as Holiday[]) || []);
    setLeaveRequests((data.leaveRequests as LeaveRequest[]) || []);
    setAttendanceLogs((data.attendanceLogs as AttendanceLog[]) || []);
    setNotifications((data.notifications as NotificationItem[]) || []);
    setOvertimeRequests((data.overtimeRequests as OvertimeRequest[]) || []);
    setExpenseClaims((data.expenseClaims as ExpenseClaim[]) || []);
    setShiftSwaps((data.shiftSwaps as ShiftSwapRequest[]) || []);
    setAnnouncements((data.announcements as Announcement[]) || []);
    setApprovalWorkflows((data.approvalWorkflows as ApprovalWorkflow[]) || []);
    setAllowanceRules((data.allowanceRules as AllowanceRule[]) || []);
    setOffsiteRequests((data.offsiteRequests as OffsiteRequest[]) || []);
    setEmpCodeConfig((data.empCodeConfig as EmpCodeConfig) || null);

    if (isFull) {
      setPayrollSettings((data.payrollSettings as PayrollSettings) || null);
      setPayrollRecords((data.payrollRecords as PayrollRecord[]) || []);
      setShiftRosters((data.shiftRosters as ShiftRoster[]) || []);
      setEmployeeDocuments((data.employeeDocuments as EmployeeDocument[]) || []);
      setHrActions((data.hrActions as HrActionLog[]) || []);
      setWarningLetters((data.warningLetters as WarningLetter[]) || []);
      setEmployeeLoans((data.employeeLoans as EmployeeLoan[]) || []);
      setKpiEvaluations((data.kpiEvaluations as KpiEvaluation[]) || []);
      setJobPostings((data.jobPostings as JobPosting[]) || []);
      setJobApplicants((data.jobApplicants as JobApplicant[]) || []);
      setAuditLogs((data.auditLogs as AuditLog[]) || []);
      setEvaluationTemplates((data.evaluationTemplates as EvaluationTemplate[]) || []);
      setProbationEvaluations((data.probationEvaluations as ProbationEvaluation[]) || []);
    }
  }, []);

  const loadAdminBootstrap = useCallback(
    async (empId: number, opts?: { silent?: boolean; fastPhase?: boolean }) => {
      const silent = Boolean(opts?.silent);
      const fastPhase = Boolean(opts?.fastPhase);
      if (!silent) setLoading(true);
      try {
        const res = await fetch(
          `/api/bootstrap?employeeId=${empId}&scope=admin${fastPhase ? "&phase=fast" : ""}${silent ? "&fresh=1" : ""}`,
          { cache: "no-store" }
        );
        const data = await res.json();
        if (res.status === 403) {
          window.location.replace("/");
          return;
        }
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "โหลดข้อมูลระบบหลังบ้านไม่สำเร็จ");
        }

        applyAdminPayload(data, !fastPhase);
        if (!fastPhase) {
          fullLoadedRef.current = true;
        }

        try {
          sessionStorage.setItem(`hrpay_admin_fast_v2_${empId}`, JSON.stringify(data));
        } catch {
          // ignore storage quota
        }

        const freshMe = (data.employees || []).find((e: Employee) => Number(e.id) === Number(empId));
        if (freshMe) {
          setLoggedInUser(freshMe);
          try {
            localStorage.setItem(SESSION_KEY, JSON.stringify(freshMe));
          } catch {
            // ignore
          }
        }
      } catch (err) {
        notify(
          "เชื่อมต่อฐานข้อมูลไม่สำเร็จ",
          err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
          "error"
        );
      } finally {
        setLoading(false);
      }
    },
    [applyAdminPayload, notify]
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) {
        window.location.replace("/");
        return;
      }
      const parsed = JSON.parse(raw) as Employee;
      if (!parsed?.id) {
        window.location.replace("/");
        return;
      }
      const initialPerms = resolveEmployeePermissions(parsed);
      if (!initialPerms.access_admin) {
        window.location.replace("/");
        return;
      }
      setLoggedInUser(parsed);
      setAuthChecked(true);

      // Instant 0ms hydration from sessionStorage if available
      let hasCached = false;
      try {
        const cachedRaw = sessionStorage.getItem(`hrpay_admin_fast_v2_${parsed.id}`);
        if (cachedRaw) {
          const cachedData = JSON.parse(cachedRaw);
          if (cachedData?.ok) {
            applyAdminPayload(cachedData, true);
            setLoading(false);
            hasCached = true;
          }
        }
      } catch {
        // ignore
      }

      // Phase 1: Ultra-fast core admin data (~120ms), then Phase 2: silent background hydration
      void (async () => {
        await loadAdminBootstrap(parsed.id, { silent: hasCached, fastPhase: true });
        if (
          initialPerms.payroll_manage ||
          initialPerms.compliance_ats_manage ||
          initialPerms.employees_create_edit
        ) {
          setTimeout(() => {
            void loadAdminBootstrap(parsed.id, { silent: true, fastPhase: false });
          }, 250);
        }
      })();
    } catch {
      window.location.replace("/");
    }
  }, [applyAdminPayload, loadAdminBootstrap]);

  const perms = useMemo(() => resolveEmployeePermissions(loggedInUser), [loggedInUser]);

  const pendingApprovalsCount = useMemo(() => {
    return (
      leaveRequests.filter((x) => x.status === "pending").length +
      overtimeRequests.filter((x) => x.status === "pending").length +
      expenseClaims.filter((x) => x.status === "pending").length +
      offsiteRequests.filter((x) => x.status === "pending").length +
      shiftSwaps.filter((x) => x.status === "pending").length
    );
  }, [leaveRequests, overtimeRequests, expenseClaims, offsiteRequests, shiftSwaps]);

  const newApplicantsCount = useMemo(
    () => jobApplicants.filter((a) => a.stage === "applied" || a.stage === "testing").length,
    [jobApplicants]
  );

  const navItems = useMemo<AdminNavItem[]>(() => {
    const list: AdminNavItem[] = [];

    if (perms.approvals_review) {
      list.push({
        id: "approvals",
        label: "ศูนย์อนุมัติคำขอ",
        shortLabel: "อนุมัติ",
        hint: "ใบลา • OT • เบิกจ่าย • นอกสถานที่",
        bannerTab: "hr",
        icon: CheckCircle2,
        badge: pendingApprovalsCount || undefined,
        steps: [
          {
            id: "approvals",
            label: "รายการรออนุมัติทั้งหมด",
            pendingCount: pendingApprovalsCount,
            pendingLabel: pendingApprovalsCount > 0 ? `ค้าง ${pendingApprovalsCount}` : undefined,
          },
        ],
      });
    }
    if (perms.analytics_view) {
      list.push({
        id: "analytics",
        label: "สรุปเวลา ขาด/ลา/มาสาย",
        shortLabel: "สรุปเวลา",
        hint: "กราฟ → รายแผนก → CSV / PDF",
        bannerTab: "analytics",
        icon: BarChart3,
        steps: [{ id: "overview", label: "ภาพรวมการมาทำงานรายวัน" }],
      });
    }
    if (perms.employees_create_edit) {
      list.push({
        id: "employees",
        label: "ทะเบียน & เพิ่มพนักงาน",
        shortLabel: "พนักงาน",
        hint: "เฉพาะฝ่าย HR • เพิ่ม/แก้ไข/สายอนุมัติ",
        bannerTab: "hr",
        icon: Users,
        steps: [
          { id: "employees", label: "1. ทะเบียนพนักงาน & เพิ่มใหม่" },
          { id: "workflows", label: "2. ตั้งค่าสายอนุมัติตามลำดับ" },
        ],
      });
    }
    if (perms.shifts_locations_manage) {
      list.push({
        id: "shifts_locations",
        label: "แผนก / กะ / GPS / วันหยุด",
        shortLabel: "กะ/GPS",
        hint: "แผนก → กะทำงาน → พิกัด → วันหยุด",
        bannerTab: "hr",
        icon: Clock,
        steps: [
          { id: "departments", label: "1. แผนก & โครงสร้าง" },
          { id: "shifts", label: "2. กะทำงาน & OT" },
          { id: "locations", label: "3. พิกัด GPS & สิทธิ์ลงเวลา" },
          { id: "holidays", label: "4. วันหยุดประจำปี & รหัสพนักงาน" },
        ],
      });
    }
    if (perms.compliance_ats_manage) {
      list.push({
        id: "compliance_ats",
        label: "ATS สรรหา / KPI / ใบเตือน",
        shortLabel: "องค์กร/ATS",
        hint: "รับสมัคร → ทดลองงาน → KPI → ใบเตือน",
        bannerTab: "enterprise",
        icon: Building2,
        badge: newApplicantsCount || undefined,
        steps: [
          {
            id: "recruitment",
            label: "1. ATS รับสมัครงาน",
            pendingCount: newApplicantsCount,
            pendingLabel: newApplicantsCount > 0 ? `ผู้สมัคร ${newApplicantsCount}` : undefined,
          },
          { id: "probation", label: "2. ประเมินทดลองงาน" },
          { id: "directory", label: "3. ทำเนียบ & ผังองค์กร" },
          { id: "roster", label: "4. ตารางกะ & Roster" },
          { id: "kpi", label: "5. ประเมิน KPI & IDP" },
          { id: "announcements", label: "6. ประกาศองค์กร" },
          { id: "compliance_rules", label: "7. กฎใบเตือน & นโยบาย" },
        ],
      });
    }
    if (perms.payroll_manage) {
      list.push({
        id: "payroll",
        label: "เงินเดือน & ปิดงวดภาษี",
        shortLabel: "เงินเดือน",
        hint: "คำนวณ → สลิป → ภ.ง.ด.1 / สปส.",
        bannerTab: "payroll",
        icon: Calculator,
        steps: [
          { id: "dashboard", label: "1. ภาพรวมงวดเงินเดือน" },
          { id: "individual", label: "2. คำนวณรายบุคคล" },
          { id: "organization", label: "3. คำนวณทั้งองค์กร" },
          { id: "closing", label: "4. ปิดงวด & ภ.ง.ด.1 / สปส." },
          { id: "settings", label: "5. ตั้งค่าบริษัท & ภาษี" },
        ],
      });
    }
    if (perms.company_system_settings) {
      list.push({
        id: "company_line",
        label: "ตั้งค่าบริษัท & LINE OA",
        shortLabel: "ตั้งค่า/LINE",
        hint: "สาขา • วันหยุดบริษัท • โควตา LINE",
        bannerTab: "hr",
        icon: Sparkles,
        steps: [
          { id: "company", label: "1. ข้อมูลบริษัท สาขา & วันหยุดมาตรฐาน" },
          { id: "line", label: "2. ตั้งค่า LINE OA, LIFF & โควตาแจ้งเตือน" },
        ],
      });
    }
    if (perms.rbac_manage) {
      list.push({
        id: "rbac",
        label: "สิทธิ์หลังบ้าน & ระดับ HR",
        shortLabel: "สิทธิ์ผู้ใช้",
        hint: "แบ่ง HR 3 ระดับ • เปิด-ปิดสิทธิ์รายคน",
        bannerTab: "hr",
        icon: KeyRound,
        steps: [{ id: "rbac", label: "จัดการสิทธิ์ผู้ใช้งานทั้งองค์กร" }],
      });
    }
    return list;
  }, [perms, pendingApprovalsCount, newApplicantsCount]);

  useEffect(() => {
    if (navItems.length === 0) return;
    const urlTab =
      typeof window !== "undefined"
        ? (new URLSearchParams(window.location.search).get("tab") as AdminSectionId | null)
        : null;
    if (urlTab && navItems.some((m) => m.id === urlTab)) {
      setActiveSection(urlTab);
      setExpandedMenu(urlTab);
      if (urlTab === "approvals") setHrSubTab("approvals");
      if (urlTab === "employees") setHrSubTab("employees");
      if (urlTab === "shifts_locations") setHrSubTab("departments");
      if (urlTab === "company_line") setHrSubTab("company");
      return;
    }
    if (!navItems.some((m) => m.id === activeSection)) {
      const first = navItems[0].id;
      setActiveSection(first);
      setExpandedMenu(first);
      if (first === "approvals") setHrSubTab("approvals");
      if (first === "employees") setHrSubTab("employees");
      if (first === "shifts_locations") setHrSubTab("departments");
      if (first === "company_line") setHrSubTab("company");
    }
  }, [navItems, activeSection]);

  const handleSelectSection = (id: AdminSectionId, stepId?: string) => {
    setActiveSection(id);
    setExpandedMenu(id);
    setMobileMenuOpen(false);

    if (id === "approvals") setHrSubTab("approvals");
    else if (id === "employees") setHrSubTab(stepId || "employees");
    else if (id === "shifts_locations") setHrSubTab(stepId || "departments");
    else if (id === "company_line") setHrSubTab(stepId || "company");
    else if (id === "payroll") setPayrollSubTab(stepId || "dashboard");
    else if (id === "compliance_ats") {
      if (stepId === "compliance_rules") {
        setComplianceMode("compliance");
        setHrSubTab("compliance");
      } else {
        setComplianceMode("enterprise");
        setEntSubTab(stepId || "recruitment");
      }
    }

    if (typeof window !== "undefined") {
      const u = new URL(window.location.href);
      u.searchParams.set("tab", id);
      window.history.replaceState(null, "", u.toString());
    }
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    window.location.replace("/");
  };

  const markNotificationRead = (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const pendingProcesses = useMemo(() => {
    const list: Array<{ sectionId: AdminSectionId; menuLabel: string; stepId: string; stepLabel: string; text: string }> = [];
    for (const item of navItems) {
      for (const s of item.steps) {
        if (s.pendingCount && s.pendingCount > 0 && s.pendingLabel) {
          list.push({
            sectionId: item.id,
            menuLabel: item.label,
            stepId: s.id,
            stepLabel: s.label,
            text: s.pendingLabel,
          });
        }
      }
    }
    return list;
  }, [navItems]);

  const activePeriod = getAutoPeriod(currentHour);
  const sky = SKY_THEMES[activePeriod];
  const currentNavMeta = navItems.find((n) => n.id === activeSection) || navItems[0];

  if (!authChecked || !loggedInUser) {
    return (
      <div className={`min-h-screen flex items-center justify-center bg-gradient-to-br ${sky.shellBg}`}>
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen relative overflow-x-hidden bg-gradient-to-br ${sky.shellBg} pb-28 lg:pb-12 transition-colors duration-700`}
    >
      <PopupToastContainer
        toasts={toasts}
        onDismiss={(id: string) => setToasts((p) => p.filter((t) => t.id !== id))}
      />

      {/* Ambient Sky Clouds / Stars (Identical aesthetic to Employee App) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-20 -left-20 w-80 h-80 rounded-full bg-white/30 blur-3xl" />
        <div className="absolute top-1/3 -right-24 w-96 h-96 rounded-full bg-sky-200/30 blur-3xl" />
      </div>

      {/* KAWAII ANIMATED TOP NAVBAR (MATCHING EMPLOYEE UI) */}
      <header
        className={`no-print fixed top-2 inset-x-3 lg:inset-x-6 z-40 rounded-[2rem] border-2 px-4 py-2 shadow-xl overflow-hidden transition-colors duration-700 ${
          sky.isNight ? "border-indigo-300/35 text-white" : "border-white text-slate-800"
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-0 z-0 ${
            sky.isNight
              ? "bg-gradient-to-r from-[#1A244D]/92 via-[#282E66]/92 to-[#1B2A54]/92"
              : activePeriod === "afternoon"
              ? "bg-gradient-to-r from-[#FFF1F2]/92 via-[#FFEDD5]/92 to-[#FEF3C7]/92"
              : "bg-gradient-to-r from-[#E0F2FE]/92 via-[#FDF2F8]/92 to-[#EEF2FF]/92"
          } backdrop-blur-xl`}
        >
          <svg
            viewBox="0 0 600 60"
            className="absolute bottom-0 left-0 w-[115%] h-10 opacity-55"
            preserveAspectRatio="none"
          >
            <path
              d="M0,32 Q90,10 180,32 T360,30 T540,32 T600,26 L600,60 L0,60 Z"
              fill={sky.isNight ? "#4338CA" : "#BAE6FD"}
              opacity="0.55"
            />
          </svg>
        </div>

        <div className="relative z-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="เปิดเมนูหลังบ้าน"
              className={`lg:hidden relative p-2 rounded-xl bg-white/95 hover:bg-white text-slate-800 border border-slate-200 shadow-xs active:scale-95 transition shrink-0 ${
                pendingProcesses.length > 0 ? "ring-2 ring-rose-300" : ""
              }`}
            >
              <Menu className="w-5 h-5" />
              {pendingProcesses.length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                  {pendingProcesses.length}
                </span>
              )}
            </button>

            <EmployeeAvatar employee={loggedInUser} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="font-black text-xs sm:text-sm leading-tight min-w-0">
                  <EmployeeNameDisplay employee={loggedInUser} />
                </p>
                <span className="rounded-full bg-gradient-to-r from-indigo-600 to-sky-600 text-white px-2 py-0.5 text-[9px] font-black shrink-0 shadow-xs">
                  {getRoleDisplayLabel(loggedInUser)}
                </span>
              </div>
              <p className={`text-[10px] font-bold truncate ${sky.isNight ? "text-sky-200" : "text-slate-500"}`}>
                HRPay Pulse • ระบบจัดการหลังบ้าน • {sky.label}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href="/"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] hover:brightness-105 text-white border border-white/30 shadow-md active:scale-95 transition text-xs font-extrabold"
              title="กลับหน้าลงเวลาพนักงาน (/)"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">หน้าพนักงาน</span>
            </a>

            <button
              type="button"
              onClick={() => setManagerSummaryOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 shadow-xs active:scale-95 transition text-xs font-extrabold"
              title="สรุปทีมวันนี้ (ขาด/ลา/มาสาย)"
            >
              <BellRing className="w-3.5 h-3.5 text-amber-600" />
              <span className="hidden md:inline">ขาด/ลา/สาย</span>
            </button>

            <button
              type="button"
              onClick={() => setCommsOpen(true)}
              className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white border border-white/20 shadow-md active:scale-95 transition text-xs font-extrabold ${
                commsCounts.unread > 0 || commsCounts.tasks > 0 ? "ring-2 ring-rose-400" : ""
              }`}
              title="แชต & โทรด่วน"
            >
              <MessageCircle className="w-4 h-4 text-emerald-300" />
              <span className="hidden sm:inline">แชต</span>
              {(commsCounts.unread > 0 || commsCounts.tasks > 0) && (
                <span className="rounded-full bg-rose-500 text-white px-1.5 py-0.5 text-[9px] font-black leading-none">
                  {commsCounts.unread + commsCounts.tasks}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 rounded-xl bg-white/95 hover:bg-white text-pink-500 shadow-xs border border-pink-200 active:scale-90 transition"
              aria-label="การแจ้งเตือน"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 shadow-xs border border-rose-200 active:scale-90 transition"
              title="ออกจากระบบ"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* NOTIFICATION DROPDOWN */}
      <AnimatePresence>
        {notifOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 360, damping: 26 }}
            className="no-print fixed top-20 right-4 w-80 max-w-[calc(100vw-2rem)] bg-white text-slate-900 rounded-3xl shadow-2xl border border-slate-100 overflow-hidden z-[110]"
          >
            <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <span className="font-extrabold text-xs text-slate-800">แจ้งเตือน ({unreadCount})</span>
              <button onClick={() => setNotifOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-400">ไม่มีการแจ้งเตือน</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => markNotificationRead(n.id)}
                    className={`p-3.5 cursor-pointer hover:bg-slate-50 ${n.is_read ? "opacity-60" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-slate-800">{n.title}</p>
                      {!n.is_read && <CheckCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MOBILE SLIDE-OUT WORKFLOW DRAWER (MATCHING EMPLOYEE UI) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMobileMenuOpen(false)}
            className="no-print lg:hidden fixed inset-0 z-[100] bg-slate-950/55 backdrop-blur-xs"
          >
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-[84vw] max-w-xs h-full bg-white/95 backdrop-blur-xl p-4 flex flex-col justify-between overflow-y-auto shadow-2xl"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <EmployeeAvatar employee={loggedInUser} size="sm" />
                    <div className="min-w-0">
                      <p className="font-black text-xs text-slate-900 truncate">{loggedInUser.full_name}</p>
                      <p className="text-[10px] font-bold text-indigo-600">{getRoleDisplayLabel(loggedInUser)}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-1.5 rounded-xl bg-slate-100 text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <nav className="space-y-1.5">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeSection === item.id;
                    const isExpanded = expandedMenu === item.id;
                    return (
                      <div key={item.id} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (item.steps.length > 1) {
                              if (!isActive) handleSelectSection(item.id);
                              setExpandedMenu(isExpanded ? null : item.id);
                            } else {
                              handleSelectSection(item.id);
                            }
                          }}
                          className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs transition-all ${
                            isActive ? "ui-menu-btn-active" : "ui-menu-btn"
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="font-black truncate">{item.label}</span>
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            {item.badge ? (
                              <span className="rounded-full bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2">
                                {item.badge}
                              </span>
                            ) : null}
                            {item.steps.length > 1 && (
                              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                            )}
                          </span>
                        </button>
                        {item.steps.length > 1 && isExpanded && (
                          <div className="pl-4 space-y-1">
                            {item.steps.map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => handleSelectSection(item.id, st.id)}
                                className="w-full text-left rounded-xl px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-sky-50 flex items-center justify-between"
                              >
                                <span className="truncate">{st.label}</span>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </nav>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <a
                  href="/"
                  className="w-full rounded-xl bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-2.5 text-xs font-black flex items-center justify-center gap-1.5 shadow"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>กลับหน้าลงเวลาพนักงาน (/)</span>
                </a>
                <div className="text-center text-[10px] font-mono text-slate-400">
                  <span className="font-black text-slate-500">HRPay Pulse {APP_VERSION}</span> • อัปเดต {BUILD_TIME}
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MAIN WORKSPACE (MATCHING EMPLOYEE PORTAL LAYOUT) */}
      <div className="relative z-10 max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 pt-20 sm:pt-[88px] lg:pt-24 flex flex-col lg:flex-row gap-6 items-start">
        {/* Desktop Rounded Frosted Sidebar */}
        <aside className="no-print hidden lg:block w-72 shrink-0 sticky top-24">
          <div className={`rounded-[2rem] backdrop-blur-xl border shadow-xl p-4 space-y-4 transition-colors duration-700 ${sky.sidebarBg}`}>
            <div className={`rounded-2xl p-3 border flex items-center gap-3 ${sky.isNight ? "bg-white/10 border-white/15" : "bg-sky-50/90 border-sky-200/80"}`}>
              <EmployeeAvatar employee={loggedInUser} size="md" />
              <div className="min-w-0 flex-1">
                <p className="font-black text-xs leading-tight min-w-0">
                  <EmployeeNameDisplay employee={loggedInUser} />
                </p>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span className="rounded-full bg-gradient-to-r from-indigo-600 to-sky-600 text-white px-2 py-0.5 text-[9px] font-black">
                    {getRoleDisplayLabel(loggedInUser)}
                  </span>
                  <span className={`font-mono text-[10px] font-bold ${sky.isNight ? "text-sky-200" : "text-slate-500"}`}>
                    {loggedInUser.emp_code}
                  </span>
                </div>
              </div>
            </div>

            {pendingProcesses.length > 0 && (
              <div className="rounded-2xl bg-amber-50/95 border border-amber-300/90 p-3 space-y-1.5 text-slate-900">
                <p className="text-[11px] font-black text-amber-800 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 animate-pulse shrink-0" />
                  <span>งานค้าง ({pendingProcesses.length} รายการ)</span>
                </p>
                <div className="space-y-1">
                  {pendingProcesses.map((p) => (
                    <button
                      key={`${p.sectionId}-${p.stepId}`}
                      type="button"
                      onClick={() => handleSelectSection(p.sectionId, p.stepId)}
                      className="w-full text-left rounded-xl bg-white border border-amber-200 px-2 py-1 text-[10px] font-bold text-slate-800 flex items-center justify-between gap-1.5 hover:bg-amber-100/70 transition"
                    >
                      <span className="truncate">{p.menuLabel}</span>
                      <span className="rounded-full bg-rose-500 text-white px-1.5 py-0.5 text-[9px] font-black shrink-0">
                        {p.text}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <nav className="space-y-2">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                const isExpanded = expandedMenu === item.id;
                return (
                  <div key={item.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.steps.length > 1) {
                          if (!isActive) handleSelectSection(item.id);
                          else setExpandedMenu(isExpanded ? null : item.id);
                        } else {
                          handleSelectSection(item.id);
                        }
                      }}
                      className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs transition-all ${
                        isActive ? "ui-menu-btn-active translate-x-0.5" : "ui-menu-btn"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isActive ? "bg-white/20 text-white" : "bg-sky-50 text-sky-700"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="text-left min-w-0">
                          <span className="block font-black truncate">{item.label}</span>
                          <span className={`block text-[9px] font-medium truncate ${isActive ? "text-sky-100" : "text-slate-500"}`}>
                            {item.hint}
                          </span>
                        </span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        {item.badge ? (
                          <span className="min-w-[20px] h-5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center px-1.5">
                            {item.badge}
                          </span>
                        ) : null}
                        {item.steps.length > 1 && (
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                        )}
                      </span>
                    </button>

                    {item.steps.length > 1 && isExpanded && (
                      <div className="pl-3 pr-1 py-1 space-y-1">
                        {item.steps.map((st) => {
                          const subActive =
                            (item.id === "employees" && hrSubTab === st.id) ||
                            (item.id === "shifts_locations" && hrSubTab === st.id) ||
                            (item.id === "company_line" && hrSubTab === st.id) ||
                            (item.id === "payroll" && payrollSubTab === st.id) ||
                            (item.id === "compliance_ats" &&
                              ((st.id === "compliance_rules" && complianceMode === "compliance") ||
                                (st.id !== "compliance_rules" && complianceMode === "enterprise" && entSubTab === st.id)));
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => handleSelectSection(item.id, st.id)}
                              className={`w-full text-left rounded-xl px-3 py-1.5 text-[11px] font-bold flex items-center justify-between gap-2 transition ${
                                subActive
                                  ? "bg-sky-100 text-sky-900 font-extrabold"
                                  : sky.isNight
                                  ? "text-sky-100/80 hover:bg-white/10"
                                  : "text-slate-600 hover:bg-white/80"
                              }`}
                            >
                              <span className="truncate">{st.label}</span>
                              {st.pendingLabel ? (
                                <span className="rounded-full bg-rose-500 text-white px-1.5 py-0.2 text-[9px] font-black">
                                  {st.pendingLabel}
                                </span>
                              ) : (
                                <ChevronRight className="w-3 h-3 opacity-60 shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            <div className="pt-2 space-y-2 border-t border-slate-200/50">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void loadAdminBootstrap(loggedInUser.id, { silent: true, fastPhase: false })}
                  className={`rounded-xl py-2 text-[10px] font-extrabold flex flex-col items-center justify-center gap-0.5 ${
                    sky.isNight ? "bg-white/10 hover:bg-white/15 text-white" : "bg-white/90 hover:bg-white text-slate-700"
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>รีเฟรชข้อมูล</span>
                </button>
                <button
                  type="button"
                  onClick={() => setManagerSummaryOpen(true)}
                  className={`rounded-xl py-2 text-[10px] font-extrabold flex flex-col items-center justify-center gap-0.5 ${
                    sky.isNight ? "bg-white/10 hover:bg-white/15 text-white" : "bg-white/90 hover:bg-white text-slate-700"
                  }`}
                >
                  <BellRing className="w-3.5 h-3.5 text-amber-500" />
                  <span>สรุปขาด/ลา/สาย</span>
                </button>
              </div>

              <a
                href="/"
                className="w-full rounded-xl bg-gradient-to-r from-[#17C3D4] to-[#0284C7] hover:brightness-105 text-white py-2.5 text-xs font-black flex items-center justify-center gap-1.5 shadow-md transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>กลับหน้าลงเวลาพนักงาน (/)</span>
              </a>

              <button
                type="button"
                onClick={handleLogout}
                className="w-full rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 py-2 text-xs font-black flex items-center justify-center gap-1.5 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกจากระบบ</span>
              </button>

              <div
                className={`pt-2 border-t text-center text-[10px] font-mono ${
                  sky.isNight ? "border-white/10 text-sky-200/70" : "border-slate-200/70 text-slate-400"
                }`}
              >
                <span className="font-black">HRPay Pulse {APP_VERSION}</span> • อัปเดต {BUILD_TIME}
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 w-full space-y-5">
          {loading ? (
            <PanelFallback />
          ) : (
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14 }}
              className="rounded-[2rem] space-y-5"
            >
              {currentNavMeta && (
                <AnimeTabBanner
                  tabId={currentNavMeta.bannerTab}
                  isNight={sky.isNight}
                  userName={loggedInUser.full_name}
                />
              )}

              {/* Mobile Quick Sub-step Pills (hidden on desktop & hidden for compliance_ats since sidebar already lists all steps) */}
              {currentNavMeta && currentNavMeta.steps.length > 1 && activeSection !== "compliance_ats" && (
                <div className="lg:hidden flex flex-wrap gap-1.5 glass-card rounded-3xl p-3">
                  {currentNavMeta.steps.map((st) => {
                    const subActive =
                      (activeSection === "employees" && hrSubTab === st.id) ||
                      (activeSection === "shifts_locations" && hrSubTab === st.id) ||
                      (activeSection === "company_line" && hrSubTab === st.id) ||
                      (activeSection === "payroll" && payrollSubTab === st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => handleSelectSection(activeSection, st.id)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                          subActive
                            ? "bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white shadow"
                            : "bg-white/90 hover:bg-white text-slate-700 border border-sky-100"
                        }`}
                      >
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {activeSection === "analytics" && perms.analytics_view && (
                <AttendanceAnalyticsDashboard
                  currentEmployee={loggedInUser}
                  employees={employees}
                  departments={departments}
                  companies={companies}
                  attendanceLogs={attendanceLogs}
                  leaveRequests={leaveRequests}
                  overtimeRequests={overtimeRequests}
                  onOpenManagerSummary={() => setManagerSummaryOpen(true)}
                />
              )}

              {(activeSection === "approvals" ||
                activeSection === "employees" ||
                activeSection === "shifts_locations" ||
                activeSection === "company_line" ||
                (activeSection === "compliance_ats" && complianceMode === "compliance")) && (
                <HrControlPanel
                  currentEmployee={loggedInUser}
                  employees={employees}
                  companies={companies}
                  departments={departments}
                  shifts={shifts}
                  locations={locations}
                  employeeLocations={employeeLocations}
                  holidays={holidays}
                  leaveRequests={leaveRequests}
                  overtimeRequests={overtimeRequests}
                  expenseClaims={expenseClaims}
                  offsiteRequests={offsiteRequests}
                  shiftSwaps={shiftSwaps}
                  approvalWorkflows={approvalWorkflows}
                  empCodeConfig={empCodeConfig}
                  attendanceLogs={attendanceLogs}
                  externalSubTab={
                    activeSection === "approvals"
                      ? "approvals"
                      : activeSection === "compliance_ats"
                      ? "compliance"
                      : hrSubTab
                  }
                  onSubTabChange={setHrSubTab}
                  onNotify={notify}
                  onRefresh={() => loadAdminBootstrap(loggedInUser.id, { silent: true, fastPhase: !fullLoadedRef.current })}
                />
              )}

              {activeSection === "compliance_ats" &&
                complianceMode === "enterprise" &&
                perms.compliance_ats_manage && (
                  <EnterpriseHubPanel
                    currentEmployee={loggedInUser}
                    companies={companies}
                    employees={employees}
                    departments={departments}
                    shifts={shifts}
                    shiftRosters={shiftRosters}
                    announcements={announcements}
                    employeeDocuments={employeeDocuments}
                    hrActions={hrActions}
                    warningLetters={warningLetters}
                    employeeLoans={employeeLoans}
                    kpiEvaluations={kpiEvaluations}
                    evaluationTemplates={evaluationTemplates}
                    probationEvaluations={probationEvaluations}
                    jobPostings={jobPostings}
                    jobApplicants={jobApplicants}
                    auditLogs={auditLogs}
                    externalSubTab={entSubTab}
                    onSubTabChange={setEntSubTab}
                    onOpenCompanySettings={() => {
                      if (perms.company_system_settings) handleSelectSection("company_line", "company");
                    }}
                    onNotify={notify}
                    onRefresh={() => loadAdminBootstrap(loggedInUser.id, { silent: true, fastPhase: false })}
                  />
                )}

              {activeSection === "payroll" && perms.payroll_manage && (
                <PayrollPanel
                  employees={employees}
                  companies={companies}
                  payrollSettings={payrollSettings}
                  payrollRecords={payrollRecords}
                  attendanceLogs={attendanceLogs}
                  allowanceRules={allowanceRules}
                  externalSubTab={payrollSubTab}
                  onSubTabChange={setPayrollSubTab}
                  onOpenCompanySettings={() => {
                    if (perms.company_system_settings) handleSelectSection("company_line", "company");
                  }}
                  onNotify={notify}
                  onRefresh={() => loadAdminBootstrap(loggedInUser.id, { silent: true, fastPhase: false })}
                />
              )}

              {activeSection === "rbac" && perms.rbac_manage && (
                <AdminRbacPanel
                  employees={employees}
                  departments={departments}
                  onNotify={notify}
                  onRefresh={() => loadAdminBootstrap(loggedInUser.id, { silent: true, fastPhase: true })}
                />
              )}
            </motion.div>
          )}
        </main>
      </div>

      {/* MOBILE CURVED FLOATING ANIME BOTTOM DOCK (MATCHING EMPLOYEE UI) */}
      <nav
        className={`no-print lg:hidden fixed bottom-2.5 inset-x-2 max-w-lg mx-auto z-40 rounded-[2.25rem] border-2 px-2 py-2 transition-colors duration-700 ${
          sky.isNight
            ? "border-indigo-300/40 bg-[#1E2552]/95 shadow-[0_12px_32px_rgba(15,23,42,0.55)]"
            : "border-white bg-white/92 shadow-[0_12px_30px_rgba(14,116,144,0.22)]"
        } backdrop-blur-xl`}
      >
        <div className="flex items-center justify-around gap-1 overflow-x-auto">
          {navItems.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                className={`relative flex flex-col items-center justify-center px-2.5 py-1.5 rounded-2xl text-[10px] font-black transition ${
                  active
                    ? "bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white shadow"
                    : sky.isNight
                    ? "text-sky-100/80"
                    : "text-slate-600"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="mt-0.5 truncate max-w-[64px]">{item.shortLabel}</span>
                {item.badge ? (
                  <span className="absolute -top-1 -right-1 rounded-full bg-rose-500 text-white text-[9px] px-1.5 font-black">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      <TeamCommsDrawer
        currentUser={loggedInUser}
        onNotify={notify}
        hideFloatingButton
        open={commsOpen}
        onOpenChange={setCommsOpen}
        onCountsChange={(unread, tasks) => setCommsCounts({ unread, tasks })}
        onRefreshBootstrap={() => loadAdminBootstrap(loggedInUser.id, { silent: true, fastPhase: true })}
      />

      <ManagerSummaryPopup
        open={managerSummaryOpen}
        onClose={() => setManagerSummaryOpen(false)}
        onGoToDashboard={() => {
          setManagerSummaryOpen(false);
          if (perms.analytics_view) handleSelectSection("analytics");
        }}
        currentEmployee={loggedInUser}
        employees={employees}
        departments={departments}
        attendanceLogs={attendanceLogs}
        leaveRequests={leaveRequests}
      />
    </div>
  );
}
