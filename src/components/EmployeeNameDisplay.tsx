"use client";

import React from "react";
import { cn } from "@/lib/utils";

export interface EmployeeNameDisplayProps {
  employee?: { full_name?: string | null; nickname?: string | null } | null;
  name?: string | null;
  nickname?: string | null;
  className?: string;
  nameClassName?: string;
  nickClassName?: string;
}

export function EmployeeNameDisplay({
  employee,
  name,
  nickname,
  className,
  nameClassName,
  nickClassName,
}: EmployeeNameDisplayProps) {
  const resolvedName = (name ?? employee?.full_name ?? "").trim() || "-";
  const resolvedNick = (nickname ?? employee?.nickname ?? "").trim();

  return (
    <span className={cn("inline-flex flex-col min-w-0 max-w-full", className)}>
      <span className={cn("truncate", nameClassName)}>{resolvedName}</span>
      {resolvedNick ? (
        <span
          className={cn(
            "text-[11px] font-medium opacity-75 leading-tight truncate",
            nickClassName
          )}
        >
          ({resolvedNick})
        </span>
      ) : null}
    </span>
  );
}
