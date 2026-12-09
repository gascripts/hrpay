"use client";

import { useEffect, useMemo, useState } from "react";
import {
  GitBranch,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Users,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { ApprovalWorkflow, Employee } from "@/types/hr";

interface WorkflowStepItem {
  step: number;
  approver_type: "direct_manager" | "role" | "employee";
  approver_role?: string;
  approver_id?: number | null;
  label: string;
}

interface Props {
  employees: Employee[];
  approvalWorkflows: ApprovalWorkflow[];
  onGoToEmployees?: () => void;
  onNotify: (
    title: string,
    message: string,
    type: "success" | "warning" | "error" | "info"
  ) => void;
  onRefresh: () => Promise<void>;
}

const REQUEST_TYPES: Array<{
  type: "leave" | "ot" | "expense" | "offsite" | "shift_swap";
  title: string;
  desc: string;
  defaultName: string;
  defaultSteps: WorkflowStepItem[];
}> = [
  {
    type: "leave",
    title: "1. สายอนุมัติการลางาน / WFH",
    desc: "ใช้ทั้งการยื่นลาบนเว็บและผ่าน LINE OA",
    defaultName: "สายอนุมัติการลา (2 ขั้น: หัวหน้างาน -> HR)",
    defaultSteps: [
      { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
      { step: 2, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล (HR)" },
    ],
  },
  {
    type: "ot",
    title: "2. สายอนุมัติโอที (OT)",
    desc: "คำขอทำงานล่วงเวลาและสะสมชั่วโมง Time Bank",
    defaultName: "สายอนุมัติโอที (2 ขั้น: หัวหน้างาน -> HR)",
    defaultSteps: [
      { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
      { step: 2, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล (HR)" },
    ],
  },
  {
    type: "expense",
    title: "3. สายอนุมัติเบิกค่าใช้จ่าย",
    desc: "ใบเบิกค่าเดินทาง ค่าอุปกรณ์ และค่าใช้จ่ายอื่นๆ",
    defaultName: "สายอนุมัติเบิกค่าใช้จ่าย (2 ขั้น: หัวหน้างาน -> HR/บัญชี)",
    defaultSteps: [
      { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
      { step: 2, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล / บัญชี" },
    ],
  },
  {
    type: "offsite",
    title: "4. สายอนุมัติออกนอกสถานที่ & เบี้ยเลี้ยง",
    desc: "คำขอปฏิบัติงานนอกสถานที่และคำนวณเบี้ยเลี้ยงเข้า Payroll",
    defaultName: "สายอนุมัติออกนอกสถานที่ & เบี้ยเลี้ยง (2 ขั้น)",
    defaultSteps: [
      { step: 1, approver_type: "direct_manager", label: "หัวหน้างานโดยตรง" },
      { step: 2, approver_type: "role", approver_role: "hr", label: "ฝ่ายบุคคล (HR)" },
    ],
  },
  {
    type: "shift_swap",
    title: "5. สายอนุมัติขอแลกกะงาน",
    desc: "คำขอสลับกะการทำงานระหว่างพนักงาน",
    defaultName: "สายอนุมัติแลกกะ (1 ขั้น: หัวหน้างาน/HR)",
    defaultSteps: [
      { step: 1, approver_type: "role", approver_role: "hr", label: "หัวหน้างาน / HR" },
    ],
  },
];

const ROLE_LABELS: Record<string, string> = {
  manager: "หัวหน้างาน / ผู้จัดการ (Manager)",
  hr: "ฝ่ายบุคคล (HR)",
  admin: "ผู้ดูแลระบบ (Admin)",
};

export function ApprovalWorkflowPanel({
  employees,
  approvalWorkflows,
  onGoToEmployees,
  onNotify,
  onRefresh,
}: Props) {
  const [selectedType, setSelectedType] =
    useState<"leave" | "ot" | "expense" | "offsite" | "shift_swap">("leave");
  const [workflowName, setWorkflowName] = useState("");
  const [steps, setSteps] = useState<WorkflowStepItem[]>([]);
  const [saving, setSaving] = useState(false);

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status !== "resigned"),
    [employees]
  );

  const employeesWithoutManager = useMemo(
    () =>
      activeEmployees.filter(
        (e) => e.role === "employee" && !e.manager_id
      ),
    [activeEmployees]
  );

  useEffect(() => {
    const meta = REQUEST_TYPES.find((r) => r.type === selectedType) || REQUEST_TYPES[0];
    const existing = approvalWorkflows.find((w) => w.request_type === selectedType);

    if (existing) {
      setWorkflowName(existing.name || meta.defaultName);
      const raw = existing.steps_config as unknown as WorkflowStepItem[];
      if (Array.isArray(raw) && raw.length > 0) {
        setSteps(
          raw.map((s, idx) => ({
            step: idx + 1,
            approver_type: s.approver_type || "role",
            approver_role: s.approver_role || "hr",
            approver_id: s.approver_id ? Number(s.approver_id) : null,
            label: s.label || `ผู้อนุมัติขั้นที่ ${idx + 1}`,
          }))
        );
        return;
      }
    }

    setWorkflowName(meta.defaultName);
    setSteps(meta.defaultSteps.map((s, idx) => ({ ...s, step: idx + 1 })));
  }, [selectedType, approvalWorkflows]);

  const normalizeSteps = (list: WorkflowStepItem[]) =>
    list.map((item, idx) => ({ ...item, step: idx + 1 }));

  const handleAddStep = () => {
    const nextNo = steps.length + 1;
    setSteps((prev) =>
      normalizeSteps([
        ...prev,
        {
          step: nextNo,
          approver_type: "role",
          approver_role: "hr",
          approver_id: null,
          label: "ฝ่ายบุคคล (HR)",
        },
      ])
    );
  };

  const handleRemoveStep = (index: number) => {
    if (steps.length <= 1) {
      onNotify("ไม่สามารถลบได้", "สายอนุมัติต้องมีอย่างน้อย 1 ขั้นตอน", "warning");
      return;
    }
    setSteps((prev) => normalizeSteps(prev.filter((_, i) => i !== index)));
  };

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= steps.length) return;
    const copy = [...steps];
    const temp = copy[index];
    copy[index] = copy[target];
    copy[target] = temp;
    setSteps(normalizeSteps(copy));
  };

  const handleStepTypeChange = (
    index: number,
    approverType: "direct_manager" | "role" | "employee"
  ) => {
    setSteps((prev) =>
      normalizeSteps(
        prev.map((item, idx) => {
          if (idx !== index) return item;
          if (approverType === "direct_manager") {
            return {
              ...item,
              approver_type: "direct_manager",
              approver_role: undefined,
              approver_id: null,
              label: "หัวหน้างานโดยตรง",
            };
          }
          if (approverType === "employee") {
            const firstEmp = activeEmployees[0];
            return {
              ...item,
              approver_type: "employee",
              approver_role: undefined,
              approver_id: firstEmp ? Number(firstEmp.id) : null,
              label: firstEmp ? firstEmp.full_name : "ผู้อนุมัติที่กำหนด",
            };
          }
          return {
            ...item,
            approver_type: "role",
            approver_role: "hr",
            approver_id: null,
            label: "ฝ่ายบุคคล (HR)",
          };
        })
      )
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workflowName.trim()) {
      onNotify("ข้อมูลไม่ครบ", "กรุณาระบุชื่อสายอนุมัติ", "warning");
      return;
    }
    if (steps.some((s) => s.approver_type === "employee" && !s.approver_id)) {
      onNotify("ข้อมูลไม่ครบ", "กรุณาเลือกชื่อพนักงานผู้อนุมัติให้ครบทุกขั้น", "warning");
      return;
    }

    setSaving(true);
    try {
      const cleanedSteps = normalizeSteps(steps).map((s) => ({
        step: s.step,
        approver_type: s.approver_type,
        ...(s.approver_type === "role" ? { approver_role: s.approver_role || "hr" } : {}),
        ...(s.approver_type === "employee" ? { approver_id: Number(s.approver_id) } : {}),
        label: s.label.trim() || `ผู้อนุมัติขั้นที่ ${s.step}`,
      }));

      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_workflow",
          payload: {
            requestType: selectedType,
            name: workflowName.trim(),
            stepsConfig: cleanedSteps,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("บันทึกไม่สำเร็จ", data.error || "กรุณาลองใหม่อีกครั้ง", "error");
        return;
      }
      onNotify(
        "บันทึกสายอนุมัติเรียบร้อย ✓",
        `อัปเดต "${workflowName.trim()}" (${cleanedSteps.length} ขั้นตอน) แล้ว`,
        "success"
      );
      await onRefresh();
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* แจ้งเตือนกรณีมีพนักงานยังไม่ได้กำหนดหัวหน้างานโดยตรง */}
      {employeesWithoutManager.length > 0 && (
        <div className="rounded-3xl bg-amber-50 border border-amber-300 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-amber-950 text-sm">
                มีพนักงานทั่วไป {employeesWithoutManager.length} คน ที่ยังไม่ได้กำหนด "หัวหน้างานโดยตรง"
              </p>
              <p className="text-amber-800 mt-0.5">
                หากสายอนุมัติขั้นที่ 1 ตั้งเป็น <strong>หัวหน้างานโดยตรง</strong> ระบบจะส่งคำขอของพนักงานกลุ่มนี้ไปให้ผู้ที่มีบทบาท{" "}
                <strong>Manager</strong> แทนโดยอัตโนมัติ (สามารถไประบุหัวหน้าแต่ละคนได้ที่เมนูพนักงานทั้งหมด → หมวด 2)
              </p>
            </div>
          </div>
          {onGoToEmployees && (
            <button
              type="button"
              onClick={onGoToEmployees}
              className="rounded-full bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 font-extrabold shadow"
            >
              ไปกำหนดหัวหน้าพนักงาน
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* เมนูเลือกประเภทคำขอ */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="glass-card p-5 space-y-3">
            <h3 className="font-extrabold text-slate-800 text-sm flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-indigo-600" />
              เลือกประเภทคำขอ
            </h3>
            <div className="space-y-2">
              {REQUEST_TYPES.map((item) => {
                const wf = approvalWorkflows.find((w) => w.request_type === item.type);
                const stepCount = Array.isArray(wf?.steps_config)
                  ? wf.steps_config.length
                  : item.defaultSteps.length;
                const active = selectedType === item.type;

                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => setSelectedType(item.type)}
                    className={`w-full text-left rounded-2xl p-3.5 border transition ${
                      active
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-md"
                        : "bg-white hover:bg-indigo-50/60 text-slate-800 border-slate-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-extrabold">{item.title}</p>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black shrink-0 ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {stepCount} ขั้นตอน
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[11px] ${
                        active ? "text-indigo-100" : "text-slate-500"
                      }`}
                    >
                      {item.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ตั้งค่าลำดับขั้นการอนุมัติ */}
        <form
          onSubmit={handleSave}
          className="lg:col-span-8 glass-card p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h3 className="font-extrabold text-slate-900 text-base">
                กำหนดลำดับขั้นผู้อนุมัติ
              </h3>
              <p className="text-slate-500 mt-0.5">
                ระบบจะส่งแจ้งเตือนทั้งในแอปและ LINE OA ตามลำดับขั้นที่กำหนดไว้ด้านล่าง
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddStep}
              className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-4 py-2 font-extrabold"
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มขั้นอนุมัติ
            </button>
          </div>

          <div>
            <label className="font-bold text-slate-700">ชื่อสายอนุมัติ</label>
            <input
              required
              value={workflowName}
              onChange={(e) => setWorkflowName(e.target.value)}
              placeholder="เช่น สายอนุมัติการลา (หัวหน้างาน -> HR)"
              className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 font-bold"
            />
          </div>

          <div className="space-y-3">
            {steps.map((s, index) => (
              <div
                key={`step-${index}`}
                className="rounded-3xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-indigo-600 text-white font-black flex items-center justify-center">
                      {index + 1}
                    </span>
                    <span className="font-extrabold text-slate-900 text-sm">
                      ผู้อนุมัติขั้นที่ {index + 1}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => handleMoveStep(index, -1)}
                      title="เลื่อนขึ้น"
                      className="p-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === steps.length - 1}
                      onClick={() => handleMoveStep(index, 1)}
                      title="เลื่อนลง"
                      className="p-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveStep(index)}
                      title="ลบขั้นตอนนี้"
                      className="p-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 ml-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-600">รูปแบบผู้อนุมัติ</label>
                    <select
                      value={s.approver_type}
                      onChange={(e) =>
                        handleStepTypeChange(
                          index,
                          e.target.value as "direct_manager" | "role" | "employee"
                        )
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold"
                    >
                      <option value="direct_manager">หัวหน้างานโดยตรง (ตามผัง)</option>
                      <option value="role">ตามบทบาท (Role)</option>
                      <option value="employee">ระบุตัวบุคคล (เฉพาะคน)</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-bold text-slate-600">
                      {s.approver_type === "direct_manager"
                        ? "เงื่อนไขอัตโนมัติ"
                        : s.approver_type === "role"
                        ? "เลือกบทบาทผู้อนุมัติ"
                        : "เลือกพนักงานผู้อนุมัติ"}
                    </label>

                    {s.approver_type === "direct_manager" && (
                      <div className="mt-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800 font-bold flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>ดึงจากหัวหน้างานของคนยื่น</span>
                      </div>
                    )}

                    {s.approver_type === "role" && (
                      <select
                        value={s.approver_role || "hr"}
                        onChange={(e) => {
                          const nextRole = e.target.value;
                          setSteps((prev) =>
                            normalizeSteps(
                              prev.map((item, idx) =>
                                idx === index
                                  ? {
                                      ...item,
                                      approver_role: nextRole,
                                      label: ROLE_LABELS[nextRole] || nextRole,
                                    }
                                  : item
                              )
                            )
                          );
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold"
                      >
                        <option value="manager">หัวหน้างาน / ผู้จัดการ (Manager)</option>
                        <option value="hr">ฝ่ายบุคคล (HR)</option>
                        <option value="admin">ผู้ดูแลระบบ (Admin)</option>
                      </select>
                    )}

                    {s.approver_type === "employee" && (
                      <select
                        value={s.approver_id || ""}
                        onChange={(e) => {
                          const empId = Number(e.target.value);
                          const found = activeEmployees.find(
                            (emp) => Number(emp.id) === empId
                          );
                          setSteps((prev) =>
                            normalizeSteps(
                              prev.map((item, idx) =>
                                idx === index
                                  ? {
                                      ...item,
                                      approver_id: empId,
                                      label: found ? found.full_name : item.label,
                                    }
                                  : item
                              )
                            )
                          );
                        }}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold"
                      >
                        <option value="">-- เลือกผู้อนุมัติ --</option>
                        {activeEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.emp_code} - {emp.full_name} ({emp.role.toUpperCase()})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className="font-bold text-slate-600">
                      ชื่อแสดงในสายอนุมัติ
                    </label>
                    <input
                      required
                      value={s.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSteps((prev) =>
                          normalizeSteps(
                            prev.map((item, idx) =>
                              idx === index ? { ...item, label: val } : item
                            )
                          )
                        );
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* ตัวอย่างลำดับการส่งอนุมัติ */}
          <div className="rounded-2xl bg-indigo-50/70 border border-indigo-100 p-4 space-y-2">
            <p className="font-extrabold text-indigo-950 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-indigo-600" />
              ลำดับการส่งอนุมัติที่จะทำงานจริง:
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white border border-slate-200 px-3 py-1 font-bold text-slate-700">
                พนักงานยื่นคำขอ
              </span>
              {steps.map((s, i) => (
                <div key={`preview-${i}`} className="flex items-center gap-2">
                  <span className="text-indigo-400 font-black">→</span>
                  <span className="rounded-full bg-indigo-600 text-white px-3 py-1 font-bold">
                    ขั้น {i + 1}: {s.label}
                  </span>
                </div>
              ))}
              <span className="text-indigo-400 font-black">→</span>
              <span className="rounded-full bg-emerald-600 text-white px-3 py-1 font-bold">
                อนุมัติสมบูรณ์
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-full bg-gradient-to-r from-indigo-600 to-sky-600 hover:brightness-105 text-white py-3 font-extrabold shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? "กำลังบันทึกสายอนุมัติ..." : "บันทึกการตั้งค่าสายอนุมัติ"}
          </button>
        </form>
      </div>
    </div>
  );
}