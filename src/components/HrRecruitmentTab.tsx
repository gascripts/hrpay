"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ModalPortal } from "./ModalPortal";
import { LoadingSpinner } from "./LoadingSpinner";
import { sanitizeJobHtml, containsHtmlTags } from "@/lib/sanitizeHtml";
import {
  Briefcase,
  Plus,
  UserPlus,
  ExternalLink,
  Calendar,
  FileText,
  Lock,
  Unlock,
  Edit3,
  Copy,
  Check,
  Bold,
  Italic,
  Underline,
  List,
  Heading3,
  Link as LinkIcon,
  Image as ImageIcon,
  Eye,
  Code2,
  X,
} from "lucide-react";
import { Department } from "@/types/hr";

interface Props {
  departments: Department[];
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefreshBootstrap: () => Promise<void>;
}

interface CareerJob {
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
  applicant_count?: number;
}

interface CareerApp {
  id: number;
  tracking_code: string;
  job_id: number;
  job_title: string;
  department_name?: string;
  full_name: string;
  email: string;
  phone: string;
  portfolio_url?: string;
  cover_note?: string;
  resume_file_name?: string;
  resume_file_url?: string;
  status: string;
  interview_at?: string | null;
  interview_location?: string;
  hired_employee_id?: number | null;
  created_at: string;
}

export function HrRecruitmentTab({ departments, onNotify, onRefreshBootstrap }: Props) {
  const [jobs, setJobs] = useState<CareerJob[]>([]);
  const [applications, setApplications] = useState<CareerApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);

  const [editingJobId, setEditingJobId] = useState<number | null>(null);
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [descPreview, setDescPreview] = useState(false);
  const [reqPreview, setReqPreview] = useState(false);
  const descRef = useRef<HTMLTextAreaElement | null>(null);
  const reqRef = useRef<HTMLTextAreaElement | null>(null);
  const descImgInputRef = useRef<HTMLInputElement | null>(null);
  const reqImgInputRef = useRef<HTMLInputElement | null>(null);
  const [jobForm, setJobForm] = useState({
    title: "",
    departmentId: departments[0]?.id ? String(departments[0].id) : "",
    locationName: "สำนักงานใหญ่ / สาขา",
    employmentType: "ประจำ (Full-Time)",
    salaryRange: "",
    headcount: "1",
    description: "",
    requirements: "",
    isOpen: true,
  });

  // Interview & Hiring Modal state
  const [interviewDrafts, setInterviewDrafts] = useState<
    Record<number, { interviewAt: string; interviewLocation: string; status: string }>
  >({});
  const [hireModalApp, setHireModalApp] = useState<CareerApp | null>(null);
  const [hireSalary, setHireSalary] = useState("25000");
  const [closeJobWhenFilled, setCloseJobWhenFilled] = useState(false);
  const [hiring, setHiring] = useState(false);

  const loadCareersData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/careers", { cache: "no-store" });
      const data = await res.json();
      if (data.ok) {
        setJobs(data.jobs || []);
        setApplications(data.applications || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCareersData();
  }, [loadCareersData]);

  const handleCopyCareersLink = async () => {
    const fullUrl =
      typeof window !== "undefined" ? `${window.location.origin}/careers` : "/careers";
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      onNotify("คัดลอกลิงก์สมัครงานแล้ว", fullUrl, "success");
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onNotify("ลิงก์หน้าสมัครงาน", fullUrl, "info");
    }
  };

  const insertHtmlTag = (
    field: "description" | "requirements",
    openTag: string,
    closeTag: string,
    placeholder: string
  ) => {
    const textarea = field === "description" ? descRef.current : reqRef.current;
    const current = jobForm[field];
    if (!textarea) {
      setJobForm((prev) => ({
        ...prev,
        [field]: `${prev[field]}${openTag}${placeholder}${closeTag}`,
      }));
      return;
    }
    const start = textarea.selectionStart ?? current.length;
    const end = textarea.selectionEnd ?? current.length;
    const selected = current.slice(start, end) || placeholder;
    const updated = current.slice(0, start) + openTag + selected + closeTag + current.slice(end);
    setJobForm((prev) => ({ ...prev, [field]: updated }));
    setTimeout(() => {
      textarea.focus();
      const cursorPos = start + openTag.length + selected.length + closeTag.length;
      textarea.setSelectionRange(cursorPos, cursorPos);
    }, 0);
  };

  const handleInsertImageUrl = (field: "description" | "requirements") => {
    const url = typeof window !== "undefined" ? window.prompt("วางลิงก์รูปภาพ (URL เช่น https://...):") : null;
    if (!url || !url.trim()) return;
    insertHtmlTag(
      field,
      `<img src="${url.trim()}" alt="รูปประกอบประกาศงาน" class="rounded-2xl max-h-64 w-auto my-2" />`,
      "",
      ""
    );
  };

  const handleInsertImageFile = (field: "description" | "requirements", file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onNotify("ไฟล์ไม่ถูกต้อง", "กรุณาเลือกไฟล์รูปภาพ (JPG, PNG, WebP)", "warning");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      if (!result) return;
      const img = new Image();
      img.onload = () => {
        const maxW = 1000;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL("image/jpeg", 0.85);
          insertHtmlTag(
            field,
            `<img src="${compressed}" alt="${file.name}" class="rounded-2xl max-h-64 w-auto my-2" />\n`,
            "",
            ""
          );
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const resetJobForm = () => {
    setEditingJobId(null);
    setJobForm({
      title: "",
      departmentId: departments[0]?.id ? String(departments[0].id) : "",
      locationName: "สำนักงานใหญ่ / สาขา",
      employmentType: "ประจำ (Full-Time)",
      salaryRange: "",
      headcount: "1",
      description: "",
      requirements: "",
      isOpen: true,
    });
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const dept = departments.find((d) => Number(d.id) === Number(jobForm.departmentId));
    const res = await fetch("/api/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_job",
        id: editingJobId || undefined,
        title: jobForm.title,
        departmentId: jobForm.departmentId ? Number(jobForm.departmentId) : null,
        departmentName: dept?.name || "",
        locationName: jobForm.locationName,
        employmentType: jobForm.employmentType,
        salaryRange: jobForm.salaryRange,
        headcount: Number(jobForm.headcount || 1),
        description: jobForm.description,
        requirements: jobForm.requirements,
        isOpen: jobForm.isOpen,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify(
        editingJobId ? "อัปเดตประกาศรับสมัครแล้ว" : "สร้างประกาศรับสมัครใหม่แล้ว",
        `ตำแหน่ง "${jobForm.title}" แสดงบนหน้าสมัครงานทันที`,
        "success"
      );
      resetJobForm();
      setJobModalOpen(false);
      await loadCareersData();
    } else {
      onNotify("บันทึกไม่สำเร็จ", data.error || "กรุณาลองใหม่", "error");
    }
  };

  const handleToggleJobOpen = async (job: CareerJob) => {
    const nextOpen = !job.is_open;
    const res = await fetch("/api/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_job_status", id: job.id, isOpen: nextOpen }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify(
        nextOpen ? "เปิดรับสมัครตำแหน่งแล้ว" : "ปิดรับสมัครตำแหน่งแล้ว",
        `${job.title} • ${nextOpen ? "เปิดรับสมัคร" : "ปิดรับสมัคร"}`,
        "info"
      );
      await loadCareersData();
    }
  };

  const handleSaveInterview = async (appId: number) => {
    const d = interviewDrafts[appId] || {
      interviewAt: "",
      interviewLocation: "",
      status: "interview",
    };
    const res = await fetch("/api/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_application",
        id: appId,
        status: d.status || "interview",
        interviewAt: d.interviewAt || null,
        interviewLocation: d.interviewLocation,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify(
        "อัปเดตสถานะ & นัดสัมภาษณ์แล้ว",
        "ผู้สมัครสามารถตรวจสอบผ่านรหัสใบสมัครได้ทันที",
        "success"
      );
      await loadCareersData();
    }
  };

  const handleHireApplicant = async () => {
    if (!hireModalApp) return;
    setHiring(true);
    try {
      const res = await fetch("/api/careers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "hire_applicant",
          applicationId: hireModalApp.id,
          baseSalary: Number(hireSalary || 25000),
          closeJobWhenFilled,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        onNotify(
          `รับเข้าทำงานสำเร็จ! รหัสพนักงาน ${data.generatedEmpCode} 🎉`,
          `นำข้อมูลของ ${hireModalApp.full_name} เข้าระบบพนักงานตามแผนกเรียบร้อยแล้ว`,
          "success"
        );
        setHireModalApp(null);
        await loadCareersData();
        await onRefreshBootstrap();
      } else {
        onNotify("รับเข้าทำงานไม่สำเร็จ", data.error || "เกิดข้อผิดพลาด", "error");
      }
    } finally {
      setHiring(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Top Bar with Public /careers Link & Copy Button */}
      <div className="glass-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-indigo-600" />
            ประกาศรับสมัครงานหลายตำแหน่ง & รับผู้สมัครเข้าสู่ระบบพนักงาน
          </h3>
          <p className="text-slate-500 mt-0.5">
            หน้าสมัครงานสาธารณะอยู่ที่ <span className="font-mono font-bold text-indigo-600">/careers</span>{" "}
            แสดงได้หลายตำแหน่งในหน้าเดียว และกด &ldquo;รับเข้าทำงาน&rdquo; เพื่อรันรหัสพนักงานตามแผนกได้ทันที
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetJobForm();
              setJobModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-105 text-white px-5 py-2.5 font-extrabold shadow-md shadow-cyan-500/20 transition"
          >
            <Plus className="w-4 h-4" />
            <span>สร้างประกาศรับสมัครงานใหม่</span>
          </button>

          <button
            type="button"
            onClick={handleCopyCareersLink}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2.5 font-extrabold"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? "คัดลอกลิงก์แล้ว" : "คัดลอกลิงก์สมัครงาน"}</span>
          </button>

          <a
            href="/careers"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 font-extrabold shadow"
          >
            <span>เปิดหน้าสมัครงาน (/careers)</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Full-Width Job Postings List */}
      <div className="glass-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-extrabold text-slate-900 text-sm">
            ประกาศรับสมัครทั้งหมดในระบบ ({jobs.length} ตำแหน่ง)
          </h4>
        </div>
        {loading ? (
          <LoadingSpinner size="sm" />
        ) : jobs.length === 0 ? (
          <p className="text-slate-400 py-8 text-center">
            ยังไม่มีประกาศรับสมัครงาน — กดปุ่ม &ldquo;+ สร้างประกาศรับสมัครงานใหม่&rdquo; ด้านบนได้เลย
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[460px] overflow-y-auto pr-1">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="rounded-3xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                        job.is_open ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {job.is_open ? "เปิดรับสมัครอยู่" : "ปิดรับสมัครแล้ว"}
                    </span>
                    <span className="text-indigo-700 font-bold">
                      {job.department_name || "-"}
                    </span>
                    <span className="text-slate-400">• ผู้สมัคร {job.applicant_count ?? 0} คน</span>
                  </div>
                  <p className="font-extrabold text-slate-900 text-sm mt-1 truncate">{job.title}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleJobOpen(job)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-bold ${
                      job.is_open
                        ? "bg-amber-100 hover:bg-amber-200 text-amber-900"
                        : "bg-emerald-100 hover:bg-emerald-200 text-emerald-900"
                    }`}
                  >
                    {job.is_open ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    {job.is_open ? "ปิดรับสมัคร" : "เปิดรับใหม่"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingJobId(job.id);
                      setJobForm({
                        title: job.title,
                        departmentId: job.department_id ? String(job.department_id) : "",
                        locationName: job.location_name || "",
                        employmentType: job.employment_type || "ประจำ (Full-Time)",
                        salaryRange: job.salary_range || "",
                        headcount: String(job.headcount || 1),
                        description: job.description || "",
                        requirements: job.requirements || "",
                        isOpen: Boolean(job.is_open),
                      });
                      setJobModalOpen(true);
                    }}
                    className="p-2 rounded-full bg-slate-100 hover:bg-slate-200"
                    title="แก้ไขประกาศ"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Full-Screen Single-Page Job Creation / Edit Popup Modal */}
      <ModalPortal>
        <AnimatePresence>
          {jobModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-stretch justify-center p-0 sm:p-4"
            >
              <motion.form
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                onSubmit={handleSaveJob}
                className="w-full h-full max-w-6xl bg-white sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-xs"
              >
                {/* Modal Header */}
                <div className="flex items-center justify-between gap-3 px-5 sm:px-8 py-4 border-b border-slate-200 bg-gradient-to-r from-cyan-50 via-white to-emerald-50 shrink-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-cyan-500 to-emerald-500 text-white flex items-center justify-center shadow">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="font-black text-slate-900 text-sm sm:text-base">
                        {editingJobId ? "แก้ไขประกาศตำแหน่งงาน" : "สร้างประกาศรับสมัครงานใหม่"}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        กรอกข้อมูลตำแหน่งงาน จัดรูปแบบ HTML เพิ่มรูปภาพ และดูตัวอย่างแบบเต็มจอ
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setJobModalOpen(false)}
                    className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Modal Scrollable Body */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">ชื่อตำแหน่งงาน *</label>
                      <input
                        required
                        placeholder="เช่น พนักงานบัญชี / Frontend Developer"
                        value={jobForm.title}
                        onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 font-bold outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">แผนกต้นสังกัด (ใช้ออกรหัสพนักงาน)</label>
                      <select
                        value={jobForm.departmentId}
                        onChange={(e) => setJobForm({ ...jobForm, departmentId: e.target.value })}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2.5 outline-none focus:border-cyan-500"
                      >
                        <option value="">ไม่ระบุแผนก</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.code} - {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">จำนวนที่รับ (อัตรา)</label>
                      <input
                        type="number"
                        min={1}
                        value={jobForm.headcount}
                        onChange={(e) => setJobForm({ ...jobForm, headcount: e.target.value })}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">สถานที่ปฏิบัติงาน</label>
                      <input
                        placeholder="สถานที่ปฏิบัติงาน"
                        value={jobForm.locationName}
                        onChange={(e) => setJobForm({ ...jobForm, locationName: e.target.value })}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">รูปแบบการจ้างงาน</label>
                      <input
                        placeholder="รูปแบบ (เช่น ประจำ / Part-time)"
                        value={jobForm.employmentType}
                        onChange={(e) => setJobForm({ ...jobForm, employmentType: e.target.value })}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">ช่วงเงินเดือน</label>
                      <input
                        placeholder="เช่น 25,000 - 35,000 หรือ ตามตกลง"
                        value={jobForm.salaryRange}
                        onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })}
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Rich HTML Editor: Job Description */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-800">
                          รายละเอียดงาน (รองรับ HTML &amp; รูปภาพ)
                        </span>
                        <button
                          type="button"
                          onClick={() => setDescPreview((p) => !p)}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1 text-[11px] font-bold"
                        >
                          {descPreview ? <Code2 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {descPreview ? "แก้ไขโค้ด / ข้อความ" : "ดูตัวอย่าง (Preview)"}
                        </button>
                      </div>
                      {!descPreview && (
                        <div className="flex flex-wrap items-center gap-1 rounded-2xl bg-slate-50 border border-slate-200 p-2">
                          <button type="button" onClick={() => insertHtmlTag("description", "<b>", "</b>", "ตัวหนา")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="ตัวหนา">
                            <Bold className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => insertHtmlTag("description", "<i>", "</i>", "ตัวเอียง")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="ตัวเอียง">
                            <Italic className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => insertHtmlTag("description", "<u>", "</u>", "ขีดเส้นใต้")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="ขีดเส้นใต้">
                            <Underline className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => insertHtmlTag("description", "<h3>", "</h3>\n", "หัวข้อ")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="หัวข้อ">
                            <Heading3 className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => insertHtmlTag("description", "<ul>\n  <li>", "</li>\n</ul>\n", "รายการ")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="รายการ">
                            <List className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => insertHtmlTag("description", '<a href="https://" target="_blank" rel="noopener">', "</a>", "ข้อความลิงก์")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="แทรกลิงก์">
                            <LinkIcon className="w-3.5 h-3.5" />
                          </button>
                          <span className="h-4 w-px bg-slate-200 mx-0.5" />
                          <button
                            type="button"
                            onClick={() => descImgInputRef.current?.click()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-800 text-[11px] font-bold"
                          >
                            <ImageIcon className="w-3.5 h-3.5" /> อัปโหลดรูป
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInsertImageUrl("description")}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[11px] font-bold"
                          >
                            + ลิงก์รูป URL
                          </button>
                          <input
                            ref={descImgInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              handleInsertImageFile("description", e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </div>
                      )}
                      {descPreview ? (
                        <div
                          className="min-h-[260px] rounded-2xl border border-slate-200 bg-slate-50/50 p-4 text-xs text-slate-700 leading-relaxed [&_h3]:text-sm [&_h3]:font-extrabold [&_h3]:text-slate-900 [&_h3]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_img]:rounded-2xl [&_img]:max-h-64 [&_img]:w-auto [&_img]:my-2 [&_a]:text-cyan-600 [&_a]:underline"
                          dangerouslySetInnerHTML={{
                            __html: containsHtmlTags(jobForm.description)
                              ? sanitizeJobHtml(jobForm.description)
                              : (jobForm.description || "<span class='text-slate-400'>ยังไม่มีรายละเอียด...</span>").replace(/\n/g, "<br/>"),
                          }}
                        />
                      ) : (
                        <textarea
                          ref={descRef}
                          rows={12}
                          placeholder="รายละเอียดงาน (Job Description) รองรับแท็ก HTML เช่น <b>, <ul>, <h3>, <img>..."
                          value={jobForm.description}
                          onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 font-mono text-xs outline-none focus:border-cyan-500"
                        />
                      )}
                    </div>

                    {/* Rich HTML Editor: Requirements */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-800">
                          คุณสมบัติผู้สมัคร (รองรับ HTML &amp; รูปภาพ)
                        </span>
                        <button
                          type="button"
                          onClick={() => setReqPreview((p) => !p)}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1 text-[11px] font-bold"
                        >
                          {reqPreview ? <Code2 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {reqPreview ? "แก้ไขโค้ด / ข้อความ" : "ดูตัวอย่าง (Preview)"}
                        </button>
                      </div>
                      {!reqPreview && (
                        <div className="flex flex-wrap items-center gap-1 rounded-2xl bg-slate-50 border border-slate-200 p-2">
                          <button type="button" onClick={() => insertHtmlTag("requirements", "<b>", "</b>", "ตัวหนา")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="ตัวหนา">
                            <Bold className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => insertHtmlTag("requirements", "<i>", "</i>", "ตัวเอียง")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="ตัวเอียง">
                            <Italic className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" onClick={() => insertHtmlTag("requirements", "<ul>\n  <li>", "</li>\n</ul>\n", "คุณสมบัติข้อที่ 1")} className="p-1.5 rounded-lg hover:bg-white text-slate-700" title="รายการ">
                            <List className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => reqImgInputRef.current?.click()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-800 text-[11px] font-bold"
                          >
                            <ImageIcon className="w-3.5 h-3.5" /> อัปโหลดรูป
                          </button>
                          <input
                            ref={reqImgInputRef}
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              handleInsertImageFile("requirements", e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </div>
                      )}
                      {reqPreview ? (
                        <div
                          className="min-h-[260px] rounded-2xl border border-slate-200 bg-slate-50/50 p-4 text-xs text-slate-700 leading-relaxed [&_h3]:text-sm [&_h3]:font-extrabold [&_ul]:list-disc [&_ul]:pl-5 [&_img]:rounded-2xl [&_img]:max-h-64 [&_img]:w-auto [&_img]:my-2"
                          dangerouslySetInnerHTML={{
                            __html: containsHtmlTags(jobForm.requirements)
                              ? sanitizeJobHtml(jobForm.requirements)
                              : (jobForm.requirements || "<span class='text-slate-400'>ยังไม่มีคุณสมบัติ...</span>").replace(/\n/g, "<br/>"),
                          }}
                        />
                      ) : (
                        <textarea
                          ref={reqRef}
                          rows={12}
                          placeholder="คุณสมบัติผู้สมัคร (รองรับแท็ก HTML เช่น <ul><li>...</li></ul>)..."
                          value={jobForm.requirements}
                          onChange={(e) => setJobForm({ ...jobForm, requirements: e.target.value })}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 font-mono text-xs outline-none focus:border-cyan-500"
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="flex flex-wrap items-center justify-end gap-3 px-5 sm:px-8 py-4 border-t border-slate-200 bg-slate-50 shrink-0">
                  <button
                    type="button"
                    onClick={() => setJobModalOpen(false)}
                    className="rounded-full bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 px-6 py-2.5 font-extrabold"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-105 text-white px-8 py-2.5 font-extrabold shadow-lg shadow-cyan-500/20"
                  >
                    {editingJobId ? "บันทึกการแก้ไขประกาศ" : "เผยแพร่ประกาศรับสมัคร"}
                  </button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>

      {/* Applications Database + Interview Schedule + Hire Button */}
      <div className="glass-card p-6 space-y-4">
        <h4 className="font-extrabold text-slate-900 text-sm">
          ประวัติผู้สมัครงานทั้งหมดในฐานข้อมูล ({applications.length} รายการ)
        </h4>

        {applications.length === 0 ? (
          <p className="text-center text-slate-400 py-8">ยังไม่มีผู้สมัครงานเข้ามาในระบบ</p>
        ) : (
          <div className="space-y-3">
            {applications.map((app) => {
              const draft = interviewDrafts[app.id] || {
                interviewAt: app.interview_at ? String(app.interview_at).slice(0, 16) : "",
                interviewLocation: app.interview_location || "",
                status: app.status,
              };

              return (
                <div
                  key={app.id}
                  className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-indigo-700">{app.tracking_code}</span>
                        <span className="rounded-full bg-slate-100 text-slate-800 px-3 py-0.5 font-extrabold uppercase">
                          {app.status}
                        </span>
                        <span className="font-bold text-slate-700">
                          สมัครตำแหน่ง: <strong>{app.job_title}</strong> ({app.department_name || "-"})
                        </span>
                      </div>
                      <p className="font-extrabold text-slate-900 text-sm mt-1">
                        {app.full_name} • โทร {app.phone} • {app.email}
                      </p>
                      {app.cover_note && <p className="text-slate-500 mt-0.5">{app.cover_note}</p>}
                      {app.resume_file_url && (
                        <a
                          href={app.resume_file_url}
                          download={app.resume_file_name || "resume"}
                          className="inline-flex items-center gap-1 text-indigo-600 font-bold hover:underline mt-1"
                        >
                          <FileText className="w-3.5 h-3.5" /> ไฟล์แนบ: {app.resume_file_name || "ดาวน์โหลดไฟล์"}
                        </a>
                      )}
                    </div>

                    {app.status !== "hired" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setHireModalApp(app);
                          setCloseJobWhenFilled(false);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-extrabold shadow"
                      >
                        <UserPlus className="w-4 h-4" /> รับเข้าทำงาน (รันรหัสตามแผนก)
                      </button>
                    ) : (
                      <span className="rounded-full bg-emerald-100 text-emerald-800 px-3.5 py-1.5 font-extrabold">
                        ✓ รับเข้าเป็นพนักงานแล้ว
                      </span>
                    )}
                  </div>

                  {/* Interview Scheduling Row */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
                    <input
                      type="datetime-local"
                      value={draft.interviewAt}
                      onChange={(e) =>
                        setInterviewDrafts({
                          ...interviewDrafts,
                          [app.id]: { ...draft, interviewAt: e.target.value, status: "interview" },
                        })
                      }
                      className="bg-slate-50 px-3 py-1.5"
                    />
                    <input
                      placeholder="สถานที่หรือลิงก์สัมภาษณ์..."
                      value={draft.interviewLocation}
                      onChange={(e) =>
                        setInterviewDrafts({
                          ...interviewDrafts,
                          [app.id]: { ...draft, interviewLocation: e.target.value },
                        })
                      }
                      className="flex-1 min-w-[180px] bg-slate-50 px-3 py-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveInterview(app.id)}
                      className="rounded-full bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-1.5 font-bold"
                    >
                      บันทึกนัดสัมภาษณ์
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hire Confirmation Modal */}
      <ModalPortal>
        <AnimatePresence>
          {hireModalApp && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
              onClick={() => setHireModalApp(null)}
            >
              <motion.div
                initial={{ scale: 0.92, y: 18, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.92, y: 16, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 25 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-[2rem] max-w-md w-full max-h-[88vh] overflow-y-auto p-6 space-y-4 shadow-2xl border-2 border-white/80"
              >
            <h3 className="text-base font-black text-slate-900">
              ยืนยันรับเข้าทำงาน: {hireModalApp.full_name}
            </h3>
            <p className="text-xs text-slate-600">
              ตำแหน่ง <strong>{hireModalApp.job_title}</strong> • แผนก{" "}
              <strong>{hireModalApp.department_name || "-"}</strong> ระบบจะสร้างรหัสพนักงานอัตโนมัติตามรหัสแผนกทันที
            </p>

            <div>
              <label className="font-bold text-slate-700 text-xs">ฐานเงินเดือนเริ่มต้น (บาท)</label>
              <input
                type="number"
                value={hireSalary}
                onChange={(e) => setHireSalary(e.target.value)}
                className="mt-1 w-full bg-slate-50 px-3.5 py-2.5 font-bold text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={closeJobWhenFilled}
                onChange={(e) => setCloseJobWhenFilled(e.target.checked)}
              />
              ปิดรับสมัครตำแหน่งนี้ทันทีเมื่อรับเข้าทำงานแล้ว
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHireModalApp(null)}
                className="rounded-full bg-slate-100 px-4 py-2 text-xs font-bold"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={hiring}
                onClick={handleHireApplicant}
                className="rounded-full bg-emerald-600 text-white px-5 py-2 text-xs font-extrabold shadow"
              >
                {hiring ? "กำลังสร้างบัญชีพนักงาน..." : "ยืนยันรับเข้าทำงาน"}
              </button>
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
      </ModalPortal>
    </div>
  );
}