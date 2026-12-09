"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  Printer,
  CheckCircle2,
} from "lucide-react";
import { Department, Employee, Shift } from "@/types/hr";

interface Props {
  activeModule?: "bu" | "restructure" | "onboarding" | "probation";
  currentEmployee: Employee;
  employees: Employee[];
  departments: Department[];
  shifts: Shift[];
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh?: () => Promise<void>;
}

export function OrganizationModulesPanel({
  activeModule = "bu",
  currentEmployee,
  employees,
  departments,
  shifts,
  onNotify,
  onRefresh,
}: Props) {
  const tab = activeModule;
  const [data, setData] = useState<Record<string, unknown>>({});

  // Forms
  const [jobForm, setJobForm] = useState({ code: "", title: "", minStaff: "1", maxStaff: "10" });
  const [tfForm, setTfForm] = useState({ name: "", shiftIds: [] as number[] });
  const [empJobForm, setEmpJobForm] = useState({
    employeeId: employees[0]?.id ? String(employees[0].id) : "",
    jobMasterId: "",
  });
  const [buForm, setBuForm] = useState({ code: "", name: "", timeFrameId: "" });

  const [restructForm, setRestructForm] = useState({
    employeeId: employees[0]?.id ? String(employees[0].id) : "",
    newDepartmentId: departments[0]?.id ? String(departments[0].id) : "",
    newPosition: "",
    orgLevel: "1",
    positionLevel: "1",
    effectiveDate: new Date().toISOString().slice(0, 10),
    applyImmediately: false,
  });

  // Probation bulk evaluation form
  const [probSelectedIds, setProbSelectedIds] = useState<number[]>([]);
  const [probDueDate, setProbDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [probReveal, setProbReveal] = useState(false);

  const loadSuite = useCallback(async () => {
    const res = await fetch("/api/payroll-suite?scope=org", { cache: "no-store" });
    const json = await res.json();
    if (json.ok) setData(json);
  }, []);

  useEffect(() => {
    loadSuite();
  }, [loadSuite]);

  const callApi = async (body: Record<string, unknown>, msg: string) => {
    const res = await fetch("/api/payroll-suite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (json.ok) {
      onNotify("สำเร็จ", msg, "success");
      await loadSuite();
      if (onRefresh) await onRefresh();
    }
  };

  const jobMasters = (data.jobMasters as Record<string, unknown>[]) || [];
  const timeFrames = (data.timeFrames as Record<string, unknown>[]) || [];
  const businessUnits = (data.businessUnits as Record<string, unknown>[]) || [];
  const restructurePlans = (data.restructurePlans as Record<string, unknown>[]) || [];
  const onboardingCourses = (data.onboardingCourses as Record<string, unknown>[]) || [];
  const probationReviews = (data.probationReviews as Record<string, unknown>[]) || [];

  // Group Probation Reviews by Due Window (เกินกำหนด / ภายใน 7 วัน / ภายใน 30 วัน / > 30 วัน)
  const groupedProbations = useMemo(() => {
    const now = new Date().setHours(0, 0, 0, 0);
    const groups = { overdue: [] as typeof probationReviews, within7: [] as typeof probationReviews, within30: [] as typeof probationReviews, over30: [] as typeof probationReviews };
    for (const p of probationReviews) {
      const due = new Date(String(p.due_date)).setHours(0, 0, 0, 0);
      const diffDays = Math.round((due - now) / 86400000);
      if (diffDays < 0) groups.overdue.push(p);
      else if (diffDays <= 7) groups.within7.push(p);
      else if (diffDays <= 30) groups.within30.push(p);
      else groups.over30.push(p);
    }
    return groups;
  }, [probationReviews]);

  return (
    <div className="space-y-6 text-xs">

      {/* 1. BUSINESS UNIT (Job Master, Time Frame, Employee With Job, Business Unit) */}
      {tab === "bu" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              callApi({ action: "upsert_job_master", ...jobForm }, "บันทึก Job Master เรียบร้อย");
              setJobForm({ code: "", title: "", minStaff: "1", maxStaff: "10" });
            }}
            className="glass-card p-6 space-y-3"
          >
            <h4 className="font-extrabold text-slate-900 text-sm">1. Job Master (กำหนดคนขั้นต่ำ - สูงสุดต่อ Job)</h4>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="รหัส Job (เช่น JOB-CS)"
                value={jobForm.code}
                onChange={(e) => setJobForm({ ...jobForm, code: e.target.value })}
                className="bg-white px-3 py-2 font-mono"
              />
              <input
                required
                placeholder="ชื่อ Job (เช่น พนักงานบริการลูกค้า)"
                value={jobForm.title}
                onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                className="bg-white px-3 py-2 font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-bold text-slate-600">จำนวนพนักงานขั้นต่ำ</label>
                <input
                  type="number"
                  min={1}
                  value={jobForm.minStaff}
                  onChange={(e) => setJobForm({ ...jobForm, minStaff: e.target.value })}
                  className="mt-1 w-full bg-white px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">จำนวนพนักงานสูงสุด</label>
                <input
                  type="number"
                  min={1}
                  value={jobForm.maxStaff}
                  onChange={(e) => setJobForm({ ...jobForm, maxStaff: e.target.value })}
                  className="mt-1 w-full bg-white px-3 py-2"
                />
              </div>
            </div>
            <button type="submit" className="rounded-full bg-indigo-600 text-white px-5 py-2 font-extrabold">
              <Plus className="w-3.5 h-3.5 inline mr-1" /> บันทึก Job Master
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              callApi({ action: "upsert_time_frame", ...tfForm }, "สร้างกลุ่มกะ Time Frame เรียบร้อย");
              setTfForm({ name: "", shiftIds: [] });
            }}
            className="glass-card p-6 space-y-3"
          >
            <h4 className="font-extrabold text-slate-900 text-sm">2. Time Frame (กลุ่มกะการทำงานหลายกะ)</h4>
            <input
              required
              placeholder="ชื่อ Time Frame (เช่น กลุ่มกะปฏิบัติการ 24 ชม.)"
              value={tfForm.name}
              onChange={(e) => setTfForm({ ...tfForm, name: e.target.value })}
              className="w-full bg-white px-3 py-2 font-bold"
            />
            <div className="flex flex-wrap gap-2">
              {shifts.map((s) => {
                const checked = tfForm.shiftIds.includes(Number(s.id));
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setTfForm({
                        ...tfForm,
                        shiftIds: checked
                          ? tfForm.shiftIds.filter((id) => id !== Number(s.id))
                          : [...tfForm.shiftIds, Number(s.id)],
                      })
                    }
                    className={`rounded-full px-3 py-1 font-bold border ${
                      checked ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-700"
                    }`}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
            <button type="submit" className="rounded-full bg-indigo-600 text-white px-5 py-2 font-extrabold">
              บันทึก Time Frame
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              callApi({ action: "assign_employee_job", ...empJobForm }, "ผูก Job ให้พนักงานเรียบร้อย");
            }}
            className="glass-card p-6 space-y-3"
          >
            <h4 className="font-extrabold text-slate-900 text-sm">3. Employee With Job (เลือก Job ให้พนักงาน)</h4>
            <select
              value={empJobForm.employeeId}
              onChange={(e) => setEmpJobForm({ ...empJobForm, employeeId: e.target.value })}
              className="w-full bg-white px-3 py-2 font-bold"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.emp_code})
                </option>
              ))}
            </select>
            <select
              required
              value={empJobForm.jobMasterId}
              onChange={(e) => setEmpJobForm({ ...empJobForm, jobMasterId: e.target.value })}
              className="w-full bg-white px-3 py-2 font-bold"
            >
              <option value="">-- เลือก Job Master --</option>
              {jobMasters.map((j) => (
                <option key={String(j.id)} value={String(j.id)}>
                  {String(j.code)} • {String(j.title)} (รับ {String(j.min_staff)}-{String(j.max_staff)} คน)
                </option>
              ))}
            </select>
            <button type="submit" className="rounded-full bg-emerald-600 text-white px-5 py-2 font-extrabold">
              บันทึกสิทธิ์ Job ของพนักงาน
            </button>
          </form>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              callApi(
                {
                  action: "upsert_business_unit",
                  ...buForm,
                  jobMasterIds: jobMasters.map((j) => Number(j.id)),
                },
                "สร้างหน่วยธุรกิจ (Business Unit) เรียบร้อย"
              );
              setBuForm({ code: "", name: "", timeFrameId: "" });
            }}
            className="glass-card p-6 space-y-3"
          >
            <h4 className="font-extrabold text-slate-900 text-sm">
              4. Business Unit ({businessUnits.length} หน่วยธุรกิจ)
            </h4>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="รหัสหน่วยธุรกิจ (BU-01)"
                value={buForm.code}
                onChange={(e) => setBuForm({ ...buForm, code: e.target.value })}
                className="bg-white px-3 py-2 font-mono"
              />
              <input
                required
                placeholder="ชื่อหน่วยธุรกิจ / โครงการ"
                value={buForm.name}
                onChange={(e) => setBuForm({ ...buForm, name: e.target.value })}
                className="bg-white px-3 py-2 font-bold"
              />
            </div>
            <select
              value={buForm.timeFrameId}
              onChange={(e) => setBuForm({ ...buForm, timeFrameId: e.target.value })}
              className="w-full bg-white px-3 py-2"
            >
              <option value="">-- เลือกกลุ่มกะ Time Frame --</option>
              {timeFrames.map((tf) => (
                <option key={String(tf.id)} value={String(tf.id)}>
                  {String(tf.name)}
                </option>
              ))}
            </select>
            <button type="submit" className="rounded-full bg-slate-900 text-white px-5 py-2 font-extrabold">
              บันทึกหน่วยธุรกิจ
            </button>
          </form>
        </div>
      )}

      {/* 2. ORG & POSITION RESTRUCTURING */}
      {tab === "restructure" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              callApi(
                { action: "schedule_restructure", ...restructForm },
                "บันทึกแผนปรับโครงสร้างองค์กร/ตำแหน่งเรียบร้อย"
              );
            }}
            className="lg:col-span-5 glass-card p-6 space-y-3"
          >
            <h4 className="font-extrabold text-slate-900 text-sm">
              ปรับโครงสร้างองค์กร (สูงสุด 10 ขั้น) & ตำแหน่ง (สูงสุด 20 ขั้น)
            </h4>
            <select
              value={restructForm.employeeId}
              onChange={(e) => setRestructForm({ ...restructForm, employeeId: e.target.value })}
              className="w-full bg-white px-3 py-2 font-bold"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.full_name} ({e.emp_code})
                </option>
              ))}
            </select>
            <select
              value={restructForm.newDepartmentId}
              onChange={(e) => setRestructForm({ ...restructForm, newDepartmentId: e.target.value })}
              className="w-full bg-white px-3 py-2"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  ย้ายไปแผนก: {d.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="ตำแหน่งใหม่"
              value={restructForm.newPosition}
              onChange={(e) => setRestructForm({ ...restructForm, newPosition: e.target.value })}
              className="w-full bg-white px-3 py-2 font-bold"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-bold text-slate-600">ขั้นผังองค์กร (1-10)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={restructForm.orgLevel}
                  onChange={(e) => setRestructForm({ ...restructForm, orgLevel: e.target.value })}
                  className="mt-1 w-full bg-white px-2.5 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">ขั้นตำแหน่ง (1-20)</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={restructForm.positionLevel}
                  onChange={(e) => setRestructForm({ ...restructForm, positionLevel: e.target.value })}
                  className="mt-1 w-full bg-white px-2.5 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">วันที่มีผล</label>
                <input
                  type="date"
                  value={restructForm.effectiveDate}
                  onChange={(e) => setRestructForm({ ...restructForm, effectiveDate: e.target.value })}
                  className="mt-1 w-full bg-white px-2 py-2"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 font-bold text-slate-700">
              <input
                type="checkbox"
                checked={restructForm.applyImmediately}
                onChange={(e) =>
                  setRestructForm({ ...restructForm, applyImmediately: e.target.checked })
                }
              />
              ปรับโครงสร้างมีผลทันทีในเดือนนี้
            </label>
            <button type="submit" className="w-full rounded-full bg-indigo-600 text-white py-2.5 font-extrabold">
              บันทึกแผนปรับโครงสร้าง
            </button>
          </form>

          <div className="lg:col-span-7 glass-card p-6 space-y-2.5">
            <h4 className="font-extrabold text-slate-900 text-sm">
              รายการปรับโครงสร้างองค์กรและตำแหน่ง ({restructurePlans.length})
            </h4>
            {restructurePlans.map((p) => (
              <div
                key={String(p.id)}
                className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between"
              >
                <div>
                  <p className="font-extrabold text-slate-900">
                    {String(p.full_name)} → {String(p.new_position)} ({String(p.new_dept_name || "-")})
                  </p>
                  <p className="text-slate-500">
                    ผังขั้น {String(p.org_level)} / ตำแหน่งขั้น {String(p.position_level)} • มีผลวันที่{" "}
                    {String(p.effective_date).slice(0, 10)}
                  </p>
                </div>
                {String(p.status) === "scheduled" ? (
                  <button
                    type="button"
                    onClick={() => callApi({ action: "apply_restructure", id: p.id }, "ปรับตำแหน่งเรียบร้อย")}
                    className="rounded-full bg-emerald-600 text-white px-3.5 py-1.5 font-bold"
                  >
                    กดยืนยันปรับทันที
                  </button>
                ) : (
                  <span className="font-bold text-emerald-700">✓ ปรับโครงสร้างแล้ว</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. ONBOARDING COURSES & MOBILE QUIZ */}
      {tab === "onboarding" && (
        <div className="glass-card p-6 space-y-4">
          <h4 className="font-extrabold text-slate-900 text-sm">
            คอร์สปฐมนิเทศออนไลน์ & แบบทดสอบพนักงานใหม่ ({onboardingCourses.length} หลักสูตร)
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {onboardingCourses.map((c) => (
              <div key={String(c.id)} className="rounded-3xl border border-slate-200 bg-white p-5 space-y-2.5">
                <span className="rounded-full bg-indigo-50 text-indigo-700 px-3 py-0.5 font-extrabold uppercase text-[10px]">
                  {String(c.category)}
                </span>
                <h5 className="font-extrabold text-slate-900 text-sm">{String(c.title)}</h5>
                <p className="text-slate-600">{String(c.content)}</p>
                <div className="rounded-2xl bg-slate-50 p-3 space-y-1.5">
                  <p className="font-bold text-slate-800">แบบทดสอบ: {String(c.quiz_question)}</p>
                  <button
                    type="button"
                    onClick={() =>
                      callApi(
                        {
                          action: "complete_onboarding_quiz",
                          employeeId: currentEmployee.id,
                          courseId: c.id,
                          score: 100,
                        },
                        `ผ่านแบบทดสอบ "${c.title}" (100 คะแนน) เรียบร้อย`
                      )
                    }
                    className="rounded-full bg-emerald-600 text-white px-4 py-1.5 font-bold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" /> ทำแบบทดสอบ & บันทึกคะแนน
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. PROBATION EVALUATION BY DUE WINDOW */}
      {tab === "probation" && (
        <div className="space-y-6">
          <div className="glass-card p-6 space-y-3">
            <h4 className="font-extrabold text-slate-900 text-sm">
              สร้างรอบประเมินพนักงานทดลองงานหลายคนพร้อมกัน
            </h4>
            <div className="flex flex-wrap gap-2">
              {employees.map((e) => {
                const checked = probSelectedIds.includes(Number(e.id));
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() =>
                      setProbSelectedIds((prev) =>
                        checked ? prev.filter((id) => id !== Number(e.id)) : [...prev, Number(e.id)]
                      )
                    }
                    className={`rounded-full px-3 py-1.5 font-bold border ${
                      checked ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-700"
                    }`}
                  >
                    {e.full_name}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <input
                type="date"
                value={probDueDate}
                onChange={(e) => setProbDueDate(e.target.value)}
                className="bg-white px-3 py-2"
              />
              <label className="flex items-center gap-1.5 font-bold">
                <input
                  type="checkbox"
                  checked={probReveal}
                  onChange={(e) => setProbReveal(e.target.checked)}
                />
                เปิดเผยผลคะแนนให้พนักงานเห็น
              </label>
              <button
                type="button"
                disabled={probSelectedIds.length === 0}
                onClick={() => {
                  callApi(
                    {
                      action: "create_probation_reviews",
                      employeeIds: probSelectedIds,
                      evaluatorId: currentEmployee.id,
                      dueDate: probDueDate,
                      revealToEmployee: probReveal,
                    },
                    `สร้างแบบประเมินทดลองงานให้ ${probSelectedIds.length} คนเรียบร้อย`
                  );
                  setProbSelectedIds([]);
                }}
                className="rounded-full bg-indigo-600 text-white px-5 py-2 font-extrabold disabled:opacity-50"
              >
                สร้างการประเมิน ({probSelectedIds.length} คน)
              </button>
            </div>
          </div>

          {/* 4 Due-Date Groups */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { title: "🚨 เกินกำหนดประเมิน", list: groupedProbations.overdue, badge: "bg-rose-100 text-rose-800" },
              { title: "⏰ ครบกำหนดภายใน 7 วัน", list: groupedProbations.within7, badge: "bg-amber-100 text-amber-900" },
              { title: "📅 ครบกำหนดภายใน 30 วัน", list: groupedProbations.within30, badge: "bg-indigo-100 text-indigo-800" },
              { title: "✅ มากกว่า 30 วัน", list: groupedProbations.over30, badge: "bg-emerald-100 text-emerald-800" },
            ].map((g) => (
              <div key={g.title} className="glass-card p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h5 className="font-extrabold text-slate-900">{g.title}</h5>
                  <span className={`rounded-full px-2.5 py-0.5 font-extrabold ${g.badge}`}>
                    {g.list.length} คน
                  </span>
                </div>
                {g.list.map((rev) => (
                  <div key={String(rev.id)} className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2">
                    <div className="flex justify-between">
                      <p className="font-extrabold text-slate-900">{String(rev.full_name)}</p>
                      <span className="text-slate-500">ครบกำหนด {String(rev.due_date).slice(0, 10)}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          callApi(
                            { action: "submit_probation_decision", id: rev.id, decision: "passed" },
                            `บรรจุ ${rev.full_name} ผ่านทดลองงานแล้ว`
                          )
                        }
                        className="rounded-full bg-emerald-600 text-white px-3 py-1 font-bold"
                      >
                        ✓ ผ่านทดลองงาน
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          callApi(
                            { action: "submit_probation_decision", id: rev.id, decision: "extended" },
                            `ขยายเวลาทดลองงานของ ${rev.full_name}`
                          )
                        }
                        className="rounded-full bg-amber-500 text-white px-3 py-1 font-bold"
                      >
                        ขยายเวลา
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="rounded-full bg-slate-100 px-3 py-1 font-bold"
                      >
                        <Printer className="w-3 h-3 inline mr-1" /> PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}