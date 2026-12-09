"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Building2, Clock, MapPin, Save, CheckCircle2, Info, Calendar, CalendarOff, ShieldCheck } from "lucide-react";
import { CompanySettings } from "@/types/hr";
import LicenseManagementCard from "@/components/LicenseManagementCard";

const DAYS_OF_WEEK = [
  { id: 1, label: "จันทร์" },
  { id: 2, label: "อังคาร" },
  { id: 3, label: "พุธ" },
  { id: 4, label: "พฤหัสบดี" },
  { id: 5, label: "ศุกร์" },
  { id: 6, label: "เสาร์" },
  { id: 0, label: "อาทิตย์" },
];

interface Props {
  settings: CompanySettings;
  onRefresh: () => void;
  companyId?: string;
}

export function CompanySettingsPanel({ settings, onRefresh, companyId }: Props) {
  const [form, setForm] = useState({
    company_name: settings?.company_name || "",
    work_start: settings?.work_start || "08:00",
    work_end: settings?.work_end || "17:00",
    break_minutes: String(settings?.break_minutes ?? 60),
    late_grace_minutes: String(settings?.late_grace_minutes ?? 5),
    ot_multiplier: String(settings?.ot_multiplier ?? 1.5),
    holiday_multiplier: String(settings?.holiday_multiplier ?? 2.0),
    work_days: settings?.work_days || "1,2,3,4,5",
    gps_lat: settings?.gps_lat !== null && settings?.gps_lat !== undefined ? String(settings.gps_lat) : "",
    gps_lng: settings?.gps_lng !== null && settings?.gps_lng !== undefined ? String(settings.gps_lng) : "",
    gps_radius_meters: String(settings?.gps_radius_meters ?? 500),
    enforce_shift_window: settings?.enforce_shift_window ?? false,
    shift_window_before_minutes: String(settings?.shift_window_before_minutes ?? 120),
    shift_window_after_minutes: String(settings?.shift_window_after_minutes ?? 180),
    block_holiday_checkin: settings?.block_holiday_checkin ?? false,
  });

  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState("");
  const [resolvedCompanyId, setResolvedCompanyId] = useState<string>(companyId || "1");

  useEffect(() => {
    if (companyId) {
      setResolvedCompanyId(String(companyId));
      return;
    }
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("hrpay_company_id");
      if (stored) setResolvedCompanyId(stored);
    }
  }, [companyId]);

  useEffect(() => {
    if (!settings) return;
    setForm({
      company_name: settings.company_name || "",
      work_start: settings.work_start || "08:00",
      work_end: settings.work_end || "17:00",
      break_minutes: String(settings.break_minutes ?? 60),
      late_grace_minutes: String(settings.late_grace_minutes ?? 5),
      ot_multiplier: String(settings.ot_multiplier ?? 1.5),
      holiday_multiplier: String(settings.holiday_multiplier ?? 2.0),
      work_days: settings.work_days || "1,2,3,4,5",
      gps_lat: settings.gps_lat !== null && settings.gps_lat !== undefined ? String(settings.gps_lat) : "",
      gps_lng: settings.gps_lng !== null && settings.gps_lng !== undefined ? String(settings.gps_lng) : "",
      gps_radius_meters: String(settings.gps_radius_meters ?? 500),
      enforce_shift_window: settings.enforce_shift_window ?? false,
      shift_window_before_minutes: String(settings.shift_window_before_minutes ?? 120),
      shift_window_after_minutes: String(settings.shift_window_after_minutes ?? 180),
      block_holiday_checkin: settings.block_holiday_checkin ?? false,
    });
  }, [settings]);

  const activeDays = form.work_days
    .split(",")
    .map((d) => Number(d.trim()))
    .filter((n) => !Number.isNaN(n));

  const toggleDay = (dayId: number) => {
    const next = activeDays.includes(dayId)
      ? activeDays.filter((d) => d !== dayId)
      : [...activeDays, dayId];
    setForm({ ...form, work_days: next.join(",") });
  };

  const handleGetCurrentGps = useCallback(() => {
    if (!navigator.geolocation) {
      setError("เบราว์เซอร์ไม่รองรับการดึงพิกัด GPS");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          gps_lat: pos.coords.latitude.toFixed(6),
          gps_lng: pos.coords.longitude.toFixed(6),
        }));
      },
      () => setError("ไม่สามารถดึงพิกัดได้ กรุณาอนุญาตการเข้าถึงตำแหน่ง")
    );
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_settings",
          ...form,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "บันทึกไม่สำเร็จ");
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3000);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "เกิดข้อผิดพลาด");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <LicenseManagementCard companyId={resolvedCompanyId} />

      <form onSubmit={handleSave} className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">ตั้งค่าบริษัทและกฎเวลาทำงาน</h2>
            <p className="text-xs text-slate-500">
              กำหนดเวลาเข้า-ออกงาน วันทำงานปกติ อัตราค่าล่วงเวลา (OT) และพิกัด GPS
            </p>
          </div>
        </div>
        {savedToast && (
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-2 rounded-xl text-xs font-bold">
            <CheckCircle2 className="w-4 h-4" />
            บันทึกการตั้งค่าเรียบร้อยแล้ว
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Company Info */}
      <div className="rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-indigo-600" />
          ข้อมูลองค์กร
        </h3>
        <div>
          <label className="text-xs font-semibold text-slate-600">ชื่อบริษัท / องค์กร</label>
          <input
            type="text"
            required
            value={form.company_name}
            onChange={(e) => setForm({ ...form, company_name: e.target.value })}
            className="w-full mt-1 px-4 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-indigo-500 outline-none"
          />
        </div>
      </div>

      {/* Working Hours & Rules */}
      <div className="rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 space-y-5">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Clock className="w-4 h-4 text-indigo-600" />
          เวลาทำงานมาตรฐาน และอัตราค่าล่วงเวลา (OT)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-600">เวลาเข้างานปกติ</label>
            <input
              type="time"
              required
              value={form.work_start}
              onChange={(e) => setForm({ ...form, work_start: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">เวลาเลิกงานปกติ</label>
            <input
              type="time"
              required
              value={form.work_end}
              onChange={(e) => setForm({ ...form, work_end: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">เวลาพักกลางวัน (นาที)</label>
            <input
              type="number"
              min="0"
              max="180"
              value={form.break_minutes}
              onChange={(e) => setForm({ ...form, break_minutes: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">ผ่อนผันสายได้ (นาที)</label>
            <input
              type="number"
              min="0"
              max="60"
              value={form.late_grace_minutes}
              onChange={(e) => setForm({ ...form, late_grace_minutes: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">ตัวคูณ OT วันปกติ (เท่า)</label>
            <input
              type="number"
              step="0.1"
              min="1"
              max="5"
              value={form.ot_multiplier}
              onChange={(e) => setForm({ ...form, ot_multiplier: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">ตัวคูณทำงานวันหยุด (เท่า)</label>
            <input
              type="number"
              step="0.1"
              min="1"
              max="5"
              value={form.holiday_multiplier}
              onChange={(e) => setForm({ ...form, holiday_multiplier: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>
        </div>

        {/* Working Days */}
        <div>
          <label className="text-xs font-semibold text-slate-600 flex items-center gap-1.5 mb-2">
            <Calendar className="w-3.5 h-3.5 text-indigo-600" />
            วันทำงานปกติประจำสัปดาห์ (วันที่ไม่เลือกจะถือเป็นวันหยุดประจำสัปดาห์)
          </label>
          <div className="flex flex-wrap gap-2">
            {DAYS_OF_WEEK.map((day) => {
              const active = activeDays.includes(day.id);
              return (
                <button
                  key={day.id}
                  type="button"
                  onClick={() => toggleDay(day.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
                    active
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                      : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Attendance Access & Holiday Restrictions */}
      <div className="rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 space-y-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            กฎการจำกัดสิทธิ์เข้า-ออกงานและวันหยุด
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            ควบคุมการลงเวลาให้ตรงตามช่วงเวลาเข้า-ออกงาน และป้องกันการลงเวลาในวันหยุด (หากพนักงานมีคำขอ OT ที่อนุมัติแล้ว ระบบจะอนุญาตให้ลงเวลาได้)
          </p>
        </div>

        {/* Rule 1: Enforce Shift Window */}
        <div className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-slate-900">
                จำกัดการลงเวลาตามช่วงเวลาเข้า-ออกงาน
              </div>
              <p className="text-xs text-slate-500">
                อนุญาตให้กดเข้า-ออกงานได้เฉพาะในช่วงเวลาที่กำหนดเทียบกับกะทำงาน ({form.work_start} - {form.work_end}) ของแต่ละคน
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
              <input
                type="checkbox"
                checked={form.enforce_shift_window}
                onChange={(e) => setForm({ ...form, enforce_shift_window: e.target.checked })}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
            </label>
          </div>

          {form.enforce_shift_window && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200/80">
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  เปิดให้ลงเวลาเข้างานล่วงหน้าได้ (นาที)
                </label>
                <input
                  type="number"
                  min="0"
                  max="720"
                  step="15"
                  value={form.shift_window_before_minutes}
                  onChange={(e) => setForm({ ...form, shift_window_before_minutes: e.target.value })}
                  className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-indigo-500 outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  เช่น 120 นาที = กะ 08:00 น. จะเริ่มลงเวลาได้ตั้งแต่ 06:00 น.
                </p>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">
                  เปิดให้ลงเวลาออกงานหลังเลิกงานได้สูงสุด (นาที)
                </label>
                <input
                  type="number"
                  min="0"
                  max="720"
                  step="15"
                  value={form.shift_window_after_minutes}
                  onChange={(e) => setForm({ ...form, shift_window_after_minutes: e.target.value })}
                  className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:border-indigo-500 outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  เช่น 180 นาที = เลิกงาน 17:00 น. จะลงเวลาออกได้ถึง 20:00 น.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Rule 2: Block Holiday Check-in */}
        <div className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 flex items-start justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <CalendarOff className="w-4 h-4 text-rose-500" />
              ไม่อนุญาตให้ลงเวลาในวันหยุด (วันหยุดประจำสัปดาห์ / วันหยุดบริษัท / วันหยุดประจำตัว)
            </div>
            <p className="text-xs text-slate-500">
              หากตรงกับวันหยุดประจำสัปดาห์ของพนักงาน วันหยุดนักขัตฤกษ์บริษัท หรือวันหยุดส่วนตัว ระบบจะไม่อนุญาตให้ลงเวลา (ยกเว้นมีคำขอทำ OT ในวันนั้นที่ได้รับการอนุมัติแล้ว)
            </p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
            <input
              type="checkbox"
              checked={form.block_holiday_checkin}
              onChange={(e) => setForm({ ...form, block_holiday_checkin: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-rose-600"></div>
          </label>
        </div>
      </div>

      {/* GPS Geofencing */}
      <div className="rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-600" />
              กำหนดจุดเช็กอิน GPS (Geofencing)
            </h3>
            <p className="text-xs text-slate-500">
              หากเว้นว่างพิกัด ระบบจะอนุญาตให้เช็กอินจากทุกสถานที่
            </p>
          </div>
          <button
            type="button"
            onClick={handleGetCurrentGps}
            className="text-xs font-bold px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition"
          >
            ใช้พิกัดตำแหน่งปัจจุบันของฉัน
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-600">Latitude (ละติจูด)</label>
            <input
              type="text"
              placeholder="เช่น 13.756331"
              value={form.gps_lat}
              onChange={(e) => setForm({ ...form, gps_lat: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">Longitude (ลองจิจูด)</label>
            <input
              type="text"
              placeholder="เช่น 100.501762"
              value={form.gps_lng}
              onChange={(e) => setForm({ ...form, gps_lng: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">รัศมีที่อนุญาต (เมตร)</label>
            <input
              type="number"
              min="10"
              max="10000"
              value={form.gps_radius_meters}
              onChange={(e) => setForm({ ...form, gps_radius_meters: e.target.value })}
              className="w-full mt-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:border-indigo-500 outline-none"
            />
          </div>
        </div>

        <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-slate-50 p-3 rounded-xl">
          <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
          <span>
            ระบบคำนวณเงินเดือนอัตโนมัติตามชั่วโมงทำงานจริง: (เงินเดือนฐาน ÷ 30 ÷ ชั่วโมงทำงานสุทธิต่อวัน)
            พร้อมคำนวณเบี้ยขยัน โบนัส และรายการหักภาษี/ประกันสังคมในเมนู &ldquo;คำนวณเงินเดือน&rdquo;
          </span>
        </div>
      </div>

      {/* Submit */}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold text-sm px-6 py-3 rounded-2xl shadow-sm transition cursor-pointer"
        >
          <Save className="w-4 h-4" />
          {saving ? "กำลังบันทึก..." : "บันทึกการตั้งค่าทั้งหมด"}
        </button>
      </div>
      </form>
    </div>
  );
}

export default CompanySettingsPanel;
