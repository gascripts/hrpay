"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Lock, User, Sparkles, ShieldCheck, ArrowRight, KeyRound, Fingerprint } from "lucide-react";
import { startAuthentication } from "@simplewebauthn/browser";
import { Employee } from "@/types/hr";

interface Props {
  employees: Employee[];
  onLoginSuccess: (emp: Employee) => void;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
}

export function LoginScreen({
  employees,
  onLoginSuccess,
  onNotify,
}: Props) {
  const [identifier, setIdentifier] = useState("EMP-101");
  const [pin, setPin] = useState("123456");
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);

  useEffect(() => {
    try {
      const savedEmp = localStorage.getItem("hrpay_last_passkey_emp");
      if (savedEmp) setIdentifier(savedEmp);
    } catch {
      // ignore
    }
  }, []);

  const handlePasskeyLogin = async () => {
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      onNotify("ไม่รองรับ", "อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับการสแกนนิ้ว / Face ID", "warning");
      return;
    }
    setPasskeyLoading(true);
    try {
      const optRes = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "auth_options",
          identifier: identifier.trim(),
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.ok) {
        onNotify("ไม่สามารถสแกนนิ้วได้", optData.error || "กรุณาเข้าสู่ระบบด้วย PIN แล้วผูกสแกนนิ้วก่อน", "warning");
        return;
      }

      const authResp = await startAuthentication({ optionsJSON: optData.options });
      const verifyRes = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "auth_verify",
          challengeKey: optData.challengeKey,
          response: authResp,
          mode: "login",
        }),
      });
      const verifyData = await verifyRes.json();
      if (verifyRes.ok && verifyData.ok && verifyData.employee) {
        try {
          localStorage.setItem("hrpay_last_passkey_emp", verifyData.employee.emp_code);
        } catch {
          // ignore
        }
        onNotify(
          `ยินดีต้อนรับ ${verifyData.employee.full_name}`,
          `ยืนยันตัวตนด้วยลายนิ้วมือ / Face ID สำเร็จ (${String(verifyData.employee.role).toUpperCase()})`,
          "success"
        );
        onLoginSuccess(verifyData.employee);
      } else {
        onNotify("เข้าสู่ระบบไม่สำเร็จ", verifyData.error || "ยืนยันลายนิ้วมือไม่ผ่าน", "error");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "ยกเลิกการสแกน";
      if (!msg.toLowerCase().includes("abort") && !msg.toLowerCase().includes("cancel")) {
        onNotify("สแกนไม่สำเร็จ", msg, "warning");
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  const handleLogin = async (e?: React.FormEvent, customId?: string, customPin?: string) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          identifier: customId ?? identifier,
          pin: customPin ?? pin,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.employee) {
        onNotify(
          `ยินดีต้อนรับ ${data.employee.full_name}`,
          `เข้าสู่ระบบสิทธิ์ ${String(data.employee.role).toUpperCase()} เรียบร้อยแล้ว`,
          "success"
        );
        onLoginSuccess(data.employee);
      } else {
        onNotify("เข้าสู่ระบบไม่สำเร็จ", data.error || "กรุณาตรวจสอบรหัสพนักงานและ PIN", "error");
      }
    } catch {
      onNotify("ข้อผิดพลาดเครือข่าย", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    } finally {
      setLoading(false);
    }
  };

  const quickAccounts = [
    { label: "พนักงาน (Employee)", code: "EMP-101", role: "employee", color: "bg-cyan-50 text-cyan-700 border-cyan-200" },
    { label: "หัวหน้างาน (Manager)", code: "MGR-001", role: "manager", color: "bg-orange-50 text-orange-700 border-orange-200" },
    { label: "ฝ่ายบุคคล (HR)", code: "HR-001", role: "hr", color: "bg-pink-50 text-pink-700 border-pink-200" },
    { label: "ผู้ดูแลระบบ (Admin)", code: "ADM-001", role: "admin", color: "bg-slate-100 text-slate-800 border-slate-300" },
  ];

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden">
      <div className="pointer-events-none fixed -top-32 -left-24 w-96 h-96 rounded-full bg-cyan-400/20 blur-3xl" />
      <div className="pointer-events-none fixed -bottom-32 -right-24 w-96 h-96 rounded-full bg-indigo-400/20 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md glass-card rounded-3xl p-6 sm:p-8 shadow-2xl border border-white/80 space-y-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#17C3D4] to-[#0284C7] flex items-center justify-center text-white shadow-lg">
              <Sparkles className="w-5 h-5 animate-icon-float" />
            </div>
            <div>
              <h1 className="font-extrabold text-xl text-slate-900">HRPay Pulse</h1>
              <p className="text-[11px] text-slate-500 font-medium">ISO 29110 • PIN 6 หลัก • RBAC</p>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-slate-800">เข้าสู่ระบบพนักงาน & HR</h2>
          <p className="text-xs text-slate-500">
            แยกสิทธิ์การใช้งานอัตโนมัติตามบทบาท (Employee / Manager / HR / Admin)
          </p>
        </div>

        <form onSubmit={(e) => handleLogin(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-400" /> รหัสพนักงาน หรือ อีเมล
            </label>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="เช่น EMP-101, MGR-001, HR-001, ADM-001"
              className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-orange-400"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-slate-400" /> รหัสผ่าน PIN 6 หลัก (Demo: 123456)
            </label>
            <input
              type="password"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold tracking-[0.35em] text-slate-800 outline-none focus:ring-2 focus:ring-orange-400"
              required
            />
          </div>

          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            disabled={loading || passkeyLoading}
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-3.5 text-sm font-extrabold shadow-lg flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Lock className="w-4 h-4" />
            <span>{loading ? "กำลังตรวจสอบสิทธิ์..." : "เข้าสู่ระบบด้วย PIN"}</span>
            <ArrowRight className="w-4 h-4" />
          </motion.button>

          <motion.button
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.98 }}
            disabled={loading || passkeyLoading}
            type="button"
            onClick={handlePasskeyLogin}
            className="w-full rounded-2xl border-2 border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/80 text-emerald-800 py-3 text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-60 transition"
          >
            <Fingerprint className="w-4 h-4 text-emerald-600" />
            <span>{passkeyLoading ? "กำลังรอสแกนนิ้ว / Face ID..." : "สแกนนิ้วมือ / Face ID เพื่อเข้าสู่ระบบ"}</span>
          </motion.button>
          <p className="text-[11px] text-center text-slate-400">
            กรอกรหัสพนักงาน/อีเมลของคุณด้านบน (หรือเว้นว่างเพื่อเลือกจาก Passkey ในเครื่อง) แล้วกดปุ่มสแกนนิ้วมือ
          </p>
        </form>

        {/* Quick Demo Login */}
        <div className="pt-3 border-t border-slate-200/70 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> ทดลองเข้าสู่ระบบด่วนตามสิทธิ์ (PIN: 123456)
            </span>
            <span>{employees.length} บัญชี</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {quickAccounts.map((acc) => (
              <button
                key={acc.code}
                type="button"
                onClick={() => {
                  setIdentifier(acc.code);
                  setPin("123456");
                  handleLogin(undefined, acc.code, "123456");
                }}
                className={`text-left px-3 py-2 rounded-xl border text-[11px] font-bold transition-all hover:shadow-sm ${acc.color}`}
              >
                <div className="truncate">{acc.label}</div>
                <div className="opacity-75 font-mono text-[10px]">{acc.code}</div>
              </button>
            ))}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
