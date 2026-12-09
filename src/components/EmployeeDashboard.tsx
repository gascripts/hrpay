"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  CalendarPlus,
  FileText,
  Award,
  Clock,
  Receipt,
  Send,
  CheckCircle2,
  Hourglass,
  XCircle,
} from "lucide-react";
import {
  AttendanceLog,
  DocumentRequest,
  Employee,
  Holiday,
  LeaveRequest,
  LeaveType,
  PayrollRecord,
} from "@/types/hr";
import { calculateTenure, formatCurrency, formatThaiDate } from "@/lib/utils";
import { PrintableDocumentModal } from "./PrintableDocumentModal";

interface Props {
  currentEmployee: Employee;
  attendanceLogs: AttendanceLog[];
  leaveRequests: LeaveRequest[];
  leaveTypes: LeaveType[];
  holidays: Holiday[];
  payrollRecords: PayrollRecord[];
  documentRequests: DocumentRequest[];
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
}

export function EmployeeDashboard({
  currentEmployee,
  attendanceLogs,
  leaveRequests,
  leaveTypes,
  holidays,
  payrollRecords,
  onNotify,
  onRefresh,
}: Props) {
  const [leaveCode, setLeaveCode] = useState("personal");
  const [unit, setUnit] = useState<"day" | "hour">("hour");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState("13:00");
  const [endTime, setEndTime] = useState("17:00");
  const [amount, setAmount] = useState("4");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [docModal, setDocModal] = useState<{
    open: boolean;
    docType: "payslip" | "employment_cert" | "salary_cert" | "attendance_report";
    record?: PayrollRecord | null;
  }>({ open: false, docType: "payslip", record: null });

  const tenure = useMemo(() => calculateTenure(currentEmployee.hire_date), [currentEmployee.hire_date]);

  const myLogs = useMemo(
    () => attendanceLogs.filter((l) => l.employee_id === currentEmployee.id),
    [attendanceLogs, currentEmployee.id]
  );

  const myLeaves = useMemo(
    () => leaveRequests.filter((l) => l.employee_id === currentEmployee.id),
    [leaveRequests, currentEmployee.id]
  );

  const myPayrolls = useMemo(
    () => payrollRecords.filter((p) => p.employee_id === currentEmployee.id),
    [payrollRecords, currentEmployee.id]
  );

  const chartData = useMemo(() => {
    const map = new Map<string, { day: string; checkIns: number; lateMins: number }>();
    myLogs.slice(0, 20).forEach((l) => {
      const d = String(l.work_date).slice(5, 10);
      const cur = map.get(d) || { day: d, checkIns: 0, lateMins: 0 };
      if (l.action_type === "check_in") cur.checkIns += 1;
      cur.lateMins += Number(l.late_minutes || 0);
      map.set(d, cur);
    });
    return Array.from(map.values()).reverse();
  }, [myLogs]);

  const myHolidays = useMemo(
    () =>
      holidays.filter(
        (h) => h.employee_id === null || h.employee_id === currentEmployee.id
      ),
    [holidays, currentEmployee.id]
  );

  const submitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const lt = leaveTypes.find((t) => t.code === leaveCode);
      const res = await fetch("/api/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: currentEmployee.id,
          leaveTypeCode: leaveCode,
          leaveTypeName: lt?.name || leaveCode,
          unit,
          startDate,
          endDate,
          startTime: unit === "hour" ? startTime : null,
          endTime: unit === "hour" ? endTime : null,
          amount: Number(amount),
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("ส่งคำขอลาไม่สำเร็จ", data.error || "กรุณาตรวจสอบข้อมูล", "error");
        return;
      }
      onNotify("ส่งคำขอลาสำเร็จ 🎉", "คำขอถูกส่งให้ HR พิจารณาอนุมัติแล้ว", "success");
      setReason("");
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const requestDocument = async (
    docType: "payslip" | "employment_cert" | "salary_cert" | "attendance_report",
    record?: PayrollRecord
  ) => {
    await fetch("/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId: currentEmployee.id,
        docType,
        purpose: "ขอเอกสารผ่านระบบพนักงาน",
      }),
    });
    setDocModal({ open: true, docType, record: record || myPayrolls[0] || null });
    onNotify("สร้างเอกสารสำเร็จ", "สามารถสั่งพิมพ์หรือบันทึกเป็น PDF ได้ทันที", "info");
  };

  const quotaCards = [
    { label: "ลาพักร้อน", val: currentEmployee.annual_leave_quota, unit: "วัน", color: "from-cyan-500 to-blue-500" },
    { label: "ลาป่วย", val: currentEmployee.sick_leave_quota, unit: "วัน", color: "from-rose-500 to-pink-500" },
    { label: "ลากิจ", val: currentEmployee.personal_leave_quota, unit: "ชม./วัน", color: "from-violet-500 to-purple-600" },
    { label: "วันหยุดสะสม", val: currentEmployee.accumulated_holiday_quota, unit: "วัน", color: "from-emerald-500 to-teal-500" },
    { label: "วันหยุดพิเศษ", val: currentEmployee.special_leave_quota, unit: "วัน", color: "from-amber-500 to-orange-500" },
  ];

  return (
    <div className="space-y-6">
      {/* Top Personal Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-card rounded-3xl p-5 flex items-center gap-4"
        >
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center shadow-lg">
            <Award className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-semibold">อายุงานสะสม</p>
            <p className="text-lg font-extrabold text-slate-800">{tenure.label}</p>
            <p className="text-[11px] text-slate-400">เริ่มงาน {formatThaiDate(currentEmployee.hire_date)}</p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="glass-card rounded-3xl p-5 flex items-center gap-4"
        >
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shadow-lg">
            <Clock className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-semibold">ลงเวลาทั้งหมด</p>
            <p className="text-lg font-extrabold text-slate-800">{myLogs.length} รายการ</p>
            <p className="text-[11px] text-slate-400">สายรวม {myLogs.reduce((s, r) => s + Number(r.late_minutes || 0), 0)} นาที</p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="glass-card rounded-3xl p-5 flex items-center gap-4"
        >
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-pink-500 to-amber-500 text-white flex items-center justify-center shadow-lg">
            <Receipt className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-semibold">เงินเดือนล่าสุด</p>
            <p className="text-lg font-extrabold text-slate-800">
              {myPayrolls[0] ? formatCurrency(myPayrolls[0].net_salary) : formatCurrency(currentEmployee.base_salary)}
            </p>
            <p className="text-[11px] text-slate-400">
              {myPayrolls[0] ? `งวด ${myPayrolls[0].period_month}` : "ฐานเงินเดือนปัจจุบัน"}
            </p>
          </div>
        </motion.div>
      </div>

      {/* Leave Quotas */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {quotaCards.map((q, idx) => (
          <motion.div
            key={q.label}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: idx * 0.04 }}
            className={`rounded-3xl bg-gradient-to-br ${q.color} p-4 text-white shadow-lg`}
          >
            <p className="text-xs font-semibold text-white/85">{q.label}</p>
            <p className="text-2xl font-extrabold mt-1">
              {q.val} <span className="text-xs font-medium">{q.unit}</span>
            </p>
          </motion.div>
        ))}
      </div>

      {/* Chart + Leave Request Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 glass-card rounded-3xl p-6">
          <h3 className="font-bold text-slate-800 mb-4">สถิติการลงเวลา & นาทีมาสาย</h3>
          <div className="h-64 w-full">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="checkIns" name="จำนวนเช็คอิน" fill="#6366f1" radius={[8, 8, 0, 0]} />
                  <Bar dataKey="lateMins" name="สาย (นาที)" fill="#f43f5e" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                ยังไม่มีข้อมูลกราฟลงเวลา
              </div>
            )}
          </div>
        </div>

        {/* Leave Request Form */}
        <form onSubmit={submitLeave} className="lg:col-span-6 glass-card rounded-3xl p-6 space-y-4">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <CalendarPlus className="w-5 h-5 text-indigo-600" />
            ยื่นคำขอลา (รายวัน / รายชั่วโมง)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-600">ประเภทการลา</label>
              <select
                value={leaveCode}
                onChange={(e) => setLeaveCode(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {leaveTypes.map((lt) => (
                  <option key={lt.code} value={lt.code}>
                    {lt.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600">รูปแบบการลา</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as "day" | "hour")}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="hour">รายชั่วโมง (ชม.)</option>
                <option value="day">รายวัน / ครึ่งวัน (วัน)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-600">วันที่เริ่ม</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-600">ถึงวันที่</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="text-xs font-bold text-slate-600">
                จำนวน ({unit === "hour" ? "ชั่วโมง" : "วัน"})
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          {unit === "hour" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-600">ตั้งแต่เวลา</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600">ถึงเวลา</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="ระบุเหตุผลการลา..."
            required
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm"
          />

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-white py-3 font-bold text-sm shadow-lg flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
          >
            <Send className="w-4 h-4" />
            ส่งคำขออนุมัติลา
          </button>
        </form>
      </div>

      {/* Documents & Payslips + Leave History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 glass-card rounded-3xl p-6 space-y-4">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <FileText className="w-5 h-5 text-pink-600" />
            สลิปเงินเดือน & ขอเอกสารออนไลน์
          </h3>
          <div className="grid grid-cols-1 gap-2.5">
            <button
              onClick={() => requestDocument("employment_cert")}
              className="rounded-2xl border border-slate-200 bg-white hover:bg-indigo-50 p-3.5 text-left flex items-center justify-between transition-colors"
            >
              <div>
                <p className="font-bold text-sm text-slate-800">📄 หนังสือรับรองการทำงาน</p>
                <p className="text-xs text-slate-500">ออกเอกสารพร้อมลายเซ็น HR ทันที</p>
              </div>
              <span className="text-xs font-bold text-indigo-600">เปิดเอกสาร →</span>
            </button>
            <button
              onClick={() => requestDocument("salary_cert")}
              className="rounded-2xl border border-slate-200 bg-white hover:bg-indigo-50 p-3.5 text-left flex items-center justify-between transition-colors"
            >
              <div>
                <p className="font-bold text-sm text-slate-800">💳 หนังสือรับรองเงินเดือน</p>
                <p className="text-xs text-slate-500">สำหรับยื่นธุรกรรมธนาคาร / สินเชื่อ</p>
              </div>
              <span className="text-xs font-bold text-indigo-600">เปิดเอกสาร →</span>
            </button>
            {myPayrolls.map((pr) => (
              <button
                key={pr.id}
                onClick={() => requestDocument("payslip", pr)}
                className="rounded-2xl bg-gradient-to-r from-indigo-50 to-pink-50 border border-indigo-200 p-3.5 text-left flex items-center justify-between"
              >
                <div>
                  <p className="font-bold text-sm text-indigo-900">🧾 สลิปเงินเดือน งวด {pr.period_month}</p>
                  <p className="text-xs text-indigo-700">สุทธิ {formatCurrency(pr.net_salary)}</p>
                </div>
                <span className="text-xs font-bold text-indigo-700">ดูสลิป →</span>
              </button>
            ))}
          </div>

          <div className="pt-2">
            <h4 className="text-xs font-bold text-slate-500 uppercase mb-2">วันหยุดที่กำลังจะมาถึง</h4>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {myHolidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between text-xs bg-white/80 rounded-xl px-3 py-2 border border-slate-100">
                  <span className="font-semibold text-slate-700">{h.name}</span>
                  <span className="text-indigo-600 font-bold">{formatThaiDate(h.holiday_date)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 glass-card rounded-3xl p-6">
          <h3 className="font-bold text-slate-800 mb-4">ประวัติการลาของคุณ</h3>
          <div className="space-y-3">
            {myLeaves.map((lv) => (
              <div
                key={lv.id}
                className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-sm text-slate-800">
                    {lv.leave_type_name} ({lv.amount} {lv.unit === "hour" ? "ชม." : "วัน"})
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatThaiDate(lv.start_date)} - {formatThaiDate(lv.end_date)}
                    {lv.start_time ? ` (${lv.start_time} - ${lv.end_time})` : ""} • {lv.reason}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${
                    lv.status === "approved"
                      ? "bg-emerald-100 text-emerald-700"
                      : lv.status === "rejected"
                      ? "bg-rose-100 text-rose-700"
                      : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {lv.status === "approved" ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : lv.status === "rejected" ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Hourglass className="w-3.5 h-3.5" />
                  )}
                  {lv.status === "approved" ? "อนุมัติแล้ว" : lv.status === "rejected" ? "ไม่อนุมัติ" : "รออนุมัติ"}
                </span>
              </div>
            ))}
            {myLeaves.length === 0 && (
              <p className="text-center text-slate-400 py-8 text-sm">ยังไม่มีประวัติการลา</p>
            )}
          </div>
        </div>
      </div>

      <PrintableDocumentModal
        open={docModal.open}
        onClose={() => setDocModal((d) => ({ ...d, open: false }))}
        docType={docModal.docType}
        employee={currentEmployee}
        payrollRecord={docModal.record}
      />
    </div>
  );
}
