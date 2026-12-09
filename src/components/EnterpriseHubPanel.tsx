"use client";
import { OrganizationModulesPanel } from "./OrganizationModulesPanel";
import { HrRecruitmentTab } from "./HrRecruitmentTab";
import { useDeferredValue, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Users,
  Network,
  CalendarDays,
  AlertTriangle,
  Megaphone,
  Award,
  Briefcase,
  Search,
  UserPlus,
  Sparkles,
  History,
  ClipboardCheck,
  BellRing,
  Building2,
} from "lucide-react";
import {
  Announcement,
  AuditLog,
  Company,
  Department,
  Employee,
  EmployeeDocument,
  EmployeeLoan,
  EvaluationCriterion,
  EvaluationTemplate,
  HrActionLog,
  JobApplicant,
  JobPosting,
  KpiEvaluation,
  ProbationEvaluation,
  Shift,
  ShiftRoster,
  WarningLetter,
} from "@/types/hr";
import { formatThaiDate } from "@/lib/utils";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";

interface Props {
  currentEmployee: Employee;
  companies: Company[];
  employees: Employee[];
  departments: Department[];
  shifts: Shift[];
  shiftRosters: ShiftRoster[];
  announcements: Announcement[];
  employeeDocuments: EmployeeDocument[];
  hrActions: HrActionLog[];
  warningLetters: WarningLetter[];
  employeeLoans: EmployeeLoan[];
  kpiEvaluations: KpiEvaluation[];
  evaluationTemplates?: EvaluationTemplate[];
  probationEvaluations?: ProbationEvaluation[];
  jobPostings: JobPosting[];
  jobApplicants: JobApplicant[];
  auditLogs: AuditLog[];
  externalSubTab?: string;
  onSubTabChange?: (sub: string) => void;
  onOpenCompanySettings?: () => void;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
}

type SubTab =
  | "directory"
  | "restructure"
  | "business_units"
  | "roster"
  | "recruitment"
  | "onboarding"
  | "probation"
  | "kpi"
  | "competency_idp"
  | "performance"
  | "announcements"
  | "warnings_docs"
  | "loans"
  | "operations";

export function EnterpriseHubPanel({
  currentEmployee,
  companies,
  employees,
  departments,
  shifts,
  shiftRosters,
  announcements,
  employeeDocuments,
  hrActions,
  warningLetters,
  employeeLoans,
  kpiEvaluations,
  evaluationTemplates = [],
  probationEvaluations = [],
  jobPostings,
  jobApplicants,
  auditLogs,
  externalSubTab,
  onSubTabChange,
  onOpenCompanySettings,
  onNotify,
  onRefresh,
}: Props) {
  const [internalSubTab, setInternalSubTab] = useState<SubTab>("directory");
  const subTab = (externalSubTab as SubTab) || internalSubTab;
  const setSubTab = (next: SubTab) => {
    setInternalSubTab(next);
    onSubTabChange?.(next);
  };

  // Smart Filter State
  const [searchText, setSearchText] = useState("");
  const deferredSearchText = useDeferredValue(searchText);
  const [filterCompany, setFilterCompany] = useState("all");
  const [filterDept, setFilterDept] = useState("all");
  const [filterLevel, setFilterLevel] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");

  // Roster week days (7 days starting today)
  const weekDays = useMemo(() => {
    const arr: string[] = [];
    const base = new Date();
    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      arr.push(d.toISOString().slice(0, 10));
    }
    return arr;
  }, []);
  const [selectedRosterShiftId, setSelectedRosterShiftId] = useState<number>(shifts[0]?.id || 1);

  // Forms
  const [announceForm, setAnnounceForm] = useState({ title: "", content: "", isPopup: true });
  const [warnForm, setWarnForm] = useState({
    employeeId: String(employees[1]?.id || employees[0]?.id || 1),
    severity: "written_1",
    subject: "",
    correctiveAction: "",
  });
  const [actionForm, setActionForm] = useState({
    employeeId: String(employees[1]?.id || employees[0]?.id || 1),
    actionType: "promotion",
    oldValue: "",
    newValue: "",
    effectiveDate: new Date().toISOString().slice(0, 10),
    note: "",
  });
  const [loanForm, setLoanForm] = useState({
    employeeId: String(employees[1]?.id || employees[0]?.id || 1),
    principalAmount: "20000",
    monthlyInstallment: "2000",
  });
  const [kpiForm, setKpiForm] = useState({
    employeeId: String(employees[1]?.id || employees[0]?.id || 1),
    kpiTitle: "",
    actualScore: "90",
    competencyScore: "4.5",
    idpGoal: "",
  });
  const [jobForm, setJobForm] = useState({
    title: "",
    departmentName: departments[0]?.name || "Tech",
    salaryRange: "40,000 - 65,000",
  });
  const [appForm, setAppForm] = useState({
    jobId: String(jobPostings[0]?.id || 1),
    fullName: "",
    email: "",
    skills: "React, TypeScript",
    experienceYears: "3",
  });

  // Probation & Custom Evaluation Template State
  const probationEmployees = useMemo(
    () =>
      employees.filter(
        (e) =>
          e.employment_status === "probation" ||
          e.probation_status === "in_probation" ||
          e.probation_status === "extended"
      ),
    [employees]
  );

  const [tplForm, setTplForm] = useState<{
    name: string;
    passingScore: string;
    criteria: EvaluationCriterion[];
  }>({
    name: "",
    passingScore: "70",
    criteria: [
      { key: "c1", label: "คุณภาพและความถูกต้องของงาน", weight: 40, max_score: 100 },
      { key: "c2", label: "ความรับผิดชอบและตรงต่อเวลา", weight: 30, max_score: 100 },
      { key: "c3", label: "การทำงานร่วมกับทีม", weight: 30, max_score: 100 },
    ],
  });

  const [probEvalForm, setProbEvalForm] = useState({
    employeeId: String(probationEmployees[0]?.id || employees[0]?.id || 1),
    templateId: String(evaluationTemplates[0]?.id || ""),
    scores: {} as Record<string, number>,
    outcome: "passed" as "passed" | "extended" | "failed",
    extendDays: "30",
    feedback: "",
  });

  const selectedTemplate = useMemo(
    () =>
      evaluationTemplates.find((t) => String(t.id) === String(probEvalForm.templateId)) ||
      evaluationTemplates[0] ||
      null,
    [evaluationTemplates, probEvalForm.templateId]
  );

  const computedProbScore = useMemo(() => {
    if (!selectedTemplate || !selectedTemplate.criteria?.length) return 0;
    const totalWeight = selectedTemplate.criteria.reduce((sum, c) => sum + Number(c.weight || 0), 0) || 100;
    const weighted = selectedTemplate.criteria.reduce((sum, c) => {
      const val = Number(probEvalForm.scores[c.key] ?? 80);
      return sum + (val * Number(c.weight || 0)) / totalWeight;
    }, 0);
    return Number(weighted.toFixed(1));
  }, [selectedTemplate, probEvalForm.scores]);

  const filteredEmployees = useMemo(() => {
    const q = deferredSearchText.trim().toLowerCase();
    return employees.filter((e) => {
      const matchSearch =
        !q ||
        e.full_name.toLowerCase().includes(q) ||
        e.emp_code.toLowerCase().includes(q) ||
        (e.position || "").toLowerCase().includes(q) ||
        (e.skills || "").toLowerCase().includes(q);
      const matchCompany = filterCompany === "all" || String(e.company_id || "") === filterCompany;
      const matchDept = filterDept === "all" || String(e.department_id) === filterDept;
      const matchLevel = filterLevel === "all" || (e.emp_level || "Middle") === filterLevel;
      const matchStatus = filterStatus === "all" || (e.employment_status || "active") === filterStatus;
      return matchSearch && matchCompany && matchDept && matchLevel && matchStatus;
    });
  }, [employees, deferredSearchText, filterCompany, filterDept, filterLevel, filterStatus]);

  const callEnterprise = async (action: string, payload: Record<string, unknown>, msg: string) => {
    const res = await fetch("/api/enterprise", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      onNotify("ผิดพลาด", data.error || "ไม่สามารถบันทึกข้อมูลได้", "error");
      return false;
    }
    onNotify("ดำเนินการสำเร็จ ✅", msg, "success");
    await onRefresh();
    return true;
  };

  return (
    <div className="space-y-6">
      {/* 1. Directory, Org Chart & Restructure */}
      {subTab === "directory" && (
        <div className="space-y-6">
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                  <Users className="w-5 h-5 text-orange-500" /> บริหารข้อมูลพนักงาน & ทำเนียบองค์กร (Employee Directory)
                </h3>
                <p className="text-xs text-slate-500">
                  ค้นหาอัจฉริยะ + กรองตามแผนก ระดับตำแหน่ง สถานะ และสาขาบริษัท ({companies.length} สาขา)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenCompanySettings && (
                  <button
                    type="button"
                    onClick={onOpenCompanySettings}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-extrabold border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 transition"
                  >
                    <Building2 className="w-3.5 h-3.5" /> ตั้งค่าบริษัท & สาขา →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFilterCompany("all")}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border transition ${
                    filterCompany === "all"
                      ? "bg-sky-600 text-white border-sky-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-sky-50"
                  }`}
                >
                  ทุกบริษัท/สาขา ({employees.length})
                </button>
                {companies.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setFilterCompany(String(c.id))}
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border text-[11px] font-bold transition ${
                      filterCompany === String(c.id)
                        ? "bg-sky-600 text-white border-sky-600 shadow-xs"
                        : "bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100"
                    }`}
                  >
                    <Building2 className="w-3 h-3" /> {c.code}: {c.name}
                    {c.branch_name ? ` (${c.branch_name})` : ""}
                  </button>
                ))}
              </div>
            </div>

            {/* Smart Filter Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="ค้นหาชื่อ รหัส ตำแหน่ง ทักษะ..."
                  className="w-full rounded-2xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-medium"
                />
              </div>
              <select
                value={filterDept}
                onChange={(e) => setFilterDept(e.target.value)}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="all">ทุกสังกัด / แผนก</option>
                {departments.map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={filterLevel}
                onChange={(e) => setFilterLevel(e.target.value)}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="all">ทุกระดับตำแหน่ง</option>
                <option value="C Level">C Level</option>
                <option value="Executive">Executive</option>
                <option value="Senior">Senior</option>
                <option value="Middle">Middle</option>
                <option value="Junior">Junior</option>
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                <option value="all">ทุกสถานะ (บรรจุ/ทดลองงาน)</option>
                <option value="active">บรรจุแล้ว (Active)</option>
                <option value="probation">ทดลองงาน (Probation)</option>
                <option value="pending_start">รอเริ่มงาน</option>
                <option value="resigned">พ้นสภาพ</option>
              </select>
            </div>

            {/* Directory Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="py-2.5 pr-3">รหัส</th>
                    <th className="py-2.5 pr-3">ชื่อ - นามสกุล</th>
                    <th className="py-2.5 pr-3">ระดับ</th>
                    <th className="py-2.5 pr-3">สังกัด / บริษัท</th>
                    <th className="py-2.5 pr-3">ทักษะ & การศึกษา</th>
                    <th className="py-2.5">กะงาน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-orange-50/30">
                      <td className="py-3 pr-3 font-mono font-bold text-slate-700">{emp.emp_code}</td>
                      <td className="py-3 pr-3">
                        <div className="font-bold text-slate-900 leading-tight">
                          <EmployeeNameDisplay employee={emp} />
                        </div>
                        <div className="text-[11px] text-slate-500">{emp.position}</div>
                      </td>
                      <td className="py-3 pr-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10px]">
                          {emp.emp_level || "Middle"}
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-700">{emp.company_name || "HQ"}</div>
                        <div className="text-[11px] text-slate-500">{emp.department_name}</div>
                      </td>
                      <td className="py-3 pr-3 max-w-[200px]">
                        <div className="truncate font-medium text-indigo-700">{emp.skills || "-"}</div>
                        <div className="truncate text-[10px] text-slate-400">{emp.education || "-"}</div>
                      </td>
                      <td className="py-3 text-[11px] font-semibold text-slate-600">
                        {emp.shift_name || "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Visual Org Chart */}
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Network className="w-5 h-5 text-indigo-600" /> แผนภูมิโครงสร้างองค์กร (Org Chart)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {departments.map((d) => {
                const members = employees.filter((e) => e.department_id === d.id);
                return (
                  <div key={d.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 shadow-sm">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="font-extrabold text-xs text-slate-800">{d.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                        {members.length} คน
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {members.map((m) => (
                        <div key={m.id} className="flex items-center gap-2 text-xs">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: m.avatar_color }}
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-slate-700 leading-tight">
                              <EmployeeNameDisplay employee={m} />
                            </p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {m.position} • {m.role.toUpperCase()}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. Shift & Roster Visual Matrix */}
      {subTab === "roster" && (
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-orange-500" /> ตารางกะการทำงานแบบภาพ (Visual Shift Roster)
              </h3>
              <p className="text-xs text-slate-500">
                เลือกกะด้านขวา แล้วคลิกที่ช่องตารางวันของพนักงานเพื่อกำหนด/เปลี่ยนกะทันที
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">กะที่เลือกวาง:</span>
              <select
                value={selectedRosterShiftId}
                onChange={(e) => setSelectedRosterShiftId(Number(e.target.value))}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} ({s.start_time}-{s.end_time})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 text-left">พนักงาน</th>
                  {weekDays.map((d) => (
                    <th key={d} className="py-2 px-1.5 text-center font-bold">
                      {d.slice(5)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td className="py-2.5 pr-4 font-bold text-slate-800 whitespace-nowrap">
                      <EmployeeNameDisplay employee={emp} />
                    </td>
                    {weekDays.map((day) => {
                      const assigned = shiftRosters.find(
                        (r) => r.employee_id === emp.id && String(r.roster_date).slice(0, 10) === day
                      );
                      const bgColor = assigned?.shift_color || "#6366f1";
                      const label = assigned ? assigned.shift_code?.replace("SHIFT-", "").slice(0, 4) : "S1";
                      return (
                        <td key={day} className="p-1 text-center">
                          <motion.button
                            whileTap={{ scale: 0.92 }}
                            onClick={() =>
                              callEnterprise(
                                "upsert_roster",
                                { employeeId: emp.id, rosterDate: day, shiftId: selectedRosterShiftId },
                                `อัปเดตกะวันที่ ${day} ให้ ${emp.full_name}`
                              )
                            }
                            style={{ backgroundColor: assigned ? bgColor : "#e2e8f0" }}
                            className={`w-full min-w-[54px] py-2 rounded-xl font-extrabold text-[11px] shadow-sm transition-all ${
                              assigned ? "text-white" : "text-slate-600 hover:bg-slate-300"
                            }`}
                          >
                            {label}
                          </motion.button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2.5 Business Units (Job Master & Time Frame) */}
      {subTab === "business_units" && (
        <OrganizationModulesPanel
          activeModule="bu"
          currentEmployee={currentEmployee}
          employees={employees}
          departments={departments}
          shifts={shifts}
          onNotify={onNotify}
          onRefresh={onRefresh}
        />
      )}

      {/* 2.6 Org & Position Restructuring + HR Actions */}
      {subTab === "restructure" && (
        <div className="space-y-6">
          <OrganizationModulesPanel
            activeModule="restructure"
            currentEmployee={currentEmployee}
            employees={employees}
            departments={departments}
            shifts={shifts}
            onNotify={onNotify}
            onRefresh={onRefresh}
          />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await callEnterprise(
                "create_hr_action",
                { ...actionForm, actorName: currentEmployee.full_name },
                "บันทึกการดำเนินการพนักงาน & Audit Log แล้ว"
              );
            }}
            className="glass-card rounded-3xl p-6 space-y-3"
          >
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600" /> บันทึกประวัติปรับตำแหน่ง / โอนย้าย / ปรับเงินเดือน ({hrActions.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <select
                value={actionForm.employeeId}
                onChange={(e) => setActionForm({ ...actionForm, employeeId: e.target.value })}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name}
                  </option>
                ))}
              </select>
              <select
                value={actionForm.actionType}
                onChange={(e) => setActionForm({ ...actionForm, actionType: e.target.value })}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="promotion">เลื่อนตำแหน่ง</option>
                <option value="transfer">โอนย้ายแผนก</option>
                <option value="salary_adjust">ปรับเงินเดือน</option>
                <option value="status_change">เปลี่ยนสถานะการทำงาน</option>
              </select>
              <input
                placeholder="ข้อมูลเดิม"
                value={actionForm.oldValue}
                onChange={(e) => setActionForm({ ...actionForm, oldValue: e.target.value })}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="ข้อมูลใหม่"
                value={actionForm.newValue}
                onChange={(e) => setActionForm({ ...actionForm, newValue: e.target.value })}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
              />
            </div>
            <button type="submit" className="rounded-2xl bg-indigo-600 text-white px-6 py-2.5 text-xs font-bold">
              บันทึกประวัติการดำเนินการ
            </button>
          </form>
        </div>
      )}

      {/* 2.7 Onboarding Courses & Mobile Quiz */}
      {subTab === "onboarding" && (
        <OrganizationModulesPanel
          activeModule="onboarding"
          currentEmployee={currentEmployee}
          employees={employees}
          departments={departments}
          shifts={shifts}
          onNotify={onNotify}
          onRefresh={onRefresh}
        />
      )}

      {/* 3A. Announcements (Separated from Operations) */}
      {(subTab === "announcements" || subTab === "operations") && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await callEnterprise(
                "create_announcement",
                { ...announceForm, createdBy: currentEmployee.full_name },
                "เผยแพร่ประกาศองค์กรเรียบร้อย"
              );
              if (ok) setAnnounceForm({ title: "", content: "", isPopup: true });
            }}
            className="lg:col-span-5 glass-card rounded-3xl p-6 space-y-3"
          >
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-orange-500" /> สร้างประกาศองค์กร (Pop-up & News Feed)
            </h3>
            <input
              required
              placeholder="หัวข้อประกาศ..."
              value={announceForm.title}
              onChange={(e) => setAnnounceForm({ ...announceForm, title: e.target.value })}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <textarea
              required
              rows={3}
              placeholder="รายละเอียดประกาศ..."
              value={announceForm.content}
              onChange={(e) => setAnnounceForm({ ...announceForm, content: e.target.value })}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={announceForm.isPopup}
                onChange={(e) => setAnnounceForm({ ...announceForm, isPopup: e.target.checked })}
              />
              แสดงเป็น Pop-up แจ้งเตือนทันทีเมื่อเปิดแอป
            </label>
            <button type="submit" className="w-full rounded-2xl bg-orange-500 text-white py-2.5 text-xs font-bold">
              เผยแพร่ประกาศ
            </button>
          </form>

          <div className="lg:col-span-7 glass-card rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-800 text-sm">
              ประกาศองค์กรที่เผยแพร่แล้ว ({announcements.length})
            </h3>
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
              {announcements.map((a) => (
                <div key={a.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-extrabold text-slate-900 text-sm">{a.title}</p>
                    {a.is_popup && (
                      <span className="rounded-full bg-orange-100 text-orange-700 px-2.5 py-0.5 text-[10px] font-bold">
                        Pop-up
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{a.content}</p>
                  <p className="text-[10px] text-slate-400">
                    โดย {a.created_by} • {formatThaiDate(a.created_at)}
                  </p>
                </div>
              ))}
              {announcements.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-8">ยังไม่มีประกาศองค์กร</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3B. Warning Letters & Document Expiry (Separated from Operations) */}
      {subTab === "warnings_docs" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await callEnterprise("create_warning", warnForm, "ออกจดหมายเตือนและแจ้งเตือนแล้ว");
              if (ok) setWarnForm({ ...warnForm, subject: "", correctiveAction: "" });
            }}
            className="glass-card rounded-3xl p-6 space-y-3"
          >
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-500" /> ออกจดหมายเตือน (Warning Letter)
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={warnForm.employeeId}
                onChange={(e) => setWarnForm({ ...warnForm, employeeId: e.target.value })}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name}
                  </option>
                ))}
              </select>
              <select
                value={warnForm.severity}
                onChange={(e) => setWarnForm({ ...warnForm, severity: e.target.value })}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="verbal">ตักเตือนด้วยวาจา</option>
                <option value="written_1">ใบเตือนครั้งที่ 1</option>
                <option value="written_2">ใบเตือนครั้งที่ 2</option>
                <option value="final">ใบเตือนครั้งสุดท้าย</option>
              </select>
            </div>
            <input
              required
              placeholder="หัวข้อความผิด / เหตุการณ์"
              value={warnForm.subject}
              onChange={(e) => setWarnForm({ ...warnForm, subject: e.target.value })}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              placeholder="มาตรการแก้ไข / บทลงโทษ"
              value={warnForm.correctiveAction}
              onChange={(e) => setWarnForm({ ...warnForm, correctiveAction: e.target.value })}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <button type="submit" className="w-full rounded-2xl bg-rose-600 text-white py-2.5 text-xs font-bold">
              บันทึกจดหมายเตือน ({warningLetters.length} ฉบับในระบบ)
            </button>
          </form>

          <div className="glass-card rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-800 text-sm">
              ติดตามเอกสารพนักงานใกล้หมดอายุ ({employeeDocuments.length}) & ประวัติใบเตือน ({warningLetters.length})
            </h3>
            <div className="space-y-1.5 max-h-72 overflow-y-auto text-xs">
              {employeeDocuments.map((doc) => (
                <div key={doc.id} className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-100">
                  <span>
                    <strong>{doc.employee_name}</strong>: {doc.doc_name}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      doc.status === "expired"
                        ? "bg-rose-100 text-rose-700"
                        : doc.status === "expiring"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    {doc.expiry_date ? formatThaiDate(doc.expiry_date) : "ไม่หมดอายุ"}
                  </span>
                </div>
              ))}
              {warningLetters.slice(0, 10).map((w) => (
                <div key={w.id} className="p-2.5 rounded-xl bg-rose-50/60 border border-rose-100 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-800">{w.employee_name || `#${w.employee_id}`} • {w.subject}</p>
                    <p className="text-[11px] text-slate-500">{w.corrective_action || "-"}</p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 shrink-0">
                    {w.severity}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3C. Employee Loans & Audit Logs (Separated from Operations) */}
      {subTab === "loans" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <h3 className="font-bold text-slate-800 text-sm">
              บันทึกเงินกู้พนักงานหักเงินเดือน ({employeeLoans.length} รายการ)
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await callEnterprise("create_loan", loanForm, "เพิ่มรายการเงินกู้หักเงินเดือนแล้ว");
              }}
              className="space-y-2.5"
            >
              <select
                value={loanForm.employeeId}
                onChange={(e) => setLoanForm({ ...loanForm, employeeId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.emp_code})
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="ยอดกู้ (บาท)"
                  value={loanForm.principalAmount}
                  onChange={(e) => setLoanForm({ ...loanForm, principalAmount: e.target.value })}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  placeholder="ผ่อนต่อเดือน (บาท)"
                  value={loanForm.monthlyInstallment}
                  onChange={(e) => setLoanForm({ ...loanForm, monthlyInstallment: e.target.value })}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <button type="submit" className="w-full rounded-xl bg-emerald-600 text-white py-2.5 text-xs font-bold">
                + บันทึกเงินกู้หักเงินเดือน
              </button>
            </form>
            <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
              {employeeLoans.map((ln) => (
                <div key={ln.id} className="p-3 rounded-2xl bg-white border border-slate-100 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-800">{ln.employee_name || `พนักงาน #${ln.employee_id}`}</p>
                    <p className="text-[11px] text-slate-500">
                      หักเดือนละ {Number(ln.monthly_installment || 0).toLocaleString()} ฿ • คงเหลือ {Number(ln.remaining_balance || 0).toLocaleString()} ฿
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px]">
                    {ln.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-800 text-sm">ประวัติตรวจสอบระบบ (Audit Log)</h3>
            <div className="space-y-1.5 max-h-80 overflow-y-auto text-xs">
              {auditLogs.map((al) => (
                <div key={al.id} className="p-2.5 rounded-xl bg-white border border-slate-100 text-[11px] text-slate-600">
                  <strong className="text-slate-900">{al.actor_name}</strong> • {al.action} ({al.new_data})
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="text-center text-slate-400 py-8">ยังไม่มีรายการ Audit Log</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3.5 Probation System, Alerts, Custom Templates & Warning Letters */}
      {subTab === "probation" && (
        <div className="space-y-6">
          {/* Probation Alerts Banner */}
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <BellRing className="w-5 h-5 text-amber-500" />
                ระบบแจ้งเตือน & ติดตามพนักงานทดลองงาน ({probationEmployees.length} คน)
              </h3>
              <span className="text-xs text-slate-500">แจ้งเตือนอัตโนมัติเมื่อใกล้ครบกำหนดประเมิน (≤ 15 วัน)</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {probationEmployees.map((emp) => {
                const end = emp.probation_end_date ? new Date(emp.probation_end_date) : null;
                const daysLeft = end ? Math.ceil((end.getTime() - Date.now()) / 86400000) : null;
                const isUrgent = daysLeft !== null && daysLeft <= 15;
                return (
                  <div
                    key={emp.id}
                    className={`rounded-2xl border p-4 space-y-2 ${
                      isUrgent ? "bg-amber-50/80 border-amber-300" : "bg-white border-slate-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-slate-800">{emp.full_name}</p>
                        <p className="text-xs text-slate-500">
                          {emp.emp_code} • {emp.position}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isUrgent ? "bg-rose-100 text-rose-700" : "bg-indigo-100 text-indigo-700"
                        }`}
                      >
                        {daysLeft === null
                          ? "กำลังทดลองงาน"
                          : daysLeft <= 0
                          ? `เลยกำหนด ${Math.abs(daysLeft)} วัน!`
                          : `เหลือ ${daysLeft} วัน`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      ครบกำหนด: {emp.probation_end_date ? formatThaiDate(emp.probation_end_date) : "-"} • สถานะ:{" "}
                      <strong>{emp.probation_status || "in_probation"}</strong>
                    </p>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setProbEvalForm((p) => ({ ...p, employeeId: String(emp.id) }))}
                        className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white py-1.5 text-xs font-bold"
                      >
                        ประเมินผล
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWarnForm((p) => ({
                            ...p,
                            employeeId: String(emp.id),
                            subject: "แจ้งเตือนผลการปฏิบัติงานช่วงทดลองงาน",
                          }));
                          setSubTab("warnings_docs");
                        }}
                        className="rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 px-3 py-1.5 text-xs font-bold"
                      >
                        ออกใบเตือน
                      </button>
                    </div>
                  </div>
                );
              })}
              {probationEmployees.length === 0 && (
                <p className="col-span-full text-sm text-slate-400 text-center py-4">
                  ไม่มีพนักงานที่อยู่ในช่วงทดลองงาน
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Evaluate Probation Form */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await callEnterprise(
                  "submit_probation_eval",
                  {
                    employeeId: probEvalForm.employeeId,
                    templateId: selectedTemplate?.id || null,
                    templateName: selectedTemplate?.name || "แบบประเมินทดลองงาน",
                    evaluatorId: currentEmployee.id,
                    evaluatorName: currentEmployee.full_name,
                    scores: probEvalForm.scores,
                    totalScore: computedProbScore,
                    outcome: probEvalForm.outcome,
                    extendDays: probEvalForm.extendDays,
                    feedback: probEvalForm.feedback,
                  },
                  "บันทึกผลประเมินทดลองงาน & ส่งแจ้งเตือนผ่าน/ไม่ผ่านเรียบร้อย"
                );
              }}
              className="lg:col-span-7 glass-card rounded-3xl p-6 space-y-4"
            >
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-indigo-600" />
                ประเมินผลทดลองงาน & แจ้งผลผ่าน / ไม่ผ่าน
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={probEvalForm.employeeId}
                  onChange={(e) => setProbEvalForm({ ...probEvalForm, employeeId: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.full_name} ({e.employment_status || "active"})
                    </option>
                  ))}
                </select>
                <select
                  value={probEvalForm.templateId}
                  onChange={(e) => setProbEvalForm({ ...probEvalForm, templateId: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {evaluationTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} (เกณฑ์ผ่าน {t.passing_score}%)
                    </option>
                  ))}
                </select>
              </div>

              {selectedTemplate && (
                <div className="space-y-2.5 rounded-2xl bg-slate-50 border border-slate-200 p-4">
                  <p className="text-xs font-bold text-slate-700">หัวข้อการประเมิน (0 - 100 คะแนน)</p>
                  {selectedTemplate.criteria.map((c) => (
                    <div key={c.key} className="flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-700 flex-1">
                        {c.label} <strong className="text-indigo-600">({c.weight}%)</strong>
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={probEvalForm.scores[c.key] ?? 80}
                        onChange={(e) =>
                          setProbEvalForm((prev) => ({
                            ...prev,
                            scores: { ...prev.scores, [c.key]: Number(e.target.value) },
                          }))
                        }
                        className="w-20 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-center"
                      />
                    </div>
                  ))}
                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-600">
                      คะแนนรวมถ่วงน้ำหนัก (เกณฑ์ผ่าน {selectedTemplate.passing_score}%):
                    </span>
                    <span
                      className={`text-base font-extrabold ${
                        computedProbScore >= Number(selectedTemplate.passing_score)
                          ? "text-emerald-600"
                          : "text-rose-600"
                      }`}
                    >
                      {computedProbScore}%
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={probEvalForm.outcome}
                  onChange={(e) =>
                    setProbEvalForm({
                      ...probEvalForm,
                      outcome: e.target.value as "passed" | "extended" | "failed",
                    })
                  }
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
                >
                  <option value="passed">✅ ผ่านการทดลองงาน (ปรับเป็นพนักงานประจำ)</option>
                  <option value="extended">⏳ ขยายเวลาทดลองงาน</option>
                  <option value="failed">❌ ไม่ผ่านการทดลองงาน</option>
                </select>
                {probEvalForm.outcome === "extended" && (
                  <input
                    type="number"
                    placeholder="ขยายเวลา (วัน)"
                    value={probEvalForm.extendDays}
                    onChange={(e) => setProbEvalForm({ ...probEvalForm, extendDays: e.target.value })}
                    className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                )}
              </div>

              <textarea
                rows={2}
                placeholder="ความเห็นเพิ่มเติม / ข้อเสนอแนะในการปรับปรุง..."
                value={probEvalForm.feedback}
                onChange={(e) => setProbEvalForm({ ...probEvalForm, feedback: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />

              <button
                type="submit"
                className="w-full rounded-2xl bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-2.5 text-sm font-bold shadow"
              >
                บันทึกผลประเมิน & แจ้งเตือนพนักงาน
              </button>
            </form>

            {/* Custom Evaluation Template Builder */}
            <div className="lg:col-span-5 space-y-6">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await callEnterprise(
                    "upsert_eval_template",
                    tplForm,
                    `สร้างแบบประเมิน "${tplForm.name}" เรียบร้อย`
                  );
                  if (ok) setTplForm({ ...tplForm, name: "" });
                }}
                className="glass-card rounded-3xl p-6 space-y-3"
              >
                <h3 className="font-bold text-slate-800 text-sm">
                  + สร้างรูปแบบการประเมินใหม่ (Custom Form)
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    required
                    placeholder="ชื่อแบบประเมิน"
                    value={tplForm.name}
                    onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                    className="col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="เกณฑ์ผ่าน (%)"
                    value={tplForm.passingScore}
                    onChange={(e) => setTplForm({ ...tplForm, passingScore: e.target.value })}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  {tplForm.criteria.map((c, idx) => (
                    <div key={c.key} className="grid grid-cols-12 gap-1.5 items-center">
                      <input
                        value={c.label}
                        onChange={(e) =>
                          setTplForm((prev) => ({
                            ...prev,
                            criteria: prev.criteria.map((it, i) =>
                              i === idx ? { ...it, label: e.target.value } : it
                            ),
                          }))
                        }
                        placeholder="หัวข้อประเมิน"
                        className="col-span-8 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        value={c.weight}
                        onChange={(e) =>
                          setTplForm((prev) => ({
                            ...prev,
                            criteria: prev.criteria.map((it, i) =>
                              i === idx ? { ...it, weight: Number(e.target.value) } : it
                            ),
                          }))
                        }
                        className="col-span-3 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs text-center"
                      />
                      <span className="col-span-1 text-[10px] text-slate-500">%</span>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setTplForm((prev) => ({
                        ...prev,
                        criteria: [
                          ...prev.criteria,
                          {
                            key: `c${prev.criteria.length + 1}`,
                            label: "หัวข้อใหม่",
                            weight: 20,
                            max_score: 100,
                          },
                        ],
                      }))
                    }
                    className="text-xs font-bold text-indigo-600 hover:underline"
                  >
                    + เพิ่มหัวข้อประเมิน
                  </button>
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 text-white py-2 text-xs font-bold"
                >
                  บันทึกรูปแบบการประเมิน
                </button>
              </form>

              {/* Evaluation History */}
              <div className="glass-card rounded-3xl p-6 space-y-2.5">
                <h3 className="font-bold text-slate-800 text-sm">ประวัติผลประเมินทดลองงานล่าสุด</h3>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {probationEvaluations.map((pe) => (
                    <div key={pe.id} className="p-3 rounded-2xl bg-white border border-slate-100 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">{pe.employee_name}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            pe.outcome === "passed"
                              ? "bg-emerald-100 text-emerald-700"
                              : pe.outcome === "extended"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {pe.outcome === "passed" ? "ผ่าน" : pe.outcome === "extended" ? "ขยายเวลา" : "ไม่ผ่าน"} ({pe.total_score}%)
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {pe.template_name} • โดย {pe.evaluator_name}
                      </p>
                      {pe.outcome !== "passed" && (
                        <button
                          type="button"
                          onClick={() => {
                            setWarnForm((p) => ({
                              ...p,
                              employeeId: String(pe.employee_id),
                              subject: `ใบเตือนผลการประเมินทดลองงาน (${pe.total_score}%)`,
                            }));
                            setSubTab("warnings_docs");
                          }}
                          className="text-[11px] font-bold text-rose-600 hover:underline"
                        >
                          → ออกใบเตือนพนักงานคนนี้
                        </button>
                      )}
                    </div>
                  ))}
                  {probationEvaluations.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-4">ยังไม่มีประวัติการประเมินทดลองงาน</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <OrganizationModulesPanel
            activeModule="probation"
            currentEmployee={currentEmployee}
            employees={employees}
            departments={departments}
            shifts={shifts}
            onNotify={onNotify}
            onRefresh={onRefresh}
          />
        </div>
      )}

      {/* 4A. Performance — KPI Evaluation */}
      {(subTab === "kpi" || subTab === "performance") && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await callEnterprise("upsert_kpi", kpiForm, "บันทึกผลประเมิน KPI แล้ว");
              if (ok) setKpiForm({ ...kpiForm, kpiTitle: "" });
            }}
            className="lg:col-span-5 glass-card rounded-3xl p-6 space-y-3"
          >
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" /> ประเมินตัวชี้วัดผลงาน (KPI)
            </h3>
            <select
              value={kpiForm.employeeId}
              onChange={(e) => setKpiForm({ ...kpiForm, employeeId: e.target.value })}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="ตัวชี้วัด KPI หลัก"
              value={kpiForm.kpiTitle}
              onChange={(e) => setKpiForm({ ...kpiForm, kpiTitle: e.target.value })}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                placeholder="คะแนน KPI (%)"
                value={kpiForm.actualScore}
                onChange={(e) => setKpiForm({ ...kpiForm, actualScore: e.target.value })}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                type="number"
                step="0.1"
                placeholder="Competency (เต็ม 5)"
                value={kpiForm.competencyScore}
                onChange={(e) => setKpiForm({ ...kpiForm, competencyScore: e.target.value })}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
            <button type="submit" className="w-full rounded-2xl bg-amber-500 text-white py-2.5 text-xs font-bold">
              บันทึกผลประเมิน KPI
            </button>
          </form>

          <div className="lg:col-span-7 glass-card rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-800">ผลการประเมิน KPI ทั้งองค์กร ({kpiEvaluations.length})</h3>
            <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
              {kpiEvaluations.map((k) => (
                <div key={k.id} className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-800">
                      {k.employee_name} • {k.period}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-extrabold">
                      KPI {k.actual_score}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 font-semibold">{k.kpi_title}</p>
                </div>
              ))}
              {kpiEvaluations.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">ยังไม่มีรายการประเมิน KPI</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4B. Competency & IDP (Individual Development Plan) */}
      {subTab === "competency_idp" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await callEnterprise(
                "upsert_kpi",
                {
                  ...kpiForm,
                  kpiTitle: kpiForm.kpiTitle || "ประเมินสมรรถนะ & แผนพัฒนา IDP",
                },
                "บันทึกผลประเมิน Competency & แผนพัฒนา IDP แล้ว"
              );
              if (ok) setKpiForm({ ...kpiForm, idpGoal: "" });
            }}
            className="lg:col-span-5 glass-card rounded-3xl p-6 space-y-3"
          >
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-600" /> ประเมินสมรรถนะ (Competency) & แผนพัฒนา (IDP)
            </h3>
            <select
              value={kpiForm.employeeId}
              onChange={(e) => setKpiForm({ ...kpiForm, employeeId: e.target.value })}
              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name}
                </option>
              ))}
            </select>
            <div>
              <label className="text-[11px] font-bold text-slate-600">คะแนน Competency (เต็ม 5.0)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="5"
                value={kpiForm.competencyScore}
                onChange={(e) => setKpiForm({ ...kpiForm, competencyScore: e.target.value })}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-600">แผนพัฒนารายบุคคล (IDP Goal)</label>
              <textarea
                required
                rows={3}
                placeholder="เช่น อบรม Leadership, พัฒนาทักษะ Data Analysis..."
                value={kpiForm.idpGoal}
                onChange={(e) => setKpiForm({ ...kpiForm, idpGoal: e.target.value })}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
            <button type="submit" className="w-full rounded-2xl bg-indigo-600 text-white py-2.5 text-xs font-bold">
              บันทึก Competency & IDP
            </button>
          </form>

          <div className="lg:col-span-7 glass-card rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-800">ติดตามสมรรถนะ & แผนพัฒนาบุคคล (IDP)</h3>
            <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
              {kpiEvaluations.map((k) => (
                <div key={k.id} className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-800">
                      {k.employee_name} • {k.period}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-extrabold">
                      Competency {k.competency_score}/5
                    </span>
                  </div>
                  <p className="text-xs text-indigo-700 font-semibold">IDP: {k.idp_goal || "-"}</p>
                  <p className="text-[11px] text-slate-500">เชื่อมโยง KPI: {k.kpi_title}</p>
                </div>
              ))}
              {kpiEvaluations.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">ยังไม่มีรายการ Competency & IDP</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. Recruitment ATS & AI Screening (Pure Recruitment Only) */}
      {subTab === "recruitment" && (
        <div className="space-y-6">
          <HrRecruitmentTab
            departments={departments}
            onNotify={onNotify}
            onRefreshBootstrap={onRefresh}
          />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await callEnterprise("create_job", jobForm, "สร้างประกาศรับสมัครงานแล้ว");
                if (ok) setJobForm({ ...jobForm, title: "" });
              }}
              className="glass-card rounded-3xl p-6 space-y-3"
            >
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-indigo-600" /> เปิดประกาศรับสมัครงาน
              </h3>
              <input
                required
                placeholder="ชื่อตำแหน่งงาน"
                value={jobForm.title}
                onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                placeholder="ช่วงเงินเดือน"
                value={jobForm.salaryRange}
                onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button type="submit" className="w-full rounded-2xl bg-indigo-600 text-white py-2 text-xs font-bold">
                + โพสต์ตำแหน่งงาน
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await callEnterprise("create_applicant", appForm, "เพิ่มผู้สมัครและคำนวณ AI Match Score แล้ว");
                if (ok) setAppForm({ ...appForm, fullName: "", email: "" });
              }}
              className="glass-card rounded-3xl p-6 space-y-3"
            >
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-pink-500" /> เพิ่มผู้สมัคร (AI คัดกรองอัตโนมัติ)
              </h3>
              <select
                value={appForm.jobId}
                onChange={(e) => setAppForm({ ...appForm, jobId: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                {jobPostings.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="ชื่อ-นามสกุลผู้สมัคร"
                value={appForm.fullName}
                onChange={(e) => setAppForm({ ...appForm, fullName: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                required
                type="email"
                placeholder="อีเมล"
                value={appForm.email}
                onChange={(e) => setAppForm({ ...appForm, email: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                placeholder="ทักษะ (คั่นด้วย ,)"
                value={appForm.skills}
                onChange={(e) => setAppForm({ ...appForm, skills: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button type="submit" className="w-full rounded-2xl bg-pink-600 text-white py-2 text-xs font-bold">
                ส่งใบสมัคร & วิเคราะห์ AI Score
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 glass-card rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-800">ฐานข้อมูลผู้สมัคร & AI Screening ({jobApplicants.length})</h3>
            <div className="space-y-2.5">
              {jobApplicants.map((ap) => (
                <div key={ap.id} className="p-4 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-slate-800">{ap.full_name}</p>
                      <p className="text-[11px] text-slate-500">
                        {ap.job_title} • {ap.email} • ประสบการณ์ {ap.experience_years} ปี
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-gradient-to-r from-indigo-600 to-pink-500 text-white text-xs font-extrabold">
                      AI Match {ap.ai_match_score}%
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 font-bold text-slate-700">
                      สถานะ: {ap.stage}
                    </span>
                    {ap.stage !== "hired" && (
                      <>
                        <button
                          onClick={() =>
                            callEnterprise(
                              "update_applicant_stage",
                              { id: ap.id, stage: "interview", interviewDate: "2026-12-15 10:00" },
                              "นัดสัมภาษณ์ผู้สมัครเรียบร้อย"
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 font-bold"
                        >
                          นัดสัมภาษณ์
                        </button>
                        <button
                          onClick={() =>
                            callEnterprise(
                              "convert_applicant_to_employee",
                              { applicantId: ap.id },
                              "แปลงผู้สมัครเป็นพนักงานใหม่ (Onboarding) สำเร็จ!"
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                        >
                          <UserPlus className="w-3.5 h-3.5" /> รับเข้าทำงาน (สร้างประวัติอัตโนมัติ)
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
