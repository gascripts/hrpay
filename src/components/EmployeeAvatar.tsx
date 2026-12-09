"use client";

import { Employee } from "@/types/hr";

interface AvatarProps {
  employee?: Partial<Employee> | null;
  name?: string;
  code?: string;
  color?: string;
  photoUrl?: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  xs: "w-6 h-6 text-[10px] rounded-xl",
  sm: "w-8 h-8 text-xs rounded-2xl",
  md: "w-10 h-10 text-sm rounded-2xl",
  lg: "w-14 h-14 text-xl rounded-3xl",
};

export function EmployeeAvatar({
  employee,
  name,
  color,
  photoUrl,
  size = "sm",
  className = "",
}: AvatarProps) {
  const rawEmp = (employee || {}) as Record<string, unknown>;
  const resolvedName = name || employee?.full_name || "พนักงาน";
  const resolvedColor = color || employee?.avatar_color || "#6366f1";
  const resolvedPhoto =
    photoUrl ||
    String(rawEmp.profile_photo_url || rawEmp.avatar_url || rawEmp.photo_url || "").trim();

  const initial = resolvedName.trim().slice(0, 1).toUpperCase() || "U";
  const sizeClass = SIZE_MAP[size];

  if (resolvedPhoto) {
    return (
      <img
        src={resolvedPhoto}
        alt={resolvedName}
        className={`${sizeClass} object-cover border border-white/40 shadow-sm shrink-0 bg-slate-200 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={resolvedName}
      style={{ backgroundColor: resolvedColor }}
      className={`${sizeClass} inline-flex items-center justify-center font-black text-white border border-white/30 shadow-sm shrink-0 select-none ${className}`}
    >
      {initial}
    </div>
  );
}