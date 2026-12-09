"use client";

import { motion, AnimatePresence } from "framer-motion";
import { Printer, X, FileCheck2 } from "lucide-react";
import { ModalPortal } from "./ModalPortal";
import { Employee, PayrollRecord } from "@/types/hr";
import { calculateTenure, formatCurrency, formatThaiDate } from "@/lib/utils";

interface Props {
  open: boolean;
  onClose: () => void;
  docType: "payslip" | "employment_cert" | "salary_cert" | "attendance_report";
  employee: Employee;
  payrollRecord?: PayrollRecord | null;
}

export function PrintableDocumentModal({
  open,
  onClose,
  docType,
  employee,
  payrollRecord,
}: Props) {
  const tenure = calculateTenure(employee.hire_date);
  const todayStr = formatThaiDate(new Date().toISOString());

  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
            onClick={onClose}
          >
            <motion.div
              initial={{ scale: 0.94, y: 16, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.94, y: 16, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 26 }}
              onClick={(e: React.MouseEvent) => e.stopPropagation()}
              className="bg-white rounded-3xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-2xl border-2 border-white/80 my-auto"
            >
            <div className="no-print p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <FileCheck2 className="w-5 h-5 text-indigo-600" />
                ตัวอย่างเอกสาร ({docType === "payslip" ? "สลิปเงินเดือน" : docType === "employment_cert" ? "หนังสือรับรองการทำงาน" : docType === "salary_cert" ? "หนังสือรับรองเงินเดือน" : "รายงานสรุปการลงเวลา"})
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 text-xs font-bold shadow"
                >
                  <Printer className="w-4 h-4" />
                  พิมพ์ / บันทึกเป็น PDF
                </button>
                <button
                  onClick={onClose}
                  className="p-2 rounded-xl hover:bg-slate-200 text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="font-formal-doc p-8 text-slate-800 space-y-6">
              {/* Company Header */}
              <div className="flex items-start justify-between border-b-2 border-indigo-600 pb-4">
                <div>
                  <h2 className="text-2xl font-extrabold text-indigo-700">HRPay Pulse Co., Ltd.</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    21 ถนนอโศกมนตรี แขวงคลองเตยเหนือ เขตวัฒนา กรุงเทพมหานคร 10110
                  </p>
                </div>
                <div className="text-right text-xs text-slate-500">
                  <p>วันที่ออกเอกสาร: {todayStr}</p>
                  <p className="font-mono">REF: DOC-{employee.emp_code}-{Date.now().toString().slice(-4)}</p>
                </div>
              </div>

              {docType === "payslip" && payrollRecord ? (
                <div className="space-y-5">
                  <div className="text-center">
                    <h3 className="text-lg font-bold">ใบแจ้งเงินเดือน / PAYSLIP</h3>
                    <p className="text-sm text-slate-500">ประจำงวดเดือน {payrollRecord.period_month}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-50 p-4 text-xs">
                    <div>
                      <p><strong>รหัสพนักงาน:</strong> {employee.emp_code}</p>
                      <p><strong>ชื่อ-นามสกุล:</strong> {employee.full_name}</p>
                    </div>
                    <div>
                      <p><strong>แผนก:</strong> {employee.department_name || "-"}</p>
                      <p><strong>ตำแหน่ง:</strong> {employee.position}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div className="border border-slate-200 rounded-2xl p-4 space-y-2">
                      <h4 className="font-bold text-emerald-700 border-b pb-1">รายการเงินได้ (Earnings)</h4>
                      <div className="flex justify-between"><span>เงินเดือนพื้นฐาน</span><span>{formatCurrency(payrollRecord.base_salary)}</span></div>
                      <div className="flex justify-between"><span>ค่ากะ (Shift Allowance)</span><span>{formatCurrency(payrollRecord.shift_allowance)}</span></div>
                      <div className="flex justify-between"><span>ค่าล่วงเวลา (OT)</span><span>{formatCurrency(payrollRecord.ot_pay)}</span></div>
                      <div className="flex justify-between"><span>โบนัส (Bonus)</span><span>{formatCurrency(payrollRecord.bonus)}</span></div>
                      <div className="flex justify-between"><span>เบี้ยเลี้ยงอื่นๆ</span><span>{formatCurrency(payrollRecord.other_allowance)}</span></div>
                    </div>

                    <div className="border border-slate-200 rounded-2xl p-4 space-y-2">
                      <h4 className="font-bold text-rose-700 border-b pb-1">รายการเงินหัก (Deductions)</h4>
                      <div className="flex justify-between"><span>หักมาสาย ({payrollRecord.late_minutes} น.)</span><span>{formatCurrency(payrollRecord.late_deduction)}</span></div>
                      <div className="flex justify-between"><span>หักขาดงาน ({payrollRecord.absent_days} วัน)</span><span>{formatCurrency(payrollRecord.absent_deduction)}</span></div>
                      <div className="flex justify-between"><span>ประกันสังคม (SSO)</span><span>{formatCurrency(payrollRecord.sso_deduction)}</span></div>
                      <div className="flex justify-between"><span>กองทุนสำรองเลี้ยงชีพ (PVD)</span><span>{formatCurrency(payrollRecord.pvd_deduction)}</span></div>
                      <div className="flex justify-between"><span>ภาษีหัก ณ ที่จ่าย</span><span>{formatCurrency(payrollRecord.tax_deduction)}</span></div>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-indigo-600 text-white p-4 flex items-center justify-between">
                    <span className="font-bold text-base">เงินได้สุทธิ (Net Salary)</span>
                    <span className="text-2xl font-extrabold">{formatCurrency(payrollRecord.net_salary)}</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-6 py-4 leading-relaxed text-sm">
                  <div className="text-center">
                    <h3 className="text-xl font-bold underline underline-offset-4">
                      {docType === "employment_cert"
                        ? "หนังสือรับรองการทำงาน (Certificate of Employment)"
                        : docType === "salary_cert"
                        ? "หนังสือรับรองเงินเดือน (Salary Certificate)"
                        : "รายงานสรุปการปฏิบัติงาน"}
                    </h3>
                  </div>

                  <p className="indent-8">
                    บริษัท HRPay Pulse Co., Ltd. ขอรับรองว่า <strong>{employee.full_name}</strong> (รหัสพนักงาน{" "}
                    <span className="font-mono">{employee.emp_code}</span>) ปฏิบัติงานในตำแหน่ง{" "}
                    <strong>{employee.position}</strong> สังกัดแผนก <strong>{employee.department_name || "ทั่วไป"}</strong>{" "}
                    ตั้งแต่วันที่ <strong>{formatThaiDate(employee.hire_date)}</strong> จนถึงปัจจุบัน (รวมอายุงาน{" "}
                    <strong>{tenure.label}</strong>) และยังคงสถานะเป็นพนักงานของบริษัทฯ
                  </p>

                  {docType === "salary_cert" && (
                    <p className="indent-8">
                      โดยได้รับอัตราเงินเดือนประจำเดือนละ <strong>{formatCurrency(employee.base_salary)}</strong>{" "}
                      และค่าตอบแทนอื่นๆ ตามโครงสร้างบริษัทฯ ทั้งนี้บริษัทฯ ออกหนังสือรับรองฉบับนี้เพื่อใช้เป็นหลักฐานตามความประสงค์ของพนักงาน
                    </p>
                  )}

                  <div className="pt-12 flex justify-end">
                    <div className="text-center w-60 space-y-1">
                      <div className="border-b border-slate-400 h-10" />
                      <p className="font-bold text-xs pt-2">พิมลพรรณ รัตนากร</p>
                      <p className="text-xs text-slate-500">ผู้จัดการฝ่ายทรัพยากรบุคคล (HR Manager)</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
    </ModalPortal>
  );
}
