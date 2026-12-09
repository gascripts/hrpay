"use client";

import { useEffect, useMemo, useState } from "react";
import { WeeklyOffDaysPicker } from "./WeeklyOffDaysPicker";
import {
  Users,
  ChevronDown,
  ChevronUp,
  Plus,
  Upload,
  Sparkles,
  FileCheck2,
  UserCircle2,
  Briefcase,
  Clock,
  Wallet,
  Shield,
  Paperclip,
} from "lucide-react";
import {
  AttachmentDocKey,
  Company,
  Department,
  EmpCodeConfig,
  Employee,
  EmployeeAttachmentItem,
  Shift,
} from "@/types/hr";
import { uploadEmployeeAttachment } from "@/lib/firebase";

interface Props {
  employees: Employee[];
  companies?: Company[];
  departments: Department[];
  shifts: Shift[];
  empCodeConfig: EmpCodeConfig | null;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
  onCreatedEmployee: (emp: Employee) => void;
}

export function buildFormattedEmpCode(
  config: EmpCodeConfig | null,
  dept?: Department,
  hireDate?: string
): string {
  const pattern = config?.pattern || "DR-{DEPT}-{MMYY}-{SEQ}";
  const digits = Math.max(1, Number(config?.seq_digits || 4));
  const seq = String(Number(config?.next_seq || 1)).padStart(digits, "0");

  const d = hireDate ? new Date(hireDate) : new Date();
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const mm = String(validDate.getMonth() + 1).padStart(2, "0");
  const yyyy = String(validDate.getFullYear());
  const yy = yyyy.slice(-2);
  const mmyy = `${mm}${yy}`;

  const deptCode = (dept?.code || "GEN").replace(/^DEPT-/i, "");
  const subCode = dept?.sub_code || "";

  return pattern
    .replace(/\{DEPT\}/gi, deptCode)
    .replace(/\{SUB\}/gi, subCode)
    .replace(/\{MMYY\}/gi, mmyy)
    .replace(/\{YYYY\}/gi, yyyy)
    .replace(/\{MM\}/gi, mm)
    .replace(/\{SEQ\}/gi, seq)
    .replace(/--+/g, "-")
    .replace(/^-|-$/g, "");
}

const DOC_FIELDS: Array<{ key: AttachmentDocKey; label: string; accept: string }> = [
  { key: "profile_photo", label: "รูปถ่ายโปรไฟล์ (Profile Photo)", accept: "image/*" },
  { key: "id_card", label: "สำเนาบัตรประชาชน", accept: "image/*,.pdf" },
  { key: "house_reg", label: "สำเนาทะเบียนบ้าน", accept: "image/*,.pdf" },
  { key: "education_cert", label: "วุฒิการศึกษา", accept: "image/*,.pdf" },
  { key: "employment_contract", label: "สัญญาจ้าง", accept: "image/*,.pdf" },
];

export function AddEmployeeFormCard({
  employees,
  companies = [],
  departments,
  shifts,
  empCodeConfig,
  onNotify,
  onRefresh,
  onCreatedEmployee,
}: Props) {
  const [expanded, setExpanded] = useState(true);
  const [autoCode, setAutoCode] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<AttachmentDocKey | null>(null);

  const defaultDeptId = String(departments[0]?.id || 1);
  const defaultHireDate = new Date().toISOString().slice(0, 10);

  const [form, setForm] = useState({
    // 1. ข้อมูลส่วนตัวและติดต่อ
    fullName: "",
    nationalId: "",
    birthDate: "",
    gender: "",
    address: "",
    phone: "",
    email: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    skills: "",
    education: "",

    // 2. ข้อมูลการจ้างงานและโครงสร้างองค์กร
    empCode: "",
    companyId: String(companies[0]?.id || 1),
    departmentId: defaultDeptId,
    position: "",
    managerId: "",
    hireDate: defaultHireDate,
    employmentStatus: "active",
    payCycle: "monthly",
    probationDays: "119",
    workLocationName: "สำนักงานใหญ่ อโศก (HQ)",

    // 3. เวลาทำงานและกะ
    shiftId: String(shifts[0]?.id || 1),
    weeklyOffDays: "เสาร์-อาทิตย์",
    attendanceChannel: "mobile_gps",
    annualLeaveQuota: "10",
    sickLeaveQuota: "30",
    personalLeaveQuota: "6",
    accumulatedHolidayQuota: "3",
    specialLeaveQuota: "2",

    // 4. ค่าตอบแทน ภาษี และบัญชี
    baseSalary: "30000",
    hourlyRate: "180",
    positionAllowance: "0",
    bankName: "",
    bankAccountNo: "",
    ssoNumber: "",
    taxAllowanceAmount: "60000",

    // 5. บัญชีผู้ใช้และสิทธิ์ในระบบ
    role: "employee",
    hrLevel: "officer",
    pinCode: "123456",
    verificationMode: "inherit",
    devicePolicy: "inherit",

    // 6. เอกสารแนบ
    attachmentNotes: "",
  });

  const [attachments, setAttachments] = useState<
    Partial<Record<AttachmentDocKey, EmployeeAttachmentItem>>
  >({});

  const selectedDept = useMemo(
    () => departments.find((d) => String(d.id) === String(form.departmentId)),
    [departments, form.departmentId]
  );

  const generatedEmpCode = useMemo(
    () => buildFormattedEmpCode(empCodeConfig, selectedDept, form.hireDate),
    [empCodeConfig, selectedDept, form.hireDate]
  );

  useEffect(() => {
    if (autoCode) {
      setForm((prev) => ({ ...prev, empCode: generatedEmpCode }));
    }
  }, [autoCode, generatedEmpCode]);

  const handleFileUpload = async (docKey: AttachmentDocKey, file?: File | null) => {
    if (!file) return;
    setUploadingKey(docKey);
    try {
      const folderCode = form.empCode || generatedEmpCode || "new-emp";
      const uploaded = await uploadEmployeeAttachment(folderCode, docKey, file);
      setAttachments((prev) => ({ ...prev, [docKey]: uploaded }));
      onNotify("แนบไฟล์สำเร็จ ✅", `อัปโหลด "${file.name}" เรียบร้อย`, "success");
    } catch (err) {
      onNotify(
        "อัปโหลดไม่สำเร็จ",
        err instanceof Error ? err.message : "กรุณาลองใหม่อีกครั้ง",
        "error"
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const profilePhotoUrl =
        attachments.profile_photo?.url || attachments.profile_photo?.dataUrl || "";

      const res = await fetch("/api/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_employee",
          payload: {
            ...form,
            empCode: form.empCode || generatedEmpCode,
            profilePhotoUrl,
            attachmentsJson: attachments,
            incrementCodeSeq: autoCode,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("บันทึกไม่สำเร็จ", data.error || "เกิดข้อผิดพลาด", "error");
        return;
      }

      const created: Employee = {
        ...data.employee,
        department_name: selectedDept?.name || "",
        shift_name: shifts.find((s) => String(s.id) === String(form.shiftId))?.name || "",
        attachments_json: attachments,
        profile_photo_url: profilePhotoUrl,
      };

      onNotify(
        "เพิ่มพนักงานใหม่สำเร็จ 🎉",
        `บันทึกข้อมูล ${created.full_name} (${created.emp_code}) และสร้าง Portfolio เรียบร้อย`,
        "success"
      );

      setForm((prev) => ({
        ...prev,
        fullName: "",
        nationalId: "",
        birthDate: "",
        gender: "",
        address: "",
        phone: "",
        email: "",
        emergencyContactName: "",
        emergencyContactPhone: "",
        skills: "",
        education: "",
        position: "",
        bankName: "",
        bankAccountNo: "",
        ssoNumber: "",
        attachmentNotes: "",
      }));
      setAttachments({});

      await onRefresh();
      onCreatedEmployee(created);
    } finally {
      setSubmitting(false);
    }
  };

  const photoPreview = attachments.profile_photo?.url || attachments.profile_photo?.dataUrl;

  return (
    <form onSubmit={handleSubmit} className="glass-card rounded-3xl p-6 space-y-5 border border-indigo-100">
      {/* Header + Expand Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-fuchsia-600 text-white flex items-center justify-center shadow">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-base">
              เพิ่มพนักงานใหม่ & สร้างเอกสาร Portfolio อัตโนมัติ
            </h3>
            <p className="text-xs text-slate-500">
              กรอกข้อมูลครบทั้ง 6 หมวด พร้อมแนบรูปโปรไฟล์และเอกสารประจำตัวขึ้น Firebase Storage
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-2xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-4 py-2 text-xs font-bold border border-indigo-200 transition"
        >
          {expanded ? (
            <>
              <ChevronUp className="w-4 h-4" /> ย่อฟอร์มแบบย่อ
            </>
          ) : (
            <>
              <ChevronDown className="w-4 h-4" /> ขยายกรอกข้อมูลให้ครบทุกหมวด (6 หมวด + เอกสารแนบ)
            </>
          )}
        </button>
      </div>

      {/* Quick Core Row (Always Visible) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-bold text-slate-600">รหัสพนักงาน *</label>
            <label className="inline-flex items-center gap-1 text-[11px] text-indigo-600 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={autoCode}
                onChange={(e) => setAutoCode(e.target.checked)}
              />
              รันอัตโนมัติ
            </label>
          </div>
          <input
            required
            placeholder="รหัสพนักงาน"
            value={form.empCode}
            onChange={(e) => {
              setAutoCode(false);
              setForm({ ...form, empCode: e.target.value });
            }}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-indigo-700"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">ชื่อ-นามสกุล *</label>
          <input
            required
            placeholder="เช่น กิตติพงศ์ วัฒนากูล"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">อีเมลเข้าใช้งานระบบ *</label>
          <input
            required
            type="email"
            placeholder="name@company.com"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">บริษัท / สาขาที่สังกัด *</label>
          <select
            value={form.companyId}
            onChange={(e) => setForm({ ...form, companyId: e.target.value })}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold"
          >
            {companies.length > 0 ? (
              companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.branch_name ? `— ${c.branch_name}` : ""} ({c.code})
                </option>
              ))
            ) : (
              <option value="1">สำนักงานใหญ่ (HQ)</option>
            )}
          </select>
        </div>

        <div>
          <label className="block font-bold text-slate-600 mb-1">แผนก / ฝ่าย *</label>
          <select
            value={form.departmentId}
            onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold"
          >
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.parent_name ? `${d.parent_name} → ` : ""}
                {d.name} ({d.code}
                {d.sub_code ? `/${d.sub_code}` : ""})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Expanded 6 Categories */}
      {expanded && (
        <div className="space-y-5 pt-2 border-t border-slate-200/70">
          {/* หมวด 1: ข้อมูลส่วนตัวและติดต่อ */}
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-indigo-700 flex items-center gap-1.5">
              <UserCircle2 className="w-4 h-4" /> 1. ข้อมูลส่วนตัวและติดต่อ (ประวัติส่วนตัว ทักษะ และการศึกษา)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <input
                placeholder="เลขบัตรประชาชน หรือ พาสปอร์ต"
                value={form.nationalId}
                onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <div>
                <input
                  type="date"
                  title="วันเกิด"
                  value={form.birthDate}
                  onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              </div>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              >
                <option value="">-- เลือกเพศ --</option>
                <option value="ชาย">ชาย</option>
                <option value="หญิง">หญิง</option>
                <option value="ไม่ระบุ">ไม่ระบุ</option>
              </select>
              <input
                placeholder="เบอร์โทรศัพท์"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                placeholder="ที่อยู่ปัจจุบัน"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                placeholder="ชื่อผู้ติดต่อฉุกเฉิน"
                value={form.emergencyContactName}
                onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                placeholder="เบอร์โทรผู้ติดต่อฉุกเฉิน"
                value={form.emergencyContactPhone}
                onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                placeholder="ทักษะพิเศษ (เช่น Excel, React, ภาษาอังกฤษ)"
                value={form.skills}
                onChange={(e) => setForm({ ...form, skills: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                placeholder="ประวัติการศึกษา / วุฒิสูงสุด"
                value={form.education}
                onChange={(e) => setForm({ ...form, education: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
            </div>
          </div>

          {/* หมวด 2: ข้อมูลการจ้างงานและโครงสร้างองค์กร */}
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-indigo-700 flex items-center gap-1.5">
              <Briefcase className="w-4 h-4" /> 2. ข้อมูลการจ้างงานและโครงสร้างองค์กร
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <input
                required
                placeholder="ตำแหน่งงาน *"
                value={form.position}
                onChange={(e) => setForm({ ...form, position: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <select
                value={form.managerId}
                onChange={(e) => setForm({ ...form, managerId: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              >
                <option value="">-- หัวหน้างานโดยตรง (ถ้ามี) --</option>
                {employees.map((m) => (
                  <option key={m.id} value={m.id}>
                    หัวหน้า: {m.full_name} ({m.emp_code})
                  </option>
                ))}
              </select>
              <input
                type="date"
                title="วันที่เริ่มงาน"
                value={form.hireDate}
                onChange={(e) => setForm({ ...form, hireDate: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <select
                value={form.employmentStatus}
                onChange={(e) => setForm({ ...form, employmentStatus: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold"
              >
                <option value="active">ประเภท: พนักงานประจำ</option>
                <option value="probation">ประเภท: ทดลองงาน</option>
                <option value="pending_start">ประเภท: รอเริ่มงาน</option>
              </select>
              <select
                value={form.payCycle}
                onChange={(e) => setForm({ ...form, payCycle: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold"
              >
                <option value="monthly">การจ้าง: รายเดือน (Monthly)</option>
                <option value="daily">การจ้าง: รายวัน (Daily)</option>
                <option value="semi_monthly">การจ้าง: ครึ่งเดือน (Semi-monthly)</option>
                <option value="weekly">การจ้าง: รายสัปดาห์ (Weekly)</option>
              </select>
              <input
                placeholder="สถานที่ทำงาน / สาขา"
                value={form.workLocationName}
                onChange={(e) => setForm({ ...form, workLocationName: e.target.value })}
                className="sm:col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              {form.employmentStatus === "probation" && (
                <input
                  type="number"
                  placeholder="จำนวนวันทดลองงาน (เช่น 119)"
                  value={form.probationDays}
                  onChange={(e) => setForm({ ...form, probationDays: e.target.value })}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2"
                />
              )}
            </div>
          </div>

          {/* หมวด 3: เวลาทำงานและกะ */}
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-indigo-700 flex items-center gap-1.5">
              <Clock className="w-4 h-4" /> 3. เวลาทำงาน กะ วันหยุด & โควตาวันลา
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              <select
                value={form.shiftId}
                onChange={(e) => setForm({ ...form, shiftId: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              >
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    กะ: {s.name}
                  </option>
                ))}
              </select>
              <div className="sm:col-span-2">
                <WeeklyOffDaysPicker
                  label="วันทำงาน / วันหยุดประจำสัปดาห์ของพนักงาน"
                  value={form.weeklyOffDays}
                  onChange={(val) => setForm({ ...form, weeklyOffDays: val })}
                />
              </div>
              <select
                value={form.attendanceChannel}
                onChange={(e) => setForm({ ...form, attendanceChannel: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              >
                <option value="mobile_gps">ลงเวลา: แอปมือถือ (GPS + กล้อง)</option>
                <option value="face_scan">ลงเวลา: สแกนใบหน้า</option>
                <option value="fingerprint">ลงเวลา: สแกนนิ้ว</option>
                <option value="kiosk">ลงเวลา: จุดสแกนกลาง (Kiosk)</option>
              </select>
              <div className="grid grid-cols-3 gap-1.5">
                <input
                  type="number"
                  title="โควตาพักร้อน (วัน)"
                  placeholder="พักร้อน"
                  value={form.annualLeaveQuota}
                  onChange={(e) => setForm({ ...form, annualLeaveQuota: e.target.value })}
                  className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-center"
                />
                <input
                  type="number"
                  title="โควตาลาป่วย (วัน)"
                  placeholder="ป่วย"
                  value={form.sickLeaveQuota}
                  onChange={(e) => setForm({ ...form, sickLeaveQuota: e.target.value })}
                  className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-center"
                />
                <input
                  type="number"
                  title="โควตาลากิจ (ชม.)"
                  placeholder="กิจ"
                  value={form.personalLeaveQuota}
                  onChange={(e) => setForm({ ...form, personalLeaveQuota: e.target.value })}
                  className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-center"
                />
              </div>
            </div>
          </div>

          {/* หมวด 4: ค่าตอบแทน ภาษี และบัญชี */}
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-indigo-700 flex items-center gap-1.5">
              <Wallet className="w-4 h-4" /> 4. ค่าตอบแทน ภาษี และบัญชีธนาคาร
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              <input
                type="number"
                placeholder="ฐานเงินเดือน (บาท)"
                value={form.baseSalary}
                onChange={(e) => setForm({ ...form, baseSalary: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                type="number"
                placeholder="เบี้ยเลี้ยง / ค่าตำแหน่ง (บาท)"
                value={form.positionAllowance}
                onChange={(e) => setForm({ ...form, positionAllowance: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                placeholder="ชื่อธนาคาร (เช่น กสิกรไทย / SCB)"
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                placeholder="เลขบัญชีธนาคารสำหรับโอนเงินเดือน"
                value={form.bankAccountNo}
                onChange={(e) => setForm({ ...form, bankAccountNo: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                placeholder="เลขประกันสังคม (SSO)"
                value={form.ssoNumber}
                onChange={(e) => setForm({ ...form, ssoNumber: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                type="number"
                placeholder="ยอดลดหย่อนภาษีต่อปี (บาท)"
                value={form.taxAllowanceAmount}
                onChange={(e) => setForm({ ...form, taxAllowanceAmount: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
            </div>
          </div>

          {/* หมวด 5: บัญชีผู้ใช้และสิทธิ์ในระบบ */}
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-indigo-700 flex items-center gap-1.5">
              <Shield className="w-4 h-4" /> 5. บัญชีผู้ใช้และสิทธิ์ในระบบ (Role & Permission)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold"
              >
                <option value="employee">พนักงานทั่วไป (Employee)</option>
                <option value="supervisor">หัวหน้างานแผนก (Supervisor)</option>
                <option value="manager">ผู้จัดการแผนก (Manager)</option>
                <option value="hr">ฝ่ายบุคคล (HR)</option>
                <option value="admin">ผู้ดูแลระบบสูงสุด (System Admin)</option>
              </select>
              {form.role === "hr" && (
                <select
                  value={form.hrLevel}
                  onChange={(e) => setForm({ ...form, hrLevel: e.target.value })}
                  className="rounded-xl border border-indigo-300 bg-indigo-50/70 px-3 py-2 font-bold text-indigo-900"
                >
                  <option value="officer">ระดับ HR: เจ้าหน้าที่ HR</option>
                  <option value="supervisor">ระดับ HR: หัวหน้า HR</option>
                  <option value="manager">ระดับ HR: ผู้จัดการ HR</option>
                </select>
              )}
              <input
                maxLength={6}
                placeholder="รหัส PIN 6 หลักเข้าแอป/เว็บ (ค่าเริ่มต้น 123456)"
                value={form.pinCode}
                onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <input
                disabled
                value={`เข้าใช้งานด้วย: ${form.email || "(กรอกอีเมลด้านบน)"}`}
                className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-slate-500"
              />
            </div>
          </div>

          {/* หมวด 6: เอกสารแนบ (รวมรูปถ่ายโปรไฟล์) */}
          <div className="rounded-2xl bg-indigo-50/60 border border-indigo-200/80 p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-indigo-800 flex items-center gap-1.5">
              <Paperclip className="w-4 h-4" /> 6. เอกสารแนบ (ถ้ามี) — อัปโหลดขึ้น Firebase Storage
            </h4>

            <div className="flex flex-col md:flex-row gap-4 items-start">
              {/* Profile Photo Preview Box */}
              <div className="w-28 h-28 rounded-2xl border-2 border-dashed border-indigo-300 bg-white flex flex-col items-center justify-center overflow-hidden shrink-0">
                {photoPreview ? (
                  <img src={photoPreview} alt="Profile Preview" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[11px] text-slate-400 text-center px-2">รูปถ่ายโปรไฟล์</span>
                )}
              </div>

              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs w-full">
                {DOC_FIELDS.map((doc) => {
                  const uploaded = attachments[doc.key];
                  const isUploading = uploadingKey === doc.key;
                  return (
                    <label
                      key={doc.key}
                      className="flex flex-col justify-between gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 cursor-pointer hover:border-indigo-400 transition"
                    >
                      <span className="font-bold text-slate-700 flex items-center gap-1">
                        {uploaded ? (
                          <FileCheck2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        )}
                        {doc.label}
                      </span>
                      <span className="text-[11px] text-slate-500 truncate">
                        {isUploading
                          ? "กำลังอัปโหลด..."
                          : uploaded
                          ? `✓ ${uploaded.name}`
                          : "คลิกเลือกไฟล์..."}
                      </span>
                      <input
                        type="file"
                        accept={doc.accept}
                        className="hidden"
                        onChange={(e) => handleFileUpload(doc.key, e.target.files?.[0])}
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <input
              placeholder="หมายเหตุเอกสารแนบเพิ่มเติม (ถ้ามี)"
              value={form.attachmentNotes}
              onChange={(e) => setForm({ ...form, attachmentNotes: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
          </div>
        </div>
      )}

      {/* Submit Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-[11px] text-slate-500 flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
          เมื่อบันทึกเสร็จ ระบบจะเปิดหน้าเอกสาร Portfolio ที่สวยงามให้ทันที
        </span>
        <button
          type="submit"
          disabled={submitting || uploadingKey !== null}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-fuchsia-600 to-amber-500 hover:opacity-95 text-white px-6 py-3 text-sm font-bold shadow-lg disabled:opacity-60"
        >
          <Plus className="w-4 h-4" />
          {submitting ? "กำลังบันทึก & สร้าง Portfolio..." : "บันทึกพนักงานใหม่ & สร้าง Portfolio"}
        </button>
      </div>
    </form>
  );
}