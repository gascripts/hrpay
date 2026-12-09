"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import {
  Briefcase,
  MapPin,
  Send,
  Search,
  CheckCircle2,
  Calendar,
  FileUp,
  Sparkles,
  Clock,
} from "lucide-react";
import { formatThaiDateTime } from "@/lib/utils";
import { sanitizeJobHtml, containsHtmlTags } from "@/lib/sanitizeHtml";

interface OpenJob {
  id: number;
  title: string;
  department_id: number | null;
  department_name?: string;
  department_code?: string;
  location_name?: string;
  employment_type?: string;
  salary_range?: string;
  headcount?: number;
  description?: string;
  requirements?: string;
  is_open: boolean;
}

interface CheckedApp {
  id: number;
  tracking_code: string;
  job_title: string;
  department_name?: string;
  full_name: string;
  status: string;
  interview_at?: string | null;
  interview_location?: string;
  interview_note?: string;
  created_at: string;
}

const STATUS_LABELS: Record<string, { label: string; style: string }> = {
  applied: { label: "ได้รับใบสมัครแล้ว", style: "bg-indigo-100 text-indigo-800" },
  reviewing: { label: "กำลังพิจารณาคุณสมบัติ", style: "bg-amber-100 text-amber-800" },
  interview: { label: "นัดสัมภาษณ์งาน", style: "bg-emerald-100 text-emerald-800" },
  hired: { label: "ผ่านการคัดเลือก / รับเข้าทำงาน", style: "bg-emerald-600 text-white" },
  rejected: { label: "ไม่ผ่านการคัดเลือก", style: "bg-rose-100 text-rose-800" },
};

export default function CareersPage() {
  const [jobs, setJobs] = useState<OpenJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);

  // Application form state
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    portfolioUrl: "",
    coverNote: "",
    resumeFileName: "",
    resumeFileUrl: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Status lookup state
  const [lookupCode, setLookupCode] = useState("");
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupResults, setLookupResults] = useState<CheckedApp[] | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);

  const loadOpenJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const res = await fetch("/api/careers", { cache: "no-store" });
      const data = await res.json();
      if (data.ok) {
        const openOnly = (data.jobs || []).filter((j: OpenJob) => j.is_open);
        setJobs(openOnly);
        if (openOnly.length > 0) {
          setSelectedJobId((prev) => prev ?? openOnly[0].id);
        }
      }
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  useEffect(() => {
    loadOpenJobs();
  }, [loadOpenJobs]);

  const handleFileAttach = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        resumeFileName: file.name,
        resumeFileUrl: String(reader.result || ""),
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmittedCode(null);

    if (!selectedJobId) {
      setFormError("กรุณาเลือกตำแหน่งงานที่ต้องการสมัคร");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/careers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit_application",
          jobId: selectedJobId,
          ...form,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFormError(data.error || "ไม่สามารถส่งใบสมัครได้");
        return;
      }

      setSubmittedCode(data.trackingCode);
      setLookupCode(data.trackingCode);
      setForm({
        fullName: "",
        email: "",
        phone: "",
        portfolioUrl: "",
        coverNote: "",
        resumeFileName: "",
        resumeFileUrl: "",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingStatus(true);
    try {
      const params = new URLSearchParams();
      if (lookupCode.trim()) params.set("trackingCode", lookupCode.trim());
      if (lookupPhone.trim()) params.set("phone", lookupPhone.trim());

      const res = await fetch(`/api/careers?${params.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.ok) {
        setLookupResults(data.applications || []);
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-sky-100 via-cyan-50 to-emerald-50 overflow-x-hidden pb-12">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-cyan-100 px-3 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-cyan-500 to-emerald-500 text-white flex items-center justify-center shadow-md shadow-cyan-500/20 shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-black text-slate-900 truncate">HRPay Pulse Careers</p>
              <p className="text-[10px] sm:text-xs text-slate-500 font-semibold truncate">ระบบรับสมัครงานออนไลน์</p>
            </div>
          </div>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-extrabold shadow-sm transition shrink-0"
          >
            <span>เข้าสู่ระบบ / หน้าหลัก</span>
          </a>
        </div>
      </header>

      <div className="py-6 sm:py-8 px-3 sm:px-6 max-w-6xl mx-auto space-y-6 sm:space-y-8">
        {/* Hero Banner */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500 p-6 sm:p-10 text-white shadow-xl shadow-cyan-500/20 space-y-3"
        >
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-amber-200" /> Careers & Job Application Portal
              </span>
              <h1 className="text-xl sm:text-3xl md:text-4xl font-black mt-2 tracking-tight">
                ร่วมงานกับเรา & ตรวจสอบสถานะการสมัคร
              </h1>
              <p className="text-xs sm:text-sm text-white/90 mt-1 max-w-2xl">
                ดูตำแหน่งที่เปิดรับสมัครทั้งหมดในหน้าเดียว กรอกใบสมัครพร้อมแนบไฟล์เอกสาร และตรวจสอบสถานะหรือวันนัดสัมภาษณ์ได้ทันที
              </p>
            </div>
          </div>
        </motion.div>

      {/* Status & Interview Lookup Box */}
      <div className="glass-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Search className="w-4 h-4 text-indigo-600" />
            ตรวจสอบสถานะใบสมัคร & วันนัดสัมภาษณ์งาน
          </h2>
          <span className="text-[11px] text-slate-500">
            กรอกรหัสใบสมัคร (เช่น JOB-2612-12345) หรือเบอร์โทรศัพท์ที่ใช้สมัคร
          </span>
        </div>

        <form onSubmit={handleCheckStatus} className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <input
            placeholder="รหัสใบสมัคร (Tracking Code)"
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value)}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono font-bold outline-none focus:border-cyan-500"
          />
          <input
            placeholder="เบอร์โทรศัพท์ผู้สมัคร"
            value={lookupPhone}
            onChange={(e) => setLookupPhone(e.target.value)}
            className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={checkingStatus}
            className="w-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-105 text-white py-2.5 px-5 font-extrabold shadow-md shadow-cyan-500/20 transition"
          >
            {checkingStatus ? "กำลังตรวจสอบ..." : "ตรวจสอบสถานะ"}
          </button>
        </form>

        {lookupResults !== null && (
          <div className="space-y-2.5 pt-2">
            {lookupResults.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">ไม่พบข้อมูลใบสมัครตามเงื่อนไขที่ค้นหา</p>
            ) : (
              lookupResults.map((item) => {
                const st = STATUS_LABELS[item.status] || {
                  label: item.status,
                  style: "bg-slate-100 text-slate-800",
                };
                return (
                  <div
                    key={item.id}
                    className="rounded-3xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-indigo-700">{item.tracking_code}</span>
                        <span className={`rounded-full px-3 py-0.5 font-extrabold ${st.style}`}>
                          {st.label}
                        </span>
                      </div>
                      <p className="font-extrabold text-slate-900 text-sm">
                        {item.full_name} • สมัครตำแหน่ง: {item.job_title} ({item.department_name || "ทั่วไป"})
                      </p>
                      <p className="text-slate-400">ยื่นใบสมัครเมื่อ {formatThaiDateTime(item.created_at)}</p>
                    </div>

                    {item.interview_at && (
                      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 text-emerald-950 space-y-0.5">
                        <p className="font-extrabold flex items-center gap-1 text-emerald-700">
                          <Calendar className="w-3.5 h-3.5" /> นัดสัมภาษณ์: {formatThaiDateTime(item.interview_at)}
                        </p>
                        {item.interview_location && (
                          <p className="text-[11px]">สถานที่/ช่องทาง: {item.interview_location}</p>
                        )}
                        {item.interview_note && <p className="text-[11px]">หมายเหตุ: {item.interview_note}</p>}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Multi-Position List + Application Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-base font-extrabold text-slate-900">
            ตำแหน่งที่เปิดรับสมัคร ({jobs.length} ตำแหน่ง)
          </h2>

          {loadingJobs ? (
            <div className="glass-card p-8"><LoadingSpinner size="sm" /></div>
          ) : jobs.length === 0 ? (
            <div className="glass-card p-8 text-center text-xs text-slate-500">
              ขณะนี้ยังไม่มีตำแหน่งงานที่เปิดรับสมัคร
            </div>
          ) : (
            <div className="space-y-3">
              {jobs.map((job) => {
                const active = selectedJobId === job.id;
                return (
                  <div
                    key={job.id}
                    onClick={() => setSelectedJobId(job.id)}
                    className={`cursor-pointer glass-card p-5 transition-all border-2 ${
                      active
                        ? "border-indigo-600 ring-4 ring-indigo-500/10"
                        : "border-white/70 hover:border-indigo-300"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="rounded-full bg-indigo-50 text-indigo-700 px-3 py-0.5 font-extrabold">
                            {job.department_name || "ทั่วไป"}
                          </span>
                          <span className="rounded-full bg-slate-100 text-slate-700 px-3 py-0.5 font-bold">
                            {job.employment_type || "ประจำ"}
                          </span>
                          {job.salary_range && (
                            <span className="rounded-full bg-emerald-50 text-emerald-700 px-3 py-0.5 font-bold">
                              {job.salary_range}
                            </span>
                          )}
                        </div>
                        <h3 className="text-lg font-black text-slate-900 mt-1.5">{job.title}</h3>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedJobId(job.id);
                        }}
                        className={`rounded-full px-4 py-2 text-xs font-extrabold ${
                          active ? "bg-indigo-600 text-white shadow" : "bg-slate-900 text-white"
                        }`}
                      >
                        {active ? "✓ กำลังเลือกตำแหน่งนี้" : "เลือกสมัครตำแหน่งนี้"}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 mt-2">
                      {job.location_name && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-pink-500" /> {job.location_name}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Briefcase className="w-3.5 h-3.5 text-indigo-500" /> รับ {job.headcount || 1} อัตรา
                      </span>
                    </div>

                    {job.description && (
                      containsHtmlTags(job.description) ? (
                        <div
                          className="text-xs text-slate-700 mt-3 leading-relaxed [&_h3]:text-sm [&_h3]:font-extrabold [&_h3]:text-slate-900 [&_h3]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_img]:rounded-2xl [&_img]:max-h-72 [&_img]:w-auto [&_img]:my-2 [&_a]:text-cyan-600 [&_a]:underline"
                          dangerouslySetInnerHTML={{ __html: sanitizeJobHtml(job.description) }}
                        />
                      ) : (
                        <p className="text-xs text-slate-700 mt-3 leading-relaxed whitespace-pre-line">
                          {job.description}
                        </p>
                      )
                    )}

                    {job.requirements && (
                      <div className="mt-3 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600">
                        <p className="font-bold text-slate-800 mb-1">คุณสมบัติผู้สมัคร:</p>
                        {containsHtmlTags(job.requirements) ? (
                          <div
                            className="leading-relaxed [&_h3]:text-sm [&_h3]:font-extrabold [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_img]:rounded-2xl [&_img]:max-h-64 [&_img]:w-auto [&_img]:my-2 [&_a]:text-cyan-600 [&_a]:underline"
                            dangerouslySetInnerHTML={{ __html: sanitizeJobHtml(job.requirements) }}
                          />
                        ) : (
                          <p className="whitespace-pre-line">{job.requirements}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmitApplication} className="lg:col-span-5 glass-card p-6 space-y-4 text-xs h-fit sticky top-6">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Send className="w-4 h-4 text-indigo-600" /> กรอกใบสมัครงาน & แนบไฟล์
          </h2>

          {submittedCode && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-300 p-4 text-emerald-950 space-y-1">
              <p className="font-extrabold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" /> ส่งใบสมัครเรียบร้อยแล้ว!
              </p>
              <p>
                รหัสติดตามสถานะของคุณคือ: <strong className="font-mono text-sm">{submittedCode}</strong>
              </p>
              <p className="text-[11px] text-emerald-800">
                ใช้รหัสนี้ในกล่องตรวจสอบสถานะด้านบนเพื่อดูความคืบหน้าและวันนัดสัมภาษณ์ได้ตลอดเวลา
              </p>
            </div>
          )}

          {formError && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-rose-700 font-bold">
              {formError}
            </div>
          )}

          <div>
            <label className="font-bold text-slate-700">ตำแหน่งที่สมัคร *</label>
            <select
              required
              value={selectedJobId || ""}
              onChange={(e) => setSelectedJobId(Number(e.target.value))}
              className="mt-1 w-full bg-white px-3.5 py-2.5 font-bold"
            >
              <option value="">-- เลือกตำแหน่ง --</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} ({j.department_name || "ทั่วไป"})
                </option>
              ))}
            </select>
          </div>

          <input
            required
            placeholder="ชื่อ-นามสกุล *"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className="w-full bg-white px-3.5 py-2.5 font-bold"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="email"
              required
              placeholder="อีเมล *"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="bg-white px-3.5 py-2.5"
            />
            <input
              required
              placeholder="เบอร์โทรศัพท์ *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="bg-white px-3.5 py-2.5"
            />
          </div>

          <input
            placeholder="ลิงก์ Portfolio / LinkedIn / GitHub (ถ้ามี)"
            value={form.portfolioUrl}
            onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })}
            className="w-full bg-white px-3.5 py-2.5"
          />

          <div className="rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/50 p-3.5 space-y-1.5">
            <label className="cursor-pointer flex items-center justify-center gap-2 text-indigo-700 font-extrabold">
              <FileUp className="w-4 h-4" />
              <span>
                {form.resumeFileName ? `แนบไฟล์แล้ว: ${form.resumeFileName}` : "แนบไฟล์ Resume / CV / เอกสาร (PDF / รูปภาพ)"}
              </span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileAttach(f);
                }}
              />
            </label>
          </div>

          <textarea
            rows={3}
            placeholder="แนะนำตัวสั้นๆ หรือประสบการณ์ที่เกี่ยวข้อง..."
            value={form.coverNote}
            onChange={(e) => setForm({ ...form, coverNote: e.target.value })}
            className="w-full bg-white px-3.5 py-2.5"
          />

          <button
            type="submit"
            disabled={submitting || jobs.length === 0}
            className="w-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-105 text-white py-3.5 font-extrabold shadow-lg shadow-cyan-500/20 disabled:opacity-50 transition"
          >
            {submitting ? "กำลังส่งใบสมัคร..." : "ส่งใบสมัครงาน"}
          </button>

          <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
            <Clock className="w-3.5 h-3.5" /> ระบบบันทึกประวัติการสมัครเข้าฐานข้อมูลและแจ้ง HR ทันที
          </p>
        </form>
      </div>
      </div>
    </div>
  );
}