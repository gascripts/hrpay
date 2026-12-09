'use client';

import React, { useEffect, useState } from 'react';

interface LicensePanelProps {
  companyId: string;
  companySlug?: string;
}

interface LicenseInfo {
  valid: boolean;
  status: string;
  plan: string;
  licenseKey: string | null;
  expiresAt: string | null;
  maxEmployees: number;
  maxBranches: number;
  usage: {
    employees: number;
    branches: number;
  };
  message?: string;
}

export default function LicenseManagementCard({ companyId, companySlug }: LicensePanelProps) {
  const [info, setInfo] = useState<LicenseInfo | null>(null);
  const [newKey, setNewKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = async (refresh = false) => {
    if (!companyId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/license?companyId=${encodeURIComponent(companyId)}&refresh=${refresh ? '1' : '0'}`);
      const data = await res.json();
      if (res.ok && data.license) {
        setInfo(data.license);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus(false);
  }, [companyId]);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKey.trim()) return;
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'activate',
          companyId,
          licenseKey: newKey.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'อัปเดต License ไม่สำเร็จ');
      setInfo(data.license);
      setNewKey('');
      setFeedback({ type: 'ok', text: 'อัปเดต License Key และโควตาเรียบร้อยแล้ว' });
    } catch (err: unknown) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    } finally {
      setSaving(false);
    }
  };

  const empPct = info && info.maxEmployees > 0
    ? Math.min(100, Math.round((info.usage.employees / info.maxEmployees) * 100))
    : 0;
  const branchPct = info && info.maxBranches > 0
    ? Math.min(100, Math.round((info.usage.branches / info.maxBranches) * 100))
    : 0;

  return (
    <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-white">สิทธิ์การใช้งานและโควตา (License Key)</h3>
          <p className="text-xs text-slate-400">จัดการคีย์แพ็กเกจ ตรวจสอบจำนวนพนักงานและสาขาสูงสุด</p>
        </div>
        <button
          type="button"
          onClick={() => loadStatus(true)}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
        >
          {loading ? 'กำลังตรวจสอบ...' : 'ซิงก์สิทธิ์ล่าสุด'}
        </button>
      </div>

      {info && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-xs text-slate-400">สถานะ / แพ็กเกจ</div>
            <div className="mt-1 flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${info.valid ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'}`}>
                {info.status}
              </span>
              <span className="font-bold text-white">{info.plan}</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              หมดอายุ: {info.expiresAt ? new Date(info.expiresAt).toLocaleDateString('th-TH') : 'ไม่จำกัด'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex justify-between text-xs text-slate-400">
              <span>โควตาพนักงาน</span>
              <span className="text-slate-200 font-semibold">{info.usage.employees} / {info.maxEmployees} คน</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 mt-2 overflow-hidden">
              <div className="h-full bg-indigo-500" style={{ width: `${empPct}%` }} />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex justify-between text-xs text-slate-400">
              <span>โควตาสาขา / จุดเช็กอิน</span>
              <span className="text-slate-200 font-semibold">{info.usage.branches} / {info.maxBranches} สาขา</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 mt-2 overflow-hidden">
              <div className="h-full bg-cyan-500" style={{ width: `${branchPct}%` }} />
            </div>
          </div>
        </div>
      )}

      {companySlug && (
        <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-400">ลิงก์เข้าสู่ระบบเฉพาะบริษัท:</span>
          <code className="text-indigo-300 font-mono">/c/{companySlug}</code>
        </div>
      )}

      {feedback && (
        <div className={`p-3 rounded-xl text-xs border ${feedback.type === 'ok' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/15 border-rose-500/30 text-rose-300'}`}>
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleActivate} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          placeholder={info?.licenseKey ? `คีย์ปัจจุบัน: ${info.licenseKey} (กรอกคีย์ใหม่เพื่ออัปเกรด/ต่ออายุ)` : 'กรอก License Key เช่น HRPAY-PRO-2026-XXXX'}
          value={newKey}
          onChange={(e) => setNewKey(e.target.value.toUpperCase())}
          className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono focus:outline-none focus:border-indigo-500"
        />
        <button
          type="submit"
          disabled={saving || !newKey.trim()}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-semibold text-white whitespace-nowrap"
        >
          {saving ? 'กำลังตรวจสอบ...' : 'เปิดใช้งาน / ต่ออายุคีย์'}
        </button>
      </form>
    </div>
  );
}
