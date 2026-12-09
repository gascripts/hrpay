"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Clock,
  Calendar,
  MapPin,
  AlertTriangle,
  CheckCircle2,
  Coffee,
  Image as ImageIcon,
  Filter,
} from "lucide-react";
import { AttendanceLog, Employee } from "@/types/hr";
import { ModalPortal } from "./ModalPortal";
import { formatThaiDateTime } from "@/lib/utils";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";

interface Props {
  employee: Employee | null;
  attendanceLogs: AttendanceLog[];
  defaultStartDate?: string;
  defaultEndDate?: string;
  onClose: () => void;
}

export function EmployeeAttendanceDetailModal({
  employee,
  attendanceLogs,
  defaultStartDate,
  defaultEndDate,
  onClose,
}: Props) {
  const firstDayOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
    .toISOString()
    .slice(0, 10);
  const todayStr = new Date().toISOString().slice(0, 10);

  const [startDate, setStartDate] = useState(defaultStartDate || firstDayOfMonth);
  const [endDate, setEndDate] = useState(defaultEndDate || todayStr);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    if (!employee) return [];
    return attendanceLogs
      .filter((log) => Number(log.employee_id) === Number(employee.id))
      .filter((log) => {
        const d = String(log.work_date).slice(0, 10);
        if (startDate && d < startDate) return false;
        if (endDate && d > endDate) return false;
        if (typeFilter === "late") return log.status === "late" || Number(log.late_minutes) > 0;
        if (typeFilter === "early") return log.status === "early_leave" || Number(log.early_leave_minutes) > 0;
        if (typeFilter === "break") return log.action_type === "break_out" || log.action_type === "break_in";
        if (typeFilter === "wfh") return log.status === "wfh" || log.session_label === "WFH";
        if (typeFilter === "check_in_out")
          return log.action_type === "check_in" || log.action_type === "check_out";
        return true;
      });
  }, [employee, attendanceLogs, startDate, endDate, typeFilter]);

  const summary = useMemo(() => {
    const workDays = new Set(
      filteredLogs.filter((l) => l.action_type === "check_in").map((l) => String(l.work_date).slice(0, 10))
    ).size;
    const totalLateMins = filteredLogs.reduce((acc, l) => acc + Number(l.late_minutes || 0), 0);
    const totalEarlyMins = filteredLogs.reduce((acc, l) => acc + Number(l.early_leave_minutes || 0), 0);
    const breakCount = filteredLogs.filter((l) => l.action_type === "break_out").length;
    const wfhDays = new Set(
      filteredLogs
        .filter((l) => l.status === "wfh" || l.session_label === "WFH")
        .map((l) => String(l.work_date).slice(0, 10))
    ).size;

    return { workDays, totalLateMins, totalEarlyMins, breakCount, wfhDays };
  }, [filteredLogs]);

  return (
    <ModalPortal>
      <AnimatePresence>
        {employee && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
            onClick={onClose}
          >
            <motion.div
              initial={{ scale: 0.94, y: 18, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.94, y: 16, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 26 }}
              className="bg-white rounded-3xl max-w-5xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl border-2 border-white/80"
              onClick={(e) => e.stopPropagation()}
            >
        {/* Header */}
        <div className="p-5 md:p-6 bg-gradient-to-r from-indigo-600 to-fuchsia-600 text-white flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-white/80 font-semibold">รายละเอียดการมาทำงานรายบุคคล</p>
            <h3 className="text-xl font-extrabold mt-0.5 flex items-baseline gap-2 flex-wrap">
              <EmployeeNameDisplay employee={employee} />
              <span className="text-sm font-bold opacity-85">({employee.emp_code})</span>
            </h3>
            <p className="text-xs text-white/90 mt-0.5">
              แผนก: {employee.department_name || "-"} • ตำแหน่ง: {employee.position || "-"} • กะ:{" "}
              {employee.shift_name || "มาตรฐาน"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-2xl bg-white/15 hover:bg-white/25 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <span className="font-bold text-slate-700">ช่วงวันที่:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-semibold"
            />
            <span>ถึง</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-semibold"
            />
            <button
              type="button"
              onClick={() => {
                setStartDate("");
                setEndDate("");
              }}
              className="rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-2.5 py-1.5 font-bold"
            >
              ดูประวัติทั้งหมด
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700"
            >
              <option value="all">ทุกประเภทการลงเวลา ({filteredLogs.length})</option>
              <option value="check_in_out">เฉพาะเข้างาน / ออกงาน</option>
              <option value="late">เฉพาะมาสาย</option>
              <option value="early">เฉพาะออกก่อนเวลา</option>
              <option value="break">เฉพาะพักเบรก</option>
              <option value="wfh">เฉพาะ WFH</option>
            </select>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 bg-white border-b border-slate-100">
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3">
            <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> วันมาทำงาน
            </p>
            <p className="text-lg font-extrabold text-emerald-900 mt-0.5">{summary.workDays} วัน</p>
          </div>
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3">
            <p className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> มาสายสะสม
            </p>
            <p className="text-lg font-extrabold text-amber-900 mt-0.5">{summary.totalLateMins} นาที</p>
          </div>
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3">
            <p className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> ออกก่อนเวลา
            </p>
            <p className="text-lg font-extrabold text-rose-900 mt-0.5">{summary.totalEarlyMins} นาที</p>
          </div>
          <div className="rounded-2xl bg-sky-50 border border-sky-200 p-3">
            <p className="text-[11px] font-bold text-sky-700 flex items-center gap-1">
              <Coffee className="w-3.5 h-3.5" /> พักเบรก
            </p>
            <p className="text-lg font-extrabold text-sky-900 mt-0.5">{summary.breakCount} ครั้ง</p>
          </div>
          <div className="rounded-2xl bg-indigo-50 border border-indigo-200 p-3">
            <p className="text-[11px] font-bold text-indigo-700">WFH</p>
            <p className="text-lg font-extrabold text-indigo-900 mt-0.5">{summary.wfhDays} วัน</p>
          </div>
        </div>

        {/* Logs Table */}
        <div className="flex-1 overflow-y-auto p-4">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2.5 px-3">วัน-เวลาที่ลง</th>
                <th className="py-2.5 px-3">ประเภท / รอบ</th>
                <th className="py-2.5 px-3">สถานะ</th>
                <th className="py-2.5 px-3">สถานที่ / พิกัด GPS</th>
                <th className="py-2.5 px-3">หมายเหตุ</th>
                <th className="py-2.5 px-3 text-right">หลักฐาน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                    {formatThaiDateTime(log.timestamp)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap font-bold">
                    {log.action_type === "check_in"
                      ? "🟢 เข้างาน"
                      : log.action_type === "check_out"
                      ? "🔴 ออกงาน"
                      : log.action_type === "break_out"
                      ? "☕ เริ่มพักเบรก"
                      : "▶️ กลับจากพัก"}{" "}
                    ({log.session_label})
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span
                      className={`px-2 py-0.5 rounded-full font-bold ${
                        log.status === "late"
                          ? "bg-amber-100 text-amber-800"
                          : log.status === "early_leave"
                          ? "bg-rose-100 text-rose-800"
                          : log.status === "wfh"
                          ? "bg-cyan-100 text-cyan-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {log.status === "late"
                        ? `สาย ${log.late_minutes} น.`
                        : log.status === "early_leave"
                        ? `ออกก่อน ${log.early_leave_minutes} น.`
                        : log.status === "wfh"
                        ? "WFH"
                        : log.status === "break"
                        ? "พักเบรก"
                        : "ปกติ"}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-pink-500 shrink-0" />
                      {log.location_name || "-"}
                      {log.distance_meters !== null && ` (${log.distance_meters} ม.)`}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-500">{log.notes || "-"}</td>
                  <td className="py-2.5 px-3 text-right">
                    {log.photo_data_url || log.has_photo ? (
                      <button
                        type="button"
                        onClick={async () => {
                          if (log.photo_data_url) {
                            setPhotoPreview(log.photo_data_url);
                            return;
                          }
                          try {
                            const res = await fetch(`/api/attendance?photoId=${log.id}`);
                            const data = await res.json();
                            if (data.photo_data_url) {
                              setPhotoPreview(String(data.photo_data_url));
                            }
                          } catch {
                            // ignore
                          }
                        }}
                        className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-bold"
                      >
                        <ImageIcon className="w-3.5 h-3.5" /> ดูรูป
                      </button>
                    ) : (
                      "-"
                    )}
                  </td>
                </tr>
              ))}
              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    ไม่พบประวัติการลงเวลาในช่วงเวลาที่เลือก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Inline Photo Preview */}
        <AnimatePresence>
          {photoPreview && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setPhotoPreview(null)}
            >
              <motion.img
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.92, opacity: 0 }}
                transition={{ type: "spring", stiffness: 340, damping: 26 }}
                src={photoPreview}
                alt="Proof"
                className="max-h-[80vh] rounded-2xl shadow-2xl border-2 border-white/20"
                onClick={(e) => e.stopPropagation()}
              />
            </motion.div>
          )}
        </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </ModalPortal>
  );
}