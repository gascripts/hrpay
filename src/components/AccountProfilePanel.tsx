"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { LoadingSpinner } from "./LoadingSpinner";
import {
  UserCircle2,
  Printer,
  Send,
  Briefcase,
  Volume2,
  VolumeX,
  BellRing,
  Upload,
  CheckCircle2,
  Plus,
  ExternalLink,
  Trash2,
  CreditCard,
  PhoneCall,
  Sparkles,
  Award,
  GraduationCap,
  Image as ImageIcon,
  FileUser,
  AlertCircle,
  X,
  Fingerprint,
  Smartphone,
  MessageCircle,
  Unlink,
} from "lucide-react";
import { startRegistration } from "@simplewebauthn/browser";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { app as firebaseApp } from "@/lib/firebase";
import { Employee, LeaveRequest, PayrollRecord } from "@/types/hr";
import { formatCurrency, formatThaiDateTime } from "@/lib/utils";
import {
  getUserNotificationPrefs,
  isBrowserAudioUnlocked,
  saveUserNotificationPrefs,
  speakThai,
  testBrowserAlertSound,
  unlockBrowserAudio,
  UserNotificationPrefs,
} from "@/lib/thai-voice";
import { PrintableDocumentModal } from "./PrintableDocumentModal";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";
import { ModalPortal } from "./ModalPortal";
import { PushNotificationToggle } from "./PushNotificationToggle";

interface Props {
  currentEmployee: Employee;
  employees?: Employee[];
  payrollRecords: PayrollRecord[];
  leaveRequests?: LeaveRequest[];
  externalSubTab?: string;
  onSubTabChange?: (sub: string) => void;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
}

interface PortfolioItem {
  id: string;
  title: string;
  role: string;
  year: string;
  link: string;
  imageUrl?: string;
  summary: string;
  uploadedAt?: string;
}

type ProfileSubTab =
  | "payslips"
  | "certificates"
  | "portfolio"
  | "wfh_leave"
  | "petition"
  | "warnings"
  | "profile"
  | "notifications";

export function AccountProfilePanel({
  currentEmployee,
  employees = [],
  payrollRecords,
  leaveRequests = [],
  externalSubTab,
  onSubTabChange,
  onNotify,
  onRefresh,
}: Props) {
  const [internalSubTab] = useState<ProfileSubTab>("payslips");
  const subTab = (externalSubTab as ProfileSubTab) || internalSubTab;
  void onSubTabChange;
  const [resumeModalOpen, setResumeModalOpen] = useState(false);
  const [hrFixNote, setHrFixNote] = useState("");
  const [sendingFixRequest, setSendingFixRequest] = useState(false);

  const [userPrefs, setUserPrefs] = useState<UserNotificationPrefs>(() =>
    getUserNotificationPrefs(currentEmployee.id)
  );
  const [audioUnlockedState, setAudioUnlockedState] = useState<boolean>(() =>
    isBrowserAudioUnlocked()
  );
  const voiceOn = userPrefs.voiceAlert;

  const [documents, setDocuments] = useState<Record<string, unknown>[]>([]);
  const [warningNotices, setWarningNotices] = useState<Record<string, unknown>[]>([]);
  const [petitions, setPetitions] = useState<Record<string, unknown>[]>([]);
  const [leavePolicies, setLeavePolicies] = useState<Record<string, unknown>[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [docType, setDocType] = useState<"work_cert" | "salary_cert">("work_cert");
  const [purpose, setPurpose] = useState("");
  const [submittingCert, setSubmittingCert] = useState(false);

  const rawEmp = currentEmployee as unknown as Record<string, unknown>;
  const initialPortfolio: PortfolioItem[] = useMemo(() => {
    const attachments = rawEmp.attachments_json as Record<string, unknown> | undefined;
    const raw = attachments?.portfolio;
    return Array.isArray(raw) ? (raw as PortfolioItem[]) : [];
  }, [rawEmp]);

  const [portfolioList, setPortfolioList] = useState<PortfolioItem[]>(initialPortfolio);
  const [portForm, setPortForm] = useState({
    title: "",
    role: "",
    year: String(new Date().getFullYear()),
    link: "",
    imageUrl: "",
    summary: "",
  });
  const [uploadingPortImg, setUploadingPortImg] = useState(false);
  const [savingPortfolio, setSavingPortfolio] = useState(false);
  const [previewPortImage, setPreviewPortImage] = useState<string | null>(null);

  const todayStr = new Date().toISOString().slice(0, 10);
  const [leaveCode, setLeaveCode] = useState("wfh");
  const [leaveStart, setLeaveStart] = useState(todayStr);
  const [leaveEnd, setLeaveEnd] = useState(todayStr);
  const [leaveDays, setLeaveDays] = useState("1");
  const [leaveReason, setLeaveReason] = useState("");
  const [medCertDataUrl, setMedCertDataUrl] = useState("");
  const [submittingLeave, setSubmittingLeave] = useState(false);

  const [petitionType, setPetitionType] = useState<"resignation" | "complaint" | "general">("resignation");
  const [petitionSubject, setPetitionSubject] = useState("ขอแจ้งความประสงค์ลาออกจากการเป็นพนักงาน");
  const [petitionDate, setPetitionDate] = useState(todayStr);
  const [petitionContent, setPetitionContent] = useState(
    "ข้าพเจ้ามีความประสงค์ขอลาออกจากการเป็นพนักงานของบริษัทฯ โดยพร้อมส่งมอบงานให้ผู้รับผิดชอบเรียบร้อยก่อนวันที่มีผลบังคับ"
  );
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submittingPetition, setSubmittingPetition] = useState(false);

  const [contactForm, setContactForm] = useState({
    nickname: currentEmployee.nickname || "",
    phone: currentEmployee.phone || "",
    address: currentEmployee.address || "",
    emergencyContactName: currentEmployee.emergency_contact_name || "",
    emergencyContactPhone: currentEmployee.emergency_contact_phone || "",
  });
  const [savingContact, setSavingContact] = useState(false);

  const [passkeys, setPasskeys] = useState<
    Array<{ id: number; credential_id: string; device_name: string; created_at: string; last_used_at?: string | null }>
  >([]);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeyDeviceName, setPasskeyDeviceName] = useState("");
  const [passkeySupported, setPasskeySupported] = useState(false);

  const loadPasskeys = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list", employeeId: currentEmployee.id }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setPasskeys(data.passkeys || []);
      }
    } catch {
      // ignore
    }
  }, [currentEmployee.id]);

  useEffect(() => {
    setPasskeySupported(
      typeof window !== "undefined" && Boolean(window.PublicKeyCredential)
    );
    if (typeof navigator !== "undefined") {
      const ua = navigator.userAgent;
      const defaultName = /iPhone/i.test(ua)
        ? "iPhone (Face ID / Touch ID)"
        : /iPad/i.test(ua)
        ? "iPad (Touch ID / Face ID)"
        : /Android/i.test(ua)
        ? "มือถือ Android (สแกนนิ้ว)"
        : /Windows/i.test(ua)
        ? "Windows Hello"
        : /Mac/i.test(ua)
        ? "Mac (Touch ID)"
        : "อุปกรณ์ของฉัน";
      setPasskeyDeviceName((prev) => prev || defaultName);
    }
    void loadPasskeys();
  }, [loadPasskeys]);

  const handleRegisterPasskey = async () => {
    if (!window.PublicKeyCredential) {
      onNotify("ไม่รองรับ", "เบราว์เซอร์หรืออุปกรณ์นี้ไม่รองรับ WebAuthn / สแกนนิ้ว", "warning");
      return;
    }
    setPasskeyLoading(true);
    try {
      const optRes = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register_options", employeeId: currentEmployee.id }),
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.ok) {
        onNotify("ไม่สามารถเริ่มลงทะเบียนได้", optData.error || "เกิดข้อผิดพลาด", "error");
        return;
      }

      const attResp = await startRegistration({ optionsJSON: optData.options });
      const verifyRes = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register_verify",
          employeeId: currentEmployee.id,
          deviceName: passkeyDeviceName.trim() || "อุปกรณ์ของฉัน",
          response: attResp,
        }),
      });
      const verifyData = await verifyRes.json();
      if (verifyRes.ok && verifyData.ok) {
        try {
          localStorage.setItem("hrpay_last_passkey_emp", currentEmployee.emp_code);
        } catch {
          // ignore storage error
        }
        onNotify(
          "เชื่อมต่อลายนิ้วมือสำเร็จ",
          "สามารถใช้สแกนนิ้ว / Face ID เครื่องนี้เข้าสู่ระบบและลงเวลาได้ทันที",
          "success"
        );
        await loadPasskeys();
      } else {
        onNotify("ลงทะเบียนไม่สำเร็จ", verifyData.error || "กรุณาลองใหม่อีกครั้ง", "error");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "ยกเลิกหรือสแกนไม่สำเร็จ";
      if (!msg.toLowerCase().includes("abort") && !msg.toLowerCase().includes("cancel")) {
        onNotify("สแกนไม่สำเร็จ", msg, "warning");
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  const handleDeletePasskey = async (id: number) => {
    setPasskeyLoading(true);
    try {
      const res = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id, employeeId: currentEmployee.id }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onNotify("ลบอุปกรณ์เรียบร้อย", "ยกเลิกการผูกสแกนนิ้วเครื่องนี้แล้ว", "info");
        await loadPasskeys();
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  useEffect(() => {
    setUserPrefs(getUserNotificationPrefs(currentEmployee.id));
    const onPrefsUpdated = () => setUserPrefs(getUserNotificationPrefs(currentEmployee.id));
    const onAudioUnlocked = () => setAudioUnlockedState(isBrowserAudioUnlocked());
    window.addEventListener("hrpay:prefs-updated", onPrefsUpdated);
    window.addEventListener("hrpay:audio-unlocked", onAudioUnlocked);
    return () => {
      window.removeEventListener("hrpay:prefs-updated", onPrefsUpdated);
      window.removeEventListener("hrpay:audio-unlocked", onAudioUnlocked);
    };
  }, [currentEmployee.id]);

  const updateUserPref = (key: keyof UserNotificationPrefs, val: boolean) => {
    const next = saveUserNotificationPrefs(currentEmployee.id, { [key]: val });
    setUserPrefs(next);
    if (key === "browserSound" && val) {
      void unlockBrowserAudio().then(() => setAudioUnlockedState(isBrowserAudioUnlocked()));
    }
    onNotify("บันทึกการตั้งค่าส่วนตัวแล้ว", "ปรับใช้การตั้งค่าสำหรับบัญชีของคุณเรียบร้อย", "success");
  };

  const [selectedSlip, setSelectedSlip] = useState<PayrollRecord | null>(null);
  const [selectedCert, setSelectedCert] = useState<Record<string, unknown> | null>(null);
  const [lineLinking, setLineLinking] = useState(false);

  const lineUserId = rawEmp.line_user_id ? String(rawEmp.line_user_id) : "";
  const lineDisplayName = rawEmp.line_display_name ? String(rawEmp.line_display_name) : "";
  const lineLinkedAt = rawEmp.line_linked_at ? String(rawEmp.line_linked_at) : "";

  const handleLinkLine = async () => {
    setLineLinking(true);
    try {
      const res = await fetch("/api/line/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_token", employeeId: currentEmployee.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.linkToken) {
        onNotify("เชื่อมต่อ LINE ไม่สำเร็จ", data.error || "กรุณาลองใหม่", "error");
        return;
      }
      window.location.href = `/api/auth/line?linkToken=${encodeURIComponent(data.linkToken)}`;
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถสร้างลิงก์เชื่อมต่อ LINE ได้", "error");
    } finally {
      setLineLinking(false);
    }
  };

  const handleUnlinkLine = async () => {
    setLineLinking(true);
    try {
      const res = await fetch("/api/line/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlink", employeeId: currentEmployee.id }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        onNotify("ยกเลิกการเชื่อมต่อ LINE แล้ว", "สามารถเชื่อมต่อใหม่ได้ตลอดเวลา", "info");
        await onRefresh();
      } else {
        onNotify("ยกเลิกไม่สำเร็จ", data.error || "กรุณาลองใหม่", "error");
      }
    } catch {
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    } finally {
      setLineLinking(false);
    }
  };

  useEffect(() => {
    setPortfolioList(initialPortfolio);
  }, [initialPortfolio]);

  useEffect(() => {
    setContactForm({
      nickname: currentEmployee.nickname || "",
      phone: currentEmployee.phone || "",
      address: currentEmployee.address || "",
      emergencyContactName: currentEmployee.emergency_contact_name || "",
      emergencyContactPhone: currentEmployee.emergency_contact_phone || "",
    });
  }, [currentEmployee]);

  const directManager = useMemo(() => {
    const mgrId = rawEmp.manager_id ? Number(rawEmp.manager_id) : null;
    if (!mgrId) return null;
    return employees.find((e) => Number(e.id) === mgrId) || null;
  }, [employees, rawEmp.manager_id]);

  const hrContacts = useMemo(
    () => employees.filter((e) => (e.role === "hr" || e.role === "admin") && e.id !== currentEmployee.id),
    [employees, currentEmployee.id]
  );

  const masterProfileFields = useMemo(
    () => [
      { label: "รหัสพนักงาน", value: currentEmployee.emp_code },
      { label: "ชื่อ-นามสกุล", value: currentEmployee.full_name },
      { label: "ตำแหน่ง", value: currentEmployee.position },
      { label: "แผนก", value: currentEmployee.department_name },
      { label: "อีเมล", value: currentEmployee.email },
      { label: "เบอร์โทรศัพท์", value: currentEmployee.phone },
      { label: "เลขบัตรประชาชน", value: String(rawEmp.national_id || "") },
      { label: "วันเกิด", value: rawEmp.birth_date ? String(rawEmp.birth_date).slice(0, 10) : "" },
      {
        label: "วันที่เริ่มงาน",
        value: currentEmployee.hire_date ? String(currentEmployee.hire_date).slice(0, 10) : "",
      },
      { label: "ที่อยู่", value: currentEmployee.address },
      { label: "ธนาคารรับเงินเดือน", value: currentEmployee.bank_name },
      { label: "เลขที่บัญชีธนาคาร", value: currentEmployee.bank_account_no },
      { label: "เลขประกันสังคม (SSO)", value: currentEmployee.sso_number },
      { label: "วุฒิการศึกษา", value: String(rawEmp.education || "") },
      { label: "ทักษะความสามารถ", value: String(rawEmp.skills || "") },
    ],
    [currentEmployee, rawEmp]
  );

  const missingFieldsCount = useMemo(
    () => masterProfileFields.filter((f) => !String(f.value || "").trim()).length,
    [masterProfileFields]
  );

  const handleReportProfileAuditToHr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hrFixNote.trim()) return;
    setSendingFixRequest(true);
    try {
      const targets = hrContacts.length > 0 ? hrContacts : [{ id: 1 } as Employee];
      const msg = `[แจ้งตรวจสอบ Resume] จาก ${currentEmployee.full_name} (${currentEmployee.emp_code}): ${hrFixNote.trim()}`;
      await Promise.all(
        targets.map((t) =>
          fetch("/api/communications", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "send_message",
              senderId: currentEmployee.id,
              receiverId: t.id,
              message: msg,
            }),
          }).catch(() => {})
        )
      );
      speakThai("ส่งแจ้งเตือนตรวจสอบข้อมูลประวัติไปยังฝ่ายบุคคลเรียบร้อยแล้วค่ะ", "success");
      onNotify("แจ้งเตือน HR สำเร็จ", "ส่งรายการข้อมูลที่ต้องแก้ไขหรือเพิ่มเติมให้ HR แล้ว", "success");
      setHrFixNote("");
    } finally {
      setSendingFixRequest(false);
    }
  };

  const myPaidPayslips = useMemo(
    () =>
      payrollRecords.filter(
        (pr) => Number(pr.employee_id) === Number(currentEmployee.id) && pr.status === "paid"
      ),
    [payrollRecords, currentEmployee.id]
  );

  const myLeaves = useMemo(
    () => leaveRequests.filter((lr) => Number(lr.employee_id) === Number(currentEmployee.id)),
    [leaveRequests, currentEmployee.id]
  );

  const loadAllProfileData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [docRes, compRes] = await Promise.all([
        fetch(`/api/documents?employeeId=${currentEmployee.id}`).then((r) => r.json()),
        fetch(`/api/compliance?employeeId=${currentEmployee.id}`).then((r) => r.json()),
      ]);
      if (docRes.ok) {
        setDocuments(docRes.documents || []);
      }
      if (compRes.ok) {
        setWarningNotices(compRes.warningNotices || []);
        setPetitions(compRes.petitions || []);
        setLeavePolicies(compRes.leavePolicies || []);
      }
    } finally {
      setLoadingData(false);
    }
  }, [currentEmployee.id]);

  useEffect(() => {
    loadAllProfileData();
  }, [loadAllProfileData]);

  const incomeTotals = useMemo(
    () => myPaidPayslips.reduce((sum, s) => sum + Number(s.net_salary || 0), 0),
    [myPaidPayslips]
  );

  const toggleVoiceSetting = () => {
    const next = !voiceOn;
    const updated = saveUserNotificationPrefs(currentEmployee.id, { voiceAlert: next });
    setUserPrefs(updated);
    if (next) {
      void unlockBrowserAudio().then(() => setAudioUnlockedState(isBrowserAudioUnlocked()));
      speakThai("เปิดใช้งานเสียงแจ้งเตือนภาษาไทยเรียบร้อยแล้วค่ะ", "success", true);
    }
    onNotify(
      next ? "เปิดเสียงภาษาไทยแล้ว" : "ปิดเสียงภาษาไทยแล้ว",
      next
        ? "ระบบจะอ่านเสียงแจ้งเตือนการลงเวลา สลิปเงินเดือน และเอกสารอัตโนมัติ"
        : "ปิดเสียงพูดแจ้งเตือนเรียบร้อย",
      "info"
    );
  };

  const handlePortfolioImageUpload = async (file: File) => {
    setUploadingPortImg(true);
    try {
      const storage = getStorage(firebaseApp);
      const storageRef = ref(storage, `portfolios/${currentEmployee.emp_code}/${Date.now()}-${file.name}`);
      await uploadBytes(storageRef, file);
      const url = await getDownloadURL(storageRef);
      setPortForm((prev) => ({ ...prev, imageUrl: url }));
      onNotify("อัปโหลดรูปผลงานสำเร็จ", "รูปภาพพร้อมบันทึกเข้า Portfolio แล้ว", "success");
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        setPortForm((prev) => ({ ...prev, imageUrl: String(reader.result || "") }));
        onNotify("แนบรูปผลงานสำเร็จ", "พร้อมกดบันทึกเข้า Portfolio", "info");
      };
      reader.readAsDataURL(file);
    } finally {
      setUploadingPortImg(false);
    }
  };

  const persistPortfolio = async (
    nextList: PortfolioItem[],
    successMsg: string,
    newItem?: PortfolioItem
  ) => {
    setSavingPortfolio(true);
    try {
      const logEntry = newItem
        ? `[${new Date().toLocaleString("th-TH")}] อัปโหลดผลงาน: "${newItem.title}" (${
            newItem.imageUrl ? "มีรูปผลงานแนบ" : "ไม่มีรูปแนบ"
          })`
        : "";
      const prevNotes = String(rawEmp.attachment_notes || "");
      const updatedNotes = logEntry ? `${logEntry}\n${prevNotes}`.trim() : prevNotes;

      const res = await fetch("/api/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_employee",
          payload: {
            id: currentEmployee.id,
            attachmentNotes: updatedNotes,
            attachmentsJson: { portfolio: nextList },
          },
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setPortfolioList(nextList);

        if (newItem) {
          const recipientIds = new Set<number>();
          if (directManager?.id) recipientIds.add(Number(directManager.id));
          hrContacts.forEach((hr) => recipientIds.add(Number(hr.id)));
          if (recipientIds.size === 0) recipientIds.add(1);

          const alertMsg = `[Portfolio ใหม่] ${currentEmployee.full_name} (${currentEmployee.emp_code}) อัปโหลดผลงาน: "${newItem.title}" (${newItem.year})`;
          await Promise.all(
            Array.from(recipientIds).map((rid) =>
              fetch("/api/communications", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "send_message",
                  senderId: currentEmployee.id,
                  receiverId: rid,
                  message: alertMsg,
                }),
              }).catch(() => {})
            )
          );
        }

        speakThai("บันทึกผลงานและแจ้งเตือนหัวหน้างานกับฝ่ายบุคคลเรียบร้อยแล้วค่ะ", "success");
        onNotify("อัปเดต Portfolio & แจ้งเตือนแล้ว", successMsg, "success");
        await onRefresh();
        return true;
      }
      onNotify("บันทึกไม่สำเร็จ", data.error || "กรุณาลองใหม่อีกครั้ง", "error");
      return false;
    } finally {
      setSavingPortfolio(false);
    }
  };

  const handleAddPortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    const newItem: PortfolioItem = {
      ...portForm,
      id: String(Date.now()),
      uploadedAt: new Date().toISOString(),
    };
    const nextList = [newItem, ...portfolioList];
    const ok = await persistPortfolio(
      nextList,
      "บันทึกผลงานเข้าแฟ้มสะสมผลงาน พร้อมส่งแจ้งเตือนไปยังหัวหน้าและ HR เรียบร้อย",
      newItem
    );
    if (ok) {
      setPortForm({
        title: "",
        role: "",
        year: String(new Date().getFullYear()),
        link: "",
        imageUrl: "",
        summary: "",
      });
    }
  };

  const handleDeletePortfolio = async (itemId: string) => {
    const nextList = portfolioList.filter((item) => item.id !== itemId);
    await persistPortfolio(nextList, "ลบรายการผลงานออกจาก Portfolio แล้ว");
  };

  const handleRequestCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingCert(true);
    try {
      const res = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "request_certificate",
          employeeId: currentEmployee.id,
          docType,
          purpose,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        speakThai("ส่งคำขอหนังสือรับรองเรียบร้อยแล้วค่ะ", "success");
        onNotify(
          "ส่งคำขอเอกสารเรียบร้อย",
          "เมื่อ HR อนุมัติ เอกสารจะส่งเข้าคลังในหน้าบัญชีโปรไฟล์นี้ทันที",
          "success"
        );
        setPurpose("");
        await loadAllProfileData();
      }
    } finally {
      setSubmittingCert(false);
    }
  };

  const handleSubmitLeaveOrWfh = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingLeave(true);
    try {
      const res = await fetch("/api/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit_leave_with_policy",
          employeeId: currentEmployee.id,
          leaveCode,
          startDate: leaveStart,
          endDate: leaveEnd,
          daysCount: Number(leaveDays),
          reason: leaveReason,
          medCertUrl: medCertDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        speakThai("ไม่สามารถยื่นคำขอได้ กรุณาตรวจสอบเงื่อนไขวันแจ้งล่วงหน้าค่ะ", "warning");
        onNotify("ไม่ผ่านเงื่อนไขการลา", data.error || "กรุณาตรวจสอบเงื่อนไข", "error");
        return;
      }

      speakThai("ยื่นคำขออนุมัติเรียบร้อยแล้วค่ะ", "success");
      onNotify(
        "ยื่นคำขอสำเร็จ",
        data.needsMedCert && !medCertDataUrl
          ? "บันทึกการลาป่วยแล้ว (สามารถกลับมาอัปโหลดแนบใบรับรองแพทย์ย้อนหลังได้)"
          : "ส่งคำขอเข้าสู่ระบบอนุมัติเรียบร้อย",
        "success"
      );
      setLeaveReason("");
      setMedCertDataUrl("");
      await onRefresh();
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handlePostUploadMedCert = async (leaveId: number, file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || "");
      const res = await fetch("/api/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "attach_medical_cert",
          leaveRequestId: leaveId,
          medCertUrl: dataUrl,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        speakThai("แนบใบรับรองแพทย์ย้อนหลังเรียบร้อยแล้วค่ะ", "success");
        onNotify("แนบใบรับรองแพทย์สำเร็จ", "อัปโหลดเอกสารประกอบการลาป่วยเรียบร้อย", "success");
        await onRefresh();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitPetition = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingPetition(true);
    try {
      const res = await fetch("/api/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit_petition",
          employeeId: currentEmployee.id,
          petitionType,
          subject: petitionSubject,
          content: petitionContent,
          effectiveDate: petitionType === "resignation" ? petitionDate : null,
          isAnonymous: petitionType === "complaint" ? isAnonymous : false,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        speakThai("ส่งเอกสารคำร้องเข้าสู่ระบบเรียบร้อยแล้วค่ะ", "success");
        onNotify("ส่งเอกสารเรียบร้อย", `เลขที่อ้างอิง ${data.petition?.ticket_number || ""}`, "success");
        await loadAllProfileData();
      }
    } finally {
      setSubmittingPetition(false);
    }
  };

  const handleAcknowledgeWarningInline = async (noticeId: number) => {
    const res = await fetch("/api/compliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "acknowledge_warning",
        id: noticeId,
        ackNote: "รับทราบและลงชื่อยืนยันผ่านหน้าบัญชี/โปรไฟล์",
      }),
    });
    const data = await res.json();
    if (data.ok) {
      speakThai("ส่งยืนยันการรับทราบใบเตือนเรียบร้อยแล้วค่ะ", "success");
      onNotify("รับทราบใบเตือนแล้ว", "บันทึกการรับทราบเข้าสู่ระบบเรียบร้อย", "success");
      await loadAllProfileData();
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    try {
      const res = await fetch("/api/hr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_my_contact",
          payload: { employeeId: currentEmployee.id, ...contactForm },
        }),
      });
      const data = await res.json();
      if (data.ok) {
        speakThai("บันทึกข้อมูลโปรไฟล์ส่วนตัวเรียบร้อยแล้วค่ะ", "success");
        onNotify("อัปเดตข้อมูลบัญชี/โปรไฟล์สำเร็จ", "บันทึกข้อมูลติดต่อส่วนตัวเรียบร้อย", "success");
        await onRefresh();
      }
    } finally {
      setSavingContact(false);
    }
  };

  const selectedPolicy = leavePolicies.find((p) => String(p.leave_code) === leaveCode);

  const skillChips = useMemo(() => {
    return String(rawEmp.skills || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }, [rawEmp.skills]);

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* KAWAII PASTEL ACTION BAR & SUB-TABS (CONNECTED DIRECTLY UNDER MY PROFILE BANNER) */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-card p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <EmployeeAvatar employee={currentEmployee} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[11px] font-black text-sky-600 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full">
                  {currentEmployee.emp_code}
                </span>
                <span className="text-[11px] font-bold text-slate-500 truncate">
                  {currentEmployee.position || "-"} • แผนก {currentEmployee.department_name || "-"}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 mt-0.5 leading-tight">
                <EmployeeNameDisplay employee={currentEmployee} />
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setResumeModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 hover:brightness-105 text-white px-4 py-2 text-xs font-black shadow-md shadow-sky-500/20 active:scale-95 transition"
            >
              <FileUser className="w-4 h-4" />
              <span>ดู Resume ประวัติทั้งหมด</span>
              {missingFieldsCount > 0 && (
                <span className="rounded-full bg-amber-400 text-slate-950 px-2 py-0.5 text-[10px] font-black">
                  ยังไม่ครบ {missingFieldsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleVoiceSetting}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold border-2 transition active:scale-95 ${
                voiceOn
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-slate-50 text-slate-600 border-slate-200"
              }`}
            >
              {voiceOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>เสียงไทย: {voiceOn ? "เปิด" : "ปิด"}</span>
            </button>

            <PushNotificationToggle employeeId={currentEmployee.id} onNotify={onNotify} variant="pill" />

            <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-200 px-3.5 py-1.5 text-right">
              <p className="text-[10px] text-emerald-700 font-extrabold">รายได้สะสม (จ่ายแล้ว)</p>
              <p className="text-sm font-black text-emerald-800 tabular-nums">
                {formatCurrency(incomeTotals)}
              </p>
            </div>
          </div>
        </div>
      </motion.div>

      {/* TAB 1: PAID PAYSLIPS */}
      {subTab === "payslips" && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-card font-formal-doc p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm sm:text-base">
                สลิปเงินเดือนและประวัติรายได้ทั้งหมด (เฉพาะสถานะ &quot;จ่ายแล้ว&quot;)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                รายการเงินเดือนที่ฝ่ายบัญชีอนุมัติและจ่ายเงินเรียบร้อยแล้วจะถูกเก็บไว้ให้ดาวน์โหลดที่นี่ตลอดไป
              </p>
            </div>
            <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-1.5 text-xs font-extrabold tabular-nums">
              รวมรับสุทธิ {myPaidPayslips.length} งวด: {formatCurrency(incomeTotals)}
            </span>
          </div>

          {myPaidPayslips.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white/60 p-10 text-center text-xs text-slate-500">
              ยังไม่มีรายการเงินเดือนที่สถานะ &quot;จ่ายแล้ว&quot;
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-3 px-3">งวดเงินเดือน</th>
                    <th className="py-3 px-3 text-right">ฐานเงินเดือน</th>
                    <th className="py-3 px-3 text-right">ค่ากะ + OT + เบี้ยเพิ่ม</th>
                    <th className="py-3 px-3 text-right">รายการหักรวม</th>
                    <th className="py-3 px-3 text-right">รับสุทธิ (Net)</th>
                    <th className="py-3 px-3 text-center">สถานะ</th>
                    <th className="py-3 px-3 text-right">สลิปเงินเดือน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myPaidPayslips.map((slip) => {
                    const extra =
                      Number(slip.shift_allowance || 0) +
                      Number(slip.ot_pay || 0) +
                      Number(slip.bonus || 0) +
                      Number(slip.other_allowance || 0);
                    const deduct =
                      Number(slip.late_deduction || 0) +
                      Number(slip.absent_deduction || 0) +
                      Number(slip.sso_deduction || 0) +
                      Number(slip.pvd_deduction || 0) +
                      Number(slip.tax_deduction || 0) +
                      Number(slip.other_deduction || 0);

                    return (
                      <tr key={slip.id} className="hover:bg-white/80 transition-colors">
                        <td className="py-3.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                          งวด {slip.period_month} ({slip.work_days} วัน)
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums">{formatCurrency(slip.base_salary)}</td>
                        <td className="py-3.5 px-3 text-right text-emerald-700 font-semibold tabular-nums">
                          +{formatCurrency(extra)}
                        </td>
                        <td className="py-3.5 px-3 text-right text-rose-600 font-semibold tabular-nums">
                          -{formatCurrency(deduct)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-extrabold text-indigo-700 tabular-nums">
                          {formatCurrency(slip.net_salary)}
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-bold">
                            <CheckCircle2 className="w-3 h-3" /> จ่ายแล้ว
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              speakThai(`เปิดสลิปเงินเดือนงวด ${slip.period_month} เรียบร้อยแล้วค่ะ`, "info");
                              setSelectedSlip(slip);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 text-white px-4 py-1.5 font-bold shadow-sm"
                          >
                            <Printer className="w-3.5 h-3.5" /> ดู / โหลดสลิป
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </motion.div>
      )}

      {/* TAB 2: CERTIFICATES */}
      {subTab === "certificates" && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="font-formal-doc grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          <form onSubmit={handleRequestCertificate} className="lg:col-span-5 glass-card p-6 space-y-4 text-xs">
            <h3 className="font-extrabold text-slate-900 text-sm">ยื่นขอหนังสือรับรองงาน / เงินเดือน</h3>
            <div className="space-y-3">
              <div>
                <label className="font-bold text-slate-700">ประเภทหนังสือรับรอง</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as "work_cert" | "salary_cert")}
                  className="mt-1 w-full bg-white px-3.5 py-2.5 font-bold rounded-2xl border border-sky-200"
                >
                  <option value="work_cert">หนังสือรับรองการทำงาน (Certificate of Employment)</option>
                  <option value="salary_cert">หนังสือรับรองเงินเดือน (Salary Certificate)</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700">วัตถุประสงค์การนำไปใช้</label>
                <input
                  required
                  placeholder="เช่น ยื่นขอสินเชื่อธนาคาร / ทำวีซ่า / ธุรกรรมส่วนตัว"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="mt-1 w-full bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submittingCert}
              className="w-full rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-3 font-extrabold shadow-lg disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5 inline mr-1.5" />
              {submittingCert ? "กำลังส่งคำขอ..." : "ส่งคำขอเอกสารไปยังฝ่าย HR"}
            </button>
          </form>

          <div className="lg:col-span-7 glass-card p-6 space-y-3 text-xs">
            <h3 className="font-extrabold text-slate-900 text-sm">
              คลังเอกสารรับรองของคุณ ({documents.length} รายการ)
            </h3>
            {loadingData ? (
              <LoadingSpinner />
            ) : (
              <div className="space-y-2.5">
                {documents.map((doc) => {
                  const issued = String(doc.status) === "issued";
                  return (
                    <div
                      key={String(doc.id)}
                      className="rounded-3xl border border-sky-100 bg-white/95 p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sky-700">{String(doc.doc_number)}</span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-bold ${
                              issued ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {issued ? "พร้อมดาวน์โหลด" : "รอ HR อนุมัติ"}
                          </span>
                        </div>
                        <p className="font-extrabold text-slate-900 text-sm mt-1">{String(doc.title)}</p>
                        <p className="text-slate-500 mt-0.5">
                          วัตถุประสงค์: {String(doc.purpose || "-")} •{" "}
                          {formatThaiDateTime(String(doc.created_at))}
                        </p>
                      </div>
                      {issued && (
                        <button
                          type="button"
                          onClick={() => setSelectedCert(doc)}
                          className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-bold shadow"
                        >
                          <Printer className="w-3.5 h-3.5 inline mr-1" /> เปิด / โหลด PDF
                        </button>
                      )}
                    </div>
                  );
                })}
                {documents.length === 0 && (
                  <p className="text-center text-slate-400 py-8">ยังไม่มีรายการหนังสือรับรองในคลังของคุณ</p>
                )}
              </div>
            )}
          </div>
        </motion.div>
      )}

      {/* TAB 3: PORTFOLIO */}
      {subTab === "portfolio" && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="glass-card overflow-hidden">
            <div className="bg-gradient-to-r from-sky-400 via-cyan-500 to-indigo-500 p-6 sm:p-7 text-white">
              <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                  <EmployeeAvatar employee={currentEmployee} size="lg" />
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider">
                      <Award className="w-3.5 h-3.5 text-amber-200" /> Official Employee Portfolio
                    </span>
                    <h3 className="text-xl sm:text-2xl font-black mt-1.5 leading-tight">
                      <EmployeeNameDisplay employee={currentEmployee} />
                    </h3>
                    <p className="text-xs text-white/90">
                      {currentEmployee.position || "พนักงาน"} • แผนก {currentEmployee.department_name || "-"} • รหัส{" "}
                      {currentEmployee.emp_code}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setResumeModalOpen(true)}
                    className="rounded-full bg-white text-sky-800 px-4 py-2.5 font-extrabold shadow flex items-center gap-1.5"
                  >
                    <FileUser className="w-4 h-4 text-sky-600" /> ดู Resume ประวัติทั้งหมด
                  </button>
                  <div className="rounded-2xl bg-white/20 backdrop-blur-md p-3 border border-white/30">
                    <p className="text-[10px] text-white/85">ผลงานสะสม</p>
                    <p className="font-extrabold text-amber-200 mt-0.5">{portfolioList.length} ผลงาน</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-6 bg-white/90 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs border-t border-sky-100">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-extrabold text-slate-800">ประวัติการศึกษา (จากทะเบียนประวัติ)</p>
                  <p className="text-slate-600 mt-0.5">
                    {String(rawEmp.education || "ยังไม่ได้ระบุข้อมูลวุฒิการศึกษาในทะเบียนประวัติ")}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-extrabold text-slate-800">ทักษะและความเชี่ยวชาญ (Skills)</p>
                  {skillChips.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {skillChips.map((sk, idx) => (
                        <span
                          key={idx}
                          className="rounded-full bg-sky-50 text-sky-700 border border-sky-100 px-2.5 py-0.5 font-bold text-[11px]"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-500 mt-0.5">ยังไม่ได้ระบุทักษะในทะเบียนประวัติ</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleAddPortfolio} className="lg:col-span-5 glass-card p-6 space-y-3 text-xs">
              <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                <Plus className="w-4 h-4 text-sky-600" /> อัปโหลดรูปผลงาน & บันทึกเข้า Portfolio
              </h3>
              <p className="text-[11px] text-slate-500">
                เมื่ออัปโหลดผลงานเสร็จ ระบบจะแจ้งเตือนไปยัง <strong>หัวหน้างาน</strong> และ <strong>ฝ่าย HR</strong> พร้อมบันทึกประวัติให้อัตโนมัติ
              </p>

              <input
                required
                placeholder="ชื่อผลงาน / โปรเจกต์ / รางวัลที่ได้รับ"
                value={portForm.title}
                onChange={(e) => setPortForm({ ...portForm, title: e.target.value })}
                className="w-full bg-white px-3.5 py-2.5 font-bold rounded-2xl border border-sky-200"
              />

              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="บทบาทหน้าที่ (เช่น หัวหน้าทีม)"
                  value={portForm.role}
                  onChange={(e) => setPortForm({ ...portForm, role: e.target.value })}
                  className="bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
                />
                <input
                  placeholder="ปี พ.ศ./ค.ศ."
                  value={portForm.year}
                  onChange={(e) => setPortForm({ ...portForm, year: e.target.value })}
                  className="bg-white px-3.5 py-2.5 font-mono rounded-2xl border border-sky-200"
                />
              </div>

              <div className="rounded-2xl border-2 border-dashed border-sky-200 bg-sky-50/50 p-3.5 space-y-2">
                <label className="cursor-pointer flex items-center justify-center gap-2 text-sky-700 font-extrabold">
                  <ImageIcon className="w-4 h-4" />
                  <span>
                    {uploadingPortImg
                      ? "กำลังอัปโหลดรูปผลงาน..."
                      : portForm.imageUrl
                      ? "อัปโหลดรูปผลงานแล้ว (คลิกเพื่อเปลี่ยนรูป)"
                      : "คลิกเลือกรูปภาพผลงานของคุณ"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePortfolioImageUpload(f);
                    }}
                  />
                </label>
                {portForm.imageUrl && (
                  <img
                    src={portForm.imageUrl}
                    alt="Preview"
                    className="w-full h-32 object-cover rounded-2xl border border-white shadow-sm"
                  />
                )}
              </div>

              <input
                placeholder="ลิงก์ผลงาน / Google Drive / GitHub (ถ้ามี)"
                value={portForm.link}
                onChange={(e) => setPortForm({ ...portForm, link: e.target.value })}
                className="w-full bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
              />
              <textarea
                rows={3}
                placeholder="รายละเอียดความสำเร็จและผลลัพธ์ของงาน..."
                value={portForm.summary}
                onChange={(e) => setPortForm({ ...portForm, summary: e.target.value })}
                className="w-full bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
              />
              <button
                type="submit"
                disabled={savingPortfolio || uploadingPortImg}
                className="w-full rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-3 font-extrabold shadow-lg disabled:opacity-50"
              >
                {savingPortfolio ? "กำลังบันทึกและแจ้งเตือน..." : "บันทึกผลงาน & แจ้งเตือนหัวหน้า / HR"}
              </button>
            </form>

            <div className="lg:col-span-7 glass-card p-6 space-y-3">
              <h3 className="font-extrabold text-slate-900 text-sm">
                รายการผลงานที่อัปโหลดแล้ว ({portfolioList.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {portfolioList.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-3xl border border-sky-100 bg-white/95 overflow-hidden flex flex-col justify-between shadow-sm"
                  >
                    <div>
                      {item.imageUrl && (
                        <div
                          onClick={() => setPreviewPortImage(item.imageUrl || null)}
                          className="cursor-pointer relative h-40 w-full bg-slate-100 overflow-hidden"
                        >
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                          />
                        </div>
                      )}
                      <div className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-sky-50 text-sky-700 px-2.5 py-0.5 font-bold text-[10px]">
                            {item.year} • {item.role || "ผู้รับผิดชอบ"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeletePortfolio(item.id)}
                            title="ลบผลงานนี้"
                            className="p-1.5 rounded-full text-rose-500 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="font-extrabold text-slate-900 text-sm">{item.title}</p>
                        <p className="text-slate-600 leading-relaxed">{item.summary}</p>
                      </div>
                    </div>

                    {item.link && (
                      <div className="px-4 pb-4">
                        <a
                          href={item.link}
                          target="_blank"
                          rel="noreferrer"
                          className="pt-2 border-t border-slate-100 text-sky-600 hover:underline inline-flex items-center gap-1 font-bold"
                        >
                          เปิดลิงก์ผลงาน <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* TAB 4: WFH & LEAVE */}
      {subTab === "wfh_leave" && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          <form onSubmit={handleSubmitLeaveOrWfh} className="lg:col-span-5 glass-card p-6 space-y-3.5 text-xs">
            <h3 className="font-extrabold text-slate-900 text-sm">
              ยื่นขอ WFH / ลากิจ / ลาป่วย / ลาคลอด / ลาบวช
            </h3>

            <div>
              <label className="font-bold text-slate-700">เลือกประเภทการลา / WFH</label>
              <select
                value={leaveCode}
                onChange={(e) => setLeaveCode(e.target.value)}
                className="mt-1 w-full bg-white px-3.5 py-2.5 font-bold rounded-2xl border border-sky-200"
              >
                {leavePolicies.map((pol) => (
                  <option key={String(pol.leave_code)} value={String(pol.leave_code)}>
                    {String(pol.leave_name)}
                  </option>
                ))}
              </select>
            </div>

            {selectedPolicy && (
              <div className="rounded-3xl bg-sky-50/90 border border-sky-200 p-3.5 text-sky-950 space-y-1">
                <p className="font-bold">เงื่อนไข: {String(selectedPolicy.description)}</p>
                <p className="text-[11px]">
                  • แจ้งล่วงหน้าขั้นต่ำ: <strong>{Number(selectedPolicy.min_advance_days)} วัน</strong> | โควตา:{" "}
                  <strong>{Number(selectedPolicy.default_quota)} วัน/ปี</strong>
                </p>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="font-bold text-slate-600">เริ่มวันที่</label>
                <input
                  type="date"
                  required
                  value={leaveStart}
                  onChange={(e) => setLeaveStart(e.target.value)}
                  className="mt-1 w-full bg-white px-2.5 py-2 rounded-2xl border border-sky-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">ถึงวันที่</label>
                <input
                  type="date"
                  required
                  value={leaveEnd}
                  onChange={(e) => setLeaveEnd(e.target.value)}
                  className="mt-1 w-full bg-white px-2.5 py-2 rounded-2xl border border-sky-200"
                />
              </div>
              <div>
                <label className="font-bold text-slate-600">จำนวนวัน</label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={leaveDays}
                  onChange={(e) => setLeaveDays(e.target.value)}
                  className="mt-1 w-full bg-white px-2.5 py-2 font-bold tabular-nums rounded-2xl border border-sky-200"
                />
              </div>
            </div>

            <textarea
              required
              rows={2}
              placeholder="ระบุเหตุผลการลา / รายละเอียดงาน WFH..."
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              className="w-full bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
            />

            {(leaveCode === "sick" || leaveCode === "maternity") && (
              <div className="rounded-3xl bg-amber-50/90 border border-amber-200 p-3.5 space-y-1.5">
                <p className="font-bold text-amber-900">
                  แนบใบรับรองแพทย์ (หากยังไม่ได้รับ สามารถยื่นลาก่อนแล้วมาอัปโหลดแนบย้อนหลังได้)
                </p>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = () => setMedCertDataUrl(String(r.result || ""));
                    r.readAsDataURL(f);
                  }}
                  className="w-full text-[11px]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submittingLeave}
              className="w-full rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-3 font-extrabold shadow-lg disabled:opacity-50"
            >
              {submittingLeave ? "กำลังส่งคำขอ..." : "ส่งคำขออนุมัติ"}
            </button>
          </form>

          <div className="lg:col-span-7 glass-card p-6 space-y-3 text-xs">
            <h3 className="font-extrabold text-slate-900 text-sm">
              ประวัติการขอ WFH & การลาของฉัน ({myLeaves.length})
            </h3>
            <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
              {myLeaves.map((lr) => {
                const rawLr = lr as unknown as Record<string, unknown>;
                const medStatus = String(rawLr.med_cert_status || "");
                const daysDisplay = String(rawLr.days_count ?? rawLr.days ?? 1);
                return (
                  <div
                    key={lr.id}
                    className="rounded-3xl border border-sky-100 bg-white/95 p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{lr.reason}</p>
                      <p className="text-slate-500 mt-0.5">
                        วันที่ {String(lr.start_date).slice(0, 10)} ถึง {String(lr.end_date).slice(0, 10)} ({daysDisplay} วัน) • สถานะ: <strong className="uppercase">{lr.status}</strong>
                      </p>
                      {medStatus === "pending_upload" && (
                        <span className="inline-block mt-1 rounded-full bg-rose-100 text-rose-700 px-2.5 py-0.5 font-bold text-[10px]">
                          รอแนบใบรับรองแพทย์ย้อนหลัง
                        </span>
                      )}
                      {medStatus === "attached" && (
                        <span className="inline-block mt-1 rounded-full bg-emerald-100 text-emerald-700 px-2.5 py-0.5 font-bold text-[10px]">
                          แนบใบรับรองแพทย์แล้ว
                        </span>
                      )}
                    </div>

                    {medStatus === "pending_upload" && (
                      <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-full bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-2 font-bold shadow-sm">
                        <Upload className="w-3.5 h-3.5" />
                        <span>แนบใบรับรองแพทย์</span>
                        <input
                          type="file"
                          accept="image/*,.pdf"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handlePostUploadMedCert(lr.id, f);
                          }}
                        />
                      </label>
                    )}
                  </div>
                );
              })}
              {myLeaves.length === 0 && (
                <p className="text-center text-slate-400 py-8">ยังไม่มีรายการขอ WFH หรือการลา</p>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* TAB 5: PETITION */}
      {subTab === "petition" && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6"
        >
          <form onSubmit={handleSubmitPetition} className="lg:col-span-6 glass-card p-6 space-y-3.5 text-xs">
            <h3 className="font-extrabold text-slate-900 text-sm">
              แบบฟอร์มแจ้งลาออก / ร้องเรียน / ยื่นคำร้องทางการ
            </h3>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "resignation", label: "แจ้งลาออก" },
                { id: "complaint", label: "ร้องเรียน" },
                { id: "general", label: "คำร้องทั่วไป" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    const nextType = t.id as "resignation" | "complaint" | "general";
                    setPetitionType(nextType);
                    if (nextType === "resignation") {
                      setPetitionSubject("ขอแจ้งความประสงค์ลาออกจากการเป็นพนักงาน");
                      setPetitionContent(
                        "ข้าพเจ้ามีความประสงค์ขอลาออกจากการเป็นพนักงานของบริษัทฯ โดยพร้อมส่งมอบงานให้ผู้รับผิดชอบเรียบร้อยก่อนวันที่มีผลบังคับ"
                      );
                    } else if (nextType === "complaint") {
                      setPetitionSubject("เรื่องร้องเรียน / แจ้งปัญหาในการปฏิบัติงาน");
                      setPetitionContent("รายละเอียดเหตุการณ์ วันเวลา และข้อเสนอแนะเพื่อการตรวจสอบของฝ่ายบุคคล...");
                    } else {
                      setPetitionSubject("คำร้องขอปรับปรุงข้อมูล / สวัสดิการ");
                      setPetitionContent("รายละเอียดคำร้อง...");
                    }
                  }}
                  className={`rounded-full py-2.5 px-3 font-bold border-2 transition ${
                    petitionType === t.id
                      ? "bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white border-white shadow"
                      : "bg-white text-slate-700 border-sky-100"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <input
              required
              value={petitionSubject}
              onChange={(e) => setPetitionSubject(e.target.value)}
              placeholder="หัวข้อเรื่อง"
              className="w-full bg-white px-3.5 py-2.5 font-bold rounded-2xl border border-sky-200"
            />

            {petitionType === "resignation" && (
              <div>
                <label className="font-bold text-slate-600">วันที่มีผลลาออก (วันทำงานวันสุดท้าย)</label>
                <input
                  type="date"
                  required
                  value={petitionDate}
                  onChange={(e) => setPetitionDate(e.target.value)}
                  className="mt-1 w-full bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
                />
              </div>
            )}

            <textarea
              required
              rows={5}
              value={petitionContent}
              onChange={(e) => setPetitionContent(e.target.value)}
              className="w-full bg-white px-3.5 py-2.5 leading-relaxed rounded-2xl border border-sky-200"
            />

            {petitionType === "complaint" && (
              <label className="flex items-center gap-2 font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                />
                ส่งเรื่องร้องเรียนแบบปกปิดตัวตน (Confidential)
              </label>
            )}

            <button
              type="submit"
              disabled={submittingPetition}
              className="w-full rounded-full bg-gradient-to-r from-rose-500 to-pink-500 text-white py-3 font-extrabold shadow-lg disabled:opacity-50"
            >
              {submittingPetition ? "กำลังส่งเอกสาร..." : "ยื่นเอกสารเข้าสู่ระบบ HR"}
            </button>
          </form>

          <div className="lg:col-span-6 glass-card p-6 space-y-3 text-xs">
            <h3 className="font-extrabold text-slate-900 text-sm">
              ประวัติการแจ้งลาออก / ร้องเรียนของฉัน ({petitions.length})
            </h3>
            <div className="space-y-2.5">
              {petitions.map((p) => (
                <div
                  key={String(p.id)}
                  className="rounded-3xl border border-sky-100 bg-white/95 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sky-600">{String(p.ticket_number)}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold uppercase">
                      {String(p.status)}
                    </span>
                  </div>
                  <p className="font-extrabold text-slate-900">{String(p.subject)}</p>
                  <p className="text-slate-600">{String(p.content)}</p>
                  {Boolean(p.hr_reply) && (
                    <p className="rounded-2xl bg-emerald-50 text-emerald-900 p-2.5 font-semibold">
                      ตอบกลับจาก HR: {String(p.hr_reply)}
                    </p>
                  )}
                </div>
              ))}
              {petitions.length === 0 && (
                <p className="text-center text-slate-400 py-8">ยังไม่มีรายการแจ้งลาออกหรือร้องเรียน</p>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {/* TAB 6: WARNING NOTICES HISTORY */}
      {subTab === "warnings" && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-card p-6 space-y-3 text-xs">
          <h3 className="font-extrabold text-slate-900 text-sm">
            ประวัติใบแจ้งเตือนทางการทั้งหมด ({warningNotices.length})
          </h3>
          <div className="space-y-3">
            {warningNotices.map((w) => {
              const isAcked = String(w.status) === "acknowledged";
              return (
                <div
                  key={String(w.id)}
                  className="rounded-3xl border border-sky-100 bg-white/95 p-5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-rose-600">{String(w.doc_number)}</span>
                    <span
                      className={`rounded-full px-3 py-0.5 font-bold ${
                        isAcked ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {isAcked ? "รับทราบและลงชื่อส่งกลับแล้ว" : "รอรับทราบ"}
                    </span>
                  </div>
                  <p className="font-extrabold text-slate-900 text-sm">{String(w.title)}</p>
                  <p className="text-slate-600 leading-relaxed">{String(w.body)}</p>

                  {Boolean(w.ack_note) && (
                    <p className="text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
                      คำยืนยันรับทราบ: {String(w.ack_note)}{" "}
                      {w.acknowledged_at ? `(${formatThaiDateTime(String(w.acknowledged_at))})` : ""}
                    </p>
                  )}

                  {!isAcked && (
                    <button
                      type="button"
                      onClick={() => handleAcknowledgeWarningInline(Number(w.id))}
                      className="rounded-full bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 font-bold shadow"
                    >
                      กดรับทราบและลงชื่อส่งกลับฝ่าย HR
                    </button>
                  )}
                </div>
              );
            })}
            {warningNotices.length === 0 && (
              <p className="text-center text-slate-400 py-8">ไม่มีประวัติใบแจ้งเตือน (ประวัติดีเยี่ยม)</p>
            )}
          </div>
        </motion.div>
      )}

      {/* TAB 7: ACCOUNT & CONTACT */}
      {subTab === "profile" && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6 text-xs"
        >
          {(directManager || hrContacts.length > 0) && (
            <div className="glass-card p-6 space-y-3">
              <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-emerald-600" /> ติดต่อด่วน: หัวหน้างานผู้ดูแล & ฝ่ายบุคคล (HR)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {directManager && (
                  <div className="rounded-3xl border border-amber-200 bg-amber-50/70 p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <EmployeeAvatar employee={directManager} size="md" />
                      <div className="min-w-0">
                        <span className="rounded-full bg-amber-200/80 text-amber-950 px-2 py-0.5 text-[9px] font-extrabold">
                          หัวหน้างานโดยตรง
                        </span>
                        <p className="font-extrabold text-slate-900 mt-0.5 leading-tight">
                          <EmployeeNameDisplay employee={directManager} />
                        </p>
                        <p className="text-slate-600">{directManager.phone || "ไม่ระบุเบอร์"}</p>
                      </div>
                    </div>
                    {directManager.phone && (
                      <a
                        href={`tel:${directManager.phone}`}
                        className="shrink-0 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white p-3 shadow"
                      >
                        <PhoneCall className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                )}

                {hrContacts.map((hr) => (
                  <div
                    key={hr.id}
                    className="rounded-3xl border border-sky-100 bg-white p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <EmployeeAvatar employee={hr} size="md" />
                      <div className="min-w-0">
                        <span className="rounded-full bg-sky-100 text-sky-800 px-2 py-0.5 text-[9px] font-extrabold uppercase">
                          {hr.role}
                        </span>
                        <p className="font-extrabold text-slate-900 mt-0.5 leading-tight">
                          <EmployeeNameDisplay employee={hr} />
                        </p>
                        <p className="text-slate-600">{hr.phone || "ไม่ระบุเบอร์"}</p>
                      </div>
                    </div>
                    {hr.phone && (
                      <a
                        href={`tel:${hr.phone}`}
                        className="shrink-0 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white p-3 shadow"
                      >
                        <PhoneCall className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 glass-card p-6 space-y-4">
              <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-sky-600" /> ข้อมูลการจ้างงานและบัญชีรับเงินเดือน
              </h3>
              <div className="grid grid-cols-2 gap-3 bg-white/85 p-4 rounded-3xl border border-sky-100">
                <div>
                  <p className="text-slate-400">รหัสพนักงาน</p>
                  <p className="font-bold text-slate-900 mt-0.5">{currentEmployee.emp_code}</p>
                </div>
                <div>
                  <p className="text-slate-400">วันที่เริ่มงาน</p>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {String(currentEmployee.hire_date || "-").slice(0, 10)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">ธนาคารรับเงินเดือน</p>
                  <p className="font-bold text-slate-900 mt-0.5">{currentEmployee.bank_name || "-"}</p>
                </div>
                <div>
                  <p className="text-slate-400">เลขที่บัญชี</p>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">
                    {currentEmployee.bank_account_no || "-"}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">ฐานเงินเดือนปัจจุบัน</p>
                  <p className="font-extrabold text-emerald-700 mt-0.5 tabular-nums">
                    {formatCurrency(currentEmployee.base_salary || 0)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">เลขประกันสังคม</p>
                  <p className="font-mono font-bold text-slate-900 mt-0.5">
                    {currentEmployee.sso_number || "-"}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveContact} className="lg:col-span-6 glass-card p-6 space-y-3">
              <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                <PhoneCall className="w-4 h-4 text-pink-500" /> แก้ไขข้อมูลติดต่อส่วนตัว & ชื่อเรียก
              </h3>
              <div>
                <label className="text-[11px] font-bold text-slate-600">
                  ชื่อเล่น / ชื่อเรียก (แสดงในระบบและแชต เช่น {currentEmployee.full_name} ({contactForm.nickname || "ชื่อเรียก"}))
                </label>
                <input
                  placeholder="ระบุชื่อเล่น / ชื่อเรียกของคุณ..."
                  value={contactForm.nickname}
                  onChange={(e) => setContactForm({ ...contactForm, nickname: e.target.value })}
                  className="mt-1 w-full bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200 font-bold text-indigo-700"
                />
              </div>
              <input
                placeholder="เบอร์โทรศัพท์"
                value={contactForm.phone}
                onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                className="w-full bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
              />
              <input
                placeholder="ที่อยู่ปัจจุบัน"
                value={contactForm.address}
                onChange={(e) => setContactForm({ ...contactForm, address: e.target.value })}
                className="w-full bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="ผู้ติดต่อฉุกเฉิน"
                  value={contactForm.emergencyContactName}
                  onChange={(e) =>
                    setContactForm({ ...contactForm, emergencyContactName: e.target.value })
                  }
                  className="bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
                />
                <input
                  placeholder="เบอร์โทรฉุกเฉิน"
                  value={contactForm.emergencyContactPhone}
                  onChange={(e) =>
                    setContactForm({ ...contactForm, emergencyContactPhone: e.target.value })
                  }
                  className="bg-white px-3.5 py-2.5 rounded-2xl border border-sky-200"
                />
              </div>
              <button
                type="submit"
                disabled={savingContact}
                className="w-full rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-3 font-extrabold shadow"
              >
                {savingContact ? "กำลังบันทึก..." : "บันทึกข้อมูลติดต่อ & ชื่อเรียก"}
              </button>
            </form>
          </div>

          {/* LINE Account Linking Card */}
          <div className="lg:col-span-2 glass-card p-5 sm:p-6 space-y-3 border border-[#06C755]/30 bg-gradient-to-br from-emerald-50/60 via-white to-teal-50/40">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#06C755] text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
                  <MessageCircle className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 text-sm sm:text-base">
                    เชื่อมต่อบัญชี LINE (ล็อกอินอัตโนมัติ & ยื่นลา/อนุมัติใน LINE)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    ผูกบัญชี LINE กับรหัสพนักงานเพื่อเข้าสู่ระบบด้วย LINE โดยไม่ต้องกรอก PIN และรับ-อนุมัติใบลาผ่านแชต LINE OA
                  </p>
                </div>
              </div>
              {lineUserId ? (
                <span className="rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 text-[11px] font-extrabold">
                  ✓ เชื่อมต่อแล้ว ({lineDisplayName || "LINE User"})
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 text-slate-600 px-3 py-1 text-[11px] font-bold">
                  ยังไม่เชื่อมต่อ LINE
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {lineUserId ? (
                <>
                  <p className="text-[11px] text-slate-500">
                    เชื่อมเมื่อ: {lineLinkedAt ? formatThaiDateTime(lineLinkedAt) : "-"}
                  </p>
                  <button
                    type="button"
                    disabled={lineLinking}
                    onClick={handleUnlinkLine}
                    className="inline-flex items-center gap-2 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-4 py-2 font-extrabold text-xs disabled:opacity-50 transition"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    ยกเลิกการเชื่อมต่อ LINE
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={lineLinking}
                  onClick={handleLinkLine}
                  className="inline-flex items-center gap-2 rounded-full bg-[#06C755] hover:brightness-105 text-white px-5 py-2.5 font-extrabold text-xs shadow-md shadow-emerald-500/20 disabled:opacity-50 active:scale-95 transition"
                >
                  <MessageCircle className="w-4 h-4" />
                  {lineLinking ? "กำลังเปิดหน้าเชื่อมต่อ..." : "เชื่อมต่อ LINE"}
                </button>
              )}
            </div>
          </div>

          {/* Passkey / Biometric Binding Card */}
          <div className="lg:col-span-2 glass-card p-5 sm:p-6 space-y-4 border border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 via-white to-sky-50/40">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
                  <Fingerprint className="w-6 h-6" />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 text-sm sm:text-base">
                    เข้าสู่ระบบ & ลงเวลาด้วยลายนิ้วมือ / Face ID (Passkey)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    ใช้เซ็นเซอร์สแกนนิ้วหรือ Face ID ของเครื่องโดยตรง ไม่เก็บรูปลายนิ้วมือ (เก็บเฉพาะกุญแจเข้ารหัส) และยังใช้ PIN 6 หลักได้ตามปกติ
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 text-[11px] font-extrabold">
                ผูกไว้ {passkeys.length} เครื่อง
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={passkeyDeviceName}
                onChange={(e) => setPasskeyDeviceName(e.target.value)}
                placeholder="ตั้งชื่ออุปกรณ์ เช่น iPhone ของฉัน, มือถือที่ทำงาน"
                className="flex-1 bg-white px-3.5 py-2.5 rounded-2xl border border-emerald-200 text-xs font-semibold text-slate-800"
              />
              <button
                type="button"
                disabled={passkeyLoading || !passkeySupported || currentEmployee.allow_fingerprint === false}
                onClick={handleRegisterPasskey}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-105 text-white px-5 py-2.5 font-extrabold text-xs shadow-md shadow-emerald-500/20 disabled:opacity-50 active:scale-95 transition shrink-0"
              >
                <Fingerprint className="w-4 h-4" />
                {passkeyLoading ? "กำลังเชื่อมต่อ..." : "เชื่อมต่อลายนิ้วมือ / Face ID เครื่องนี้"}
              </button>
            </div>

            {currentEmployee.allow_fingerprint === false && (
              <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-3 py-2 font-semibold">
                HR ยังไม่อนุญาตให้คุณลงทะเบียนลายนิ้วมือ กรุณาติดต่อฝ่ายบุคคลเพื่อเปิดสิทธิ์
              </p>
            )}

            {!passkeySupported && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2">
                เบราว์เซอร์นี้ยังไม่รองรับ WebAuthn / Passkey (แนะนำเปิดผ่าน Chrome, Safari หรือแอป PWA บน HTTPS)
              </p>
            )}

            {passkeys.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {passkeys.map((pk) => (
                  <div
                    key={pk.id}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-extrabold text-slate-900 truncate">{pk.device_name}</p>
                        <p className="text-[10px] text-slate-500 truncate">
                          ผูกเมื่อ {formatThaiDateTime(pk.created_at)}
                          {pk.last_used_at ? ` • ใช้ล่าสุด ${formatThaiDateTime(pk.last_used_at)}` : ""}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={passkeyLoading}
                      onClick={() => handleDeletePasskey(pk.id)}
                      className="rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 p-2 shrink-0 transition"
                      title="ยกเลิกการผูกเครื่องนี้"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                ยังไม่มีอุปกรณ์ที่ผูกสแกนนิ้วมือ — กดปุ่มด้านบนเพื่อเชื่อมต่อเครื่องนี้ได้เลย
              </p>
            )}
          </div>
        </motion.div>
      )}

      {/* TAB 8: PERSONAL NOTIFICATION SETTINGS */}
      {subTab === "notifications" && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5 text-xs"
        >
          <div className="glass-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm sm:text-base flex items-center gap-2">
                  <BellRing className="w-5 h-5 text-indigo-600" /> ตั้งค่าการแจ้งเตือนส่วนตัว ({currentEmployee.emp_code})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  การตั้งค่านี้บันทึกแยกเฉพาะบัญชีของคุณ รองรับเสียงแจ้งเตือนบนเบราว์เซอร์, เสียงไทย และ Web Push
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold border ${
                    audioUnlockedState
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {audioUnlockedState ? "🔊 เสียงบนเบราว์เซอร์พร้อมใช้งาน" : "🔇 รอกดทดสอบเพื่อเปิดเสียงบนเบราว์เซอร์"}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await testBrowserAlertSound(currentEmployee.id);
                    setAudioUnlockedState(isBrowserAudioUnlocked() || ok);
                    onNotify(
                      "ทดสอบเสียงแจ้งเตือนแล้ว 🔔",
                      ok
                        ? "ระบบส่งเสียงเตือนบนเบราว์เซอร์เรียบร้อย (หากไม่ได้ยิน กรุณาตรวจสอบระดับเสียงอุปกรณ์/แท็บ)"
                        : "เบราว์เซอร์บล็อกเสียง กรุณากดอนุญาตเสียงบนเว็บนี้",
                      ok ? "success" : "warning"
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-600 to-sky-600 hover:brightness-105 text-white px-4 py-2 font-extrabold shadow active:scale-95 transition"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>ทดสอบเสียงแจ้งเตือน</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-sky-100 bg-white/90 p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-extrabold text-slate-900">แจ้งเตือนแบบแอป (เปิด/ปิด Push)</p>
                  <p className="text-[11px] text-slate-500">
                    รับแจ้งเตือนแชต ใบลา อนุมัติ และสลิปเงินเดือนแม้ปิดหน้าเว็บ
                  </p>
                </div>
                <PushNotificationToggle employeeId={currentEmployee.id} onNotify={onNotify} variant="pill" />
              </div>

              <label className="rounded-2xl border border-sky-100 bg-white/90 p-4 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-extrabold text-slate-900">เสียงพูดแจ้งเตือนภาษาไทย (Thai Voice)</p>
                  <p className="text-[11px] text-slate-500">
                    อ่านออกเสียงเมื่อลงเวลาเข้า-ออก มีแจ้งเตือนใหม่ หรืออนุมัติเอกสาร
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={userPrefs.voiceAlert}
                  onChange={(e) => updateUserPref("voiceAlert", e.target.checked)}
                  className="w-5 h-5 accent-indigo-600"
                />
              </label>

              <label className="rounded-2xl border border-sky-100 bg-white/90 p-4 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-extrabold text-slate-900">เสียงแจ้งเตือนบนเบราว์เซอร์ (Notification Sound)</p>
                  <p className="text-[11px] text-slate-500">
                    เล่นเสียงกระดิ่งแจ้งเตือนเมื่อมีการแจ้งเตือนใหม่หรือทำรายการในเบราว์เซอร์
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={userPrefs.browserSound}
                  onChange={(e) => updateUserPref("browserSound", e.target.checked)}
                  className="w-5 h-5 accent-indigo-600"
                />
              </label>

              <label className="rounded-2xl border border-sky-100 bg-white/90 p-4 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-extrabold text-slate-900">เสียงแจ้งเตือนข้อความแชตใหม่</p>
                  <p className="text-[11px] text-slate-500">
                    แจ้งเตือนด้วยเสียงทันทีเมื่อมีข้อความใหม่จากหัวหน้างานหรือฝ่าย HR
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={userPrefs.chatSound}
                  onChange={(e) => updateUserPref("chatSound", e.target.checked)}
                  className="w-5 h-5 accent-indigo-600"
                />
              </label>

              <label className="rounded-2xl border border-sky-100 bg-white/90 p-4 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-extrabold text-slate-900">แสดง Popup แจ้งเตือนอัตโนมัติ</p>
                  <p className="text-[11px] text-slate-500">
                    แสดงป๊อปอัปสรุปผลการทำรายการและประกาศสำคัญบนหน้าจอ
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={userPrefs.popupAlert}
                  onChange={(e) => updateUserPref("popupAlert", e.target.checked)}
                  className="w-5 h-5 accent-indigo-600"
                />
              </label>

              <label className="rounded-2xl border border-sky-100 bg-white/90 p-4 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-extrabold text-slate-900">แจ้งเตือน Desktop เมื่อพับหน้าจอ</p>
                  <p className="text-[11px] text-slate-500">
                    แสดงแบนเนอร์แจ้งเตือนของระบบปฏิบัติการเมื่อเปิดแท็บอื่นอยู่
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={userPrefs.desktopToast}
                  onChange={(e) => updateUserPref("desktopToast", e.target.checked)}
                  className="w-5 h-5 accent-indigo-600"
                />
              </label>
            </div>
          </div>
        </motion.div>
      )}

      {/* FULL RESUME & HR DATA AUDIT MODAL */}
      <ModalPortal>
        <AnimatePresence>
          {resumeModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-sky-950/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
              onClick={() => setResumeModalOpen(false)}
            >
              <motion.div
                initial={{ scale: 0.94, y: 16, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.94, y: 16, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 26 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-[2.25rem] max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl border-4 border-white text-xs"
              >
              <div className="bg-gradient-to-r from-sky-400 via-cyan-500 to-indigo-500 p-6 text-white flex items-center justify-between">
                <div className="flex items-center gap-3.5">
                  <EmployeeAvatar employee={currentEmployee} size="lg" />
                  <div>
                    <span className="text-[10px] font-extrabold uppercase bg-white/20 px-2.5 py-0.5 rounded-full">
                      Resume & Master HR Record Audit
                    </span>
                    <h3 className="text-xl font-black mt-1 leading-tight">
                      <EmployeeNameDisplay employee={currentEmployee} />
                    </h3>
                    <p className="text-white/90">
                      {currentEmployee.position || "-"} • {currentEmployee.department_name || "-"} •{" "}
                      {currentEmployee.emp_code}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setResumeModalOpen(false)}
                  className="p-2 rounded-full bg-white/20 hover:bg-white/30 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {masterProfileFields.map((field) => {
                    const isEmpty = !String(field.value || "").trim();
                    return (
                      <div
                        key={field.label}
                        className={`rounded-2xl border p-3 ${
                          isEmpty
                            ? "border-amber-300 bg-amber-50/70"
                            : "border-sky-100 bg-sky-50/40"
                        }`}
                      >
                        <p className="text-[10px] font-bold text-slate-400">{field.label}</p>
                        <p
                          className={`font-bold mt-0.5 ${
                            isEmpty ? "text-amber-800" : "text-slate-900"
                          }`}
                        >
                          {isEmpty ? "ยังไม่ได้กรอกในระบบ" : String(field.value)}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={handleReportProfileAuditToHr}
                  className="rounded-3xl border border-sky-200 bg-sky-50/60 p-4 space-y-2.5"
                >
                  <p className="font-extrabold text-sky-950 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-sky-600" />
                    พบข้อมูลที่ HR กรอกผิด หรือยังมีช่องที่ยังไม่ได้กรอก? แจ้ง HR ให้แก้ไข/เติมข้อมูลทันที
                  </p>
                  <textarea
                    rows={2}
                    required
                    placeholder="เช่น ชื่อตำแหน่งหรือเลขบัญชีธนาคารยังไม่ถูกต้อง หรือขอให้เพิ่มวุฒิการศึกษา..."
                    value={hrFixNote}
                    onChange={(e) => setHrFixNote(e.target.value)}
                    className="w-full bg-white px-3.5 py-2 rounded-2xl border border-sky-200"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="rounded-full bg-white border border-slate-300 text-slate-800 px-4 py-2 font-bold"
                    >
                      <Printer className="w-3.5 h-3.5 inline mr-1" /> พิมพ์ Resume
                    </button>
                    <button
                      type="submit"
                      disabled={sendingFixRequest}
                      className="rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white px-5 py-2 font-extrabold shadow"
                    >
                      <Send className="w-3.5 h-3.5 inline mr-1" />
                      {sendingFixRequest ? "กำลังส่ง..." : "แจ้ง HR แก้ไข / เติมข้อมูล"}
                    </button>
                  </div>
                </form>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </ModalPortal>

      {/* Portfolio Fullscreen Image Preview */}
      <ModalPortal>
        <AnimatePresence>
          {previewPortImage && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[130] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setPreviewPortImage(null)}
            >
              <motion.img
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.92, opacity: 0 }}
                transition={{ type: "spring", stiffness: 340, damping: 26 }}
                src={previewPortImage}
                alt="Portfolio Full"
                className="max-h-[85vh] max-w-full rounded-3xl shadow-2xl border-2 border-white/20"
                onClick={(e) => e.stopPropagation()}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>

      {/* Printable Payslip Modal */}
      {selectedSlip && (
        <PrintableDocumentModal
          open={Boolean(selectedSlip)}
          onClose={() => setSelectedSlip(null)}
          docType="payslip"
          employee={currentEmployee}
          payrollRecord={selectedSlip}
        />
      )}

      {/* Printable Certificate Modal */}
      <ModalPortal>
        <AnimatePresence>
          {selectedCert && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-sky-950/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
              onClick={() => setSelectedCert(null)}
            >
              <motion.div
                initial={{ scale: 0.94, y: 16, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.94, y: 16, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 26 }}
                className="bg-white rounded-[2.25rem] max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 sm:p-8 shadow-2xl border-4 border-white space-y-5"
                onClick={(e) => e.stopPropagation()}
              >
              <div className="flex items-center justify-between border-b pb-4">
                <div>
                  <p className="text-xs font-mono text-sky-600 font-bold">
                    เลขที่เอกสาร: {String(selectedCert.doc_number)}
                  </p>
                  <h3 className="text-xl font-extrabold text-slate-900">{String(selectedCert.title)}</h3>
                </div>
                <button
                  onClick={() => setSelectedCert(null)}
                  className="p-2 rounded-full bg-slate-100 hover:bg-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="font-formal-doc text-sm text-slate-700 leading-relaxed space-y-3">
                <p>
                  หนังสือฉบับนี้ขอรับรองว่า <strong>{currentEmployee.full_name}</strong> (รหัสพนักงาน{" "}
                  <strong>{currentEmployee.emp_code}</strong>) ปฏิบัติงานในตำแหน่ง{" "}
                  <strong>{currentEmployee.position || "-"}</strong> สังกัดแผนก{" "}
                  <strong>{currentEmployee.department_name || "-"}</strong> ตั้งแต่วันที่{" "}
                  <strong>{String(currentEmployee.hire_date || "-").slice(0, 10)}</strong> จนถึงปัจจุบัน
                </p>

                {String(selectedCert.doc_type) === "salary_cert" && (
                  <p className="bg-sky-50/70 p-4 rounded-2xl border border-sky-200">
                    โดยมีอัตราเงินเดือนฐาน{" "}
                    <strong>{formatCurrency(currentEmployee.base_salary || 0)}</strong> และค่าตำแหน่ง/เบี้ยประจำ{" "}
                    <strong>{formatCurrency(currentEmployee.position_allowance || 0)}</strong> รวมรายได้ประจำต่อเดือน{" "}
                    <strong className="text-sky-700">
                      {formatCurrency(
                        Number(currentEmployee.base_salary || 0) +
                          Number(currentEmployee.position_allowance || 0)
                      )}
                    </strong>
                  </p>
                )}

                <p>
                  ออกให้เพื่อใช้สำหรับ:{" "}
                  <strong>{String(selectedCert.purpose || "ติดต่อธุรกรรมตามความประสงค์")}</strong>
                </p>
              </div>

              <div className="border-t pt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                <div>
                  <p>ผู้อนุมัติ: {String(selectedCert.issued_by || "ฝ่ายทรัพยากรบุคคล (HR)")}</p>
                  <p>
                    วันที่ออกเอกสาร:{" "}
                    {selectedCert.issued_at ? formatThaiDateTime(String(selectedCert.issued_at)) : "-"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 font-bold shadow"
                >
                  <Printer className="w-4 h-4 inline mr-1.5" /> พิมพ์ / บันทึก PDF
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