"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ModalPortal } from "./ModalPortal";
import {
  Printer,
  X,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  Clock,
  Wallet,
  Shield,
  FileText,
  Award,
  ExternalLink,
} from "lucide-react";
import { Department, Employee } from "@/types/hr";
import { calculateTenure, formatCurrency, formatThaiDate } from "@/lib/utils";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";

interface Props {
  open: boolean;
  onClose: () => void;
  employee: Employee | null;
  departments?: Department[];
}

export function EmployeePortfolioModal({ open, onClose, employee, departments = [] }: Props) {
  if (!open || !employee) return null;

  const tenure = calculateTenure(employee.hire_date);
  const dept = departments.find((d) => d.id === employee.department_id);
  const attachments = employee.attachments_json || {};
  const avatarSrc = employee.profile_photo_url || attachments.profile_photo?.url || attachments.profile_photo?.dataUrl;

  return (
    <ModalPortal>
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 print:bg-white print:p-0"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.94, y: 18, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.94, y: 16, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-4xl w-full max-h-[88vh] overflow-y-auto shadow-2xl border-2 border-white/80 print:shadow-none print:max-h-none print:rounded-none"
          >
        {/* Top Action Bar (hidden when printing) */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 print:hidden">
          <h3 className="font-bold text-slate-800 text-sm">Employee Portfolio • เอกสารประวัติพนักงาน</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow"
            >
              <Printer className="w-4 h-4" />
              พิมพ์ / บันทึก PDF Portfolio
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Portfolio Body */}
        <div className="font-formal-doc p-6 sm:p-8 space-y-6">
          {/* Hero Header */}
          <div className="rounded-3xl bg-gradient-to-r from-indigo-600 via-fuchsia-600 to-amber-500 p-6 text-white flex flex-col sm:flex-row items-center gap-5">
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={employee.full_name}
                className="w-28 h-28 rounded-3xl object-cover border-4 border-white/40 shadow-xl shrink-0 bg-white"
              />
            ) : (
              <div
                className="w-28 h-28 rounded-3xl flex items-center justify-center text-3xl font-extrabold border-4 border-white/40 shadow-xl shrink-0"
                style={{ backgroundColor: employee.avatar_color || "#6366f1" }}
              >
                {employee.full_name.slice(0, 2)}
              </div>
            )}
            <div className="text-center sm:text-left flex-1">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="px-3 py-0.5 rounded-full bg-white/20 text-xs font-bold">
                  {employee.emp_code}
                </span>
                <span className="px-3 py-0.5 rounded-full bg-white/20 text-xs font-bold uppercase">
                  {employee.employment_status === "probation" ? "ทดลองงาน" : "พนักงานประจำ"}
                </span>
                <span className="px-3 py-0.5 rounded-full bg-white/20 text-xs font-bold">
                  {employee.pay_cycle || "monthly"}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold mt-2 leading-tight">
                <EmployeeNameDisplay employee={employee} />
              </h1>
              <p className="text-sm text-white/90 font-semibold mt-0.5">
                {employee.position || "-"} • {employee.department_name || dept?.name || "-"}
                {dept?.sub_code ? ` (${dept.code}/${dept.sub_code})` : ""}
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 mt-3 text-xs text-white/90">
                <span className="inline-flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5" /> {employee.email}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5" /> {employee.phone || "-"}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> {employee.work_location_name || "สำนักงานใหญ่"}
                </span>
              </div>
            </div>
          </div>

          {/* 6 Categories Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* 1. Personal & Contact */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2 bg-slate-50/50">
              <h4 className="font-bold text-indigo-700 flex items-center gap-1.5 text-sm">
                <MapPin className="w-4 h-4" /> 1. ข้อมูลส่วนตัวและติดต่อ
              </h4>
              <div className="grid grid-cols-2 gap-y-1.5 text-slate-700">
                <span className="text-slate-500">เลขบัตร/พาสปอร์ต:</span>
                <span className="font-semibold">{employee.national_id || "-"}</span>
                <span className="text-slate-500">วันเกิด / เพศ:</span>
                <span className="font-semibold">
                  {employee.birth_date ? formatThaiDate(employee.birth_date) : "-"} / {employee.gender || "-"}
                </span>
                <span className="text-slate-500">ที่อยู่:</span>
                <span className="font-semibold">{employee.address || "-"}</span>
                <span className="text-slate-500">ผู้ติดต่อฉุกเฉิน:</span>
                <span className="font-semibold">
                  {employee.emergency_contact_name || "-"} {employee.emergency_contact_phone || ""}
                </span>
              </div>
            </div>

            {/* 2. Employment & Org */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2 bg-slate-50/50">
              <h4 className="font-bold text-indigo-700 flex items-center gap-1.5 text-sm">
                <Briefcase className="w-4 h-4" /> 2. ข้อมูลการจ้างงานและโครงสร้าง
              </h4>
              <div className="grid grid-cols-2 gap-y-1.5 text-slate-700">
                <span className="text-slate-500">วันที่เริ่มงาน:</span>
                <span className="font-semibold">{formatThaiDate(employee.hire_date)} ({tenure.label})</span>
                <span className="text-slate-500">หัวหน้างานโดยตรง:</span>
                <span className="font-semibold">{employee.manager_name || "-"}</span>
                <span className="text-slate-500">สถานที่ทำงาน/สาขา:</span>
                <span className="font-semibold">{employee.work_location_name || "-"}</span>
                <span className="text-slate-500">สถานะทดลองงาน:</span>
                <span className="font-semibold">{employee.probation_status || "-"}</span>
              </div>
            </div>

            {/* 3. Working Time & Leave */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2 bg-slate-50/50">
              <h4 className="font-bold text-indigo-700 flex items-center gap-1.5 text-sm">
                <Clock className="w-4 h-4" /> 3. เวลาทำงาน กะ & โควตาวันลา
              </h4>
              <div className="grid grid-cols-2 gap-y-1.5 text-slate-700">
                <span className="text-slate-500">กะการทำงาน:</span>
                <span className="font-semibold">{employee.shift_name || "-"}</span>
                <span className="text-slate-500">วันหยุดประจำสัปดาห์:</span>
                <span className="font-semibold">{employee.weekly_off_days || "เสาร์-อาทิตย์"}</span>
                <span className="text-slate-500">ช่องทางลงเวลา:</span>
                <span className="font-semibold">{employee.attendance_channel || "mobile_gps"}</span>
                <span className="text-slate-500">โควตาวันลา:</span>
                <span className="font-semibold">
                  พักร้อน {employee.annual_leave_quota} ว. • ป่วย {employee.sick_leave_quota} ว. • กิจ {employee.personal_leave_quota} ชม.
                </span>
              </div>
            </div>

            {/* 4. Compensation & Bank */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2 bg-slate-50/50">
              <h4 className="font-bold text-indigo-700 flex items-center gap-1.5 text-sm">
                <Wallet className="w-4 h-4" /> 4. ค่าตอบแทน ภาษี และบัญชี
              </h4>
              <div className="grid grid-cols-2 gap-y-1.5 text-slate-700">
                <span className="text-slate-500">ฐานเงินเดือน / ค่าตำแหน่ง:</span>
                <span className="font-semibold">
                  {formatCurrency(employee.base_salary)} / +{formatCurrency(employee.position_allowance || 0)}
                </span>
                <span className="text-slate-500">ธนาคาร / เลขบัญชี:</span>
                <span className="font-semibold">
                  {employee.bank_name || "-"} {employee.bank_account_no || ""}
                </span>
                <span className="text-slate-500">เลขประกันสังคม:</span>
                <span className="font-semibold">{employee.sso_number || "-"}</span>
                <span className="text-slate-500">ลดหย่อนภาษี:</span>
                <span className="font-semibold">{formatCurrency(employee.tax_allowance_amount || 60000)}</span>
              </div>
            </div>

            {/* 5. Role & Skills */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2 bg-slate-50/50">
              <h4 className="font-bold text-indigo-700 flex items-center gap-1.5 text-sm">
                <Award className="w-4 h-4" /> 5. สิทธิ์ระบบ ทักษะพิเศษ & การศึกษา
              </h4>
              <div className="grid grid-cols-2 gap-y-1.5 text-slate-700">
                <span className="text-slate-500">สิทธิ์การใช้งาน (Role):</span>
                <span className="font-semibold uppercase flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5 text-indigo-500" /> {employee.role}
                </span>
                <span className="text-slate-500">ทักษะพิเศษ:</span>
                <span className="font-semibold">{employee.skills || "-"}</span>
                <span className="text-slate-500">วุฒิการศึกษา:</span>
                <span className="font-semibold">{employee.education || "-"}</span>
              </div>
            </div>

            {/* 6. Attachments */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2 bg-slate-50/50">
              <h4 className="font-bold text-indigo-700 flex items-center gap-1.5 text-sm">
                <FileText className="w-4 h-4" /> 6. เอกสารแนบประจำตัวพนักงาน
              </h4>
              <div className="space-y-1.5">
                {[
                  { key: "profile_photo", label: "รูปถ่ายโปรไฟล์" },
                  { key: "id_card", label: "สำเนาบัตรประชาชน" },
                  { key: "house_reg", label: "สำเนาทะเบียนบ้าน" },
                  { key: "education_cert", label: "วุฒิการศึกษา" },
                  { key: "employment_contract", label: "สัญญาจ้าง" },
                ].map((doc) => {
                  const file = attachments[doc.key];
                  const href = file?.url || file?.dataUrl;
                  return (
                    <div
                      key={doc.key}
                      className="flex items-center justify-between bg-white rounded-xl px-3 py-1.5 border border-slate-100"
                    >
                      <span className="text-slate-600">{doc.label}</span>
                      {file ? (
                        href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            download={file.dataUrl ? file.name : undefined}
                            className="inline-flex items-center gap-1 text-emerald-700 font-bold hover:underline"
                          >
                            ✓ {file.name} <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-emerald-700 font-bold">✓ {file.name}</span>
                        )
                      ) : (
                        <span className="text-slate-400">ยังไม่ได้แนบ</span>
                      )}
                    </div>
                  );
                })}
                {employee.attachment_notes && (
                  <p className="text-[11px] text-slate-500 pt-1">หมายเหตุเอกสาร: {employee.attachment_notes}</p>
                )}
              </div>
            </div>
          </div>
        </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
    </ModalPortal>
  );
}