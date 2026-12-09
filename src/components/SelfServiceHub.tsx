"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Clock,
  Wallet,
  PiggyBank,
  Repeat,
  FileText,
  Smile,
  Megaphone,
  Lock,
  CheckCircle2,
  XCircle,
  Calendar,
  BookOpen,
  Sparkles,
  MapPin,
  Navigation,
  UserCheck,
} from "lucide-react";
import { EmployeePortfolioModal } from "./EmployeePortfolioModal";
import {
  AllowanceRule,
  Announcement,
  CompanyPolicy,
  DailyMood,
  Employee,
  ExpenseClaim,
  LeaveRequest,
  OffsiteRequest,
  OvertimeRequest,
  PayrollRecord,
  Shift,
  ShiftSwapRequest,
  TimeBankLog,
} from "@/types/hr";
import { formatCurrency, formatThaiDate } from "@/lib/utils";
import { PrintableDocumentModal } from "./PrintableDocumentModal";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";

interface Props {
  currentEmployee: Employee;
  employees: Employee[];
  shifts: Shift[];
  leaveRequests?: LeaveRequest[];
  overtimeRequests: OvertimeRequest[];
  timeBankLogs: TimeBankLog[];
  expenseClaims: ExpenseClaim[];
  offsiteRequests?: OffsiteRequest[];
  allowanceRules?: AllowanceRule[];
  shiftSwaps: ShiftSwapRequest[];
  announcements: Announcement[];
  companyPolicies: CompanyPolicy[];
  dailyMoods: DailyMood[];
  payrollRecords: PayrollRecord[];
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
}

const MOODS = [
  { emoji: "🤩", label: "ไฟแรงมาก!" },
  { emoji: "😊", label: "สดใส พร้อมลุย" },
  { emoji: "😌", label: "สบายๆ โฟกัส" },
  { emoji: "😴", label: "ง่วงนิดหน่อย" },
  { emoji: "🤯", label: "งานแน่น ต้องการกำลังใจ" },
];

export function SelfServiceHub({
  currentEmployee,
  employees,
  shifts,
  leaveRequests = [],
  overtimeRequests,
  timeBankLogs,
  expenseClaims,
  offsiteRequests = [],
  allowanceRules = [],
  shiftSwaps,
  announcements,
  companyPolicies,
  dailyMoods,
  payrollRecords,
  onNotify,
  onRefresh,
}: Props) {
  const canApprove = ["manager", "hr", "admin"].includes(currentEmployee.role);

  const [activeTool, setActiveTool] = useState<
    "ot" | "offsite" | "timebank" | "expense" | "swap" | "payslip" | "news" | "portfolio"
  >("ot");

  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [contactForm, setContactForm] = useState({
    phone: currentEmployee.phone || "",
    address: currentEmployee.address || "",
    emergencyContactName: currentEmployee.emergency_contact_name || "",
    emergencyContactPhone: currentEmployee.emergency_contact_phone || "",
  });

  const todayDateStr = new Date().toISOString().slice(0, 10);
  const [offsiteForm, setOffsiteForm] = useState({
    requestType: "offsite_day" as "offsite_day" | "offsite_overnight" | "allowance",
    destination: "",
    startDatetime: `${todayDateStr}T09:00`,
    endDatetime: `${todayDateStr}T17:00`,
    isOvernight: false,
    checkinLat: "",
    checkinLng: "",
    checkoutLat: "",
    checkoutLng: "",
    reason: "",
  });

  const calcOffsiteHours = (() => {
    const s = new Date(offsiteForm.startDatetime).getTime();
    const e = new Date(offsiteForm.endDatetime).getTime();
    if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0;
    return Number(((e - s) / 3600000).toFixed(2));
  })();

  const matchedOffsiteRule = allowanceRules
    .filter((r) => r.is_active && r.is_overnight === offsiteForm.isOvernight && Number(r.min_hours) <= calcOffsiteHours)
    .sort((a, b) => Number(b.amount) - Number(a.amount))[0];

  const captureOffsiteGps = (target: "in" | "out") => {
    if (!navigator.geolocation) {
      onNotify("ไม่รองรับ GPS", "เบราว์เซอร์ไม่รองรับการดึงพิกัด", "warning");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        if (target === "in") {
          setOffsiteForm((p) => ({ ...p, checkinLat: lat, checkinLng: lng }));
        } else {
          setOffsiteForm((p) => ({ ...p, checkoutLat: lat, checkoutLng: lng }));
        }
        onNotify(target === "in" ? "บันทึกพิกัดขาเข้าแล้ว" : "บันทึกพิกัดขาออกแล้ว", `${lat}, ${lng}`, "info");
      },
      (err) => onNotify("ดึงพิกัดไม่สำเร็จ", err.message, "error"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Forms
  const [otForm, setOtForm] = useState({
    otDate: new Date().toISOString().slice(0, 10),
    startTime: "18:00",
    endTime: "20:00",
    hours: "2",
    rewardType: "pay",
    reason: "",
  });

  const [redeemHours, setRedeemHours] = useState("4");
  const [expForm, setExpForm] = useState({
    category: "ค่าเดินทาง / ทางด่วน",
    amount: "500",
    expenseDate: new Date().toISOString().slice(0, 10),
    description: "",
  });

  const [swapForm, setSwapForm] = useState({
    targetEmployeeId: String(employees.find((e) => e.id !== currentEmployee.id)?.id || currentEmployee.id),
    swapDate: new Date().toISOString().slice(0, 10),
    currentShiftCode: shifts[0]?.code || "SHIFT-MORNING",
    requestedShiftCode: shifts[1]?.code || "SHIFT-AFTERNOON",
    reason: "",
  });

  // Payslip PIN gate
  const [payslipPin, setPayslipPin] = useState("");
  const [payslipUnlocked, setPayslipUnlocked] = useState(false);
  const [docModal, setDocModal] = useState<{
    open: boolean;
    docType: "payslip" | "employment_cert" | "salary_cert";
    record: PayrollRecord | null;
  }>({ open: false, docType: "payslip", record: null });

  const myPayroll = payrollRecords.filter((p) => p.employee_id === currentEmployee.id);
  const myMoodToday = dailyMoods.find(
    (m) => m.employee_id === currentEmployee.id && String(m.mood_date).slice(0, 10) === new Date().toISOString().slice(0, 10)
  );

  const callRequests = async (action: string, payload: Record<string, unknown>, msg: string) => {
    const res = await fetch("/api/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      onNotify("ดำเนินการไม่สำเร็จ", data.error || "เกิดข้อผิดพลาด", "error");
      return false;
    }
    onNotify("บันทึกสำเร็จ ✅", msg, "success");
    await onRefresh();
    return true;
  };

  const unlockPayslip = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "verify_payslip_pin",
        employeeId: currentEmployee.id,
        pin: payslipPin,
      }),
    });
    const data = await res.json();
    if (res.ok && data.ok) {
      setPayslipUnlocked(true);
      onNotify("ปลดล็อกสลิปเงินเดือนสำเร็จ", "สามารถดูและดาวน์โหลดสลิปได้แล้ว", "success");
    } else {
      onNotify("รหัส PIN ไม่ถูกต้อง", data.error || "กรุณาลองใหม่ (Demo: 123456)", "error");
    }
  };

  const quickButtons = [
    { id: "ot" as const, label: "ขอโอที (OT)", icon: Clock, color: "bg-orange-500" },
    { id: "offsite" as const, label: "ออกนอกสถานที่", icon: MapPin, color: "bg-cyan-500" },
    { id: "timebank" as const, label: "สะสมเวลา", icon: PiggyBank, color: "bg-amber-500" },
    { id: "expense" as const, label: "เบิกค่าใช้จ่าย", icon: Wallet, color: "bg-emerald-500" },
    { id: "swap" as const, label: "เปลี่ยน / แลกกะ", icon: Repeat, color: "bg-indigo-500" },
    { id: "payslip" as const, label: "สลิป PIN", icon: Lock, color: "bg-pink-500" },
    { id: "news" as const, label: "ประกาศ & นโยบาย", icon: Megaphone, color: "bg-violet-500" },
    { id: "portfolio" as const, label: "พอร์ตโฟลิโอ & ข้อมูลฉัน", icon: UserCheck, color: "bg-sky-500" },
  ];

  return (
    <div className="space-y-6">
      {/* Top Welcome Banner + Daily Moody */}
      <div className="rounded-3xl bg-gradient-to-r from-[#17C3D4] via-[#0EA5E9] to-[#0284C7] p-6 text-white shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-white/80">
              Employee Self-Service • 24/7 Mobile & Web
            </p>
            <h2 className="text-2xl font-extrabold mt-1 flex items-baseline gap-2 flex-wrap">
              <span>สวัสดี,</span>
              <EmployeeNameDisplay employee={currentEmployee} />
            </h2>
            <p className="text-xs text-white/90 mt-1">
              ชั่วโมงสะสม (Time Bank): <strong>{Number(currentEmployee.time_bank_hours || 0)} ชม.</strong> •
              วงเงินเบิกค่าใช้จ่ายต่อครั้ง: <strong>5,000 บาท</strong>
            </p>
          </div>

          {/* THM Daily Moody */}
          <div className="bg-white/15 backdrop-blur-md rounded-2xl p-3.5 border border-white/25">
            <p className="text-[11px] font-bold mb-2 flex items-center gap-1.5">
              <Smile className="w-4 h-4" /> Daily Moody วันนี้รู้สึกอย่างไร?
              {myMoodToday && (
                <span className="ml-auto bg-white/25 px-2 py-0.5 rounded-full text-[10px]">
                  วันนี้: {myMoodToday.mood_emoji} {myMoodToday.mood_label}
                </span>
              )}
            </p>
            <div className="flex items-center gap-1.5">
              {MOODS.map((m) => (
                <button
                  key={m.label}
                  onClick={() =>
                    callRequests(
                      "save_mood",
                      { employeeId: currentEmployee.id, moodEmoji: m.emoji, moodLabel: m.label },
                      `บันทึกอารมณ์ "${m.label}" แล้ว`
                    )
                  }
                  title={m.label}
                  className="text-xl hover:scale-125 transition-transform bg-white/20 hover:bg-white/35 rounded-xl p-1.5"
                >
                  {m.emoji}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Empeo-style Quick Icon Grid */}
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5 mt-5">
          {quickButtons.map((btn) => {
            const Icon = btn.icon;
            const active = activeTool === btn.id;
            return (
              <button
                key={btn.id}
                onClick={() => setActiveTool(btn.id)}
                className={`flex flex-col items-center gap-1.5 rounded-2xl p-3 transition-all ${
                  active
                    ? "bg-white text-slate-900 shadow-lg scale-[1.03]"
                    : "bg-white/15 hover:bg-white/25 text-white"
                }`}
              >
                <div className={`w-9 h-9 rounded-xl ${btn.color} text-white flex items-center justify-center shadow`}>
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-bold text-center leading-tight">{btn.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tool Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <motion.div
          key={activeTool}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="lg:col-span-5 glass-card rounded-3xl p-6 space-y-4"
        >
          {activeTool === "ot" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await callRequests(
                  "create_ot",
                  { employeeId: currentEmployee.id, ...otForm },
                  "ส่งคำขอทำงานล่วงเวลา (OT) เรียบร้อย"
                );
              }}
              className="space-y-3"
            >
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Clock className="w-5 h-5 text-orange-500" /> ขอทำงานล่วงเวลา (OT)
              </h3>
              <input
                type="date"
                value={otForm.otDate}
                onChange={(e) => setOtForm({ ...otForm, otDate: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
                required
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="time"
                  value={otForm.startTime}
                  onChange={(e) => setOtForm({ ...otForm, startTime: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  type="time"
                  value={otForm.endTime}
                  onChange={(e) => setOtForm({ ...otForm, endTime: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  step="0.5"
                  value={otForm.hours}
                  onChange={(e) => setOtForm({ ...otForm, hours: e.target.value })}
                  placeholder="ชม."
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <select
                value={otForm.rewardType}
                onChange={(e) => setOtForm({ ...otForm, rewardType: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold"
              >
                <option value="pay">ขอเบิกเป็นค่าล่วงเวลา (OT Pay)</option>
                <option value="time_bank">ขอสะสมเวลาเข้า Time Bank</option>
              </select>
              <textarea
                rows={2}
                placeholder="รายละเอียดงานที่ทำล่วงเวลา..."
                value={otForm.reason}
                onChange={(e) => setOtForm({ ...otForm, reason: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-2xl bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-2.5 font-bold text-sm shadow"
              >
                ส่งคำขอ OT
              </button>
            </form>
          )}

          {activeTool === "offsite" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await callRequests(
                  "create_offsite",
                  {
                    employeeId: currentEmployee.id,
                    ...offsiteForm,
                    allowanceRuleId: matchedOffsiteRule?.id || null,
                  },
                  "ส่งคำขอออกนอกสถานที่ & เบี้ยเลี้ยงตามสายอนุมัติแล้ว"
                );
              }}
              className="space-y-3"
            >
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-cyan-600" /> ออกนอกสถานที่ & ค่าเบี้ยเลี้ยง
              </h3>
              <input
                required
                placeholder="สถานที่ / ลูกค้า / จังหวัดที่ไปปฏิบัติงาน"
                value={offsiteForm.destination}
                onChange={(e) => setOffsiteForm({ ...offsiteForm, destination: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-500">วัน-เวลา ออก</label>
                  <input
                    type="datetime-local"
                    required
                    value={offsiteForm.startDatetime}
                    onChange={(e) => setOffsiteForm({ ...offsiteForm, startDatetime: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500">วัน-เวลา กลับ</label>
                  <input
                    type="datetime-local"
                    required
                    value={offsiteForm.endDatetime}
                    onChange={(e) => setOffsiteForm({ ...offsiteForm, endDatetime: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 bg-cyan-50/70 border border-cyan-100 rounded-xl px-3 py-2">
                <input
                  type="checkbox"
                  checked={offsiteForm.isOvernight}
                  onChange={(e) =>
                    setOffsiteForm({
                      ...offsiteForm,
                      isOvernight: e.target.checked,
                      requestType: e.target.checked ? "offsite_overnight" : "offsite_day",
                    })
                  }
                />
                ค้างคืน (Overnight) • รวม {calcOffsiteHours} ชม.
              </label>

              {/* GPS Check-in / Check-out */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => captureOffsiteGps("in")}
                  className="rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 py-2 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  {offsiteForm.checkinLat ? `เข้า: ${Number(offsiteForm.checkinLat).toFixed(3)},${Number(offsiteForm.checkinLng).toFixed(3)}` : "ปักหมุด GPS ขาเข้า"}
                </button>
                <button
                  type="button"
                  onClick={() => captureOffsiteGps("out")}
                  className="rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 py-2 px-2.5 text-[11px] font-bold flex items-center justify-center gap-1"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  {offsiteForm.checkoutLat ? `ออก: ${Number(offsiteForm.checkoutLat).toFixed(3)},${Number(offsiteForm.checkoutLng).toFixed(3)}` : "ปักหมุด GPS ขาออก"}
                </button>
              </div>

              <div className="rounded-2xl bg-slate-900 text-white p-3 text-xs flex items-center justify-between">
                <span>
                  {matchedOffsiteRule
                    ? `เกณฑ์: ${matchedOffsiteRule.name}`
                    : `ยังไม่ถึงเกณฑ์ขั้นต่ำ (${calcOffsiteHours} ชม.)`}
                </span>
                <strong className="text-emerald-300 text-sm">
                  {formatCurrency(matchedOffsiteRule ? Number(matchedOffsiteRule.amount) : 0)}
                </strong>
              </div>

              <textarea
                rows={2}
                placeholder="รายละเอียดภารกิจนอกสถานที่..."
                value={offsiteForm.reason}
                onChange={(e) => setOffsiteForm({ ...offsiteForm, reason: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white py-2.5 font-bold text-sm"
              >
                ส่งคำขอออกนอกสถานที่ & เบี้ยเลี้ยง
              </button>
            </form>
          )}

          {activeTool === "timebank" && (
            <div className="space-y-4">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <PiggyBank className="w-5 h-5 text-amber-500" /> สะสมเวลา & แลกวันหยุด
              </h3>
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-center">
                <p className="text-xs font-bold text-amber-700">ยอดชั่วโมงสะสมปัจจุบัน</p>
                <p className="text-3xl font-extrabold text-amber-600 mt-1">
                  {Number(currentEmployee.time_bank_hours || 0)} ชั่วโมง
                </p>
                <p className="text-[11px] text-amber-700 mt-1">8 ชั่วโมง = แลกวันหยุดสะสมได้ 1 วัน</p>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  value={redeemHours}
                  onChange={(e) => setRedeemHours(e.target.value)}
                  className="w-28 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold"
                />
                <button
                  onClick={() =>
                    callRequests(
                      "redeem_time_bank",
                      { employeeId: currentEmployee.id, hours: Number(redeemHours), redeemType: "redeem_leave" },
                      `แลก ${redeemHours} ชั่วโมงเป็นวันหยุดสะสมสำเร็จ`
                    )
                  }
                  className="flex-1 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white py-2.5 text-xs font-bold"
                >
                  แลกเป็นวันหยุดสะสม
                </button>
              </div>
            </div>
          )}

          {activeTool === "expense" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await callRequests(
                  "create_expense",
                  { employeeId: currentEmployee.id, ...expForm, policyLimit: 5000 },
                  "ส่งใบเบิกค่าใช้จ่ายเรียบร้อย"
                );
              }}
              className="space-y-3"
            >
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Wallet className="w-5 h-5 text-emerald-500" /> เบิกค่าใช้จ่าย (วงเงิน 5,000 บ./ครั้ง)
              </h3>
              <select
                value={expForm.category}
                onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="ค่าเดินทาง / ทางด่วน">ค่าเดินทาง / ทางด่วน / ที่จอดรถ</option>
                <option value="ค่ารับรองลูกค้า">ค่ารับรองลูกค้า</option>
                <option value="อุปกรณ์สำนักงาน">อุปกรณ์สำนักงาน</option>
                <option value="ค่ารักษาพยาบาล / สวัสดิการ">ค่ารักษาพยาบาล / สวัสดิการ</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  placeholder="จำนวนเงิน (บาท)"
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <input
                  type="date"
                  required
                  value={expForm.expenseDate}
                  onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <textarea
                rows={2}
                placeholder="รายละเอียดใบเสร็จ / วัตถุประสงค์..."
                value={expForm.description}
                onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 font-bold text-sm"
              >
                ส่งเบิกค่าใช้จ่าย
              </button>
            </form>
          )}

          {activeTool === "swap" && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await callRequests(
                  "create_shift_swap",
                  { requesterId: currentEmployee.id, ...swapForm },
                  "ส่งคำขอสลับกะงานเรียบร้อย"
                );
              }}
              className="space-y-3"
            >
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Repeat className="w-5 h-5 text-indigo-500" /> ขอเปลี่ยนกะ / แลกกะกับเพื่อนร่วมงาน
              </h3>
              <select
                value={swapForm.targetEmployeeId}
                onChange={(e) => setSwapForm({ ...swapForm, targetEmployeeId: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {employees
                  .filter((e) => e.id !== currentEmployee.id)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      แลกกะกับ: {e.full_name}
                    </option>
                  ))}
              </select>
              <input
                type="date"
                value={swapForm.swapDate}
                onChange={(e) => setSwapForm({ ...swapForm, swapDate: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={swapForm.currentShiftCode}
                  onChange={(e) => setSwapForm({ ...swapForm, currentShiftCode: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  {shifts.map((s) => (
                    <option key={s.id} value={s.code}>
                      เดิม: {s.code}
                    </option>
                  ))}
                </select>
                <select
                  value={swapForm.requestedShiftCode}
                  onChange={(e) => setSwapForm({ ...swapForm, requestedShiftCode: e.target.value })}
                  className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  {shifts.map((s) => (
                    <option key={s.id} value={s.code}>
                      ขอเป็น: {s.code}
                    </option>
                  ))}
                </select>
              </div>
              <input
                placeholder="เหตุผลในการแลกกะ..."
                value={swapForm.reason}
                onChange={(e) => setSwapForm({ ...swapForm, reason: e.target.value })}
                className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 font-bold text-sm"
              >
                ส่งคำขอแลกกะ
              </button>
            </form>
          )}

          {activeTool === "payslip" && (
            <div className="space-y-4">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Lock className="w-5 h-5 text-pink-500" /> สลิปเงินเดือนดิจิทัล (PIN 6 หลัก)
              </h3>
              {!payslipUnlocked ? (
                <form onSubmit={unlockPayslip} className="space-y-3">
                  <p className="text-xs text-slate-500">
                    กรุณายืนยันรหัส PIN ส่วนตัวเพื่อเปิดดูสลิปเงินเดือนและเอกสารภาษี 50 ทวิ (Demo: 123456)
                  </p>
                  <input
                    type="password"
                    maxLength={6}
                    value={payslipPin}
                    onChange={(e) => setPayslipPin(e.target.value)}
                    placeholder="กรอก PIN 6 หลัก"
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-center font-bold tracking-[0.4em]"
                    required
                  />
                  <button
                    type="submit"
                    className="w-full rounded-2xl bg-pink-600 hover:bg-pink-700 text-white py-2.5 font-bold text-sm"
                  >
                    ปลดล็อกสลิปเงินเดือน
                  </button>
                </form>
              ) : (
                <div className="space-y-2.5">
                  {myPayroll.length === 0 ? (
                    <p className="text-xs text-slate-400">ยังไม่มีรอบเงินเดือนที่คำนวณแล้ว</p>
                  ) : (
                    myPayroll.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between p-3 rounded-2xl bg-pink-50 border border-pink-100"
                      >
                        <div>
                          <p className="font-bold text-sm text-slate-800">งวด {p.period_month}</p>
                          <p className="text-xs text-pink-700 font-bold">
                            สุทธิ {formatCurrency(Number(p.net_salary))}
                          </p>
                        </div>
                        <button
                          onClick={() => setDocModal({ open: true, docType: "payslip", record: p })}
                          className="rounded-xl bg-pink-600 text-white px-3 py-1.5 text-xs font-bold"
                        >
                          เปิดสลิป
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {activeTool === "news" && (
            <div className="space-y-3">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-violet-500" /> นโยบายบริษัท (รับทราบดิจิทัล)
              </h3>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {companyPolicies.map((pol) => (
                  <div key={pol.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-slate-800">{pol.title}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 font-bold">
                        {pol.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">{pol.summary}</p>
                    <button
                      onClick={async () => {
                        await fetch("/api/enterprise", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ action: "acknowledge_policy", payload: { id: pol.id } }),
                        });
                        onNotify("รับทราบนโยบายแล้ว", pol.title, "success");
                        await onRefresh();
                      }}
                      className="text-[11px] font-bold text-violet-600 hover:underline"
                    >
                      ✓ กดรับทราบนโยบาย (รับทราบแล้ว {pol.acknowledged_count || 0} คน)
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTool === "portfolio" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-800 flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-sky-600" /> พอร์ตโฟลิโอ & แก้ไขที่อยู่/เบอร์โทร
                </h3>
                <button
                  type="button"
                  onClick={() => setPortfolioOpen(true)}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-bold shadow"
                >
                  เปิด Portfolio / พิมพ์
                </button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch("/api/hr", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: "update_my_contact",
                      payload: { employeeId: currentEmployee.id, ...contactForm },
                    }),
                  });
                  const data = await res.json();
                  if (res.ok && data.ok) {
                    onNotify("อัปเดตข้อมูลติดต่อแล้ว ✅", "บันทึกที่อยู่และเบอร์โทรของคุณเรียบร้อย", "success");
                    await onRefresh();
                  } else {
                    onNotify("ผิดพลาด", data.error || "ไม่สามารถบันทึกได้", "error");
                  }
                }}
                className="space-y-2.5"
              >
                <input
                  placeholder="เบอร์โทรศัพท์"
                  value={contactForm.phone}
                  onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <textarea
                  rows={2}
                  placeholder="ที่อยู่ปัจจุบัน"
                  value={contactForm.address}
                  onChange={(e) => setContactForm({ ...contactForm, address: e.target.value })}
                  className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder="ชื่อผู้ติดต่อฉุกเฉิน"
                    value={contactForm.emergencyContactName}
                    onChange={(e) => setContactForm({ ...contactForm, emergencyContactName: e.target.value })}
                    className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                  <input
                    placeholder="เบอร์ผู้ติดต่อฉุกเฉิน"
                    value={contactForm.emergencyContactPhone}
                    onChange={(e) => setContactForm({ ...contactForm, emergencyContactPhone: e.target.value })}
                    className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-2xl bg-sky-600 hover:bg-sky-700 text-white py-2.5 text-xs font-bold"
                >
                  💾 บันทึกที่อยู่ & เบอร์โทรของฉัน
                </button>
              </form>
            </div>
          )}
        </motion.div>

        {/* Right Side: Approvals & News Feed */}
        <div className="lg:col-span-7 space-y-6">
          {/* Announcements Feed */}
          <div className="glass-card rounded-3xl p-6 space-y-3">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-orange-500" /> ข่าวสารและประกาศองค์กร
            </h3>
            <div className="space-y-2.5 max-h-44 overflow-y-auto">
              {announcements.map((a) => (
                <div key={a.id} className="p-3.5 rounded-2xl bg-white border border-slate-100 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-xs text-slate-800">{a.title}</p>
                    <span className="text-[10px] text-slate-400">{formatThaiDate(a.created_at)}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{a.content}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Requests & Approvals List */}
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <h3 className="font-bold text-slate-800 flex items-center gap-2">
              <FileText className="w-5 h-5 text-indigo-500" />
              {canApprove ? "รายการอนุมัติทีม (OT / เบิกค่าใช้จ่าย / แลกกะ)" : "ติดตามสถานะคำขอของฉัน"}
            </h3>

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {offsiteRequests
                .filter((o) => canApprove || o.employee_id === currentEmployee.id)
                .map((o) => (
                  <div
                    key={`off-${o.id}`}
                    className="p-3 rounded-2xl bg-cyan-50/70 border border-cyan-100 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-xs text-slate-800">
                          [ออกนอกสถานที่] {o.employee_name} • {o.destination} ({o.total_hours} ชม. •{" "}
                          {o.is_overnight ? "ค้างคืน" : "ไม่ค้างคืน"})
                        </p>
                        <p className="text-[11px] text-emerald-700 font-bold">
                          เบี้ยเลี้ยง: {formatCurrency(Number(o.allowance_amount))} • ขั้น {o.current_step || 1}/{o.total_steps || 1}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700">
                          {o.status}
                        </span>
                        {canApprove && o.status === "pending" && (
                          <>
                            <button
                              onClick={() =>
                                callRequests(
                                  "review_offsite",
                                  { id: o.id, status: "approved", reviewerId: currentEmployee.id },
                                  "อนุมัติคำขอออกนอกสถานที่แล้ว"
                                )
                              }
                              className="p-1.5 rounded-xl bg-emerald-600 text-white"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() =>
                                callRequests(
                                  "review_offsite",
                                  { id: o.id, status: "rejected", reviewerId: currentEmployee.id },
                                  "ปฏิเสธคำขอออกนอกสถานที่"
                                )
                              }
                              className="p-1.5 rounded-xl bg-rose-600 text-white"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {o.approval_chain && o.approval_chain.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {o.approval_chain.map((st) => (
                          <span
                            key={st.step}
                            className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                              st.status === "approved"
                                ? "bg-emerald-100 text-emerald-700"
                                : st.status === "rejected"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            ขั้น {st.step}: {st.approver_name} ({st.status === "approved" ? "อนุมัติแล้ว" : st.status === "rejected" ? "ปฏิเสธ" : "รออนุมัติ"})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

              {leaveRequests
                .filter((lv) => canApprove || lv.employee_id === currentEmployee.id)
                .slice(0, 10)
                .map((lv) => (
                  <div key={`lv-${lv.id}`} className="p-3 rounded-2xl bg-sky-50/60 border border-sky-100 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">
                        [ลางาน] {lv.employee_name} • {lv.leave_type_name} ({lv.amount} {lv.unit === "hour" ? "ชม." : "วัน"})
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700">
                        {lv.status} (ขั้น {lv.current_step || 1}/{lv.total_steps || 1})
                      </span>
                    </div>
                  </div>
                ))}

              {overtimeRequests
                .filter((o) => canApprove || o.employee_id === currentEmployee.id)
                .map((o) => (
                  <div
                    key={`ot-${o.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-orange-50/60 border border-orange-100"
                  >
                    <div>
                      <p className="font-bold text-xs text-slate-800">
                        [OT] {o.employee_name} • {o.hours} ชม. ({o.reward_type === "pay" ? "เบิกเงิน" : "Time Bank"})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatThaiDate(o.ot_date)} ({o.start_time}-{o.end_time}) • {o.reason}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700">
                        {o.status}
                      </span>
                      {canApprove && o.status === "pending" && (
                        <>
                          <button
                            onClick={() =>
                              callRequests(
                                "review_ot",
                                { id: o.id, status: "approved", reviewerId: currentEmployee.id },
                                "อนุมัติ OT แล้ว"
                              )
                            }
                            className="p-1.5 rounded-xl bg-emerald-600 text-white"
                            title="อนุมัติ"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              callRequests(
                                "review_ot",
                                { id: o.id, status: "rejected", reviewerId: currentEmployee.id },
                                "ไม่อนุมัติ OT"
                              )
                            }
                            className="p-1.5 rounded-xl bg-rose-600 text-white"
                            title="ปฏิเสธ"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}

              {expenseClaims
                .filter((ex) => canApprove || ex.employee_id === currentEmployee.id)
                .map((ex) => (
                  <div
                    key={`exp-${ex.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-emerald-50/60 border border-emerald-100"
                  >
                    <div>
                      <p className="font-bold text-xs text-slate-800">
                        [เบิกเงิน] {ex.employee_name} • {ex.category} ({formatCurrency(Number(ex.amount))})
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatThaiDate(ex.expense_date)} • {ex.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700">
                        {ex.status}
                      </span>
                      {canApprove && ex.status === "pending" && (
                        <>
                          <button
                            onClick={() =>
                              callRequests(
                                "review_expense",
                                { id: ex.id, status: "approved", reviewerId: currentEmployee.id },
                                "อนุมัติเบิกค่าใช้จ่ายแล้ว"
                              )
                            }
                            className="p-1.5 rounded-xl bg-emerald-600 text-white"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              callRequests(
                                "review_expense",
                                { id: ex.id, status: "rejected", reviewerId: currentEmployee.id },
                                "ปฏิเสธใบเบิกแล้ว"
                              )
                            }
                            className="p-1.5 rounded-xl bg-rose-600 text-white"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}

              {shiftSwaps
                .filter((sw) => canApprove || sw.requester_id === currentEmployee.id)
                .map((sw) => (
                  <div
                    key={`swap-${sw.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-indigo-50/60 border border-indigo-100"
                  >
                    <div>
                      <p className="font-bold text-xs text-slate-800">
                        [แลกกะ] {sw.requester_name} ↔ {sw.target_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        วันที่ {formatThaiDate(sw.swap_date)} • {sw.current_shift_code} → {sw.requested_shift_code}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-700">
                        {sw.status}
                      </span>
                      {canApprove && sw.status === "pending" && (
                        <button
                          onClick={() =>
                            callRequests("review_shift_swap", { id: sw.id, status: "approved" }, "อนุมัติแลกกะแล้ว")
                          }
                          className="p-1.5 rounded-xl bg-emerald-600 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

              {timeBankLogs
                .filter((tb) => tb.employee_id === currentEmployee.id)
                .map((tb) => (
                  <div key={`tb-${tb.id}`} className="p-3 rounded-2xl bg-amber-50/60 border border-amber-100 text-xs">
                    <span className="font-bold text-amber-800">
                      [Time Bank] {tb.action_type} • {tb.hours} ชม.
                    </span>{" "}
                    <span className="text-slate-600">— {tb.note}</span>
                  </div>
                ))}
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                การลาและการอนุมัติเชื่อมต่อ Google / Outlook Calendar (ICS) พร้อมใช้งาน
              </span>
            </div>
          </div>
        </div>
      </div>

      <PrintableDocumentModal
        open={docModal.open}
        onClose={() => setDocModal({ ...docModal, open: false })}
        docType={docModal.docType}
        employee={currentEmployee}
        payrollRecord={docModal.record}
      />

      <EmployeePortfolioModal
        open={portfolioOpen}
        onClose={() => setPortfolioOpen(false)}
        employee={currentEmployee}
      />
    </div>
  );
}
