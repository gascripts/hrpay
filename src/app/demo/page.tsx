"use client";
import { AnimeTabBanner } from "@/components/AnimeTabBanner";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import { useCallback, useEffect, useState } from "react";
import {
  Users,
  Database,
  Play,
  CheckCircle2,
  CalendarRange,
  Building2,
  Sparkles,
  ArrowUpRight,
} from "lucide-react";
import { Employee } from "@/types/hr";
import { formatCurrency } from "@/lib/utils";
import { EmployeeAvatar } from "@/components/EmployeeAvatar";

export default function DemoSandboxPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companyName, setCompanyName] = useState("บริษัท ตัวอย่าง โซลูชันส์ จำกัด");
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadDemoData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      const data = await res.json();
      if (data.ok) {
        setEmployees(data.employees || []);
        if (data.companies?.[0]?.name) {
          setCompanyName(data.companies[0].name);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDemoData();
  }, [loadDemoData]);

  const handleSeedOneMonth = async () => {
    setSeeding(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/demo-seed", { method: "POST" });
      const data = await res.json();
      if (data.ok) {
        setStatusMsg(
          `สร้างข้อมูลจำลอง 1 เดือน (${data.period}) สำหรับพนักงาน ${data.employeeCount} คนพร้อมรูปโปรไฟล์เรียบร้อยแล้ว!`
        );
        await loadDemoData();
      } else {
        setStatusMsg(`เกิดข้อผิดพลาด: ${data.error || "ไม่สามารถสร้างข้อมูลจำลองได้"}`);
      }
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-8 text-xs">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Hero Banner */}
        <div className="rounded-[2.25rem] bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-600 p-6 sm:p-8 text-white shadow-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> HRPay Pulse • 1-Month Demo Sandbox (30 Staff)
            </span>
            <h1 className="text-2xl sm:text-3xl font-black">{companyName}</h1>
            <p className="text-xs sm:text-sm text-sky-100 max-w-2xl">
              ชุดทดลองใช้งานครบวงจร 1 เดือนเต็ม (งวด 26/09/2026 – 25/10/2026) พนักงาน 30 คนครบทุกแผนก พร้อมรูปโปรไฟล์ ข้อมูลเงินเดือน ประกันสังคม ภาษี และกระบวนการทำงานทุกรูปแบบ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedOneMonth}
              className="inline-flex items-center gap-2 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 px-6 py-3 font-black shadow-lg disabled:opacity-50"
            >
              <Database className="w-4 h-4" />
              <span>{seeding ? "กำลังสร้างข้อมูล 30 คน..." : "สร้าง/รีเฟรชข้อมูลจำลอง 1 เดือน"}</span>
            </button>

            <a
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full bg-white text-slate-900 px-5 py-3 font-extrabold shadow"
            >
              <span>เข้าสู่ระบบหลัก</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-emerald-900 font-extrabold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* 1-Month Process Overview */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            {
              title: "1. ลงเวลาตลอด 1 เดือน",
              desc: "มีทั้งลงเวลาตรงเวลา มาสาย ลงเวลาไม่ครบคู่ และมาทำงานวันหยุด พร้อมคำขอลงเวลาย้อนหลัง",
            },
            {
              title: "2. ลา • WFH • OT • เบิกจ่าย",
              desc: "จำลองคำขอลาพักร้อน ลาป่วย ลา WFH ขอทำ OT และเบิกค่าใช้จ่ายที่รออนุมัติและอนุมัติแล้ว",
            },
            {
              title: "3. หน่วยธุรกิจ & ทดลองงาน",
              desc: "มีพนักงานประจำและพนักงานทดลองงาน 5 คน พร้อมประวัติการศึกษา ทักษะ และ Portfolio",
            },
            {
              title: "4. เงินเดือน • ภาษี • ปิดงวด",
              desc: "คำนวณเงินเดือน OT ประกันสังคม ภาษี ภ.ง.ด.1 ปิดงวดบัญชี และส่งออกไฟล์/50 ทวิได้ครบ",
            },
          ].map((card) => (
            <div key={card.title} className="rounded-3xl bg-white border border-slate-200 p-5 space-y-1.5 shadow-sm">
              <p className="font-black text-slate-900 text-sm">{card.title}</p>
              <p className="text-slate-600 leading-relaxed">{card.desc}</p>
            </div>
          ))}
        </div>

        {/* 30 Employees Directory with Avatars */}
        <div className="rounded-3xl bg-white border border-slate-200 p-6 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-black text-slate-900 text-base flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-600" />
              รายชื่อพนักงานในระบบจำลอง ({employees.length} คน)
            </h2>
            <span className="inline-flex items-center gap-1.5 text-slate-500 font-semibold">
              <CalendarRange className="w-4 h-4 text-blue-600" /> งวดบัญชี: 26/09/2026 – 25/10/2026
            </span>
          </div>

          {loading ? (
            <LoadingSpinner />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {employees.map((emp) => (
                <div
                  key={emp.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 flex items-center justify-between gap-3 hover:bg-white hover:shadow transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <EmployeeAvatar employee={emp} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-extrabold text-indigo-600 text-[11px]">
                          {emp.emp_code}
                        </span>
                        <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[9px] font-extrabold uppercase text-slate-700">
                          {emp.role}
                        </span>
                      </div>
                      <p className="font-extrabold text-slate-900 text-sm truncate mt-0.5">
                        {emp.full_name}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {emp.position || "-"} • {emp.department_name || "-"}
                      </p>
                      <p className="text-[11px] font-bold text-emerald-700 mt-0.5">
                        ฐานเงินเดือน {formatCurrency(emp.base_salary || 0)}
                      </p>
                    </div>
                  </div>

                  <a
                    href="/"
                    className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-900 hover:bg-indigo-600 text-white px-3 py-1.5 text-[11px] font-bold transition"
                  >
                    <Play className="w-3 h-3" /> ทดลอง
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Note */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-2">
          <span className="flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-indigo-600" /> {companyName} • Demo URL: <strong className="font-mono">/demo</strong>
          </span>
          <span>กดปุ่ม &ldquo;สร้าง/รีเฟรชข้อมูลจำลอง 1 เดือน&rdquo; เพื่อเติมข้อมูล 30 คนลงฐานข้อมูลทันที</span>
        </div>
      </div>
    </div>
  );
}