"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ModalPortal } from "./ModalPortal";
import { LoadingSpinner } from "./LoadingSpinner";
import {
  FileWarning,
  CalendarClock,
  FileSignature,
  Plus,
  Edit3,
  Trash2,
  Send,
  CheckCircle2,
  Clock,
  Save,
  Eye,
  X,
  CheckSquare,
  Square,
  ShieldCheck,
  Lock,
  Archive,
  BellRing,
} from "lucide-react";
import { Employee } from "@/types/hr";
import { formatThaiDateTime } from "@/lib/utils";

interface Props {
  currentEmployee?: Employee;
  employees: Employee[];
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh?: () => Promise<void>;
}

interface WarningRuleItem {
  id: number;
  name: string;
  trigger_type: "late_count" | "absent_count" | "break_overtime" | "custom";
  threshold_count: number;
  period_days: number;
  max_break_hours?: number;
  max_break_minutes?: number;
  template_title: string;
  template_body: string;
  severity: "warning" | "critical";
  is_active: boolean;
}

interface WarningCandidateItem {
  id: number;
  employee_id: number;
  full_name: string;
  emp_code: string;
  phone?: string;
  department_name?: string;
  violation_type: string;
  violation_summary: string;
  status: string;
  created_at: string;
}

interface WarningNoticeItem {
  id: number;
  doc_number: string;
  employee_id: number;
  full_name: string;
  emp_code: string;
  department_name?: string;
  title: string;
  body: string;
  trigger_summary: string;
  status: "pending_ack" | "acknowledged";
  acknowledged_at?: string | null;
  ack_note?: string;
  created_at: string;
}

interface LeavePolicyItem {
  id: number;
  leave_code: string;
  leave_name: string;
  min_advance_days: number;
  require_med_cert_days: number;
  allow_post_med_cert: boolean;
  default_quota: number;
  description: string;
}

interface PetitionItem {
  id: number;
  ticket_number: string;
  employee_id: number;
  full_name: string;
  emp_code: string;
  petition_type: "resignation" | "complaint" | "general";
  subject: string;
  content: string;
  effective_date?: string | null;
  is_anonymous: boolean;
  status: "submitted" | "reviewing" | "resolved";
  hr_reply?: string;
  created_at: string;
}

interface ArchivedApprovalItem {
  id: number;
  archive_code: string;
  doc_category: string;
  employee_id: number;
  full_name: string;
  emp_code: string;
  department_name?: string;
  title: string;
  details: string;
  decision: "approved" | "rejected";
  approved_by: string;
  approved_by_role: string;
  created_at: string;
}

export function HrCompliancePanel({ currentEmployee, employees, onNotify, onRefresh }: Props) {
  const isAdmin = currentEmployee?.role === "admin";

  const [subTab, setSubTab] = useState<
    "rules" | "notices" | "policies" | "petitions" | "archives"
  >("rules");
  const [loading, setLoading] = useState(true);

  const [rules, setRules] = useState<WarningRuleItem[]>([]);
  const [candidates, setCandidates] = useState<WarningCandidateItem[]>([]);
  const [notices, setNotices] = useState<WarningNoticeItem[]>([]);
  const [policies, setPolicies] = useState<LeavePolicyItem[]>([]);
  const [petitions, setPetitions] = useState<PetitionItem[]>([]);
  const [archives, setArchives] = useState<ArchivedApprovalItem[]>([]);

  // Rule Create / Edit Form (supports late_count, absent_count, break_overtime with hours + minutes, custom)
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);
  const [ruleForm, setRuleForm] = useState({
    name: "",
    triggerType: "late_count" as "late_count" | "absent_count" | "break_overtime" | "custom",
    thresholdCount: "3",
    periodDays: "30",
    maxBreakHours: "1",
    maxBreakMinutes: "0",
    severity: "warning" as "warning" | "critical",
    templateTitle: "หนังสือแจ้งเตือนการปฏิบัติตามระเบียบบริษัท",
    templateBody:
      "ตามระเบียบข้อบังคับเกี่ยวกับการทำงานของบริษัทฯ ตรวจพบว่าท่านมีพฤติกรรมเข้าข่ายผิดเงื่อนไขที่กำหนด จึงออกหนังสือฉบับนี้เพื่อแจ้งเตือนอย่างเป็นทางการ ขอให้ท่านปรับปรุงแก้ไขและปฏิบัติตามระเบียบอย่างเคร่งครัด",
  });

  // Manual Issue Warning Modal
  const [issueModalRule, setIssueModalRule] = useState<WarningRuleItem | null>(null);
  const [selectedEmpIds, setSelectedEmpIds] = useState<number[]>([]);
  const [customTriggerNote, setCustomTriggerNote] = useState("");
  const [issuing, setIssuing] = useState(false);

  // Template Preview Modal
  const [previewRule, setPreviewRule] = useState<WarningRuleItem | null>(null);

  // Editable Leave Policies State
  const [policyDrafts, setPolicyDrafts] = useState<Record<number, LeavePolicyItem>>({});
  const [savingPolicyId, setSavingPolicyId] = useState<number | null>(null);

  // Petition Reply & Scheduled Resignation Date State
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [effectiveDateDrafts, setEffectiveDateDrafts] = useState<Record<number, string>>({});
  const [resignedSearch, setResignedSearch] = useState("");

  const loadComplianceData = useCallback(async () => {
    setLoading(true);
    try {
      const userParam = currentEmployee?.id ? `?userId=${currentEmployee.id}` : "";
      const [compRes, commRes] = await Promise.all([
        fetch("/api/compliance").then((r) => r.json()),
        fetch(`/api/communications${userParam}`).then((r) => r.json()),
      ]);

      if (compRes.ok) {
        setRules(compRes.warningRules || []);
        setNotices(compRes.warningNotices || []);
        setPetitions(compRes.petitions || []);
        const polList: LeavePolicyItem[] = compRes.leavePolicies || [];
        setPolicies(polList);
        const draftMap: Record<number, LeavePolicyItem> = {};
        polList.forEach((p) => {
          draftMap[p.id] = { ...p };
        });
        setPolicyDrafts(draftMap);
      }

      if (commRes.ok) {
        setCandidates(commRes.warningCandidates || []);
        setArchives(commRes.archivedApprovals || []);
      }
    } finally {
      setLoading(false);
    }
  }, [currentEmployee?.id]);

  useEffect(() => {
    loadComplianceData();
  }, [loadComplianceData]);

  const resetRuleForm = () => {
    setEditingRuleId(null);
    setRuleForm({
      name: "",
      triggerType: "late_count",
      thresholdCount: "3",
      periodDays: "30",
      maxBreakHours: "1",
      maxBreakMinutes: "0",
      severity: "warning",
      templateTitle: "หนังสือแจ้งเตือนการปฏิบัติตามระเบียบบริษัท",
      templateBody:
        "ตามระเบียบข้อบังคับเกี่ยวกับการทำงานของบริษัทฯ ตรวจพบว่าท่านมีพฤติกรรมเข้าข่ายผิดเงื่อนไขที่กำหนด จึงออกหนังสือฉบับนี้เพื่อแจ้งเตือนอย่างเป็นทางการ ขอให้ท่านปรับปรุงแก้ไขและปฏิบัติตามระเบียบอย่างเคร่งครัด",
    });
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/compliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "upsert_warning_rule",
        id: editingRuleId || undefined,
        name: ruleForm.name,
        triggerType: ruleForm.triggerType,
        thresholdCount: Number(ruleForm.thresholdCount),
        periodDays: Number(ruleForm.periodDays),
        maxBreakHours: Number(ruleForm.maxBreakHours),
        maxBreakMinutes: Number(ruleForm.maxBreakMinutes),
        severity: ruleForm.severity,
        templateTitle: ruleForm.templateTitle,
        templateBody: ruleForm.templateBody,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify(
        editingRuleId ? "อัปเดตกฎออกใบเตือนสำเร็จ" : "เพิ่มกฎและ Template ใบเตือนสำเร็จ",
        `บันทึกกฎ "${ruleForm.name}" เรียบร้อยแล้ว`,
        "success"
      );
      resetRuleForm();
      await loadComplianceData();
    } else {
      onNotify("บันทึกไม่สำเร็จ", data.error || "เกิดข้อผิดพลาด", "error");
    }
  };

  const handleDeleteRule = async (rule: WarningRuleItem) => {
    const res = await fetch("/api/compliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_warning_rule", id: rule.id }),
    });
    if (res.ok) {
      onNotify("ลบกฎออกใบเตือนแล้ว", `ลบกฎ "${rule.name}" เรียบร้อย`, "info");
      await loadComplianceData();
    }
  };

  const handleDecideCandidate = async (
    candidate: WarningCandidateItem,
    decision: "send_warning" | "dismiss"
  ) => {
    const res = await fetch("/api/communications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "decide_warning_candidate",
        candidateId: candidate.id,
        decision,
        reviewedBy: currentEmployee?.full_name || "ฝ่ายบุคคล (HR)",
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify(
        decision === "send_warning" ? "ส่งใบเตือนทางการให้พนักงานแล้ว ⚠️" : "ยกเว้นรายการแจ้งเตือนนี้แล้ว",
        decision === "send_warning"
          ? `เอกสารใบเตือนจะเด้ง Popup ที่หน้าจอของ ${candidate.full_name} ทันที`
          : `บันทึกการยกเว้นสำหรับ ${candidate.full_name} เรียบร้อย`,
        decision === "send_warning" ? "warning" : "info"
      );
      await loadComplianceData();
    }
  };

  const handleIssueWarningToEmployees = async () => {
    if (!issueModalRule || selectedEmpIds.length === 0) return;
    setIssuing(true);
    try {
      for (const empId of selectedEmpIds) {
        await fetch("/api/compliance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "issue_warning_notice",
            employeeId: empId,
            ruleId: issueModalRule.id,
            title: issueModalRule.template_title,
            body: issueModalRule.template_body,
            triggerSummary: customTriggerNote || `ออกใบเตือนตามเกณฑ์: ${issueModalRule.name}`,
          }),
        });
      }
      onNotify(
        "ส่งเอกสารใบเตือนสำเร็จ ⚠️",
        `ส่งใบเตือนให้พนักงาน ${selectedEmpIds.length} คนเรียบร้อย (จะเด้ง Popup บังคับรับทราบที่หน้าของพนักงานทันที)`,
        "warning"
      );
      setIssueModalRule(null);
      setSelectedEmpIds([]);
      setCustomTriggerNote("");
      await loadComplianceData();
    } finally {
      setIssuing(false);
    }
  };

  const handleSaveLeavePolicy = async (polId: number) => {
    const draft = policyDrafts[polId];
    if (!draft) return;
    setSavingPolicyId(polId);
    try {
      const res = await fetch("/api/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_leave_policy",
          id: draft.id,
          minAdvanceDays: Number(draft.min_advance_days),
          requireMedCertDays: Number(draft.require_med_cert_days),
          allowPostMedCert: Boolean(draft.allow_post_med_cert),
          defaultQuota: Number(draft.default_quota),
        }),
      });
      const data = await res.json();
      if (data.ok) {
        onNotify(
          "บันทึกเงื่อนไขการลาสำเร็จ",
          `อัปเดตเงื่อนไข "${draft.leave_name}" เรียบร้อยแล้ว`,
          "success"
        );
        await loadComplianceData();
      }
    } finally {
      setSavingPolicyId(null);
    }
  };

  const handleUpdatePetition = async (
    petition: PetitionItem,
    status: "reviewing" | "resolved"
  ) => {
    const chosenDate =
      effectiveDateDrafts[petition.id] ||
      (petition.effective_date ? String(petition.effective_date).slice(0, 10) : "");
    const res = await fetch("/api/compliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_petition_status",
        id: petition.id,
        status,
        hrReply: replyDrafts[petition.id] || "ฝ่ายทรัพยากรบุคคลได้รับเรื่องและดำเนินการเรียบร้อยแล้ว",
        effectiveDate: petition.petition_type === "resignation" ? chosenDate || null : null,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify(
        petition.petition_type === "resignation" && status === "resolved"
          ? "อนุมัติคำขอลาออกเรียบร้อย"
          : "อัปเดตสถานะคำร้องสำเร็จ",
        petition.petition_type === "resignation" && status === "resolved"
          ? `มีผลวันทำงานสุดท้าย: ${chosenDate || "วันนี้"} (หลังลงเวลาออกวันสุดท้ายจะปิดสิทธิ์อัตโนมัติ)`
          : "บันทึกการตอบกลับไปยังพนักงานเรียบร้อย",
        "success"
      );
      await loadComplianceData();
      if (onRefresh) await onRefresh();
    }
  };

  const handleAdminDeleteArchive = async (arc: ArchivedApprovalItem) => {
    const res = await fetch("/api/communications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "admin_delete_archive",
        actorRole: currentEmployee?.role,
        id: arc.id,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      onNotify("ลบเอกสารในคลังถาวรแล้ว (Admin)", `ลบเลขที่ ${arc.archive_code}`, "info");
      await loadComplianceData();
    } else {
      onNotify("ไม่สามารถลบได้", data.error || "ล็อกถาวร", "error");
    }
  };

  const pendingAckCount = useMemo(
    () => notices.filter((n) => n.status === "pending_ack").length,
    [notices]
  );
  const openPetitionsCount = useMemo(
    () => petitions.filter((p) => p.status !== "resolved").length,
    [petitions]
  );

  return (
    <div className="space-y-6">
      {/* 3D Glassmorphism Header & Rounded Pill Navigation */}
      <div className="app-hr-skin p-6 sm:p-7 space-y-5 shadow-2xl">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 backdrop-blur-md px-3.5 py-1 text-[10px] font-extrabold uppercase tracking-wider border border-white/15">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-300" /> HR Compliance & Governance Center
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-white mt-1.5">
              กฎออกใบเตือน & เวลาพัก, วันแจ้งล่วงหน้าการลา, ร้องเรียน & คลังอนุมัติถาวร
            </h2>
            <p className="text-xs text-white/80 mt-0.5">
              กำหนดระยะเวลาพัก (ชั่วโมง + นาที) จำนวนครั้งมาสาย/พักเกินต่อเดือน ตัดสินใจส่งใบเตือน และดูคลังเอกสารล็อกถาวร
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap gap-2 pt-3 border-t border-white/15 text-xs font-bold">
          <button
            type="button"
            onClick={() => setSubTab("rules")}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full transition ${
              subTab === "rules"
                ? "bg-white text-slate-950 shadow-lg"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <FileWarning className="w-3.5 h-3.5" />
            <span>1. กฎใบเตือน & เวลาพัก ({rules.length})</span>
            {candidates.length > 0 && (
              <span className="rounded-full bg-rose-500 text-white px-2 py-0.5 text-[10px] font-black">
                แจ้ง HR {candidates.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab("notices")}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full transition ${
              subTab === "notices"
                ? "bg-white text-slate-950 shadow-lg"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>2. ประวัติใบเตือน & การรับทราบ ({notices.length})</span>
            {pendingAckCount > 0 && (
              <span className="rounded-full bg-amber-500 text-white px-2 py-0.5 text-[10px] font-black">
                รอรับทราบ {pendingAckCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab("policies")}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full transition ${
              subTab === "policies"
                ? "bg-white text-slate-950 shadow-lg"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>3. วันแจ้งล่วงหน้าการลา / WFH</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab("petitions")}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full transition ${
              subTab === "petitions"
                ? "bg-white text-slate-950 shadow-lg"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <FileSignature className="w-3.5 h-3.5" />
            <span>4. ลาออก & ร้องเรียน ({petitions.length})</span>
            {openPetitionsCount > 0 && (
              <span className="rounded-full bg-rose-500 text-white px-2 py-0.5 text-[10px] font-black">
                ใหม่ {openPetitionsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSubTab("archives")}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full transition ${
              subTab === "archives"
                ? "bg-white text-slate-950 shadow-lg"
                : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>5. คลังอนุมัติล็อกถาวร ({archives.length})</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-10">
          <LoadingSpinner />
        </div>
      ) : (
        <>
          {/* TAB 1: WARNING RULES, BREAK DURATION (HRS + MINS) & HR DECISION QUEUE */}
          {subTab === "rules" && (
            <div className="space-y-6">
              {/* Alert Queue for HR: Late or Break Overtime -> Decide whether to send warning */}
              {candidates.length > 0 && (
                <div className="glass-card border-2 border-rose-300/90 p-5 sm:p-6 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-black text-rose-900 text-sm flex items-center gap-2">
                      <BellRing className="w-5 h-5 text-rose-600 animate-pulse" />
                      แจ้งเตือนฝ่าย HR: พนักงานมาสายหรือพักเกินเวลาที่กำหนด ({candidates.length} รายการ) — ต้องการส่งใบเตือนหรือไม่?
                    </h3>
                  </div>

                  <div className="space-y-2.5">
                    {candidates.map((cand) => (
                      <div
                        key={cand.id}
                        className="rounded-3xl bg-white border border-rose-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm"
                      >
                        <div>
                          <span className="rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 font-extrabold text-[10px]">
                            {cand.violation_type === "break_overtime"
                              ? "☕ พักเกินเวลาที่กำหนด"
                              : "⏰ มาสายเกินเกณฑ์ต่อเดือน"}
                          </span>
                          <p className="font-extrabold text-slate-900 text-sm mt-1">
                            {cand.violation_summary}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            แผนก: {cand.department_name || "-"} • {formatThaiDateTime(cand.created_at)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDecideCandidate(cand, "send_warning")}
                            className="rounded-full bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 font-extrabold shadow"
                          >
                            ⚠️ ส่งใบเตือนทันที
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecideCandidate(cand, "dismiss")}
                            className="rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 font-bold"
                          >
                            ไม่ส่ง (ยกเว้น)
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Form: Add / Edit Warning Rule & Break Duration */}
                <form onSubmit={handleSaveRule} className="lg:col-span-5 glass-card p-6 space-y-4 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                      <Plus className="w-4 h-4 text-rose-600" />
                      {editingRuleId ? "แก้ไขกฎและ Template ใบเตือน" : "สร้างกฎออกใบเตือน & ระยะเวลาพัก"}
                    </h3>
                    {editingRuleId && (
                      <button
                        type="button"
                        onClick={resetRuleForm}
                        className="rounded-full bg-slate-100 px-3 py-1 font-bold text-slate-600"
                      >
                        + สร้างใหม่
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="font-bold text-slate-700">ชื่อกฎ / เงื่อนไข</label>
                    <input
                      required
                      placeholder="เช่น มาสายเกิน 3 ครั้ง/เดือน หรือ พักเกิน 1 ชม. 15 นาที"
                      value={ruleForm.name}
                      onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                      className="mt-1 w-full bg-white px-3.5 py-2.5"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-bold text-slate-700">ประเภทเงื่อนไข</label>
                      <select
                        value={ruleForm.triggerType}
                        onChange={(e) =>
                          setRuleForm({
                            ...ruleForm,
                            triggerType: e.target.value as
                              | "late_count"
                              | "absent_count"
                              | "break_overtime"
                              | "custom",
                          })
                        }
                        className="mt-1 w-full bg-white px-3 py-2.5 font-bold"
                      >
                        <option value="late_count">⏰ มาสายเกินจำนวนครั้ง/เดือน</option>
                        <option value="break_overtime">☕ พักนานเกินเวลาที่กำหนด</option>
                        <option value="absent_count">🚫 ขาดงานเกินจำนวนครั้ง</option>
                        <option value="custom">📋 เงื่อนไขอื่นๆ</option>
                      </select>
                    </div>

                    <div>
                      <label className="font-bold text-slate-700">ระดับความรุนแรง</label>
                      <select
                        value={ruleForm.severity}
                        onChange={(e) =>
                          setRuleForm({
                            ...ruleForm,
                            severity: e.target.value as "warning" | "critical",
                          })
                        }
                        className="mt-1 w-full bg-white px-3 py-2.5 font-bold"
                      >
                        <option value="warning">⚠️ ตักเตือน (Warning)</option>
                        <option value="critical">🚨 ร้ายแรง (Critical)</option>
                      </select>
                    </div>
                  </div>

                  {/* Independent Break Duration (Hours + Minutes) */}
                  <div className="rounded-3xl bg-indigo-50/80 border border-indigo-200 p-3.5 space-y-2">
                    <p className="font-extrabold text-indigo-950">
                      กำหนดระยะเวลาพักแต่ละครั้งได้อิสระ (ชั่วโมง + นาที)
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="font-bold text-slate-700">ระยะเวลาพัก (ชั่วโมง)</label>
                        <input
                          type="number"
                          min={0}
                          max={12}
                          value={ruleForm.maxBreakHours}
                          onChange={(e) => setRuleForm({ ...ruleForm, maxBreakHours: e.target.value })}
                          className="mt-1 w-full bg-white px-3 py-2 font-extrabold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-700">ระยะเวลาพัก (นาที)</label>
                        <input
                          type="number"
                          min={0}
                          max={59}
                          value={ruleForm.maxBreakMinutes}
                          onChange={(e) => setRuleForm({ ...ruleForm, maxBreakMinutes: e.target.value })}
                          className="mt-1 w-full bg-white px-3 py-2 font-extrabold tabular-nums"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-bold text-slate-700">สายได้กี่ครั้งต่อเดือน / เกณฑ์ครั้ง</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={ruleForm.thresholdCount}
                        onChange={(e) => setRuleForm({ ...ruleForm, thresholdCount: e.target.value })}
                        className="mt-1 w-full bg-white px-3.5 py-2.5 font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700">รอบระยะเวลา (วัน)</label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={ruleForm.periodDays}
                        onChange={(e) => setRuleForm({ ...ruleForm, periodDays: e.target.value })}
                        className="mt-1 w-full bg-white px-3.5 py-2.5 font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <label className="font-bold text-slate-700">หัวข้อหนังสือแจ้งเตือนทางการ</label>
                    <input
                      required
                      value={ruleForm.templateTitle}
                      onChange={(e) => setRuleForm({ ...ruleForm, templateTitle: e.target.value })}
                      className="w-full bg-white px-3.5 py-2.5 font-bold"
                    />
                    <label className="font-bold text-slate-700">เนื้อหาเอกสารใบเตือน</label>
                    <textarea
                      required
                      rows={3}
                      value={ruleForm.templateBody}
                      onChange={(e) => setRuleForm({ ...ruleForm, templateBody: e.target.value })}
                      className="w-full bg-white px-3.5 py-2.5 leading-relaxed"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full rounded-full bg-gradient-to-r from-rose-600 to-orange-600 text-white py-3 font-extrabold shadow-lg"
                  >
                    {editingRuleId ? "บันทึกการแก้ไขกฎ & Template" : "บันทึกกฎ & Template ใบเตือน"}
                  </button>
                </form>

                {/* List of Rules */}
                <div className="lg:col-span-7 glass-card p-6 space-y-3 text-xs">
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    รายการกฎออกใบเตือนและระยะเวลาพัก ({rules.length} รายการ)
                  </h3>
                  <div className="space-y-3">
                    {rules.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-3xl border border-slate-200/80 bg-white/95 p-4 space-y-2.5 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-[10px] font-extrabold">
                              {r.trigger_type === "late_count"
                                ? `สายได้ไม่เกิน ${r.threshold_count} ครั้ง / ${r.period_days} วัน`
                                : r.trigger_type === "break_overtime"
                                ? `พักสูงสุด ${r.max_break_hours ?? 1} ชม. ${r.max_break_minutes ?? 0} นาที`
                                : r.trigger_type === "absent_count"
                                ? `ขาดงานเกิน ${r.threshold_count} ครั้ง`
                                : `เกณฑ์ ${r.threshold_count} ครั้ง`}
                            </span>
                            <h4 className="font-extrabold text-slate-900 text-sm">{r.name}</h4>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewRule(r)}
                              className="inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 font-bold"
                            >
                              <Eye className="w-3.5 h-3.5" /> ตัวอย่าง
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIssueModalRule(r);
                                setSelectedEmpIds([]);
                                setCustomTriggerNote("");
                              }}
                              className="inline-flex items-center gap-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 font-bold"
                            >
                              <Send className="w-3.5 h-3.5" /> ออกใบเตือน
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRuleId(r.id);
                                setRuleForm({
                                  name: r.name,
                                  triggerType: r.trigger_type,
                                  thresholdCount: String(r.threshold_count),
                                  periodDays: String(r.period_days),
                                  maxBreakHours: String(r.max_break_hours ?? 1),
                                  maxBreakMinutes: String(r.max_break_minutes ?? 0),
                                  severity: r.severity,
                                  templateTitle: r.template_title,
                                  templateBody: r.template_body,
                                });
                              }}
                              className="p-2 rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRule(r)}
                              className="p-2 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="rounded-2xl bg-slate-50 p-3 border border-slate-100">
                          <p className="font-bold text-slate-800">{r.template_title}</p>
                          <p className="text-slate-600 mt-1 line-clamp-2">{r.template_body}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ISSUED WARNING NOTICES & ACKNOWLEDGMENT STATUS */}
          {subTab === "notices" && (
            <div className="glass-card p-6 space-y-4 text-xs">
              <h3 className="font-extrabold text-slate-900 text-sm">
                ประวัติการออกใบเตือนและสถานะการรับทราบของพนักงาน
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase">
                      <th className="py-3 px-3">เลขที่เอกสาร</th>
                      <th className="py-3 px-3">พนักงาน</th>
                      <th className="py-3 px-3">เรื่อง / สาเหตุ</th>
                      <th className="py-3 px-3">สถานะรับทราบ</th>
                      <th className="py-3 px-3">คำชี้แจงส่งกลับ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {notices.map((n) => (
                      <tr key={n.id} className="hover:bg-slate-50">
                        <td className="py-3 px-3 font-mono font-bold text-rose-700 whitespace-nowrap">
                          {n.doc_number}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-slate-900">{n.full_name}</p>
                          <p className="text-[11px] text-slate-500">
                            {n.emp_code} • {n.department_name || "-"}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-slate-800">{n.title}</p>
                          <p className="text-[11px] text-slate-500">{n.trigger_summary}</p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {n.status === "acknowledged" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> รับทราบแล้ว
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-3 py-1 font-bold">
                              <Clock className="w-3.5 h-3.5" /> รอรับทราบ
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          {n.ack_note || "-"}
                          {n.acknowledged_at && (
                            <p className="text-[10px] text-slate-400">
                              เมื่อ {formatThaiDateTime(n.acknowledged_at)}
                            </p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: LEAVE & WFH ADVANCE NOTICE POLICIES */}
          {subTab === "policies" && (
            <div className="glass-card p-6 space-y-4 text-xs">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">
                  ตั้งค่าจำนวนวันแจ้งล่วงหน้าการลา / WFH / เกณฑ์ใบรับรองแพทย์
                </h3>
                <p className="text-slate-500 mt-0.5">
                  ตรวจสอบเงื่อนไขวันแจ้งล่วงหน้าและใบรับรองแพทย์ (รวมการแนบย้อนหลัง) สำหรับลากิจ ลาป่วย ลาคลอด ลาบวช และ WFH
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {policies.map((pol) => {
                  const draft = policyDrafts[pol.id] || pol;
                  return (
                    <div
                      key={pol.id}
                      className="rounded-3xl border border-slate-200 bg-white p-5 space-y-3.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-mono uppercase bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full font-bold">
                            {pol.leave_code}
                          </span>
                          <h4 className="font-extrabold text-slate-900 text-sm mt-1">{pol.leave_name}</h4>
                        </div>
                        <button
                          type="button"
                          disabled={savingPolicyId === pol.id}
                          onClick={() => handleSaveLeavePolicy(pol.id)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 font-bold shadow"
                        >
                          <Save className="w-3.5 h-3.5" />
                          {savingPolicyId === pol.id ? "กำลังบันทึก..." : "บันทึก"}
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label className="font-bold text-slate-600">แจ้งล่วงหน้า (วัน)</label>
                          <input
                            type="number"
                            min={0}
                            value={draft.min_advance_days}
                            onChange={(e) =>
                              setPolicyDrafts({
                                ...policyDrafts,
                                [pol.id]: { ...draft, min_advance_days: Number(e.target.value) },
                              })
                            }
                            className="mt-1 w-full bg-slate-50 px-3 py-2 font-extrabold tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-600">ใบรับรองแพทย์ ≥ (วัน)</label>
                          <input
                            type="number"
                            min={0}
                            value={draft.require_med_cert_days}
                            onChange={(e) =>
                              setPolicyDrafts({
                                ...policyDrafts,
                                [pol.id]: { ...draft, require_med_cert_days: Number(e.target.value) },
                              })
                            }
                            className="mt-1 w-full bg-slate-50 px-3 py-2 font-extrabold tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="font-bold text-slate-600">โควตาต่อปี (วัน)</label>
                          <input
                            type="number"
                            min={0}
                            value={draft.default_quota}
                            onChange={(e) =>
                              setPolicyDrafts({
                                ...policyDrafts,
                                [pol.id]: { ...draft, default_quota: Number(e.target.value) },
                              })
                            }
                            className="mt-1 w-full bg-slate-50 px-3 py-2 font-extrabold tabular-nums"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 font-bold text-slate-700 pt-1">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.allow_post_med_cert)}
                          onChange={(e) =>
                            setPolicyDrafts({
                              ...policyDrafts,
                              [pol.id]: { ...draft, allow_post_med_cert: e.target.checked },
                            })
                          }
                        />
                        อนุญาตให้พนักงานอัปโหลดแนบใบรับรองแพทย์ย้อนหลังได้
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: RESIGNATION & COMPLAINT INBOX */}
          {subTab === "petitions" && (
            <div className="glass-card p-6 space-y-4 text-xs">
              <h3 className="font-extrabold text-slate-900 text-sm">
                รายการแจ้งลาออก & เรื่องร้องเรียนจากพนักงาน ({petitions.length} รายการ)
              </h3>
              <div className="space-y-3">
                {petitions.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-3xl border border-slate-200 bg-white p-5 space-y-3 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-3 py-1 font-extrabold ${
                            p.petition_type === "resignation"
                              ? "bg-rose-100 text-rose-800"
                              : p.petition_type === "complaint"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-indigo-100 text-indigo-800"
                          }`}
                        >
                          {p.petition_type === "resignation"
                            ? "📝 แจ้งลาออก"
                            : p.petition_type === "complaint"
                            ? "📢 เรื่องร้องเรียน"
                            : "📋 คำร้องทั่วไป"}
                        </span>
                        <span className="font-mono font-bold text-slate-500">{p.ticket_number}</span>
                        <span className="font-bold text-slate-900">
                          {p.is_anonymous
                            ? "ผู้ส่ง: ปกปิดตัวตน (Anonymous)"
                            : `โดย: ${p.full_name} (${p.emp_code})`}
                        </span>
                      </div>
                      <span className="text-slate-400">{formatThaiDateTime(p.created_at)}</span>
                    </div>

                    <div>
                      <h4 className="font-extrabold text-slate-900 text-sm">{p.subject}</h4>
                      {p.effective_date && (
                        <p className="text-rose-700 font-bold mt-0.5">
                          วันที่มีผลลาออก: {String(p.effective_date).slice(0, 10)}
                        </p>
                      )}
                      <p className="text-slate-600 mt-1 leading-relaxed bg-slate-50 p-3 rounded-2xl">
                        {p.content}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {p.petition_type === "resignation" && (
                        <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5">
                          <span className="text-[11px] font-bold text-rose-800 whitespace-nowrap">
                            วันทำงานสุดท้าย:
                          </span>
                          <input
                            type="date"
                            value={
                              effectiveDateDrafts[p.id] ??
                              (p.effective_date
                                ? String(p.effective_date).slice(0, 10)
                                : new Date().toISOString().slice(0, 10))
                            }
                            onChange={(e) =>
                              setEffectiveDateDrafts({ ...effectiveDateDrafts, [p.id]: e.target.value })
                            }
                            className="bg-white px-2 py-1 text-xs font-bold rounded-lg border border-rose-200"
                          />
                        </div>
                      )}
                      <input
                        placeholder="ข้อความตอบกลับพนักงาน (HR Response)..."
                        value={replyDrafts[p.id] ?? p.hr_reply ?? ""}
                        onChange={(e) => setReplyDrafts({ ...replyDrafts, [p.id]: e.target.value })}
                        className="flex-1 min-w-[220px] bg-white px-3.5 py-2"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdatePetition(p, "reviewing")}
                        className="rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 px-4 py-2 font-bold"
                      >
                        กำลังพิจารณา
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdatePetition(p, "resolved")}
                        className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-bold"
                      >
                        {p.petition_type === "resignation" ? "✓ อนุมัติลาออกตามวันที่กำหนด" : "✓ ดำเนินการเรียบร้อย"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* RESIGNED & SCHEDULED RESIGNATION SEARCHABLE ARCHIVE */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-extrabold text-slate-900 text-sm">
                      ทะเบียนประวัติพนักงานที่ลาออกแล้ว / กำหนดวันลาออกล่วงหน้า
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      สืบค้นประวัติพนักงานที่พ้นสภาพแล้ว (ปิดสิทธิ์เข้าระบบอัตโนมัติหลังลงเวลาวันสุดท้ายเสร็จสิ้น)
                    </p>
                  </div>
                  <input
                    placeholder="ค้นหาชื่อ, รหัสพนักงาน, แผนก, เหตุผล..."
                    value={resignedSearch}
                    onChange={(e) => setResignedSearch(e.target.value)}
                    className="w-full sm:w-64 bg-white px-3.5 py-2 rounded-2xl border border-slate-200"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {employees
                    .filter((e) => {
                      const isResignedOrScheduled =
                        e.status === "resigned" ||
                        e.employment_status === "resigned" ||
                        Boolean(e.resign_effective_date);
                      if (!isResignedOrScheduled) return false;
                      const q = resignedSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        e.full_name.toLowerCase().includes(q) ||
                        e.emp_code.toLowerCase().includes(q) ||
                        (e.department_name || "").toLowerCase().includes(q) ||
                        (e.resign_reason || "").toLowerCase().includes(q)
                      );
                    })
                    .map((emp) => {
                      const isLocked = emp.status === "resigned" || emp.employment_status === "resigned";
                      return (
                        <div
                          key={emp.id}
                          className={`rounded-2xl border p-4 space-y-1.5 ${
                            isLocked ? "border-rose-200 bg-rose-50/60" : "border-amber-200 bg-amber-50/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-slate-900">
                              {emp.full_name} ({emp.emp_code})
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                                isLocked ? "bg-rose-600 text-white" : "bg-amber-500 text-white"
                              }`}
                            >
                              {isLocked ? "ลาออกแล้ว (ปิดสิทธิ์)" : "รอวันสุดท้าย"}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            แผนก: {emp.department_name || "-"} • ตำแหน่ง: {emp.position || "-"}
                          </p>
                          <p className="text-[11px] font-bold text-rose-700">
                            วันทำงานสุดท้าย: {emp.resign_effective_date ? String(emp.resign_effective_date).slice(0, 10) : "-"}
                            {emp.resigned_at ? ` • ปิดสิทธิ์เมื่อ: ${formatThaiDateTime(emp.resigned_at)}` : ""}
                          </p>
                          {emp.resign_reason && (
                            <p className="text-[11px] text-slate-500 line-clamp-2">เหตุผล: {emp.resign_reason}</p>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: PERMANENT ARCHIVED APPROVALS (LOCKED EXCEPT ADMIN) */}
          {subTab === "archives" && (
            <div className="glass-card p-6 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                    <Lock className="w-4 h-4 text-indigo-600" />
                    คลังเอกสารอนุมัติถาวร ({archives.length} รายการ)
                  </h3>
                  <p className="text-slate-500 mt-0.5">
                    เอกสารที่อนุมัติเข้าสู่ระบบแล้วจะถูกล็อกถาวร ไม่สามารถแก้ไขหรือลบได้ ยกเว้นผู้ดูแลระบบระดับ{" "}
                    <strong>Admin</strong> เท่านั้น
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase">
                      <th className="py-3 px-3">รหัสคลัง</th>
                      <th className="py-3 px-3">พนักงาน</th>
                      <th className="py-3 px-3">รายการ / รายละเอียด</th>
                      <th className="py-3 px-3">ผู้อนุมัติ</th>
                      <th className="py-3 px-3 text-right">สถานะล็อก / จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {archives.map((arc) => (
                      <tr key={arc.id} className="hover:bg-slate-50">
                        <td className="py-3 px-3 font-mono font-bold text-indigo-700 whitespace-nowrap">
                          {arc.archive_code}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-slate-900">{arc.full_name}</p>
                          <p className="text-[11px] text-slate-500">{arc.emp_code}</p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-slate-800">{arc.title}</p>
                          <p className="text-[11px] text-slate-500">{arc.details}</p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <p className="font-bold text-slate-700">{arc.approved_by}</p>
                          <p className="text-[10px] text-slate-400">
                            {formatThaiDateTime(arc.created_at)}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => handleAdminDeleteArchive(arc)}
                              className="inline-flex items-center gap-1 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-1.5 font-bold"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> ลบ (Admin)
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-600 px-3 py-1 font-bold">
                              <Lock className="w-3 h-3" /> ล็อกถาวร
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                    {archives.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          ยังไม่มีเอกสารในคลังอนุมัติถาวร
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* PREVIEW OFFICIAL TEMPLATE MODAL */}
      <ModalPortal>
        <AnimatePresence>
          {previewRule && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
              onClick={() => setPreviewRule(null)}
            >
              <motion.div
                initial={{ scale: 0.92, y: 18, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.92, y: 16, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 25 }}
                onClick={(e) => e.stopPropagation()}
                className="font-formal-doc bg-white rounded-[2rem] max-w-lg w-full max-h-[88vh] overflow-y-auto p-6 sm:p-7 shadow-2xl space-y-4 border-2 border-white/80"
              >
              <div className="flex items-center justify-between border-b pb-3">
                <span className="text-xs font-extrabold text-rose-600 uppercase">
                  ตัวอย่างเอกสารใบเตือนทางการ (Official Template)
                </span>
                <button onClick={() => setPreviewRule(null)} className="p-2 rounded-full bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <h3 className="text-lg font-extrabold text-slate-900">{previewRule.template_title}</h3>
              <div className="rounded-2xl bg-slate-50 p-4 text-xs sm:text-sm text-slate-700 leading-relaxed space-y-2">
                <p>
                  <strong>เรียน:</strong> [ชื่อ-นามสกุล พนักงาน] ([รหัสพนักงาน])
                </p>
                <p>
                  <strong>เกณฑ์การแจ้งเตือน:</strong> {previewRule.name}
                </p>
                <p>{previewRule.template_body}</p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ISSUE WARNING NOTICE TO EMPLOYEES MODAL */}
      <AnimatePresence>
        {issueModalRule && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
            onClick={() => setIssueModalRule(null)}
          >
            <motion.div
              initial={{ scale: 0.92, y: 18, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.92, y: 16, opacity: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 25 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-[2rem] max-w-xl w-full max-h-[88vh] overflow-y-auto p-6 sm:p-7 shadow-2xl space-y-4 text-xs border-2 border-white/80"
            >
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  ออกใบเตือน: {issueModalRule.template_title}
                </h3>
                <p className="text-slate-500">เลือกพนักงานที่ต้องการส่งเอกสารแจ้งเตือน (เลือกได้หลายคน)</p>
              </div>
              <button onClick={() => setIssueModalRule(null)} className="p-2 rounded-full bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              placeholder="ระบุสาเหตุ / รายละเอียดเพิ่มเติม..."
              value={customTriggerNote}
              onChange={(e) => setCustomTriggerNote(e.target.value)}
              className="w-full bg-white px-3.5 py-2.5"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-1">
              {employees.map((emp) => {
                const checked = selectedEmpIds.includes(Number(emp.id));
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() =>
                      setSelectedEmpIds((prev) =>
                        prev.includes(Number(emp.id))
                          ? prev.filter((id) => id !== Number(emp.id))
                          : [...prev, Number(emp.id)]
                      )
                    }
                    className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition ${
                      checked
                        ? "border-rose-500 bg-rose-50 text-rose-950 font-bold"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-rose-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate">{emp.full_name}</p>
                      <p className="text-[10px] text-slate-500 font-normal">
                        {emp.emp_code} • {emp.department_name || "-"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={issuing || selectedEmpIds.length === 0}
              onClick={handleIssueWarningToEmployees}
              className="w-full rounded-full bg-gradient-to-r from-rose-600 to-orange-600 text-white py-3 font-extrabold shadow-lg disabled:opacity-50"
            >
              <Send className="w-4 h-4 inline mr-1.5" />
              {issuing
                ? "กำลังส่งใบเตือน..."
                : `ส่งเอกสารใบเตือนให้พนักงาน (${selectedEmpIds.length} คน)`}
            </button>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
      </ModalPortal>
    </div>
  );
}