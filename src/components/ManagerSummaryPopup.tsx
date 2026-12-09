"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BellRing,
  CheckCircle2,
  Clock,
  CalendarOff,
  UserX,
  Hourglass,
  BarChart3,
  X,
  Sparkles,
} from "lucide-react";
import { AttendanceLog, Department, Employee, LeaveRequest } from "@/types/hr";
import { formatThaiDate } from "@/lib/utils";
import { ModalPortal } from "./ModalPortal";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";

interface Props {
  open: boolean;
  onClose: () => void;
  onGoToDashboard: () => void;
  currentEmployee: Employee;
  employees: Employee[];
  departments: Department[];
  attendanceLogs: AttendanceLog[];
  leaveRequests: LeaveRequest[];
}

function toDateKey(v?: string | null): string {
  if (!v) return "";
  return String(v).slice(0, 10);
}

function getTimeHHMM(ts?: string | null): string {
  if (!ts) return "-";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function ManagerSummaryPopup({
  open,
  onClose,
  onGoToDashboard,
  currentEmployee,
  employees,
  departments,
  attendanceLogs,
  leaveRequests,
}: Props) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const deptName = useMemo(() => {
    if (currentEmployee.role === "hr" || currentEmployee.role === "admin") {
      return currentEmployee.department_name || "ทุกแผนกในองค์กร";
    }
    const d = departments.find((dep) => dep.id === currentEmployee.department_id);
    return d?.name || currentEmployee.department_name || "แผนกของคุณ";
  }, [currentEmployee, departments]);

  const summary = useMemo(() => {
    const isHrOrAdmin = currentEmployee.role === "hr" || currentEmployee.role === "admin";
    const teamMembers = employees.filter((e) => {
      if (e.status === "resigned" || e.employment_status === "resigned") return false;
      if (isHrOrAdmin) return true;
      if (currentEmployee.department_id) {
        return e.department_id === currentEmployee.department_id;
      }
      return e.manager_id === currentEmployee.id;
    });

    const onTimeList: Employee[] = [];
    const lateList: Array<{ emp: Employee; mins: number; time: string }> = [];
    const leaveList: Array<{ emp: Employee; type: string; reason: string }> = [];
    const pendingLeaveList: Array<{ emp: Employee; type: string; amount: string; reason: string }> = [];
    const absentList: Employee[] = [];

    for (const emp of teamMembers) {
      const todayIns = attendanceLogs.filter(
        (l) => l.employee_id === emp.id && toDateKey(l.work_date) === todayStr && l.action_type === "check_in"
      );
      const approvedLv = leaveRequests.find(
        (lv) =>
          lv.employee_id === emp.id &&
          lv.status === "approved" &&
          toDateKey(lv.start_date) <= todayStr &&
          toDateKey(lv.end_date) >= todayStr
      );
      const pendingLv = leaveRequests.find(
        (lv) =>
          lv.employee_id === emp.id &&
          lv.status === "pending" &&
          toDateKey(lv.start_date) <= todayStr &&
          toDateKey(lv.end_date) >= todayStr
      );

      if (todayIns.length > 0) {
        const firstIn = todayIns[todayIns.length - 1];
        if (firstIn.status === "late" || Number(firstIn.late_minutes || 0) > 0) {
          lateList.push({
            emp,
            mins: Number(firstIn.late_minutes || 0),
            time: getTimeHHMM(firstIn.timestamp),
          });
        } else {
          onTimeList.push(emp);
        }
      } else if (approvedLv) {
        leaveList.push({
          emp,
          type: approvedLv.leave_type_name,
          reason: approvedLv.reason || "-",
        });
      } else if (pendingLv) {
        pendingLeaveList.push({
          emp,
          type: pendingLv.leave_type_name,
          amount: `${pendingLv.amount} ${pendingLv.unit === "day" ? "วัน" : "ชม."}`,
          reason: pendingLv.reason || "-",
        });
      } else {
        absentList.push(emp);
      }
    }

    return {
      total: teamMembers.length,
      onTimeList,
      lateList,
      leaveList,
      pendingLeaveList,
      absentList,
    };
  }, [currentEmployee, employees, attendanceLogs, leaveRequests, todayStr]);

  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[125] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
            onClick={onClose}
          >
            <motion.div
              initial={{ scale: 0.92, y: 20, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.92, y: 16, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 25 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-[2rem] max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl border-4 border-white"
            >
              {/* Header */}
              <div className="bg-gradient-to-r from-indigo-600 via-sky-500 to-cyan-500 p-5 text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/20 border border-white/40 flex items-center justify-center shrink-0">
                    <BellRing className="w-5 h-5 text-amber-200 animate-bounce" />
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-black uppercase">
                      <Sparkles className="w-3 h-3 text-amber-200" />
                      รายงานสรุปอัตโนมัติประจำวัน
                    </span>
                    <h3 className="text-base sm:text-lg font-black mt-0.5">
                      สรุปสถานะพนักงาน: {deptName}
                    </h3>
                    <p className="text-[11px] text-white/85">ประจำวันที่ {formatThaiDate(todayStr)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-full bg-white/20 hover:bg-white/30 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
                {/* Mini Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-center">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto mb-1" />
                    <p className="text-lg font-black text-emerald-700">{summary.onTimeList.length}</p>
                    <p className="text-[11px] font-bold text-emerald-800">มาปกติ</p>
                  </div>
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-center">
                    <Clock className="w-4 h-4 text-amber-600 mx-auto mb-1" />
                    <p className="text-lg font-black text-amber-700">{summary.lateList.length}</p>
                    <p className="text-[11px] font-bold text-amber-800">มาสาย</p>
                  </div>
                  <div className="rounded-2xl bg-cyan-50 border border-cyan-200 p-3 text-center">
                    <CalendarOff className="w-4 h-4 text-cyan-600 mx-auto mb-1" />
                    <p className="text-lg font-black text-cyan-700">{summary.leaveList.length}</p>
                    <p className="text-[11px] font-bold text-cyan-800">ลางาน</p>
                  </div>
                  <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-center">
                    <UserX className="w-4 h-4 text-rose-600 mx-auto mb-1" />
                    <p className="text-lg font-black text-rose-700">{summary.absentList.length}</p>
                    <p className="text-[11px] font-bold text-rose-800">ขาด/ยังไม่ลงเวลา</p>
                  </div>
                </div>

                {/* Late Details */}
                <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-2">
                  <p className="font-extrabold text-amber-900 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    พนักงานที่มาสาย ({summary.lateList.length} คน)
                  </p>
                  {summary.lateList.length === 0 ? (
                    <p className="text-slate-500">ไม่มีพนักงานมาสายในวันนี้</p>
                  ) : (
                    <ul className="space-y-1">
                      {summary.lateList.map((item) => (
                        <li key={item.emp.id} className="flex items-center justify-between bg-white/80 rounded-xl px-3 py-1.5">
                          <span className="font-bold text-slate-800 flex items-center gap-1.5">
                            <EmployeeNameDisplay employee={item.emp} />
                            <span className="text-slate-500 font-semibold">({item.emp.emp_code})</span>
                          </span>
                          <span className="font-extrabold text-amber-700">
                            เข้า {item.time} น. • สาย {item.mins} นาที
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Leave & Pending Leave Details */}
                <div className="rounded-2xl border border-cyan-200 bg-cyan-50/50 p-3.5 space-y-2">
                  <p className="font-extrabold text-cyan-900 flex items-center gap-1.5">
                    <CalendarOff className="w-4 h-4 text-cyan-600" />
                    พนักงานที่ลางาน / แจ้งขอลา ({summary.leaveList.length + summary.pendingLeaveList.length} คน)
                  </p>
                  {summary.leaveList.length === 0 && summary.pendingLeaveList.length === 0 ? (
                    <p className="text-slate-500">ไม่มีพนักงานลางานในวันนี้</p>
                  ) : (
                    <ul className="space-y-1">
                      {summary.leaveList.map((item) => (
                        <li key={item.emp.id} className="flex flex-wrap items-center justify-between gap-2 bg-white/80 rounded-xl px-3 py-1.5">
                          <span className="font-bold text-slate-800 flex items-center gap-1.5">
                            <EmployeeNameDisplay employee={item.emp} />
                            <span>— {item.type}</span>
                          </span>
                          <span className="text-cyan-700 font-semibold">
                            อนุมัติแล้ว ({item.reason})
                          </span>
                        </li>
                      ))}
                      {summary.pendingLeaveList.map((item) => (
                        <li key={`p-${item.emp.id}`} className="flex flex-wrap items-center justify-between gap-2 bg-violet-50 rounded-xl px-3 py-1.5 border border-violet-200">
                          <span className="font-bold text-slate-800 flex items-center gap-1.5">
                            <Hourglass className="w-3.5 h-3.5 text-violet-600 shrink-0" />
                            <EmployeeNameDisplay employee={item.emp} />
                            <span>— {item.type} ({item.amount})</span>
                          </span>
                          <span className="text-violet-700 font-extrabold">
                            รออนุมัติ ({item.reason})
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Absent Details */}
                <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3.5 space-y-2">
                  <p className="font-extrabold text-rose-900 flex items-center gap-1.5">
                    <UserX className="w-4 h-4 text-rose-600" />
                    ขาดงาน / ยังไม่ลงเวลา ({summary.absentList.length} คน)
                  </p>
                  {summary.absentList.length === 0 ? (
                    <p className="text-slate-500">พนักงานทุกคนลงเวลาหรือแจ้งลาครบถ้วนแล้ว</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {summary.absentList.slice(0, 15).map((emp) => (
                        <span
                          key={emp.id}
                          className="rounded-full bg-white border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-800"
                        >
                          {emp.full_name} ({emp.emp_code})
                        </span>
                      ))}
                      {summary.absentList.length > 15 && (
                        <span className="rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-extrabold text-rose-800">
                          +{summary.absentList.length - 15} คน (ดูทั้งหมดใน Dashboard)
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 px-5 py-2.5 text-xs font-bold"
                >
                  รับทราบ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToDashboard();
                  }}
                  className="rounded-full bg-gradient-to-r from-indigo-600 to-sky-500 text-white px-5 py-2.5 text-xs font-extrabold shadow-lg flex items-center gap-1.5"
                >
                  <BarChart3 className="w-4 h-4" />
                  เปิด Dashboard สรุปเวลาเต็มรูปแบบ
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
}
