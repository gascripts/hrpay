"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  BarChart3,
  Download,
  Printer,
  Users,
  CheckCircle2,
  Clock,
  UserX,
  CalendarOff,
  Hourglass,
  Eye,
  Building2,
  Filter,
  Sparkles,
  X,
  BellRing,
} from "lucide-react";
import {
  AttendanceLog,
  Company,
  Department,
  Employee,
  LeaveRequest,
  OvertimeRequest,
} from "@/types/hr";
import { formatThaiDate } from "@/lib/utils";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { EmployeeAttendanceDetailModal } from "./EmployeeAttendanceDetailModal";
import { ModalPortal } from "./ModalPortal";

interface Props {
  currentEmployee: Employee;
  employees: Employee[];
  departments: Department[];
  companies: Company[];
  attendanceLogs: AttendanceLog[];
  leaveRequests: LeaveRequest[];
  overtimeRequests?: OvertimeRequest[];
  onOpenManagerSummary?: () => void;
}

type PeriodMode = "daily" | "weekly" | "monthly";

type EmpDayStatus = "on_time" | "late" | "leave" | "pending_leave" | "absent";

interface EmpSummaryRow {
  employee: Employee;
  status: EmpDayStatus;
  statusLabel: string;
  checkInTime: string;
  checkOutTime: string;
  lateMinutes: number;
  leaveDetail: string;
  presentDays: number;
  lateDays: number;
  leaveDays: number;
  absentDays: number;
  pendingLeaves: number;
}

const PIE_COLORS: Record<string, string> = {
  มาปกติ: "#10b981",
  มาสาย: "#f59e0b",
  ลางาน: "#06b6d4",
  รออนุมัติ: "#8b5cf6",
  ขาดงาน: "#f43f5e",
};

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

export function AttendanceAnalyticsDashboard({
  currentEmployee,
  employees,
  departments,
  companies,
  attendanceLogs,
  leaveRequests,
  overtimeRequests = [],
  onOpenManagerSummary,
}: Props) {
  const [periodMode, setPeriodMode] = useState<PeriodMode>("daily");
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [filterDeptId, setFilterDeptId] = useState<string>(() =>
    currentEmployee.role === "manager" && currentEmployee.department_id
      ? String(currentEmployee.department_id)
      : "all"
  );
  const [filterCompanyId, setFilterCompanyId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [detailEmployee, setDetailEmployee] = useState<Employee | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  // Active employees filtered by department & company
  const filteredEmployees = useMemo(() => {
    return employees.filter((e) => {
      if (e.status === "resigned" || e.employment_status === "resigned") return false;
      if (filterDeptId !== "all" && String(e.department_id) !== filterDeptId) return false;
      if (filterCompanyId !== "all" && String(e.company_id || 1) !== filterCompanyId) return false;
      return true;
    });
  }, [employees, filterDeptId, filterCompanyId]);

  // Date range based on periodMode
  const dateRange = useMemo(() => {
    if (periodMode === "daily") {
      return { start: selectedDate, end: selectedDate, days: [selectedDate] };
    }
    if (periodMode === "weekly") {
      const endD = new Date(selectedDate);
      const days: string[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(endD);
        d.setDate(endD.getDate() - i);
        days.push(d.toISOString().slice(0, 10));
      }
      return { start: days[0], end: days[days.length - 1], days };
    }
    // monthly
    const [yr, mo] = selectedMonth.split("-").map(Number);
    const daysInMonth = new Date(yr, mo, 0).getDate();
    const todayStr = new Date().toISOString().slice(0, 10);
    const days: string[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const ds = `${selectedMonth}-${String(day).padStart(2, "0")}`;
      if (ds <= todayStr || selectedMonth !== todayStr.slice(0, 7)) {
        days.push(ds);
      }
    }
    if (days.length === 0) days.push(todayStr);
    return { start: days[0], end: days[days.length - 1], days };
  }, [periodMode, selectedDate, selectedMonth]);

  // Build per-employee summary
  const employeeRows: EmpSummaryRow[] = useMemo(() => {
    return filteredEmployees.map((emp) => {
      const empLogs = attendanceLogs.filter((l) => l.employee_id === emp.id);
      const empLeaves = leaveRequests.filter((l) => l.employee_id === emp.id);

      let presentDays = 0;
      let lateDays = 0;
      let leaveDays = 0;
      let absentDays = 0;
      let totalLateMins = 0;

      for (const day of dateRange.days) {
        const dayCheckIns = empLogs.filter(
          (l) => toDateKey(l.work_date) === day && l.action_type === "check_in"
        );
        const approvedLeave = empLeaves.find(
          (lv) =>
            lv.status === "approved" &&
            toDateKey(lv.start_date) <= day &&
            toDateKey(lv.end_date) >= day
        );

        if (dayCheckIns.length > 0) {
          presentDays += 1;
          const lateLog = dayCheckIns.find((l) => l.status === "late" || Number(l.late_minutes || 0) > 0);
          if (lateLog) {
            lateDays += 1;
            totalLateMins += Number(lateLog.late_minutes || 0);
          }
        } else if (approvedLeave) {
          leaveDays += 1;
        } else {
          const dow = new Date(day).getDay();
          if (dow !== 0 && dow !== 6) {
            absentDays += 1;
          }
        }
      }

      const pendingLeaves = empLeaves.filter((lv) => lv.status === "pending").length;

      // Status for the primary target date (selectedDate in daily/weekly, or latest day in monthly)
      const targetDay = periodMode === "monthly" ? dateRange.end : selectedDate;
      const targetCheckIns = empLogs.filter(
        (l) => toDateKey(l.work_date) === targetDay && l.action_type === "check_in"
      );
      const targetCheckOuts = empLogs.filter(
        (l) => toDateKey(l.work_date) === targetDay && l.action_type === "check_out"
      );
      const targetApprovedLeave = empLeaves.find(
        (lv) =>
          lv.status === "approved" &&
          toDateKey(lv.start_date) <= targetDay &&
          toDateKey(lv.end_date) >= targetDay
      );
      const targetPendingLeave = empLeaves.find(
        (lv) =>
          lv.status === "pending" &&
          toDateKey(lv.start_date) <= targetDay &&
          toDateKey(lv.end_date) >= targetDay
      );

      let status: EmpDayStatus = "absent";
      let statusLabel = "ขาดงาน";
      let lateMinutes = 0;
      let leaveDetail = "";

      if (targetCheckIns.length > 0) {
        const firstIn = targetCheckIns[targetCheckIns.length - 1];
        if (firstIn.status === "late" || Number(firstIn.late_minutes || 0) > 0) {
          status = "late";
          lateMinutes = Number(firstIn.late_minutes || 0);
          statusLabel = `มาสาย ${lateMinutes} น.`;
        } else {
          status = "on_time";
          statusLabel = firstIn.status === "wfh" ? "WFH ปกติ" : "มาปกติ";
        }
      } else if (targetApprovedLeave) {
        status = "leave";
        statusLabel = `ลา (${targetApprovedLeave.leave_type_name})`;
        leaveDetail = targetApprovedLeave.reason || targetApprovedLeave.leave_type_name;
      } else if (targetPendingLeave) {
        status = "pending_leave";
        statusLabel = `แจ้งขอลา (รออนุมัติ)`;
        leaveDetail = `${targetPendingLeave.leave_type_name}: ${targetPendingLeave.reason || "-"}`;
      }

      const checkInTime =
        targetCheckIns.length > 0
          ? getTimeHHMM(targetCheckIns[targetCheckIns.length - 1].timestamp)
          : "-";
      const checkOutTime =
        targetCheckOuts.length > 0 ? getTimeHHMM(targetCheckOuts[0].timestamp) : "-";

      return {
        employee: emp,
        status,
        statusLabel,
        checkInTime,
        checkOutTime,
        lateMinutes: periodMode === "daily" ? lateMinutes : totalLateMins,
        leaveDetail,
        presentDays,
        lateDays,
        leaveDays,
        absentDays,
        pendingLeaves,
      };
    });
  }, [filteredEmployees, attendanceLogs, leaveRequests, dateRange, periodMode, selectedDate]);

  // KPI Totals
  const kpi = useMemo(() => {
    const total = employeeRows.length;
    const onTime = employeeRows.filter((r) => r.status === "on_time").length;
    const late = employeeRows.filter((r) => r.status === "late").length;
    const leave = employeeRows.filter((r) => r.status === "leave").length;
    const pendingLeave = employeeRows.filter((r) => r.status === "pending_leave").length;
    const absent = employeeRows.filter((r) => r.status === "absent").length;
    const pendingAllLeaves = leaveRequests.filter(
      (lv) =>
        lv.status === "pending" &&
        filteredEmployees.some((e) => e.id === lv.employee_id)
    ).length;
    const pendingOt = overtimeRequests.filter(
      (ot) =>
        ot.status === "pending" &&
        filteredEmployees.some((e) => e.id === ot.employee_id)
    ).length;

    return {
      total,
      onTime,
      late,
      leave,
      pendingLeave,
      absent,
      pendingApprovals: pendingAllLeaves + pendingOt,
    };
  }, [employeeRows, leaveRequests, overtimeRequests, filteredEmployees]);

  // Donut Chart Data
  const donutData = useMemo(() => {
    return [
      { name: "มาปกติ", value: kpi.onTime },
      { name: "มาสาย", value: kpi.late },
      { name: "ลางาน", value: kpi.leave },
      { name: "รออนุมัติ", value: kpi.pendingLeave },
      { name: "ขาดงาน", value: kpi.absent },
    ].filter((d) => d.value > 0);
  }, [kpi]);

  // Line Chart Trend Data across dateRange.days
  const trendData = useMemo(() => {
    const daysToShow = dateRange.days.slice(-14);
    return daysToShow.map((day) => {
      let onTime = 0;
      let late = 0;
      let leave = 0;
      let absent = 0;
      const dow = new Date(day).getDay();
      const isWeekend = dow === 0 || dow === 6;

      for (const emp of filteredEmployees) {
        const dayIns = attendanceLogs.filter(
          (l) => l.employee_id === emp.id && toDateKey(l.work_date) === day && l.action_type === "check_in"
        );
        const approvedLv = leaveRequests.find(
          (lv) =>
            lv.employee_id === emp.id &&
            lv.status === "approved" &&
            toDateKey(lv.start_date) <= day &&
            toDateKey(lv.end_date) >= day
        );
        if (dayIns.length > 0) {
          const isLate = dayIns.some((l) => l.status === "late" || Number(l.late_minutes || 0) > 0);
          if (isLate) late += 1;
          else onTime += 1;
        } else if (approvedLv) {
          leave += 1;
        } else if (!isWeekend) {
          absent += 1;
        }
      }

      return {
        date: day.slice(5),
        มาปกติ: onTime,
        มาสาย: late,
        ลางาน: leave,
        ขาดงาน: absent,
      };
    });
  }, [dateRange.days, filteredEmployees, attendanceLogs, leaveRequests]);

  // Department Breakdown Data (Bar Chart + Department Table)
  const departmentSummary = useMemo(() => {
    return departments
      .map((dept) => {
        const rows = employeeRows.filter((r) => r.employee.department_id === dept.id);
        const total = rows.length;
        const onTime = rows.filter((r) => r.status === "on_time").length;
        const late = rows.filter((r) => r.status === "late").length;
        const leave = rows.filter((r) => r.status === "leave").length;
        const pending = rows.filter((r) => r.status === "pending_leave").length;
        const absent = rows.filter((r) => r.status === "absent").length;
        const attendanceRate = total > 0 ? Math.round(((onTime + late) / total) * 100) : 0;

        return {
          department: dept,
          name: dept.name.split("(")[0].trim(),
          total,
          มาปกติ: onTime,
          มาสาย: late,
          ลางาน: leave,
          รออนุมัติ: pending,
          ขาดงาน: absent,
          attendanceRate,
        };
      })
      .filter((d) => d.total > 0);
  }, [departments, employeeRows]);

  const visibleRows = useMemo(() => {
    if (statusFilter === "all") return employeeRows;
    return employeeRows.filter((r) => r.status === statusFilter);
  }, [employeeRows, statusFilter]);

  // Pending Leave Requests list
  const pendingLeaveList = useMemo(() => {
    return leaveRequests.filter(
      (lv) =>
        lv.status === "pending" &&
        filteredEmployees.some((e) => e.id === lv.employee_id)
    );
  }, [leaveRequests, filteredEmployees]);

  // Export CSV with Thai UTF-8 BOM
  const handleExportCsv = () => {
    const headers = [
      "รหัสพนักงาน",
      "ชื่อ-นามสกุล",
      "แผนก",
      "บริษัท/สาขา",
      "สถานะ",
      "เวลาเข้า",
      "เวลาออก",
      "สาย(นาที)",
      "มาทำงาน(วัน)",
      "สาย(ครั้ง)",
      "ลา(วัน)",
      "ขาด(วัน)",
      "หมายเหตุ",
    ];
    const rows = visibleRows.map((r) => [
      `"${r.employee.emp_code}"`,
      `"${r.employee.full_name}"`,
      `"${r.employee.department_name || "-"}"`,
      `"${r.employee.company_name || "สำนักงานใหญ่"}"`,
      `"${r.statusLabel}"`,
      `"${r.checkInTime}"`,
      `"${r.checkOutTime}"`,
      r.lateMinutes,
      r.presentDays,
      r.lateDays,
      r.leaveDays,
      r.absentDays,
      `"${(r.leaveDetail || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-report-${periodMode}-${periodMode === "monthly" ? selectedMonth : selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* HEADER + CONTROLS */}
      <div className="app-enterprise-skin p-5 sm:p-7 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-[11px] font-extrabold">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              ATTENDANCE ANALYTICS & EXECUTIVE REPORT
            </span>
            <h2 className="text-xl sm:text-2xl font-black mt-2 flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-cyan-300" />
              แดชบอร์ดสรุปการลงเวลา ขาด ลา มาสาย
            </h2>
            <p className="text-xs sm:text-sm text-white/85 mt-1">
              วิเคราะห์รายวัน รายสัปดาห์ รายเดือน แยกตามแผนก พร้อมส่งออกรายงาน CSV / PDF
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenManagerSummary && (
              <button
                type="button"
                onClick={onOpenManagerSummary}
                className="rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3.5 py-2 text-xs font-black flex items-center gap-1.5 shadow-lg transition"
              >
                <BellRing className="w-4 h-4" />
                สรุปแจ้งเตือนหัวหน้าแผนก
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className="rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-white px-3.5 py-2 text-xs font-extrabold flex items-center gap-1.5 shadow-lg transition"
            >
              <Download className="w-4 h-4" />
              ส่งออก CSV
            </button>
            <button
              type="button"
              onClick={() => setPdfModalOpen(true)}
              className="rounded-2xl bg-white text-indigo-700 hover:bg-indigo-50 px-3.5 py-2 text-xs font-extrabold flex items-center gap-1.5 shadow-lg transition"
            >
              <Printer className="w-4 h-4" />
              รายงาน PDF / พิมพ์
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs text-slate-800">
          <div className="flex rounded-2xl bg-white/95 p-1 shadow-xs">
            {(
              [
                { id: "daily", label: "รายวัน" },
                { id: "weekly", label: "รายสัปดาห์" },
                { id: "monthly", label: "รายเดือน" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPeriodMode(m.id)}
                className={`flex-1 rounded-xl py-1.5 font-extrabold transition ${
                  periodMode === m.id
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {periodMode === "monthly" ? (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-2xl bg-white/95 px-3 py-2 font-bold border-0"
            />
          ) : (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-2xl bg-white/95 px-3 py-2 font-bold border-0"
            />
          )}

          <select
            value={filterDeptId}
            onChange={(e) => setFilterDeptId(e.target.value)}
            className="rounded-2xl bg-white/95 px-3 py-2 font-bold border-0"
          >
            <option value="all">ทุกแผนก ({departments.length})</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={filterCompanyId}
            onChange={(e) => setFilterCompanyId(e.target.value)}
            className="rounded-2xl bg-white/95 px-3 py-2 font-bold border-0"
          >
            <option value="all">ทุกบริษัท / สาขา</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.branch_name ? `(${c.branch_name})` : ""}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-2xl bg-white/95 px-3 py-2 font-bold border-0"
          >
            <option value="all">ทุกสถานะ ({employeeRows.length})</option>
            <option value="on_time">มาปกติ ({kpi.onTime})</option>
            <option value="late">มาสาย ({kpi.late})</option>
            <option value="leave">ลางาน ({kpi.leave})</option>
            <option value="pending_leave">รออนุมัติ ({kpi.pendingLeave})</option>
            <option value="absent">ขาดงาน ({kpi.absent})</option>
          </select>
        </div>
      </div>

      {/* KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: "พนักงานทั้งหมด",
            value: kpi.total,
            sub: "คนในขอบเขต",
            icon: Users,
            color: "from-slate-700 to-slate-900",
          },
          {
            label: "มาปกติ / WFH",
            value: kpi.onTime,
            sub: `${kpi.total ? Math.round((kpi.onTime / kpi.total) * 100) : 0}% ของทั้งหมด`,
            icon: CheckCircle2,
            color: "from-emerald-500 to-teal-600",
          },
          {
            label: "มาสาย",
            value: kpi.late,
            sub: "เกินเวลาเข้ากะ",
            icon: Clock,
            color: "from-amber-500 to-orange-500",
          },
          {
            label: "ลางาน (อนุมัติ)",
            value: kpi.leave,
            sub: "มีใบลาอนุมัติ",
            icon: CalendarOff,
            color: "from-cyan-500 to-sky-600",
          },
          {
            label: "ขาดงาน",
            value: kpi.absent,
            sub: "ยังไม่ลงเวลา/ไม่ลา",
            icon: UserX,
            color: "from-rose-500 to-pink-600",
          },
          {
            label: "คำขอรออนุมัติ",
            value: kpi.pendingApprovals,
            sub: "ลา + OT รอตรวจ",
            icon: Hourglass,
            color: "from-violet-500 to-indigo-600",
          },
        ].map((card, idx) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="glass-card p-4 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-slate-500">{card.label}</span>
                <div className={`w-8 h-8 rounded-xl bg-gradient-to-br ${card.color} text-white flex items-center justify-center shadow-sm`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div>
                <p className="text-2xl font-black text-slate-900 tabular-nums">{card.value}</p>
                <p className="text-[10px] font-bold text-slate-400 mt-0.5">{card.sub}</p>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* CHARTS ROW 1: LINE CHART + DONUT CHART */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 glass-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-extrabold text-slate-800 text-sm sm:text-base">
                กราฟเส้นเปรียบเทียบแนวโน้มการลงเวลา ({periodMode === "daily" ? "ย้อนหลัง" : periodMode === "weekly" ? "7 วัน" : "รายเดือน"})
              </h3>
              <p className="text-[11px] text-slate-500">เปรียบเทียบจำนวนพนักงาน มาปกติ / มาสาย / ลางาน / ขาดงาน</p>
            </div>
          </div>
          <div className="h-64 sm:h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="มาปกติ" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="มาสาย" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="ลางาน" stroke="#06b6d4" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="ขาดงาน" stroke="#f43f5e" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 glass-card p-5 space-y-3">
          <div>
            <h3 className="font-extrabold text-slate-800 text-sm sm:text-base">สัดส่วนสถานะพนักงาน (Donut)</h3>
            <p className="text-[11px] text-slate-500">วันที่ {formatThaiDate(selectedDate)}</p>
          </div>
          <div className="h-64 sm:h-72 w-full">
            {donutData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                ไม่มีข้อมูลสำหรับแสดงกราฟ
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={4}
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.name} fill={PIE_COLORS[entry.name] || "#6366f1"} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* CHARTS ROW 2: BAR CHART BY DEPARTMENT + DEPARTMENT TABLE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 glass-card p-5 space-y-3">
          <div>
            <h3 className="font-extrabold text-slate-800 text-sm sm:text-base">
              กราฟแท่งเปรียบเทียบรายแผนก
            </h3>
            <p className="text-[11px] text-slate-500">จำนวน มาปกติ / มาสาย / ลา / ขาด แยกแต่ละแผนก</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={departmentSummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="มาปกติ" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                <Bar dataKey="มาสาย" stackId="a" fill="#f59e0b" />
                <Bar dataKey="ลางาน" stackId="a" fill="#06b6d4" />
                <Bar dataKey="ขาดงาน" stackId="a" fill="#f43f5e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 glass-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-extrabold text-slate-800 text-sm sm:text-base flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-indigo-600" />
                ตารางสรุปแยกตามแผนก
              </h3>
              <p className="text-[11px] text-slate-500">คลิกที่แผนกเพื่อกรองดูรายชื่อพนักงานในแผนกนั้น</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2 pr-3">แผนก</th>
                  <th className="py-2 px-2 text-center">ทั้งหมด</th>
                  <th className="py-2 px-2 text-center text-emerald-700">ปกติ</th>
                  <th className="py-2 px-2 text-center text-amber-700">สาย</th>
                  <th className="py-2 px-2 text-center text-cyan-700">ลา</th>
                  <th className="py-2 px-2 text-center text-rose-700">ขาด</th>
                  <th className="py-2 pl-2 text-right">อัตราเข้างาน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departmentSummary.map((d) => (
                  <tr
                    key={d.department.id}
                    onClick={() => setFilterDeptId(String(d.department.id))}
                    className="hover:bg-sky-50/70 cursor-pointer transition"
                  >
                    <td className="py-2.5 pr-3 font-bold text-slate-800">{d.department.name}</td>
                    <td className="py-2.5 px-2 text-center font-bold">{d.total}</td>
                    <td className="py-2.5 px-2 text-center font-bold text-emerald-600">{d.มาปกติ}</td>
                    <td className="py-2.5 px-2 text-center font-bold text-amber-600">{d.มาสาย}</td>
                    <td className="py-2.5 px-2 text-center font-bold text-cyan-600">{d.ลางาน}</td>
                    <td className="py-2.5 px-2 text-center font-bold text-rose-600">{d.ขาดงาน}</td>
                    <td className="py-2.5 pl-2 text-right font-black text-indigo-600">
                      {d.attendanceRate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* PENDING LEAVE REQUESTS ALERT LIST */}
      {pendingLeaveList.length > 0 && (
        <div className="glass-card p-5 space-y-3 border-amber-200/80">
          <h3 className="font-extrabold text-amber-900 text-sm flex items-center gap-2">
            <Hourglass className="w-4 h-4 text-amber-600" />
            รายการแจ้งขอลาที่รออนุมัติ ({pendingLeaveList.length} รายการ)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {pendingLeaveList.slice(0, 9).map((lv) => (
              <div
                key={lv.id}
                className="rounded-2xl bg-amber-50/80 border border-amber-200 p-3 flex items-start justify-between gap-2"
              >
                <div>
                  <p className="font-extrabold text-slate-900">
                    {lv.employee_name || `พนักงาน #${lv.employee_id}`}
                  </p>
                  <p className="text-[11px] font-bold text-amber-800 mt-0.5">
                    {lv.leave_type_name} • {lv.amount} {lv.unit === "day" ? "วัน" : "ชม."}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                    {formatThaiDate(lv.start_date)} — {lv.reason || "-"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-200/80 text-amber-900 px-2 py-0.5 text-[10px] font-black">
                  รออนุมัติ
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* EMPLOYEE DETAIL TABLE */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-slate-800 text-sm sm:text-base flex items-center gap-2">
              <Filter className="w-4 h-4 text-sky-600" />
              รายละเอียดรายบุคคล ({visibleRows.length} คน)
            </h3>
            <p className="text-[11px] text-slate-500">
              กดปุ่ม &quot;ดูรายละเอียด&quot; เพื่อดูประวัติเวลาเข้า-ออกและรูปภาพหลักฐานรายบุคคล
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                <th className="py-2.5 pr-3">พนักงาน</th>
                <th className="py-2.5 px-2">แผนก / สาขา</th>
                <th className="py-2.5 px-2">สถานะ ({periodMode === "monthly" ? selectedMonth : formatThaiDate(selectedDate)})</th>
                <th className="py-2.5 px-2 text-center">เข้า - ออก</th>
                <th className="py-2.5 px-2 text-center">สรุปช่วง (มา/สาย/ลา/ขาด)</th>
                <th className="py-2.5 pl-2 text-right">รายละเอียด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.map((row) => {
                const badgeClass =
                  row.status === "on_time"
                    ? "bg-emerald-100 text-emerald-800"
                    : row.status === "late"
                    ? "bg-amber-100 text-amber-800"
                    : row.status === "leave"
                    ? "bg-cyan-100 text-cyan-800"
                    : row.status === "pending_leave"
                    ? "bg-violet-100 text-violet-800"
                    : "bg-rose-100 text-rose-800";

                return (
                  <tr key={row.employee.id} className="hover:bg-sky-50/50 transition perf-list-item">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <EmployeeAvatar employee={row.employee} size="sm" />
                        <div>
                          <p className="font-extrabold text-slate-900 leading-tight">
                            <EmployeeNameDisplay employee={row.employee} />
                          </p>
                          <p className="font-mono text-[10px] text-slate-400">{row.employee.emp_code}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2">
                      <p className="font-semibold text-slate-700">{row.employee.department_name || "-"}</p>
                      <p className="text-[10px] text-slate-400">{row.employee.company_name || "สำนักงานใหญ่"}</p>
                    </td>
                    <td className="py-3 px-2">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${badgeClass}`}>
                        {row.statusLabel}
                      </span>
                      {row.leaveDetail && (
                        <p className="text-[10px] text-slate-500 mt-0.5 max-w-[180px] truncate">
                          {row.leaveDetail}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-2 text-center font-mono font-bold text-slate-700 whitespace-nowrap">
                      {row.checkInTime} - {row.checkOutTime}
                    </td>
                    <td className="py-3 px-2 text-center whitespace-nowrap font-bold">
                      <span className="text-emerald-600">{row.presentDays}</span> /{" "}
                      <span className="text-amber-600">{row.lateDays}</span> /{" "}
                      <span className="text-cyan-600">{row.leaveDays}</span> /{" "}
                      <span className="text-rose-600">{row.absentDays}</span>
                    </td>
                    <td className="py-3 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() => setDetailEmployee(row.employee)}
                        className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 font-bold transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        ดูรายละเอียด
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* EMPLOYEE ATTENDANCE DETAIL MODAL */}
      <EmployeeAttendanceDetailModal
        employee={detailEmployee}
        attendanceLogs={attendanceLogs}
        defaultStartDate={dateRange.start}
        defaultEndDate={dateRange.end}
        onClose={() => setDetailEmployee(null)}
      />

      {/* PRINTABLE PDF REPORT MODAL */}
      <ModalPortal>
        <AnimatePresence>
          {pdfModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 print:bg-white print:p-0"
              onClick={() => setPdfModalOpen(false)}
            >
              <motion.div
                initial={{ scale: 0.94, y: 16, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.94, y: 16, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 26 }}
                onClick={(e) => e.stopPropagation()}
                className="font-formal-doc bg-white rounded-3xl max-w-4xl w-full max-h-[88vh] overflow-y-auto shadow-2xl border-2 border-white/80 print:shadow-none print:max-h-none print:rounded-none"
              >
                <div className="no-print p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 sticky top-0">
                  <h3 className="font-bold text-slate-800 text-sm">
                    รายงานสรุปการลงเวลาทำงาน (สำหรับพิมพ์ / บันทึก PDF)
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Printer className="w-4 h-4" /> พิมพ์ / บันทึก PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfModalOpen(false)}
                      className="p-2 rounded-xl hover:bg-slate-200 text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="p-6 sm:p-8 space-y-5 text-xs text-slate-800">
                  <div className="border-b-2 border-slate-800 pb-3 flex justify-between items-end">
                    <div>
                      <h2 className="text-lg font-extrabold">รายงานสรุปสถิติการลงเวลา ขาด ลา มาสาย</h2>
                      <p className="text-slate-500">
                        ช่วงรายงาน:{" "}
                        {periodMode === "monthly"
                          ? `ประจำเดือน ${selectedMonth}`
                          : periodMode === "weekly"
                          ? `รายสัปดาห์ (${dateRange.start} ถึง ${dateRange.end})`
                          : `ประจำวันที่ ${formatThaiDate(selectedDate)}`}
                      </p>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      ออกรายงานโดย: {currentEmployee.full_name}
                    </p>
                  </div>

                  <div className="grid grid-cols-5 gap-2 text-center">
                    <div className="border rounded-xl p-2.5">
                      <p className="text-slate-500">ทั้งหมด</p>
                      <p className="text-base font-extrabold">{kpi.total}</p>
                    </div>
                    <div className="border rounded-xl p-2.5">
                      <p className="text-emerald-700">มาปกติ</p>
                      <p className="text-base font-extrabold text-emerald-700">{kpi.onTime}</p>
                    </div>
                    <div className="border rounded-xl p-2.5">
                      <p className="text-amber-700">มาสาย</p>
                      <p className="text-base font-extrabold text-amber-700">{kpi.late}</p>
                    </div>
                    <div className="border rounded-xl p-2.5">
                      <p className="text-cyan-700">ลางาน</p>
                      <p className="text-base font-extrabold text-cyan-700">{kpi.leave}</p>
                    </div>
                    <div className="border rounded-xl p-2.5">
                      <p className="text-rose-700">ขาดงาน</p>
                      <p className="text-base font-extrabold text-rose-700">{kpi.absent}</p>
                    </div>
                  </div>

                  <table className="w-full border-collapse border border-slate-300 text-left">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="border border-slate-300 p-2">รหัส</th>
                        <th className="border border-slate-300 p-2">ชื่อ-นามสกุล</th>
                        <th className="border border-slate-300 p-2">แผนก</th>
                        <th className="border border-slate-300 p-2">สถานะ</th>
                        <th className="border border-slate-300 p-2 text-center">เข้า-ออก</th>
                        <th className="border border-slate-300 p-2 text-center">มา/สาย/ลา/ขาด</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((r) => (
                        <tr key={r.employee.id}>
                          <td className="border border-slate-300 p-2 font-mono">{r.employee.emp_code}</td>
                          <td className="border border-slate-300 p-2 font-bold">{r.employee.full_name}</td>
                          <td className="border border-slate-300 p-2">{r.employee.department_name || "-"}</td>
                          <td className="border border-slate-300 p-2">{r.statusLabel}</td>
                          <td className="border border-slate-300 p-2 text-center font-mono">
                            {r.checkInTime} - {r.checkOutTime}
                          </td>
                          <td className="border border-slate-300 p-2 text-center">
                            {r.presentDays}/{r.lateDays}/{r.leaveDays}/{r.absentDays}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </div>
  );
}
