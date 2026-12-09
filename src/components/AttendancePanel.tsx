"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Camera,
  MapPin,
  Clock,
  Smartphone,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Image as ImageIcon,
  X,
  Lock,
  ScanFace,
  History,
  FileWarning,
  CheckSquare,
  Navigation,
  Fingerprint,
} from "lucide-react";
import { startAuthentication } from "@simplewebauthn/browser";
import {
  AttendanceLog,
  Company,
  Employee,
  EmployeeLocation,
  GeofenceLocation,
  Holiday,
  OvertimeRequest,
  Shift,
} from "@/types/hr";
import { captureStampedPhoto, getOrCreateDeviceInfo } from "@/lib/client-utils";
import { formatThaiDateTime, haversineDistanceMeters } from "@/lib/utils";
import { speakThai } from "@/lib/thai-voice";
import { registerEmployeeFace, verifyEmployeeFace, FaceVerifyResult } from "@/lib/face-recognition";
import { getBangkokNowParts, isAfterShiftEnd, parseOffDayIndices } from "@/lib/work-schedule";

type ClockActionType = "check_in" | "break_out" | "break_in" | "check_out";

interface NextActionOption {
  actionType: ClockActionType;
  label: string;
  desc: string;
  iconKey: string;
  badgeBg: string;
  isOt?: boolean;
  requiresSkipReason?: boolean;
  requiresOtReason?: boolean;
}

interface Props {
  currentEmployee: Employee;
  companies?: Company[];
  shifts?: Shift[];
  holidays?: Holiday[];
  locations: GeofenceLocation[];
  employeeLocations: EmployeeLocation[];
  attendanceLogs: AttendanceLog[];
  overtimeRequests?: OvertimeRequest[];
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  onRefresh: () => Promise<void>;
  onOpenProfile?: () => void;
}

function FlipDigitBox({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col items-center">
      <div className="digital-clock-box relative font-black text-xl sm:text-4xl w-11 sm:w-20 h-11 sm:h-20 rounded-xl sm:rounded-2xl flex items-center justify-center tabular-nums overflow-hidden">
        <div className="absolute inset-x-0 top-1/2 h-[1px] bg-cyan-400/25 z-10" />
        <span className="digital-clock-digit relative z-0">{value}</span>
      </div>
      <span className="text-[9px] sm:text-xs font-extrabold text-white/95 mt-0.5 sm:mt-1.5 drop-shadow-sm">
        {label}
      </span>
    </div>
  );
}

function HeroLiveClock() {
  const [tick, setTick] = useState<Date | null>(null);
  useEffect(() => {
    setTick(new Date());
    const timer = setInterval(() => setTick(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const hh = tick ? String(tick.getHours()).padStart(2, "0") : "--";
  const mm = tick ? String(tick.getMinutes()).padStart(2, "0") : "--";
  const ss = tick ? String(tick.getSeconds()).padStart(2, "0") : "--";
  const dateText = tick
    ? tick.toLocaleDateString("th-TH", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";

  return (
    <>
      <div className="flex items-center gap-1.5 sm:gap-3">
        <FlipDigitBox value={hh} label="ชั่วโมง" />
        <span className="text-lg sm:text-3xl font-black text-cyan-200 pb-3.5 sm:pb-5 animate-pulse">:</span>
        <FlipDigitBox value={mm} label="นาที" />
        <span className="text-lg sm:text-3xl font-black text-cyan-200 pb-3.5 sm:pb-5 animate-pulse">:</span>
        <FlipDigitBox value={ss} label="วินาที" />
      </div>
      <p className="text-white/95 text-[11px] sm:text-sm font-extrabold drop-shadow-sm text-center md:text-left min-h-[1.25rem]">
        {dateText}
      </p>
    </>
  );
}

function CutePinSticker({ inside }: { inside: boolean | null }) {
  const fill = inside === true ? "#10B981" : inside === false ? "#F43F5E" : "#06B6D4";
  return (
    <svg viewBox="0 0 64 64" className="w-12 h-12 drop-shadow-md" fill="none">
      <path
        d="M32 6C19.8 6 10 15.8 10 28C10 43.5 32 58 32 58C32 58 54 43.5 54 28C54 15.8 44.2 6 32 6Z"
        fill={fill}
        stroke="#FFFFFF"
        strokeWidth="4"
      />
      <circle cx="32" cy="27" r="11" fill="#FFFFFF" />
      <g className="animate-blink" style={{ transformOrigin: "32px 26px" }}>
        <circle cx="28.5" cy="25.5" r="2" fill="#0F172A" />
        <circle cx="35.5" cy="25.5" r="2" fill="#0F172A" />
      </g>
      <path d="M29 30 Q32 33 35 30" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
      <circle cx="25.5" cy="28" r="2.2" fill="#FDA4AF" opacity="0.9" />
      <circle cx="38.5" cy="28" r="2.2" fill="#FDA4AF" opacity="0.9" />
    </svg>
  );
}

function KawaiiSessionIcon({ label, active }: { label: string; active: boolean }) {
  const anim = active ? "animate-anime-bob" : "";
  switch (label) {
    case "เช้า":
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${anim}`} fill="none">
          <circle cx="24" cy="26" r="13" fill="#FDE047" stroke="#0E7490" strokeWidth="2.6" />
          <path d="M24 6 V10 M11 13 L14 16 M37 13 L34 16" stroke="#F59E0B" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M8 34 Q16 28 24 33 T40 34 V40 H8 Z" fill="#FFFFFF" stroke="#0E7490" strokeWidth="2.4" strokeLinejoin="round" />
          <circle cx="20" cy="24" r="1.7" fill="#0F172A" />
          <circle cx="28" cy="24" r="1.7" fill="#0F172A" />
          <circle cx="17" cy="27" r="2" fill="#FDA4AF" />
          <circle cx="31" cy="27" r="2" fill="#FDA4AF" />
          <path d="M22 27.5 Q24 29.5 26 27.5" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "พักเบรก":
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${anim}`} fill="none">
          <path d="M18 11 Q16 8 19 6 M26 11 Q24 8 27 6" stroke="#94A3B8" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="10" y="16" width="22" height="22" rx="6" fill="#FFFBEB" stroke="#0E7490" strokeWidth="2.6" />
          <path d="M32 20 C38 20 38 31 32 31" stroke="#0E7490" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="17" cy="26" r="1.7" fill="#0F172A" />
          <circle cx="25" cy="26" r="1.7" fill="#0F172A" />
          <circle cx="14.5" cy="29" r="2" fill="#FDA4AF" />
          <circle cx="27.5" cy="29" r="2" fill="#FDA4AF" />
          <path d="M19.5 29.5 Q21 31.5 22.5 29.5" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "กลางวัน":
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${anim}`} fill="none">
          <circle cx="24" cy="24" r="12" fill="#FACC15" stroke="#0E7490" strokeWidth="2.6" />
          <path d="M24 5 V9 M24 39 V43 M5 24 H9 M39 24 H43 M10.5 10.5 L13.5 13.5 M34.5 34.5 L37.5 37.5 M37.5 10.5 L34.5 13.5 M13.5 34.5 L10.5 37.5" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="20" cy="23" r="1.7" fill="#0F172A" />
          <circle cx="28" cy="23" r="1.7" fill="#0F172A" />
          <circle cx="17" cy="26" r="2" fill="#FDA4AF" />
          <circle cx="31" cy="26" r="2" fill="#FDA4AF" />
          <path d="M22 26.5 Q24 28.5 26 26.5" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "เย็น":
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${anim}`} fill="none">
          <circle cx="24" cy="25" r="13" fill="#FB923C" stroke="#0E7490" strokeWidth="2.6" />
          <path d="M7 33 Q17 29 24 33 T41 33 V39 H7 Z" fill="#FBCFE8" stroke="#0E7490" strokeWidth="2.4" strokeLinejoin="round" />
          <circle cx="20" cy="23" r="1.7" fill="#0F172A" />
          <circle cx="28" cy="23" r="1.7" fill="#0F172A" />
          <circle cx="17" cy="26" r="2" fill="#FDA4AF" />
          <circle cx="31" cy="26" r="2" fill="#FDA4AF" />
          <path d="M22 26.5 Q24 28.5 26 26.5" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "กะดึก":
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${anim}`} fill="none">
          <path d="M30 10 C19 11 12 20 13 30 C14 38 22 42 32 39 C25 37 22 31 22.5 24 C23 17 26 12 30 10 Z" fill="#FEF08A" stroke="#0E7490" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M17.5 26 Q19.5 28 21.5 26" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
          <circle cx="16.5" cy="29" r="1.8" fill="#FDA4AF" />
          <path d="M35 14 L36.5 10 L38 14 L42 15.5 L38 17 L36.5 21 L35 17 L31 15.5 Z" fill="#818CF8" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 48 48" className={`w-8 h-8 ${anim}`} fill="none">
          <path d="M8 23 L24 10 L40 23" stroke="#0E7490" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 21 V38 H36 V21 L24 11 Z" fill="#A7F3D0" stroke="#0E7490" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="20" cy="27" r="1.7" fill="#0F172A" />
          <circle cx="28" cy="27" r="1.7" fill="#0F172A" />
          <circle cx="17" cy="30" r="2" fill="#FDA4AF" />
          <circle cx="31" cy="30" r="2" fill="#FDA4AF" />
          <path d="M22 30.5 Q24 32.5 26 30.5" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
  }
}

function AnimeWorkerCharacter({ status }: { status: "idle" | "working" | "done" }) {
  const speech =
    status === "working"
      ? "กำลังปั่นงานอยู่จ้า~ 💻"
      : status === "done"
      ? "เลิกงานแล้ว กลับบ้านกัน! 🏠"
      : "พร้อมลุยงานวันนี้แล้ว! ✨";

  return (
    <div className="relative flex flex-col items-center select-none shrink-0">
      <div className="mb-1 sm:mb-1.5 rounded-full bg-white/95 text-slate-800 px-2 sm:px-3 py-0.5 sm:py-1 text-[9px] sm:text-[11px] font-extrabold shadow-md border border-pink-100 whitespace-nowrap animate-anime-float">
        {speech}
      </div>

      <svg viewBox="0 0 120 110" className="w-16 h-16 sm:w-28 sm:h-28 drop-shadow-md overflow-visible" aria-label="Anime Worker">
        <ellipse cx="60" cy="98" rx="36" ry="8" fill="rgba(15,23,42,0.16)" />
        <path d="M32 44 C30 22, 90 22, 88 44 L92 66 C82 72, 38 72, 28 66 Z" fill="#475569" />
        <path d="M38 68 C38 60, 82 60, 82 68 L86 95 L34 95 Z" fill="#FFFFFF" stroke="#334155" strokeWidth="2.2" />
        <path d="M56 66 L64 66 L62 82 L60 85 L58 82 Z" fill="#F43F5E" />

        <g className={status === "working" ? "animate-anime-bob-fast" : "animate-anime-bob"}>
          <circle cx="60" cy="44" r="22" fill="#FFE4D6" stroke="#334155" strokeWidth="2.2" />
          <path d="M37 42 C38 22, 82 22, 83 42 C76 35, 70 36, 66 41 C62 34, 54 34, 50 41 C45 36, 41 37, 37 42 Z" fill="#475569" />
          <ellipse cx="47" cy="49" rx="3.5" ry="2" fill="#FDA4AF" opacity="0.85" />
          <ellipse cx="73" cy="49" rx="3.5" ry="2" fill="#FDA4AF" opacity="0.85" />
          {status === "done" ? (
            <>
              <path d="M47 45 Q51 40 55 45" fill="none" stroke="#1E293B" strokeWidth="2.3" strokeLinecap="round" />
              <path d="M65 45 Q69 40 73 45" fill="none" stroke="#1E293B" strokeWidth="2.3" strokeLinecap="round" />
            </>
          ) : (
            <>
              <circle cx="51" cy="45" r="3" fill="#1E293B" />
              <circle cx="50" cy="44" r="1" fill="#FFFFFF" />
              <circle cx="69" cy="45" r="3" fill="#1E293B" />
              <circle cx="68" cy="44" r="1" fill="#FFFFFF" />
            </>
          )}
          {status === "done" ? (
            <path d="M55 52 Q60 58 65 52 Z" fill="#FB7185" stroke="#1E293B" strokeWidth="1.5" />
          ) : (
            <path d="M56 52 Q60 56 64 52" fill="none" stroke="#1E293B" strokeWidth="2" strokeLinecap="round" />
          )}
        </g>

        {status === "idle" && (
          <>
            <g className="animate-anime-wave" style={{ transformOrigin: "34px 72px" }}>
              <path d="M36 74 Q22 60 25 48" fill="none" stroke="#FFE4D6" strokeWidth="7" strokeLinecap="round" />
              <circle cx="25" cy="46" r="5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
            </g>
            <g transform="translate(76, 70)">
              <rect x="0" y="6" width="14" height="16" rx="3" fill="#FDE68A" stroke="#334155" strokeWidth="1.8" />
              <path d="M14 10 C19 10, 19 18, 14 18" fill="none" stroke="#334155" strokeWidth="1.8" />
              <path d="M5 3 Q7 -2 5 -5 M10 3 Q12 -2 10 -5" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" className="animate-pulse" />
            </g>
          </>
        )}

        {status === "working" && (
          <>
            <circle cx="46" cy="84" r="4.5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" className="animate-anime-type-l" />
            <circle cx="74" cy="84" r="4.5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" className="animate-anime-type-r" />
            <rect x="34" y="84" width="52" height="16" rx="4" fill="#38BDF8" stroke="#0F172A" strokeWidth="2" />
            <circle cx="60" cy="92" r="2.5" fill="#FFFFFF" />
          </>
        )}

        {status === "done" && (
          <g className="animate-anime-cheer">
            <path d="M36 72 Q22 56 26 42" fill="none" stroke="#FFE4D6" strokeWidth="7" strokeLinecap="round" />
            <circle cx="26" cy="41" r="5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
            <path d="M84 72 Q98 56 94 42" fill="none" stroke="#FFE4D6" strokeWidth="7" strokeLinecap="round" />
            <circle cx="94" cy="41" r="5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
          </g>
        )}
      </svg>
    </div>
  );
}

export function AttendancePanel({
  currentEmployee,
  companies = [],
  shifts = [],
  holidays = [],
  locations,
  employeeLocations,
  attendanceLogs,
  overtimeRequests = [],
  onNotify,
  onRefresh,
  onOpenProfile,
}: Props) {
  const [now, setNow] = useState<Date | null>(null);
  const [mounted, setMounted] = useState(false);
  const [sessionLabel, setSessionLabel] = useState<string>("กะปกติ");
  const [notes, setNotes] = useState<string>("");
  const [biometricVerified, setBiometricVerified] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [verifyTab, setVerifyTab] = useState<"photo" | "biometric">("photo");

  const handleBiometricVerify = async () => {
    if (currentEmployee.allow_fingerprint === false) {
      onNotify(
        "ไม่ได้รับอนุญาต",
        "HR ยังไม่ได้เปิดสิทธิ์ให้คุณลงทะเบียน/สแกนลายนิ้วมือ กรุณาติดต่อฝ่ายบุคคล",
        "warning"
      );
      return;
    }
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      onNotify("ไม่รองรับ", "อุปกรณ์นี้ไม่รองรับการสแกนนิ้ว / Face ID", "warning");
      return;
    }
    setBiometricLoading(true);
    try {
      const optRes = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "auth_options",
          employeeId: currentEmployee.id,
        }),
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.ok) {
        onNotify(
          "ยังไม่ได้ผูกสแกนนิ้ว",
          "กรุณาลงทะเบียนลายนิ้วมือที่หน้าบัญชีโปรไฟล์ก่อนใช้งาน",
          "warning"
        );
        onOpenProfile?.();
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
          expectedEmployeeId: currentEmployee.id,
          mode: "attendance",
        }),
      });
      const verifyData = await verifyRes.json();
      if (verifyRes.ok && verifyData.ok && verifyData.verified) {
        setBiometricVerified(true);
        onNotify("ยืนยันตัวตนสำเร็จ", "ยืนยันลายนิ้วมือ / Face ID สำหรับการลงเวลาเรียบร้อย", "success");
      } else {
        onNotify("ยืนยันไม่ผ่าน", verifyData.error || "ลายนิ้วมือไม่ถูกต้อง", "error");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "ยกเลิกการสแกน";
      if (!msg.toLowerCase().includes("abort") && !msg.toLowerCase().includes("cancel")) {
        onNotify("สแกนไม่สำเร็จ", msg, "warning");
      }
    } finally {
      setBiometricLoading(false);
    }
  };

  const [pendingAction, setPendingAction] = useState<NextActionOption | null>(null);
  const [skipBreakReason, setSkipBreakReason] = useState<string>("");
  const [otReason, setOtReason] = useState<string>("");
  const [isWfhMode, setIsWfhMode] = useState<boolean>(false);

  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsUpdatedAt, setGpsUpdatedAt] = useState<string | null>(null);
  const [realtimeWatch, setRealtimeWatch] = useState(true);

  const [clockModalOpen, setClockModalOpen] = useState(false);
  const [gpsAlertModal, setGpsAlertModal] = useState<{
    open: boolean;
    reasonTitle: string;
    explanation: string;
  }>({ open: false, reasonTitle: "", explanation: "" });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [capturedPhoto, setCapturedPhoto] = useState<{ dataUrl: string; hash: string } | null>(null);
  const [faceResult, setFaceResult] = useState<FaceVerifyResult | null>(null);

  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [previewLog, setPreviewLog] = useState<AttendanceLog | null>(null);

  const [pendingWarning, setPendingWarning] = useState<Record<string, unknown> | null>(null);
  const [ackNote, setAckNote] = useState("รับทราบและจะปฏิบัติตามระเบียบบริษัทอย่างเคร่งครัด");
  const [acknowledging, setAcknowledging] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const deviceInfo = useMemo(() => getOrCreateDeviceInfo(), []);

  useEffect(() => {
    setMounted(true);
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const checkEmployeeWarnings = useCallback(async () => {
    try {
      const res = await fetch(`/api/compliance?employeeId=${currentEmployee.id}`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.warningNotices)) {
        const unacked = data.warningNotices.find(
          (w: Record<string, unknown>) => String(w.status) === "pending_ack"
        );
        if (unacked) {
          setPendingWarning(unacked);
          speakThai("แจ้งเตือน มีเอกสารใบเตือนทางการจากฝ่ายบุคคล กรุณาตรวจสอบและกดรับทราบค่ะ", "warning");
        }
      }
    } catch {
      // ignore
    }
  }, [currentEmployee.id]);

  useEffect(() => {
    checkEmployeeWarnings();
  }, [checkEmployeeWarnings]);

  useEffect(() => {
    if (!realtimeWatch || typeof navigator === "undefined" || !navigator.geolocation) return;
    setGpsLoading(true);
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        });
        setGpsError(null);
        setGpsLoading(false);
        setGpsUpdatedAt(new Date().toLocaleTimeString("th-TH"));
      },
      (err) => {
        setGpsError(err.message || "ไม่สามารถดึงพิกัด GPS อัตโนมัติได้");
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [realtimeWatch]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const currentShift = useMemo(
    () => shifts.find((s) => Number(s.id) === Number(currentEmployee.shift_id)) || null,
    [shifts, currentEmployee.shift_id]
  );

  // Default to "both" (GPS + Photo) if verification_mode is empty or "inherit"
  const rawEmp = currentEmployee as unknown as Record<string, unknown>;
  const rawMode = String(currentEmployee.verification_mode || "").trim();
  const effectiveVerification =
    !rawMode || rawMode === "inherit"
      ? String(rawEmp.dept_verification_mode || "both")
      : rawMode;

  const hasDualChoice = effectiveVerification === "photo_or_biometric_gps";
  const biometricAllowed =
    effectiveVerification === "biometric" ||
    effectiveVerification === "biometric_gps" ||
    hasDualChoice;
  const requirePhoto =
    effectiveVerification === "both" ||
    effectiveVerification === "photo" ||
    (hasDualChoice && verifyTab === "photo");
  const requireBiometric =
    effectiveVerification === "biometric" ||
    effectiveVerification === "biometric_gps" ||
    (hasDualChoice && verifyTab === "biometric");

  const { allowedLocations, isIndividuallyLocked } = useMemo(() => {
    const activeLocs = locations.filter((l) => l.is_active);
    const personalLocIds = new Set(
      employeeLocations
        .filter((el) => el.employee_id !== null && Number(el.employee_id) === Number(currentEmployee.id))
        .map((el) => Number(el.location_id))
    );
    if (personalLocIds.size > 0) {
      return {
        allowedLocations: activeLocs.filter((l) => personalLocIds.has(Number(l.id))),
        isIndividuallyLocked: true,
      };
    }
    const deptLocIds = new Set(
      employeeLocations
        .filter(
          (el) =>
            el.employee_id === null &&
            el.department_id !== null &&
            currentEmployee.department_id !== null &&
            Number(el.department_id) === Number(currentEmployee.department_id)
        )
        .map((el) => Number(el.location_id))
    );
    return {
      allowedLocations: activeLocs.filter((l) => deptLocIds.has(Number(l.id))),
      isIndividuallyLocked: false,
    };
  }, [locations, employeeLocations, currentEmployee]);

  const locationDistances = useMemo(() => {
    if (!coords) return [];
    return allowedLocations.map((loc) => {
      const dist = haversineDistanceMeters(
        Number(coords.lat),
        Number(coords.lng),
        Number(loc.latitude),
        Number(loc.longitude)
      );
      const radius = Number(loc.radius_meters || 0);
      return {
        ...loc,
        latitude: Number(loc.latitude),
        longitude: Number(loc.longitude),
        radius_meters: radius,
        distance: dist,
        inside: dist <= radius,
      };
    });
  }, [coords, allowedLocations]);

  const insideAnyLocation = locationDistances.some((l) => l.inside);
  const nearestLocation = useMemo(() => {
    if (locationDistances.length === 0) return null;
    return [...locationDistances].sort((a, b) => a.distance - b.distance)[0];
  }, [locationDistances]);

  const startCameraAuto = useCallback(async () => {
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 150);
    } catch {
      // Fallback to Demo scan inside modal if webcam unavailable
    }
  }, [stopCamera]);

  const openVerificationModalWithAutoCamera = useCallback(
    async (targetSession: string) => {
      setSessionLabel(targetSession);
      setBiometricVerified(false);
      setClockModalOpen(true);
      const shouldStartCam =
        effectiveVerification === "both" ||
        effectiveVerification === "photo" ||
        (effectiveVerification === "photo_or_biometric_gps" && verifyTab === "photo");
      if (shouldStartCam && !capturedPhoto) {
        await startCameraAuto();
      } else {
        stopCamera();
      }
    },
    [effectiveVerification, verifyTab, capturedPhoto, startCameraAuto, stopCamera]
  );

  const handleSelectActionAndProceed = async (option: NextActionOption) => {
    setPendingAction(option);
    setSkipBreakReason("");
    setOtReason("");
    const targetSession = option.isOt ? "OT / กะเพิ่ม" : isWfhMode ? "WFH" : option.label;
    setSessionLabel(targetSession);

    const needsGpsCheck =
      !isWfhMode &&
      (effectiveVerification === "both" ||
        effectiveVerification === "gps" ||
        effectiveVerification === "biometric_gps" ||
        effectiveVerification === "photo_or_biometric_gps");

    if (needsGpsCheck) {
      if (allowedLocations.length === 0) {
        speakThai("บัญชีของคุณยังไม่ได้รับสิทธิ์จุดลงเวลา กรุณาติดต่อฝ่ายบุคคลค่ะ", "warning");
        setGpsAlertModal({
          open: true,
          reasonTitle: "ยังไม่ได้กำหนดสิทธิ์จุดลงเวลา",
          explanation:
            "บัญชีพนักงานหรือแผนกของคุณยังไม่ได้รับการผูกพิกัดจุดลงเวลาในระบบ กรุณาแจ้ง Admin หรือฝ่ายบุคคล (HR) ให้กำหนดจุดลงเวลาให้ก่อน หรือเปิดโหมด WFH หากได้รับอนุญาต",
        });
        return;
      }

      if (!coords) {
        speakThai("กำลังค้นหาพิกัด GPS กรุณารอสักครู่แล้วกดอีกครั้งค่ะ", "warning");
        setGpsAlertModal({
          open: true,
          reasonTitle: "ยังไม่ได้รับสัญญาณพิกัด GPS",
          explanation:
            "เบราว์เซอร์ยังดึงตำแหน่งปัจจุบันของคุณไม่สำเร็จ กรุณาตรวจสอบว่าได้เปิด GPS บนมือถือและอนุญาตสิทธิ์เข้าถึงตำแหน่ง แล้วกดรีเฟรชพิกัดด้านล่าง",
        });
        return;
      }

      if (!insideAnyLocation) {
        const distMsg = nearestLocation
          ? `จุดที่ได้รับอนุญาตที่ใกล้คุณที่สุดคือ "${nearestLocation.name}" ซึ่งอยู่ห่างจากตำแหน่งปัจจุบัน ${nearestLocation.distance.toLocaleString()} เมตร (กำหนดรัศมีอนุญาตไว้ไม่เกิน ${nearestLocation.radius_meters.toLocaleString()} เมตร)`
          : "พิกัดปัจจุบันของคุณไม่อยู่ในรัศมีของจุดลงเวลาที่ได้รับอนุญาต";

        speakThai("คุณอยู่นอกพื้นที่อนุญาต ไม่สามารถเปิดกล้องลงเวลาได้ค่ะ", "warning");
        setGpsAlertModal({
          open: true,
          reasonTitle: "อยู่นอกพื้นที่อนุญาต (Out of Geofence)",
          explanation: `${distMsg}\n\nพิกัดปัจจุบันของคุณ: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(
            6
          )} (±${coords.accuracy ?? 0} ม.) — กรุณาขยับเข้าใกล้พื้นที่ปฏิบัติงานแล้วกดรีเฟรชพิกัด หรือเปิดโหมด WFH หากทำงานนอกสถานที่`,
        });
        return;
      }
    }

    await openVerificationModalWithAutoCamera(targetSession);
  };

  const recheckGpsAndProceed = () => {
    setGpsLoading(true);
    setGpsError(null);
    if (!navigator.geolocation) {
      setGpsError("เบราว์เซอร์ไม่รองรับ GPS");
      setGpsLoading(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextCoords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        };
        setCoords(nextCoords);
        setGpsUpdatedAt(new Date().toLocaleTimeString("th-TH"));
        setGpsLoading(false);

        const isNowInside = allowedLocations.some((loc) => {
          const d = haversineDistanceMeters(
            nextCoords.lat,
            nextCoords.lng,
            Number(loc.latitude),
            Number(loc.longitude)
          );
          return d <= Number(loc.radius_meters || 0);
        });

        if (isNowInside) {
          setGpsAlertModal({ open: false, reasonTitle: "", explanation: "" });
          speakThai("ตรวจพบพิกัดอยู่ในพื้นที่อนุญาตแล้ว เปิดกล้องลงเวลาค่ะ", "success");
          if (gpsAlertModal.open) {
            await openVerificationModalWithAutoCamera(sessionLabel);
          } else {
            onNotify("อัปเดตพิกัด GPS สำเร็จ ✓", "พิกัดปัจจุบันของคุณอยู่ในพื้นที่อนุญาตแล้ว", "success");
          }
        } else {
          onNotify("พิกัดอัปเดตแล้ว แต่ยังอยู่นอกรัศมี", "กรุณาตรวจสอบระยะห่างจากจุดลงเวลาอีกครั้ง", "warning");
        }
      },
      (err) => {
        setGpsError(err.message || "ไม่สามารถดึงพิกัดได้");
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
    );
  };

  const handleCaptureWithFaceCheck = async () => {
    if (!videoRef.current || !cameraActive) return;
    const shot = await captureStampedPhoto(videoRef.current, coords, currentEmployee.emp_code);
    const faceCheck = await verifyEmployeeFace(currentEmployee.id, shot.dataUrl);
    setFaceResult(faceCheck);
    setCapturedPhoto(shot);
    stopCamera();

    if (faceCheck.matched) {
      speakThai("สแกนใบหน้าสำเร็จ กดปุ่มลงเวลาด้านล่างได้เลยค่ะ", "success");
    } else {
      speakThai("ใบหน้าไม่ตรงกับเจ้าของบัญชี กรุณาถ่ายใหม่อีกครั้งค่ะ", "warning");
    }
  };

  const handleGenerateLiveBadgePhoto = async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 420;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 640, 420);
    grad.addColorStop(0, "#38bdf8");
    grad.addColorStop(0.5, "#f472b6");
    grad.addColorStop(1, "#fbbf24");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 420);

    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.arc(320, 175, 85, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 42px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(currentEmployee.emp_code, 320, 190);
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(currentEmployee.full_name, 320, 290);

    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(0, 340, 640, 80);
    ctx.textAlign = "left";
    ctx.font = "bold 16px sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(`HRPay Pulse • ${currentEmployee.emp_code} • ${new Date().toLocaleString("th-TH")}`, 18, 370);
    ctx.font = "14px monospace";
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(
      coords ? `GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)} | FACE VERIFIED` : "GPS: WFH | FACE VERIFIED",
      18,
      398
    );

    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    const enc = new TextEncoder().encode(dataUrl + Date.now());
    const buf = await crypto.subtle.digest("SHA-256", enc);
    const hash = Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const faceCheck = await verifyEmployeeFace(currentEmployee.id, dataUrl);
    setFaceResult(faceCheck);
    setCapturedPhoto({ dataUrl, hash });
    stopCamera();
    speakThai("สแกนใบหน้าสำเร็จ กดปุ่มลงเวลาด้านล่างได้เลยค่ะ", "success");
  };

  const todayStr = now ? now.toISOString().slice(0, 10) : "";

  const myTodayLogs = useMemo(() => {
    if (!todayStr) return [];
    return attendanceLogs.filter(
      (l) => Number(l.employee_id) === Number(currentEmployee.id) && String(l.work_date).slice(0, 10) === todayStr
    );
  }, [attendanceLogs, currentEmployee.id, todayStr]);

  const myRecentLogs = useMemo(() => {
    return attendanceLogs.filter((l) => Number(l.employee_id) === Number(currentEmployee.id)).slice(0, 25);
  }, [attendanceLogs, currentEmployee.id]);

  // Split today's logs into normal shift vs OT / extra shift
  const {
    hasNormalCheckIn,
    hasBreakOutToday,
    hasBreakInToday,
    hasNormalCheckOut,
    hasOtCheckIn,
    hasOtCheckOut,
  } = useMemo(() => {
    const isOtLog = (l: AttendanceLog) =>
      String(l.session_label || "").includes("OT") || String(l.session_label || "").includes("โอที");

    const normalLogs = myTodayLogs.filter((l) => !isOtLog(l));
    const otLogs = myTodayLogs.filter((l) => isOtLog(l));

    return {
      hasNormalCheckIn: normalLogs.some((l) => l.action_type === "check_in"),
      hasBreakOutToday: normalLogs.some((l) => l.action_type === "break_out"),
      hasBreakInToday: normalLogs.some((l) => l.action_type === "break_in"),
      hasNormalCheckOut: normalLogs.some((l) => l.action_type === "check_out"),
      hasOtCheckIn: otLogs.some((l) => l.action_type === "check_in"),
      hasOtCheckOut: otLogs.some((l) => l.action_type === "check_out"),
    };
  }, [myTodayLogs]);

  // Check if HR assigned OT/extra shift today for this employee or department
  const hrAssignedOtToday = useMemo(() => {
    if (!todayStr) return null;
    return (
      overtimeRequests.find((ot) => {
        const raw = ot as unknown as Record<string, unknown>;
        const otDate = String(raw.ot_date || raw.work_date || raw.request_date || "").slice(0, 10);
        const status = String(raw.status || "");
        const matchEmp = Number(raw.employee_id) === Number(currentEmployee.id);
        const matchDept =
          raw.employee_id == null &&
          raw.department_id != null &&
          Number(raw.department_id) === Number(currentEmployee.department_id);
        return otDate === todayStr && (status === "approved" || status === "assigned") && (matchEmp || matchDept);
      }) || null
    );
  }, [overtimeRequests, todayStr, currentEmployee.id, currentEmployee.department_id]);

  // Break configuration from current shift
  const shiftBreakConfig = useMemo(() => {
    const rawShift = (currentShift || {}) as unknown as Record<string, unknown>;
    const breakStart = String(rawShift.break_start_time || "").slice(0, 5);
    const breakEnd = String(rawShift.break_end_time || "").slice(0, 5);
    const hasBreak =
      Boolean(rawShift.require_break) ||
      Boolean(rawShift.has_break) ||
      (breakStart.length >= 4 && breakEnd.length >= 4);

    const toMinutes = (hhmm: string, fallback: number) => {
      const parts = hhmm.split(":").map(Number);
      if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
        return parts[0] * 60 + parts[1];
      }
      return fallback;
    };

    return {
      hasBreak,
      breakStartLabel: breakStart || "12:00",
      breakEndLabel: breakEnd || "13:00",
      breakStartMin: toMinutes(breakStart, 12 * 60),
      breakEndMin: toMinutes(breakEnd, 13 * 60),
    };
  }, [currentShift]);

  // Sequential Next Action State Machine (Normal Shift -> OT / Extra Shift)
  const bkkNow = useMemo(() => getBangkokNowParts(now || new Date()), [now]);
  const currentCompany = useMemo(() => {
    if (companies.length === 0) return null;
    return (
      companies.find((c) => Number(c.id) === Number(currentEmployee.company_id)) ||
      companies[0]
    );
  }, [companies, currentEmployee.company_id]);

  const todayHoliday = useMemo(() => {
    return (
      holidays.find((h) => {
        const hDate = String(h.holiday_date || "").slice(0, 10);
        const matchEmp = !h.employee_id || Number(h.employee_id) === Number(currentEmployee.id);
        return hDate === bkkNow.dateStr && matchEmp;
      }) || null
    );
  }, [holidays, bkkNow.dateStr, currentEmployee.id]);

  const effectiveWeeklyOffDays =
    currentEmployee.weekly_off_days || currentCompany?.default_weekly_off_days || "เสาร์-อาทิตย์";

  const isWeeklyOffToday = useMemo(() => {
    return parseOffDayIndices(effectiveWeeklyOffDays).includes(bkkNow.dayOfWeek);
  }, [effectiveWeeklyOffDays, bkkNow.dayOfWeek]);

  const isHolidayRestMode = Boolean((todayHoliday || isWeeklyOffToday) && !hrAssignedOtToday);

  const afterShiftEnd = useMemo(() => {
    return isAfterShiftEnd(
      bkkNow.minutes,
      currentEmployee.shift_start_time,
      currentEmployee.shift_end_time,
      Boolean(currentShift?.is_no_shift)
    );
  }, [bkkNow.minutes, currentEmployee.shift_start_time, currentEmployee.shift_end_time, currentShift?.is_no_shift]);

  const isShiftClosedWithoutOt = Boolean(
    !isHolidayRestMode &&
      afterShiftEnd &&
      !hrAssignedOtToday &&
      (!hasNormalCheckIn || hasNormalCheckOut)
  );

  const availableNextActions = useMemo<NextActionOption[]>(() => {
    if (isHolidayRestMode) return [];
    if (!hasNormalCheckIn) {
      if (afterShiftEnd && !hrAssignedOtToday) return [];
      return [
        {
          actionType: "check_in",
          label: "เข้างาน",
          desc: `เริ่มกะ ${currentEmployee.shift_start_time || "08:00"} น.`,
          iconKey: "เช้า",
          badgeBg: "from-emerald-100 to-teal-100",
        },
      ];
    }

    if (!hasNormalCheckOut) {
      if (!shiftBreakConfig.hasBreak) {
        return [
          {
            actionType: "check_out",
            label: "เลิกงาน",
            desc: `ออกงาน ${currentEmployee.shift_end_time || "17:00"} น.`,
            iconKey: "เย็น",
            badgeBg: "from-rose-100 to-orange-100",
          },
        ];
      }

      if (!hasBreakOutToday && !hasBreakInToday) {
        const nowMin = now ? now.getHours() * 60 + now.getMinutes() : 0;
        const passedBreakStart = nowMin >= shiftBreakConfig.breakStartMin;

        const actions: NextActionOption[] = [
          {
            actionType: "break_out",
            label: "พักเบรก",
            desc: `เวลาพัก ${shiftBreakConfig.breakStartLabel} - ${shiftBreakConfig.breakEndLabel}`,
            iconKey: "พักเบรก",
            badgeBg: "from-orange-100 to-amber-50",
          },
        ];

        if (passedBreakStart) {
          actions.push({
            actionType: "break_in",
            label: "เข้างานต่อ (ข้ามพัก)",
            desc: "ลืมกดพัก • ระบุเหตุผล",
            iconKey: "กลางวัน",
            badgeBg: "from-amber-100 to-yellow-100",
            requiresSkipReason: true,
          });
        }
        return actions;
      }

      if (hasBreakOutToday && !hasBreakInToday) {
        return [
          {
            actionType: "break_in",
            label: "กลับจากพัก",
            desc: "เข้างานช่วงบ่ายต่อ",
            iconKey: "กลางวัน",
            badgeBg: "from-sky-100 to-cyan-100",
          },
        ];
      }

      return [
        {
          actionType: "check_out",
          label: "เลิกงาน",
          desc: `ออกงาน ${currentEmployee.shift_end_time || "17:00"} น.`,
          iconKey: "เย็น",
          badgeBg: "from-rose-100 to-orange-100",
        },
      ];
    }

    if (!hasOtCheckIn) {
      if (hrAssignedOtToday) {
        return [
          {
            actionType: "check_in",
            label: "เช็คอินทำโอที / กะเพิ่ม",
            desc: "HR กำหนดตาราง OT ให้วันนี้แล้ว",
            iconKey: "กะดึก",
            badgeBg: "from-indigo-100 to-purple-100",
            isOt: true,
          },
        ];
      }
      return [];
    }

    if (!hasOtCheckOut) {
      return [
        {
          actionType: "check_out",
          label: "เลิกงานโอที / ออกกะเพิ่ม",
          desc: "บันทึกเวลาสิ้นสุด OT เพื่อคำนวณเงินเดือน",
          iconKey: "เย็น",
          badgeBg: "from-rose-100 to-pink-100",
          isOt: true,
        },
      ];
    }

    return [];
  }, [
    hasNormalCheckIn,
    hasBreakOutToday,
    hasBreakInToday,
    hasNormalCheckOut,
    hasOtCheckIn,
    hasOtCheckOut,
    hrAssignedOtToday,
    shiftBreakConfig,
    now,
    currentEmployee.shift_start_time,
    currentEmployee.shift_end_time,
  ]);

  const handleClock = async (actionType: ClockActionType) => {
    if (requirePhoto && !capturedPhoto && !biometricVerified) {
      speakThai("กรุณากดปุ่มถ่ายภาพสแกนใบหน้า หรือสแกนลายนิ้วมือก่อนยืนยันค่ะ", "warning");
      if (!cameraActive) await startCameraAuto();
      return;
    }

    if (requireBiometric && !biometricVerified) {
      speakThai("กรุณาสแกนนิ้วมือหรือ Face ID เพื่อยืนยันตัวตนก่อนลงเวลาค่ะ", "warning");
      onNotify("ต้องยืนยันตัวตน", "กรุณากดปุ่มสแกนนิ้วมือ / Face ID ก่อนกดยืนยันลงเวลา", "warning");
      return;
    }

    if (requirePhoto && faceResult && !faceResult.matched) {
      speakThai("การยืนยันใบหน้าไม่ผ่าน กรุณาถ่ายภาพใหม่ค่ะ", "warning");
      return;
    }

    if (pendingAction?.requiresSkipReason && !skipBreakReason.trim()) {
      speakThai("กรุณาระบุเหตุผลที่ข้ามเวลาพักเบรกก่อนยืนยันค่ะ", "warning");
      onNotify("กรุณาระบุเหตุผล", "ต้องกรอกเหตุผลที่ข้ามเวลาพักเบรกก่อนกดยืนยัน", "warning");
      return;
    }

    if (pendingAction?.requiresOtReason && !otReason.trim()) {
      speakThai("กรุณาระบุเหตุผลหรือรายละเอียดงานโอทีก่อนยืนยันค่ะ", "warning");
      onNotify("กรุณาระบุเหตุผลทำโอที", "ต้องกรอกรายละเอียดงานโอทีเพื่อให้ HR อนุมัติและคำนวณเงินเดือน", "warning");
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = `${currentEmployee.id}-${actionType}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;

      const effectiveSession =
        actionType === "break_out" || actionType === "break_in"
          ? "พักเบรก"
          : pendingAction?.isOt
          ? "OT / กะเพิ่ม"
          : isWfhMode
          ? "WFH"
          : "กะปกติ";

      const combinedNotes = [
        biometricVerified ? "[Biometric Verified]" : "",
        faceResult ? `[Face ${faceResult.confidence}%]` : "",
        pendingAction?.requiresSkipReason ? `[ข้ามเวลาพัก: ${skipBreakReason.trim()}]` : "",
        pendingAction?.isOt
          ? hrAssignedOtToday
            ? "[OT ตามคำสั่ง HR]"
            : `[พนักงานขอทำ OT เอง: ${otReason.trim()}]`
          : "",
        notes.trim(),
      ]
        .filter(Boolean)
        .join(" ");

      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: currentEmployee.id,
          companyId: currentEmployee.company_id || null,
          sessionLabel: effectiveSession,
          actionType,
          latitude: coords?.lat,
          longitude: coords?.lng,
          photoDataUrl: capturedPhoto?.dataUrl,
          photoHash: capturedPhoto?.hash,
          deviceId: deviceInfo.deviceId,
          deviceName: deviceInfo.deviceName,
          notes: combinedNotes,
          biometricVerified,
          idempotencyKey,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        speakThai(data.error || "ลงเวลาไม่สำเร็จ กรุณาตรวจสอบเงื่อนไขอีกครั้งค่ะ", "warning");
        onNotify("ลงเวลาไม่สำเร็จ", data.error || "กรุณาตรวจสอบเงื่อนไขการลงเวลา", "error");
        return;
      }

      // If employee self-initiated OT, also log request to HR backend for Payroll
      if (pendingAction?.requiresOtReason && actionType === "check_in") {
        await fetch("/api/overtime", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeId: currentEmployee.id,
            otDate: todayStr,
            startTime: now ? now.toTimeString().slice(0, 5) : "17:30",
            reason: otReason.trim(),
            source: "self_checkin",
            status: "pending",
          }),
        }).catch(() => {});
      }

      stopCamera();
      setClockModalOpen(false);
      setNotes("");
      setBiometricVerified(false);
      setSkipBreakReason("");
      setOtReason("");
      setCapturedPhoto(null);

      if (data.resignationFinalized) {
        speakThai("บันทึกเวลาออกงานวันสุดท้ายเสร็จสิ้น ระบบปิดสิทธิ์การเข้าใช้งานเรียบร้อยแล้วค่ะ", "warning");
        onNotify(
          "ลงเวลาออกงานวันสุดท้ายเสร็จสิ้น",
          "ระบบบันทึกสถานะลาออกและปิดสิทธิ์การเข้าใช้งานเรียบร้อยแล้ว",
          "warning"
        );
      } else if (actionType === "break_out") {
        speakThai("บันทึกเวลาพักเบรกเรียบร้อยแล้วค่ะ", "success");
        onNotify("บันทึกเวลาพักเบรก ☕", `${data.matchedLocationName || effectiveSession} • บันทึกเรียบร้อย`, "success");
      } else if (actionType === "break_in") {
        speakThai("บันทึกเวลากลับจากพักเข้างานเรียบร้อยแล้วค่ะ", "success");
        onNotify("บันทึกกลับจากพักเข้างาน ▶️", `${data.matchedLocationName || effectiveSession} • บันทึกเรียบร้อย`, "success");
      } else if (pendingAction?.isOt && actionType === "check_in") {
        speakThai("บันทึกเวลาเริ่มทำโอทีเรียบร้อยแล้วค่ะ", "success");
        onNotify("เริ่มทำโอที / กะเพิ่ม 🌙", "บันทึกเวลาเข้า OT และส่งข้อมูลเข้าหลังบ้าน HR เรียบร้อย", "success");
      } else if (pendingAction?.isOt && actionType === "check_out") {
        speakThai("บันทึกเวลาเลิกงานโอทีเรียบร้อยแล้วค่ะ", "success");
        onNotify("เลิกงานโอทีสำเร็จ ✨", "บันทึกเวลาสิ้นสุด OT เพื่อคำนวณเงินเดือนเรียบร้อย", "success");
      } else if (data.earlyLeaveMinutes > 0) {
        speakThai(`บันทึกออกงานก่อนเวลา ${data.earlyLeaveMinutes} นาที ระบบแจ้งเตือนฝ่ายบุคคลแล้วค่ะ`, "warning");
        onNotify(
          `แจ้งเตือนเลิกงานก่อนเวลา! (${data.earlyLeaveMinutes} นาที)`,
          "ระบบบันทึกการเช็คเอาท์และส่งแจ้งเตือนไปยัง HR แล้ว",
          "warning"
        );
      } else if (data.lateMinutes > 0) {
        speakThai(`เช็คอินเข้างานสำเร็จ สาย ${data.lateMinutes} นาทีค่ะ`, "warning");
        onNotify(
          `เช็คอินสำเร็จ (สาย ${data.lateMinutes} นาที)`,
          `บันทึกเวลาที่ ${data.matchedLocationName || effectiveSession} แล้ว`,
          "warning"
        );
      } else if (actionType === "check_in") {
        speakThai("บันทึกการเข้างานสำเร็จ ขอให้มีความสุขกับการทำงานค่ะ", "success");
        onNotify("เช็คอินเข้างานสำเร็จ 🎉", `${data.matchedLocationName || "บันทึกเรียบร้อย"}`, "success");
      } else {
        speakThai("บันทึกเวลาออกงานสำเร็จ เดินทางกลับโดยสวัสดิภาพค่ะ", "success");
        onNotify("เช็คเอาท์ออกงานสำเร็จ 👋", `${data.matchedLocationName || "บันทึกเรียบร้อย"}`, "success");
      }

      await onRefresh();
    } catch {
      speakThai("เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์ค่ะ", "warning");
      onNotify("เกิดข้อผิดพลาด", "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcknowledgeWarning = async () => {
    if (!pendingWarning) return;
    setAcknowledging(true);
    try {
      const res = await fetch("/api/compliance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "acknowledge_warning",
          id: pendingWarning.id,
          ackNote,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        speakThai("ส่งยืนยันการรับทราบใบเตือนเรียบร้อยแล้วค่ะ", "success");
        onNotify("รับทราบเอกสารใบเตือนแล้ว", "บันทึกการรับทราบเข้าสู่ประวัติพนักงานเรียบร้อย", "success");
        setPendingWarning(null);
      }
    } finally {
      setAcknowledging(false);
    }
  };

  const workerStatus: "idle" | "working" | "done" = useMemo(() => {
    if (!hasNormalCheckIn) return "idle";
    if (hasOtCheckIn && !hasOtCheckOut) return "working";
    if (hasNormalCheckOut) return "done";
    return "working";
  }, [hasNormalCheckIn, hasNormalCheckOut, hasOtCheckIn, hasOtCheckOut]);

  const deviceMismatch =
    currentEmployee.registered_device_id &&
    currentEmployee.registered_device_id !== deviceInfo.deviceId;

  const isNight = now ? now.getHours() >= 18 || now.getHours() < 6 : false;
  const hh = now ? String(now.getHours()).padStart(2, "0") : "--";
  const mm = now ? String(now.getMinutes()).padStart(2, "0") : "--";
  const ss = now ? String(now.getSeconds()).padStart(2, "0") : "--";
  const thaiDateStr = now
    ? now.toLocaleDateString("th-TH", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "กำลังโหลดวันที่...";

  const pinStatus: boolean | null =
    allowedLocations.length === 0 || !coords ? null : insideAnyLocation;

  const radarColorClass =
    pinStatus === true
      ? "bg-emerald-400/45"
      : pinStatus === false
      ? "bg-rose-400/45"
      : "bg-cyan-400/45";

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      <style>{`
        @keyframes animeFloat { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-4px); } }
        @keyframes animeBob { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-2.5px); } }
        @keyframes animeBobFast { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-3px); } }
        @keyframes animeWave { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(16deg); } }
        @keyframes animeTypeL { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-3px); } }
        @keyframes animeTypeR { 0%, 100% { transform: translateY(-3px); } 50% { transform: translateY(0px); } }
        @keyframes animeCheer { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-4px); } }
        @keyframes sakuraFall {
          0% { transform: translate(0, -10px) rotate(0deg); opacity: 0; }
          20% { opacity: 0.85; }
          80% { opacity: 0.75; }
          100% { transform: translate(26px, 95px) rotate(180deg); opacity: 0; }
        }
        @keyframes radarPing { 0% { transform: scale(0.5); opacity: 0.85; } 100% { transform: scale(2.6); opacity: 0; } }
        @keyframes floatPin { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-7px); } }
        @keyframes blinkEyes { 0%, 92%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
        @keyframes driveAcross { 0% { transform: translateX(-25px) translateY(0px); } 50% { transform: translateX(170px) translateY(-6px); } 100% { transform: translateX(395px) translateY(-2px); } }
        @keyframes swayTree { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(4deg); } }
        .animate-anime-float { animation: animeFloat 2.8s ease-in-out infinite; }
        .animate-anime-bob { animation: animeBob 2.4s ease-in-out infinite; }
        .animate-anime-bob-fast { animation: animeBobFast 0.7s ease-in-out infinite; }
        .animate-anime-wave { animation: animeWave 1.1s ease-in-out infinite; }
        .animate-anime-type-l { animation: animeTypeL 0.35s ease-in-out infinite; }
        .animate-anime-type-r { animation: animeTypeR 0.35s ease-in-out infinite; }
        .animate-anime-cheer { animation: animeCheer 0.9s ease-in-out infinite; }
        .animate-sakura { animation: sakuraFall 5.5s linear infinite; }
        .animate-radar { animation: radarPing 2.2s cubic-bezier(0, 0, 0.2, 1) infinite; }
        .animate-radar-delay { animation: radarPing 2.2s cubic-bezier(0, 0, 0.2, 1) 1.1s infinite; }
        .animate-floatPin { animation: floatPin 2.2s ease-in-out infinite; }
        .animate-blink { animation: blinkEyes 3.8s infinite; }
        .animate-drive { animation: driveAcross 11s linear infinite; }
        .animate-sway { animation: swayTree 3.2s ease-in-out infinite; }
      `}</style>

      {isHolidayRestMode ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
          className="relative overflow-hidden rounded-[2.25rem] bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 p-7 sm:p-10 text-white shadow-[0_18px_40px_rgba(99,102,241,0.3)] border-2 border-white/80 text-center space-y-5"
        >
          {/* Floating stars / clouds background */}
          <div className="pointer-events-none absolute -top-10 -left-10 w-44 h-44 rounded-full bg-white/15 blur-2xl animate-pulse" />
          <div className="pointer-events-none absolute -bottom-12 -right-10 w-52 h-52 rounded-full bg-amber-300/20 blur-2xl animate-pulse" />

          {/* Resting / Sleeping Anime SVG Animation */}
          <div className="relative z-10 flex flex-col items-center">
            <div className="mb-2 rounded-full bg-white/95 text-indigo-900 px-4 py-1 text-xs font-black shadow-md animate-anime-float">
              Zzz... วันนี้วันหยุด พักผ่อนให้เต็มที่นะ! 🌴☕
            </div>
            <svg viewBox="0 0 220 150" className="w-48 h-36 sm:w-56 sm:h-40 drop-shadow-xl overflow-visible" aria-label="Holiday Resting Animation">
              {/* Crescent moon */}
              <path d="M180 20 C166 22, 160 36, 168 48 C174 56, 188 58, 196 50 C184 52, 174 44, 174 34 C174 27, 176 23, 180 20 Z" fill="#FDE047" className="animate-anime-bob" />
              {/* Twinkling stars */}
              <circle cx="42" cy="28" r="2.5" fill="#FEF08A" className="animate-pulse" />
              <circle cx="70" cy="18" r="1.8" fill="#FFFFFF" className="animate-pulse" />
              <circle cx="145" cy="24" r="2.2" fill="#FEF08A" className="animate-pulse" />
              {/* Hammock / Sofa */}
              <path d="M32 108 Q110 132 188 108 L182 122 Q110 144 38 122 Z" fill="#FDE68A" stroke="#1E293B" strokeWidth="2.5" strokeLinejoin="round" />
              {/* Sleeping Character */}
              <g className="animate-anime-bob">
                {/* Pillow */}
                <ellipse cx="72" cy="96" rx="18" ry="10" fill="#FFFFFF" stroke="#334155" strokeWidth="2" />
                {/* Body blanket */}
                <path d="M84 92 Q125 84 162 98 Q154 114 84 112 Z" fill="#A7F3D0" stroke="#1E293B" strokeWidth="2.2" />
                {/* Head */}
                <circle cx="72" cy="84" r="19" fill="#FFE4D6" stroke="#1E293B" strokeWidth="2.2" />
                {/* Hair */}
                <path d="M53 82 C54 64, 90 64, 91 82 C85 74, 78 75, 72 78 C66 74, 59 75, 53 82 Z" fill="#475569" />
                {/* Closed happy eyes */}
                <path d="M62 85 Q66 88 70 85" fill="none" stroke="#1E293B" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M75 85 Q79 88 83 85" fill="none" stroke="#1E293B" strokeWidth="2.2" strokeLinecap="round" />
                {/* Blush */}
                <ellipse cx="61" cy="89" rx="3" ry="1.8" fill="#FDA4AF" />
                <ellipse cx="83" cy="89" rx="3" ry="1.8" fill="#FDA4AF" />
                {/* Smile */}
                <path d="M70 91 Q73 94 76 91" fill="none" stroke="#1E293B" strokeWidth="1.8" strokeLinecap="round" />
              </g>
              {/* Floating Zzz */}
              <text x="98" y="62" fill="#FFFFFF" fontSize="14" fontWeight="900" className="animate-anime-float">Z</text>
              <text x="112" y="48" fill="#FEF08A" fontSize="11" fontWeight="900" className="animate-anime-float">z</text>
              <text x="123" y="38" fill="#FFFFFF" fontSize="9" fontWeight="900" className="animate-anime-float">z</text>
            </svg>
          </div>

          <div className="relative z-10 space-y-2 max-w-md mx-auto">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md px-3.5 py-1 text-xs font-extrabold border border-white/40">
              {todayHoliday ? `🎉 วันหยุด: ${todayHoliday.name}` : `🛋️ วันหยุดประจำสัปดาห์ (${effectiveWeeklyOffDays})`}
            </span>
            <h2 className="text-xl sm:text-2xl font-black drop-shadow-sm">
              ระบบปิดการลงเวลาในวันหยุด
            </h2>
            <p className="text-xs sm:text-sm text-white/90 font-semibold leading-relaxed">
              {thaiDateStr} • วันนี้เป็นวันหยุดพักผ่อนของท่าน ระบบซ่อนนาฬิกาและปุ่มลงเวลาชั่วคราว (หากมีกะพิเศษ/OT กรุณาให้ HR กำหนดตาราง)
            </p>
          </div>

          <div className="relative z-10 pt-1">
            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white text-indigo-700 hover:bg-indigo-50 px-5 py-2.5 text-xs font-black shadow-md transition"
            >
              <History className="w-4 h-4" />
              ดูประวัติลงเวลาย้อนหลัง ({myRecentLogs.length})
            </button>
          </div>
        </motion.div>
      ) : (
        <>
      {/* HERO CLOCK + ANIME WORKER CARD (Compact on Mobile, Character Always Visible) */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 24 }}
        className="relative overflow-hidden rounded-[1.5rem] sm:rounded-[2.25rem] bg-gradient-to-br from-cyan-400 via-sky-500 to-indigo-500 p-3 sm:p-6 shadow-[0_12px_30px_rgba(14,165,233,0.28)] border-2 border-white/80 text-white"
      >
        <div className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 sm:w-44 sm:h-44 rounded-full bg-white/20 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 -left-10 w-40 h-40 sm:w-52 sm:h-52 rounded-full bg-pink-300/25 blur-2xl" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 sm:gap-5">
          <div className="space-y-1.5 sm:space-y-3 flex flex-col items-center md:items-start">
            <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full bg-white/25 backdrop-blur-md px-2.5 sm:px-3 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-extrabold border border-white/40 shadow-sm">
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-200 animate-icon-float" />
              <span>
                {currentShift?.is_no_shift
                  ? "เวลาทำงานอิสระ (Flexible)"
                  : `${currentEmployee.shift_name || "กะมาตรฐาน"} (${currentEmployee.shift_start_time || "08:00"} - ${
                      currentEmployee.shift_end_time || "17:00"
                    })`}
              </span>
            </div>

            <HeroLiveClock />
          </div>

          <div className="flex flex-row items-center justify-between sm:justify-end gap-2.5 sm:gap-4 pt-1 sm:pt-0 border-t border-white/15 sm:border-t-0">
            <div className="block">
              <AnimeWorkerCharacter status={workerStatus} />
            </div>

            <div className="flex flex-col items-stretch sm:items-center gap-1.5 sm:gap-2 flex-1 sm:flex-none sm:w-auto">
              <div className="rounded-xl sm:rounded-2xl bg-white/20 backdrop-blur-md px-2.5 sm:px-3 py-1.5 sm:py-2 border border-white/40 text-center min-w-[96px] sm:min-w-[120px]">
                <p className="text-[9px] sm:text-[10px] text-white/90 uppercase font-extrabold">วันนี้ลงเวลา</p>
                <p className="text-sm sm:text-lg font-black mt-0.5 tabular-nums text-amber-200 drop-shadow-sm">
                  {myTodayLogs.length} ครั้ง
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalOpen(true)}
                className="rounded-xl sm:rounded-2xl bg-white text-sky-700 hover:bg-sky-50 px-2.5 sm:px-4 py-1.5 sm:py-2.5 text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_3px_0_rgba(12,74,110,0.2)] active:translate-y-0.5 transition-all"
              >
                <History className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-pink-500" />
                <span>ประวัติลงเวลา ({myRecentLogs.length})</span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {deviceMismatch && (
        <div className="rounded-3xl bg-amber-50/95 border-2 border-amber-300 p-4 flex items-center gap-3 text-amber-900 text-xs shadow-sm">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
          <p>
            <strong>อุปกรณ์ต่างจากเครื่องหลัก:</strong> {deviceInfo.deviceName} (เครื่องหลัก:{" "}
            {currentEmployee.registered_device_name})
          </p>
        </div>
      )}

      {isShiftClosedWithoutOt ? (
        <div className="rounded-[2.25rem] bg-white/90 backdrop-blur-xl border-2 border-slate-200/80 shadow-[0_12px_30px_rgba(148,163,184,0.16)] p-6 sm:p-8 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center shadow-inner">
            <Clock className="w-7 h-7" />
          </div>
          <h2 className="text-base sm:text-lg font-black text-slate-900">
            {hasNormalCheckOut
              ? "เลิกงานเรียบร้อยแล้ว • ปิดรับลงเวลาวันนี้"
              : `หมดเวลาลงเวลาเข้างานของกะ (${currentEmployee.shift_start_time || "08:00"} - ${currentEmployee.shift_end_time || "17:00"}) แล้ว`}
          </h2>
          <p className="text-xs text-slate-500 font-semibold max-w-md mx-auto">
            HR / Admin ยังไม่ได้กำหนดกะพิเศษหรือ OT สำหรับช่วงเวลานี้ ระบบจึงปิดส่วนเลือกรอบลงเวลาและพิกัด GPS ชั่วคราว
          </p>
        </div>
      ) : (
        <>
      {/* SEQUENTIAL SHIFT-BASED SESSION SELECTOR CARD */}
      <div className="relative overflow-hidden rounded-[2.25rem] bg-white/85 backdrop-blur-xl border-2 border-white shadow-[0_12px_30px_rgba(56,189,248,0.16)] p-5 sm:p-6 space-y-4">
        <svg className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-24 opacity-50" viewBox="0 0 600 100" preserveAspectRatio="none">
          <path d="M0,45 C120,90 240,10 380,55 C480,85 550,30 600,45 L600,100 L0,100 Z" fill="url(#sessionWaveGrad)" />
          <defs>
            <linearGradient id="sessionWaveGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#BAE6FD" />
              <stop offset="50%" stopColor="#FBCFE8" />
              <stop offset="100%" stopColor="#DDD6FE" />
            </linearGradient>
          </defs>
        </svg>
        <div className="pointer-events-none absolute top-2 right-12 w-3 h-3 rounded-full bg-pink-300/70 animate-sakura" />
        <div className="pointer-events-none absolute top-4 right-28 w-2.5 h-2.5 rounded-full bg-sky-300/70 animate-sakura" style={{ animationDelay: "1.8s" }} />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-black text-slate-800 flex items-center gap-2">
              <span className="w-8 h-8 rounded-2xl bg-gradient-to-br from-pink-400 to-rose-400 text-white flex items-center justify-center shadow-sm">
                <Clock className="w-4 h-4" />
              </span>
              แตะเลือกรอบลงเวลา
            </h2>
            <p className="text-xs text-slate-500 font-medium mt-1">
              แสดงเฉพาะขั้นตอนถัดไปตามกะการทำงานจริง (รวมโหมด OT / กะเพิ่มหลังเลิกงาน)
            </p>
          </div>

          {availableNextActions.length > 0 && (
            <button
              type="button"
              onClick={() => setIsWfhMode((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-[11px] font-black border-2 transition ${
                isWfhMode
                  ? "bg-emerald-500 text-white border-emerald-300 shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              🏠 {isWfhMode ? "โหมด WFH: เปิด" : "WFH"}
            </button>
          )}
        </div>

        {availableNextActions.length === 0 ? (
          <div className="relative z-10 rounded-[1.5rem] bg-emerald-50 border-2 border-emerald-200 p-4 text-center space-y-1">
            <p className="text-sm font-black text-emerald-800">🎉 ลงเวลาครบทั้งกะปกติและ OT วันนี้เรียบร้อยแล้ว</p>
            <p className="text-xs font-semibold text-emerald-600">
              ข้อมูลถูกบันทึกเข้าสู่ระบบเพื่อคำนวณเงินเดือนแล้ว ไม่สามารถกดซ้ำได้
            </p>
          </div>
        ) : (
          <div className={`relative z-10 grid gap-2.5 ${availableNextActions.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}>
            {availableNextActions.map((opt) => (
              <motion.button
                key={opt.actionType + opt.label}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => handleSelectActionAndProceed(opt)}
                className="rounded-[1.4rem] px-4 py-3 flex items-center gap-3 text-left border-2 bg-white/95 hover:bg-sky-50/80 border-sky-100 text-slate-800 shadow-[0_4px_0_rgba(148,163,184,0.16)] transition-all"
              >
                <span className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${opt.badgeBg} flex items-center justify-center shrink-0 shadow-inner border border-white/80`}>
                  <KawaiiSessionIcon label={opt.iconKey} active={true} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-black text-sm leading-tight truncate">{opt.label}</div>
                  <div className="text-[11px] leading-tight truncate mt-0.5 font-semibold text-slate-500">
                    {opt.desc}
                  </div>
                </div>
              </motion.button>
            ))}
          </div>
        )}
      </div>

      {/* GPS STATUS CARD (ANIME MAP + REAL GEOFENCE LOGIC) */}
      <div className="relative overflow-hidden rounded-[2.25rem] bg-white/88 backdrop-blur-xl border-2 border-white shadow-[0_12px_30px_rgba(56,189,248,0.16)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-9 h-9 rounded-2xl bg-cyan-50 border border-cyan-200 text-[#0E94A8] flex items-center justify-center shadow-xs">
              <MapPin className="w-5 h-5 animate-floatPin" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-slate-900">
                  พิกัด GPS ({allowedLocations.length} จุดอนุญาต)
                </h2>
                {isIndividuallyLocked && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-extrabold border border-amber-200">
                    <Lock className="w-3 h-3" /> ล็อกเฉพาะจุด
                  </span>
                )}
              </div>
              <p className="text-[11px] font-bold text-slate-500">
                {nearestLocation
                  ? `${nearestLocation.name} • ห่าง ${nearestLocation.distance.toLocaleString()} ม. (รัศมี ${nearestLocation.radius_meters.toLocaleString()} ม.)`
                  : allowedLocations.length === 0
                  ? "ยังไม่ได้กำหนดสิทธิ์จุดลงเวลา"
                  : "กำลังค้นหาสัญญาณ GPS จากอุปกรณ์..."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setRealtimeWatch(true);
              recheckGpsAndProceed();
            }}
            disabled={gpsLoading}
            className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 hover:bg-sky-200 text-sky-800 px-3.5 py-1.5 text-xs font-black shadow-xs transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${gpsLoading ? "animate-spin" : ""}`} />
            รีเฟรชพิกัด GPS
          </button>
        </div>

        {gpsError && (
          <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-2xl px-3.5 py-2 font-semibold">
            {gpsError}
          </p>
        )}

        <div className="relative h-56 sm:h-64 rounded-3xl overflow-hidden border-2 border-cyan-100 shadow-inner bg-[#EBF5F7]">
          <svg viewBox="0 0 400 200" className="w-full h-full object-cover">
            <rect width="400" height="200" fill={isNight ? "#1E293B" : "#EDF4F6"} />
            <rect x="18" y="18" width="96" height="58" rx="14" fill={isNight ? "#14532D" : "#DCFCE7"} />
            <rect x="270" y="120" width="112" height="65" rx="14" fill={isNight ? "#1E3A5F" : "#E0F2FE"} />
            <g className="animate-sway" style={{ transformOrigin: "44px 55px" }}>
              <rect x="42" y="45" width="4" height="12" rx="2" fill="#A16207" />
              <circle cx="44" cy="39" r="10" fill={isNight ? "#22C55E" : "#4ADE80"} />
            </g>
            <g className="animate-sway" style={{ transformOrigin: "82px 58px", animationDelay: "0.7s" }}>
              <rect x="80" y="48" width="4" height="10" rx="2" fill="#A16207" />
              <circle cx="82" cy="43" r="8" fill="#16A34A" />
            </g>
            <rect x="295" y="132" width="38" height="42" rx="6" fill={isNight ? "#334155" : "#BAE6FD"} stroke="#0284C7" strokeWidth="2" />
            <rect x="303" y="140" width="7" height="7" rx="1.5" fill={isNight ? "#FDE047" : "#FFFFFF"} />
            <rect x="316" y="140" width="7" height="7" rx="1.5" fill={isNight ? "#FDE047" : "#FFFFFF"} />
            <rect x="303" y="153" width="7" height="7" rx="1.5" fill={isNight ? "#FDE047" : "#FFFFFF"} />
            <rect x="316" y="153" width="7" height="7" rx="1.5" fill={isNight ? "#FDE047" : "#FFFFFF"} />
            <path d="M0 95 Q130 80 230 105 T400 90" stroke={isNight ? "#475569" : "#FFFFFF"} strokeWidth="15" fill="none" />
            <path d="M135 0 L165 200" stroke={isNight ? "#475569" : "#FFFFFF"} strokeWidth="12" fill="none" />
            <path d="M260 0 L225 200" stroke={isNight ? "#475569" : "#FFFFFF"} strokeWidth="10" fill="none" />
            <path d="M0 155 L400 140" stroke={isNight ? "#475569" : "#FFFFFF"} strokeWidth="8" fill="none" />
            <path d="M148 55 L235 102" stroke="#06B6D4" strokeWidth="2.5" strokeDasharray="5 5" fill="none" />
            <g className="animate-drive">
              <rect x="0" y="84" width="22" height="11" rx="5" fill="#FB7185" />
              <rect x="4" y="80" width="12" height="6" rx="3" fill="#FDA4AF" />
              <circle cx="5" cy="95" r="2.8" fill="#0F172A" />
              <circle cx="17" cy="95" r="2.8" fill="#0F172A" />
            </g>
          </svg>

          <div className="absolute top-[46%] left-[54%] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
            <div
              className={`mb-1 rounded-full text-white text-[10px] font-extrabold px-3 py-1 shadow-lg whitespace-nowrap animate-bounce max-w-[230px] truncate ${
                pinStatus === true ? "bg-emerald-600" : pinStatus === false ? "bg-rose-500" : "bg-[#0E94A8]"
              }`}
            >
              {nearestLocation
                ? `${nearestLocation.name} (${nearestLocation.distance.toLocaleString()} ม.)`
                : allowedLocations.length === 0
                ? "ยังไม่กำหนดจุดลงเวลา"
                : "กำลังค้นหาพิกัด GPS..."}
            </div>
            <div className="relative flex items-center justify-center">
              <span className={`absolute w-12 h-12 rounded-full ${radarColorClass} animate-radar`} />
              <span className={`absolute w-12 h-12 rounded-full ${radarColorClass} animate-radar-delay`} />
              <div className="relative z-10 animate-floatPin">
                <CutePinSticker inside={pinStatus} />
              </div>
            </div>
          </div>

          <div className="absolute bottom-3 left-3 max-w-[75%] rounded-2xl bg-white/92 backdrop-blur-md border border-cyan-100 px-3 py-1.5 shadow-md">
            <p className="text-[9px] text-slate-500 font-extrabold uppercase">
              พิกัดปัจจุบัน {gpsUpdatedAt ? `• ${gpsUpdatedAt}` : ""}
            </p>
            <p className="font-mono text-[11px] font-black text-slate-800 truncate">
              {coords ? `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}` : "กำลังรับสัญญาณ..."}
              {coords?.accuracy !== undefined && (
                <span className="ml-1.5 text-[10px] text-slate-500 font-sans font-bold">(±{coords.accuracy} ม.)</span>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setRealtimeWatch(true);
              recheckGpsAndProceed();
            }}
            disabled={gpsLoading}
            className="absolute bottom-3 right-3 w-10 h-10 rounded-full bg-white/95 shadow-md border border-cyan-100 flex items-center justify-center text-[#0E94A8] hover:scale-105 active:scale-95 transition"
            title="รีเฟรชพิกัด GPS"
          >
            <Navigation className={`w-4 h-4 ${gpsLoading ? "animate-spin" : ""}`} />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
          <span
            className={`inline-flex items-center justify-center rounded-full px-3.5 py-1.5 text-xs font-extrabold shadow-xs border ${
              allowedLocations.length === 0
                ? "bg-amber-50 text-amber-800 border-amber-200"
                : insideAnyLocation
                ? "bg-emerald-500 text-white border-emerald-400"
                : "bg-rose-500 text-white border-rose-400"
            }`}
          >
            {allowedLocations.length === 0
              ? "⚠️ ยังไม่กำหนดจุดลงเวลา"
              : insideAnyLocation
              ? `✓ อยู่ในพื้นที่: ${nearestLocation?.name} (${nearestLocation?.distance} ม.)`
              : `✕ นอกพื้นที่ (ใกล้สุด ${nearestLocation?.name ?? "-"} ${nearestLocation?.distance ?? 0} ม.)`}
          </span>

          {allowedLocations.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {allowedLocations.map((loc) => {
                const d = locationDistances.find((item) => item.id === loc.id);
                return (
                  <span
                    key={loc.id}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold border-2 ${
                      d?.inside
                        ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                        : "bg-white/95 text-slate-700 border-sky-100"
                    }`}
                  >
                    <span>{d?.inside ? "📍" : "📌"}</span>
                    <span>{loc.name}</span>
                    {d && (
                      <span className="text-[10px] opacity-75">
                        ({d.distance.toLocaleString()} ม. / รัศมี {loc.radius_meters.toLocaleString()} ม.)
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
        </>
      )}
        </>
      )}

      {/* PORTAL POPUPS */}
      {mounted &&
        createPortal(
          <>
            <AnimatePresence>
              {gpsAlertModal.open && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[120] bg-sky-950/60 backdrop-blur-md flex items-center justify-center p-4"
                  onClick={() => setGpsAlertModal({ open: false, reasonTitle: "", explanation: "" })}
                >
                  <motion.div
                    initial={{ scale: 0.9, opacity: 0, y: 18 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.92, opacity: 0 }}
                    onClick={(e) => e.stopPropagation()}
                    className="relative overflow-hidden bg-white/95 backdrop-blur-xl rounded-[2.25rem] max-w-md w-full shadow-[0_20px_50px_rgba(244,63,94,0.28)] border-4 border-white"
                  >
                    <div className="bg-gradient-to-r from-rose-400 via-pink-500 to-orange-400 p-5 flex items-center justify-between text-white">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-white/25 border-2 border-white/50 flex items-center justify-center">
                          <Navigation className="w-5 h-5 text-white animate-bounce" />
                        </div>
                        <div>
                          <span className="inline-block rounded-full bg-white/25 px-2.5 py-0.5 text-[10px] font-black uppercase">
                            📍 ติดเงื่อนไขพื้นที่ GPS
                          </span>
                          <h3 className="text-base font-black mt-1">{gpsAlertModal.reasonTitle}</h3>
                        </div>
                      </div>
                      <button
                        onClick={() => setGpsAlertModal({ open: false, reasonTitle: "", explanation: "" })}
                        className="p-2 rounded-full bg-white/20 hover:bg-white/30 text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-5 sm:p-6 space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line bg-gradient-to-b from-rose-50/50 to-white">
                      <p className="font-medium">{gpsAlertModal.explanation}</p>
                      <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                        <button
                          type="button"
                          disabled={gpsLoading}
                          onClick={recheckGpsAndProceed}
                          className="flex-1 rounded-full bg-gradient-to-r from-sky-400 to-indigo-500 text-white py-3 px-4 text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_5px_0_rgba(59,130,246,0.3)]"
                        >
                          <RefreshCw className={`w-4 h-4 ${gpsLoading ? "animate-spin" : ""}`} />
                          {gpsLoading ? "กำลังตรวจพิกัด..." : "รีเฟรชพิกัด GPS อีกครั้ง"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setGpsAlertModal({ open: false, reasonTitle: "", explanation: "" })}
                          className="rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 py-3 px-5 text-xs font-extrabold"
                        >
                          ปิด
                        </button>
                      </div>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {clockModalOpen && pendingAction && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[120] bg-sky-950/65 backdrop-blur-md flex items-center justify-center p-4"
                  onClick={() => {
                    stopCamera();
                    setClockModalOpen(false);
                  }}
                >
                  <motion.div
                    initial={{ scale: 0.9, opacity: 0, y: 20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.92, opacity: 0 }}
                    onClick={(e) => e.stopPropagation()}
                    className="relative overflow-hidden bg-white/95 backdrop-blur-xl rounded-[2.25rem] max-w-md w-full shadow-[0_24px_60px_rgba(14,165,233,0.35)] border-4 border-white max-h-[92vh] overflow-y-auto"
                  >
                    <div className="bg-gradient-to-r from-cyan-400 via-sky-500 to-indigo-500 p-5 flex items-center justify-between text-white">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-white/25 border-2 border-white/50 flex items-center justify-center">
                          <ScanFace className="w-6 h-6 text-amber-200" />
                        </div>
                        <div>
                          <span className="inline-block rounded-full bg-white/25 px-2.5 py-0.5 text-[10px] font-black uppercase">
                            ✨ ผ่านเงื่อนไข • {pendingAction.label}
                          </span>
                          <h3 className="font-black text-white text-base mt-0.5">
                            {hasDualChoice
                              ? "เลือกวิธียืนยันตัวตน & ลงเวลา"
                              : requirePhoto
                              ? "สแกนใบหน้า & ยืนยันลงเวลา"
                              : requireBiometric
                              ? "สแกนนิ้ว / Face ID & ยืนยันลงเวลา"
                              : "ยืนยันการลงเวลา"}
                          </h3>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          stopCamera();
                          setClockModalOpen(false);
                        }}
                        className="p-2 rounded-full bg-white/20 hover:bg-white/30 text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="p-5 sm:p-6 space-y-4 bg-gradient-to-b from-sky-50/60 via-white to-pink-50/40">
                      {hasDualChoice && (
                        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 border border-slate-200">
                          <button
                            type="button"
                            onClick={() => {
                              setVerifyTab("photo");
                              if (!capturedPhoto) void startCameraAuto();
                            }}
                            className={`rounded-xl py-2 px-3 text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                              verifyTab === "photo"
                                ? "bg-white text-sky-700 shadow-sm"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <Camera className="w-3.5 h-3.5" />
                            ถ่ายภาพ + GPS
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setVerifyTab("biometric");
                              stopCamera();
                            }}
                            className={`rounded-xl py-2 px-3 text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                              verifyTab === "biometric"
                                ? "bg-white text-emerald-700 shadow-sm"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <Fingerprint className="w-3.5 h-3.5" />
                            สแกนนิ้ว + GPS
                          </button>
                        </div>
                      )}

                      {requirePhoto && (
                        <>
                          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[1.75rem] bg-slate-900 border-4 border-sky-200 shadow-inner flex items-center justify-center">
                            {cameraActive ? (
                              <>
                                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                                <div className="pointer-events-none absolute inset-5 rounded-[1.75rem] border-2 border-dashed border-pink-300/90" />
                                <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/50 backdrop-blur-md text-white px-2.5 py-1 text-[10px] font-bold">
                                  📸 จัดใบหน้าให้อยู่ในกรอบ
                                </span>
                              </>
                            ) : capturedPhoto ? (
                              <img src={capturedPhoto.dataUrl} alt="Captured" className="w-full h-full object-cover" />
                            ) : (
                              <div className="text-center p-6 text-sky-200 text-xs space-y-2">
                                <Camera className="w-10 h-10 mx-auto opacity-80 animate-pulse" />
                                <p className="font-bold">กำลังเปิดกล้อง หรือกดสแกนทดสอบด้านล่าง</p>
                              </div>
                            )}
                          </div>

                          {faceResult && (
                            <div
                              className={`rounded-2xl px-3.5 py-2.5 text-xs font-extrabold border-2 ${
                                faceResult.matched
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-rose-50 text-rose-700 border-rose-200"
                              }`}
                            >
                              {faceResult.message}
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-2.5">
                            {cameraActive ? (
                              <button
                                type="button"
                                onClick={handleCaptureWithFaceCheck}
                                className="rounded-full bg-gradient-to-r from-pink-500 to-rose-500 text-white py-2.5 px-3 text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_4px_0_rgba(225,29,72,0.3)]"
                              >
                                <Camera className="w-4 h-4" />
                                ถ่ายภาพ & สแกนหน้า
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setCapturedPhoto(null);
                                  startCameraAuto();
                                }}
                                className="rounded-full bg-slate-800 text-white py-2.5 px-3 text-xs font-black flex items-center justify-center gap-1.5"
                              >
                                <Camera className="w-4 h-4" />
                                เปิดกล้องถ่ายใหม่
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={biometricLoading}
                              onClick={handleBiometricVerify}
                              className={`rounded-full py-2.5 px-3 text-xs font-black flex items-center justify-center gap-1.5 border-2 transition disabled:opacity-50 ${
                                biometricVerified
                                  ? "bg-emerald-500 text-white border-emerald-600 shadow-[0_4px_0_rgba(5,150,105,0.3)]"
                                  : "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200"
                              }`}
                            >
                              <Fingerprint className="w-4 h-4" />
                              {biometricLoading
                                ? "กำลังสแกน..."
                                : biometricVerified
                                ? "ยืนยันนิ้วมือแล้ว ✓"
                                : "สแกนลายนิ้วมือ"}
                            </button>
                          </div>
                        </>
                      )}

                      {pendingAction.requiresSkipReason && (
                        <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-3 space-y-1.5">
                          <label className="block text-xs font-black text-amber-900">
                            ⚠️ ระบุเหตุผลที่ข้ามเวลาพักเบรก ({shiftBreakConfig.breakStartLabel} - {shiftBreakConfig.breakEndLabel}) *
                          </label>
                          <input
                            type="text"
                            required
                            value={skipBreakReason}
                            onChange={(e) => setSkipBreakReason(e.target.value)}
                            placeholder="เช่น ติดงานด่วน / ลืมกดพักเบรก..."
                            className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500"
                          />
                        </div>
                      )}

                      {pendingAction.requiresOtReason && (
                        <div className="rounded-2xl bg-violet-50 border-2 border-violet-200 p-3 space-y-1.5">
                          <label className="block text-xs font-black text-violet-900">
                            🌙 ระบุเหตุผล / รายละเอียดงานโอทีหรือกะเพิ่ม *
                          </label>
                          <input
                            type="text"
                            required
                            value={otReason}
                            onChange={(e) => setOtReason(e.target.value)}
                            placeholder="เช่น ปิดยอดด่วน / เข้ากะแทนเพื่อน (ส่งแจ้ง HR อัตโนมัติ)..."
                            className="w-full rounded-xl border border-violet-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-violet-500"
                          />
                        </div>
                      )}

                      <div className="flex items-center gap-2 text-[11px] font-bold text-sky-800 bg-sky-50 border border-sky-100 rounded-2xl px-3.5 py-2">
                        <Smartphone className="w-4 h-4 text-sky-500 shrink-0" />
                        <span className="truncate">
                          {nearestLocation ? `${nearestLocation.name} • ` : ""}
                          {deviceInfo.deviceName}
                        </span>
                      </div>

                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="หมายเหตุเพิ่มเติม (ถ้ามี)..."
                        className="w-full rounded-2xl border-2 border-sky-100 focus:border-sky-400 outline-none bg-white px-4 py-2.5 text-xs font-medium"
                      />

                      {biometricAllowed && (!hasDualChoice || verifyTab === "biometric") && (
                        <div className="rounded-3xl border-2 border-emerald-200 bg-emerald-50/60 p-4 space-y-3 text-center">
                          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20">
                            <Fingerprint className="w-8 h-8" />
                          </div>
                          <div>
                            <p className="text-xs font-extrabold text-slate-900">
                              {effectiveVerification === "biometric_gps" || hasDualChoice
                                ? "ยืนยันตัวตนด้วยลายนิ้วมือ / Face ID + GPS"
                                : "ยืนยันตัวตนด้วยลายนิ้วมือ / Face ID"}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {biometricVerified
                                ? "ยืนยันตัวตนสำเร็จแล้ว สามารถกดยืนยันลงเวลาด้านล่างได้ทันที"
                                : "กดปุ่มด้านล่างเพื่อแตะนิ้วหรือสแกนหน้าบนเครื่องของคุณ (ไม่ต้องถ่ายภาพ)"}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={biometricLoading || biometricVerified}
                            onClick={handleBiometricVerify}
                            className={`w-full rounded-full py-3 px-4 text-xs font-extrabold flex items-center justify-center gap-2 transition shadow ${
                              biometricVerified
                                ? "bg-emerald-600 text-white"
                                : "bg-white hover:bg-emerald-100 text-emerald-800 border-2 border-emerald-300"
                            }`}
                          >
                            <Fingerprint className="w-4 h-4" />
                            {biometricVerified
                              ? "ยืนยันลายนิ้วมือแล้ว [Biometric Verified]"
                              : biometricLoading
                              ? "กำลังรอสแกนนิ้ว / Face ID..."
                              : "แตะเพื่อสแกนนิ้วมือ / Face ID"}
                          </button>
                        </div>
                      )}

                      <div className="pt-1">
                        <button
                          type="button"
                          disabled={
                            submitting ||
                            (requireBiometric && !biometricVerified) ||
                            (pendingAction.requiresSkipReason && !skipBreakReason.trim()) ||
                            (pendingAction.requiresOtReason && !otReason.trim())
                          }
                          onClick={() => handleClock(pendingAction.actionType)}
                          className={`w-full rounded-full text-white py-3.5 px-4 font-black text-xs sm:text-sm shadow-lg flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                            pendingAction.actionType === "check_out"
                              ? "bg-gradient-to-r from-rose-400 to-pink-500"
                              : pendingAction.actionType === "break_out"
                              ? "bg-gradient-to-r from-amber-400 to-orange-500"
                              : pendingAction.isOt
                              ? "bg-gradient-to-r from-indigo-500 to-purple-600"
                              : "bg-gradient-to-r from-emerald-400 to-teal-500"
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          ยืนยัน{pendingAction.label}
                        </button>
                      </div>

                      {capturedPhoto && (
                        <button
                          type="button"
                          onClick={async () => {
                            await registerEmployeeFace(currentEmployee.id, capturedPhoto.dataUrl);
                            onNotify("อัปเดตใบหน้าต้นแบบแล้ว", "บันทึกโครงสร้างใบหน้าใหม่ของคุณเรียบร้อย", "success");
                          }}
                          className="w-full text-center text-[11px] font-extrabold text-sky-600 hover:underline"
                        >
                          ✨ บันทึกภาพนี้เป็นใบหน้าต้นแบบของฉัน
                        </button>
                      )}
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {historyModalOpen && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[120] bg-sky-950/65 backdrop-blur-md flex items-center justify-center p-4"
                  onClick={() => setHistoryModalOpen(false)}
                >
                  <motion.div
                    initial={{ scale: 0.94, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.94, opacity: 0 }}
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white rounded-[2.25rem] max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl border-4 border-white"
                  >
                    <div className="bg-gradient-to-r from-sky-500 to-indigo-500 p-5 flex items-center justify-between">
                      <div>
                        <h3 className="font-black text-white text-base">ประวัติการลงเวลาล่าสุดของคุณ</h3>
                        <p className="text-xs text-white/80">แสดง 25 รายการล่าสุด</p>
                      </div>
                      <button
                        onClick={() => setHistoryModalOpen(false)}
                        className="p-2 rounded-full bg-white/20 hover:bg-white/30 text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex-1 overflow-auto p-4">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 uppercase">
                            <th className="py-2.5 px-3">เวลา</th>
                            <th className="py-2.5 px-3">ประเภท</th>
                            <th className="py-2.5 px-3">สถานะ</th>
                            <th className="py-2.5 px-3">สถานที่</th>
                            <th className="py-2.5 px-3 text-right">หลักฐาน</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {myRecentLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-sky-50/50">
                              <td className="py-2.5 px-3 font-semibold whitespace-nowrap">
                                {formatThaiDateTime(log.timestamp)}
                              </td>
                              <td className="py-2.5 px-3 font-bold">
                                {log.action_type === "check_in"
                                  ? "🟢 เข้างาน"
                                  : log.action_type === "break_out"
                                  ? "☕ พักเบรก"
                                  : log.action_type === "break_in"
                                  ? "▶️ กลับจากพัก"
                                  : "🔴 ออกงาน"}{" "}
                                ({log.session_label})
                              </td>
                              <td className="py-2.5 px-3 font-bold">
                                {log.status === "late"
                                  ? `สาย ${log.late_minutes} น.`
                                  : log.status === "early_leave"
                                  ? `ออกก่อน ${log.early_leave_minutes} น.`
                                  : log.status === "wfh"
                                  ? "WFH"
                                  : "ปกติ"}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500">{log.location_name || "-"}</td>
                              <td className="py-2.5 px-3 text-right">
                                {log.photo_data_url || log.has_photo ? (
                                  <button
                                    onClick={async () => {
                                      if (log.photo_data_url) {
                                        setPreviewLog(log);
                                        return;
                                      }
                                      try {
                                        const res = await fetch(`/api/attendance?photoId=${log.id}`);
                                        const data = await res.json();
                                        if (data.photo_data_url) {
                                          setPreviewLog({ ...log, photo_data_url: String(data.photo_data_url) });
                                        }
                                      } catch {
                                        // ignore
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 text-sky-600 font-bold"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" /> ดูรูป
                                  </button>
                                ) : (
                                  "-"
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {previewLog?.photo_data_url && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
                  onClick={() => setPreviewLog(null)}
                >
                  <motion.img
                    initial={{ scale: 0.9, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.92, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 340, damping: 26 }}
                    src={previewLog.photo_data_url}
                    alt="Proof"
                    className="max-h-[80vh] rounded-3xl shadow-2xl border-2 border-white/20"
                    onClick={(e) => e.stopPropagation()}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {pendingWarning && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[130] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
                >
                  <motion.div
                    initial={{ scale: 0.9, y: 20, opacity: 0 }}
                    animate={{ scale: 1, y: 0, opacity: 1 }}
                    exit={{ scale: 0.92, y: 16, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 320, damping: 25 }}
                    className="bg-white rounded-[2.25rem] max-w-lg w-full p-6 sm:p-8 shadow-2xl border-4 border-rose-200 space-y-5"
                  >
                    <div className="flex items-center gap-3 text-rose-700">
                      <div className="w-12 h-12 rounded-2xl bg-rose-100 flex items-center justify-center shrink-0">
                        <FileWarning className="w-6 h-6" />
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider bg-rose-100 px-2.5 py-0.5 rounded-full">
                          เอกสารใบแจ้งเตือนทางการ • {String(pendingWarning.doc_number)}
                        </span>
                        <h3 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
                          {String(pendingWarning.title)}
                        </h3>
                      </div>
                    </div>

                    <div className="font-formal-doc rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs sm:text-sm text-slate-700 space-y-2 leading-relaxed">
                      <p>
                        <strong>เรียน:</strong> {currentEmployee.full_name} ({currentEmployee.emp_code})
                      </p>
                      <p className="text-rose-700 font-bold text-xs">
                        สาเหตุ: {String(pendingWarning.trigger_summary || "-")}
                      </p>
                      <p>{String(pendingWarning.body)}</p>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <label className="font-bold text-slate-700">ข้อความรับทราบ / คำชี้แจงส่งกลับฝ่าย HR</label>
                      <input
                        value={ackNote}
                        onChange={(e) => setAckNote(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={acknowledging}
                      onClick={handleAcknowledgeWarning}
                      className="w-full rounded-full bg-gradient-to-r from-rose-500 to-orange-500 text-white py-3.5 text-xs sm:text-sm font-black shadow-lg flex items-center justify-center gap-2"
                    >
                      <CheckSquare className="w-4 h-4" />
                      {acknowledging ? "กำลังบันทึก..." : "รับทราบและลงชื่อส่งกลับฝ่ายบุคคล"}
                    </button>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </>,
          document.body
        )}
    </div>
  );
}