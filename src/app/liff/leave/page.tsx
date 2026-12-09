"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, CheckCircle2, Clock, Send, AlertCircle } from "lucide-react";
import { getConfiguredLiffId, loadLiffSdk } from "@/lib/liff-client";
import { Employee, LeaveRequest, LeaveType } from "@/types/hr";
import { LoadingSpinner } from "@/components/LoadingSpinner";

const PAGE_LIMIT_OPTIONS = [5, 10, 30, 50] as const;

const DEFAULT_LEAVE_TYPES: LeaveType[] = [
  { id: 1, code: "annual", name: "ลาพักร้อน (Annual Leave)", unit: "day", default_quota: 10, is_paid: true, color: "#06b6d4" },
  { id: 2, code: "sick", name: "ลาป่วย (Sick Leave)", unit: "day", default_quota: 30, is_paid: true, color: "#f43f5e" },
  { id: 3, code: "personal", name: "ลากิจ (Personal Leave)", unit: "hour", default_quota: 48, is_paid: true, color: "#8b5cf6" },
];

export default function LiffLeavePage() {
  const [authState, setAuthState] = useState<"loading" | "ready" | "not_linked" | "error">("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>(DEFAULT_LEAVE_TYPES);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [historyLimit, setHistoryLimit] = useState<number>(5);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

  const [leaveTypeId, setLeaveTypeId] = useState<number>(1);
  const [durationMode, setDurationMode] = useState<"full" | "half_am" | "half_pm" | "hourly">("full");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("12:00");
  const [amount, setAmount] = useState("1");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [successPopup, setSuccessPopup] = useState<{
    title: string;
    detail: string;
    inLineClient: boolean;
  } | null>(null);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setStartDate((prev) => prev || today);
    setEndDate((prev) => prev || today);
  }, []);

  const selectedType = leaveTypes.find((t) => Number(t.id) === Number(leaveTypeId)) || leaveTypes[0];
  const isHourlyType = selectedType?.unit === "hour";

  useEffect(() => {
    if (!startDate || !endDate) return;
    if (isHourlyType) {
      setDurationMode("hourly");
      const [sh, sm] = startTime.split(":").map(Number);
      const [eh, em] = endTime.split(":").map(Number);
      const diff = Math.max(0.5, ((eh * 60 + em) - (sh * 60 + sm)) / 60);
      setAmount(String(Number.isFinite(diff) ? Number(diff.toFixed(1)) : 1));
    } else if (durationMode === "half_am" || durationMode === "half_pm") {
      setEndDate(startDate);
      setAmount("0.5");
    } else {
      if (durationMode === "hourly") setDurationMode("full");
      const s = new Date(startDate);
      const e = new Date(endDate);
      const days = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
      setAmount(String(Number.isFinite(days) ? days : 1));
    }
  }, [isHourlyType, durationMode, startDate, endDate, startTime, endTime]);

  const loadLeaveHistory = useCallback(async (empId: number, limitCount: number) => {
    setLoadingHistory(true);
    try {
      const lvRes = await fetch(`/api/leave?employeeId=${empId}&limit=${limitCount}`, {
        cache: "no-store",
      });
      const lvData = await lvRes.json().catch(() => ({}));
      if (Array.isArray(lvData.leaveRequests)) {
        setLeaveRequests(lvData.leaveRequests);
      }
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const loadLeaveTypes = useCallback(async () => {
    try {
      const typeRes = await fetch(`/api/leave-types`, { cache: "no-store" });
      if (typeRes.ok) {
        const typeData = await typeRes.json().catch(() => ({}));
        if (Array.isArray(typeData.leaveTypes) && typeData.leaveTypes.length > 0) {
          setLeaveTypes(typeData.leaveTypes);
          setLeaveTypeId(Number(typeData.leaveTypes[0].id));
        }
      }
    } catch {
      // ใช้ DEFAULT_LEAVE_TYPES สำรองได้ทันที
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const liffId = await getConfiguredLiffId();
        if (!liffId) {
          if (active) {
            setAuthState("error");
            setErrorMsg("ยังไม่ได้ตั้งค่า LIFF ID ในระบบ HR Control Panel");
          }
          return;
        }

        const liff = await loadLiffSdk();
        await liff.init({ liffId });
        if (!liff.isLoggedIn()) {
          liff.login({ redirectUri: window.location.href });
          return;
        }

        const idToken = liff.getIDToken();
        if (!idToken) {
          if (active) {
            setAuthState("error");
            setErrorMsg("ไม่สามารถอ่าน LINE idToken ได้");
          }
          return;
        }

        const res = await fetch("/api/auth/line", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken }),
        });
        const data = await res.json();
        if (!active) return;

        if (!res.ok || !data.ok || !data.employee) {
          setAuthState(data.notLinked ? "not_linked" : "error");
          setErrorMsg(data.error || "ไม่สามารถยืนยันตัวตนผ่าน LINE ได้");
          return;
        }

        setEmployee(data.employee);
        setAuthState("ready");
        // โหลดเริ่มต้นแค่ 5 รายการ
        void Promise.all([
          loadLeaveHistory(Number(data.employee.id), 5),
          loadLeaveTypes(),
        ]);
      } catch (err) {
        if (active) {
          setAuthState("error");
          setErrorMsg(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [loadLeaveHistory, loadLeaveTypes]);

  const handleChangeHistoryLimit = (nextLimit: number) => {
    setHistoryLimit(nextLimit);
    if (employee) {
      void loadLeaveHistory(Number(employee.id), nextLimit);
    }
  };

  const handleCloseLiff = async () => {
    try {
      const liff = await loadLiffSdk();
      if (liff.isInClient()) {
        liff.closeWindow();
        return;
      }
    } catch {
      // ignore
    }
    setSuccessPopup(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee || submitting) return;

    const currentType = leaveTypes.find((t) => Number(t.id) === Number(leaveTypeId)) || selectedType;
    const leaveName = currentType?.name || "ลาพักร้อน";
    const unitLabel = currentType?.unit === "hour" ? "ชม." : "วัน";
    const finalAmount = Number(amount || 1);

    setSubmitting(true);
    setSubmitBanner(null);

    try {
      const res = await fetch("/api/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: employee.id,
          leaveTypeId,
          leaveTypeCode: currentType?.code || "annual",
          leaveTypeName: leaveName,
          unit: currentType?.unit || "day",
          startDate,
          endDate: durationMode === "half_am" || durationMode === "half_pm" ? startDate : endDate,
          startTime:
            durationMode === "hourly"
              ? startTime
              : durationMode === "half_am"
              ? "09:00"
              : durationMode === "half_pm"
              ? "13:00"
              : undefined,
          endTime:
            durationMode === "hourly"
              ? endTime
              : durationMode === "half_am"
              ? "12:00"
              : durationMode === "half_pm"
              ? "17:00"
              : undefined,
          amount: finalAmount,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setSubmitBanner({ ok: false, text: data.error || "ส่งใบลาไม่สำเร็จ" });
        return;
      }

      const createdLeave: LeaveRequest | undefined = data.leaveRequest;
      if (createdLeave) {
        setLeaveRequests((prev) => [createdLeave, ...prev].slice(0, historyLimit));
      }

      let inLineClient = false;
      try {
        const liff = await loadLiffSdk();
        inLineClient = Boolean(liff.isInClient());
      } catch {
        inLineClient = false;
      }

      setReason("");
      setSuccessPopup({
        title: "ส่งใบลางานสำเร็จ!",
        detail: `${leaveName} จำนวน ${finalAmount} ${unitLabel} ระบบส่งคำขอให้ผู้อนุมัติเรียบร้อยแล้ว`,
        inLineClient,
      });

      void loadLeaveHistory(employee.id, historyLimit);

      if (inLineClient) {
        try {
          const liff = await loadLiffSdk();
          const sendMessages = (
            liff as unknown as {
              sendMessages?: (msgs: Array<{ type: "text"; text: string }>) => Promise<void>;
            }
          ).sendMessages;
          if (typeof sendMessages === "function") {
            void sendMessages([
              {
                type: "text",
                text: `ยื่นลางานเรียบร้อยแล้ว: ${leaveName} (${finalAmount} ${unitLabel})`,
              },
            ]).catch(() => {});
          }
          setTimeout(() => {
            try {
              liff.closeWindow();
            } catch {
              // ignore
            }
          }, 1400);
        } catch {
          // ignore
        }
      }
    } catch {
      setSubmitBanner({ ok: false, text: "เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์" });
    } finally {
      setSubmitting(false);
    }
  };

  if (authState === "loading") {
    return (
      <div className="min-h-screen bg-sky-50 flex flex-col items-center justify-center gap-2">
        <LoadingSpinner size="lg" />
        <p className="text-xs font-bold text-sky-700">กำลังเชื่อมต่อบัญชี LINE...</p>
      </div>
    );
  }

  if (authState !== "ready" || !employee) {
    return (
      <div className="min-h-screen bg-sky-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-lg p-6 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
          <h1 className="text-base font-black text-slate-900">
            {authState === "not_linked" ? "ยังไม่ได้เชื่อมต่อบัญชี LINE" : "ไม่สามารถเปิดใช้งานได้"}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">{errorMsg}</p>
          <a
            href="/"
            className="inline-block w-full rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-3 text-xs font-black"
          >
            เปิดหน้าเว็บ HRPay Pulse เพื่อเชื่อมต่อ LINE
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-50 via-white to-emerald-50 p-4 pb-12">
      {successPopup && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl border border-emerald-100 space-y-3">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-black text-slate-900">{successPopup.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{successPopup.detail}</p>
            {successPopup.inLineClient && (
              <p className="text-[11px] font-bold text-[#06C755]">
                กำลังพับหน้าต่างกลับเข้าห้องแชต LINE...
              </p>
            )}
            <button
              type="button"
              onClick={handleCloseLiff}
              className="w-full rounded-full bg-[#06C755] text-white py-2.5 text-xs font-black shadow"
            >
              {successPopup.inLineClient ? "กลับเข้าห้องแชต LINE ทันที" : "ตกลง"}
            </button>
          </div>
        </div>
      )}

      <div className="max-w-lg mx-auto space-y-4">
        <div className="rounded-3xl bg-gradient-to-r from-[#06C755] to-teal-600 text-white p-5 shadow-lg">
          <p className="text-[11px] font-bold text-white/80">LINE OA • ยื่นลา & เช็กสิทธิ์วันลา</p>
          <h1 className="text-lg font-black mt-0.5">{employee.full_name}</h1>
          <p className="text-xs text-white/90">
            {employee.emp_code} • {employee.position || "-"} • {employee.department_name || "-"}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          {leaveTypes.slice(0, 6).map((lt) => {
            const empRec = employee as unknown as Record<string, unknown>;
            const colMap: Record<string, string> = {
              annual: "annual_leave_quota",
              sick: "sick_leave_quota",
              personal: "personal_leave_quota",
              accumulated: "accumulated_holiday_quota",
              special: "special_leave_quota",
              maternity: "maternity_leave_quota",
              ordination: "ordination_leave_quota",
              training: "training_leave_quota",
              unpaid: "unpaid_leave_quota",
            };
            const col = colMap[String(lt.code).toLowerCase()];
            const val = col && empRec[col] !== undefined ? Number(empRec[col]) : Number(lt.default_quota ?? 0);
            const shortName = String(lt.name || lt.code).split("(")[0].trim();
            return (
              <div key={lt.id} className="rounded-2xl bg-white border border-sky-100 p-2.5 shadow-sm">
                <p className="text-[10px] font-bold text-slate-500 truncate">{shortName}</p>
                <p className="text-base font-black text-sky-700 mt-0.5">
                  {val} <span className="text-[10px] font-bold text-slate-500">{lt.unit === "hour" ? "ชม." : "วัน"}</span>
                </p>
              </div>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
          <h2 className="font-black text-slate-900 text-sm flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#06C755]" /> ยื่นใบลางานใหม่
          </h2>

          {submitBanner && !submitBanner.ok && (
            <div className="rounded-2xl px-3.5 py-2.5 font-bold flex items-center gap-2 bg-rose-50 text-rose-700 border border-rose-200">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitBanner.text}</span>
            </div>
          )}

          <div>
            <label className="font-bold text-slate-600">ประเภทการลา</label>
            <select
              value={leaveTypeId}
              onChange={(e) => setLeaveTypeId(Number(e.target.value))}
              className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-bold"
            >
              {leaveTypes.map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {lt.name} ({lt.unit === "hour" ? "รายชั่วโมง" : "รายวัน"})
                </option>
              ))}
            </select>
          </div>

          {!isHourlyType && (
            <div>
              <label className="font-bold text-slate-600">รูปแบบระยะเวลา</label>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {[
                  { id: "full", label: "เต็มวัน" },
                  { id: "half_am", label: "ครึ่งวันเช้า" },
                  { id: "half_pm", label: "ครึ่งวันบ่าย" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDurationMode(opt.id as "full" | "half_am" | "half_pm")}
                    className={`rounded-2xl py-2 font-bold border transition ${
                      durationMode === opt.id
                        ? "bg-emerald-50 border-[#06C755] text-emerald-800"
                        : "bg-slate-50 border-slate-200 text-slate-600"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isHourlyType && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-slate-600">ตั้งแต่เวลา</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">ถึงเวลา</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold text-slate-600">วันที่เริ่มลา</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600">ถึงวันที่</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-600">จำนวน (วัน / ชม.)</label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2"
            />
          </div>

          <div>
            <label className="font-bold text-slate-600">เหตุผลการลา</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="ระบุเหตุผลการลา..."
              className="mt-1 w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#06C755] hover:brightness-105 text-white py-3 font-black shadow flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {submitting ? "กำลังส่งคำขอ..." : "ส่งใบลางาน"}
          </button>
        </form>

        <div className="rounded-3xl bg-white border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-black text-slate-900 text-sm flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-sky-600" /> ประวัติการลาล่าสุด
            </h2>

            {/* ตัวเลือกจำนวนรายการ: 5 (เริ่มต้น), 10, 30, 50 */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-full">
              {PAGE_LIMIT_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={loadingHistory}
                  onClick={() => handleChangeHistoryLimit(opt)}
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black transition ${
                    historyLimit === opt
                      ? "bg-sky-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          {loadingHistory && leaveRequests.length === 0 ? (
            <p className="text-slate-400 text-center py-4">กำลังโหลดประวัติการลา...</p>
          ) : leaveRequests.length === 0 ? (
            <p className="text-slate-400 text-center py-4">ยังไม่มีประวัติการลา</p>
          ) : (
            <div className="space-y-2">
              {leaveRequests.map((lr) => (
                <div
                  key={lr.id}
                  className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-extrabold text-slate-900 truncate">
                      {lr.leave_type_name} • {lr.amount} {lr.unit === "hour" ? "ชม." : "วัน"}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {String(lr.start_date).slice(0, 10)} - {String(lr.end_date).slice(0, 10)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase shrink-0 ${
                      lr.status === "approved"
                        ? "bg-emerald-100 text-emerald-800"
                        : lr.status === "rejected"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {lr.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}