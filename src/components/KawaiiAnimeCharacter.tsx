"use client";

import React from "react";

export type CharacterVariant = "profile" | "leave" | "hr" | "enterprise" | "payroll" | "mini";

const STYLES: Record<
  CharacterVariant,
  {
    hair: string;
    shirt: string;
    tie: string;
    speech: string;
  }
> = {
  profile: {
    hair: "#334155",
    shirt: "#E0F2FE",
    tie: "#0284C7",
    speech: "ข้อมูลพร้อม 24/7 ✨",
  },
  leave: {
    hair: "#7C2D12",
    shirt: "#FCE7F3",
    tie: "#EC4899",
    speech: "เช็กวันลาได้เลย~ 📅",
  },
  hr: {
    hair: "#312E81",
    shirt: "#EDE9FE",
    tie: "#7C3AED",
    speech: "ดูแลทีมครบทุกจุด! 🛡️",
  },
  enterprise: {
    hair: "#0F172A",
    shirt: "#CFFAFE",
    tie: "#0891B2",
    speech: "ภาพรวมองค์กรเป๊ะ! 📊",
  },
  payroll: {
    hair: "#4C1D95",
    shirt: "#D1FAE5",
    tie: "#059669",
    speech: "คำนวณเงินเดือนไวมาก~ ฿",
  },
  mini: {
    hair: "#334155",
    shirt: "#FFFFFF",
    tie: "#0EA5E9",
    speech: "",
  },
};

export function KawaiiAnimeCharacter({
  variant,
  compact = false,
}: {
  variant: CharacterVariant;
  compact?: boolean;
}) {
  const s = STYLES[variant];

  if (variant === "mini" || compact) {
    return (
      <svg viewBox="0 0 64 64" className="w-8 h-8 drop-shadow-sm overflow-visible" fill="none">
        <path d="M16 26 C16 12, 48 12, 48 26 L50 38 C44 42, 20 42, 14 38 Z" fill={s.hair} />
        <path d="M20 40 C20 35, 44 35, 44 40 L46 56 L18 56 Z" fill={s.shirt} stroke="#334155" strokeWidth="2" />
        <path d="M30 39 L34 39 L33 48 L32 50 L31 48 Z" fill={s.tie} />
        <g className="animate-mascotBounce">
          <circle cx="32" cy="26" r="13" fill="#FFE4D6" stroke="#334155" strokeWidth="2" />
          <path d="M19 25 C20 13, 44 13, 45 25 C41 21, 37 21, 35 24 C32 20, 28 20, 26 24 C23 21, 21 21, 19 25 Z" fill={s.hair} />
          <circle cx="27" cy="27" r="1.8" fill="#1E293B" />
          <circle cx="37" cy="27" r="1.8" fill="#1E293B" />
          <ellipse cx="24" cy="30" rx="2.2" ry="1.3" fill="#FDA4AF" />
          <ellipse cx="40" cy="30" rx="2.2" ry="1.3" fill="#FDA4AF" />
          <path d="M29.5 31 Q32 33.5 34.5 31" stroke="#1E293B" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      </svg>
    );
  }

  return (
    <div className="relative flex flex-col items-center select-none">
      {s.speech && (
        <div className="mb-1 rounded-full bg-white/95 text-slate-800 px-2.5 py-0.5 text-[10px] font-extrabold shadow-sm border border-white whitespace-nowrap animate-mascotBounce">
          {s.speech}
        </div>
      )}

      <svg viewBox="0 0 120 110" className="w-20 h-20 sm:w-24 sm:h-24 drop-shadow-md overflow-visible" fill="none">
        <ellipse cx="60" cy="98" rx="34" ry="7" fill="rgba(15,23,42,0.16)" />
        {/* Hair Back */}
        <path d="M32 44 C30 22, 90 22, 88 44 L92 66 C82 72, 38 72, 28 66 Z" fill={s.hair} />
        {/* Outfit */}
        <path d="M38 68 C38 60, 82 60, 82 68 L86 95 L34 95 Z" fill={s.shirt} stroke="#334155" strokeWidth="2.2" />
        <path d="M56 66 L64 66 L62 82 L60 85 L58 82 Z" fill={s.tie} />

        {/* Head & Expressions */}
        <g className="animate-mascotBounce">
          <circle cx="60" cy="44" r="22" fill="#FFE4D6" stroke="#334155" strokeWidth="2.2" />
          <path d="M37 42 C38 22, 82 22, 83 42 C76 35, 70 36, 66 41 C62 34, 54 34, 50 41 C45 36, 41 37, 37 42 Z" fill={s.hair} />
          <ellipse cx="47" cy="49" rx="3.5" ry="2" fill="#FDA4AF" opacity="0.85" />
          <ellipse cx="73" cy="49" rx="3.5" ry="2" fill="#FDA4AF" opacity="0.85" />

          {/* Glasses for HR & Enterprise */}
          {(variant === "hr" || variant === "enterprise") && (
            <g stroke="#334155" strokeWidth="1.8" fill="rgba(255,255,255,0.35)">
              <circle cx="51" cy="45" r="5.5" />
              <circle cx="69" cy="45" r="5.5" />
              <path d="M56.5 45 H63.5" />
            </g>
          )}

          {/* Eyes */}
          <g className="animate-blink" style={{ transformOrigin: "60px 45px" }}>
            {variant === "payroll" ? (
              <>
                <path d="M47 45 Q51 40 55 45" stroke="#1E293B" strokeWidth="2.3" strokeLinecap="round" />
                <path d="M65 45 Q69 40 73 45" stroke="#1E293B" strokeWidth="2.3" strokeLinecap="round" />
              </>
            ) : (
              <>
                <circle cx="51" cy="45" r="2.8" fill="#1E293B" />
                <circle cx="50" cy="44" r="1" fill="#FFFFFF" />
                <circle cx="69" cy="45" r="2.8" fill="#1E293B" />
                <circle cx="68" cy="44" r="1" fill="#FFFFFF" />
              </>
            )}
          </g>
          <path d="M56 52 Q60 56 64 52" stroke="#1E293B" strokeWidth="2" strokeLinecap="round" />
        </g>

        {/* Unique Pose & Prop per Tab */}
        {variant === "profile" && (
          <>
            <g className="animate-waveHand" style={{ transformOrigin: "34px 72px" }}>
              <path d="M36 74 Q22 60 25 48" stroke="#FFE4D6" strokeWidth="7" strokeLinecap="round" />
              <circle cx="25" cy="46" r="5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
            </g>
            {/* ID Card */}
            <rect x="74" y="72" width="18" height="22" rx="3.5" fill="#FFFFFF" stroke="#0284C7" strokeWidth="2" />
            <circle cx="83" cy="79" r="3" fill="#38BDF8" />
            <path d="M78 86 H88 M78 90 H85" stroke="#94A3B8" strokeWidth="1.8" strokeLinecap="round" />
          </>
        )}

        {variant === "leave" && (
          <>
            <circle cx="44" cy="82" r="4.5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
            {/* Calendar */}
            <rect x="70" y="70" width="24" height="22" rx="4" fill="#FFFFFF" stroke="#EC4899" strokeWidth="2" />
            <rect x="70" y="70" width="24" height="7" rx="3" fill="#F472B6" />
            <circle cx="77" cy="83" r="2" fill="#EC4899" />
            <circle cx="86" cy="83" r="2" fill="#38BDF8" />
          </>
        )}

        {variant === "hr" && (
          <>
            {/* Tablet / Shield */}
            <rect x="34" y="80" width="52" height="17" rx="4" fill="#8B5CF6" stroke="#1E1B4B" strokeWidth="2" />
            <circle cx="60" cy="88.5" r="2.5" fill="#FDE047" />
          </>
        )}

        {variant === "enterprise" && (
          <>
            {/* Chart Board */}
            <rect x="72" y="68" width="24" height="24" rx="4" fill="#FFFFFF" stroke="#0891B2" strokeWidth="2" />
            <rect x="77" y="81" width="3.5" height="7" rx="1" fill="#38BDF8" />
            <rect x="82.5" y="76" width="3.5" height="12" rx="1" fill="#06B6D4" />
            <rect x="88" y="73" width="3.5" height="15" rx="1" fill="#10B981" />
          </>
        )}

        {variant === "payroll" && (
          <>
            <g className="animate-waveHand" style={{ transformOrigin: "84px 72px" }}>
              <circle cx="86" cy="64" r="10" fill="#FDE047" stroke="#D97706" strokeWidth="2" />
              <text x="86" y="68" textAnchor="middle" fontSize="11" fontWeight="900" fill="#92400E">
                ฿
              </text>
            </g>
            <circle cx="40" cy="82" r="4.5" fill="#FFE4D6" stroke="#334155" strokeWidth="1.8" />
          </>
        )}
      </svg>
    </div>
  );
}