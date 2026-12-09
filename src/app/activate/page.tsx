'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function ActivateCompanyPage() {
  const router = useRouter();
  const [licenseKey, setLicenseKey] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [slug, setSlug] = useState('');
  const [adminName, setAdminName] = useState('ผู้ดูแลระบบ');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    loginUrl: string;
    plan: string;
    maxEmployees: number;
    maxBranches: number;
  } | null>(null);

  const handleSlugChange = (val: string) => {
    const cleaned = val
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-');
    setSlug(cleaned);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'onboard',
          licenseKey,
          companyName,
          slug,
          adminName,
          adminUsername,
          adminPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'เปิดใช้งานไม่สำเร็จ');
      }
      setResult({
        loginUrl: data.loginUrl,
        plan: data.license.plan,
        maxEmployees: data.license.maxEmployees,
        maxBranches: data.license.maxBranches,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900/90 border border-slate-800 p-6 md:p-8 shadow-2xl">
        <div className="mb-6">
          <span className="inline-block px-3 py-1 text-xs font-semibold rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 mb-3">
            HRPay SaaS Activation
          </span>
          <h1 className="text-2xl font-bold text-white">เปิดใช้งานระบบบริษัทใหม่</h1>
          <p className="text-sm text-slate-400 mt-1">
            กรอก License Key ที่ได้รับ เพื่อสร้างพื้นที่ทำงานและลิงก์เข้าสู่ระบบเฉพาะองค์กรของคุณ
          </p>
        </div>

        {result ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 space-y-2">
              <div className="font-semibold text-base">เปิดใช้งานบริษัทสำเร็จแล้ว!</div>
              <div className="text-sm">แพ็กเกจ: <strong>{result.plan}</strong></div>
              <div className="text-sm">
                โควตา: พนักงานสูงสุด <strong>{result.maxEmployees}</strong> คน / สาขาสูงสุด <strong>{result.maxBranches}</strong> สาขา
              </div>
              <div className="pt-2">
                <span className="text-xs text-emerald-300/80 block mb-1">ลิงก์เข้าสู่ระบบเฉพาะบริษัทของคุณ:</span>
                <code className="block w-full p-2.5 rounded-lg bg-slate-950 text-emerald-300 text-sm break-all border border-emerald-500/20">
                  {typeof window !== 'undefined' ? `${window.location.origin}${result.loginUrl}` : result.loginUrl}
                </code>
              </div>
            </div>

            <button
              type="button"
              onClick={() => router.push(result.loginUrl)}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition"
            >
              ไปยังหน้าเข้าสู่ระบบบริษัทของฉัน →
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">License Key *</label>
              <input
                type="text"
                required
                placeholder="HRPAY-PRO-2026-XXXX"
                value={licenseKey}
                onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">ชื่อบริษัท / องค์กร *</label>
              <input
                type="text"
                required
                placeholder="เช่น บริษัท ตัวอย่าง จำกัด"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                รหัสลิงก์เฉพาะบริษัท (Path URL) *
              </label>
              <div className="flex items-center rounded-xl bg-slate-950 border border-slate-700 overflow-hidden focus-within:border-indigo-500">
                <span className="px-3 text-xs text-slate-400 bg-slate-900 py-2.5 border-r border-slate-800">
                  /c/
                </span>
                <input
                  type="text"
                  required
                  placeholder="acme-thai"
                  value={slug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  className="w-full px-3 py-2.5 bg-transparent text-white text-sm focus:outline-none"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                ใช้ตัวอักษรภาษาอังกฤษพิมพ์เล็ก ตัวเลข หรือขีดกลาง (-) เท่านั้น
              </p>
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-slate-300">บัญชีผู้ดูแลระบบคนแรก (Admin)</div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">ชื่อ-นามสกุล ผู้ดูแล</label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Password *</label>
                  <input
                    type="password"
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold transition mt-2"
            >
              {loading ? 'กำลังตรวจสอบ License และสร้างระบบ...' : 'ยืนยันเปิดใช้งานระบบ'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
