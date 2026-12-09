"use client";

import React from "react";

type BannerTab = "selfservice" | "employee" | "hr" | "enterprise" | "payroll" | "analytics";

const TAB_META: Record<
  BannerTab,
  {
    title: string;
    subtitle: string;
    badge: string;
    gradient: string;
    walkerEmoji: string;
    mascotColor: string;
  }
> = {
  selfservice: {
    title: "บัญชี & โปรไฟล์พนักงาน",
    subtitle: "จัดการข้อมูลส่วนตัว เอกสาร สลิป และความคืบหน้าของคุณ",
    badge: "MY PROFILE ✨",
    gradient: "from-sky-400 via-cyan-400 to-indigo-400",
    walkerEmoji: "🐱",
    mascotColor: "#BAE6FD",
  },
  employee: {
    title: "แดชบอร์ด & ระบบลางาน",
    subtitle: "สรุปวันทำงาน โควตาวันลา และยื่นคำขอลาออนไลน์",
    badge: "LEAVE & SUMMARY 📊",
    gradient: "from-pink-400 via-rose-400 to-amber-400",
    walkerEmoji: "🐰",
    mascotColor: "#FBCFE8",
  },
  hr: {
    title: "ศูนย์ควบคุม HR & พิกัด GPS",
    subtitle: "จัดการพนักงาน แผนก กะงาน กำหนด OT และอนุมัติคำขอ",
    badge: "HR CONTROL 🛡️",
    gradient: "from-indigo-500 via-violet-500 to-fuchsia-500",
    walkerEmoji: "🦊",
    mascotColor: "#DDD6FE",
  },
  enterprise: {
    title: "ศูนย์บริหารองค์กร & ATS",
    subtitle: "ตารางกะ ประกาศองค์กร KPI ประเมินผล และสรรหาบุคลากร",
    badge: "ENTERPRISE HUB 🏢",
    gradient: "from-cyan-500 via-blue-500 to-indigo-500",
    walkerEmoji: "🐻",
    mascotColor: "#A5F3FC",
  },
  payroll: {
    title: "ระบบเงินเดือน & Payroll",
    subtitle: "คำนวณเงินเดือน โอที เบี้ยเลี้ยง ประกันสังคม และสลิปอัตโนมัติ",
    badge: "PAYROLL ENGINE 💰",
    gradient: "from-emerald-400 via-teal-500 to-cyan-500",
    walkerEmoji: "🐥",
    mascotColor: "#A7F3D0",
  },
  analytics: {
    title: "สรุปเวลาทำงาน ขาด / ลา / มาสาย",
    subtitle: "ติดตามสถิติการมาทำงานของทีมและภาพรวมรายแผนกแบบเรียลไทม์",
    badge: "ANALYTICS 📊",
    gradient: "from-cyan-400 via-sky-500 to-indigo-500",
    walkerEmoji: "🦉",
    mascotColor: "#BAE6FD",
  },
};

export function AnimeTabBanner({
  tabId,
  isNight = false,
  userName,
}: {
  tabId: BannerTab;
  isNight?: boolean;
  userName: string;
}) {
  const meta = TAB_META[tabId];

  return (
    <div
      className={`relative overflow-hidden rounded-[2.25rem] bg-gradient-to-r ${meta.gradient} p-5 sm:p-6 text-white shadow-[0_14px_32px_rgba(14,165,233,0.22)] border-2 border-white/85 mb-5`}
    >
      {/* Animated Pastel Wave */}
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

      {/* Floating Sakura Petals & Sparkles */}
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-3 left-10 w-4 h-4 animate-petal" fill="none">
        <path d="M12 3 C16 6 19 11 16 17 C14 20 10 20 8 17 C5 11 8 6 12 3 Z" fill="#FBCFE8" />
      </svg>
      <svg
        viewBox="0 0 20 20"
        className="pointer-events-none absolute top-4 right-24 w-3.5 h-3.5 animate-twinkle"
        fill="none"
      >
        <path d="M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z" fill="#FEF08A" />
      </svg>

      {/* Main Content + Cute Bouncing Character */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/25 backdrop-blur-md border border-white/40 px-3 py-0.5 text-[10px] font-black tracking-wider">
            {meta.badge}
          </span>
          <h2 className="text-lg sm:text-2xl font-black tracking-tight truncate drop-shadow-xs">
            {meta.title}
          </h2>
          <p className="text-xs font-bold text-white/90 truncate">
            {meta.subtitle} • {userName}
          </p>
        </div>

        {/* Cute Mascot Sticker */}
        <div className="shrink-0 animate-mascotBounce">
          <svg viewBox="0 0 84 84" className="w-16 h-16 sm:w-20 sm:h-20 drop-shadow-md" fill="none">
            <circle
              cx="42"
              cy="44"
              r="30"
              fill={isNight ? "#E0E7FF" : meta.mascotColor}
              stroke="#FFFFFF"
              strokeWidth="3.5"
            />
            <g className="animate-blink" style={{ transformOrigin: "42px 42px" }}>
              <circle cx="32" cy="42" r="3.4" fill="#0F172A" />
              <circle cx="31" cy="40.8" r="1.1" fill="#FFFFFF" />
              <circle cx="52" cy="42" r="3.4" fill="#0F172A" />
              <circle cx="51" cy="40.8" r="1.1" fill="#FFFFFF" />
            </g>
            <ellipse cx="25" cy="48" rx="4.5" ry="2.6" fill="#FB7185" opacity="0.75" />
            <ellipse cx="59" cy="48" rx="4.5" ry="2.6" fill="#FB7185" opacity="0.75" />
            <path d="M37 49 Q42 54 47 49" stroke="#0F172A" strokeWidth="2.6" strokeLinecap="round" />
            <text x="42" y="22" textAnchor="middle" fontSize="16">
              {meta.walkerEmoji}
            </text>
          </svg>
        </div>
      </div>

      {/* Moving Mini Cartoon Character Walking Along the Bottom */}
      <div className="pointer-events-none absolute bottom-0.5 left-0 z-10 animate-walkAcross flex items-center gap-1">
        <span className="text-base drop-shadow-sm">{meta.walkerEmoji}</span>
        <span className="text-[10px] font-black text-white/90 bg-black/15 rounded-full px-2 py-0.5">
          ✨
        </span>
      </div>
    </div>
  );
}