export const DAY_NAMES_TH = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
] as const;

export const DAY_SHORT_TH = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."] as const;

export const WORK_SCHEDULE_PRESETS = [
  {
    id: "mon_fri",
    label: "ทำงาน จันทร์ - ศุกร์ (หยุด เสาร์-อาทิตย์)",
    value: "เสาร์-อาทิตย์",
    offDays: [6, 0],
  },
  {
    id: "mon_sat",
    label: "ทำงาน จันทร์ - เสาร์ (หยุด อาทิตย์)",
    value: "อาทิตย์",
    offDays: [0],
  },
  {
    id: "every_day_none",
    label: "ทำงานทุกวัน (ไม่มีวันหยุดประจำสัปดาห์)",
    value: "ไม่มีวันหยุด",
    offDays: [] as number[],
  },
] as const;

const DAY_TOKENS: Array<{ day: number; patterns: string[] }> = [
  { day: 0, patterns: ["อาทิตย์", "อา.", "sunday", "sun"] },
  { day: 1, patterns: ["จันทร์", "จ.", "monday", "mon"] },
  { day: 2, patterns: ["อังคาร", "อ.", "tuesday", "tue"] },
  { day: 3, patterns: ["พุธ", "พ.", "wednesday", "wed"] },
  { day: 4, patterns: ["พฤหัสบดี", "พฤหัส", "พฤ.", "thursday", "thu"] },
  { day: 5, patterns: ["ศุกร์", "ศ.", "friday", "fri"] },
  { day: 6, patterns: ["เสาร์", "ส.", "saturday", "sat"] },
];

/**
 * แปลงข้อความวันหยุดประจำสัปดาห์ (เช่น "เสาร์-อาทิตย์", "อาทิตย์", "พุธ", "จันทร์, พฤหัสบดี")
 * เป็น array ของหมายเลขวันในสัปดาห์ (0=อาทิตย์ .. 6=เสาร์)
 */
export function parseOffDayIndices(weeklyOffDays?: string | null): number[] {
  const raw = String(weeklyOffDays || "").trim().toLowerCase();
  if (!raw) return [6, 0]; // Default: เสาร์-อาทิตย์
  if (raw.includes("ไม่มี") || raw.includes("ไม่หยุด") || raw === "none") return [];

  const found = new Set<number>();
  // Check พฤหัสบดี / พฤหัส before พุธ / พ. so "พฤ." doesn't match "พ."
  for (const { day, patterns } of DAY_TOKENS) {
    for (const p of patterns) {
      if (raw.includes(p)) {
        found.add(day);
        break;
      }
    }
  }
  return Array.from(found).sort((a, b) => a - b);
}

export function formatOffDaysThai(indices: number[]): string {
  const clean = Array.from(new Set(indices.filter((d) => d >= 0 && d <= 6))).sort((a, b) => a - b);
  if (clean.length === 0) return "ไม่มีวันหยุด";
  if (clean.length === 2 && clean.includes(0) && clean.includes(6)) return "เสาร์-อาทิตย์";
  if (clean.length === 1 && clean[0] === 0) return "อาทิตย์";
  return clean.map((d) => DAY_NAMES_TH[d]).join(", ");
}

export function parseTimeToMinutes(hhmm?: string | null): number | null {
  if (!hhmm) return null;
  const parts = String(hhmm).trim().split(":").map(Number);
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return null;
  return parts[0] * 60 + parts[1];
}

/**
 * ตรวจสอบว่าเลยเวลาเลิกงานของกะแล้วหรือยัง
 */
export function isAfterShiftEnd(
  nowMinutes: number,
  startHHMM?: string | null,
  endHHMM?: string | null,
  isNoShift?: boolean
): boolean {
  if (isNoShift) return false;
  const startMin = parseTimeToMinutes(startHHMM || "08:00");
  const endMin = parseTimeToMinutes(endHHMM || "17:00");
  if (startMin === null || endMin === null) return false;

  if (endMin > startMin) {
    // กะกลางวันปกติ เช่น 08:00 - 17:00 -> หลัง 17:00 ถือว่าเลิกงานแล้ว
    return nowMinutes > endMin;
  }
  if (endMin < startMin) {
    // กะข้ามคืน เช่น 22:00 - 06:00 -> ช่วง 06:01 ถึง 21:59 ถือว่าหมดเวลากะแล้ว
    return nowMinutes > endMin && nowMinutes < startMin;
  }
  return false;
}

/**
 * คืนค่าวันที่ (YYYY-MM-DD), วันในสัปดาห์ (0-6), และนาทีตั้งแต่ 00:00 ตามเวลาประเทศไทย (Asia/Bangkok)
 */
export function getBangkokNowParts(date: Date = new Date()): {
  dateStr: string;
  dayOfWeek: number;
  minutes: number;
} {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const y = get("year");
  const m = get("month");
  const d = get("day");
  const hh = Number(get("hour")) % 24;
  const mm = Number(get("minute"));
  const dateStr = `${y}-${m}-${d}`;
  const dayOfWeek = new Date(`${dateStr}T12:00:00+07:00`).getDay();
  return { dateStr, dayOfWeek, minutes: hh * 60 + mm };
}
