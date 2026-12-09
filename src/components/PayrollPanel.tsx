"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ModalPortal } from "./ModalPortal";
import { LoadingSpinner } from "./LoadingSpinner";
import {
  Calculator,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Settings,
  Users,
  Building2,
  Printer,
  Clock,
} from "lucide-react";
import {
  AllowanceRule,
  AttendanceLog,
  Company,
  Employee,
  PayrollRecord,
  PayrollSettings,
} from "@/types/hr";
import { formatCurrency } from "@/lib/utils";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";

interface Props {
  employees: Employee[];
  companies?: Company[];
  payrollSettings: PayrollSettings | null;
  payrollRecords: PayrollRecord[];
  attendanceLogs: AttendanceLog[];
  allowanceRules?: AllowanceRule[];
  externalSubTab?: string;
  onSubTabChange?: (sub: string) => void;
  onOpenCompanySettings?: () => void;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
}

type PayrollMainTab = "dashboard" | "individual" | "organization" | "closing" | "settings";
type OrgSubStep = "list" | "audit" | "summary";

interface SummaryTotals {
  gross: number;
  sso: number;
  tax: number;
  net: number;
}

export function PayrollPanel({
  employees,
  companies = [],
  externalSubTab,
  onSubTabChange,
  onOpenCompanySettings,
  onNotify,
  onRefresh,
}: Props) {
  const [periodMonth, setPeriodMonth] = useState("2026-10");
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [internalMainTab, setInternalMainTab] = useState<PayrollMainTab>("dashboard");
  const mainTab = (externalSubTab as PayrollMainTab) || internalMainTab;
  const handleMainTabChange = (next: PayrollMainTab) => {
    setInternalMainTab(next);
    onSubTabChange?.(next);
  };
  const [orgStep, setOrgStep] = useState<OrgSubStep>("list");

  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);

  const [company, setCompany] = useState<Record<string, unknown>>({});
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [period, setPeriod] = useState<Record<string, unknown>>({});
  const [anomalies, setAnomalies] = useState<Record<string, unknown>[]>([]);
  const [records, setRecords] = useState<Record<string, unknown>[]>([]);
  const [correctionRequests, setCorrectionRequests] = useState<Record<string, unknown>[]>([]);
  const [editHistory, setEditHistory] = useState<Record<string, unknown>[]>([]);

  // Audit filter toggles
  const [filterMissingPair, setFilterMissingPair] = useState(true);
  const [filterAbsent, setFilterAbsent] = useState(true);
  const [filterHolidayWork, setFilterHolidayWork] = useState(false);
  const [auditPulled, setAuditPulled] = useState(false);

  // HR Time Adjustment Form
  const [adjustForm, setAdjustForm] = useState({
    employeeId: employees[0]?.id ? String(employees[0].id) : "",
    workDate: new Date().toISOString().slice(0, 10),
    checkInTime: "08:30",
    checkOutTime: "17:30",
    reason: "",
  });

  // Closing dates
  const [payDate, setPayDate] = useState("2026-10-31");
  const [taxPayDate, setTaxPayDate] = useState("2026-11-07");

  // Individual calculation selection
  const [selectedIndividualId, setSelectedIndividualId] = useState<number | null>(
    employees[0]?.id ? Number(employees[0].id) : null
  );

  // Printable 50 Tawi / PND1 modal
  const [previewDocTitle, setPreviewDocTitle] = useState<string | null>(null);
  const [previewDocContent, setPreviewDocContent] = useState<string>("");

  const loadSuiteData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/payroll-suite?periodMonth=${periodMonth}`, { cache: "no-store" });
      const data = await res.json();
      if (data.ok) {
        setCompany(data.company || {});
        setSettings(data.settings || {});
        setPeriod(data.period || {});
        setAnomalies(data.anomalies || []);
        setRecords(data.payrollRecords || []);
        setCorrectionRequests(data.correctionRequests || []);
        setEditHistory(data.editHistory || []);
        if (data.period?.pay_date) setPayDate(String(data.period.pay_date).slice(0, 10));
        if (data.period?.tax_pay_date) setTaxPayDate(String(data.period.tax_pay_date).slice(0, 10));
      }
    } finally {
      setLoading(false);
    }
  }, [periodMonth]);

  useEffect(() => {
    loadSuiteData();
  }, [loadSuiteData]);

  const isClosed = String(period.status) === "closed";
  const isCalculated = records.length > 0;

  const handleCalculateAll = async (targetIds: number[] = []) => {
    setCalculating(true);
    try {
      const res = await fetch("/api/payroll-suite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "calculate_payroll",
          periodMonth,
          employeeIds: targetIds,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        onNotify(
          "คำนวณเงินเดือน ภาษี และประกันสังคมสำเร็จ ✓",
          `ประมวลผลงวด ${periodMonth} เรียบร้อยแล้ว กรุณาตรวจสอบและกดปิดงวดบัญชี`,
          "success"
        );
        setOrgStep("summary");
        await loadSuiteData();
        await onRefresh();
      } else {
        onNotify("ไม่สามารถคำนวณได้", data.error || "เกิดข้อผิดพลาด", "error");
      }
    } finally {
      setCalculating(false);
    }
  };

  const handleResetCalculation = async () => {
    const res = await fetch("/api/payroll-suite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_payroll", periodMonth }),
    });
    if (res.ok) {
      onNotify("รีเซ็ตผลการคำนวณแล้ว", `ล้างข้อมูลการคำนวณงวด ${periodMonth} เรียบร้อย`, "info");
      await loadSuiteData();
    }
  };

  const handleClosePeriod = async () => {
    const res = await fetch("/api/payroll-suite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "close_period",
        periodMonth,
        payDate,
        taxPayDate,
        closedBy: "HR Admin",
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify(
        "ปิดงวดบัญชีสำเร็จ 🔒",
        "ปลดล็อกให้ดาวน์โหลดสลิปเงินเดือน รายงาน ภ.ง.ด.1 และประกันสังคมเรียบร้อยแล้ว",
        "success"
      );
      await loadSuiteData();
      await onRefresh();
    } else {
      onNotify("ยังไม่สามารถปิดงวดได้", data.error || "ต้องคำนวณเงินเดือนก่อน", "warning");
    }
  };

  const handleSaveCompanySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/payroll-suite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_company_and_payroll_settings",
        company,
        settings,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify(
        "บันทึกข้อมูลบริษัท ภาษี & ประกันสังคมสำเร็จ",
        "อัปเดตข้อมูลนิติบุคคล เลขผู้เสียภาษี และการตั้งค่าคำนวณเงินเดือนแล้ว",
        "success"
      );
      await loadSuiteData();
    }
  };

  const handleHrAdjustTime = async (e: React.FormEvent, reqId?: number) => {
    e.preventDefault();
    const res = await fetch("/api/payroll-suite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "hr_adjust_attendance",
        ...adjustForm,
        requestId: reqId,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify("บันทึกปรับปรุงเวลาพร้อมประวัติแล้ว", "อัปเดตเวลาลงงานและเก็บ Audit Log เรียบร้อย", "success");
      setAdjustForm({ ...adjustForm, reason: "" });
      await loadSuiteData();
      await onRefresh();
    }
  };

  const downloadTextFile = (filename: string, content: string, mime = "text/csv;charset=utf-8;") => {
    const blob = new Blob(["\uFEFF" + content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPnd1File = (format: "csv" | "txt") => {
    const taxId = String(company.tax_id || "0105556000000");
    const branch = String(company.branch_code || "00000");
    if (format === "txt") {
      const lines = records.map((r, idx) =>
        [
          idx + 1,
          taxId,
          branch,
          String(r.national_id || "1100000000000"),
          String(r.full_name || ""),
          payDate,
          "40(1)",
          Number(r.base_salary || 0) + Number(r.ot_pay || 0),
          Number(r.tax_deduction || 0),
          "1",
        ].join("|")
      );
      downloadTextFile(`PND1_eFiling_${periodMonth}.txt`, lines.join("\n"), "text/plain;charset=utf-8;");
    } else {
      const header =
        "ลำดับ,เลขผู้เสียภาษีบริษัท,สาขา,เลขบัตรประชาชนผู้มีเงินได้,ชื่อ-นามสกุล,วันที่จ่าย,มาตรา,เงินได้พึงประเมิน,ภาษีหัก ณ ที่จ่าย";
      const rows = records.map((r, idx) =>
        [
          idx + 1,
          `"${taxId}"`,
          `"${branch}"`,
          `"${r.national_id || "-"}"`,
          `"${r.full_name}"`,
          payDate,
          "40(1)",
          Number(r.base_salary || 0) + Number(r.ot_pay || 0),
          Number(r.tax_deduction || 0),
        ].join(",")
      );
      downloadTextFile(`PND1_Report_${periodMonth}.csv`, [header, ...rows].join("\n"));
    }
    onNotify("ส่งออกไฟล์ ภ.ง.ด.1 สำหรับยื่น e-Filing เรียบร้อย", `งวด ${periodMonth}`, "success");
  };

  const exportSsoFile = () => {
    const ssoNo = String(company.sso_account_no || "10-0000000-0");
    const header = "เลขบัญชีนายจ้าง,เลขบัตรประชาชน,ชื่อ-นามสกุล,ค่าจ้างที่นำส่ง,เงินสมทบผู้ประกันตน,เงินสมทบนายจ้าง";
    const rows = records.map((r) =>
      [
        `"${ssoNo}"`,
        `"${r.national_id || "-"}"`,
        `"${r.full_name}"`,
        Number(r.base_salary || 0),
        Number(r.sso_deduction || 0),
        Number(r.sso_deduction || 0),
      ].join(",")
    );
    downloadTextFile(`SSO_1_10_${periodMonth}.csv`, [header, ...rows].join("\n"));
    onNotify("ส่งออกรายงานประกันสังคม (สปส.1-10) เรียบร้อย", `งวด ${periodMonth}`, "success");
  };

  const open50TawiPreview = (rec: Record<string, unknown>) => {
    const annualIncome = (Number(rec.base_salary || 0) + Number(rec.ot_pay || 0)) * 12;
    const annualTax = Number(rec.tax_deduction || 0) * 12;
    const annualSso = Number(rec.sso_deduction || 0) * 12;
    setPreviewDocTitle(`หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) — ${String(rec.full_name || "")}`);
    setPreviewDocContent(
      `ผู้มีหน้าที่หักภาษี ณ ที่จ่าย: ${String(company.name || "บริษัท ตัวอย่าง จำกัด")} (เลขประจำตัวผู้เสียภาษี ${String(
        company.tax_id || "-"
      )} สาขา ${String(company.branch_code || "00000")})\n` +
        `ที่อยู่: ${String(company.address || "-")}\n\n` +
        `ผู้ถูกหักภาษี ณ ที่จ่าย: ${String(rec.full_name || "")} (รหัสพนักงาน ${String(
          rec.emp_code || ""
        )} | เลขประจำตัวประชาชน ${String(rec.national_id || "-")})\n` +
        `ประเภทเงินได้พึงประเมินที่จ่าย: เงินเดือน ค่าจ้าง เบี้ยเลี้ยง โบนัส ตามมาตรา 40(1)\n` +
        `• รวมเงินได้ทั้งปี (ประมาณการ): ${formatCurrency(annualIncome)}\n` +
        `• รวมภาษีที่หักและนำส่งไว้ทั้งปี: ${formatCurrency(annualTax)}\n` +
        `• เงินสมทบกองทุนประกันสังคมสะสมทั้งปี: ${formatCurrency(annualSso)}`
    );
  };

  const filteredAnomalies = useMemo(() => {
    return anomalies.filter((a) => {
      if (filterMissingPair && Number(a.missing_pair_days || 0) > 0) return true;
      if (filterAbsent && Number(a.estimated_absent_days || 0) > 1) return true;
      if (filterHolidayWork && Number(a.holiday_work_days || 0) > 0) return true;
      return false;
    });
  }, [anomalies, filterMissingPair, filterAbsent, filterHolidayWork]);

  const missingPairTotal = useMemo(
    () => anomalies.filter((a) => Number(a.missing_pair_days || 0) > 0).length,
    [anomalies]
  );
  const absentTotal = useMemo(
    () => anomalies.filter((a) => Number(a.estimated_absent_days || 0) > 1).length,
    [anomalies]
  );
  const holidayWorkTotal = useMemo(
    () => anomalies.filter((a) => Number(a.holiday_work_days || 0) > 0).length,
    [anomalies]
  );

  const summaryTotals = useMemo<SummaryTotals>(() => {
    return records.reduce<SummaryTotals>(
      (acc, r) => ({
        gross:
          acc.gross +
          Number(r.base_salary || 0) +
          Number(r.position_allowance || 0) +
          Number(r.ot_pay || 0),
        sso: acc.sso + Number(r.sso_deduction || 0),
        tax: acc.tax + Number(r.tax_deduction || 0),
        net: acc.net + Number(r.net_salary || 0),
      }),
      { gross: 0, sso: 0, tax: 0, net: 0 }
    );
  }, [records]);

  return (
    <div className="font-formal-doc space-y-6 text-xs">
      {/* Compact Payroll Period & Step Bar */}
      <div className="rounded-[1.75rem] bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 p-4 sm:p-5 text-white shadow-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-sky-100 truncate">
              {String(company.name || "บริษัท ตัวอย่าง จำกัด")} • งวด {periodMonth}{" "}
              {isClosed ? (
                <span className="ml-1.5 rounded-full bg-emerald-400/25 px-2 py-0.5 text-emerald-100 font-black">✓ ปิดงวดแล้ว</span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleMainTabChange("closing")}
                  className="ml-1.5 underline font-extrabold text-amber-200 hover:text-white"
                >
                  รอปิดงวดบัญชี
                </button>
              )}
            </p>
            <h2 className="text-lg sm:text-xl font-black mt-0.5">คำนวณเงินเดือน & ปิดงวด</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {companies.length > 0 && (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="rounded-full bg-white/95 text-slate-900 px-3 py-1.5 font-extrabold text-xs shadow"
              >
                <option value="all">ทุกบริษัท / ทุกสาขา</option>
                {companies.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name} {c.branch_name ? `(${c.branch_name})` : ""}
                  </option>
                ))}
              </select>
            )}
            <input
              type="month"
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              className="rounded-full bg-white text-slate-900 px-3.5 py-1.5 font-extrabold text-xs shadow"
            />
          </div>
        </div>

        {/* Compact Sub-Navigation Tabs */}
        <div className="flex items-center gap-1.5 pt-2 border-t border-white/20 overflow-x-auto font-extrabold">
          {[
            { id: "dashboard", label: "1. ภาพรวม" },
            { id: "individual", label: "2. รายบุคคล" },
            { id: "organization", label: "3. ทั้งองค์กร" },
            { id: "closing", label: "4. ปิดงวด / ภ.ง.ด.1" },
            { id: "settings", label: "5. ตั้งค่า" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleMainTabChange(t.id as PayrollMainTab)}
              className={`px-3 py-1.5 rounded-xl border text-[11px] shrink-0 transition ${
                mainTab === t.id
                  ? "bg-white text-blue-700 border-white shadow-md"
                  : "bg-white/15 text-white border-white/25 hover:bg-white/25"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-12">
          <LoadingSpinner />
        </div>
      ) : (
        <>
          {/* TAB 1: DASHBOARD */}
          {mainTab === "dashboard" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="glass-card p-5 space-y-2">
                  <p className="font-extrabold text-slate-700">พนักงานทั้งหมด (ณ {periodMonth})</p>
                  <div className="flex items-center justify-around pt-2">
                    <div className="text-center">
                      <p className="text-3xl font-black text-slate-900">{records.length || employees.length}</p>
                      <p className="text-slate-400 text-[11px]">ฐานข้อมูลเงินเดือน</p>
                    </div>
                    <span className="text-2xl font-black text-slate-300">=</span>
                    <div className="text-center">
                      <p className="text-3xl font-black text-blue-600">{employees.length}</p>
                      <p className="text-slate-400 text-[11px]">ฐานข้อมูลพนักงาน</p>
                    </div>
                  </div>
                </div>

                <div className="glass-card p-5 space-y-2">
                  <p className="font-extrabold text-slate-700">สัดส่วนประเภทพนักงาน</p>
                  <div className="space-y-1.5 pt-1">
                    <p className="flex justify-between">
                      <span>🔵 พนักงานรายเดือน</span>
                      <strong>
                        {employees.filter((e) => (e.pay_cycle || "monthly") === "monthly").length} คน
                      </strong>
                    </p>
                    <p className="flex justify-between">
                      <span>🟠 พนักงานรายวัน / ครึ่งเดือน</span>
                      <strong>
                        {employees.filter((e) => (e.pay_cycle || "monthly") !== "monthly").length} คน
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="glass-card p-5 space-y-2">
                  <p className="font-extrabold text-slate-700">สรุปยอดภาษี & ประกันสังคมงวดนี้</p>
                  <div className="space-y-1.5 pt-1">
                    <p className="flex justify-between">
                      <span>ภาษีหัก ณ ที่จ่าย (ภ.ง.ด.1)</span>
                      <strong className="text-rose-600">{formatCurrency(Number(summaryTotals.tax || 0))}</strong>
                    </p>
                    <p className="flex justify-between">
                      <span>เงินสมทบประกันสังคม (ลูกจ้าง)</span>
                      <strong className="text-indigo-700">{formatCurrency(Number(summaryTotals.sso || 0))}</strong>
                    </p>
                    <p className="flex justify-between border-t pt-1">
                      <span>ยอดจ่ายสุทธิ (Net Pay)</span>
                      <strong className="text-emerald-700">{formatCurrency(Number(summaryTotals.net || 0))}</strong>
                    </p>
                  </div>
                </div>
              </div>

              {/* Recommendations Bar */}
              <div className="glass-card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    คำแนะนำ & ตรวจสอบความผิดปกติของเวลาทำงาน (ณ {periodMonth})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      handleMainTabChange("organization");
                      setOrgStep("audit");
                      setAuditPulled(true);
                    }}
                    className="rounded-full bg-slate-900 text-white px-4 py-2 font-extrabold"
                  >
                    วิเคราะห์ข้อมูลทั้งหมด →
                  </button>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      handleMainTabChange("organization");
                      setOrgStep("audit");
                      setAuditPulled(true);
                    }}
                    className="rounded-full bg-blue-600 text-white px-4 py-2 font-extrabold shadow"
                  >
                    วันทำงาน ไม่มาทำงาน ({absentTotal})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMainTabChange("organization");
                      setOrgStep("audit");
                      setAuditPulled(true);
                    }}
                    className="rounded-full bg-blue-600 text-white px-4 py-2 font-extrabold shadow"
                  >
                    ลงเวลาไม่ครบคู่ ({missingPairTotal})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleMainTabChange("organization");
                      setOrgStep("audit");
                      setAuditPulled(true);
                    }}
                    className="rounded-full bg-sky-100 text-sky-900 px-4 py-2 font-extrabold"
                  >
                    มาทำงานในวันหยุด ({holidayWorkTotal})
                  </button>
                </div>
              </div>

              {/* Time Adjustment & Retroactive Check-in History */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form onSubmit={(e) => handleHrAdjustTime(e)} className="lg:col-span-5 glass-card p-6 space-y-3">
                  <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-blue-600" /> ปรับปรุงเวลาการทำงานย้อนหลัง (พร้อมเก็บประวัติ)
                  </h4>
                  <select
                    value={adjustForm.employeeId}
                    onChange={(e) => setAdjustForm({ ...adjustForm, employeeId: e.target.value })}
                    className="w-full bg-white px-3 py-2 font-bold"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.full_name} ({e.emp_code})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="date"
                      value={adjustForm.workDate}
                      onChange={(e) => setAdjustForm({ ...adjustForm, workDate: e.target.value })}
                      className="bg-white px-2.5 py-2"
                    />
                    <input
                      type="time"
                      value={adjustForm.checkInTime}
                      onChange={(e) => setAdjustForm({ ...adjustForm, checkInTime: e.target.value })}
                      className="bg-white px-2.5 py-2"
                    />
                    <input
                      type="time"
                      value={adjustForm.checkOutTime}
                      onChange={(e) => setAdjustForm({ ...adjustForm, checkOutTime: e.target.value })}
                      className="bg-white px-2.5 py-2"
                    />
                  </div>
                  <input
                    required
                    placeholder="ระบุเหตุผลการแก้ไขเวลา..."
                    value={adjustForm.reason}
                    onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                    className="w-full bg-white px-3.5 py-2"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-full bg-blue-600 text-white py-2.5 font-extrabold shadow"
                  >
                    บันทึกปรับปรุงเวลา & เก็บประวัติ
                  </button>
                </form>

                <div className="lg:col-span-7 glass-card p-6 space-y-3">
                  <h4 className="font-extrabold text-slate-900 text-sm">
                    คำขอลงเวลาย้อนหลังจากพนักงาน ({correctionRequests.length}) & ประวัติการแก้ไข ({editHistory.length})
                  </h4>
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {correctionRequests.map((cr) => (
                      <div
                        key={String(cr.id)}
                        className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-bold text-slate-900">
                            {String(cr.full_name)} • วันที่ {String(cr.work_date).slice(0, 10)} (
                            {String(cr.requested_check_in)} - {String(cr.requested_check_out)})
                          </p>
                          <p className="text-slate-600">เหตุผล: {String(cr.reason)}</p>
                        </div>
                        {String(cr.status) === "pending" ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              setAdjustForm({
                                employeeId: String(cr.employee_id),
                                workDate: String(cr.work_date).slice(0, 10),
                                checkInTime: String(cr.requested_check_in || "08:30"),
                                checkOutTime: String(cr.requested_check_out || "17:30"),
                                reason: String(cr.reason),
                              });
                              handleHrAdjustTime(e, Number(cr.id));
                            }}
                            className="rounded-full bg-emerald-600 text-white px-3.5 py-1.5 font-bold"
                          >
                            อนุมัติ & ลงเวลาย้อนหลัง
                          </button>
                        ) : (
                          <span className="font-bold text-emerald-700 uppercase">{String(cr.status)}</span>
                        )}
                      </div>
                    ))}
                    {editHistory.map((h) => (
                      <div key={String(h.id)} className="rounded-2xl border border-slate-200 bg-white p-3">
                        <p className="font-bold text-slate-800">
                          [ประวัติแก้ไข] {String(h.full_name)} • วันที่ {String(h.work_date).slice(0, 10)} →{" "}
                          <span className="text-blue-700">{String(h.new_value)}</span>
                        </p>
                        <p className="text-slate-500">
                          เหตุผล: {String(h.reason)} • ผู้แก้ไข: {String(h.edited_by)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: INDIVIDUAL PAYROLL */}
          {mainTab === "individual" && (
            <div className="glass-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <select
                    value={selectedIndividualId || ""}
                    onChange={(e) => setSelectedIndividualId(Number(e.target.value))}
                    className="bg-white px-4 py-2.5 font-bold min-w-[240px]"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.emp_code} — {e.full_name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={calculating || isClosed || !selectedIndividualId}
                    onClick={() => selectedIndividualId && handleCalculateAll([selectedIndividualId])}
                    className="rounded-full bg-blue-600 text-white px-5 py-2.5 font-extrabold shadow disabled:opacity-50"
                  >
                    <Calculator className="w-3.5 h-3.5 inline mr-1" /> คำนวณรายบุคคล
                  </button>
                </div>
              </div>

              {records
                .filter((r) => Number(r.employee_id) === Number(selectedIndividualId))
                .map((rec) => (
                  <div
                    key={String(rec.id)}
                    className="rounded-3xl border border-slate-200 bg-white p-5 grid grid-cols-2 sm:grid-cols-5 gap-4"
                  >
                    <div>
                      <p className="text-slate-400">ฐานเงินเดือน</p>
                      <p className="font-extrabold text-sm">{formatCurrency(Number(rec.base_salary || 0))}</p>
                    </div>
                    <div>
                      <p className="text-slate-400">ค่าล่วงเวลา (OT)</p>
                      <p className="font-extrabold text-emerald-700 text-sm">
                        +{formatCurrency(Number(rec.ot_pay || 0))}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">ประกันสังคม</p>
                      <p className="font-extrabold text-rose-600 text-sm">
                        -{formatCurrency(Number(rec.sso_deduction || 0))}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">ภาษีหัก ณ ที่จ่าย</p>
                      <p className="font-extrabold text-rose-600 text-sm">
                        -{formatCurrency(Number(rec.tax_deduction || 0))}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">รับสุทธิ (Net)</p>
                      <p className="font-black text-blue-700 text-base">
                        {formatCurrency(Number(rec.net_salary || 0))}
                      </p>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* TAB 3: ORGANIZATION PAYROLL */}
          {mainTab === "organization" && (
            <div className="glass-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="flex flex-wrap gap-2 font-extrabold">
                  <button
                    type="button"
                    onClick={() => setOrgStep("list")}
                    className={`pb-2 px-3 border-b-2 transition ${
                      orgStep === "list"
                        ? "border-blue-600 text-blue-700"
                        : "border-transparent text-slate-500"
                    }`}
                  >
                    รายชื่อพนักงาน ({employees.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrgStep("audit")}
                    className={`pb-2 px-3 border-b-2 transition ${
                      orgStep === "audit"
                        ? "border-blue-600 text-blue-700"
                        : "border-transparent text-slate-500"
                    }`}
                  >
                    ตรวจสอบข้อมูลเงินเดือน
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrgStep("summary")}
                    className={`pb-2 px-3 border-b-2 transition ${
                      orgStep === "summary"
                        ? "border-blue-600 text-blue-700"
                        : "border-transparent text-slate-500"
                    }`}
                  >
                    สรุปผลการคำนวณ
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => loadSuiteData()}
                    className="rounded-full bg-white border border-slate-200 px-4 py-2 font-bold"
                  >
                    สร้างรายชื่อ ≡
                  </button>
                  <button
                    type="button"
                    disabled={calculating || isClosed}
                    onClick={() => handleCalculateAll([])}
                    className="rounded-full bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 font-extrabold shadow disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 inline mr-1 ${calculating ? "animate-spin" : ""}`} />
                    {calculating ? "กำลังคำนวณ..." : "คำนวณทั้งองค์กร (1 คลิก)"}
                  </button>
                  <button
                    type="button"
                    disabled={isClosed}
                    onClick={handleResetCalculation}
                    className="rounded-full bg-white border border-slate-200 px-4 py-2 font-bold text-slate-700 disabled:opacity-50"
                  >
                    รีเซ็ต ↻
                  </button>
                </div>
              </div>

              {orgStep === "list" && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {employees.map((emp) => (
                    <div
                      key={emp.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EmployeeAvatar employee={emp} size="sm" />
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 leading-tight">
                            <EmployeeNameDisplay employee={emp} />
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {emp.emp_code} • {emp.department_name || "-"}
                          </p>
                        </div>
                      </div>
                      <span className="font-bold text-emerald-700">
                        {formatCurrency(emp.base_salary || 0)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {orgStep === "audit" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-4 rounded-3xl border border-slate-200 bg-white p-5 space-y-3">
                    <h4 className="font-extrabold text-slate-900 text-sm">เงื่อนไขตรวจสอบ</h4>
                    <label className="flex items-center justify-between p-3 rounded-2xl border border-slate-200 cursor-pointer">
                      <span className="font-bold">ลงเวลาไม่ครบคู่ &gt; 1 วัน</span>
                      <input
                        type="checkbox"
                        checked={filterMissingPair}
                        onChange={(e) => setFilterMissingPair(e.target.checked)}
                      />
                    </label>
                    <label className="flex items-center justify-between p-3 rounded-2xl border border-slate-200 cursor-pointer">
                      <span className="font-bold">วันทำงานไม่มาทำงาน &gt; 1 วัน</span>
                      <input
                        type="checkbox"
                        checked={filterAbsent}
                        onChange={(e) => setFilterAbsent(e.target.checked)}
                      />
                    </label>
                    <label className="flex items-center justify-between p-3 rounded-2xl border border-slate-200 cursor-pointer">
                      <span className="font-bold">มาทำงานในวันหยุด</span>
                      <input
                        type="checkbox"
                        checked={filterHolidayWork}
                        onChange={(e) => setFilterHolidayWork(e.target.checked)}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setAuditPulled(true)}
                      className="w-full rounded-full bg-blue-600 text-white py-2.5 font-extrabold shadow"
                    >
                      ดึงข้อมูลเพื่อตรวจสอบ
                    </button>
                  </div>

                  <div className="lg:col-span-8">
                    {!auditPulled ? (
                      <div className="rounded-3xl border border-dashed border-slate-300 p-12 text-center text-slate-400">
                        กด &ldquo;ดึงข้อมูลเพื่อตรวจสอบ&rdquo; ระบบจะแสดงรายชื่อพนักงานที่ตรงกับเงื่อนไข
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredAnomalies.map((row) => (
                          <div
                            key={String(row.employee_id)}
                            className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-extrabold text-slate-900">
                                {String(row.full_name)} ({String(row.emp_code)})
                              </p>
                              <p className="text-slate-500">แผนก: {String(row.department_name)}</p>
                            </div>
                            <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                              <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5">
                                ไม่ครบคู่ {Number(row.missing_pair_days)} วัน
                              </span>
                              <span className="rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5">
                                ขาดงาน {Number(row.estimated_absent_days)} วัน
                              </span>
                              <span className="rounded-full bg-indigo-100 text-indigo-800 px-2.5 py-0.5">
                                ทำวันหยุด {Number(row.holiday_work_days)} วัน
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {orgStep === "summary" && (
                <div>
                  {records.length === 0 ? (
                    <div className="py-14 text-center space-y-2">
                      <Users className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="font-extrabold text-slate-700 text-sm">ยังไม่ได้คำนวณ</p>
                      <p className="text-slate-400">
                        กดปุ่ม &ldquo;คำนวณทั้งองค์กร&rdquo; ด้านบนเพื่อคำนวณเงินเดือน OT ประกันสังคม และภาษี
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2.5 px-3">พนักงาน</th>
                            <th className="py-2.5 px-3 text-right">เงินเดือนฐาน</th>
                            <th className="py-2.5 px-3 text-right">OT</th>
                            <th className="py-2.5 px-3 text-right">หักสาย</th>
                            <th className="py-2.5 px-3 text-right">ประกันสังคม</th>
                            <th className="py-2.5 px-3 text-right">ภาษี ภ.ง.ด.1</th>
                            <th className="py-2.5 px-3 text-right">รับสุทธิ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {records.map((r) => (
                            <tr key={String(r.id)} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 font-bold">
                                {String(r.full_name)} ({String(r.emp_code)})
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                {formatCurrency(Number(r.base_salary || 0))}
                              </td>
                              <td className="py-2.5 px-3 text-right text-emerald-700">
                                +{formatCurrency(Number(r.ot_pay || 0))}
                              </td>
                              <td className="py-2.5 px-3 text-right text-rose-600">
                                -{formatCurrency(Number(r.late_deduction || 0))}
                              </td>
                              <td className="py-2.5 px-3 text-right text-rose-600">
                                -{formatCurrency(Number(r.sso_deduction || 0))}
                              </td>
                              <td className="py-2.5 px-3 text-right text-rose-600">
                                -{formatCurrency(Number(r.tax_deduction || 0))}
                              </td>
                              <td className="py-2.5 px-3 text-right font-extrabold text-blue-700">
                                {formatCurrency(Number(r.net_salary || 0))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CLOSING PERIOD & DOWNLOAD REPORTS */}
          {mainTab === "closing" && (
            <div className="space-y-6">
              <div className="glass-card p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <label className="font-bold text-slate-600">วันที่จ่ายเงินเดือน</label>
                    <input
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="mt-1 block bg-white px-3.5 py-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600">วันที่จ่ายภาษี (ภ.ง.ด.1)</label>
                    <input
                      type="date"
                      value={taxPayDate}
                      onChange={(e) => setTaxPayDate(e.target.value)}
                      className="mt-1 block bg-white px-3.5 py-2 font-bold"
                    />
                  </div>

                  <div className="pt-4 flex items-center gap-3">
                    <button
                      type="button"
                      disabled={!isCalculated || isClosed}
                      onClick={handleClosePeriod}
                      className="rounded-2xl bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 font-extrabold shadow disabled:opacity-40"
                    >
                      {isClosed ? "✓ ปิดงวดบัญชีแล้ว" : "ปิดงวดบัญชี"}
                    </button>
                    {!isCalculated && (
                      <span className="font-extrabold text-slate-700">
                        ต้องคำนวณเงินเดือนก่อน จึงจะปิดงวดได้
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="glass-card overflow-hidden">
                <div className="bg-blue-600 text-white px-6 py-3.5 font-extrabold flex justify-between">
                  <span>รายงานเงินเดือน ภาษี และประกันสังคม (งวด {periodMonth})</span>
                  <span>จำนวนพนักงาน {records.length} คน</span>
                </div>

                <div className="divide-y divide-slate-200 bg-white">
                  {[
                    {
                      title: "รายงานผลการคำนวณเงินเดือนสุทธิงวดปกติ",
                      onCsv: () => exportPnd1File("csv"),
                      onTxt: () => exportPnd1File("txt"),
                    },
                    {
                      title: "รายงานภาษีหัก ณ ที่จ่าย ภ.ง.ด.1 (รายเดือน) & ไฟล์ยื่น e-Filing",
                      onCsv: () => exportPnd1File("csv"),
                      onTxt: () => exportPnd1File("txt"),
                    },
                    {
                      title: "รายงานสรุปภาษีประจำปี ภ.ง.ด.1ก",
                      onCsv: () => exportPnd1File("csv"),
                      onTxt: () => exportPnd1File("txt"),
                    },
                    {
                      title: "รายงานประกันสังคม (สปส.1-10)",
                      onCsv: () => exportSsoFile(),
                      onTxt: () => exportSsoFile(),
                    },
                  ].map((rep, i) => (
                    <div key={i} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-extrabold text-slate-900">{rep.title}</p>
                        {!isClosed && (
                          <p className="text-orange-600 font-bold mt-0.5">
                            กรุณาปิดงวดบัญชีเพื่อทำการดาวน์โหลดเอกสาร
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!isClosed}
                          onClick={rep.onCsv}
                          className="rounded-xl border border-slate-200 px-3.5 py-1.5 font-bold text-emerald-700 disabled:opacity-40"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 inline mr-1" /> Excel / CSV
                        </button>
                        <button
                          type="button"
                          disabled={!isClosed}
                          onClick={rep.onTxt}
                          className="rounded-xl border border-slate-200 px-3.5 py-1.5 font-bold text-indigo-700 disabled:opacity-40"
                        >
                          <FileText className="w-3.5 h-3.5 inline mr-1" /> Text (e-Filing)
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {isClosed && records.length > 0 && (
                <div className="glass-card p-6 space-y-3">
                  <h4 className="font-extrabold text-slate-900 text-sm">
                    หนังสือรับรองการหักภาษี ณ ที่จ่าย (50 ทวิ) รายบุคคล
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {records.map((rec) => (
                      <div
                        key={String(rec.id)}
                        className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between"
                      >
                        <div>
                          <p className="font-extrabold text-slate-900">{String(rec.full_name)}</p>
                          <p className="text-slate-500">
                            ภาษีหักงวดนี้ {formatCurrency(Number(rec.tax_deduction || 0))}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => open50TawiPreview(rec)}
                          className="rounded-full bg-indigo-600 text-white px-3.5 py-1.5 font-bold"
                        >
                          <Printer className="w-3.5 h-3.5 inline mr-1" /> 50 ทวิ
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: COMPANY TAX / SSO & PAYROLL SETTINGS */}
          {mainTab === "settings" && (
            <form onSubmit={handleSaveCompanySettings} className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="glass-card p-6 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-blue-600" /> ข้อมูลบริษัท ภาษี ภ.ง.ด. & ประกันสังคม
                    </h3>
                    {onOpenCompanySettings && (
                      <button
                        type="button"
                        onClick={onOpenCompanySettings}
                        className="inline-flex items-center gap-1 rounded-full bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 px-3 py-1 text-[11px] font-extrabold transition"
                      >
                        จัดการบริษัทย่อย & สาขา ({companies.length}) →
                      </button>
                    )}
                  </div>
                  <input
                    required
                    placeholder="ชื่อบริษัท (เช่น บริษัท ตัวอย่าง จำกัด)"
                    value={String(company.name || "")}
                    onChange={(e) => setCompany({ ...company, name: e.target.value })}
                    className="w-full bg-white px-3.5 py-2.5 font-bold"
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-bold text-slate-600">เลขประจำตัวผู้เสียภาษี (13 หลัก)</label>
                      <input
                        placeholder="0105556000000"
                        value={String(company.tax_id || "")}
                        onChange={(e) => setCompany({ ...company, tax_id: e.target.value })}
                        className="mt-1 w-full bg-white px-3 py-2 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">รหัสสาขา (สำนักงานใหญ่ = 00000)</label>
                      <input
                        placeholder="00000"
                        value={String(company.branch_code || "00000")}
                        onChange={(e) => setCompany({ ...company, branch_code: e.target.value })}
                        className="mt-1 w-full bg-white px-3 py-2 font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-bold text-slate-600">เลขที่บัญชีนายจ้างประกันสังคม</label>
                      <input
                        placeholder="10-0000000-0"
                        value={String(company.sso_account_no || "")}
                        onChange={(e) => setCompany({ ...company, sso_account_no: e.target.value })}
                        className="mt-1 w-full bg-white px-3 py-2 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">ช่องทางยื่นกรมสรรพากร (e-Filing)</label>
                      <select
                        value={String(company.efiling_mode || "export_file")}
                        onChange={(e) => setCompany({ ...company, efiling_mode: e.target.value })}
                        className="mt-1 w-full bg-white px-3 py-2 font-bold"
                      >
                        <option value="export_file">ส่งออกไฟล์ TXT/CSV อัปโหลด e-Filing</option>
                        <option value="ewht_api">เชื่อมต่อ API (e-Withholding Tax)</option>
                      </select>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    placeholder="ที่อยู่จดทะเบียนบริษัทสำหรับออก 50 ทวิ และ ภ.ง.ด.1..."
                    value={String(company.address || "")}
                    onChange={(e) => setCompany({ ...company, address: e.target.value })}
                    className="w-full bg-white px-3.5 py-2"
                  />
                </div>

                <div className="glass-card p-6 space-y-3.5">
                  <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                    <Settings className="w-4 h-4 text-indigo-600" /> ตั้งค่าทั่วไป · คำนวณเงินเดือน
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-600">รูปแบบการคำนวณเงินเดือน</label>
                      <select
                        value={String(settings.engine_mode || "smart")}
                        onChange={(e) => setSettings({ ...settings, engine_mode: e.target.value })}
                        className="mt-1 w-full bg-white px-3 py-2 font-bold"
                      >
                        <option value="smart">Smart Payroll Engine</option>
                        <option value="classic">Classic Payroll Engine</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">รอบการจ่ายเงินเดือน</label>
                      <select
                        value={String(settings.pay_frequency || "monthly")}
                        onChange={(e) => setSettings({ ...settings, pay_frequency: e.target.value })}
                        className="mt-1 w-full bg-white px-3 py-2 font-bold"
                      >
                        <option value="monthly">เดือนละครั้ง</option>
                        <option value="semi_monthly">เดือนละ 2 ครั้ง (แบ่งงวด)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-600">จำนวนวันที่ทำงาน (ฐานหาร)</label>
                      <select
                        value={String(settings.work_days_basis || 30)}
                        onChange={(e) =>
                          setSettings({ ...settings, work_days_basis: Number(e.target.value) })
                        }
                        className="mt-1 w-full bg-white px-3 py-2 font-bold"
                      >
                        <option value={30}>30 วัน</option>
                        <option value={26}>26 วัน</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">จำนวนชั่วโมงการทำงาน/วัน</label>
                      <select
                        value={String(settings.work_hours_per_day || 8)}
                        onChange={(e) =>
                          setSettings({ ...settings, work_hours_per_day: Number(e.target.value) })
                        }
                        className="mt-1 w-full bg-white px-3 py-2 font-bold"
                      >
                        <option value={8}>8 ชั่วโมง</option>
                        <option value={9}>9 ชั่วโมง</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-600">อัตราประกันสังคมลูกจ้าง (%)</label>
                      <input
                        type="number"
                        step="0.5"
                        value={Number(settings.sso_rate_employee ?? 5)}
                        onChange={(e) =>
                          setSettings({ ...settings, sso_rate_employee: Number(e.target.value) })
                        }
                        className="mt-1 w-full bg-white px-3 py-2 font-bold"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">เพดานค่าจ้างประกันสังคม (บาท)</label>
                      <input
                        type="number"
                        value={Number(settings.sso_max_wage ?? 15000)}
                        onChange={(e) =>
                          setSettings({ ...settings, sso_max_wage: Number(e.target.value) })
                        }
                        className="mt-1 w-full bg-white px-3 py-2 font-bold"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="rounded-full bg-blue-600 hover:bg-blue-700 text-white px-8 py-3.5 font-extrabold shadow-lg"
              >
                บันทึกข้อมูลบริษัท ภาษี ภ.ง.ด. และตั้งค่าเงินเดือนทั้งหมด
              </button>
            </form>
          )}
        </>
      )}

      {/* Printable 50 Tawi Modal */}
      <ModalPortal>
        <AnimatePresence>
          {previewDocTitle && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
              onClick={() => setPreviewDocTitle(null)}
            >
              <motion.div
                initial={{ scale: 0.92, y: 18, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.92, y: 16, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 25 }}
                onClick={(e) => e.stopPropagation()}
                className="font-formal-doc bg-white rounded-[2rem] max-w-xl w-full max-h-[88vh] overflow-y-auto p-6 sm:p-8 space-y-4 shadow-2xl border-2 border-white/80"
              >
              <h3 className="text-base font-black text-slate-900">{previewDocTitle}</h3>
              <pre className="whitespace-pre-wrap text-xs text-slate-700 bg-slate-50 p-4 rounded-2xl border leading-relaxed">
                {previewDocContent}
              </pre>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewDocTitle(null)}
                  className="rounded-full bg-slate-100 px-4 py-2 font-bold"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-full bg-emerald-600 text-white px-5 py-2 font-extrabold"
                >
                  <Printer className="w-3.5 h-3.5 inline mr-1" /> พิมพ์ / บันทึก PDF
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </ModalPortal>
    </div>
  );
}