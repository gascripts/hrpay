"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import {
  getUserNotificationPrefs,
  installAudioUnlocker,
  playNotificationChime,
  setActivePrefsEmployeeId,
  triggerAlertSoundAndNotification,
} from "@/lib/thai-voice";

import {
  Clock,
  LayoutDashboard,
  ShieldCheck,
  Banknote,
  X,
  Bell,
  Download,
  Sparkles,
  CheckCheck,
  UserCircle2,
  Building2,
  LogOut,
  Megaphone,
  Lock,
  KeyRound,
  Users,
  Briefcase,
  FlaskConical,
  Menu,
  MessageCircle,
  ChevronRight,
  ChevronDown,
  AlertCircle,
  BarChart3,
  Smartphone,
  Fingerprint,
} from "lucide-react";
import { startAuthentication } from "@simplewebauthn/browser";
import {
  Announcement,
  AttendanceLog,
  AuditLog,
  Company,
  Department,
  DocumentRequest,
  Employee,
  EmployeeDocument,
  EmployeeLoan,
  EmployeeLocation,
  ExpenseClaim,
  GeofenceLocation,
  Holiday,
  HrActionLog,
  JobApplicant,
  JobPosting,
  KpiEvaluation,
  LeaveRequest,
  LeaveType,
  NotificationItem,
  OvertimeRequest,
  PayrollRecord,
  PayrollSettings,
  PopupToast,
  Shift,
  ShiftRoster,
  ShiftSwapRequest,
  WarningLetter,
  ApprovalWorkflow,
  AllowanceRule,
  OffsiteRequest,
  EvaluationTemplate,
  ProbationEvaluation,
  EmpCodeConfig,
} from "@/types/hr";
import { app as firebaseApp } from "@/lib/firebase";
import { CenterAlertModal } from "@/components/CenterAlertModal";
import { TeamCommsDrawer } from "@/components/TeamCommsDrawer";
import { EmployeeAvatar } from "@/components/EmployeeAvatar";
import { EmployeeNameDisplay } from "@/components/EmployeeNameDisplay";
import { KawaiiAnimeCharacter, CharacterVariant } from "@/components/KawaiiAnimeCharacter";
import { formatEmployeeName } from "@/lib/utils";
import { APP_VERSION, BUILD_TIME } from "@/lib/build-info";
import { getRoleDisplayLabel, resolveEmployeePermissions } from "@/lib/permissions";

const PanelLoadingFallback = () => (
  <div className="glass-card rounded-[2rem] p-12 flex flex-col items-center justify-center gap-4">
    <div className="relative flex items-center justify-center w-12 h-12">
      <span className="absolute inset-0 rounded-full border-4 border-sky-400/25 border-t-sky-500 animate-spin" />
      <span className="w-4 h-4 rounded-full bg-gradient-to-br from-[#17C3D4] to-[#0284C7] animate-pulse" />
    </div>
    <div className="flex items-center gap-1.5">
      <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce [animation-delay:-0.3s]" />
      <span className="w-2 h-2 rounded-full bg-sky-500 animate-bounce [animation-delay:-0.15s]" />
      <span className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce" />
    </div>
  </div>
);

const AttendancePanel = dynamic(
  () => import("@/components/AttendancePanel").then((m) => m.AttendancePanel),
  { loading: PanelLoadingFallback }
);
const AccountProfilePanel = dynamic(
  () => import("@/components/AccountProfilePanel").then((m) => m.AccountProfilePanel),
  { loading: PanelLoadingFallback }
);
const EmployeeDashboard = dynamic(
  () => import("@/components/EmployeeDashboard").then((m) => m.EmployeeDashboard),
  { loading: PanelLoadingFallback }
);
const ManagerSummaryPopup = dynamic(
  () => import("@/components/ManagerSummaryPopup").then((m) => m.ManagerSummaryPopup),
  { ssr: false }
);
const DevicePolicyQuickModal = dynamic(
  () => import("@/components/DevicePolicyQuickModal").then((m) => m.DevicePolicyQuickModal),
  { ssr: false }
);

type TabId = "attendance" | "analytics" | "selfservice" | "employee" | "hr" | "enterprise" | "payroll";
type BannerTab = Exclude<TabId, "attendance">;
type SkyPeriod = "day" | "afternoon" | "night";
type CharacterMood = "greeting" | "working" | "break" | "checkout" | "relax" | "sleeping";

const SESSION_KEY = "hrpay_logged_in_user";
const TAB_KEY = "hrpay_active_tab";
const VALID_TABS: TabId[] = ["attendance", "selfservice", "employee"];
// Build version metadata is imported from @/lib/build-info

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const SKY_THEMES: Record<
  SkyPeriod,
  {
    label: string;
    shellBg: string;
    headerBg: string;
    statusText: string;
    sidebarBg: string;
    isNight: boolean;
  }
> = {
  day: {
    label: "กลางวัน",
    shellBg: "from-[#BFEBF8] via-[#D8F4FC] to-[#B7E7F7]",
    headerBg: "from-[#15BFD2] via-[#28C9DA] to-[#4AD4E1]",
    statusText: "text-slate-800",
    sidebarBg: "bg-white/82 border-white/90 text-slate-800",
    isNight: false,
  },
  afternoon: {
    label: "บ่าย-เย็น",
    shellBg: "from-[#FDE0C0] via-[#FBD0B8] to-[#F7C2BA]",
    headerBg: "from-[#F97316] via-[#FB923C] to-[#FDBA74]",
    statusText: "text-slate-800",
    sidebarBg: "bg-white/82 border-white/90 text-slate-800",
    isNight: false,
  },
  night: {
    label: "กลางคืน",
    shellBg: "from-[#131C3A] via-[#1C2852] to-[#262F61]",
    headerBg: "from-[#0B1126] via-[#1B2550] to-[#312E81]",
    statusText: "text-white",
    sidebarBg: "bg-[#1A244D]/88 border-indigo-300/20 text-white",
    isNight: true,
  },
};

function getAutoPeriod(hour: number): SkyPeriod {
  if (hour >= 6 && hour < 14) return "day";
  if (hour >= 14 && hour < 18) return "afternoon";
  return "night";
}

const NAVBAR_MOOD_META: Record<
  CharacterMood,
  { speech: string; shirt: string; tie: string; hair: string }
> = {
  greeting: { speech: "สวัสดีจ้า~ พร้อมลุย!", shirt: "#E0F2FE", tie: "#0284C7", hair: "#334155" },
  working: { speech: "กำลังทำงานอยู่นะ", shirt: "#FFFFFF", tie: "#F43F5E", hair: "#334155" },
  break: { speech: "พักกินข้าวเติมพลัง", shirt: "#FEF3C7", tie: "#F59E0B", hair: "#334155" },
  checkout: { speech: "เลิกงานแล้ว กลับบ้านกัน!", shirt: "#FCE7F3", tie: "#EC4899", hair: "#334155" },
  relax: { speech: "พักผ่อนสบายๆ ชิลล์ๆ", shirt: "#DCFCE7", tie: "#10B981", hair: "#334155" },
  sleeping: { speech: "Zzz... ฝันดีนะ", shirt: "#E0E7FF", tie: "#6366F1", hair: "#1E1B4B" },
};

function NavbarMoodCharacter({ mood }: { mood: CharacterMood }) {
  const s = NAVBAR_MOOD_META[mood];
  return (
    <div className="inline-flex items-center gap-1.5 select-none shrink-0 pl-1">
      <svg viewBox="0 0 120 110" className="w-12 h-12 sm:w-14 sm:h-14 drop-shadow-md overflow-visible" fill="none">
        <ellipse cx="60" cy="98" rx="34" ry="7" fill="rgba(15,23,42,0.14)" />
        <path d="M32 44 C30 22, 90 22, 88 44 L92 66 C82 72, 38 72, 28 66 Z" fill={s.hair} />
        <path d="M38 68 C38 60, 82 60, 82 68 L86 95 L34 95 Z" fill={s.shirt} stroke="#334155" strokeWidth="2.4" />
        {mood !== "sleeping" && (
          <path d="M56 66 L64 66 L62 82 L60 85 L58 82 Z" fill={s.tie} />
        )}

        <g className={mood === "working" ? "animate-mascotBounce" : ""}>
          <circle cx="60" cy="44" r="22" fill="#FFE4D6" stroke="#334155" strokeWidth="2.4" />
          <path d="M37 42 C38 22, 82 22, 83 42 C76 35, 70 36, 66 41 C62 34, 54 34, 50 41 C45 36, 41 37, 37 42 Z" fill={s.hair} />
          <ellipse cx="47" cy="49" rx="3.5" ry="2" fill="#FDA4AF" opacity="0.85" />
          <ellipse cx="73" cy="49" rx="3.5" ry="2" fill="#FDA4AF" opacity="0.85" />

          {mood === "sleeping" ? (
            <>
              <path d="M46 46 Q51 49 55 46" stroke="#1E293B" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M65 46 Q69 49 74 46" stroke="#1E293B" strokeWidth="2.4" strokeLinecap="round" />
            </>
          ) : mood === "checkout" || mood === "break" ? (
            <>
              <path d="M47 45 Q51 40 55 45" stroke="#1E293B" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M65 45 Q69 40 73 45" stroke="#1E293B" strokeWidth="2.4" strokeLinecap="round" />
            </>
          ) : (
            <g className="animate-blink" style={{ transformOrigin: "60px 45px" }}>
              <circle cx="51" cy="45" r="2.9" fill="#1E293B" />
              <circle cx="50" cy="44" r="1" fill="#FFFFFF" />
              <circle cx="69" cy="45" r="2.9" fill="#1E293B" />
              <circle cx="68" cy="44" r="1" fill="#FFFFFF" />
            </g>
          )}

          {mood === "checkout" ? (
            <path d="M55 52 Q60 58 65 52 Z" fill="#FB7185" stroke="#1E293B" strokeWidth="1.6" />
          ) : mood === "sleeping" ? (
            <circle cx="60" cy="54" r="2.4" fill="#FDA4AF" stroke="#1E293B" strokeWidth="1.4" />
          ) : (
            <path d="M56 52 Q60 56 64 52" stroke="#1E293B" strokeWidth="2.2" strokeLinecap="round" />
          )}
        </g>

        {mood === "greeting" && (
          <g className="animate-waveHand" style={{ transformOrigin: "34px 72px" }}>
            <path d="M36 74 Q20 58 24 44" stroke="#FFE4D6" strokeWidth="7" strokeLinecap="round" />
            <circle cx="24" cy="43" r="5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
          </g>
        )}

        {mood === "working" && (
          <>
            <rect x="34" y="82" width="52" height="16" rx="4" fill="#38BDF8" stroke="#0F172A" strokeWidth="2" />
            <circle cx="60" cy="90" r="2.5" fill="#FFFFFF" />
          </>
        )}

        {mood === "break" && (
          <g transform="translate(68, 72)">
            <path d="M2 12 C2 22, 28 22, 28 12 Z" fill="#FB923C" stroke="#334155" strokeWidth="2" />
            <ellipse cx="15" cy="12" rx="13" ry="4" fill="#FFFFFF" stroke="#334155" strokeWidth="1.8" />
            <path d="M22 4 L12 12 M26 6 L16 13" stroke="#78350F" strokeWidth="2" strokeLinecap="round" />
          </g>
        )}

        {mood === "checkout" && (
          <g className="animate-mascotBounce">
            <path d="M36 72 Q22 56 26 42" stroke="#FFE4D6" strokeWidth="7" strokeLinecap="round" />
            <circle cx="26" cy="41" r="5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
            <path d="M84 72 Q98 56 94 42" stroke="#FFE4D6" strokeWidth="7" strokeLinecap="round" />
            <circle cx="94" cy="41" r="5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
          </g>
        )}

        {mood === "relax" && (
          <g transform="translate(76, 72)">
            <rect x="0" y="6" width="15" height="15" rx="3.5" fill="#FDE68A" stroke="#334155" strokeWidth="1.8" />
            <path d="M15 10 C20 10, 20 18, 15 18" stroke="#334155" strokeWidth="1.8" />
            <path d="M5 2 Q7 -2 5 -5 M10 2 Q12 -2 10 -5" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" className="animate-pulse" />
          </g>
        )}

        {mood === "sleeping" && (
          <g className="animate-pulse">
            <text x="84" y="28" fontSize="14" fontWeight="900" fill="#818CF8">Z</text>
            <text x="95" y="18" fontSize="10" fontWeight="900" fill="#A5B4FC">z</text>
          </g>
        )}
      </svg>

      <span className="hidden md:inline-block rounded-full bg-white/95 text-slate-700 border border-sky-200 px-2.5 py-1 text-[10px] font-extrabold shadow-xs whitespace-nowrap">
        {s.speech}
      </span>
    </div>
  );
}

const TAB_BANNER_META: Record<
  BannerTab,
  {
    title: string;
    subtitle: string;
    badge: string;
    gradient: string;
    character: CharacterVariant;
  }
> = {
  analytics: {
    title: "แดชบอร์ดสรุปการลงเวลา ขาด ลา มาสาย",
    subtitle: "วิเคราะห์ข้อมูลรายวัน รายสัปดาห์ รายเดือน แยกแผนก พร้อมส่งออก CSV / PDF",
    badge: "ANALYTICS",
    gradient: "from-indigo-500 via-sky-500 to-cyan-500",
    character: "enterprise",
  },
  selfservice: {
    title: "บัญชี / โปรไฟล์ & บริการตนเอง (24/7)",
    subtitle: "จัดการข้อมูลส่วนตัว เอกสาร สลิปเงินเดือน และบริการพนักงานครบวงจร",
    badge: "MY PROFILE",
    gradient: "from-sky-400 via-cyan-400 to-indigo-400",
    character: "profile",
  },
  employee: {
    title: "แดชบอร์ด & ระบบลางาน",
    subtitle: "สรุปวันทำงาน โควตาวันลา และยื่นคำขอลาออนไลน์",
    badge: "LEAVE & SUMMARY",
    gradient: "from-pink-400 via-rose-400 to-amber-400",
    character: "leave",
  },
  hr: {
    title: "ศูนย์ควบคุม HR & พิกัด GPS",
    subtitle: "จัดการพนักงาน แผนก กะงาน กำหนด OT และอนุมัติคำขอ",
    badge: "HR CONTROL",
    gradient: "from-indigo-500 via-violet-500 to-fuchsia-500",
    character: "hr",
  },
  enterprise: {
    title: "ศูนย์บริหารองค์กร & ATS",
    subtitle: "ตารางกะ ประกาศองค์กร KPI ประเมินผล และสรรหาบุคลากร",
    badge: "ENTERPRISE HUB",
    gradient: "from-cyan-500 via-blue-500 to-indigo-500",
    character: "enterprise",
  },
  payroll: {
    title: "ระบบเงินเดือน & Payroll",
    subtitle: "คำนวณเงินเดือน โอที เบี้ยเลี้ยง ประกันสังคม และสลิปอัตโนมัติ",
    badge: "PAYROLL ENGINE",
    gradient: "from-emerald-400 via-teal-500 to-cyan-500",
    character: "payroll",
  },
};

function AnimeTabBanner({
  tabId,
  userName,
}: {
  tabId: BannerTab;
  userName: string;
}) {
  const meta = TAB_BANNER_META[tabId];
  return (
    <div
      className={`relative overflow-hidden rounded-[2.25rem] bg-gradient-to-r ${meta.gradient} p-5 sm:p-6 text-white shadow-[0_14px_32px_rgba(14,165,233,0.22)] border-2 border-white/85 mb-5`}
    >
      <svg
        viewBox="0 0 600 90"
        className="pointer-events-none absolute inset-x-0 bottom-0 w-[115%] h-16 opacity-35 animate-animeWave"
        preserveAspectRatio="none"
      >
        <path
          d="M0,45 C120,85 240,10 380,50 C480,80 550,25 600,45 L600,90 L0,90 Z"
          fill="#FFFFFF"
        />
      </svg>
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-3 left-10 w-4 h-4 animate-petal" fill="none">
        <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill="#FBCFE8" />
      </svg>
      <svg viewBox="0 0 20 20" className="pointer-events-none absolute top-4 right-28 w-3.5 h-3.5 animate-twinkle" fill="none">
        <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill="#FEF08A" />
      </svg>

      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/25 backdrop-blur-md border border-white/40 px-3 py-0.5 text-[10px] font-black tracking-wider">
            <Sparkles className="w-3 h-3 text-amber-200" />
            {meta.badge}
          </span>
          <h2 className="text-lg sm:text-2xl font-black tracking-tight truncate drop-shadow-xs">
            {meta.title}
          </h2>
          <p className="text-xs font-bold text-white/90 truncate">
            {meta.subtitle} • {userName}
          </p>
        </div>

        <div className="shrink-0">
          <KawaiiAnimeCharacter variant={meta.character} />
        </div>
      </div>
    </div>
  );
}

function KawaiiSun({ warm }: { warm: boolean }) {
  const coreColor = warm ? "#FB923C" : "#FDE047";
  const ringColor = warm ? "#FDBA74" : "#FEF08A";
  const rayColor = warm ? "#F97316" : "#FACC15";
  return (
    <svg viewBox="0 0 96 96" className="w-16 h-16 sm:w-20 sm:h-20 drop-shadow-[0_0_16px_rgba(250,204,21,0.65)]" fill="none">
      <g className="animate-spinSlow" style={{ transformOrigin: "48px 48px" }}>
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <rect key={deg} x="45" y="4" width="6" height="14" rx="3" fill={rayColor} transform={`rotate(${deg} 48 48)`} />
        ))}
      </g>
      <circle cx="48" cy="48" r="28" fill={ringColor} opacity="0.55" />
      <circle cx="48" cy="48" r="22" fill={coreColor} stroke="#FFFFFF" strokeWidth="2.5" />
      <g className="animate-blink" style={{ transformOrigin: "48px 46px" }}>
        <circle cx="41" cy="45" r="2.5" fill="#7C2D12" />
        <circle cx="55" cy="45" r="2.5" fill="#7C2D12" />
      </g>
      <circle cx="36" cy="50" r="3" fill="#FB7185" opacity="0.7" />
      <circle cx="60" cy="50" r="3" fill="#FB7185" opacity="0.7" />
      <path d="M44 51 Q48 55 52 51" stroke="#7C2D12" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function KawaiiMoon() {
  return (
    <svg viewBox="0 0 96 96" className="w-16 h-16 sm:w-20 sm:h-20 drop-shadow-[0_0_18px_rgba(253,224,71,0.55)] animate-floatPin" fill="none">
      <path d="M60 18 C40 20 26 36 28 56 C30 72 44 82 62 78 C50 74 44 62 45 48 C46 34 52 24 60 18 Z" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M35 52 Q38 55 41 52" stroke="#713F12" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="34" cy="56" r="2.5" fill="#FDA4AF" opacity="0.8" />
      <path d="M68 28 L70 22 L72 28 L78 30 L72 32 L70 38 L68 32 L62 30 Z" fill="#FDE047" className="animate-twinkle" />
    </svg>
  );
}

function KawaiiTabIcon({ tabId, active }: { tabId: TabId; active: boolean }) {
  switch (tabId) {
    case "attendance":
      return (
        <svg viewBox="0 0 56 56" className={`w-7 h-7 ${active ? "animate-clockRing" : ""}`} fill="none">
          <circle cx="14" cy="14" r="6" fill="#FDE047" stroke="#0E7490" strokeWidth="2.8" />
          <circle cx="42" cy="14" r="6" fill="#FDE047" stroke="#0E7490" strokeWidth="2.8" />
          <circle cx="28" cy="30" r="18" fill="#FFFFFF" stroke="#0E7490" strokeWidth="3" />
          <path d="M28 19 V30 L35 33" stroke="#06B6D4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="19" cy="34" r="2.5" fill="#FDA4AF" />
          <circle cx="37" cy="34" r="2.5" fill="#FDA4AF" />
          <path d="M24 38 Q28 41.5 32 38" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case "selfservice":
      return (
        <svg viewBox="0 0 48 48" className={`w-6 h-6 ${active ? "animate-mascotBounce" : ""}`} fill="none">
          <circle cx="24" cy="24" r="19" fill={active ? "#E0E7FF" : "#F1F5F9"} stroke={active ? "#06B6D4" : "#94A3B8"} strokeWidth="2.8" />
          <path d="M14 20 L13 11 L21 16 Z" fill="#FFFBEB" stroke="#0F172A" strokeWidth="2" />
          <path d="M34 20 L35 11 L27 16 Z" fill="#FFFBEB" stroke="#0F172A" strokeWidth="2" />
          <circle cx="24" cy="26" r="11" fill="#FFFBEB" stroke="#0F172A" strokeWidth="2.2" />
          <circle cx="20" cy="25" r="1.7" fill="#0F172A" />
          <circle cx="28" cy="25" r="1.7" fill="#0F172A" />
          <circle cx="17" cy="28" r="2" fill="#FDA4AF" />
          <circle cx="31" cy="28" r="2" fill="#FDA4AF" />
          <path d="M22 29 Q24 31 26 29" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case "employee":
      return (
        <svg viewBox="0 0 48 48" className={`w-6 h-6 ${active ? "animate-mascotBounce" : ""}`} fill="none">
          <rect x="6" y="13" width="36" height="25" rx="7" fill={active ? "#FCE7F3" : "#F1F5F9"} stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.8" />
          <path d="M8 16 L24 27 L40 16" stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="16" cy="31" r="1.6" fill={active ? "#0F172A" : "#64748B"} />
          <circle cx="32" cy="31" r="1.6" fill={active ? "#0F172A" : "#64748B"} />
          <path d="M22 32 Q24 34 26 32" stroke={active ? "#0F172A" : "#64748B"} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "hr":
      return (
        <svg viewBox="0 0 48 48" className={`w-6 h-6 ${active ? "animate-mascotBounce" : ""}`} fill="none">
          <path d="M24 6 L39 12 V24 C39 33 32 39 24 42 C16 39 9 33 9 24 V12 L24 6 Z" fill={active ? "#FEF08A" : "#F1F5F9"} stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.8" strokeLinejoin="round" />
          <circle cx="19" cy="23" r="2" fill="#0F172A" />
          <circle cx="29" cy="23" r="2" fill="#0F172A" />
          <path d="M21 28 Q24 31 27 28" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case "enterprise":
      return (
        <svg viewBox="0 0 48 48" className={`w-6 h-6 ${active ? "animate-mascotBounce" : ""}`} fill="none">
          <rect x="10" y="9" width="28" height="31" rx="6" fill={active ? "#BAE6FD" : "#F1F5F9"} stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.8" />
          <rect x="16" y="16" width="5" height="5" rx="1.5" fill={active ? "#0E7490" : "#94A3B8"} />
          <rect x="27" y="16" width="5" height="5" rx="1.5" fill={active ? "#0E7490" : "#94A3B8"} />
          <path d="M20 29 Q24 33 28 29" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case "payroll":
      return (
        <svg viewBox="0 0 48 48" className={`w-6 h-6 ${active ? "animate-mascotBounce" : ""}`} fill="none">
          <circle cx="24" cy="25" r="17" fill={active ? "#FBCFE8" : "#F1F5F9"} stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.8" />
          <text x="24" y="30" textAnchor="middle" fontSize="16" fontWeight="900" fill={active ? "#0E7490" : "#64748B"}>
            ฿
          </text>
        </svg>
      );
    case "analytics":
      return (
        <svg viewBox="0 0 48 48" className={`w-6 h-6 ${active ? "animate-mascotBounce" : ""}`} fill="none">
          <rect x="8" y="8" width="32" height="32" rx="8" fill={active ? "#E0E7FF" : "#F1F5F9"} stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.8" />
          <rect x="15" y="24" width="4" height="9" rx="1.5" fill={active ? "#0284C7" : "#94A3B8"} />
          <rect x="22" y="18" width="4" height="15" rx="1.5" fill={active ? "#06B6D4" : "#94A3B8"} />
          <rect x="29" y="14" width="4" height="19" rx="1.5" fill={active ? "#6366F1" : "#94A3B8"} />
        </svg>
      );
  }
}

function DynamicSkyBackground({ period }: { period: SkyPeriod }) {
  const cloudFill = period === "night" ? "#3B4A7A" : period === "afternoon" ? "#FFF7ED" : "#FFFFFF";
  const cloudOpacity = period === "night" ? "opacity-50" : "opacity-80";

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {period === "night" && (
        <>
          <span className="absolute top-[16%] left-[12%] text-yellow-200 text-xs animate-twinkle">✦</span>
          <span className="absolute top-[24%] right-[14%] text-sky-200 text-sm animate-twinkle" style={{ animationDelay: "0.6s" }}>★</span>
          <span className="absolute top-[52%] left-[28%] text-yellow-100 text-[10px] animate-twinkle" style={{ animationDelay: "1.2s" }}>✦</span>
          <span className="absolute top-[68%] right-[22%] text-amber-200 text-xs animate-twinkle" style={{ animationDelay: "1.8s" }}>★</span>
        </>
      )}
      <div className={`absolute top-[14%] left-[4%] ${cloudOpacity} animate-cloud`}>
        <svg width="130" height="60" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
      <div className={`absolute top-[42%] right-[4%] ${cloudOpacity} animate-cloud-slow`}>
        <svg width="120" height="56" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
      <div className={`hidden md:block absolute top-[24%] left-[46%] ${cloudOpacity} animate-cloud-slow`} style={{ animationDelay: "0.9s" }}>
        <svg width="110" height="52" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
      <div className={`absolute bottom-20 left-[14%] ${cloudOpacity} animate-cloud`} style={{ animationDelay: "1.6s" }}>
        <svg width="100" height="46" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
    </div>
  );
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("attendance");
  const [subTabs, setSubTabs] = useState<Partial<Record<TabId, string>>>({
    selfservice: "payslips",
    hr: "company",
    enterprise: "recruitment",
    payroll: "dashboard",
  });
  const [expandedMenu, setExpandedMenu] = useState<TabId | null>("attendance");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commsOpen, setCommsOpen] = useState(false);
  const [commsTargetPeerId, setCommsTargetPeerId] = useState<number | null>(null);
  const [commsCounts, setCommsCounts] = useState<{ unread: number; tasks: number }>({ unread: 0, tasks: 0 });
  const [notifOpen, setNotifOpen] = useState(false);
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentHour, setCurrentHour] = useState<number>(9);
  const [todayStr, setTodayStr] = useState<string>("");

  const [loggedInUser, setLoggedInUser] = useState<Employee | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [popupAnnouncement, setPopupAnnouncement] = useState<Announcement | null>(null);
  const [managerSummaryOpen, setManagerSummaryOpen] = useState(false);

  const [loginCode, setLoginCode] = useState<string>("EMP-0001");
  const [loginPin, setLoginPin] = useState<string>("123456");
  const [loginError, setLoginError] = useState<string>("");
  const [loggingIn, setLoggingIn] = useState<boolean>(false);
  const [passkeyLoggingIn, setPasskeyLoggingIn] = useState<boolean>(false);

  useEffect(() => {
    try {
      const savedPasskeyEmp = localStorage.getItem("hrpay_last_passkey_emp");
      if (savedPasskeyEmp) {
        setLoginCode(savedPasskeyEmp);
      }
    } catch {
      // ignore
    }

    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const lineLoginToken = url.searchParams.get("line_login");
    const lineError = url.searchParams.get("line_error");
    const lineLinked = url.searchParams.get("line_linked");

    if (lineLinked === "1") {
      url.searchParams.delete("line_linked");
      window.history.replaceState(null, "", url.toString());
      setLoginError("");
      try {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const k = sessionStorage.key(i);
          if (k && k.startsWith("hrpay_boot_v1_")) {
            sessionStorage.removeItem(k);
          }
        }
      } catch {
        // ignore
      }
      setTimeout(() => {
        notify("เชื่อมต่อบัญชี LINE เรียบร้อยแล้ว ✓", "สามารถเข้าสู่ระบบด้วย LINE และรับ/อนุมัติใบลาผ่าน LINE OA ได้ทันที", "success");
      }, 300);
    } else if (lineError) {
      url.searchParams.delete("line_error");
      window.history.replaceState(null, "", url.toString());
      const errMap: Record<string, string> = {
        not_configured: "ยังไม่ได้ตั้งค่า LINE Login Channel ในระบบ HR Control Panel",
        not_linked: "บัญชี LINE นี้ยังไม่ได้ผูกกับรหัสพนักงาน กรุณาล็อกอินด้วย PIN แล้วกด 'เชื่อมต่อ LINE' ในหน้าโปรไฟล์ก่อน",
        resigned: "บัญชีพนักงานนี้พ้นสภาพแล้ว ไม่สามารถเข้าสู่ระบบได้",
        cancelled: "ยกเลิกการเข้าสู่ระบบด้วย LINE",
        link_expired: "ลิงก์เชื่อมต่อ LINE หมดอายุแล้ว กรุณากด 'เชื่อมต่อ LINE' ใหม่อีกครั้ง",
        already_linked: "บัญชี LINE นี้ถูกผูกกับพนักงานท่านอื่นอยู่แล้ว",
      };
      setLoginError(errMap[lineError] || `เข้าสู่ระบบด้วย LINE ไม่สำเร็จ (${lineError})`);
    } else if (lineLoginToken) {
      url.searchParams.delete("line_login");
      window.history.replaceState(null, "", url.toString());
      setLoggingIn(true);
      fetch("/api/auth/line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "exchange_login_token", loginToken: lineLoginToken }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.ok && data.employee) {
            const user: Employee = data.employee;
            try {
              localStorage.setItem(SESSION_KEY, JSON.stringify(user));
              localStorage.setItem(TAB_KEY, "attendance");
            } catch {
              // ignore
            }
            setLoggedInUser(user);
            setActiveTab("attendance");
          } else {
            setLoginError(data?.error || "เข้าสู่ระบบด้วย LINE ไม่สำเร็จ");
          }
        })
        .catch(() => setLoginError("ไม่สามารถเชื่อมต่อ LINE Login ได้"))
        .finally(() => setLoggingIn(false));
    }
  }, []);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [locations, setLocations] = useState<GeofenceLocation[]>([]);
  const [employeeLocations, setEmployeeLocations] = useState<EmployeeLocation[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([]);
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings | null>(null);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
  const [documentRequests, setDocumentRequests] = useState<DocumentRequest[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [overtimeRequests, setOvertimeRequests] = useState<OvertimeRequest[]>([]);
  const [expenseClaims, setExpenseClaims] = useState<ExpenseClaim[]>([]);
  const [shiftRosters, setShiftRosters] = useState<ShiftRoster[]>([]);
  const [shiftSwaps, setShiftSwaps] = useState<ShiftSwapRequest[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [employeeDocuments, setEmployeeDocuments] = useState<EmployeeDocument[]>([]);
  const [hrActions, setHrActions] = useState<HrActionLog[]>([]);
  const [warningLetters, setWarningLetters] = useState<WarningLetter[]>([]);
  const [employeeLoans, setEmployeeLoans] = useState<EmployeeLoan[]>([]);
  const [kpiEvaluations, setKpiEvaluations] = useState<KpiEvaluation[]>([]);
  const [jobPostings, setJobPostings] = useState<JobPosting[]>([]);
  const [jobApplicants, setJobApplicants] = useState<JobApplicant[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [approvalWorkflows, setApprovalWorkflows] = useState<ApprovalWorkflow[]>([]);
  const [allowanceRules, setAllowanceRules] = useState<AllowanceRule[]>([]);
  const [offsiteRequests, setOffsiteRequests] = useState<OffsiteRequest[]>([]);
  const [evaluationTemplates, setEvaluationTemplates] = useState<EvaluationTemplate[]>([]);
  const [probationEvaluations, setProbationEvaluations] = useState<ProbationEvaluation[]>([]);
  const [empCodeConfig, setEmpCodeConfig] = useState<EmpCodeConfig | null>(null);

  const [toasts, setToasts] = useState<PopupToast[]>([]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const photoReminderShownRef = useRef(false);
  const bootstrappedRef = useRef(false);
  const isFetchingBootstrapRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<number> | null>(null);

  const notify = useCallback(
    (title: string, message: string, type: PopupToast["type"] = "info") => {
      const prefs = getUserNotificationPrefs();
      if (prefs.browserSound) {
        const tone = type === "error" || type === "warning" ? "warning" : type === "success" ? "success" : "info";
        void playNotificationChime(tone, false);
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ id, title, message, type }, ...prev].slice(0, 3));

      const duration = type === "error" || type === "warning" ? 4500 : 2500;
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyBootstrapPayload = useCallback(
    (data: Record<string, unknown>) => {
      setCompanies((data.companies as Company[]) || []);
      setEmployees((data.employees as Employee[]) || []);
      setDepartments((data.departments as Department[]) || []);
      setShifts((data.shifts as Shift[]) || []);
      setLocations((data.locations as GeofenceLocation[]) || []);
      setEmployeeLocations((data.employeeLocations as EmployeeLocation[]) || []);
      setHolidays((data.holidays as Holiday[]) || []);
      setLeaveTypes((data.leaveTypes as LeaveType[]) || []);
      setLeaveRequests((data.leaveRequests as LeaveRequest[]) || []);
      setAttendanceLogs((data.attendanceLogs as AttendanceLog[]) || []);
      setPayrollSettings((data.payrollSettings as PayrollSettings) || null);
      setPayrollRecords((data.payrollRecords as PayrollRecord[]) || []);
      setDocumentRequests((data.documentRequests as DocumentRequest[]) || []);
      const nextNotifs = (data.notifications as NotificationItem[]) || [];
      setNotifications(nextNotifs);
      if (seenNotifIdsRef.current === null) {
        seenNotifIdsRef.current = new Set(nextNotifs.map((n) => Number(n.id)));
      }
      setOvertimeRequests((data.overtimeRequests as OvertimeRequest[]) || []);
      setExpenseClaims((data.expenseClaims as ExpenseClaim[]) || []);
      setShiftRosters((data.shiftRosters as ShiftRoster[]) || []);
      setShiftSwaps((data.shiftSwaps as ShiftSwapRequest[]) || []);
      setAnnouncements((data.announcements as Announcement[]) || []);
      setEmployeeDocuments((data.employeeDocuments as EmployeeDocument[]) || []);
      setHrActions((data.hrActions as HrActionLog[]) || []);
      setWarningLetters((data.warningLetters as WarningLetter[]) || []);
      setEmployeeLoans((data.employeeLoans as EmployeeLoan[]) || []);
      setKpiEvaluations((data.kpiEvaluations as KpiEvaluation[]) || []);
      setJobPostings((data.jobPostings as JobPosting[]) || []);
      setJobApplicants((data.jobApplicants as JobApplicant[]) || []);
      setAuditLogs((data.auditLogs as AuditLog[]) || []);
      setApprovalWorkflows((data.approvalWorkflows as ApprovalWorkflow[]) || []);
      setAllowanceRules((data.allowanceRules as AllowanceRule[]) || []);
      setOffsiteRequests((data.offsiteRequests as OffsiteRequest[]) || []);
      setEvaluationTemplates((data.evaluationTemplates as EvaluationTemplate[]) || []);
      setProbationEvaluations((data.probationEvaluations as ProbationEvaluation[]) || []);
      setEmpCodeConfig((data.empCodeConfig as EmpCodeConfig) || null);
    },
    []
  );

  const loadBootstrap = useCallback(
    async (silent = false, forceFresh = false) => {
      if (isFetchingBootstrapRef.current) return;
      isFetchingBootstrapRef.current = true;
      if (!silent) setLoading(true);

      try {
        let userIdQ = "";
        let roleQ = "";
        try {
          const rawSession = localStorage.getItem(SESSION_KEY);
          if (rawSession) {
            const parsed = JSON.parse(rawSession);
            if (parsed?.id) userIdQ = String(parsed.id);
            if (parsed?.role) roleQ = String(parsed.role);
          }
        } catch {
          // ignore
        }
        const qs = new URLSearchParams();
        if (userIdQ) qs.set("employeeId", userIdQ);
        qs.set("scope", "employee");
        if (forceFresh) qs.set("fresh", "1");
        const url = `/api/bootstrap${qs.toString() ? `?${qs.toString()}` : ""}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "โหลดข้อมูลไม่สำเร็จ");
        }
        applyBootstrapPayload(data);

        if (userIdQ) {
          try {
            sessionStorage.setItem(`hrpay_emp_boot_v2_${userIdQ}`, JSON.stringify(data));
          } catch {
            // ignore quota errors
          }
        }

        setLoggedInUser((prev) => {
          if (!prev) return null;
          const fresh = (data.employees || []).find((e: Employee) => Number(e.id) === Number(prev.id)) || prev;
          if (fresh.status === "resigned" || fresh.employment_status === "resigned") {
            try {
              localStorage.removeItem(SESSION_KEY);
              sessionStorage.removeItem(`hrpay_boot_v1_${prev.id}`);
            } catch {
              // ignore
            }
            notify(
              "บัญชีพ้นสภาพพนักงานแล้ว",
              "การลาออกของท่านมีผลสมบูรณ์แล้ว ระบบปิดสิทธิ์การเข้าใช้งานเรียบร้อย",
              "warning"
            );
            return null;
          }
          try {
            localStorage.setItem(SESSION_KEY, JSON.stringify(fresh));
          } catch {
            // ignore
          }
          return fresh;
        });
      } catch (err) {
        notify(
          "เชื่อมต่อฐานข้อมูลไม่สำเร็จ",
          err instanceof Error ? err.message : "กรุณาตรวจสอบ DATABASE_URL",
          "error"
        );
      } finally {
        isFetchingBootstrapRef.current = false;
        setLoading(false);
      }
    },
    [notify, applyBootstrapPayload]
  );

  // Restore session & activeTab from localStorage once on mount + install desktop audio unlocker
  useEffect(() => {
    void firebaseApp?.name;
    installAudioUnlocker();
    if (bootstrappedRef.current) return;
    bootstrappedRef.current = true;

    try {
      const savedTab = localStorage.getItem(TAB_KEY) as TabId | null;
      if (savedTab && VALID_TABS.includes(savedTab)) {
        setActiveTab(savedTab);
        setExpandedMenu(savedTab);
      }
      const saved = localStorage.getItem(SESSION_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Employee;
        if (parsed?.id) {
          setLoggedInUser(parsed);
          setActivePrefsEmployeeId(parsed.id);
          let hasCachedBoot = false;
          try {
            const cachedRaw = sessionStorage.getItem(`hrpay_emp_boot_v2_${parsed.id}`);
            if (cachedRaw) {
              const cachedData = JSON.parse(cachedRaw);
              if (cachedData?.ok) {
                applyBootstrapPayload(cachedData);
                hasCachedBoot = true;
              }
            }
          } catch {
            // ignore
          }
          loadBootstrap(hasCachedBoot);
        }
      }
    } catch {
      // ignore
    } finally {
      setAuthChecked(true);
    }
  }, [loadBootstrap, applyBootstrapPayload]);

  // อัปเดตข้อมูลอัตโนมัติเมื่อสลับกลับมาที่แอป PWA, กลับมาออนไลน์ หรือทุก 60 วินาที
  useEffect(() => {
    if (!loggedInUser) return;
    let lastAutoSync = Date.now();

    const triggerAutoRefresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastAutoSync < 15_000) return;
      lastAutoSync = Date.now();
      void loadBootstrap(true);
    };

    const onVisibility = () => triggerAutoRefresh();
    const onFocus = () => triggerAutoRefresh();
    const onOnline = () => {
      lastAutoSync = 0;
      triggerAutoRefresh();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        void loadBootstrap(true);
      }
    }, 60_000);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      clearInterval(timer);
    };
  }, [loggedInUser, loadBootstrap]);

  // SW registration & auto-update handled globally by PwaAutoUpdater in layout.tsx

  // สมัครรับ Web Push อัตโนมัติเบื้องหลังเมื่อล็อกอิน (แม้เอาปุ่มออกจาก Navbar แล้ว)
  useEffect(() => {
    if (
      !loggedInUser?.id ||
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      return;
    }

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);

    const urlBase64ToUint8Array = (base64String: string) => {
      const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
      const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
      const rawData = window.atob(base64);
      const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
      for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
      return outputArray;
    };

    (async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();

        if (!sub) {
          if (!vapidKey || (isIos && !isStandalone)) return;
          let perm = Notification.permission;
          if (perm === "default") {
            const promptKey = `hrpay_push_autoprompt_${loggedInUser.id}`;
            if (!sessionStorage.getItem(promptKey)) {
              sessionStorage.setItem(promptKey, "1");
              perm = await Notification.requestPermission();
            }
          }
          if (perm !== "granted") return;
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey),
          });
        }

        await fetch("/api/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "subscribe",
            employeeId: loggedInUser.id,
            subscription: sub.toJSON(),
          }),
        });
      } catch {
        // ignore silent auto-subscribe failure
      }
    })();
  }, [loggedInUser?.id]);

  useEffect(() => {
    setActivePrefsEmployeeId(loggedInUser?.id ?? null);
  }, [loggedInUser?.id]);

  // PWA beforeinstallprompt listener
  useEffect(() => {
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  // Deep-link navigation from Web Push Notification clicks (URL params & SW postMessage)
const applyDeepLinkUrl = useCallback((rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const tabParam = parsed.searchParams.get("tab") as TabId | null;
      const subParam = parsed.searchParams.get("sub");
      const commsParam = parsed.searchParams.get("comms");
      const peerParam = parsed.searchParams.get("peerId");

      if (tabParam === "hr" || tabParam === "analytics" || tabParam === "enterprise" || tabParam === "payroll") {
        const targetAdminTab =
          tabParam === "hr" && subParam === "approvals"
            ? "approvals"
            : tabParam === "hr"
            ? "employees"
            : tabParam === "enterprise"
            ? "compliance_ats"
            : tabParam;
        window.location.href = `/admin?tab=${targetAdminTab}`;
        return;
      }

      if (tabParam && VALID_TABS.includes(tabParam)) {
        setActiveTab(tabParam);
        window.localStorage.setItem(TAB_KEY, tabParam);
        if (subParam) {
          setSubTabs((prev) => ({ ...prev, [tabParam]: subParam }));
        }
      }
      if (commsParam === "chat" || peerParam) {
        setCommsOpen(true);
        if (peerParam && Number(peerParam) > 0) {
          setCommsTargetPeerId(Number(peerParam));
        }
      }

      // ล้าง query ออกจาก URL ทันที เพื่อไม่ให้รีโหลดแล้วเด้งเปิดแชตซ้ำเอง
      if (parsed.search) {
        window.history.replaceState({}, "", window.location.pathname);
      }
    } catch {
      // ignore invalid URL
    }
  }, []);

  const handleNotificationsSync = useCallback(
    (items: NotificationItem[]) => {
      setNotifications(items);
      const prevSeen = seenNotifIdsRef.current;
      const nextSeen = new Set(items.map((n) => Number(n.id)));
      if (prevSeen !== null) {
        const brandNew = items.filter((n) => !n.is_read && !prevSeen.has(Number(n.id)));
        if (brandNew.length > 0) {
          const latest = brandNew[0];
          triggerAlertSoundAndNotification({
            tone: "notification",
            title: latest.title,
            body: latest.message,
            spokenText: latest.title,
          });
          notify(latest.title, latest.message, "info");
        }
      }
      seenNotifIdsRef.current = nextSeen;
    },
    [notify]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.search) {
      applyDeepLinkUrl(window.location.href);
    }
    if (!("serviceWorker" in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "HRPAY_PUSH_NAVIGATE" && event.data?.url) {
        applyDeepLinkUrl(String(event.data.url));
      } else if (event.data?.type === "HRPAY_PUSH_RECEIVED" && event.data?.payload) {
        const p = event.data.payload as { title?: string; body?: string };
        const title = p.title || "มีการแจ้งเตือนใหม่";
        const body = p.body || "";
        triggerAlertSoundAndNotification({
          tone: "notification",
          title,
          body,
          spokenText: title,
        });
        notify(title, body, "info");
      }
    };
    navigator.serviceWorker.addEventListener("message", onSwMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onSwMessage);
  }, [applyDeepLinkUrl, notify]);
  // Version polling handled globally by PwaAutoUpdater in layout.tsx
  // Client-only clock & date updater (safe for Next.js 16 prerender)
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentHour(now.getHours());
      setTodayStr(now.toISOString().slice(0, 10));
    };
    updateClock();
    const timer = setInterval(updateClock, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!loggedInUser || employees.length === 0 || photoReminderShownRef.current) return;
    if (loggedInUser.role === "hr" || loggedInUser.role === "admin") {
      const missingPhotoEmps = employees.filter((e) => {
        const raw = e as unknown as Record<string, unknown>;
        return !String(raw.profile_photo_url || raw.avatar_url || "").trim();
      });
      if (missingPhotoEmps.length > 0) {
        photoReminderShownRef.current = true;
        const sampleNames = missingPhotoEmps
          .slice(0, 4)
          .map((e) => e.full_name)
          .join(", ");
        notify(
          `แจ้งเตือน HR: มีพนักงาน ${missingPhotoEmps.length} คนยังไม่มีรูปโปรไฟล์`,
          `กรุณาอัปโหลดรูปโปรไฟล์ของพนักงานทุกคนให้ครบเพื่อแสดงที่ Navbar และทุกรายการ (${sampleNames}${
            missingPhotoEmps.length > 4 ? " ฯลฯ" : ""
          })`,
          "warning"
        );
      }
    }
  }, [loggedInUser, employees, notify]);

  const handleSelectTab = (tab: TabId) => {
    setActiveTab(tab);
    setExpandedMenu(tab);
    try {
      localStorage.setItem(TAB_KEY, tab);
    } catch {
      // ignore
    }
  };

  const handleSelectWorkflowStep = (tab: TabId, subStepId?: string) => {
    handleSelectTab(tab);
    if (subStepId) {
      setSubTabs((prev) => ({ ...prev, [tab]: subStepId }));
    }
    setMobileMenuOpen(false);
  };

  const handleCommsCountsChange = useCallback((unread: number, tasks: number) => {
    setCommsCounts((prev) => (prev.unread === unread && prev.tasks === tasks ? prev : { unread, tasks }));
  }, []);

  const handleInstallApp = async () => {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        notify("ติดตั้งแอปสำเร็จ!", "เปิดใช้งาน HRPay Pulse จากหน้าจอหลักได้ทันที", "success");
      }
      setInstallPrompt(null);
    } else {
      notify(
        "วิธีติดตั้งเป็นแอป (PWA)",
        "กดเมนูเบราว์เซอร์ (⋮ หรือ แชร์) แล้วเลือก 'เพิ่มลงในหน้าจอหลัก / Install App'",
        "info"
      );
    }
  };

  const markNotificationRead = async (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await fetch("/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_read", notificationId: id }),
    }).catch(() => {});
  };

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  useEffect(() => {
    if (!loggedInUser || employees.length === 0 || !todayStr) return;
    const isManager =
      loggedInUser.role === "supervisor" ||
      loggedInUser.role === "manager" ||
      loggedInUser.role === "hr" ||
      loggedInUser.role === "admin" ||
      employees.some((e) => e.manager_id === loggedInUser.id);
    if (!isManager) return;

    const seenKey = `hrpay_mgr_summary_${loggedInUser.id}_${todayStr}`;
    try {
      if (!sessionStorage.getItem(seenKey)) {
        sessionStorage.setItem(seenKey, "1");
        const timer = setTimeout(() => setManagerSummaryOpen(true), 750);
        return () => clearTimeout(timer);
      }
    } catch {
      // ignore storage errors
    }
  }, [loggedInUser, employees, todayStr]);

  const role = loggedInUser?.role || "employee";

  interface WorkflowStepItem {
    id: string;
    stepNo: number;
    label: string;
    pendingCount?: number;
    pendingLabel?: string;
  }

  interface NavMenuItem {
    id: TabId;
    label: string;
    shortLabel: string;
    workflowHint: string;
    icon: typeof Clock;
    badge?: number;
    steps: WorkflowStepItem[];
  }

  const navItems = useMemo<NavMenuItem[]>(() => {
    const myTodayCheckedIn =
      loggedInUser && todayStr
        ? attendanceLogs.some(
            (l) => Number(l.employee_id) === Number(loggedInUser.id) && String(l.work_date).slice(0, 10) === todayStr
          )
        : true;
    const myPendingLeaves = loggedInUser
      ? leaveRequests.filter((l) => Number(l.employee_id) === Number(loggedInUser.id) && l.status === "pending").length
      : 0;
    const myUnackedWarnings = loggedInUser
      ? warningLetters.filter(
          (w) => Number(w.employee_id) === Number(loggedInUser.id) && !(w as unknown as Record<string, unknown>).acknowledged_at
        ).length
      : 0;

    const missingPhotoCount = employees.filter((e) => {
      const raw = e as unknown as Record<string, unknown>;
      return !String(raw.profile_photo_url || raw.avatar_url || "").trim();
    }).length;

    const pendingLeaveCount = leaveRequests.filter((l) => l.status === "pending").length;
    const pendingOtCount = overtimeRequests.filter((o) => o.status === "pending").length;
    const pendingExpenseCount = expenseClaims.filter((e) => e.status === "pending").length;
    const pendingOffsiteCount = offsiteRequests.filter((o) => o.status === "pending").length;
    const pendingSwapCount = shiftSwaps.filter((s) => s.status === "pending").length;
    const totalPendingApprovals =
      pendingLeaveCount + pendingOtCount + pendingExpenseCount + pendingOffsiteCount + pendingSwapCount;

    const newApplicantsCount = jobApplicants.filter(
      (a) => a.stage === "applied" || a.stage === "testing"
    ).length;

    const probationPendingCount = employees.filter((e) => e.employment_status === "probation").length;
    const uncalculatedPayrollCount = employees.length > 0 && payrollRecords.length === 0 ? 1 : 0;

    const items: NavMenuItem[] = [
      {
        id: "attendance",
        label: "ลงเวลา & กะงาน",
        shortLabel: "ลงเวลา",
        workflowHint: "เช็คอิน → พัก/ทำงาน → ออกงาน/OT",
        icon: Clock,
        badge: !myTodayCheckedIn ? 1 : undefined,
        steps: [
          {
            id: "checkin",
            stepNo: 1,
            label: "เช็คอิน GPS + กล้อง",
            pendingCount: !myTodayCheckedIn ? 1 : 0,
            pendingLabel: !myTodayCheckedIn ? "ยังไม่ลงเวลาวันนี้" : undefined,
          },
        ],
      },
      {
        id: "employee",
        label: "แดชบอร์ด & คำขอลา",
        shortLabel: "ลา/สรุป",
        workflowHint: "สรุปวันทำงาน → ยื่นลา/WFH → รอผล",
        icon: LayoutDashboard,
        badge: myPendingLeaves || undefined,
        steps: [
          {
            id: "leave_status",
            stepNo: 1,
            label: "สรุปเวลา & วันหยุด",
            pendingCount: myPendingLeaves,
            pendingLabel: myPendingLeaves > 0 ? `รออนุมัติ ${myPendingLeaves}` : undefined,
          },
        ],
      },
      {
        id: "selfservice",
        label: "บัญชี & เอกสารฉัน",
        shortLabel: "โปรไฟล์",
        workflowHint: "สลิป → ใบรับรอง → คำร้อง/ใบเตือน",
        icon: UserCircle2,
        badge: myUnackedWarnings || undefined,
        steps: [
          { id: "payslips", stepNo: 1, label: "1. สลิป & รายได้" },
          { id: "certificates", stepNo: 2, label: "2. หนังสือรับรอง" },
          { id: "portfolio", stepNo: 3, label: "3. Portfolio" },
          { id: "wfh_leave", stepNo: 4, label: "4. WFH / ลางาน" },
          { id: "petition", stepNo: 5, label: "5. ลาออก / ร้องเรียน" },
          {
            id: "warnings",
            stepNo: 6,
            label: "6. ใบเตือนของฉัน",
            pendingCount: myUnackedWarnings,
            pendingLabel: myUnackedWarnings > 0 ? `รอรับทราบ ${myUnackedWarnings}` : undefined,
          },
          { id: "profile", stepNo: 7, label: "7. ข้อมูลบัญชี & ติดต่อ" },
          { id: "notifications", stepNo: 8, label: "8. ตั้งค่าการแจ้งเตือนส่วนตัว" },
        ],
      },
    ];
    return items;
  }, [
    role,
    loggedInUser,
    attendanceLogs,
    leaveRequests,
    warningLetters,
    employees,
    overtimeRequests,
    expenseClaims,
    offsiteRequests,
    shiftSwaps,
    jobApplicants,
    payrollRecords,
    todayStr,
  ]);

  const pendingProcesses = useMemo(() => {
    const list: Array<{ tabId: TabId; menuLabel: string; stepId: string; stepLabel: string; count: number; text: string }> = [];
    for (const item of navItems) {
      for (const s of item.steps) {
        if (s.pendingCount && s.pendingCount > 0 && s.pendingLabel) {
          list.push({
            tabId: item.id,
            menuLabel: item.label,
            stepId: s.id,
            stepLabel: s.label,
            count: s.pendingCount,
            text: s.pendingLabel,
          });
        }
      }
    }
    return list;
  }, [navItems]);

  const activePeriod: SkyPeriod = getAutoPeriod(currentHour);
  const sky = SKY_THEMES[activePeriod];

  const characterMood: CharacterMood = useMemo(() => {
    if (!loggedInUser || !todayStr) return "greeting";
    const todayLogs = attendanceLogs.filter(
      (l) => Number(l.employee_id) === Number(loggedInUser.id) && String(l.work_date).slice(0, 10) === todayStr
    );
    const latest = todayLogs[0];

    if (latest?.action_type === "break_out") return "break";
    if (latest?.action_type === "check_in" || latest?.action_type === "break_in") return "working";
    if (latest?.action_type === "check_out") {
      if (currentHour >= 21 || currentHour < 5) return "sleeping";
      if (currentHour >= 19) return "relax";
      return "checkout";
    }
    if (currentHour >= 21 || currentHour < 5) return "sleeping";
    return "greeting";
  }, [loggedInUser, attendanceLogs, currentHour, todayStr]);

  const handleLoginSubmit = async (e: React.FormEvent, presetCode?: string, presetPin?: string) => {
    e.preventDefault();
    const codeInput = (presetCode ?? loginCode).trim();
    const pinInput = (presetPin ?? loginPin).trim();
    setLoginError("");
    setLoggingIn(true);

    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          identifier: codeInput,
          pin: pinInput,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.ok || !data.employee) {
        setLoginError(data.error || "รหัสพนักงานหรือรหัส PIN ไม่ถูกต้อง");
        return;
      }

      const user: Employee = data.employee;
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(user));
        localStorage.setItem(TAB_KEY, "attendance");
      } catch {
        // ignore
      }
      setLoggedInUser(user);
      setActiveTab("attendance");
      notify("เข้าสู่ระบบสำเร็จ", `ยินดีต้อนรับ ${user.full_name} (${user.role.toUpperCase()})`, "success");

      await loadBootstrap(false);
    } catch {
      setLoginError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่");
    } finally {
      setLoggingIn(false);
    }
  };

  const handlePasskeyLogin = async () => {
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      setLoginError("เบราว์เซอร์หรืออุปกรณ์นี้ไม่รองรับการสแกนนิ้วมือ / Face ID");
      return;
    }
    setLoginError("");
    setPasskeyLoggingIn(true);
    try {
      let targetIdentifier = loginCode.trim();
      try {
        const savedPasskeyEmp = localStorage.getItem("hrpay_last_passkey_emp");
        if (!targetIdentifier && savedPasskeyEmp) {
          targetIdentifier = savedPasskeyEmp;
        }
      } catch {
        // ignore
      }

      let optRes = await fetch("/api/auth/passkey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "auth_options",
          identifier: targetIdentifier,
        }),
      });
      let optData = await optRes.json();

      // ถ้ากรอกรหัสที่ยังไม่ได้ผูกไว้ ลองค้นหา Passkey บนเครื่องโดยตรง (Discoverable Credential)
      if ((!optRes.ok || !optData.ok) && targetIdentifier) {
        const fallbackRes = await fetch("/api/auth/passkey", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "auth_options",
            identifier: "",
          }),
        });
        const fallbackData = await fallbackRes.json();
        if (fallbackRes.ok && fallbackData.ok) {
          optRes = fallbackRes;
          optData = fallbackData;
        }
      }

      if (!optRes.ok || !optData.ok) {
        setLoginError(
          optData.error ||
            "ไม่พบลายนิ้วมือที่ผูกไว้ กรุณาเข้าสู่ระบบด้วย PIN แล้วไปผูกในหน้า บัญชี & เอกสารฉัน ก่อน"
        );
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
      if (!verifyRes.ok || !verifyData.ok || !verifyData.employee) {
        setLoginError(verifyData.error || "ยืนยันลายนิ้วมือ / Face ID ไม่สำเร็จ");
        return;
      }

      const user: Employee = verifyData.employee;
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(user));
        localStorage.setItem(TAB_KEY, "attendance");
        localStorage.setItem("hrpay_last_passkey_emp", user.emp_code);
      } catch {
        // ignore
      }
      setLoggedInUser(user);
      setActiveTab("attendance");
      notify(
        "เข้าสู่ระบบด้วยลายนิ้วมือสำเร็จ",
        `ยินดีต้อนรับ ${user.full_name} (${user.role.toUpperCase()})`,
        "success"
      );
      await loadBootstrap(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!msg.toLowerCase().includes("abort") && !msg.toLowerCase().includes("cancel")) {
        setLoginError(msg || "ไม่สามารถสแกนลายนิ้วมือ / Face ID ได้");
      }
    } finally {
      setPasskeyLoggingIn(false);
    }
  };

  const handleLogout = () => {
    try {
      if (loggedInUser?.id) {
        sessionStorage.removeItem(`hrpay_boot_v1_${loggedInUser.id}`);
      }
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(TAB_KEY);
    } catch {
      // ignore
    }
    seenNotifIdsRef.current = null;
    bootstrappedRef.current = false;
    setLoggedInUser(null);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen w-full bg-gradient-to-b from-[#BFEBF8] via-[#D8F4FC] to-[#B7E7F7] flex flex-col items-center justify-center gap-4">
        <div className="relative flex items-center justify-center w-16 h-16">
          <span className="absolute inset-0 rounded-full border-4 border-cyan-400/30 border-t-cyan-600 animate-spin" />
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#17C3D4] to-[#0284C7] flex items-center justify-center text-white shadow-xl animate-pulse">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-cyan-500 animate-bounce [animation-delay:-0.3s]" />
          <span className="w-2 h-2 rounded-full bg-sky-500 animate-bounce [animation-delay:-0.15s]" />
          <span className="w-2 h-2 rounded-full bg-indigo-500 animate-bounce" />
        </div>
      </div>
    );
  }

  if (!loggedInUser) {
    return (
      <div
        className={`relative min-h-screen w-full bg-gradient-to-b ${sky.shellBg} transition-colors duration-700 font-sans flex items-center justify-center p-4 overflow-hidden`}
      >
        <style>{`
          @keyframes floatPin { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-7px); } }
          @keyframes blinkEyes { 0%, 92%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
          @keyframes cloudDrift { 0% { transform: translateX(-20px); } 50% { transform: translateX(26px); } 100% { transform: translateX(-20px); } }
          @keyframes twinkleStar { 0%, 100% { transform: scale(0.75) rotate(0deg); opacity: 0.45; } 50% { transform: scale(1.25) rotate(20deg); opacity: 1; } }
          @keyframes mascotBounce { 0%, 100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-4px) scale(1.03); } }
          @keyframes waveHand { 0%, 100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(-4px) rotate(-10deg); } }
          @keyframes spinSlow { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
          @keyframes petalDrift { 0% { transform: translate(-12px, -8px) rotate(0deg); opacity: 0; } 20% { opacity: 0.9; } 80% { opacity: 0.85; } 100% { transform: translate(42px, 26px) rotate(220deg); opacity: 0; } }
          @keyframes animeWave { 0%, 100% { transform: translateX(0px); } 50% { transform: translateX(-18px); } }
          .animate-floatPin { animation: floatPin 2.2s ease-in-out infinite; }
          .animate-blink { animation: blinkEyes 3.8s infinite; }
          .animate-cloud { animation: cloudDrift 9s ease-in-out infinite; }
          .animate-cloud-slow { animation: cloudDrift 13s ease-in-out infinite reverse; }
          .animate-twinkle { animation: twinkleStar 2.4s ease-in-out infinite; }
          .animate-mascotBounce { animation: mascotBounce 1.8s ease-in-out infinite; }
          .animate-waveHand { animation: waveHand 1.1s ease-in-out infinite; }
          .animate-spinSlow { animation: spinSlow 24s linear infinite; }
          .animate-petal { animation: petalDrift 5.5s ease-in-out infinite; }
          .animate-animeWave { animation: animeWave 6s ease-in-out infinite; }
        `}</style>

        <DynamicSkyBackground period={activePeriod} />
        <CenterAlertModal toasts={toasts} onDismiss={dismissToast} />

        <div className="pointer-events-none fixed top-5 right-5 z-0">
          {activePeriod === "night" ? <KawaiiMoon /> : <KawaiiSun warm={activePeriod === "afternoon"} />}
        </div>

        <div className="relative z-10 w-full max-w-md rounded-[2.25rem] bg-white/92 backdrop-blur-xl border-2 border-white shadow-2xl overflow-hidden">
          <div className={`relative bg-gradient-to-r ${sky.headerBg} px-6 pt-6 pb-8 text-white text-center overflow-hidden`}>
            <svg viewBox="0 0 420 70" className="pointer-events-none absolute bottom-0 left-0 w-[112%] h-10 opacity-45 animate-animeWave" preserveAspectRatio="none">
              <path d="M0,38 Q55,14 110,36 T220,34 T330,36 T420,28 L420,70 L0,70 Z" fill="#FFFFFF" />
            </svg>
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-3 left-8 w-4 h-4 animate-petal" fill="none">
              <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill="#FBCFE8" />
            </svg>
            <div className="inline-flex justify-center relative z-10">
              <KawaiiAnimeCharacter variant="profile" />
            </div>
            <h1 className="text-2xl font-black tracking-tight relative z-10">HRPay Pulse</h1>
            <p className="text-xs font-bold text-white/90 mt-0.5 relative z-10">
              ระบบบริหารงานบุคคล & เงินเดือนออนไลน์
            </p>
          </div>

          <div className="p-6 space-y-4">
            {loginError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700 text-center">
                {loginError}
              </div>
            )}

            <form onSubmit={(e) => handleLoginSubmit(e)} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  รหัสพนักงาน หรือ อีเมล
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-cyan-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={loginCode}
                    onChange={(e) => setLoginCode(e.target.value)}
                    placeholder="เช่น EMP-0001"
                    className="w-full rounded-2xl bg-[#F2FAFC] border border-cyan-200 pl-10 pr-4 py-3 text-sm font-black text-slate-900 outline-none focus:border-[#17C3D4] focus:bg-white transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                  รหัส PIN 6 หลัก
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-cyan-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={loginPin}
                    onChange={(e) => setLoginPin(e.target.value)}
                    placeholder="123456"
                    className="w-full rounded-2xl bg-[#F2FAFC] border border-cyan-200 pl-10 pr-4 py-3 text-sm font-black text-slate-900 outline-none focus:border-[#17C3D4] focus:bg-white transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loggingIn || passkeyLoggingIn}
                className="w-full rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] hover:brightness-105 text-white py-3.5 text-sm font-black shadow-lg shadow-cyan-500/30 flex items-center justify-center gap-2 active:scale-95 transition disabled:opacity-60"
              >
                <Lock className="w-4 h-4" />
                <span>{loggingIn ? "กำลังตรวจสอบสิทธิ์..." : "เข้าสู่ระบบ"}</span>
              </button>

              <button
                type="button"
                disabled={loggingIn || passkeyLoggingIn}
                onClick={handlePasskeyLogin}
                className="w-full rounded-full border-2 border-emerald-200 bg-emerald-50/90 hover:bg-emerald-100 text-emerald-800 py-3 text-sm font-black flex items-center justify-center gap-2 active:scale-95 transition disabled:opacity-60"
              >
                <Fingerprint className="w-4 h-4 text-emerald-600" />
                <span>
                  {passkeyLoggingIn
                    ? "กำลังรอสแกนนิ้ว / Face ID..."
                    : "สแกนนิ้วมือ / Face ID เพื่อเข้าสู่ระบบ"}
                </span>
              </button>

              <a
                href="/api/auth/line"
                className="w-full rounded-full bg-[#06C755] hover:brightness-105 text-white py-3 text-sm font-black shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 active:scale-95 transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>เข้าสู่ระบบด้วย LINE</span>
              </a>
            </form>

            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 pt-1">
              <a href="/careers" className="inline-flex items-center gap-1 hover:text-cyan-700">
                <Briefcase className="w-3.5 h-3.5" />
                <span>หน้าสมัครงาน</span>
              </a>
              <a href="/demo" className="inline-flex items-center gap-1 hover:text-indigo-700">
                <FlaskConical className="w-3.5 h-3.5" />
                <span>ทำเนียบ Demo 30 คน</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative min-h-screen w-full bg-gradient-to-b ${sky.shellBg} transition-colors duration-700 font-sans overflow-x-hidden pb-28 lg:pb-10`}
    >
      <style>{`
        @keyframes floatPin { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-7px); } }
        @keyframes navPop { 0% { transform: scale(0.84); } 60% { transform: scale(1.12); } 100% { transform: scale(1); } }
        @keyframes blinkEyes { 0%, 92%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
        @keyframes cloudDrift { 0% { transform: translateX(-20px); } 50% { transform: translateX(26px); } 100% { transform: translateX(-20px); } }
        @keyframes twinkleStar { 0%, 100% { transform: scale(0.75) rotate(0deg); opacity: 0.45; } 50% { transform: scale(1.25) rotate(20deg); opacity: 1; } }
        @keyframes mascotBounce { 0%, 100% { transform: translateY(0) scale(1); } 50% { transform: translateY(-3px) scale(1.03); } }
        @keyframes clockRing { 0%, 82%, 100% { transform: rotate(0deg) scale(1); } 86% { transform: rotate(-10deg) scale(1.08); } 90% { transform: rotate(10deg) scale(1.08); } 94% { transform: rotate(-6deg) scale(1.05); } }
        @keyframes waveHand { 0%, 100% { transform: translateY(0) rotate(0deg); } 50% { transform: translateY(-4px) rotate(-10deg); } }
        @keyframes spinSlow { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes petalDrift { 0% { transform: translate(-12px, -8px) rotate(0deg); opacity: 0; } 20% { opacity: 0.9; } 80% { opacity: 0.85; } 100% { transform: translate(42px, 26px) rotate(220deg); opacity: 0; } }
        @keyframes animeWave { 0%, 100% { transform: translateX(0px); } 50% { transform: translateX(-18px); } }
        .animate-floatPin { animation: floatPin 2.2s ease-in-out infinite; }
        .animate-navPop { animation: navPop 0.32s cubic-bezier(0.34, 1.56, 0.64, 1); }
        .animate-blink { animation: blinkEyes 3.8s infinite; }
        .animate-cloud { animation: cloudDrift 9s ease-in-out infinite; }
        .animate-cloud-slow { animation: cloudDrift 13s ease-in-out infinite reverse; }
        .animate-twinkle { animation: twinkleStar 2.4s ease-in-out infinite; }
        .animate-mascotBounce { animation: mascotBounce 1.8s ease-in-out infinite; }
        .animate-clockRing { animation: clockRing 2.6s ease-in-out infinite; }
        .animate-waveHand { animation: waveHand 1.1s ease-in-out infinite; }
        .animate-spinSlow { animation: spinSlow 24s linear infinite; }
        .animate-petal { animation: petalDrift 5.5s ease-in-out infinite; }
        .animate-petal-slow { animation: petalDrift 7.5s ease-in-out infinite; }
        .animate-animeWave { animation: animeWave 6s ease-in-out infinite; }
      `}</style>

      <DynamicSkyBackground period={activePeriod} />
      <CenterAlertModal toasts={toasts} onDismiss={dismissToast} />

      <AnimatePresence>
        {popupAnnouncement && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white rounded-[2rem] max-w-md w-full p-6 shadow-2xl space-y-4 border border-slate-100"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl app-hr-skin text-white flex items-center justify-center">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-extrabold uppercase text-indigo-600">ประกาศองค์กร</span>
                  <h3 className="font-extrabold text-slate-900 text-base">{popupAnnouncement.title}</h3>
                </div>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">{popupAnnouncement.content}</p>
              <button
                onClick={() => setPopupAnnouncement(null)}
                className="w-full rounded-full bg-slate-900 text-white py-3 text-xs font-extrabold shadow"
              >
                รับทราบและเข้าใช้งาน
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* KAWAII ANIMATED TOP NAVBAR (FIXED, PC & MOBILE) */}
      <header
        className={`no-print fixed top-2 inset-x-3 lg:inset-x-6 z-40 rounded-[2rem] border-2 px-4 py-2 shadow-xl overflow-hidden transition-colors duration-700 ${
          sky.isNight
            ? "border-indigo-300/35 text-white"
            : "border-white text-slate-800"
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-0 z-0 ${
            sky.isNight
              ? "bg-gradient-to-r from-[#1A244D]/92 via-[#282E66]/92 to-[#1B2A54]/92"
              : activePeriod === "afternoon"
              ? "bg-gradient-to-r from-[#FFF1F2]/92 via-[#FFEDD5]/92 to-[#FEF3C7]/92"
              : "bg-gradient-to-r from-[#E0F2FE]/92 via-[#FDF2F8]/92 to-[#EEF2FF]/92"
          } backdrop-blur-xl`}
        >
          <svg
            viewBox="0 0 600 60"
            className="absolute bottom-0 left-0 w-[115%] h-10 opacity-55 animate-animeWave"
            preserveAspectRatio="none"
          >
            <path
              d="M0,32 Q90,10 180,32 T360,30 T540,32 T600,26 L600,60 L0,60 Z"
              fill={sky.isNight ? "#4338CA" : "#BAE6FD"}
              opacity="0.55"
            />
          </svg>
          <svg viewBox="0 0 24 24" className="absolute top-1 left-[28%] w-4 h-4 animate-petal" fill="none">
            <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill="#F9A8D4" />
          </svg>
          <svg viewBox="0 0 20 20" className="absolute top-2 right-[32%] w-3 h-3 animate-twinkle" fill="none">
            <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill="#FACC15" />
          </svg>
        </div>

        <div className="relative z-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="เปิดเมนูหลัก"
              className={`lg:hidden relative p-2 rounded-xl bg-white/95 hover:bg-white text-slate-800 border border-slate-200 shadow-xs active:scale-95 transition shrink-0 ${
                pendingProcesses.length > 0 ? "alert-btn-attention ring-2 ring-rose-300" : ""
              }`}
            >
              <Menu className="w-5 h-5" />
              {pendingProcesses.length > 0 && (
                <span className="alert-badge-pulse absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                  {pendingProcesses.length}
                </span>
              )}
            </button>
            <EmployeeAvatar employee={loggedInUser} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="font-black text-xs sm:text-sm leading-tight min-w-0">
                  <EmployeeNameDisplay employee={loggedInUser} />
                </p>
                <span className="rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white px-2 py-0.5 text-[9px] font-black shrink-0 shadow-xs">
                  {getRoleDisplayLabel(loggedInUser)}
                </span>
              </div>
              <p className={`text-[10px] font-bold truncate ${sky.isNight ? "text-sky-200" : "text-slate-500"}`}>
                HRPay Pulse • {loggedInUser.emp_code} • {sky.label}
              </p>
            </div>
            <NavbarMoodCharacter mood={characterMood} />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {resolveEmployeePermissions(loggedInUser).access_admin && (
              <a
                href="/admin"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-105 text-white border border-white/25 shadow-md active:scale-95 transition text-xs font-extrabold"
                title="เข้าสู่ระบบจัดการหลังบ้าน (/admin)"
              >
                <ShieldCheck className="w-4 h-4 text-amber-200" />
                <span className="hidden sm:inline">ระบบหลังบ้าน</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setCommsOpen(true)}
              className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white border border-white/20 shadow-md active:scale-95 transition text-xs font-extrabold ${
                commsCounts.unread > 0 || commsCounts.tasks > 0 ? "alert-btn-attention ring-2 ring-rose-400" : ""
              }`}
              title="แชต & โทรด่วน"
            >
              <MessageCircle className="w-4 h-4 text-emerald-300" />
              <span className="hidden sm:inline">แชต & โทรด่วน</span>
              {(commsCounts.unread > 0 || commsCounts.tasks > 0) && (
                <span className="alert-badge-pulse rounded-full bg-rose-500 text-white px-1.5 py-0.5 text-[9px] font-black leading-none">
                  {commsCounts.unread + commsCounts.tasks}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className={`relative p-2 rounded-xl bg-white/95 hover:bg-white text-pink-500 shadow-xs border border-pink-200 active:scale-90 transition ${
                unreadCount > 0 ? "alert-btn-attention ring-2 ring-rose-300" : ""
              }`}
              aria-label="การแจ้งเตือน"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="alert-badge-pulse absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-white">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 shadow-xs border border-rose-200 active:scale-90 transition"
              title="ออกจากระบบ"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {notifOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 360, damping: 26 }}
            className="no-print fixed top-20 right-4 w-80 max-w-[calc(100vw-2rem)] bg-white text-slate-900 rounded-3xl shadow-2xl border border-slate-100 overflow-hidden z-[110]"
          >
            <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <span className="font-extrabold text-xs text-slate-800">แจ้งเตือน ({unreadCount})</span>
              <button onClick={() => setNotifOpen(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-400">ไม่มีการแจ้งเตือน</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => markNotificationRead(n.id)}
                    className={`p-3.5 cursor-pointer hover:bg-slate-50 ${n.is_read ? "opacity-60" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-slate-800">{n.title}</p>
                      {!n.is_read && <CheckCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">{n.message}</p>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MOBILE HAMBURGER WORKFLOW DRAWER */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="no-print lg:hidden fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-sm flex"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-[86vw] max-w-sm h-full bg-gradient-to-b from-white via-sky-50/95 to-slate-50 shadow-2xl border-r border-sky-200 p-4 overflow-y-auto flex flex-col gap-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2.5 min-w-0">
                  <EmployeeAvatar employee={loggedInUser} size="md" />
                  <div className="min-w-0">
                    <p className="font-black text-sm text-slate-900 leading-tight min-w-0">
                      <EmployeeNameDisplay employee={loggedInUser} />
                    </p>
                    <p className="text-[11px] font-bold text-slate-500">
                      {loggedInUser.emp_code} • {loggedInUser.role.toUpperCase()}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {pendingProcesses.length > 0 && (
                <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3 space-y-2">
                  <p className="text-[11px] font-black text-amber-800 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-600 animate-pulse" />
                    งานค้างดำเนินการ ({pendingProcesses.length} ขั้นตอน)
                  </p>
                  <div className="space-y-1.5">
                    {pendingProcesses.slice(0, 4).map((p) => (
                      <button
                        key={`${p.tabId}-${p.stepId}`}
                        type="button"
                        onClick={() => handleSelectWorkflowStep(p.tabId, p.stepId)}
                        className="w-full text-left rounded-xl bg-white border border-amber-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-800 flex items-center justify-between gap-2 hover:bg-amber-100/60"
                      >
                        <span className="truncate">{p.menuLabel} → {p.stepLabel}</span>
                        <span className="rounded-full bg-rose-500 text-white px-2 py-0.5 text-[9px] font-black shrink-0">
                          {p.text}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <nav className="space-y-2.5 flex-1">
                {navItems.map((item) => {
                  const isActive = activeTab === item.id;
                  const isExpanded = expandedMenu === item.id;
                  return (
                    <div key={item.id} className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (item.steps.length > 1) {
                            if (activeTab !== item.id) {
                              handleSelectTab(item.id);
                            } else {
                              setExpandedMenu(isExpanded ? null : item.id);
                            }
                          } else {
                            handleSelectTab(item.id);
                            setMobileMenuOpen(false);
                          }
                        }}
                        className={`w-full px-3.5 py-3 flex items-center justify-between gap-2 text-xs transition-all ${
                          isActive ? "ui-menu-btn-active" : "ui-menu-btn"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <KawaiiTabIcon tabId={item.id} active={isActive} />
                          <span className="text-left min-w-0">
                            <span className="block font-black truncate">{item.label}</span>
                            <span className={`block text-[10px] font-medium truncate ${isActive ? "text-sky-100" : "text-slate-500"}`}>
                              {item.workflowHint}
                            </span>
                          </span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {item.badge ? (
                            <span className="alert-badge-pulse min-w-[20px] h-5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center px-1.5">
                              {item.badge}
                            </span>
                          ) : null}
                          {item.steps.length > 1 && (
                            <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                          )}
                        </span>
                      </button>

                      {isExpanded && item.steps.length > 1 && (
                        <div className="ml-4 pl-3 border-l-2 border-sky-200 space-y-1">
                          {item.steps.map((step) => {
                            const stepActive = isActive && subTabs[item.id] === step.id;
                            return (
                              <button
                                key={step.id}
                                type="button"
                                onClick={() => handleSelectWorkflowStep(item.id, step.id)}
                                className={`w-full text-left rounded-xl px-3 py-2 text-[11px] font-bold flex items-center justify-between gap-2 border transition ${
                                  stepActive
                                    ? "bg-sky-100 border-sky-400 text-sky-900 shadow-xs"
                                    : "bg-white/90 border-slate-200 text-slate-700 hover:bg-sky-50"
                                }`}
                              >
                                <span className="truncate">{step.label}</span>
                                {step.pendingLabel ? (
                                  <span className="alert-badge-pulse rounded-full bg-rose-500 text-white px-2 py-0.5 text-[9px] font-black shrink-0">
                                    {step.pendingLabel}
                                  </span>
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </nav>

              <div className="pt-3 border-t border-slate-200 grid grid-cols-2 gap-2">
                {resolveEmployeePermissions(loggedInUser).access_admin && (
                  <a
                    href="/admin"
                    className="col-span-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-2.5 text-xs font-black flex items-center justify-center gap-1.5 shadow transition"
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-200" />
                    <span>เข้าสู่ระบบหลังบ้าน (/admin)</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setCommsOpen(true);
                  }}
                  className="ui-menu-btn justify-center py-2.5 text-xs"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  <span>แชต & โทรด่วน</span>
                </button>
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className="ui-menu-btn justify-center py-2.5 text-xs"
                >
                  <Download className="w-4 h-4 text-sky-600" />
                  <span>ติดตั้งแอป</span>
                </button>
              {(role === "hr" || role === "admin") && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setDeviceModalOpen(true);
                    }}
                    className="col-span-2 ui-menu-btn justify-center py-2.5 text-xs bg-indigo-50 border-indigo-200 text-indigo-700"
                  >
                    <Smartphone className="w-4 h-4 text-indigo-600" />
                    <span>จัดการอุปกรณ์ (Device Policy)</span>
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200 text-center text-[10px] font-mono text-slate-400">
                <span className="font-black text-slate-500">HRPay Pulse {APP_VERSION}</span> • อัปเดต {BUILD_TIME}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* RESPONSIVE WORKSPACE */}
      <div className="relative z-10 max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 pt-20 sm:pt-[88px] lg:pt-24 flex flex-col lg:flex-row gap-6 items-start">
        <aside className="no-print hidden lg:block w-72 shrink-0 sticky top-24">
          <div className={`rounded-[2rem] backdrop-blur-xl border shadow-xl p-4 space-y-4 transition-colors duration-700 ${sky.sidebarBg}`}>
            <div className={`rounded-2xl p-3 border flex items-center gap-3 ${sky.isNight ? "bg-white/10 border-white/15" : "bg-sky-50/90 border-sky-200/80"}`}>
              <EmployeeAvatar employee={loggedInUser} size="md" />
              <div className="min-w-0 flex-1">
                <p className="font-black text-xs leading-tight min-w-0">
                  <EmployeeNameDisplay employee={loggedInUser} />
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white px-2 py-0.5 text-[9px] font-black">
                    {loggedInUser.role.toUpperCase()}
                  </span>
                  <span className={`font-mono text-[10px] font-bold ${sky.isNight ? "text-sky-200" : "text-slate-500"}`}>
                    {loggedInUser.emp_code}
                  </span>
                </div>
              </div>
            </div>

            {pendingProcesses.length > 0 && (
              <div className="rounded-2xl bg-amber-50/95 border border-amber-300/90 p-3 space-y-1.5 text-slate-900">
                <p className="text-[11px] font-black text-amber-800 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 animate-pulse shrink-0" />
                  <span>งานค้าง ({pendingProcesses.length} ขั้นตอน)</span>
                </p>
                <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                  {pendingProcesses.map((p) => (
                    <button
                      key={`${p.tabId}-${p.stepId}`}
                      type="button"
                      onClick={() => handleSelectWorkflowStep(p.tabId, p.stepId)}
                      className="w-full text-left rounded-xl bg-white border border-amber-200 px-2 py-1 text-[10px] font-bold text-slate-800 flex items-center justify-between gap-1.5 hover:bg-amber-100/70 transition"
                    >
                      <span className="truncate">{p.menuLabel} • {p.stepLabel}</span>
                      <span className="rounded-full bg-rose-500 text-white px-1.5 py-0.5 text-[9px] font-black shrink-0">
                        {p.text}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <nav className="space-y-2">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                const isExpanded = expandedMenu === item.id;
                return (
                  <div key={item.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.steps.length > 1) {
                          if (activeTab !== item.id) {
                            handleSelectTab(item.id);
                          } else {
                            setExpandedMenu(isExpanded ? null : item.id);
                          }
                        } else {
                          handleSelectTab(item.id);
                        }
                      }}
                      className={`w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs transition-all ${
                        isActive
                          ? "ui-menu-btn-active translate-x-0.5"
                          : "ui-menu-btn"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <KawaiiTabIcon tabId={item.id} active={isActive} />
                        <span className="text-left min-w-0">
                          <span className="block font-black truncate">{item.label}</span>
                          <span className={`block text-[9px] font-medium truncate ${isActive ? "text-sky-100" : "text-slate-500"}`}>
                            {item.workflowHint}
                          </span>
                        </span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        {item.badge ? (
                          <span className="alert-badge-pulse min-w-[20px] h-5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center px-1.5">
                            {item.badge}
                          </span>
                        ) : null}
                        {item.steps.length > 1 && (
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                        )}
                      </span>
                    </button>

                    {isExpanded && item.steps.length > 1 && (
                      <div className="ml-3 pl-2.5 border-l-2 border-sky-300/70 space-y-1 py-0.5">
                        {item.steps.map((step) => {
                          const stepActive = isActive && subTabs[item.id] === step.id;
                          return (
                            <button
                              key={step.id}
                              type="button"
                              onClick={() => handleSelectWorkflowStep(item.id, step.id)}
                              className={`w-full text-left rounded-xl px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between gap-1.5 border transition ${
                                stepActive
                                  ? "bg-sky-100 border-sky-400 text-sky-900 shadow-xs"
                                  : "bg-white/95 border-slate-200/90 text-slate-700 hover:bg-sky-50 hover:border-sky-300"
                              }`}
                            >
                              <span className="truncate">{step.label}</span>
                              {step.pendingLabel ? (
                                <span className="alert-badge-pulse rounded-full bg-rose-500 text-white px-1.5 py-0.5 text-[9px] font-black shrink-0">
                                  {step.pendingLabel}
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            <div className={`pt-3 border-t space-y-2.5 ${sky.isNight ? "border-white/15" : "border-slate-200/80"}`}>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  className={`relative rounded-xl py-2 text-[10px] font-extrabold flex flex-col items-center justify-center gap-0.5 ${
                    sky.isNight ? "bg-white/10 hover:bg-white/15 text-white" : "bg-white/90 hover:bg-white text-slate-700"
                  } ${unreadCount > 0 ? "alert-btn-attention ring-2 ring-rose-300" : ""}`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>แจ้งเตือน</span>
                  {unreadCount > 0 && (
                    <span className="alert-badge-pulse absolute top-1 right-2 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleInstallApp}
                  className={`rounded-xl py-2 text-[10px] font-extrabold flex flex-col items-center justify-center gap-0.5 ${
                    sky.isNight ? "bg-white/10 hover:bg-white/15 text-white" : "bg-white/90 hover:bg-white text-slate-700"
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ติดตั้งแอป</span>
                </button>
              </div>
              {resolveEmployeePermissions(loggedInUser).access_admin && (
                <a
                  href="/admin"
                  className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-105 text-white py-2.5 text-xs font-black flex items-center justify-center gap-1.5 shadow-md transition"
                >
                  <ShieldCheck className="w-4 h-4 text-amber-200" />
                  <span>เข้าสู่ระบบหลังบ้าน (/admin)</span>
                </a>
              )}
              {(role === "hr" || role === "admin") && (
                <button
                  type="button"
                  onClick={() => setDeviceModalOpen(true)}
                  className="w-full rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 py-2 text-xs font-black flex items-center justify-center gap-1.5 transition"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>จัดการอุปกรณ์ (Device Policy)</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 py-2 text-xs font-black flex items-center justify-center gap-1.5 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกจากระบบ</span>
              </button>
              <div
                className={`pt-2 border-t text-center text-[10px] font-mono ${
                  sky.isNight ? "border-white/10 text-sky-200/70" : "border-slate-200/70 text-slate-400"
                }`}
              >
                <span className="font-black">HRPay Pulse {APP_VERSION}</span> • อัปเดต {BUILD_TIME}
              </div>
            </div>
          </div>
        </aside>

        <main className="flex-1 min-w-0 w-full space-y-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-28 gap-4">
              <div className="relative flex items-center justify-center w-16 h-16">
                <span className="absolute inset-0 rounded-full border-4 border-cyan-400/25 border-t-[#0284C7] animate-spin" />
                <motion.div
                  animate={{ scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.4, repeat: Infinity }}
                  className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#17C3D4] to-[#0284C7] flex items-center justify-center text-white shadow-xl"
                >
                  <Sparkles className="w-5 h-5" />
                </motion.div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-bounce [animation-delay:-0.3s]" />
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500 animate-bounce [animation-delay:-0.15s]" />
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-bounce" />
              </div>
            </div>
          ) : (
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.14 }}
              className="rounded-[2rem]"
            >
                {activeTab !== "attendance" && (
                  <AnimeTabBanner
                    tabId={activeTab as "selfservice" | "employee"}
                    userName={loggedInUser.full_name}
                  />
                )}

                {activeTab === "attendance" && (
                  <AttendancePanel
                    currentEmployee={loggedInUser}
                    companies={companies}
                    shifts={shifts}
                    holidays={holidays}
                    locations={locations}
                    employeeLocations={employeeLocations}
                    attendanceLogs={attendanceLogs}
                    overtimeRequests={overtimeRequests}
                    onNotify={notify}
                    onRefresh={() => loadBootstrap(true)}
                    onOpenProfile={() => setActiveTab("selfservice")}
                  />
                )}
                {activeTab === "selfservice" && (
                  <AccountProfilePanel
                    currentEmployee={loggedInUser}
                    employees={employees}
                    payrollRecords={payrollRecords}
                    leaveRequests={leaveRequests}
                    externalSubTab={subTabs.selfservice}
                    onSubTabChange={(sub) => setSubTabs((prev) => ({ ...prev, selfservice: sub }))}
                    onNotify={notify}
                    onRefresh={() => loadBootstrap(true)}
                  />
                )}
                {activeTab === "employee" && (
                  <EmployeeDashboard
                    currentEmployee={loggedInUser}
                    attendanceLogs={attendanceLogs}
                    leaveRequests={leaveRequests}
                    leaveTypes={leaveTypes}
                    holidays={holidays}
                    payrollRecords={payrollRecords}
                    documentRequests={documentRequests}
                    onNotify={notify}
                    onRefresh={() => loadBootstrap(true)}
                  />
                )}
            </motion.div>
          )}
        </main>
      </div>

      {/* MOBILE CURVED FLOATING ANIME BOTTOM DOCK */}
      <nav
        className={`no-print lg:hidden fixed bottom-2.5 inset-x-2 max-w-lg mx-auto z-40 rounded-[2.25rem] border-2 px-1.5 pt-2 pb-2 transition-colors duration-700 ${
          sky.isNight
            ? "border-indigo-300/40 shadow-[0_12px_32px_rgba(15,23,42,0.55)]"
            : "border-white shadow-[0_12px_30px_rgba(14,116,144,0.22)]"
        }`}
      >
        <div
          className={`pointer-events-none absolute inset-0 rounded-[2.15rem] overflow-hidden z-0 transition-colors duration-700 ${
            sky.isNight
              ? "bg-gradient-to-r from-[#1E2552]/95 via-[#2C2E6B]/95 to-[#1E2B58]/95"
              : activePeriod === "afternoon"
              ? "bg-gradient-to-r from-[#FFF1F2]/95 via-[#FFEDD5]/95 to-[#FEF3C7]/95"
              : "bg-gradient-to-r from-[#FDF2F8]/95 via-[#F0F9FF]/95 to-[#EEF2FF]/95"
          }`}
        >
          <svg viewBox="0 0 420 70" className="absolute bottom-0 left-0 w-[112%] h-12 opacity-60 animate-animeWave" preserveAspectRatio="none">
            <path d="M0,38 Q55,14 110,36 T220,34 T330,36 T420,28 L420,70 L0,70 Z" fill={sky.isNight ? "#4338CA" : activePeriod === "afternoon" ? "#FDBA74" : "#BAE6FD"} opacity="0.45" />
            <path d="M0,48 Q70,26 140,46 T280,44 T420,42 L420,70 L0,70 Z" fill={sky.isNight ? "#6366F1" : activePeriod === "afternoon" ? "#FDA4AF" : "#FBCFE8"} opacity="0.5" />
          </svg>
          <svg viewBox="0 0 24 24" className="absolute top-1 left-5 w-4 h-4 animate-petal" fill="none">
            <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill={sky.isNight ? "#C4B5FD" : "#F9A8D4"} />
          </svg>
          <svg viewBox="0 0 24 24" className="absolute top-1 right-[24%] w-4 h-4 animate-petal-slow" style={{ animationDelay: "1.6s" }} fill="none">
            <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill={sky.isNight ? "#FDE047" : "#F472B6"} opacity="0.8" />
          </svg>
          <svg viewBox="0 0 20 20" className="absolute top-2 left-[18%] w-3 h-3 animate-twinkle" fill="none">
            <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill={sky.isNight ? "#FEF08A" : "#38BDF8"} />
          </svg>
          <svg viewBox="0 0 20 20" className="absolute top-2 right-[16%] w-3 h-3 animate-twinkle" style={{ animationDelay: "1.2s" }} fill="none">
            <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill={sky.isNight ? "#7DD3FC" : "#FACC15"} />
          </svg>
        </div>

        <div
          className="relative z-10 grid items-center"
          style={{ gridTemplateColumns: `repeat(${Math.min(navItems.length, 4) + 1}, minmax(0, 1fr))` }}
        >
          {navItems.slice(0, 4).map((item) => {
            const isActive = activeTab === item.id;
            const isCenterCheckin = item.id === "attendance";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-1 transition-all active:scale-90 ${
                  isActive
                    ? `${sky.isNight ? "text-cyan-300" : "text-[#0E94A8]"} animate-navPop`
                    : sky.isNight
                    ? "text-indigo-200/80 hover:text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <div
                  className={`relative flex items-center justify-center transition-all ${
                    isCenterCheckin && isActive
                      ? "w-11 h-11 -mt-4 rounded-full bg-gradient-to-br from-[#22D3EE] to-[#0284C7] border-2 border-white shadow-lg"
                      : ""
                  }`}
                >
                  <KawaiiTabIcon tabId={item.id} active={isActive} />
                  {item.badge ? (
                    <span className="alert-badge-pulse absolute -top-1.5 -right-2 min-w-[16px] h-[16px] rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center px-1 ring-2 ring-white">
                      {item.badge}
                    </span>
                  ) : null}
                </div>
                <span className="text-[9px] sm:text-[10px] font-black truncate max-w-full px-0.5">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 transition-all active:scale-90 ${
              mobileMenuOpen
                ? `${sky.isNight ? "text-cyan-300" : "text-[#0E94A8]"}`
                : sky.isNight
                ? "text-indigo-200/80 hover:text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <div className={`relative flex items-center justify-center w-8 h-8 rounded-xl bg-white/80 border border-slate-200/80 text-slate-700 shadow-xs ${pendingProcesses.length > 0 ? "alert-btn-attention" : ""}`}>
              <Menu className="w-4 h-4" />
              {pendingProcesses.length > 0 && (
                <span className="alert-badge-pulse absolute -top-1.5 -right-1.5 min-w-[16px] h-[16px] rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center px-1 ring-2 ring-white">
                  {pendingProcesses.length}
                </span>
              )}
            </div>
            <span className="text-[9px] sm:text-[10px] font-black truncate max-w-full px-0.5">
              เมนูทั้งหมด
            </span>
          </button>
        </div>
      </nav>

      <TeamCommsDrawer
        currentUser={loggedInUser}
        onRefreshBootstrap={() => loadBootstrap(true)}
        onNotify={notify}
        hideFloatingButton
        open={commsOpen}
        onOpenChange={setCommsOpen}
        onCountsChange={handleCommsCountsChange}
        onNotificationsSync={handleNotificationsSync}
        targetPeerId={commsTargetPeerId}
        onTargetPeerHandled={() => setCommsTargetPeerId(null)}
      />

      <ManagerSummaryPopup
        open={managerSummaryOpen}
        onClose={() => setManagerSummaryOpen(false)}
        onGoToDashboard={() => {
          setManagerSummaryOpen(false);
          window.location.href = "/admin?tab=analytics";
        }}
        currentEmployee={loggedInUser}
        employees={employees}
        departments={departments}
        attendanceLogs={attendanceLogs}
        leaveRequests={leaveRequests}
      />

      <DevicePolicyQuickModal
        open={deviceModalOpen}
        onClose={() => setDeviceModalOpen(false)}
        employees={employees}
        onRefresh={() => loadBootstrap(true)}
        onNotify={notify}
      />
    </div>
  );
}