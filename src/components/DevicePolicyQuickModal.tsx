"use client";

import React, { useMemo, useState } from "react";
import { Smartphone, X, RotateCcw, Search, ShieldCheck, ShieldAlert, Unlock } from "lucide-react";
import { Employee } from "@/types/hr";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";

interface Props {
  open: boolean;
  onClose: () => void;
  employees: Employee[];
  onRefresh: () => void;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
}

export function DevicePolicyQuickModal({
  open,
  onClose,
  employees,
  onRefresh,
  onNotify,
}: Props) {
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<number | "all" | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter(
      (e) =>
        e.status !== "resigned" &&
        (!q ||
          e.full_name.toLowerCase().includes(q) ||
          e.emp_code.toLowerCase().includes(q) ||
          String(e.registered_device_name || "").toLowerCase().includes(q))
    );
  }, [employees, search]);

  if (!open) return null;

  const updateEmployeeDevice = async (
    emp: Employee,
    opts: { resetDevice?: boolean; devicePolicy?: string }
  ) => {
    setBusyId(emp.id);
    try {
      const res = await fetch("/api/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_employee",
          payload: {
            id: emp.id,
            resetDevice: Boolean(opts.resetDevice),
            devicePolicy: opts.devicePolicy ?? emp.device_policy,
          },
        }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "อัปเดตไม่สำเร็จ");
      onNotify(
        opts.resetDevice ? "ปลดล็อกเครื่องหลักแล้ว" : "อัปเดตนโยบายอุปกรณ์แล้ว",
        `${emp.full_name} (${emp.emp_code})`,
        "success"
      );
      onRefresh();
    } catch (err) {
      onNotify("เกิดข้อผิดพลาด", err instanceof Error ? err.message : "ลองใหม่อีกครั้ง", "error");
    } finally {
      setBusyId(null);
    }
  };

  const applyAllPolicy = async (policy: "any" | "warn" | "strict") => {
    setBusyId("all");
    try {
      const res = await fetch("/api/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulk_device_policy",
          payload: { devicePolicy: policy },
        }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "อัปเดตทั้งองค์กรไม่สำเร็จ");
      const label =
        policy === "any" ? "ใช้เครื่องไหนก็ได้" : policy === "warn" ? "แจ้งเตือนแต่ลงเวลาได้" : "ล็อกเครื่องหลัก";
      onNotify("ตั้งค่าทั้งองค์กรสำเร็จ", `เปลี่ยนนโยบายอุปกรณ์ทุกคนเป็น "${label}" แล้ว`, "success");
      onRefresh();
    } catch (err) {
      onNotify("เกิดข้อผิดพลาด", err instanceof Error ? err.message : "ลองใหม่อีกครั้ง", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-sky-500 to-indigo-500 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base">จัดการอุปกรณ์ลงเวลา (Device Policy)</h3>
              <p className="text-[11px] text-white/85">ปลดล็อกเครื่องหลัก หรือเปลี่ยนกฎการเช็กอุปกรณ์ในคลิกเดียว</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/20 hover:bg-white/30 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Global Policy Bar */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <p className="text-[11px] font-black text-slate-600">ตั้งค่าด่วนทั้งองค์กร (มีผลทุกคนทันที):</p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={busyId === "all"}
              onClick={() => applyAllPolicy("any")}
              className="rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 py-2 px-2 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              <Unlock className="w-3.5 h-3.5 shrink-0" />
              <span>ใช้เครื่องไหนก็ได้</span>
            </button>
            <button
              type="button"
              disabled={busyId === "all"}
              onClick={() => applyAllPolicy("warn")}
              className="rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 py-2 px-2 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>เตือนแต่ลงเวลาได้</span>
            </button>
            <button
              type="button"
              disabled={busyId === "all"}
              onClick={() => applyAllPolicy("strict")}
              className="rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 py-2 px-2 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>ล็อกเครื่องหลัก</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อพนักงาน, รหัสพนักงาน หรือชื่ออุปกรณ์..."
              className="w-full rounded-xl bg-white border border-slate-200 pl-9 pr-3 py-2 text-xs font-bold text-slate-800 outline-none focus:border-sky-400"
            />
          </div>
        </div>

        {/* Employee List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2">
          {filtered.map((emp) => {
            const isBusy = busyId === emp.id;
            return (
              <div
                key={emp.id}
                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50 rounded-2xl"
              >
                <div className="min-w-0">
                  <div className="flex items-start gap-2">
                    <EmployeeNameDisplay employee={emp} className="font-black text-xs text-slate-900" />
                    <span className="text-[10px] font-mono font-bold text-slate-500 shrink-0">{emp.emp_code}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    เครื่องหลัก:{" "}
                    <span className="font-bold text-slate-700">
                      {emp.registered_device_name || "ยังไม่ผูกเครื่อง"}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    disabled={isBusy}
                    value={emp.device_policy || "inherit"}
                    onChange={(e) => updateEmployeeDevice(emp, { devicePolicy: e.target.value })}
                    className="rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 outline-none focus:border-sky-400"
                  >
                    <option value="inherit">ตามแผนก</option>
                    <option value="any">ใช้เครื่องไหนก็ได้</option>
                    <option value="warn">เตือนแต่ลงได้</option>
                    <option value="strict">ล็อกเครื่องหลัก</option>
                  </select>

                  <button
                    type="button"
                    disabled={isBusy || !emp.registered_device_id}
                    onClick={() => updateEmployeeDevice(emp, { resetDevice: true })}
                    className="inline-flex items-center gap-1 rounded-xl bg-sky-50 hover:bg-sky-100 disabled:opacity-40 text-sky-700 border border-sky-200 px-2.5 py-1.5 text-[11px] font-extrabold transition"
                    title="ล้างเครื่องหลักเดิมเพื่อผูกเครื่องใหม่"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>รีเซ็ตเครื่อง</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}