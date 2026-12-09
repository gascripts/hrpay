"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, MapPinned, Save, Plus, Edit3, Users, Landmark } from "lucide-react";
import { Company, Employee } from "@/types/hr";
import { WeeklyOffDaysPicker } from "./WeeklyOffDaysPicker";

interface Props {
  companies: Company[];
  employees: Employee[];
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
}

export function CompanySettingsPanel({ companies, employees, onNotify, onRefresh }: Props) {
  const primary = companies[0];
  const [savingMain, setSavingMain] = useState(false);
  const [savingBranch, setSavingBranch] = useState(false);

  const [mainCompany, setMainCompany] = useState<Record<string, unknown>>({
    name: primary?.name || "",
    tax_id: primary?.tax_id || "",
    branch_code: primary?.branch_code || "00000",
    branch_name: primary?.branch_name || "สำนักงานใหญ่",
    sso_account_no: "",
    sso_branch_code: "00",
    efiling_mode: "export_file",
    address: primary?.address || "",
    phone: "",
  });

  const [branchForm, setBranchForm] = useState<{
    id?: number;
    name: string;
    code: string;
    branchCode: string;
    branchName: string;
    parentCompanyId: string;
    taxId: string;
    address: string;
  }>({
    name: "",
    code: "",
    branchCode: "00001",
    branchName: "",
    parentCompanyId: primary?.id ? String(primary.id) : "",
    taxId: primary?.tax_id || "",
    address: "",
  });

  const loadMainCompanyDetails = useCallback(async () => {
    try {
      const res = await fetch("/api/payroll-suite", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && data.company) {
        setMainCompany(data.company);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadMainCompanyDetails();
  }, [loadMainCompanyDetails]);

  const handleSaveMainCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMain(true);
    try {
      const res = await fetch("/api/payroll-suite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_company_and_payroll_settings",
          company: mainCompany,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        onNotify(
          "บันทึกข้อมูลบริษัทหลักสำเร็จ",
          "อัปเดตข้อมูลนิติบุคคล เลขผู้เสียภาษี และประกันสังคมเรียบร้อยแล้ว",
          "success"
        );
        await onRefresh();
        await loadMainCompanyDetails();
      } else {
        onNotify("บันทึกไม่สำเร็จ", data.error || "กรุณาลองใหม่อีกครั้ง", "error");
      }
    } finally {
      setSavingMain(false);
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBranch(true);
    try {
      const res = await fetch("/api/enterprise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "upsert_company", payload: branchForm }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("บันทึกสาขาไม่สำเร็จ", data.error || "กรุณาตรวจสอบรหัสสาขา", "error");
        return;
      }
      onNotify(
        branchForm.id ? "อัปเดตข้อมูลสาขาเรียบร้อย" : "เพิ่มบริษัท / สาขาใหม่เรียบร้อย",
        `${branchForm.name} (${branchForm.code})`,
        "success"
      );
      setBranchForm({
        name: "",
        code: "",
        branchCode: "00001",
        branchName: "",
        parentCompanyId: primary?.id ? String(primary.id) : "",
        taxId: String(mainCompany.tax_id || ""),
        address: "",
      });
      await onRefresh();
    } finally {
      setSavingBranch(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Main Company Legal / Tax / SSO Profile */}
      <form onSubmit={handleSaveMainCompany} className="glass-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <Landmark className="w-5 h-5 text-sky-600" /> ข้อมูลบริษัทหลัก (นิติบุคคล, ภาษี ภ.ง.ด. & ประกันสังคม)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              ข้อมูลนี้จะแสดงบนสลิปเงินเดือน หนังสือรับรองการทำงาน 50 ทวิ และรายงานประกันสังคม (สปส.1-10)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2">
            <label className="font-bold text-slate-700">ชื่อบริษัท (นิติบุคคล) *</label>
            <input
              required
              placeholder="เช่น บริษัท เอ็มพรีโอ เทค จำกัด"
              value={String(mainCompany.name || "")}
              onChange={(e) => setMainCompany({ ...mainCompany, name: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5 font-bold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">เบอร์โทรสำนักงาน</label>
            <input
              placeholder="02-xxx-xxxx"
              value={String(mainCompany.phone || "")}
              onChange={(e) => setMainCompany({ ...mainCompany, phone: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">เลขประจำตัวผู้เสียภาษี (13 หลัก)</label>
            <input
              placeholder="0105556000000"
              value={String(mainCompany.tax_id || "")}
              onChange={(e) => setMainCompany({ ...mainCompany, tax_id: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5 font-mono font-bold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">รหัสสาขาสรรพากร (สนญ. = 00000)</label>
            <input
              placeholder="00000"
              value={String(mainCompany.branch_code || "00000")}
              onChange={(e) => setMainCompany({ ...mainCompany, branch_code: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5 font-mono"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">ชื่อสาขาหลัก</label>
            <input
              placeholder="สำนักงานใหญ่"
              value={String(mainCompany.branch_name || "")}
              onChange={(e) => setMainCompany({ ...mainCompany, branch_name: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5 font-semibold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">เลขบัญชีนายจ้างประกันสังคม</label>
            <input
              placeholder="10-0000000-0"
              value={String(mainCompany.sso_account_no || "")}
              onChange={(e) => setMainCompany({ ...mainCompany, sso_account_no: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5 font-mono"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">รหัสสาขาประกันสังคม</label>
            <input
              placeholder="00"
              value={String(mainCompany.sso_branch_code || "00")}
              onChange={(e) => setMainCompany({ ...mainCompany, sso_branch_code: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5 font-mono"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">ช่องทางยื่นภาษี ภ.ง.ด.1</label>
            <select
              value={String(mainCompany.efiling_mode || "export_file")}
              onChange={(e) => setMainCompany({ ...mainCompany, efiling_mode: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5 font-bold"
            >
              <option value="export_file">ส่งออกไฟล์ TXT/CSV อัปโหลด e-Filing</option>
              <option value="ewht_api">เชื่อมต่อ API (e-Withholding Tax)</option>
            </select>
          </div>
          <div className="md:col-span-2 lg:col-span-3">
            <label className="font-bold text-slate-700">ที่อยู่จดทะเบียนบริษัท</label>
            <textarea
              rows={2}
              placeholder="เลขที่ อาคาร ถนน แขวง เขต จังหวัด รหัสไปรษณีย์..."
              value={String(mainCompany.address || "")}
              onChange={(e) => setMainCompany({ ...mainCompany, address: e.target.value })}
              className="mt-1 w-full bg-white px-3.5 py-2.5"
            />
          </div>
          <div className="md:col-span-2 lg:col-span-3 rounded-2xl bg-sky-50/70 border border-sky-200 p-4">
            <WeeklyOffDaysPicker
              label="วันทำงาน & วันหยุดประจำสัปดาห์มาตรฐานของบริษัท (ระบบจะปิดหน้าลงเวลาอัตโนมัติในวันหยุด)"
              value={String(mainCompany.default_weekly_off_days || "เสาร์-อาทิตย์")}
              onChange={(val) => setMainCompany({ ...mainCompany, default_weekly_off_days: val })}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingMain}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] hover:brightness-105 text-white px-6 py-2.5 font-extrabold shadow-md disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{savingMain ? "กำลังบันทึก..." : "บันทึกข้อมูลบริษัทหลัก"}</span>
        </button>
      </form>

      {/* Multi-Company / Subsidiary / Branch Management */}
      <div className="glass-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
              <Building2 className="w-5 h-5 text-indigo-600" /> ตั้งค่าบริษัทในเครือ & สาขาทั้งหมด ({companies.length} แห่ง)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              เพิ่ม/แก้ไข บริษัทแม่ บริษัทย่อย และสาขาต่างจังหวัด เพื่อผูกพนักงาน จุด GPS และการคำนวณเงินเดือนแยกสาขา
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveBranch} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-sky-50/60 border border-sky-200/80 rounded-2xl p-4">
          <input
            required
            placeholder="ชื่อบริษัท / บริษัทย่อย *"
            value={branchForm.name}
            onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
            className="bg-white px-3.5 py-2 font-semibold"
          />
          <input
            required
            placeholder="รหัสบริษัท/สาขา (เช่น HQ, BKK-01) *"
            value={branchForm.code}
            onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })}
            className="bg-white px-3.5 py-2 font-mono font-bold"
          />
          <input
            placeholder="ชื่อสาขา (เช่น สำนักงานใหญ่ / เชียงใหม่)"
            value={branchForm.branchName}
            onChange={(e) => setBranchForm({ ...branchForm, branchName: e.target.value })}
            className="bg-white px-3.5 py-2 font-semibold"
          />
          <input
            placeholder="รหัสสาขาสรรพากร (เช่น 00000, 00001)"
            value={branchForm.branchCode}
            onChange={(e) => setBranchForm({ ...branchForm, branchCode: e.target.value })}
            className="bg-white px-3.5 py-2 font-mono"
          />
          <select
            value={branchForm.parentCompanyId}
            onChange={(e) => setBranchForm({ ...branchForm, parentCompanyId: e.target.value })}
            className="bg-white px-3.5 py-2 font-semibold"
          >
            <option value="">เป็นบริษัทแม่ (Parent Company)</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                สาขา/บริษัทย่อยของ: {c.name} ({c.code})
              </option>
            ))}
          </select>
          <input
            placeholder="เลขประจำตัวผู้เสียภาษี (13 หลัก)"
            value={branchForm.taxId}
            onChange={(e) => setBranchForm({ ...branchForm, taxId: e.target.value })}
            className="bg-white px-3.5 py-2 font-mono"
          />
          <input
            placeholder="ที่อยู่สาขา / สำนักงาน"
            value={branchForm.address}
            onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })}
            className="sm:col-span-2 bg-white px-3.5 py-2"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={savingBranch}
              className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold px-4 py-2 shadow-sm transition inline-flex items-center justify-center gap-1.5"
            >
              {branchForm.id ? <Save className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{branchForm.id ? "อัปเดตสาขา" : "เพิ่มบริษัท / สาขา"}</span>
            </button>
            {branchForm.id && (
              <button
                type="button"
                onClick={() =>
                  setBranchForm({
                    name: "",
                    code: "",
                    branchCode: "00001",
                    branchName: "",
                    parentCompanyId: primary?.id ? String(primary.id) : "",
                    taxId: String(mainCompany.tax_id || ""),
                    address: "",
                  })
                }
                className="rounded-xl bg-white border border-slate-200 text-slate-700 font-bold px-3.5 py-2 hover:bg-slate-100"
              >
                ยกเลิก
              </button>
            )}
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {companies.map((c) => {
            const empCount = employees.filter((e) => Number(e.company_id || 1) === c.id).length;
            const parentComp = c.parent_company_id
              ? companies.find((p) => p.id === c.parent_company_id)
              : null;
            return (
              <div
                key={c.id}
                className="rounded-2xl border border-sky-100 bg-white p-4 space-y-2 shadow-xs hover:border-sky-300 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-700">
                      {c.code} • สาขา {c.branch_code || "00000"}
                    </span>
                    <p className="font-extrabold text-slate-900 mt-1.5 truncate">{c.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {c.branch_name || "สำนักงานใหญ่"}
                      {parentComp ? ` • ในเครือ ${parentComp.name}` : " • บริษัทแม่"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setBranchForm({
                        id: c.id,
                        name: c.name,
                        code: c.code,
                        branchCode: c.branch_code || "00000",
                        branchName: c.branch_name || "",
                        parentCompanyId: c.parent_company_id ? String(c.parent_company_id) : "",
                        taxId: c.tax_id || "",
                        address: c.address || "",
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-700 px-2.5 py-1 text-[11px] font-bold shrink-0"
                  >
                    <Edit3 className="w-3 h-3" /> แก้ไข
                  </button>
                </div>
                {c.address && (
                  <p className="text-[11px] text-slate-500 flex items-start gap-1 line-clamp-2">
                    <MapPinned className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{c.address}</span>
                  </p>
                )}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-indigo-500" />
                    พนักงาน: <strong>{empCount} คน</strong>
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 truncate max-w-[140px]">
                    Tax: {c.tax_id || "-"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
