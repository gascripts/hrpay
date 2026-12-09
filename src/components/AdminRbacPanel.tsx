"use client";

import { useMemo, useState } from "react";
import { ShieldCheck, Search, Save, Lock, Users, CheckCircle2 } from "lucide-react";
import { Department, Employee } from "@/types/hr";
import {
  ADMIN_PERMISSION_LIST,
  AdminPermissionKey,
  HR_LEVEL_LABELS,
  HrLevel,
  getRoleDisplayLabel,
  normalizeHrLevel,
  resolveEmployeePermissions,
} from "@/lib/permissions";

interface Props {
  employees: Employee[];
  departments: Department[];
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
}

export function AdminRbacPanel({ employees, departments, onNotify, onRefresh }: Props) {
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [selectedEmpId, setSelectedEmpId] = useState<number>(employees[0]?.id || 0);
  const [saving, setSaving] = useState(false);

  const activeList = useMemo(() => {
    return employees.filter((e) => {
      if (e.status === "resigned" || e.employment_status === "resigned") return false;
      if (roleFilter !== "all" && e.role !== roleFilter) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        e.full_name.toLowerCase().includes(q) ||
        e.emp_code.toLowerCase().includes(q) ||
        String(e.department_name || "").toLowerCase().includes(q)
      );
    });
  }, [employees, roleFilter, search]);

  const targetEmp = useMemo(
    () => employees.find((e) => Number(e.id) === Number(selectedEmpId)) || activeList[0] || null,
    [employees, selectedEmpId, activeList]
  );

  const [draftRole, setDraftRole] = useState<string>(targetEmp?.role || "employee");
  const [draftHrLevel, setDraftHrLevel] = useState<HrLevel>(normalizeHrLevel(targetEmp?.hr_level));
  const [draftOverrides, setDraftOverrides] = useState<Record<string, boolean>>(
    (targetEmp?.admin_permissions as Record<string, boolean>) || {}
  );

  const selectEmployee = (emp: Employee) => {
    setSelectedEmpId(emp.id);
    setDraftRole(emp.role || "employee");
    setDraftHrLevel(normalizeHrLevel(emp.hr_level));
    setDraftOverrides((emp.admin_permissions as Record<string, boolean>) || {});
  };

  const previewPerms = useMemo(
    () =>
      resolveEmployeePermissions({
        role: draftRole as Employee["role"],
        hr_level: draftHrLevel,
        admin_permissions: draftOverrides,
      }),
    [draftRole, draftHrLevel, draftOverrides]
  );

  const togglePerm = (key: AdminPermissionKey, hrOrAdminOnly?: boolean) => {
    if (draftRole === "admin") return;
    if (hrOrAdminOnly && draftRole !== "hr") return;
    const current = Boolean(previewPerms[key]);
    setDraftOverrides((prev) => ({ ...prev, [key]: !current }));
  };

  const handleSave = async () => {
    if (!targetEmp) return;
    setSaving(true);
    try {
      const res = await fetch("/api/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_employee_rbac",
          payload: {
            actorRole: "admin",
            targetEmployeeId: targetEmp.id,
            role: draftRole,
            hrLevel: draftHrLevel,
            adminPermissions: draftOverrides,
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onNotify(
          "บันทึกสิทธิ์หลังบ้านสำเร็จ ✓",
          `อัปเดตสิทธิ์ของ ${targetEmp.full_name} เรียบร้อยแล้ว`,
          "success"
        );
        await onRefresh();
      } else {
        onNotify("บันทึกไม่สำเร็จ", data.error || "กรุณาลองใหม่", "error");
      }
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Policy Summary Card */}
      <div className="glass-card p-6 space-y-3 border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/50">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900">
              ศูนย์กำหนดสิทธิ์ระบบหลังบ้าน (/admin) & ระดับฝ่ายบุคคล (HR 3 ระดับ)
            </h3>
            <p className="text-[11px] text-slate-600">
              หัวหน้า/ผจก. แผนกอื่นจะได้รับแจ้งเตือน ขาด-ลา-มาสาย และอนุมัติทีมตนเองได้ แต่ไม่สามารถเพิ่มพนักงานใหม่ได้ (สงวนสิทธิ์เฉพาะฝ่าย HR 3 ระดับ และ Admin)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-2xl bg-white border border-slate-200 p-3">
            <p className="font-extrabold text-slate-800">หัวหน้า / ผจก. แผนกอื่น</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              แจ้งเตือนขาด/ลา/มาสาย + อนุมัติใบลา/OT ทีมตนเอง (เพิ่มพนักงานไม่ได้)
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-sky-200 p-3">
            <p className="font-extrabold text-sky-800">1. เจ้าหน้าที่ HR</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              เพิ่ม/แก้ไขทะเบียนพนักงานใหม่ + ดูสรุปเวลา (ไม่เห็นฐานเงินเดือนคนอื่น)
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-indigo-200 p-3">
            <p className="font-extrabold text-indigo-800">2. หัวหน้า HR</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              ทะเบียนพนักงาน + อนุมัติคำขอ + กะ/พิกัด GPS/วันหยุด + ใบเตือน/ATS
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-emerald-200 p-3">
            <p className="font-extrabold text-emerald-800">3. ผู้จัดการ HR</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              สิทธิ์ HR ครบทุกส่วน + เห็นเงินเดือน + คำนวณเงินเดือน/ภาษี + ข้อมูลบริษัท
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Employee Selector */}
        <div className="lg:col-span-5 glass-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5">
              <Users className="w-4 h-4 text-indigo-600" /> เลือกพนักงาน ({activeList.length})
            </h4>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-bold"
            >
              <option value="all">ทุกตำแหน่ง</option>
              <option value="hr">ฝ่ายบุคคล (HR)</option>
              <option value="manager">ผู้จัดการแผนก</option>
              <option value="supervisor">หัวหน้างานแผนก</option>
              <option value="admin">Admin</option>
              <option value="employee">พนักงานทั่วไป</option>
            </select>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อ, รหัสพนักงาน, แผนก..."
              className="w-full rounded-2xl border border-slate-200 bg-white pl-9 pr-3 py-2"
            />
          </div>

          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {activeList.map((emp) => {
              const selected = targetEmp?.id === emp.id;
              const deptName =
                emp.department_name ||
                departments.find((d) => d.id === emp.department_id)?.name ||
                "ไม่ระบุแผนก";
              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => selectEmployee(emp)}
                  className={`w-full text-left rounded-2xl p-3 border transition flex items-center justify-between gap-2 ${
                    selected
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-md"
                      : "bg-white hover:bg-slate-50 border-slate-200 text-slate-800"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-extrabold truncate">
                      {emp.full_name} ({emp.emp_code})
                    </p>
                    <p className={`text-[11px] truncate ${selected ? "text-indigo-100" : "text-slate-500"}`}>
                      {deptName} • {emp.position || "-"}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${
                      selected
                        ? "bg-white/20 text-white"
                        : emp.role === "admin"
                        ? "bg-rose-100 text-rose-800"
                        : emp.role === "hr"
                        ? "bg-indigo-100 text-indigo-800"
                        : emp.role === "manager" || emp.role === "supervisor"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {getRoleDisplayLabel(emp)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Role, HR Level & Granular Permissions */}
        <div className="lg:col-span-7 glass-card p-6 space-y-5">
          {!targetEmp ? (
            <p className="text-center text-slate-400 py-12">กรุณาเลือกพนักงานทางด้านซ้าย</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h4 className="text-base font-black text-slate-900">
                    {targetEmp.full_name} ({targetEmp.emp_code})
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    แผนก: {targetEmp.department_name || "-"} • ตำแหน่ง: {targetEmp.position || "-"}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-[11px] font-black ${
                    previewPerms.access_admin
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {previewPerms.access_admin ? "✓ เข้าหน้า /admin ได้" : "เข้าได้เฉพาะหน้าพนักงาน (/)"}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-extrabold text-slate-700">บทบาทหลัก (Role)</label>
                  <select
                    value={draftRole}
                    onChange={(e) => {
                      setDraftRole(e.target.value);
                      setDraftOverrides({});
                    }}
                    className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-bold"
                  >
                    <option value="employee">พนักงานทั่วไป (Employee)</option>
                    <option value="supervisor">หัวหน้างานแผนก (Supervisor)</option>
                    <option value="manager">ผู้จัดการแผนก (Manager)</option>
                    <option value="hr">ฝ่ายบุคคล (HR — แบ่ง 3 ระดับ)</option>
                    <option value="admin">ผู้ดูแลระบบสูงสุด (Admin)</option>
                  </select>
                </div>

                {draftRole === "hr" && (
                  <div>
                    <label className="font-extrabold text-indigo-800">ระดับของฝ่ายบุคคล (HR Level)</label>
                    <select
                      value={draftHrLevel}
                      onChange={(e) => {
                        setDraftHrLevel(e.target.value as HrLevel);
                        setDraftOverrides({});
                      }}
                      className="mt-1 w-full rounded-2xl border border-indigo-300 bg-indigo-50 px-3.5 py-2.5 font-extrabold text-indigo-950"
                    >
                      {(Object.keys(HR_LEVEL_LABELS) as HrLevel[]).map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {HR_LEVEL_LABELS[lvl]}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <p className="font-extrabold text-slate-800">
                  สิทธิ์เข้าถึงเมนูย่อยในระบบหลังบ้าน (/admin):
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {ADMIN_PERMISSION_LIST.map((meta) => {
                    const checked = Boolean(previewPerms[meta.key]);
                    const lockedForNonHr =
                      Boolean(meta.hrOrAdminOnly) && draftRole !== "hr" && draftRole !== "admin";
                    const isAdminLocked = draftRole === "admin";
                    const disabled = lockedForNonHr || isAdminLocked;

                    return (
                      <button
                        key={meta.key}
                        type="button"
                        disabled={disabled}
                        onClick={() => togglePerm(meta.key, meta.hrOrAdminOnly)}
                        className={`w-full text-left rounded-2xl border p-3.5 flex items-start justify-between gap-3 transition ${
                          checked
                            ? "bg-emerald-50/70 border-emerald-300"
                            : "bg-slate-50/70 border-slate-200"
                        } ${disabled ? "opacity-75 cursor-not-allowed" : "hover:border-indigo-300"}`}
                      >
                        <div className="space-y-0.5">
                          <p className="font-extrabold text-slate-900 flex items-center gap-1.5">
                            {meta.label}
                            {lockedForNonHr && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-700 px-2 py-0.5 text-[10px] font-black">
                                <Lock className="w-2.5 h-2.5" /> เฉพาะฝ่าย HR
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500">{meta.desc}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black flex items-center gap-1 ${
                            checked
                              ? "bg-emerald-600 text-white"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {checked ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" /> เปิดสิทธิ์
                            </>
                          ) : (
                            "ปิด"
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="inline-flex items-center gap-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 font-black shadow-lg shadow-indigo-500/20 disabled:opacity-50 transition"
                >
                  <Save className="w-4 h-4" />
                  {saving ? "กำลังบันทึกสิทธิ์..." : "บันทึกสิทธิ์หลังบ้าน"}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
