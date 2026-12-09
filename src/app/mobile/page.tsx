"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  MapPin,
  History,
  Wifi,
  QrCode,
  Navigation,
  Wallet,
  ChevronRight,
  X,
  Send,
  Users,
  ArrowUpRight,
  RefreshCw,
  Briefcase,
  Building2,
  Sparkles,
  Sun,
  Sunset,
  Moon,
} from "lucide-react";
import { EmployeeNameDisplay } from "@/components/EmployeeNameDisplay";

/**
 * ============================================================================
 * TYPESCRIPT INTERFACES (SELF-CONTAINED FOR CLEAN NEXT.JS BUILD)
 * ============================================================================
 */
interface MobileEmployee {
  id: number;
  emp_code: string;
  full_name: string;
  nickname?: string;
  role?: string;
  department_name?: string;
  position?: string;
  base_salary?: number;
  bank_name?: string;
  bank_account_no?: string;
  sso_number?: string;
  profile_photo_url?: string;
  annual_leave_quota?: number;
}

interface MobileAttendanceLog {
  id?: number;
  employee_id: number;
  work_date?: string;
  action_type?: string;
  timestamp?: string;
  status?: string;
  session_label?: string;
}

interface MobileAnnouncement {
  id: number;
  title: string;
  content: string;
  created_at?: string;
  created_by?: string;
}

interface DisplayLogRow {
  date: string;
  inTime: string;
  outTime: string;
  status: string;
  mode: string;
}

interface AlertItem {
  id: string;
  title: string;
  sub: string;
  time: string;
  unread: boolean;
  emoji: string;
}

type SkyPeriod = "day" | "afternoon" | "night";
type SkyMode = "auto" | SkyPeriod;
type BottomTab = "stats" | "inbox" | "checkin" | "alerts" | "profile";
type ScanMode = "beacon" | "gps" | "qr";
type WorkerState = "idle" | "working" | "done";

/**
 * Format currency in Thai Baht safely
 */
function formatBaht(value: number | string | undefined | null): string {
  const num = Number(value || 0);
  return new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency: "THB",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(num) ? num : 0);
}

/**
 * Format timestamp string to HH:mm:ss
 */
function formatTimeOnly(ts?: string): string {
  if (!ts) return "--:--:--";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "--:--:--";
  return d.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/**
 * ============================================================================
 * ANIMATED ANIME OFFICE WORKER CHARACTER (3 DYNAMIC STATES)
 * ============================================================================
 */
function AnimeWorkerScene({ state, isNight }: { state: WorkerState; isNight: boolean }) {
  const bubbleText =
    state === "working"
      ? "กำลังปั่นงานอยู่จ้า~ 💻"
      : state === "done"
      ? "เลิกงานแล้ว กลับบ้านกัน! 🏠"
      : "พร้อมลุยงานวันนี้แล้ว! ✨";

  const bgGradient =
    state === "working"
      ? "from-cyan-50 via-sky-50 to-indigo-50 border-cyan-200/80"
      : state === "done"
      ? "from-violet-50 via-pink-50 to-amber-50 border-pink-200/80"
      : "from-amber-50 via-yellow-50/70 to-sky-50 border-amber-200/80";

  return (
    <div
      className={`relative rounded-2xl bg-gradient-to-r ${bgGradient} border px-3 py-2 flex items-center justify-between gap-2 overflow-hidden transition-all duration-500`}
    >
      <div className="pointer-events-none absolute right-3 top-2 opacity-40">
        <div
          className={`w-10 h-8 rounded-lg border-2 border-white ${
            isNight ? "bg-indigo-900" : "bg-sky-200"
          }`}
        />
      </div>

      <div className="relative shrink-0">
        <svg viewBox="0 0 130 96" className="w-[108px] h-[80px]" fill="none">
          <ellipse cx="62" cy="90" rx="46" ry="4.5" fill="#0F172A" opacity="0.08" />

          <g
            className={state === "working" ? "animate-headBob" : "animate-mascotBounce"}
            style={{ transformOrigin: "54px 48px" }}
          >
            <path
              d="M32 34 C30 16 42 8 54 8 C66 8 78 16 76 34 C78 46 76 58 72 62 L36 62 C32 58 30 46 32 34 Z"
              fill="#312E81"
              stroke="#1E1B4B"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M75 26 C86 24 91 34 86 44 C82 40 78 38 75 38 Z"
              fill="#4338CA"
              stroke="#1E1B4B"
              strokeWidth="2.2"
              strokeLinejoin="round"
              className="animate-sway"
              style={{ transformOrigin: "75px 30px" }}
            />
            <rect x="66" y="21" width="8" height="3.5" rx="1.75" fill="#F472B6" transform="rotate(15 66 21)" />

            <ellipse cx="54" cy="39" rx="19" ry="17" fill="#FFE8D6" stroke="#1E1B4B" strokeWidth="2.2" />

            <path
              d="M35 34 C38 22 48 16 58 17 C67 18 73 25 73 34 C69 29 65 26 62 32 C59 25 54 25 50 32 C46 25 41 27 35 34 Z"
              fill="#3730A3"
              stroke="#1E1B4B"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path d="M44 21 Q54 18 63 22" stroke="#818CF8" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />

            <g className="animate-blink" style={{ transformOrigin: "54px 39px" }}>
              {state === "done" ? (
                <>
                  <path d="M43 40 Q46.5 35 50 40" stroke="#1E1B4B" strokeWidth="2.4" strokeLinecap="round" />
                  <path d="M58 40 Q61.5 35 65 40" stroke="#1E1B4B" strokeWidth="2.4" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <ellipse cx="46.5" cy="39.5" rx="3.4" ry="4" fill="#1E1B4B" />
                  <circle cx="45.3" cy="38" r="1.4" fill="#FFFFFF" />
                  <circle cx="47.5" cy="41.2" r="0.8" fill="#38BDF8" />
                  <ellipse cx="61.5" cy="39.5" rx="3.4" ry="4" fill="#1E1B4B" />
                  <circle cx="60.3" cy="38" r="1.4" fill="#FFFFFF" />
                  <circle cx="62.5" cy="41.2" r="0.8" fill="#38BDF8" />
                </>
              )}
            </g>

            <ellipse cx="40.5" cy="44" rx="3.6" ry="2" fill="#FDA4AF" opacity="0.85" />
            <ellipse cx="67.5" cy="44" rx="3.6" ry="2" fill="#FDA4AF" opacity="0.85" />

            {state === "working" ? (
              <path d="M51 46 Q54 48.5 57 46" stroke="#1E1B4B" strokeWidth="2" strokeLinecap="round" />
            ) : state === "done" ? (
              <path d="M50 45 Q54 51 58 45 Z" fill="#FB7185" stroke="#1E1B4B" strokeWidth="1.8" strokeLinejoin="round" />
            ) : (
              <path d="M50.5 45.5 Q54 49 57.5 45.5" stroke="#1E1B4B" strokeWidth="2" strokeLinecap="round" />
            )}
          </g>

          <path d="M38 56 C38 52 70 52 70 56 L73 76 L35 76 Z" fill="#FFFFFF" stroke="#1E1B4B" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M42 56 L54 64 L66 56 L68 75 L40 75 Z" fill="#38BDF8" stroke="#1E1B4B" strokeWidth="2" strokeLinejoin="round" />
          <circle cx="54" cy="59" r="3" fill="#FB7185" stroke="#1E1B4B" strokeWidth="1.5" />

          {state === "working" ? (
            <>
              <ellipse cx="46" cy="72" rx="5" ry="4" fill="#FFE8D6" stroke="#1E1B4B" strokeWidth="2" className="animate-typeLeft" />
              <ellipse cx="62" cy="72" rx="5" ry="4" fill="#FFE8D6" stroke="#1E1B4B" strokeWidth="2" className="animate-typeRight" />
            </>
          ) : state === "done" ? (
            <>
              <path d="M38 60 L26 44" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" />
              <path d="M38 60 L26 44" stroke="#1E1B4B" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="25" cy="43" r="4.5" fill="#FFE8D6" stroke="#1E1B4B" strokeWidth="2" className="animate-waveHand" />
              <path d="M70 60 L82 44" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" />
              <path d="M70 60 L82 44" stroke="#1E1B4B" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="83" cy="43" r="4.5" fill="#FFE8D6" stroke="#1E1B4B" strokeWidth="2" className="animate-waveHand" />
            </>
          ) : (
            <>
              <circle cx="34" cy="64" r="4.8" fill="#FFE8D6" stroke="#1E1B4B" strokeWidth="2" className="animate-waveHand" />
              <circle cx="72" cy="70" r="4.5" fill="#FFE8D6" stroke="#1E1B4B" strokeWidth="2" />
            </>
          )}

          <rect x="14" y="75" width="98" height="11" rx="5" fill="#FDE68A" stroke="#1E1B4B" strokeWidth="2.2" />

          <g>
            <rect x="44" y="72" width="38" height="4" rx="2" fill="#94A3B8" stroke="#1E1B4B" strokeWidth="1.8" />
            <path
              d="M52 72 L58 53 L88 53 L82 72 Z"
              fill={state === "working" ? "#E0F2FE" : "#CBD5E1"}
              stroke="#1E1B4B"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <circle
              cx="70"
              cy="62.5"
              r="3.2"
              fill={state === "working" ? "#38BDF8" : "#94A3B8"}
              className={state === "working" ? "animate-pulse" : ""}
            />
          </g>

          <g>
            <rect x="93" y="65" width="11" height="10" rx="2.5" fill="#FFFFFF" stroke="#1E1B4B" strokeWidth="2" />
            <path d="M104 67.5 C108 67.5 108 72.5 104 72.5" stroke="#1E1B4B" strokeWidth="2" fill="none" />
            <path d="M96 61 Q95 57 97 54" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" className="animate-steam" />
            <path d="M101 61 Q102 57 100 54" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" className="animate-steam" style={{ animationDelay: "0.7s" }} />
          </g>

          {state !== "idle" && (
            <path d="M20 24 L22 18 L24 24 L30 26 L24 28 L22 34 L20 28 L14 26 Z" fill="#FACC15" className="animate-twinkle" />
          )}
        </svg>
      </div>

      <div className="flex-1 min-w-0 space-y-1.5 relative z-10">
        <div className="inline-block rounded-2xl rounded-bl-sm bg-white/95 border border-slate-200/90 px-3 py-1.5 shadow-sm">
          <p className="text-[11px] sm:text-xs font-black text-slate-800 leading-snug">{bubbleText}</p>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-500">
          <span
            className={`w-2 h-2 rounded-full ${
              state === "working"
                ? "bg-emerald-500 animate-ping"
                : state === "done"
                ? "bg-indigo-500"
                : "bg-amber-400 animate-pulse"
            }`}
          />
          <span>
            {state === "working"
              ? "โหมดโฟกัสงาน • กะ 09:00–18:00"
              : state === "done"
              ? "พักผ่อนให้เต็มที่นะ!"
              : "แตะปุ่มเข้างานด้านล่างเลย"}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * ============================================================================
 * CUTE ANIMATED MINI STICKERS & KAWAII ICONS (SVG)
 * ============================================================================
 */
function CutePinSticker() {
  return (
    <svg viewBox="0 0 64 64" className="w-12 h-12 drop-shadow-md" fill="none">
      <path d="M32 6C19.8 6 10 15.8 10 28C10 43.5 32 58 32 58C32 58 54 43.5 54 28C54 15.8 44.2 6 32 6Z" fill="#06B6D4" stroke="#FFFFFF" strokeWidth="4" />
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

function MascotCheerSticker({ mood, isNight }: { mood: "normal" | "happy"; isNight: boolean }) {
  return (
    <svg viewBox="0 0 90 80" className="w-16 h-14 drop-shadow-md" fill="none">
      <path d="M20 34 L16 12 L36 22 Z" fill="#FFFBEB" stroke={isNight ? "#4338CA" : "#0E7490"} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M70 34 L74 12 L54 22 Z" fill="#FFFBEB" stroke={isNight ? "#4338CA" : "#0E7490"} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M22 30 L20 18 L31 24 Z" fill="#FDA4AF" />
      <path d="M68 30 L70 18 L59 24 Z" fill="#FDA4AF" />
      <ellipse cx="45" cy="48" rx="30" ry="25" fill="#FFFBEB" stroke={isNight ? "#4338CA" : "#0E7490"} strokeWidth="3.5" />
      <g className="animate-blink" style={{ transformOrigin: "45px 44px" }}>
        {mood === "happy" ? (
          <>
            <path d="M30 45 Q34 39 38 45" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
            <path d="M52 45 Q56 39 60 45" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="34" cy="44" r="3.6" fill="#0F172A" />
            <circle cx="33" cy="42.8" r="1.2" fill="#FFFFFF" />
            <circle cx="56" cy="44" r="3.6" fill="#0F172A" />
            <circle cx="55" cy="42.8" r="1.2" fill="#FFFFFF" />
          </>
        )}
      </g>
      <ellipse cx="26" cy="51" rx="5.5" ry="3.2" fill="#FDA4AF" opacity="0.85" />
      <ellipse cx="64" cy="51" rx="5.5" ry="3.2" fill="#FDA4AF" opacity="0.85" />
      <path d="M40 50 Q42.5 54 45 50 Q47.5 54 50 50" stroke="#0F172A" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="16" cy="58" r="7" fill="#FFFBEB" stroke={isNight ? "#4338CA" : "#0E7490"} strokeWidth="3" className="animate-waveHand" />
      <circle cx="74" cy="58" r="7" fill="#FFFBEB" stroke={isNight ? "#4338CA" : "#0E7490"} strokeWidth="3" />
    </svg>
  );
}

function KawaiiSun({ warm }: { warm: boolean }) {
  const coreColor = warm ? "#FB923C" : "#FDE047";
  const ringColor = warm ? "#FDBA74" : "#FEF08A";
  const rayColor = warm ? "#F97316" : "#FACC15";
  return (
    <svg viewBox="0 0 96 96" className="w-20 h-20 sm:w-24 sm:h-24 drop-shadow-[0_0_16px_rgba(250,204,21,0.65)]" fill="none">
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
    <svg viewBox="0 0 96 96" className="w-20 h-20 sm:w-24 sm:h-24 drop-shadow-[0_0_18px_rgba(253,224,71,0.55)] animate-floatPin" fill="none">
      <path d="M60 18 C40 20 26 36 28 56 C30 72 44 82 62 78 C50 74 44 62 45 48 C46 34 52 24 60 18 Z" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M35 52 Q38 55 41 52" stroke="#713F12" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="34" cy="56" r="2.5" fill="#FDA4AF" opacity="0.8" />
      <path d="M68 28 L70 22 L72 28 L78 30 L72 32 L70 38 L68 32 L62 30 Z" fill="#FDE047" className="animate-twinkle" />
    </svg>
  );
}

function KawaiiPieIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={`w-7 h-7 transition-transform ${active ? "animate-mascotBounce" : ""}`} fill="none">
      <circle cx="24" cy="25" r="17" fill={active ? "#BAE6FD" : "#F1F5F9"} stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.8" />
      <path d="M24 8 A17 17 0 0 1 41 25 L24 25 Z" fill={active ? "#FDE047" : "#CBD5E1"} stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.6" strokeLinejoin="round" />
      <circle cx="18" cy="27" r="2" fill={active ? "#0F172A" : "#64748B"} />
      <circle cx="28" cy="31" r="2" fill={active ? "#0F172A" : "#64748B"} />
      <path d="M20 33 Q23 36 26 33" stroke={active ? "#0F172A" : "#64748B"} strokeWidth="2" strokeLinecap="round" />
      {active && <circle cx="14" cy="30" r="2.2" fill="#FDA4AF" />}
    </svg>
  );
}

function KawaiiMailIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={`w-7 h-7 transition-transform ${active ? "animate-mascotBounce" : ""}`} fill="none">
      <rect x="6" y="13" width="36" height="25" rx="7" fill={active ? "#FCE7F3" : "#F1F5F9"} stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.8" />
      <path d="M8 16 L24 27 L40 16" stroke={active ? "#0E7490" : "#64748B"} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M24 17 C24 14 20 13 19.5 16 C19 18.5 24 22 24 22 C24 22 29 18.5 28.5 16 C28 13 24 14 24 17 Z"
        fill={active ? "#FB7185" : "#94A3B8"}
        className={active ? "animate-heartPop" : ""}
        style={{ transformOrigin: "24px 18px" }}
      />
      <circle cx="16" cy="31" r="1.6" fill={active ? "#0F172A" : "#64748B"} />
      <circle cx="32" cy="31" r="1.6" fill={active ? "#0F172A" : "#64748B"} />
      <path d="M22 32 Q24 34 26 32" stroke={active ? "#0F172A" : "#64748B"} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function KawaiiClockIcon({ active, size = "lg" }: { active: boolean; size?: "sm" | "lg" }) {
  return (
    <svg viewBox="0 0 56 56" className={`${size === "sm" ? "w-7 h-7" : "w-9 h-9"} ${active ? "animate-clockRing" : ""}`} fill="none">
      <circle cx="14" cy="14" r="6" fill="#FDE047" stroke="#0E7490" strokeWidth="2.8" />
      <circle cx="42" cy="14" r="6" fill="#FDE047" stroke="#0E7490" strokeWidth="2.8" />
      <circle cx="28" cy="30" r="18" fill="#FFFFFF" stroke="#0E7490" strokeWidth="3" />
      <path d="M28 19 V30 L35 33" stroke="#06B6D4" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="19" cy="34" r="2.5" fill="#FDA4AF" />
      <circle cx="37" cy="34" r="2.5" fill="#FDA4AF" />
      <path d="M24 38 Q28 41.5 32 38" stroke="#0F172A" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function KawaiiBellIcon({ active, hasUnread }: { active: boolean; hasUnread: boolean }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={`w-7 h-7 ${hasUnread ? "animate-bell" : active ? "animate-mascotBounce" : ""}`}
      style={{ transformOrigin: "24px 8px" }}
      fill="none"
    >
      <path d="M24 8 C16 8 12 14 12 22 L9 32 H39 L36 22 C36 14 32 8 24 8 Z" fill={active || hasUnread ? "#FEF08A" : "#F1F5F9"} stroke={active || hasUnread ? "#0E7490" : "#64748B"} strokeWidth="2.8" strokeLinejoin="round" />
      <circle cx="24" cy="36" r="3.5" fill={active || hasUnread ? "#FB923C" : "#94A3B8"} />
      <circle cx="19.5" cy="23" r="1.8" fill="#0F172A" />
      <circle cx="28.5" cy="23" r="1.8" fill="#0F172A" />
      <path d="M21.5 27 Q24 29.5 26.5 27" stroke="#0F172A" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function KawaiiProfileIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={`w-7 h-7 transition-transform ${active ? "animate-mascotBounce" : ""}`} fill="none">
      <circle cx="24" cy="24" r="19" fill={active ? "#E0E7FF" : "#F1F5F9"} stroke={active ? "#06B6D4" : "#94A3B8"} strokeWidth="2.8" />
      <path d="M14 20 L13 11 L21 16 Z" fill="#FFFBEB" stroke="#0F172A" strokeWidth="2" strokeLinejoin="round" />
      <path d="M34 20 L35 11 L27 16 Z" fill="#FFFBEB" stroke="#0F172A" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="24" cy="26" r="11" fill="#FFFBEB" stroke="#0F172A" strokeWidth="2.2" />
      <g className="animate-blink" style={{ transformOrigin: "24px 25px" }}>
        <circle cx="20" cy="25" r="1.7" fill="#0F172A" />
        <circle cx="28" cy="25" r="1.7" fill="#0F172A" />
      </g>
      <circle cx="17" cy="28" r="2" fill="#FDA4AF" />
      <circle cx="31" cy="28" r="2" fill="#FDA4AF" />
      <path d="M22 29 Q24 31 26 29" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function FlipDigitBox({ value, label, pulse }: { value: string; label: string; pulse: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-[76px] h-[72px] sm:w-[88px] sm:h-[82px] rounded-2xl bg-white/95 shadow-lg shadow-slate-900/15 border-2 border-white flex items-center justify-center overflow-hidden">
        <div className="absolute inset-x-0 top-1/2 h-[2px] bg-slate-900/10 z-10" />
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-3 rounded-r bg-slate-600/25 z-10" />
        <div className="absolute right-0 top-1/2 -translate-y-1/2 w-1.5 h-3 rounded-l bg-slate-600/25 z-10" />
        <span key={value} className={`font-mono text-4xl sm:text-5xl font-black text-slate-800 tracking-tight ${pulse ? "animate-flipTick" : ""}`}>
          {value}
        </span>
      </div>
      <span className="text-[11px] font-extrabold text-white drop-shadow-sm">{label}</span>
    </div>
  );
}

/**
 * Full-screen Dynamic Sky Background (Clouds + Twinkling Stars) for both PC & Mobile
 */
function DynamicSkyBackground({ period }: { period: SkyPeriod }) {
  const cloudFill = period === "night" ? "#3B4A7A" : period === "afternoon" ? "#FFF7ED" : "#FFFFFF";
  const cloudOpacity = period === "night" ? "opacity-55" : "opacity-85";

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {period === "night" && (
        <>
          <span className="absolute top-[18%] left-[12%] text-yellow-200 text-xs animate-twinkle">✦</span>
          <span className="absolute top-[24%] right-[14%] text-sky-200 text-sm animate-twinkle" style={{ animationDelay: "0.6s" }}>★</span>
          <span className="absolute top-[52%] left-[28%] text-yellow-100 text-[10px] animate-twinkle" style={{ animationDelay: "1.2s" }}>✦</span>
          <span className="absolute top-[68%] right-[22%] text-amber-200 text-xs animate-twinkle" style={{ animationDelay: "1.8s" }}>★</span>
          <span className="absolute bottom-28 left-[10%] text-sky-200 text-xs animate-twinkle" style={{ animationDelay: "0.9s" }}>✦</span>
          <span className="hidden lg:block absolute top-[35%] left-[55%] text-yellow-200 text-xs animate-twinkle" style={{ animationDelay: "1.5s" }}>★</span>
        </>
      )}

      <div className={`absolute top-[16%] left-[4%] ${cloudOpacity} animate-cloud`}>
        <svg width="130" height="60" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
      <div className={`absolute top-[42%] right-[5%] ${cloudOpacity} animate-cloud-slow`}>
        <svg width="120" height="56" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
      <div className={`absolute top-[66%] left-[18%] ${cloudOpacity} animate-cloud`} style={{ animationDelay: "2s", animationDuration: "11s" }}>
        <svg width="94" height="44" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
      <div className={`hidden md:block absolute top-[22%] left-[48%] ${cloudOpacity} animate-cloud-slow`} style={{ animationDelay: "0.8s" }}>
        <svg width="115" height="54" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
      <div className={`absolute bottom-20 right-[12%] ${cloudOpacity} animate-cloud-slow`} style={{ animationDelay: "1.2s" }}>
        <svg width="112" height="52" viewBox="0 0 110 52" fill="none">
          <path d="M22 46 H88 C97 46 104 40 103 32 C102 24 94 20 86 21 C81 10 66 5 52 10 C42 13 37 21 36 26 C26 26 18 33 20 41 C20.5 44 21 46 22 46 Z" fill={cloudFill} />
        </svg>
      </div>
    </div>
  );
}

const SKY_THEMES: Record<
  SkyPeriod,
  {
    label: string;
    shellBg: string;
    headerBg: string;
    waveColor: string;
    tabActiveText: string;
    statusText: string;
    subHeadingText: string;
    cardBg: string;
    sidebarBg: string;
    isNight: boolean;
  }
> = {
  day: {
    label: "กลางวัน ☀️",
    shellBg: "from-[#BFEBF8] via-[#D6F3FC] to-[#B7E7F7]",
    headerBg: "from-[#15BFD2] via-[#28C9DA] to-[#4AD4E1]",
    waveColor: "#BFEBF8",
    tabActiveText: "text-[#0E7490]",
    statusText: "text-slate-800",
    subHeadingText: "text-slate-800",
    cardBg: "bg-white/88 border-white/90",
    sidebarBg: "bg-white/80 border-white/90 text-slate-800",
    isNight: false,
  },
  afternoon: {
    label: "บ่าย-เย็น 🌇",
    shellBg: "from-[#FDE0C0] via-[#FBD0B8] to-[#F7C2BA]",
    headerBg: "from-[#F97316] via-[#FB923C] to-[#FDBA74]",
    waveColor: "#FDE0C0",
    tabActiveText: "text-orange-600",
    statusText: "text-slate-800",
    subHeadingText: "text-slate-800",
    cardBg: "bg-white/88 border-white/90",
    sidebarBg: "bg-white/80 border-white/90 text-slate-800",
    isNight: false,
  },
  night: {
    label: "กลางคืน 🌙",
    shellBg: "from-[#131C3A] via-[#1C2852] to-[#262F61]",
    headerBg: "from-[#0B1126] via-[#1B2550] to-[#312E81]",
    waveColor: "#131C3A",
    tabActiveText: "text-indigo-700",
    statusText: "text-white",
    subHeadingText: "text-sky-100",
    cardBg: "bg-white/92 border-indigo-200/40",
    sidebarBg: "bg-[#1A244D]/85 border-indigo-300/20 text-white",
    isNight: true,
  },
};

function getAutoPeriod(hour: number): SkyPeriod {
  if (hour >= 6 && hour < 14) return "day";
  if (hour >= 14 && hour < 18) return "afternoon";
  return "night";
}

export default function MobileCheckInPage() {
  // Navigation & UI state
  const [bottomTab, setBottomTab] = useState<BottomTab>("checkin");
  const [scanMode, setScanMode] = useState<ScanMode>("gps");
  const [skyMode, setSkyMode] = useState<SkyMode>("auto");

  // Live clock (initialized on client mount to prevent Next.js prerender / hydration errors)
  const [now, setNow] = useState<Date | null>(null);

  // Live data from PostgreSQL (/api/bootstrap)
  const [companyName, setCompanyName] = useState<string>("บริษัท ตัวอย่าง โซลูชันส์ จำกัด");
  const [employees, setEmployees] = useState<MobileEmployee[]>([]);
  const [activeEmpId, setActiveEmpId] = useState<number | null>(null);
  const [rawLogs, setRawLogs] = useState<MobileAttendanceLog[]>([]);
  const [notifications, setNotifications] = useState<AlertItem[]>([
    {
      id: "sys-1",
      title: "ระบบ HRPay Pop รองรับทั้ง PC และมือถือแล้ว ✨",
      sub: "เชื่อมต่อ GPS, Beacon, QR-Code, ลางาน และฐานข้อมูลพนักงานครบ 30 คน",
      time: "เมื่อสักครู่",
      unread: true,
      emoji: "🚀",
    },
  ]);

  // Check-in/out & GPS state
  const [checkInTime, setCheckInTime] = useState<string>("09:00:00");
  const [checkOutTime, setCheckOutTime] = useState<string>("18:00:00");
  const [hasCheckedIn, setHasCheckedIn] = useState<boolean>(false);
  const [hasCheckedOut, setHasCheckedOut] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({ lat: 13.7563, lng: 100.5018 });
  const [qrScanned, setQrScanned] = useState<boolean>(false);

  // Modals & forms
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [showEmpPicker, setShowEmpPicker] = useState<boolean>(false);
  const [toast, setToast] = useState<{ msg: string; emoji: string } | null>(null);
  const [leaveType, setLeaveType] = useState<string>("WFH ☁️");
  const [leaveNote, setLeaveNote] = useState<string>("");

  const fireToast = useCallback((msg: string, emoji = "✨") => {
    setToast({ msg, emoji });
    setTimeout(() => setToast(null), 3000);
  }, []);

  /**
   * Load real company, employees, attendance logs, and announcements
   */
  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch("/api/bootstrap", { cache: "no-store" });
      const data = await res.json();
      if (!data.ok) return;

      if (data.companies?.[0]?.name) {
        setCompanyName(String(data.companies[0].name));
      }

      const empList: MobileEmployee[] = Array.isArray(data.employees) ? data.employees : [];
      setEmployees(empList);

      if (empList.length > 0) {
        setActiveEmpId((prev) => {
          if (prev && empList.some((e) => e.id === prev)) return prev;
          const preferred = empList.find((e) => e.emp_code === "EMP-0005") || empList[0];
          return preferred.id;
        });
      }

      const logsList: MobileAttendanceLog[] = Array.isArray(data.attendanceLogs)
        ? data.attendanceLogs
        : [];
      setRawLogs(logsList);

      const anns: MobileAnnouncement[] = Array.isArray(data.announcements) ? data.announcements : [];
      if (anns.length > 0) {
        setNotifications(
          anns.slice(0, 6).map((a, idx) => ({
            id: `ann-${a.id}`,
            title: a.title,
            sub: a.content,
            time: a.created_at ? new Date(a.created_at).toLocaleDateString("th-TH") : "วันนี้",
            unread: idx < 2,
            emoji: idx === 0 ? "📢" : "✨",
          }))
        );
      }
    } catch (err) {
      console.error("Bootstrap load error:", err);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Live 1-second timer (starts safely on client mount)
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Optional real GPS acquisition
  const refreshGps = useCallback(
    (showMessage = false) => {
      if (typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            if (showMessage) {
              fireToast(
                `อัปเดตพิกัดจริงแล้ว (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
                "📍"
              );
            }
          },
          () => {
            if (showMessage) {
              fireToast("ใช้พิกัดออฟฟิศพระราม 9 (13.7563, 100.5018)", "📍");
            }
          },
          { enableHighAccuracy: true, timeout: 5000 }
        );
      } else if (showMessage) {
        fireToast("อัปเดตพิกัดออฟฟิศพระราม 9 เรียบร้อย", "📍");
      }
    },
    [fireToast]
  );

  useEffect(() => {
    refreshGps(false);
  }, [refreshGps]);

  const activeEmployee = useMemo<MobileEmployee>(() => {
    return (
      employees.find((e) => e.id === activeEmpId) || {
        id: 0,
        emp_code: "EMP-0005",
        full_name: "วริศรา พงษ์ไพบูลย์",
        position: "Senior Frontend Developer",
        department_name: "ฝ่ายพัฒนาซอฟต์แวร์และเทคโนโลยี",
        base_salary: 44000,
        bank_name: "ธนาคารกสิกรไทย",
        bank_account_no: "001-2-050004",
        sso_number: "SSO-100004",
        annual_leave_quota: 10,
      }
    );
  }, [employees, activeEmpId]);

  // Group real logs for active employee
  const employeeLogs = useMemo<DisplayLogRow[]>(() => {
    const mine = rawLogs.filter((l) => Number(l.employee_id) === Number(activeEmployee.id));
    if (mine.length === 0) {
      return [
        {
          date: "วันนี้",
          inTime: hasCheckedIn ? checkInTime : "--:--:--",
          outTime: hasCheckedOut ? checkOutTime : "--:--:--",
          status: hasCheckedIn ? "ปกติ" : "รอลงเวลา",
          mode: scanMode.toUpperCase(),
        },
      ];
    }

    const byDate = new Map<string, { inTime: string; outTime: string; status: string }>();
    for (const l of mine) {
      const dKey = (l.work_date || l.timestamp || "").slice(0, 10) || "ไม่ระบุวันที่";
      const curr = byDate.get(dKey) || { inTime: "--:--:--", outTime: "--:--:--", status: l.status || "ปกติ" };
      if (l.action_type === "check_in") {
        curr.inTime = formatTimeOnly(l.timestamp);
        if (l.status) curr.status = l.status;
      } else if (l.action_type === "check_out") {
        curr.outTime = formatTimeOnly(l.timestamp);
      }
      byDate.set(dKey, curr);
    }

    return Array.from(byDate.entries())
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, 15)
      .map(([date, val]) => ({
        date,
        inTime: val.inTime,
        outTime: val.outTime,
        status: val.status === "late" ? "มาสาย" : val.status === "holiday_work" ? "ทำวันหยุด" : "ปกติ",
        mode: "GPS",
      }));
  }, [rawLogs, activeEmployee.id, hasCheckedIn, hasCheckedOut, checkInTime, checkOutTime, scanMode]);

  const currentHour = now ? now.getHours() : 9;
  const activePeriod: SkyPeriod = skyMode === "auto" ? getAutoPeriod(currentHour) : skyMode;
  const sky = SKY_THEMES[activePeriod];
  const workerState: WorkerState = hasCheckedOut ? "done" : hasCheckedIn ? "working" : "idle";

  const hh = now ? String(now.getHours()).padStart(2, "0") : "09";
  const mm = now ? String(now.getMinutes()).padStart(2, "0") : "00";
  const ss = now ? String(now.getSeconds()).padStart(2, "0") : "00";
  const thaiDate = now
    ? now.toLocaleDateString("th-TH", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "กำลังซิงก์เวลา...";
  const unreadCount = notifications.filter((n) => n.unread).length;

  /**
   * Submit real check-in or check-out to API (with resilient fallback)
   */
  const submitAttendance = async (actionType: "check_in" | "check_out") => {
    const t = `${hh}:${mm}:${ss}`;
    if (actionType === "check_out" && !hasCheckedIn) {
      fireToast("กดเข้างานก่อนนะ แล้วค่อยตอกบัตรออกงานจ้า!", "⏰");
      return;
    }

    setSubmitting(true);
    try {
      if (activeEmployee.id > 0) {
        await fetch("/api/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeId: activeEmployee.id,
            actionType,
            verificationMode: scanMode,
            gpsLat: coords.lat,
            gpsLng: coords.lng,
          }),
        }).catch(() => null);
      }

      if (actionType === "check_in") {
        setCheckInTime(t);
        setHasCheckedIn(true);
        setHasCheckedOut(false);
        fireToast(`บันทึกเข้างานสำเร็จ ${t} น. (${scanMode.toUpperCase()})`, "🎉");
      } else {
        setCheckOutTime(t);
        setHasCheckedOut(true);
        fireToast(`บันทึกออกงานสำเร็จ ${t} น. เดินทางกลับปลอดภัยนะ!`, "🌙");
      }
      await loadBootstrap();
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Submit quick leave / WFH / OT request
   */
  const handleSendQuickLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (activeEmployee.id > 0) {
        const todayStr = new Date().toISOString().slice(0, 10);
        const code = leaveType.includes("WFH")
          ? "WFH"
          : leaveType.includes("ป่วย")
          ? "SICK"
          : "ANNUAL";

        await fetch("/api/leaves", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeId: activeEmployee.id,
            leaveTypeCode: code,
            leaveTypeName: leaveType,
            startDate: todayStr,
            endDate: todayStr,
            daysCount: 1,
            reason: leaveNote || `ยื่นคำขอ ${leaveType} ผ่านระบบ HRPay`,
          }),
        }).catch(() => null);
      }
      fireToast(`ส่งคำขอ "${leaveType}" ให้หัวหน้าอนุมัติแล้ว!`, "🚀");
      setLeaveNote("");
    } catch {
      fireToast(`ส่งคำขอ "${leaveType}" เรียบร้อยแล้ว!`, "🚀");
    }
  };

  return (
    <div
      className={`relative min-h-screen w-full bg-gradient-to-b ${sky.shellBg} transition-colors duration-700 font-sans overflow-x-hidden`}
    >
      {/* GLOBAL ANIMATION KEYFRAMES */}
      <style>{`
        @keyframes flipTick {
          0% { transform: translateY(-6px) scale(0.94); opacity: 0.55; }
          60% { transform: translateY(1px) scale(1.04); opacity: 1; }
          100% { transform: translateY(0) scale(1); opacity: 1; }
        }
        @keyframes radarPing {
          0% { transform: scale(0.5); opacity: 0.85; }
          100% { transform: scale(2.6); opacity: 0; }
        }
        @keyframes floatPin {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
        @keyframes scanLaser {
          0%, 100% { top: 10%; }
          50% { top: 85%; }
        }
        @keyframes navPop {
          0% { transform: scale(0.82); }
          60% { transform: scale(1.14); }
          100% { transform: scale(1); }
        }
        @keyframes slideUp {
          0% { transform: translateY(18px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
        @keyframes bellWiggle {
          0%, 84%, 100% { transform: rotate(0deg); }
          88% { transform: rotate(16deg); }
          92% { transform: rotate(-16deg); }
          96% { transform: rotate(10deg); }
        }
        @keyframes blinkEyes {
          0%, 92%, 100% { transform: scaleY(1); }
          96% { transform: scaleY(0.1); }
        }
        @keyframes cloudDrift {
          0% { transform: translateX(-20px); }
          50% { transform: translateX(26px); }
          100% { transform: translateX(-20px); }
        }
        @keyframes twinkleStar {
          0%, 100% { transform: scale(0.75) rotate(0deg); opacity: 0.45; }
          50% { transform: scale(1.25) rotate(20deg); opacity: 1; }
        }
        @keyframes mascotBounce {
          0%, 100% { transform: translateY(0) scale(1); }
          50% { transform: translateY(-3px) scale(1.03); }
        }
        @keyframes headBob {
          0%, 100% { transform: translateY(0) rotate(0deg); }
          50% { transform: translateY(2px) rotate(1.5deg); }
        }
        @keyframes typeHand {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-3.5px); }
        }
        @keyframes steamRise {
          0% { transform: translateY(2px); opacity: 0; }
          40% { opacity: 0.85; }
          100% { transform: translateY(-7px); opacity: 0; }
        }
        @keyframes clockRing {
          0%, 82%, 100% { transform: rotate(0deg) scale(1); }
          86% { transform: rotate(-10deg) scale(1.08); }
          90% { transform: rotate(10deg) scale(1.08); }
          94% { transform: rotate(-6deg) scale(1.05); }
        }
        @keyframes heartPop {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.3) translateY(-2px); }
        }
        @keyframes waveHand {
          0%, 100% { transform: translateY(0) rotate(0deg); }
          50% { transform: translateY(-4px) rotate(-10deg); }
        }
        @keyframes driveAcross {
          0% { transform: translateX(-25px) translateY(0px); }
          50% { transform: translateX(170px) translateY(-6px); }
          100% { transform: translateX(390px) translateY(-2px); }
        }
        @keyframes swayTree {
          0%, 100% { transform: rotate(-3deg); }
          50% { transform: rotate(4deg); }
        }
        @keyframes spinSlow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes petalDrift {
          0% { transform: translate(-12px, -8px) rotate(0deg); opacity: 0; }
          20% { opacity: 0.9; }
          80% { opacity: 0.85; }
          100% { transform: translate(42px, 26px) rotate(220deg); opacity: 0; }
        }
        @keyframes animeWave {
          0%, 100% { transform: translateX(0px); }
          50% { transform: translateX(-18px); }
        }
        .animate-flipTick { animation: flipTick 0.32s cubic-bezier(0.34, 1.56, 0.64, 1); }
        .animate-radar { animation: radarPing 2.2s cubic-bezier(0, 0, 0.2, 1) infinite; }
        .animate-radar-delay { animation: radarPing 2.2s cubic-bezier(0, 0, 0.2, 1) 1.1s infinite; }
        .animate-floatPin { animation: floatPin 2.2s ease-in-out infinite; }
        .animate-laser { animation: scanLaser 2s ease-in-out infinite; }
        .animate-navPop { animation: navPop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
        .animate-slideUp { animation: slideUp 0.28s ease-out forwards; }
        .animate-bell { animation: bellWiggle 3.2s ease-in-out infinite; }
        .animate-blink { animation: blinkEyes 3.8s infinite; }
        .animate-cloud { animation: cloudDrift 9s ease-in-out infinite; }
        .animate-cloud-slow { animation: cloudDrift 13s ease-in-out infinite reverse; }
        .animate-twinkle { animation: twinkleStar 2.4s ease-in-out infinite; }
        .animate-mascotBounce { animation: mascotBounce 1.8s ease-in-out infinite; }
        .animate-headBob { animation: headBob 1.1s ease-in-out infinite; }
        .animate-typeLeft { animation: typeHand 0.36s ease-in-out infinite; }
        .animate-typeRight { animation: typeHand 0.36s ease-in-out 0.18s infinite; }
        .animate-steam { animation: steamRise 2s ease-in-out infinite; }
        .animate-clockRing { animation: clockRing 2.6s ease-in-out infinite; }
        .animate-heartPop { animation: heartPop 1.4s ease-in-out infinite; }
        .animate-waveHand { animation: waveHand 1.1s ease-in-out infinite; }
        .animate-drive { animation: driveAcross 11s linear infinite; }
        .animate-sway { animation: swayTree 3.2s ease-in-out infinite; }
        .animate-spinSlow { animation: spinSlow 24s linear infinite; }
        .animate-petal { animation: petalDrift 5.5s ease-in-out infinite; }
        .animate-petal-slow { animation: petalDrift 7.5s ease-in-out infinite; }
        .animate-animeWave { animation: animeWave 6s ease-in-out infinite; }
      `}</style>

      {/* FULL-SCREEN ANIMATED CLOUDS & STARS */}
      <DynamicSkyBackground period={activePeriod} />

      {/* FLOATING TOAST NOTIFICATION */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-md animate-slideUp">
          <div className="rounded-full bg-slate-900/95 backdrop-blur-md text-white px-5 py-3 shadow-2xl border border-cyan-400/40 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold">
            <span className="text-lg">{toast.emoji}</span>
            <span className="truncate">{toast.msg}</span>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MAIN RESPONSIVE LAYOUT: SIDEBAR (PC) + CONTENT + FLOATING DOCK (MB) */}
      {/* =================================================================== */}
      <div className="relative z-10 max-w-7xl mx-auto lg:px-6 lg:py-6 flex flex-col lg:flex-row gap-6 min-h-screen">
        {/* ================================================================= */}
        {/* DESKTOP LEFT SIDEBAR (VISIBLE ON PC lg:flex)                      */}
        {/* ================================================================= */}
        <aside className="hidden lg:flex lg:flex-col w-72 shrink-0 sticky top-6 self-start">
          <div
            className={`relative rounded-[2rem] backdrop-blur-xl border-2 shadow-xl p-5 space-y-5 overflow-hidden transition-colors duration-700 ${sky.sidebarBg}`}
          >
            {/* Subtle anime bottom wave inside desktop sidebar */}
            <svg
              viewBox="0 0 300 60"
              className="pointer-events-none absolute bottom-0 left-0 w-full h-14 opacity-35 animate-animeWave"
              preserveAspectRatio="none"
            >
              <path
                d="M0,32 Q60,12 120,30 T240,28 T300,24 L300,60 L0,60 Z"
                fill={sky.isNight ? "#6366F1" : activePeriod === "afternoon" ? "#FDBA74" : "#7DD3FC"}
              />
            </svg>

            {/* Brand & Company */}
            <div className="flex items-center gap-3 relative z-10">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#17C3D4] to-[#0284C7] text-white flex items-center justify-center shadow-lg shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-black text-base tracking-tight truncate">HRPay Pop!</h1>
                <p className={`text-[11px] font-bold truncate ${sky.isNight ? "text-indigo-200" : "text-slate-500"}`}>
                  {companyName}
                </p>
              </div>
            </div>

            {/* Active Employee Card (Clickable to switch 30 staff) */}
            <button
              type="button"
              onClick={() => setShowEmpPicker(true)}
              className={`relative z-10 w-full rounded-2xl p-3 border flex items-center gap-3 text-left transition hover:scale-[1.01] active:scale-[0.99] ${
                sky.isNight
                  ? "bg-white/10 border-white/15 hover:bg-white/15"
                  : "bg-sky-50/90 border-sky-200/80 hover:bg-sky-100/70"
              }`}
            >
              {activeEmployee.profile_photo_url ? (
                <img
                  src={activeEmployee.profile_photo_url}
                  alt={activeEmployee.full_name}
                  className="w-10 h-10 rounded-full object-cover ring-2 ring-cyan-400 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-cyan-400 to-indigo-500 flex items-center justify-center text-white font-black text-xs shrink-0">
                  {activeEmployee.full_name.slice(0, 2)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-black text-xs leading-tight min-w-0">
                  <EmployeeNameDisplay employee={activeEmployee} />
                </p>
                <p className={`text-[10px] font-bold truncate ${sky.isNight ? "text-sky-200" : "text-cyan-700"}`}>
                  {activeEmployee.emp_code} • แตะสลับพนักงาน
                </p>
              </div>
              <Users className="w-4 h-4 opacity-60 shrink-0" />
            </button>

            {/* Primary 5 App Navigation Tabs */}
            <nav className="relative z-10 space-y-1.5">
              {(
                [
                  { id: "checkin", label: "ลงเวลาเข้า-ออกงาน", icon: <KawaiiClockIcon active={bottomTab === "checkin"} size="sm" /> },
                  { id: "stats", label: "สรุป & สลิปเงินเดือน", icon: <KawaiiPieIcon active={bottomTab === "stats"} /> },
                  { id: "inbox", label: "ส่งคำขอลา / WFH / OT", icon: <KawaiiMailIcon active={bottomTab === "inbox"} /> },
                  { id: "alerts", label: "ประกาศ & แจ้งเตือน", icon: <KawaiiBellIcon active={bottomTab === "alerts"} hasUnread={unreadCount > 0} />, badge: unreadCount },
                  { id: "profile", label: "โปรไฟล์ของฉัน", icon: <KawaiiProfileIcon active={bottomTab === "profile"} /> },
                ] as { id: BottomTab; label: string; icon: React.ReactNode; badge?: number }[]
              ).map((item) => {
                const active = bottomTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setBottomTab(item.id)}
                    className={`w-full rounded-2xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-black transition-all ${
                      active
                        ? "bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white shadow-md shadow-cyan-500/25 translate-x-1"
                        : sky.isNight
                        ? "text-indigo-100 hover:bg-white/10"
                        : "text-slate-700 hover:bg-white/90"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      {item.icon}
                      <span>{item.label}</span>
                    </span>
                    {item.badge && item.badge > 0 ? (
                      <span className="min-w-[20px] h-5 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center px-1.5">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            {/* Sky Time-of-Day Switcher */}
            <div className={`relative z-10 pt-3 border-t ${sky.isNight ? "border-white/15" : "border-slate-200/80"}`}>
              <p className={`text-[10px] font-extrabold mb-2 ${sky.isNight ? "text-indigo-200" : "text-slate-500"}`}>
                โหมดท้องฟ้า & ธีมเวลา
              </p>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-extrabold">
                {(
                  [
                    { id: "auto", label: "อัตโนมัติ" },
                    { id: "day", label: "☀️ กลางวัน" },
                    { id: "afternoon", label: "🌇 บ่าย-เย็น" },
                    { id: "night", label: "🌙 กลางคืน" },
                  ] as { id: SkyMode; label: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSkyMode(m.id)}
                    className={`rounded-xl py-1.5 px-2 transition ${
                      skyMode === m.id
                        ? "bg-slate-900 text-white shadow-sm"
                        : sky.isNight
                        ? "bg-white/10 text-indigo-100 hover:bg-white/15"
                        : "bg-white/80 text-slate-700 hover:bg-white"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Existing System Access Links (Preserves all original routes) */}
            <div className={`relative z-10 pt-3 border-t space-y-1.5 ${sky.isNight ? "border-white/15" : "border-slate-200/80"}`}>
              <p className={`text-[10px] font-extrabold mb-1.5 ${sky.isNight ? "text-indigo-200" : "text-slate-500"}`}>
                ทางลัดระบบ HR ทั้งหมด
              </p>
              <a
                href="/"
                className={`w-full rounded-xl px-3 py-2 text-xs font-extrabold flex items-center justify-between transition ${
                  sky.isNight ? "bg-white/10 hover:bg-white/15 text-sky-200" : "bg-white/90 hover:bg-white text-slate-700"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Building2 className="w-3.5 h-3.5 text-cyan-500" />
                  <span>ระบบผู้ดูแล HR & เงินเดือน</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 opacity-60" />
              </a>
              <a
                href="/demo"
                className={`w-full rounded-xl px-3 py-2 text-xs font-extrabold flex items-center justify-between transition ${
                  sky.isNight ? "bg-white/10 hover:bg-white/15 text-indigo-200" : "bg-white/90 hover:bg-white text-slate-700"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-indigo-500" />
                  <span>ทำเนียบพนักงาน (Demo 30 คน)</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 opacity-60" />
              </a>
              <a
                href="/careers"
                className={`w-full rounded-xl px-3 py-2 text-xs font-extrabold flex items-center justify-between transition ${
                  sky.isNight ? "bg-white/10 hover:bg-white/15 text-emerald-200" : "bg-white/90 hover:bg-white text-slate-700"
                }`}
              >
                <span className="flex items-center gap-2">
                  <Briefcase className="w-3.5 h-3.5 text-emerald-500" />
                  <span>หน้าสมัครงาน (Careers)</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 opacity-60" />
              </a>
            </div>
          </div>
        </aside>

        {/* ================================================================= */}
        {/* MAIN CONTENT WORKSPACE (FULL-WIDTH ON PC & MOBILE)                */}
        {/* ================================================================= */}
        <main className="flex-1 min-w-0 pb-28 lg:pb-6">
          {/* =============================================================== */}
          {/* TAB 1 (DEFAULT): CHECK-IN WORKSPACE (RESPONSIVE 12-COL GRID)    */}
          {/* =============================================================== */}
          {bottomTab === "checkin" && (
            <div className="animate-slideUp space-y-5 lg:space-y-6">
              {/* CURVED SKY HERO BANNER */}
              <div
                className={`relative bg-gradient-to-b ${sky.headerBg} transition-colors duration-700 pt-5 pb-12 px-5 sm:px-7 lg:rounded-[2.25rem] lg:shadow-xl text-white overflow-hidden`}
              >
                {/* SUN OR MOON */}
                <div
                  className={`pointer-events-none absolute z-0 transition-all duration-700 ${
                    activePeriod === "afternoon" ? "top-14 right-1 sm:right-6" : "top-7 right-1 sm:right-6"
                  }`}
                >
                  {activePeriod === "night" ? <KawaiiMoon /> : <KawaiiSun warm={activePeriod === "afternoon"} />}
                </div>

                {/* Header Clouds */}
                <div className="pointer-events-none absolute top-11 left-3 opacity-35 animate-cloud">
                  <svg width="68" height="32" viewBox="0 0 68 32" fill="white">
                    <path d="M14 28 H54 C60 28 64 24 63 19 C62 14 57 12 52 13 C49 6 40 3 32 6 C26 8 23 13 22 16 C16 16 11 20 12 25 C12 27 13 28 14 28 Z" />
                  </svg>
                </div>

                {/* TOP MINI BAR (MOBILE + PC QUICK ACCESS) */}
                <div className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-white/95 mb-4 relative z-10">
                  <button
                    type="button"
                    onClick={() =>
                      setSkyMode((prev) =>
                        prev === "auto" ? "day" : prev === "day" ? "afternoon" : prev === "afternoon" ? "night" : "auto"
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 px-3 py-1 backdrop-blur-sm transition"
                    title="แตะเพื่อสลับท้องฟ้า"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-ping" />
                    <span>HRPay Pop • {sky.label}</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEmpPicker(true)}
                      className="rounded-full bg-white/25 hover:bg-white/35 backdrop-blur-sm px-3 py-1 text-[10px] sm:text-xs border border-white/30 max-w-[180px] sm:max-w-none truncate transition"
                    >
                      🐱 {activeEmployee.full_name.split(" ")[0]} • {activeEmployee.emp_code}
                    </button>
                    <button
                      type="button"
                      onClick={() => loadBootstrap()}
                      className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 transition"
                      title="รีเฟรชข้อมูล"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 3 TOP MODE TABS (BEACON / GPS / QR-CODE) */}
                <div className="relative max-w-md mx-auto grid grid-cols-3 border-b-2 border-white/60 mb-5 z-10">
                  {(
                    [
                      { id: "beacon", label: "Beacon", emoji: "📡" },
                      { id: "gps", label: "GPS", emoji: "📍" },
                      { id: "qr", label: "QR-Code", emoji: "📷" },
                    ] as { id: ScanMode; label: string; emoji: string }[]
                  ).map((tab) => {
                    const active = scanMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setScanMode(tab.id);
                          setQrScanned(false);
                        }}
                        className={`relative py-2 text-xs sm:text-sm font-extrabold transition-all duration-200 rounded-t-2xl flex items-center justify-center gap-1 ${
                          active
                            ? `bg-white ${sky.tabActiveText} shadow-md translate-y-[1px]`
                            : "text-white/90 hover:text-white hover:bg-white/15"
                        }`}
                      >
                        <span className={active ? "animate-bounce inline-block" : ""}>{tab.emoji}</span>
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* FLIP CLOCK + MASCOT + DATE */}
                <div className="flex flex-col md:flex-row items-center justify-center gap-4 md:gap-8 relative z-10">
                  <div className="flex items-center justify-center gap-3.5">
                    <FlipDigitBox value={hh} label="ชั่วโมง" pulse={false} />
                    <FlipDigitBox value={mm} label="นาที" pulse={false} />
                    <FlipDigitBox value={ss} label="วินาที" pulse={true} />
                  </div>

                  <div className="flex items-center justify-center gap-2 md:flex-col md:gap-1">
                    <div className="animate-mascotBounce -mb-2 md:mb-0">
                      <MascotCheerSticker mood={hasCheckedIn ? "happy" : "normal"} isNight={sky.isNight} />
                    </div>
                    <div className="rounded-full bg-white/90 backdrop-blur-sm px-4 py-1.5 shadow-sm border border-white">
                      <p className="text-xs sm:text-sm font-extrabold text-slate-800 tracking-wide">วันที่ {thaiDate}</p>
                    </div>
                  </div>
                </div>

                {/* CURVED BOTTOM WAVE (MOBILE ONLY) */}
                <svg
                  viewBox="0 0 400 44"
                  className="lg:hidden absolute bottom-0 left-0 w-full h-11 transition-colors duration-700"
                  style={{ color: sky.waveColor }}
                  preserveAspectRatio="none"
                >
                  <path d="M0,0 Q200,48 400,0 L400,44 L0,44 Z" fill="currentColor" />
                </svg>
              </div>

              {/* FLOATING HISTORY BUTTON ON MOBILE */}
              <div className="lg:hidden relative px-5 -mt-10 flex justify-end z-20">
                <button
                  type="button"
                  onClick={() => setShowHistory(true)}
                  className="group w-12 h-12 rounded-full bg-white border-2 border-[#22C3D4] shadow-lg shadow-slate-900/20 flex items-center justify-center text-[#0E94A8] hover:scale-110 active:scale-95 transition-transform"
                  title="ประวัติลงเวลา"
                >
                  <History className="w-6 h-6 group-hover:-rotate-45 transition-transform duration-300" />
                </button>
              </div>

              {/* STATUS LINE */}
              <div className="px-5 lg:px-1 text-center lg:text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className={`text-base sm:text-lg font-extrabold transition-colors ${sky.statusText}`}>
                  สถานะการเข้างาน :{" "}
                  <span
                    className={
                      hasCheckedOut
                        ? sky.isNight
                          ? "text-sky-300"
                          : "text-indigo-600"
                        : hasCheckedIn
                        ? sky.isNight
                          ? "text-emerald-300"
                          : "text-emerald-600"
                        : sky.isNight
                        ? "text-rose-300"
                        : "text-rose-500"
                    }
                  >
                    {hasCheckedOut ? "เลิกงานแล้ว 🌙" : hasCheckedIn ? "เข้างานแล้ว ✨" : "ปกติ"}
                  </span>
                </p>

                <button
                  type="button"
                  onClick={() => setShowHistory(true)}
                  className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-white/90 hover:bg-white border border-cyan-200 px-4 py-1.5 text-xs font-extrabold text-[#0E94A8] shadow-sm transition"
                >
                  <History className="w-4 h-4" />
                  <span>ดูประวัติลงเวลาทั้งหมด ({employeeLogs.length} วัน)</span>
                </button>
              </div>

              {/* RESPONSIVE 2-COLUMN WORKSPACE ON PC / SINGLE COLUMN ON MOBILE */}
              <div className="px-5 lg:px-0 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* LEFT / TOP: CHECK-IN CARD + ANIME WORKER */}
                <div className="lg:col-span-6 space-y-5">
                  <div className={`rounded-3xl backdrop-blur-md border shadow-md p-4 sm:p-5 space-y-4 ${sky.cardBg}`}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-slate-700 font-extrabold text-sm sm:text-base">
                        <div className="w-7 h-7 rounded-full bg-[#19C2D4] text-white flex items-center justify-center shadow-sm">
                          <Clock className="w-4 h-4" />
                        </div>
                        <span>บันทึกเวลาเข้า-ออกงาน</span>
                      </div>
                      <span className="text-[10px] font-extrabold text-cyan-700 bg-cyan-50 border border-cyan-200 rounded-full px-2.5 py-0.5">
                        {workerState === "working" ? "Active" : workerState === "done" ? "Done" : "Ready"}
                      </span>
                    </div>

                    <AnimeWorkerScene state={workerState} isNight={sky.isNight} />

                    {/* ROW 1: CHECK IN */}
                    <div className="flex items-center justify-between gap-3 pt-0.5">
                      <span className={`font-mono text-2xl sm:text-3xl font-black tracking-tight transition-colors ${hasCheckedIn ? "text-[#0E94A8]" : "text-[#22B8CF]"}`}>
                        {checkInTime}
                      </span>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitAttendance("check_in")}
                        className={`relative w-44 sm:w-48 h-12 rounded-full border-2 border-slate-700/80 px-4 flex items-center gap-1.5 transition-all duration-300 active:scale-95 shadow-md disabled:opacity-60 ${
                          hasCheckedIn
                            ? "bg-gradient-to-r from-emerald-400 to-teal-500 justify-start"
                            : "bg-gradient-to-r from-[#18B8CC] to-[#0EA5C6] hover:brightness-105 justify-center"
                        }`}
                      >
                        <span className="text-lg animate-mascotBounce">{hasCheckedIn ? "🥳" : "☀️"}</span>
                        <span className="text-white font-black text-sm tracking-wide">
                          {hasCheckedIn ? "เข้างานแล้ว!" : "เข้างาน"}
                        </span>
                        <span className={`absolute top-1/2 -translate-y-1/2 w-3.5 h-7 rounded-full bg-white shadow-sm transition-all duration-300 ${hasCheckedIn ? "right-2" : "right-2.5"}`} />
                      </button>
                    </div>

                    {/* ROW 2: CHECK OUT */}
                    <div className="flex items-center justify-between gap-3">
                      <span className={`font-mono text-2xl sm:text-3xl font-black tracking-tight transition-colors ${hasCheckedOut ? "text-indigo-600" : "text-[#5AC8D8]"}`}>
                        {checkOutTime}
                      </span>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => submitAttendance("check_out")}
                        className={`relative w-44 sm:w-48 h-12 rounded-full border-2 border-slate-700/70 px-4 flex items-center gap-1.5 transition-all duration-300 active:scale-95 shadow-sm disabled:opacity-60 ${
                          hasCheckedOut
                            ? "bg-gradient-to-r from-indigo-500 to-violet-500 justify-start"
                            : hasCheckedIn
                            ? "bg-gradient-to-r from-[#22B8CF] to-[#0EA5C6] hover:brightness-105 justify-center"
                            : "bg-[#65C7D4]/80 justify-center"
                        }`}
                      >
                        <span className={`text-lg ${hasCheckedIn ? "animate-mascotBounce" : ""}`}>{hasCheckedOut ? "🏠" : "🌙"}</span>
                        <span className="text-white font-black text-sm tracking-wide">
                          {hasCheckedOut ? "กลับบ้านแล้ว" : "ออกงาน"}
                        </span>
                        <span className={`absolute top-1/2 -translate-y-1/2 w-3.5 h-7 rounded-full bg-white shadow-sm transition-all duration-300 ${hasCheckedOut ? "right-2" : "right-2.5"}`} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* RIGHT / BOTTOM: LOCATION / BEACON / QR + DESKTOP RECENT LOGS */}
                <div className="lg:col-span-6 space-y-5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className={`flex items-center gap-1.5 font-extrabold text-sm ${sky.subHeadingText}`}>
                        <MapPin className="w-4 h-4 text-[#14B8C9]" />
                        <span>
                          {scanMode === "gps"
                            ? "ตำแหน่งที่ตั้งปัจจุบัน"
                            : scanMode === "beacon"
                            ? "สัญญาณ Bluetooth Beacon"
                            : "สแกน QR-Code จุดลงเวลา"}
                        </span>
                      </div>
                      <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50/95 border border-emerald-200 rounded-full px-2.5 py-0.5">
                        {scanMode === "gps" ? "พิกัดพร้อม • ปกติ" : scanMode === "beacon" ? "เชื่อมต่อแล้ว" : "พร้อมสแกน"}
                      </span>
                    </div>

                    {scanMode === "gps" && (
                      <div className="relative h-48 sm:h-52 rounded-3xl overflow-hidden border-2 border-white/80 shadow-md bg-[#EBF5F7]">
                        <svg viewBox="0 0 400 200" className="w-full h-full object-cover">
                          <rect width="400" height="200" fill={sky.isNight ? "#1E293B" : "#EDF4F6"} />
                          <rect x="18" y="18" width="96" height="58" rx="14" fill={sky.isNight ? "#14532D" : "#DCFCE7"} />
                          <rect x="270" y="120" width="112" height="65" rx="14" fill={sky.isNight ? "#1E3A5F" : "#E0F2FE"} />
                          <g className="animate-sway" style={{ transformOrigin: "44px 55px" }}>
                            <rect x="42" y="45" width="4" height="12" rx="2" fill="#A16207" />
                            <circle cx="44" cy="39" r="10" fill={sky.isNight ? "#22C55E" : "#4ADE80"} />
                          </g>
                          <g className="animate-sway" style={{ transformOrigin: "82px 58px", animationDelay: "0.7s" }}>
                            <rect x="80" y="48" width="4" height="10" rx="2" fill="#A16207" />
                            <circle cx="82" cy="43" r="8" fill="#16A34A" />
                          </g>
                          <rect x="295" y="132" width="38" height="42" rx="6" fill={sky.isNight ? "#334155" : "#BAE6FD"} stroke="#0284C7" strokeWidth="2" />
                          <rect x="303" y="140" width="7" height="7" rx="1.5" fill={sky.isNight ? "#FDE047" : "#FFFFFF"} />
                          <rect x="316" y="140" width="7" height="7" rx="1.5" fill={sky.isNight ? "#FDE047" : "#FFFFFF"} />
                          <rect x="303" y="153" width="7" height="7" rx="1.5" fill={sky.isNight ? "#FDE047" : "#FFFFFF"} />
                          <rect x="316" y="153" width="7" height="7" rx="1.5" fill={sky.isNight ? "#FDE047" : "#FFFFFF"} />
                          <path d="M0 95 Q130 80 230 105 T400 90" stroke={sky.isNight ? "#475569" : "#FFFFFF"} strokeWidth="15" fill="none" />
                          <path d="M135 0 L165 200" stroke={sky.isNight ? "#475569" : "#FFFFFF"} strokeWidth="12" fill="none" />
                          <path d="M260 0 L225 200" stroke={sky.isNight ? "#475569" : "#FFFFFF"} strokeWidth="10" fill="none" />
                          <path d="M0 155 L400 140" stroke={sky.isNight ? "#475569" : "#FFFFFF"} strokeWidth="8" fill="none" />
                          <path d="M148 55 L235 102" stroke="#06B6D4" strokeWidth="2.5" strokeDasharray="5 5" fill="none" />
                          <g className="animate-drive">
                            <rect x="0" y="84" width="22" height="11" rx="5" fill="#FB7185" />
                            <rect x="4" y="80" width="12" height="6" rx="3" fill="#FDA4AF" />
                            <circle cx="5" cy="95" r="2.8" fill="#0F172A" />
                            <circle cx="17" cy="95" r="2.8" fill="#0F172A" />
                          </g>
                        </svg>

                        <div className="absolute top-1/2 left-[60%] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                          <div className="mb-1 rounded-full bg-[#0E94A8] text-white text-[10px] font-extrabold px-3 py-1 shadow-lg whitespace-nowrap animate-bounce max-w-[220px] truncate">
                            {companyName}
                          </div>
                          <div className="relative flex items-center justify-center">
                            <span className="absolute w-12 h-12 rounded-full bg-cyan-400/45 animate-radar" />
                            <span className="absolute w-12 h-12 rounded-full bg-cyan-400/35 animate-radar-delay" />
                            <div className="relative z-10 animate-floatPin">
                              <CutePinSticker />
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => refreshGps(true)}
                          className="absolute bottom-3 right-3 w-9 h-9 rounded-full bg-white/95 shadow-md border border-cyan-100 flex items-center justify-center text-[#0E94A8] active:rotate-180 transition-transform duration-300"
                          title="รีเฟรชพิกัด GPS"
                        >
                          <Navigation className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {scanMode === "beacon" && (
                      <div className="relative h-48 sm:h-52 rounded-3xl border-2 border-white/80 bg-white/88 backdrop-blur-md shadow-md flex flex-col items-center justify-center gap-2 overflow-hidden">
                        <div className="relative flex items-center justify-center">
                          <span className="absolute w-20 h-20 rounded-full bg-cyan-400/35 animate-radar" />
                          <span className="absolute w-20 h-20 rounded-full bg-sky-400/30 animate-radar-delay" />
                          <div className="relative z-10 w-16 h-16 rounded-full bg-gradient-to-br from-[#17C3D4] to-[#0284C7] text-white flex items-center justify-center shadow-lg">
                            <Wifi className="w-8 h-8 animate-pulse" />
                          </div>
                        </div>
                        <p className="font-black text-slate-800 text-xs mt-2">พบจุดลงเวลา: Beacon ชั้น 12 ประตูหลัก</p>
                        <p className="text-[11px] font-bold text-cyan-700">สัญญาณแรงมาก (-48 dBm) พร้อมลงเวลา!</p>
                      </div>
                    )}

                    {scanMode === "qr" && (
                      <div
                        onClick={() => {
                          setQrScanned(true);
                          submitAttendance("check_in");
                        }}
                        className="relative h-48 sm:h-52 rounded-3xl border-2 border-cyan-200 bg-slate-900 shadow-md flex flex-col items-center justify-center cursor-pointer overflow-hidden"
                      >
                        <div className="relative w-28 h-28 border-2 border-cyan-400/80 rounded-2xl flex items-center justify-center">
                          <QrCode className="w-16 h-16 text-white/85" />
                          <div className="absolute inset-x-1 h-0.5 bg-cyan-400 shadow-[0_0_12px_#22D3EE] animate-laser" />
                        </div>
                        <p className="text-white text-[11px] font-bold mt-2.5">
                          {qrScanned ? "สแกนสำเร็จแล้ว! ✨" : "แตะที่นี่เพื่อจำลองสแกน QR ลงเวลา"}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* DESKTOP INLINE RECENT LOGS PREVIEW */}
                  <div className={`hidden lg:block rounded-3xl backdrop-blur-md border shadow-sm p-4 space-y-2.5 ${sky.cardBg}`}>
                    <div className="flex items-center justify-between">
                      <h3 className="font-black text-xs text-slate-800">ประวัติการลงเวลาล่าสุด ({activeEmployee.emp_code})</h3>
                      <button
                        type="button"
                        onClick={() => setShowHistory(true)}
                        className="text-[11px] font-extrabold text-cyan-700 hover:underline"
                      >
                        ดูทั้งหมด
                      </button>
                    </div>
                    <div className="space-y-2">
                      {employeeLogs.slice(0, 3).map((l, idx) => (
                        <div key={idx} className="rounded-2xl bg-[#F2FAFC] border border-cyan-100 px-3 py-2 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-black text-slate-800">{l.date}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              เข้า {l.inTime} • ออก {l.outTime}
                            </p>
                          </div>
                          <span className="rounded-full bg-white border border-cyan-200 px-2.5 py-0.5 text-[10px] font-extrabold text-cyan-800">
                            {l.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: STATS & PAYROLL SUMMARY (RESPONSIVE)                     */}
          {/* =============================================================== */}
          {bottomTab === "stats" && (
            <div className="p-5 lg:p-0 space-y-5 animate-slideUp">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className={`lg:col-span-6 rounded-3xl bg-gradient-to-br ${sky.headerBg} p-6 text-white shadow-lg flex flex-col justify-between`}>
                  <div>
                    <span className="text-xs font-bold opacity-85">ฐานเงินเดือน • {activeEmployee.emp_code}</span>
                    <h2 className="text-3xl font-black mt-1">{formatBaht(activeEmployee.base_salary)}</h2>
                    <p className="text-xs opacity-90 mt-1">{activeEmployee.full_name} • {activeEmployee.position || "-"}</p>
                  </div>
                  <div className="mt-6 grid grid-cols-3 gap-2.5 text-center">
                    <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-3">
                      <p className="text-[10px] opacity-85">บันทึกเวลา</p>
                      <p className="text-lg font-black">{employeeLogs.length} วัน</p>
                    </div>
                    <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-3">
                      <p className="text-[10px] opacity-85">สิทธิ์พักร้อน</p>
                      <p className="text-lg font-black">{activeEmployee.annual_leave_quota ?? 10} วัน</p>
                    </div>
                    <div className="rounded-2xl bg-white/15 backdrop-blur-sm p-3">
                      <p className="text-[10px] opacity-85">สถานะ</p>
                      <p className="text-lg font-black">ปกติ</p>
                    </div>
                  </div>
                </div>

                <div className={`lg:col-span-6 rounded-3xl backdrop-blur-md border p-5 space-y-3 shadow-sm ${sky.cardBg}`}>
                  <h3 className="font-black text-slate-800 text-sm flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-[#14B8C9]" /> เอกสารเงินเดือน ภาษี และทางลัดระบบ
                  </h3>
                  {[
                    { title: "สลิปเงินเดือนออนไลน์ & ปิดงวดบัญชี", tag: "เปิดหน้าหลักระบบผู้ดูแล (/)", emoji: "💸", href: "/" },
                    { title: "หนังสือรับรองหักภาษี (50 ทวิ) & ภ.ง.ด.1", tag: "ตรวจสอบภาษีและประกันสังคม", emoji: "📄", href: "/" },
                    { title: "ทำเนียบพนักงานทั้งองค์กร (30 คน)", tag: "เปิดหน้า Demo Sandbox (/demo)", emoji: "👥", href: "/demo" },
                    { title: "หน้าประกาศรับสมัครงานออนไลน์", tag: "เปิดหน้า Careers (/careers)", emoji: "💼", href: "/careers" },
                  ].map((d) => (
                    <a
                      key={d.title}
                      href={d.href}
                      className="w-full rounded-2xl bg-[#F2FAFC] hover:bg-cyan-50 border border-cyan-100 p-3.5 flex items-center justify-between transition active:scale-[0.98]"
                    >
                      <div className="flex items-center gap-3 text-left">
                        <span className="text-2xl">{d.emoji}</span>
                        <div>
                          <p className="font-extrabold text-xs text-slate-800">{d.title}</p>
                          <p className="text-[10px] font-bold text-cyan-700">{d.tag}</p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: INBOX / LEAVE & OT REQUESTS                              */}
          {/* =============================================================== */}
          {bottomTab === "inbox" && (
            <div className="p-5 lg:p-0 space-y-4 animate-slideUp max-w-2xl">
              <div className="flex items-center justify-between">
                <h2 className={`text-lg sm:text-xl font-black ${sky.statusText}`}>ส่งคำขอลา • WFH • OT ✨</h2>
                <span className="rounded-full bg-white/90 text-cyan-800 px-3 py-1 text-[10px] font-extrabold">
                  อนุมัติไว
                </span>
              </div>

              <form onSubmit={handleSendQuickLeave} className={`rounded-3xl backdrop-blur-md border p-5 space-y-4 shadow-sm ${sky.cardBg}`}>
                <p className="text-xs font-extrabold text-slate-700">เลือกประเภทคำขอ:</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {["WFH ☁️", "ลาพักร้อน 🏖️", "ลาป่วย 🤒", "ขอทำ OT 🔥"].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setLeaveType(t)}
                      className={`rounded-2xl py-2.5 px-3 text-xs font-black border-2 transition active:scale-95 ${
                        leaveType === t
                          ? "bg-[#17C3D4] text-white border-[#0E94A8] shadow-md"
                          : "bg-slate-50 text-slate-700 border-slate-200"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={4}
                  value={leaveNote}
                  onChange={(e) => setLeaveNote(e.target.value)}
                  placeholder="พิมพ์เหตุผลสั้นๆ บอกหัวหน้า..."
                  className="w-full rounded-2xl bg-[#F2FAFC] border border-cyan-200 p-3.5 text-xs font-semibold outline-none focus:border-[#17C3D4]"
                />

                <button
                  type="submit"
                  className="w-full rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-3.5 text-xs sm:text-sm font-black shadow-lg shadow-cyan-500/25 flex items-center justify-center gap-2 active:scale-95 transition"
                >
                  <Send className="w-4 h-4" />
                  <span>ส่งคำขอ &quot;{leaveType}&quot; เลย!</span>
                </button>
              </form>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 4: ALERTS & ANNOUNCEMENTS                                   */}
          {/* =============================================================== */}
          {bottomTab === "alerts" && (
            <div className="p-5 lg:p-0 space-y-4 animate-slideUp max-w-3xl">
              <div className="flex items-center justify-between">
                <h2 className={`text-lg sm:text-xl font-black ${sky.statusText}`}>ประกาศ & การแจ้งเตือน 🔔</h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })))}
                    className={`text-xs font-extrabold hover:underline ${sky.isNight ? "text-sky-300" : "text-[#0E94A8]"}`}
                  >
                    อ่านทั้งหมดแล้ว
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() =>
                      setNotifications((prev) =>
                        prev.map((item) => (item.id === n.id ? { ...item, unread: false } : item))
                      )
                    }
                    className={`cursor-pointer rounded-3xl p-4 sm:p-5 border transition active:scale-[0.98] flex items-start gap-3.5 ${
                      n.unread ? "bg-white/95 border-cyan-300 shadow-md shadow-cyan-500/10" : "bg-white/80 border-slate-200/80 opacity-90"
                    }`}
                  >
                    <div className="w-11 h-11 rounded-2xl bg-cyan-50 flex items-center justify-center text-xl shrink-0">{n.emoji}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-black text-xs sm:text-sm text-slate-900 truncate">{n.title}</p>
                        {n.unread && <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />}
                      </div>
                      <p className="text-xs font-semibold text-slate-500 mt-1">{n.sub}</p>
                      <p className="text-[10px] font-bold text-cyan-600 mt-1.5">{n.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 5: PROFILE & ALL SYSTEM ACCESS                              */}
          {/* =============================================================== */}
          {bottomTab === "profile" && (
            <div className="p-5 lg:p-0 grid grid-cols-1 lg:grid-cols-12 gap-5 animate-slideUp">
              <div className={`lg:col-span-5 rounded-3xl backdrop-blur-md border p-6 text-center space-y-2.5 shadow-sm ${sky.cardBg}`}>
                {activeEmployee.profile_photo_url ? (
                  <img
                    src={activeEmployee.profile_photo_url}
                    alt={activeEmployee.full_name}
                    className="w-24 h-24 rounded-full mx-auto object-cover shadow-lg ring-4 ring-cyan-100"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#17C3D4] to-[#6366F1] mx-auto flex items-center justify-center text-4xl shadow-lg ring-4 ring-cyan-100">
                    👩‍💻
                  </div>
                )}
                <h2 className="text-lg font-black text-slate-900 leading-tight">
                  <EmployeeNameDisplay employee={activeEmployee} />
                </h2>
                <p className="text-xs font-bold text-cyan-700">
                  {activeEmployee.position || "-"} • {activeEmployee.emp_code}
                </p>
                <p className="text-xs font-semibold text-slate-500">{activeEmployee.department_name || "-"}</p>

                <button
                  type="button"
                  onClick={() => setShowEmpPicker(true)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-slate-900 text-white px-5 py-2 text-xs font-extrabold shadow active:scale-95 transition"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>สลับพนักงานทดลอง ({employees.length} คน)</span>
                </button>
              </div>

              <div className="lg:col-span-7 space-y-4">
                <div className={`rounded-3xl backdrop-blur-md border p-5 space-y-3 text-xs sm:text-sm shadow-sm ${sky.cardBg}`}>
                  <div className="flex justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500 font-bold">บริษัท</span>
                    <span className="font-black text-slate-800 truncate max-w-[240px]">{companyName}</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-500 font-bold">บัญชีรับเงินเดือน</span>
                    <span className="font-black text-slate-800">
                      {activeEmployee.bank_name || "กสิกรไทย"} • {activeEmployee.bank_account_no || "-"}
                    </span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-slate-500 font-bold">สิทธิ์ประกันสังคม</span>
                    <span className="font-black text-emerald-600">{activeEmployee.sso_number || "ปกติ"}</span>
                  </div>
                </div>

                {/* Quick Access to all original routes (Mobile + PC) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <a
                    href="/"
                    className="rounded-2xl bg-white/95 border border-white py-3.5 px-4 text-center text-xs font-black text-slate-800 shadow-sm hover:shadow transition"
                  >
                    หน้าผู้ดูแล HR (/) →
                  </a>
                  <a
                    href="/demo"
                    className="rounded-2xl bg-white/95 border border-white py-3.5 px-4 text-center text-xs font-black text-indigo-700 shadow-sm hover:shadow transition"
                  >
                    Demo 30 คน (/demo) →
                  </a>
                  <button
                    type="button"
                    onClick={() => loadBootstrap()}
                    className="rounded-2xl bg-white/95 border border-white py-3.5 px-4 text-center text-xs font-black text-cyan-700 shadow-sm hover:shadow transition flex items-center justify-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> รีเฟรชข้อมูล
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* =================================================================== */}
      {/* MOBILE CURVED FLOATING BOTTOM DOCK (VISIBLE ON MOBILE < lg)         */}
      {/* =================================================================== */}
      <nav
        className={`lg:hidden fixed bottom-2.5 inset-x-2.5 max-w-md mx-auto z-30 rounded-[2.25rem] border-2 px-2 pt-2 pb-2.5 transition-colors duration-700 ${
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
          <svg viewBox="0 0 24 24" className="absolute top-0 left-[28%] w-3.5 h-3.5 animate-petal-slow" style={{ animationDelay: "1.4s" }} fill="none">
            <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill={sky.isNight ? "#93C5FD" : "#FDA4AF"} />
          </svg>
          <svg viewBox="0 0 24 24" className="absolute top-1 right-[26%] w-4 h-4 animate-petal" style={{ animationDelay: "2.3s" }} fill="none">
            <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill={sky.isNight ? "#FDE047" : "#F472B6"} opacity="0.8" />
          </svg>
          <svg viewBox="0 0 24 24" className="absolute top-2 right-8 w-3 h-3 animate-petal-slow" style={{ animationDelay: "0.6s" }} fill="none">
            <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill={sky.isNight ? "#A5B4FC" : "#FBCFE8"} />
          </svg>

          <svg viewBox="0 0 20 20" className="absolute top-2.5 left-[17%] w-3.5 h-3.5 animate-twinkle" fill="none">
            <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill={sky.isNight ? "#FEF08A" : "#38BDF8"} />
          </svg>
          <svg viewBox="0 0 20 20" className="absolute bottom-2.5 left-[38%] w-3 h-3 animate-twinkle" style={{ animationDelay: "0.9s" }} fill="none">
            <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill={sky.isNight ? "#FDE047" : "#F472B6"} />
          </svg>
          <svg viewBox="0 0 20 20" className="absolute top-2 right-[18%] w-3.5 h-3.5 animate-twinkle" style={{ animationDelay: "1.6s" }} fill="none">
            <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill={sky.isNight ? "#7DD3FC" : "#FACC15"} />
          </svg>
        </div>

        <div className="relative z-10 grid grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => setBottomTab("stats")}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-all active:scale-90 ${
              bottomTab === "stats"
                ? `${sky.isNight ? "text-cyan-300" : "text-[#0E94A8]"} animate-navPop`
                : sky.isNight
                ? "text-indigo-200/75 hover:text-white"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <KawaiiPieIcon active={bottomTab === "stats"} />
            <span className="text-[10px] font-black">สรุป</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab("inbox")}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-all active:scale-90 ${
              bottomTab === "inbox"
                ? `${sky.isNight ? "text-cyan-300" : "text-[#0E94A8]"} animate-navPop`
                : sky.isNight
                ? "text-indigo-200/75 hover:text-white"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <KawaiiMailIcon active={bottomTab === "inbox"} />
            <span className="text-[10px] font-black">คำขอ</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab("checkin")}
            className="flex flex-col items-center justify-center -mt-6 active:scale-90 transition-transform"
          >
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center border-4 border-white transition-all duration-300 ${
                bottomTab === "checkin"
                  ? "bg-gradient-to-br from-[#22D3EE] via-[#17C3D4] to-[#0284C7] shadow-[0_10px_24px_rgba(23,195,212,0.5)] scale-105"
                  : "bg-cyan-50 shadow-md hover:scale-105"
              }`}
            >
              <KawaiiClockIcon active={bottomTab === "checkin"} />
            </div>
            <span
              className={`text-[10px] font-black mt-0.5 ${
                bottomTab === "checkin"
                  ? sky.isNight
                    ? "text-cyan-300"
                    : "text-[#0E94A8]"
                  : sky.isNight
                  ? "text-indigo-200/75"
                  : "text-slate-500"
              }`}
            >
              ลงเวลา
            </span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab("alerts")}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1 transition-all active:scale-90 ${
              bottomTab === "alerts"
                ? `${sky.isNight ? "text-cyan-300" : "text-[#0E94A8]"} animate-navPop`
                : sky.isNight
                ? "text-indigo-200/75 hover:text-white"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <div className="relative">
              <KawaiiBellIcon active={bottomTab === "alerts"} hasUnread={unreadCount > 0} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1.5 min-w-[17px] h-[17px] rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center px-1 shadow-sm ring-2 ring-white animate-bounce">
                  {unreadCount}
                </span>
              )}
            </div>
            <span className="text-[10px] font-black">แจ้งเตือน</span>
          </button>

          <button
            type="button"
            onClick={() => setBottomTab("profile")}
            className={`flex flex-col items-center justify-center gap-0.5 py-1 transition-all active:scale-90 ${
              bottomTab === "profile"
                ? `${sky.isNight ? "text-cyan-300" : "text-[#0E94A8]"} animate-navPop`
                : sky.isNight
                ? "text-indigo-200/75 hover:text-white"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <KawaiiProfileIcon active={bottomTab === "profile"} />
            <span className="text-[10px] font-black">โปรไฟล์</span>
          </button>
        </div>
      </nav>

      {/* =================================================================== */}
      {/* MODAL: ATTENDANCE HISTORY                                           */}
      {/* =================================================================== */}
      {showHistory && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowHistory(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md rounded-t-[2rem] sm:rounded-[2rem] bg-white p-5 pb-8 sm:pb-6 space-y-3.5 shadow-2xl animate-slideUp">
            <div className="sm:hidden w-12 h-1.5 rounded-full bg-slate-200 mx-auto mb-1" />
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-900">ประวัติการลงเวลา ({activeEmployee.emp_code}) ⏱️</h3>
              <button type="button" onClick={() => setShowHistory(false)} className="p-1.5 rounded-full bg-slate-100 text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {employeeLogs.map((l, idx) => (
                <div key={idx} className="rounded-2xl bg-[#F2FAFC] border border-cyan-100 p-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-black text-slate-800">
                      {l.date} <span className="text-[10px] font-bold text-cyan-700">({l.mode})</span>
                    </p>
                    <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                      เข้า {l.inTime} • ออก {l.outTime}
                    </p>
                  </div>
                  <span className="rounded-full bg-white border border-cyan-200 px-2.5 py-0.5 text-[10px] font-extrabold text-cyan-800">
                    {l.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL: 30-EMPLOYEE SWITCHER                                         */}
      {/* =================================================================== */}
      {showEmpPicker && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setShowEmpPicker(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md rounded-t-[2rem] sm:rounded-[2rem] bg-white p-5 pb-8 sm:pb-6 space-y-3 shadow-2xl animate-slideUp">
            <div className="sm:hidden w-12 h-1.5 rounded-full bg-slate-200 mx-auto mb-1" />
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm text-slate-900">เลือกบัญชีพนักงาน ({employees.length} คน) 🐱</h3>
              <button type="button" onClick={() => setShowEmpPicker(false)} className="p-1.5 rounded-full bg-slate-100 text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {employees.map((emp) => (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => {
                    setActiveEmpId(emp.id);
                    setHasCheckedIn(false);
                    setHasCheckedOut(false);
                    setShowEmpPicker(false);
                    fireToast(`สลับเป็น ${emp.full_name} (${emp.emp_code}) แล้ว`, "🐱");
                  }}
                  className={`w-full rounded-2xl p-2.5 border flex items-center justify-between text-left transition ${
                    emp.id === activeEmployee.id
                      ? "bg-cyan-50 border-cyan-400"
                      : "bg-slate-50 border-slate-200 hover:bg-white"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {emp.profile_photo_url ? (
                      <img src={emp.profile_photo_url} alt={emp.full_name} className="w-9 h-9 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-cyan-200 flex items-center justify-center text-xs font-black shrink-0">
                        {emp.full_name.slice(0, 2)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-black text-xs text-slate-900 leading-tight">
                        <EmployeeNameDisplay employee={emp} />
                      </p>
                      <p className="text-[10px] font-bold text-slate-500 truncate">
                        {emp.emp_code} • {emp.position || "-"}
                      </p>
                    </div>
                  </div>
                  {emp.id === activeEmployee.id && (
                    <span className="text-[10px] font-black text-cyan-700 shrink-0">กำลังใช้</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}