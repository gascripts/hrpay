"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Clock,
  LayoutDashboard,
  ShieldCheck,
  Banknote,
  Menu,
  X,
  Bell,
  Download,
  Sparkles,
  RefreshCw,
  CheckCheck,
  UserCircle2,
  Building2,
  Palette,
  LogOut,
  Megaphone,
} from "lucide-react";
import {
  Announcement,
  AttendanceLog,
  AuditLog,
  Company,
  CompanyPolicy,
  DailyMood,
  Department,
  DocumentRequest,
  Employee,
  EmployeeDocument,
  EmployeeLoan,
  EmployeeLocation,
  ExpenseClaim,
  GeofenceLocation,
  Holiday,
  HrActionLog,
  JobApplicant,
  JobPosting,
  KpiEvaluation,
  LeaveRequest,
  LeaveType,
  NotificationItem,
  OvertimeRequest,
  PayrollRecord,
  PayrollSettings,
  PopupToast,
  Shift,
  ShiftRoster,
  ShiftSwapRequest,
  ThemeId,
  TimeBankLog,
  WarningLetter,
  ApprovalWorkflow,
  AllowanceRule,
  OffsiteRequest,
  EvaluationTemplate,
  ProbationEvaluation,
  EmpCodeConfig,
} from "@/types/hr";
import { app as firebaseApp } from "@/lib/firebase";
import { APP_THEMES } from "@/lib/themes";
import { CenterAlertModal } from "@/components/CenterAlertModal";
import { LoginScreen } from "@/components/LoginScreen";
import { AttendancePanel } from "@/components/AttendancePanel";
import { AccountProfilePanel } from "@/components/AccountProfilePanel";
import { EmployeeDashboard } from "@/components/EmployeeDashboard";
import { HrControlPanel } from "@/components/HrControlPanel";
import { EnterpriseHubPanel } from "@/components/EnterpriseHubPanel";
import { PayrollPanel } from "@/components/PayrollPanel";
import { TeamCommsDrawer } from "@/components/TeamCommsDrawer";
import { EmployeeAvatar } from "@/components/EmployeeAvatar";

type TabId = "attendance" | "selfservice" | "employee" | "hr" | "enterprise" | "payroll";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export default function HomePage() {
  const [themeId, setThemeId] = useState<ThemeId>("sunset");
  const [activeTab, setActiveTab] = useState<TabId>("attendance");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [loggedInUser, setLoggedInUser] = useState<Employee | null>(null);
  const [popupAnnouncement, setPopupAnnouncement] = useState<Announcement | null>(null);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [locations, setLocations] = useState<GeofenceLocation[]>([]);
  const [employeeLocations, setEmployeeLocations] = useState<EmployeeLocation[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([]);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings | null>(null);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
  const [documentRequests, setDocumentRequests] = useState<DocumentRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [overtimeRequests, setOvertimeRequests] = useState<OvertimeRequest[]>([]);
  const [timeBankLogs, setTimeBankLogs] = useState<TimeBankLog[]>([]);
  const [expenseClaims, setExpenseClaims] = useState<ExpenseClaim[]>([]);
  const [shiftRosters, setShiftRosters] = useState<ShiftRoster[]>([]);
  const [shiftSwaps, setShiftSwaps] = useState<ShiftSwapRequest[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [companyPolicies, setCompanyPolicies] = useState<CompanyPolicy[]>([]);
  const [employeeDocuments, setEmployeeDocuments] = useState<EmployeeDocument[]>([]);
  const [hrActions, setHrActions] = useState<HrActionLog[]>([]);
  const [warningLetters, setWarningLetters] = useState<WarningLetter[]>([]);
  const [employeeLoans, setEmployeeLoans] = useState<EmployeeLoan[]>([]);
  const [dailyMoods, setDailyMoods] = useState<DailyMood[]>([]);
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

  const [toasts, setToasts] = useState<PopupToast[]>([]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const photoReminderShownRef = useRef(false);

  const theme = APP_THEMES[themeId];

  const notify = useCallback(
    (title: string, message: string, type: PopupToast["type"] = "info") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ id, title, message, type }, ...prev].slice(0, 3));
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadBootstrap = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const res = await fetch("/api/bootstrap", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "โหลดข้อมูลไม่สำเร็จ");
        }
        setCompanies(data.companies || []);
        setEmployees(data.employees || []);
        setDepartments(data.departments || []);
        setShifts(data.shifts || []);
        setLocations(data.locations || []);
        setEmployeeLocations(data.employeeLocations || []);
        setHolidays(data.holidays || []);
        setLeaveTypes(data.leaveTypes || []);
        setLeaveRequests(data.leaveRequests || []);
        setAttendanceLogs(data.attendanceLogs || []);
        setPayrollSettings(data.payrollSettings || null);
        setPayrollRecords(data.payrollRecords || []);
        setDocumentRequests(data.documentRequests || []);
        setNotifications(data.notifications || []);
        setOvertimeRequests(data.overtimeRequests || []);
        setTimeBankLogs(data.timeBankLogs || []);
        setExpenseClaims(data.expenseClaims || []);
        setShiftRosters(data.shiftRosters || []);
        setShiftSwaps(data.shiftSwaps || []);
        setAnnouncements(data.announcements || []);
        setCompanyPolicies(data.companyPolicies || []);
        setEmployeeDocuments(data.employeeDocuments || []);
        setHrActions(data.hrActions || []);
        setWarningLetters(data.warningLetters || []);
        setEmployeeLoans(data.employeeLoans || []);
        setDailyMoods(data.dailyMoods || []);
        setKpiEvaluations(data.kpiEvaluations || []);
        setJobPostings(data.jobPostings || []);
        setJobApplicants(data.jobApplicants || []);
        setAuditLogs(data.auditLogs || []);
        setApprovalWorkflows(data.approvalWorkflows || []);
        setAllowanceRules(data.allowanceRules || []);
        setOffsiteRequests(data.offsiteRequests || []);
        setEvaluationTemplates(data.evaluationTemplates || []);
        setProbationEvaluations(data.probationEvaluations || []);
        setEmpCodeConfig(data.empCodeConfig || null);

        setLoggedInUser((prev) => {
          if (!prev) return null;
          return (data.employees || []).find((e: Employee) => Number(e.id) === Number(prev.id)) || prev;
        });
      } catch (err) {
        notify(
          "เชื่อมต่อฐานข้อมูลไม่สำเร็จ",
          err instanceof Error ? err.message : "กรุณาตรวจสอบ DATABASE_URL",
          "error"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    void firebaseApp?.name;
    loadBootstrap(false);

    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
  }, [loadBootstrap]);

  useEffect(() => {
    if (!loggedInUser || employees.length === 0 || photoReminderShownRef.current) return;
    if (loggedInUser.role === "hr" || loggedInUser.role === "admin") {
      const missingPhotoEmps = employees.filter((e) => {
        const raw = e as unknown as Record<string, unknown>;
        return !String(raw.profile_photo_url || raw.avatar_url || "").trim();
      });
      if (missingPhotoEmps.length > 0) {
        photoReminderShownRef.current = true;
        const sampleNames = missingPhotoEmps
          .slice(0, 4)
          .map((e) => e.full_name)
          .join(", ");
        notify(
          `แจ้งเตือน HR: มีพนักงาน ${missingPhotoEmps.length} คนยังไม่มีรูปโปรไฟล์`,
          `กรุณาอัปโหลดรูปโปรไฟล์ของพนักงานทุกคนให้ครบเพื่อแสดงที่ Navbar และทุกรายการ (${sampleNames}${
            missingPhotoEmps.length > 4 ? " ฯลฯ" : ""
          })`,
          "warning"
        );
      }
    }
  }, [loggedInUser, employees, notify]);

  const handleInstallApp = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        notify("ติดตั้งแอปสำเร็จ!", "เปิดใช้งาน HRPay Pulse จากหน้าจอหลักได้ทันที", "success");
      }
      setInstallPrompt(null);
    } else {
      notify(
        "วิธีติดตั้งเป็นแอป (PWA)",
        "กดเมนูเบราว์เซอร์ (⋮ หรือ แชร์) แล้วเลือก 'เพิ่มลงในหน้าจอหลัก / Install App'",
        "info"
      );
    }
  };

  const markNotificationRead = async (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await fetch("/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read", notificationId: id }),
    }).catch(() => {});
  };

  const unreadCount = useMemo(() => notifications.filter((n) => !n.is_read).length, [notifications]);

  const navItems = useMemo(() => {
    const role = loggedInUser?.role || "employee";
    const items: Array<{ id: TabId; label: string; icon: typeof Clock; badge?: number }> = [
      { id: "attendance", label: "ลงเวลา", icon: Clock },
      { id: "selfservice", label: "บัญชี / โปรไฟล์", icon: UserCircle2 },
      { id: "employee", label: "แดชบอร์ด & ลา", icon: LayoutDashboard },
    ];

    if (role === "manager") {
      items.push({ id: "enterprise", label: "ทีม & ตารางกะ", icon: Building2 });
    }

    if (role === "hr" || role === "admin") {
      items.push(
        {
          id: "hr",
          label: "HR & GPS Map",
          icon: ShieldCheck,
          badge: leaveRequests.filter((l) => l.status === "pending").length || undefined,
        },
        { id: "enterprise", label: "องค์กร & ATS", icon: Building2 },
        { id: "payroll", label: "Payroll", icon: Banknote }
      );
    }
    return items;
  }, [loggedInUser, leaveRequests]);

  if (!loggedInUser) {
    return (
      <>
        <CenterAlertModal toasts={toasts} onDismiss={dismissToast} />
        <LoginScreen
          employees={employees}
          onLoginSuccess={(emp) => {
            setLoggedInUser(emp);
            setActiveTab("attendance");
            const popup = announcements.find((a) => a.is_popup);
            if (popup) setPopupAnnouncement(popup);
          }}
          onNotify={notify}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col relative overflow-x-hidden pb-24">
      <CenterAlertModal toasts={toasts} onDismiss={dismissToast} />

      <AnimatePresence>
        {popupAnnouncement && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white rounded-[2rem] max-w-md w-full p-6 shadow-2xl space-y-4 border border-slate-100"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl app-hr-skin text-white flex items-center justify-center">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase text-indigo-600">
                    ประกาศองค์กร
                  </span>
                  <h3 className="font-extrabold text-slate-900 text-base">{popupAnnouncement.title}</h3>
                </div>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{popupAnnouncement.content}</p>
              <button
                onClick={() => setPopupAnnouncement(null)}
                className="w-full rounded-full bg-slate-900 text-white py-3 text-xs font-extrabold shadow"
              >
                รับทราบและเข้าใช้งาน
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Sticky Floating Navbar with 3D Glassmorphism Skin & Profile Photo */}
      <header className="no-print sticky top-3 z-40 mx-3 sm:mx-6 app-nav-skin">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <EmployeeAvatar employee={loggedInUser} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-black text-sm sm:text-base tracking-tight text-white truncate">
                  {loggedInUser.full_name}
                </h1>
                <span className="hidden sm:inline-block rounded-full bg-white/15 px-2 py-0.5 text-[9px] font-extrabold text-emerald-300">
                  {loggedInUser.role.toUpperCase()}
                </span>
              </div>
              <p className="text-[10px] text-white/75 font-bold truncate">
                HRPay Pulse • {loggedInUser.emp_code}
              </p>
            </div>
          </div>

          <nav className="hidden xl:flex items-center gap-1 bg-white/10 backdrop-blur-xl p-1.5 rounded-full border border-white/15">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-extrabold transition-all whitespace-nowrap ${
                    isActive
                      ? "bg-white text-slate-950 shadow-lg"
                      : "text-white/80 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="ml-0.5 px-1.5 py-0.5 text-[10px] rounded-full bg-rose-500 text-white font-extrabold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden sm:flex items-center gap-1.5 bg-white/10 backdrop-blur-md px-2.5 py-1.5 rounded-full border border-white/15">
              <Palette className="w-3.5 h-3.5 text-white/75" />
              {(Object.keys(APP_THEMES) as ThemeId[]).map((tid) => (
                <button
                  key={tid}
                  onClick={() => setThemeId(tid)}
                  title={APP_THEMES[tid].name}
                  className={`w-3.5 h-3.5 rounded-full transition-transform ${
                    themeId === tid
                      ? "scale-125 ring-2 ring-offset-1 ring-white"
                      : "opacity-65 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: APP_THEMES[tid].swatch }}
                />
              ))}
            </div>

            <button
              onClick={handleInstallApp}
              className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white px-3.5 py-2 text-xs font-extrabold backdrop-blur-md"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ติดตั้งแอป</span>
            </button>

            <button
              onClick={() => loadBootstrap(true)}
              disabled={refreshing}
              title="รีเฟรชข้อมูล"
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative p-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white"
                aria-label="การแจ้งเตือน"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute right-0 mt-3 w-80 max-w-[calc(100vw-2rem)] bg-white text-slate-900 rounded-3xl shadow-2xl border border-slate-100 overflow-hidden z-50"
                  >
                    <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                      <span className="font-extrabold text-xs text-slate-800">
                        แจ้งเตือน ({unreadCount})
                      </span>
                      <button onClick={() => setNotifOpen(false)}>
                        <X className="w-4 h-4 text-slate-500" />
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => markNotificationRead(n.id)}
                          className={`p-3.5 cursor-pointer hover:bg-slate-50 ${
                            n.is_read ? "opacity-60" : ""
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-slate-800">{n.title}</p>
                            {!n.is_read && (
                              <CheckCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              onClick={() => setLoggedInUser(null)}
              title="ออกจากระบบ"
              className="hidden sm:inline-flex items-center gap-1 p-2 rounded-full bg-rose-500/20 border border-rose-400/30 text-rose-200 hover:bg-rose-500/30 text-xs font-bold"
            >
              <LogOut className="w-4 h-4" />
            </button>

            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="xl:hidden p-2 rounded-full bg-white text-slate-900 shadow"
              aria-label="เปิดเมนู"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="xl:hidden overflow-hidden border-t border-white/15 bg-slate-950/90 backdrop-blur-2xl rounded-b-[2rem]"
            >
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex items-center justify-between px-4 py-3 rounded-2xl text-xs font-extrabold ${
                          isActive
                            ? "bg-white text-slate-950 shadow"
                            : "bg-white/10 text-white hover:bg-white/15"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <Icon className="w-4 h-4" />
                          {item.label}
                        </span>
                        {item.badge ? (
                          <span className="px-2 py-0.5 text-[10px] rounded-full bg-rose-500 text-white">
                            {item.badge}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => {
                      handleInstallApp();
                      setMobileMenuOpen(false);
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-indigo-600 text-white py-2.5 text-xs font-bold"
                  >
                    <Download className="w-4 h-4" /> ติดตั้งแอป (PWA)
                  </button>
                  <button
                    onClick={() => {
                      setLoggedInUser(null);
                      setMobileMenuOpen(false);
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-rose-500/20 border border-rose-400/30 text-rose-200 py-2.5 text-xs font-bold"
                  >
                    <LogOut className="w-4 h-4" /> ออกจากระบบ
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-28 gap-4">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1.2, repeat: Infinity, ease: "linear" }}
              className="w-14 h-14 rounded-3xl app-gps-skin flex items-center justify-center text-white shadow-xl"
            >
              <Sparkles className="w-6 h-6" />
            </motion.div>
            <p className="text-sm font-bold text-slate-700">กำลังโหลดข้อมูลระบบ HR...</p>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
            >
              {activeTab === "attendance" && (
                <AttendancePanel
                  currentEmployee={loggedInUser}
                  shifts={shifts}
                  locations={locations}
                  employeeLocations={employeeLocations}
                  attendanceLogs={attendanceLogs}
                  onNotify={notify}
                  onRefresh={() => loadBootstrap(true)}
                />
              )}
              {activeTab === "selfservice" && (
                <AccountProfilePanel
                  currentEmployee={loggedInUser}
                  employees={employees}
                  payrollRecords={payrollRecords}
                  leaveRequests={leaveRequests}
                  onNotify={notify}
                  onRefresh={() => loadBootstrap(true)}
                />
              )}
              {activeTab === "employee" && (
                <EmployeeDashboard
                  currentEmployee={loggedInUser}
                  attendanceLogs={attendanceLogs}
                  leaveRequests={leaveRequests}
                  leaveTypes={leaveTypes}
                  holidays={holidays}
                  payrollRecords={payrollRecords}
                  documentRequests={documentRequests}
                  onNotify={notify}
                  onRefresh={() => loadBootstrap(true)}
                />
              )}
              {activeTab === "hr" && (
                <HrControlPanel
                  currentEmployee={loggedInUser}
                  employees={employees}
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
                  onNotify={notify}
                  onRefresh={() => loadBootstrap(true)}
                />
              )}
              {activeTab === "enterprise" && (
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
                  onNotify={notify}
                  onRefresh={() => loadBootstrap(true)}
                />
              )}
              {activeTab === "payroll" && (
                <PayrollPanel
                  employees={employees}
                  payrollSettings={payrollSettings}
                  payrollRecords={payrollRecords}
                  attendanceLogs={attendanceLogs}
                  allowanceRules={allowanceRules}
                  onNotify={notify}
                  onRefresh={() => loadBootstrap(true)}
                />
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </main>

      <TeamCommsDrawer
        currentUser={loggedInUser}
        onRefreshBootstrap={() => loadBootstrap(true)}
        onNotify={notify}
      />
    </div>
  );
}