'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';

interface CompanyPublicInfo {
  id: string;
  name: string;
  slug: string;
  logo_url?: string | null;
  license_status?: string;
}

function CompanySlugLoginContent() {
  const params = useParams<{ companySlug: string }>();
  const router = useRouter();
  const slug = String(params?.companySlug || '').toLowerCase();

  const [company, setCompany] = useState<CompanyPublicInfo | null>(null);
  const [loadingCompany, setLoadingCompany] = useState(true);
  const [notFoundErr, setNotFoundErr] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoadingCompany(true);
    fetch(`/api/companies/by-slug?slug=${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'ไม่พบบริษัทนี้');
        setCompany(data.company);
      })
      .catch((err: unknown) => {
        setNotFoundErr(err instanceof Error ? err.message : 'ไม่พบบริษัทนี้');
      })
      .finally(() => setLoadingCompany(false));
  }, [slug]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setSubmitting(true);
    setLoginError(null);

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          companyId: company.id,
          companySlug: company.slug,
          username,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'เข้าสู่ระบบไม่สำเร็จ');
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('hrpay_company_id', company.id);
        localStorage.setItem('hrpay_company_slug', company.slug);
      }
      router.push('/');
    } catch (err: unknown) {
      setLoginError(err instanceof Error ? err.message : 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingCompany) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
        กำลังโหลดข้อมูลองค์กร...
      </div>
    );
  }

  if (notFoundErr || !company) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-4">
          <h1 className="text-xl font-bold text-rose-400">ไม่พบลิงก์บริษัทนี้</h1>
          <p className="text-sm text-slate-400">{notFoundErr || 'กรุณาตรวจสอบ URL ที่ได้รับจากผู้ดูแลระบบ'}</p>
          <button
            type="button"
            onClick={() => router.push('/activate')}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white"
          >
            เปิดใช้งานบริษัทใหม่ด้วย License Key
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-slate-900/90 border border-slate-800 p-6 md:p-8 shadow-2xl">
        <div className="text-center mb-6">
          <span className="inline-block px-3 py-1 text-xs rounded-full bg-slate-800 text-slate-300 mb-2">
            /c/{company.slug}
          </span>
          <h1 className="text-2xl font-bold text-white">{company.name}</h1>
          <p className="text-xs text-slate-400 mt-1">เข้าสู่ระบบ HRPay สำหรับพนักงานและผู้ดูแลระบบ</p>
        </div>

        {company.license_status && company.license_status !== 'ACTIVE' && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs">
            สถานะ License ของบริษัท: <strong>{company.license_status}</strong> (ผู้ดูแลระบบยังสามารถเข้าสู่ระบบเพื่อต่ออายุคีย์ได้)
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          {loginError && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm">
              {loginError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              รหัสพนักงาน หรือ Username
            </label>
            <input
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="เช่น EMP-001 หรือ admin"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">รหัสผ่าน</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold transition"
          >
            {submitting ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function CompanySlugLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
          กำลังโหลดหน้าเข้าสู่ระบบ...
        </div>
      }
    >
      <CompanySlugLoginContent />
    </Suspense>
  );
}
