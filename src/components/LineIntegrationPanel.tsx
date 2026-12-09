"use client";

import { useCallback, useEffect, useState } from "react";
import {
  MessageCircle,
  KeyRound,
  Save,
  RefreshCw,
  Copy,
  Check,
  ShieldAlert,
  Activity,
  ExternalLink,
} from "lucide-react";
import { LoadingSpinner } from "./LoadingSpinner";

interface LineLogItem {
  id: number;
  employee_id: number | null;
  full_name?: string;
  emp_code?: string;
  line_user_id: string;
  event_type: string;
  status: string;
  error_message?: string;
  created_at: string;
}

interface QuotaData {
  configured: boolean;
  limit: number;
  used: number;
  remaining: number;
  safetyCap: number;
  notifyEmployeeMode: "pwa_first" | "always_line" | "off";
  safetyTriggered: boolean;
  recentLogs: LineLogItem[];
}

export function LineIntegrationPanel({
  actorRole,
  onNotify,
}: {
  actorRole: string;
  onNotify: (
    title: string,
    message: string,
    type: "success" | "warning" | "error" | "info"
  ) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [quota, setQuota] = useState<QuotaData | null>(null);

  const [channelAccessToken, setChannelAccessToken] = useState("");
  const [channelSecret, setChannelSecret] = useState("");
  const [loginChannelId, setLoginChannelId] = useState("");
  const [loginChannelSecret, setLoginChannelSecret] = useState("");
  const [liffId, setLiffId] = useState("");
  const [safetyCap, setSafetyCap] = useState("20");
  const [notifyEmployeeMode, setNotifyEmployeeMode] = useState<
    "pwa_first" | "always_line" | "off"
  >("pwa_first");

  const [origin, setOrigin] = useState("");
  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, qRes] = await Promise.all([
        fetch("/api/line/settings?mode=admin", { cache: "no-store" }),
        fetch("/api/line/quota", { cache: "no-store" }),
      ]);
      const sData = await sRes.json();
      const qData = await qRes.json();

      if (sData?.ok && sData.settings) {
        const s = sData.settings;
        setChannelAccessToken(s.channelAccessTokenMasked || "");
        setChannelSecret(s.channelSecretMasked || "");
        setLoginChannelId(s.loginChannelId || "");
        setLoginChannelSecret(s.loginChannelSecretMasked || "");
        setLiffId(s.liffId || "");
        setSafetyCap(String(s.safetyCap ?? 20));
        setNotifyEmployeeMode(s.notifyEmployeeMode || "pwa_first");
      }
      if (qData?.ok) {
        setQuota(qData as QuotaData);
      }
    } catch {
      onNotify("โหลดข้อมูลไม่สำเร็จ", "ไม่สามารถดึงสถานะ LINE OA ได้", "error");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/line/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole,
          channelAccessToken,
          channelSecret,
          loginChannelId,
          loginChannelSecret,
          liffId,
          safetyCap: Number(safetyCap || 20),
          notifyEmployeeMode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("บันทึกไม่สำเร็จ", data.error || "กรุณาลองใหม่", "error");
        return;
      }
      onNotify("บันทึกการตั้งค่า LINE สำเร็จ ✓", "ระบบพร้อมใช้งาน LINE OA & LIFF แล้ว", "success");
      await loadData();
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSavePolicy = async (
    nextMode: "pwa_first" | "always_line" | "off",
    nextCap: number
  ) => {
    setSavingPolicy(true);
    try {
      const res = await fetch("/api/line/quota", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorRole,
          notifyEmployeeMode: nextMode,
          safetyCap: nextCap,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setNotifyEmployeeMode(nextMode);
        setSafetyCap(String(nextCap));
        setQuota((prev) =>
          prev
            ? {
                ...prev,
                notifyEmployeeMode: nextMode,
                safetyCap: nextCap,
                safetyTriggered: prev.remaining <= nextCap,
              }
            : prev
        );
        onNotify("อัปเดตนโยบายแจ้งเตือนแล้ว ✓", "บันทึกค่า Safety Cap และโหมดส่งแจ้งเตือนเรียบร้อย", "success");
      }
    } catch {
      onNotify("เกิดข้อผิดพลาด", "อัปเดตนโยบายไม่สำเร็จ", "error");
    } finally {
      setSavingPolicy(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="glass-card p-10">
        <LoadingSpinner />
      </div>
    );
  }

  const usedPct = quota && quota.limit > 0 ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 0;

  return (
    <div className="space-y-6 text-xs">
      {/* 1. Quota & Policy Card */}
      <div className="glass-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#06C755] text-white flex items-center justify-center shadow-md">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                สถานะโควตา LINE Push รายเดือน (ประหยัดโควตา 300 ข้อความ/เดือน)
              </h3>
              <p className="text-[11px] text-slate-500">
                ยื่นลาผ่าน LIFF (0 โควตา) • หัวหน้ากดอนุมัติในแชตตอบกลับด้วย replyToken (0 โควตา) • เสียเฉพาะ Push แจ้งหัวหน้า
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadData()}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2 font-bold transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> รีเฟรชยอดจริง
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-3xl bg-emerald-50/80 border border-emerald-200 p-4">
            <p className="text-[11px] font-bold text-emerald-700">ใช้ไปแล้วเดือนนี้</p>
            <p className="text-2xl font-black text-emerald-950 mt-1">
              {quota?.used ?? 0} <span className="text-xs font-bold text-emerald-700">/ {quota?.limit ?? 300} ข้อความ</span>
            </p>
            <div className="mt-2.5 h-2.5 w-full rounded-full bg-emerald-200/70 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  quota?.safetyTriggered ? "bg-rose-500" : "bg-[#06C755]"
                }`}
                style={{ width: `${usedPct}%` }}
              />
            </div>
          </div>

          <div className="rounded-3xl bg-sky-50/80 border border-sky-200 p-4">
            <p className="text-[11px] font-bold text-sky-700">โควตาคงเหลือ</p>
            <p className="text-2xl font-black text-sky-950 mt-1">
              {quota?.remaining ?? 300} <span className="text-xs font-bold text-sky-700">ข้อความ</span>
            </p>
            {quota?.safetyTriggered ? (
              <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-extrabold text-rose-600">
                <ShieldAlert className="w-3.5 h-3.5" />
                ถึงจุดตัด Safety Cap แล้ว — สลับไปใช้ Web Push อัตโนมัติ
              </p>
            ) : (
              <p className="mt-2 text-[11px] font-semibold text-sky-700">
                จุดตัดอัตโนมัติ (Safety Cap): เหลือต่ำกว่า {quota?.safetyCap ?? 20} ข้อความ
              </p>
            )}
          </div>

          <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-2.5">
            <label className="font-extrabold text-slate-800 block">
              นโยบายแจ้งผลอนุมัติกลับพนักงาน
            </label>
            <select
              value={notifyEmployeeMode}
              disabled={savingPolicy}
              onChange={(e) => {
                const mode = e.target.value as "pwa_first" | "always_line" | "off";
                void handleSavePolicy(mode, Number(safetyCap || 20));
              }}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-800"
            >
              <option value="pwa_first">Web Push (PWA) เป็นหลัก • ส่ง LINE เฉพาะคนไม่เปิด PWA</option>
              <option value="always_line">บังคับส่ง LINE Push กลับพนักงานทุกครั้ง</option>
              <option value="off">ส่งเฉพาะ Web Push (PWA) เท่านั้น (ประหยัดสุด)</option>
            </select>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500 shrink-0">Safety Cap:</span>
              <input
                type="number"
                min={0}
                max={300}
                value={safetyCap}
                onChange={(e) => setSafetyCap(e.target.value)}
                className="w-20 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 font-bold text-center"
              />
              <button
                type="button"
                disabled={savingPolicy}
                onClick={() => void handleSavePolicy(notifyEmployeeMode, Number(safetyCap || 20))}
                className="rounded-xl bg-slate-900 text-white px-3 py-1 font-bold hover:bg-slate-800 transition"
              >
                อัปเดต
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. LINE Developers Credentials Form */}
      <form onSubmit={handleSaveCredentials} className="glass-card p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-600 text-white flex items-center justify-center shadow">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              ตั้งค่า LINE OA, Messaging API & LINE Login (หลังบ้าน HR/Admin)
            </h3>
            <p className="text-[11px] text-slate-500">
              กรอกข้อมูลจาก LINE Developers Console ได้ทันทีโดยไม่ต้องแก้โค้ด (ระบบเก็บเข้ารหัสใน PostgreSQL และรองรับค่าจาก .env ด้วย)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3 rounded-3xl bg-slate-50/80 border border-slate-200 p-4">
            <p className="font-black text-slate-800 flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4 text-[#06C755]" /> 1. Messaging API Channel
            </p>
            <div>
              <label className="font-bold text-slate-600">LINE_CHANNEL_ACCESS_TOKEN</label>
              <input
                type="text"
                value={channelAccessToken}
                onChange={(e) => setChannelAccessToken(e.target.value)}
                placeholder="วาง Channel Access Token (long-lived)"
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600">LINE_CHANNEL_SECRET</label>
              <input
                type="text"
                value={channelSecret}
                onChange={(e) => setChannelSecret(e.target.value)}
                placeholder="วาง Channel Secret"
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-[11px]"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-3xl bg-slate-50/80 border border-slate-200 p-4">
            <p className="font-black text-slate-800 flex items-center gap-1.5">
              <ExternalLink className="w-4 h-4 text-sky-600" /> 2. LINE Login Channel & LIFF
            </p>
            <div>
              <label className="font-bold text-slate-600">LINE_LOGIN_CHANNEL_ID</label>
              <input
                type="text"
                value={loginChannelId}
                onChange={(e) => setLoginChannelId(e.target.value)}
                placeholder="เช่น 2001234567"
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600">LINE_LOGIN_CHANNEL_SECRET</label>
              <input
                type="text"
                value={loginChannelSecret}
                onChange={(e) => setLoginChannelSecret(e.target.value)}
                placeholder="วาง LINE Login Channel Secret"
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600">NEXT_PUBLIC_LINE_LIFF_ID (LIFF ID)</label>
              <input
                type="text"
                value={liffId}
                onChange={(e) => setLiffId(e.target.value)}
                placeholder="เช่น 2001234567-AbCdEfGh"
                className="mt-1 w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-[11px]"
              />
            </div>
          </div>
        </div>

        {/* Copyable URLs for LINE Developers Console */}
        {origin && (
          <div className="rounded-3xl bg-sky-50/70 border border-sky-200 p-4 space-y-2">
            <p className="font-extrabold text-sky-900">
              URLs สำหรับนำไปวางใน LINE Developers Console:
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {[
                { key: "webhook", label: "Messaging API Webhook URL", url: `${origin}/api/line/webhook` },
                { key: "callback", label: "LINE Login Callback URL", url: `${origin}/api/auth/line/callback` },
                { key: "liff_link", label: "LIFF Endpoint (เชื่อมบัญชี)", url: `${origin}/liff/link` },
                { key: "liff_leave", label: "LIFF Endpoint (ยื่นลา & วันลา)", url: `${origin}/liff/leave` },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-white border border-sky-100 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-slate-500">{item.label}</p>
                    <p className="font-mono text-[11px] text-slate-800 truncate">{item.url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText(item.key, item.url)}
                    className="shrink-0 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 p-2 transition"
                    title="คัดลอก URL"
                  >
                    {copiedKey === item.key ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-full bg-[#06C755] hover:brightness-105 text-white px-6 py-3 font-black shadow-lg shadow-emerald-500/20 disabled:opacity-50 transition"
          >
            <Save className="w-4 h-4" />
            {saving ? "กำลังบันทึก..." : "บันทึกการตั้งค่า LINE OA"}
          </button>
        </div>
      </form>

      {/* 3. Recent LINE Push Logs */}
      <div className="glass-card p-6 space-y-3">
        <h4 className="font-extrabold text-slate-900 text-sm">
          ประวัติการส่ง LINE Push ล่าสุด ({quota?.recentLogs?.length ?? 0} รายการ)
        </h4>
        {!quota?.recentLogs || quota.recentLogs.length === 0 ? (
          <p className="text-slate-400 text-center py-6">ยังไม่มีประวัติการส่ง LINE Push</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                  <th className="py-2 pr-3">เวลา</th>
                  <th className="py-2 pr-3">ผู้รับ</th>
                  <th className="py-2 pr-3">ประเภท</th>
                  <th className="py-2 pr-3">สถานะ</th>
                  <th className="py-2">หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quota.recentLogs.map((log) => (
                  <tr key={log.id} className="text-[11px]">
                    <td className="py-2 pr-3 text-slate-500 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString("th-TH")}
                    </td>
                    <td className="py-2 pr-3 font-bold text-slate-800">
                      {log.full_name ? `${log.full_name} (${log.emp_code || ""})` : log.line_user_id}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-600">{log.event_type}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                          log.status === "sent"
                            ? "bg-emerald-100 text-emerald-700"
                            : log.status === "skipped_safety_cap"
                            ? "bg-amber-100 text-amber-700"
                            : "bg-rose-100 text-rose-700"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2 text-slate-500 truncate max-w-[220px]">
                      {log.error_message || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
