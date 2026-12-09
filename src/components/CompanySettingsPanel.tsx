"use client";

import React, { useState, useEffect } from "react";
import { Company, Employee } from "@/types/hr";
import { Building2, Plus, Pencil, Trash2, CheckCircle2, X, Users } from "lucide-react";
import { ModalPortal } from "./ModalPortal";
import LicenseManagementCard from "./LicenseManagementCard";

interface Props {
  companies: Company[];
  employees: Employee[];
  onNotify: (title: string, message: string, type: "success" | "error" | "warning" | "info") => void;
  onRefresh: () => void;
}

export function CompanySettingsPanel({ companies, employees, onNotify, onRefresh }: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [form, setForm] = useState({ name: "", taxId: "", address: "", phone: "", isActive: true });
  const [saving, setSaving] = useState(false);
  const [selectedLicenseCompanyId, setSelectedLicenseCompanyId] = useState<string>(
    companies?.[0]?.id ? String(companies[0].id) : "1"
  );

  useEffect(() => {
    if (companies && companies.length > 0) {
      const exists = companies.some((c) => String(c.id) === selectedLicenseCompanyId);
      if (!exists) {
        setSelectedLicenseCompanyId(String(companies[0].id));
      }
    }
  }, [companies, selectedLicenseCompanyId]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", taxId: "", address: "", phone: "", isActive: true });
    setModalOpen(true);
  };

  const openEdit = (c: Company & { phone?: string | null }) => {
    setEditing(c);
    setForm({
      name: c.name,
      taxId: c.tax_id || "",
      address: c.address || "",
      phone: c.phone || "",
      isActive: c.is_active !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/enterprise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_company",
          id: editing?.id,
          ...form,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "บันทึกไม่สำเร็จ");
      onNotify("สำเร็จ", editing ? "อัปเดตข้อมูลบริษัทเรียบร้อย" : "เพิ่มบริษัทในเครือเรียบร้อย", "success");
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      onNotify("ผิดพลาด", err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Company) => {
    if (c.id === 1) {
      onNotify("ไม่สามารถลบได้", "บริษัทหลักเริ่มต้นไม่สามารถลบได้", "warning");
      return;
    }
    if (!confirm(`ยืนยันลบบริษัท "${c.name}" ?`)) return;
    try {
      const res = await fetch("/api/enterprise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_company", id: c.id }),
      });
      if (!res.ok) throw new Error("ลบไม่สำเร็จ");
      onNotify("สำเร็จ", "ลบบริษัทเรียบร้อย", "success");
      onRefresh();
    } catch (err) {
      onNotify("ผิดพลาด", err instanceof Error ? err.message : "เกิดข้อผิดพลาด", "error");
    }
  };

  return (
    <div className="space-y-6">
      {/* License & Quota Management Card */}
      <div className="space-y-2">
        {companies.length > 1 && (
          <div className="flex items-center justify-end gap-2">
            <label className="text-xs font-semibold text-slate-600">ดูสถานะ License ของบริษัท:</label>
            <select
              value={selectedLicenseCompanyId}
              onChange={(e) => setSelectedLicenseCompanyId(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800"
            >
              {companies.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <LicenseManagementCard companyId={selectedLicenseCompanyId} />
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">จัดการหลายบริษัท (Multi-Company)</h3>
            <p className="text-xs text-slate-500">รองรับบริษัทในเครือหลายนิติบุคคล แยกเลขประจำตัวผู้เสียภาษีและโครงสร้างพนักงาน</p>
          </div>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"
        >
          <Plus className="w-4 h-4" /> เพิ่มบริษัทในเครือ
        </button>
      </div>

      {/* List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {companies.map((c) => {
          const empCount = employees.filter((e) => (e.company_id || 1) === c.id).length;
          const compPhone = (c as Company & { phone?: string | null }).phone;
          return (
            <div key={c.id} className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-sm flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-extrabold text-sm">
                      #{c.id}
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{c.name}</h4>
                      <span className="text-[11px] font-mono text-slate-400">TAX ID: {c.tax_id || "-"}</span>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${c.is_active !== false ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                    <CheckCircle2 className="w-3 h-3" /> {c.is_active !== false ? "ใช้งาน" : "ปิดใช้งาน"}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-3 line-clamp-2">{c.address || "ยังไม่ระบุที่อยู่"}</p>
                {compPhone && <p className="text-xs text-slate-400 mt-1">โทร: {compPhone}</p>}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-600 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5" /> พนักงาน {empCount} คน
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => openEdit(c)}
                    className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-indigo-600 transition cursor-pointer"
                    title="แก้ไข"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {c.id !== 1 && (
                    <button
                      onClick={() => handleDelete(c)}
                      className="p-2 rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                      title="ลบ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal */}
      {modalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-900">
                  {editing ? "แก้ไขข้อมูลบริษัท" : "เพิ่มบริษัทในเครือ"}
                </h3>
                <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-xl hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">ชื่อบริษัท / นิติบุคคล *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                  placeholder="เช่น บริษัท เอ็นเตอร์ไพรส์ จำกัด"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">เลขประจำตัวผู้เสียภาษี</label>
                  <input
                    value={form.taxId}
                    onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                    className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900"
                    placeholder="010556XXXXXXX"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">เบอร์โทรศัพท์</label>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                    placeholder="02-XXX-XXXX"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">ที่อยู่บริษัท</label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="rounded"
                />
                เปิดใช้งานบริษัทนี้
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border text-xs font-bold">
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving ? "กำลังบันทึก..." : "บันทึก"}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default CompanySettingsPanel;
