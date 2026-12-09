"use client";

import { DAY_SHORT_TH, WORK_SCHEDULE_PRESETS, formatOffDaysThai, parseOffDayIndices } from "@/lib/work-schedule";

export function WeeklyOffDaysPicker({
  value,
  onChange,
  label = "วันทำงาน / วันหยุดประจำสัปดาห์",
}: {
  value: string;
  onChange: (nextVal: string) => void;
  label?: string;
}) {
  const offIndices = parseOffDayIndices(value);
  const matchedPreset = WORK_SCHEDULE_PRESETS.find((p) => {
    if (p.offDays.length !== offIndices.length) return false;
    return p.offDays.every((d) => offIndices.includes(d));
  });

  const toggleDay = (dayIdx: number) => {
    const exists = offIndices.includes(dayIdx);
    const next = exists
      ? offIndices.filter((d) => d !== dayIdx)
      : [...offIndices, dayIdx];
    onChange(formatOffDaysThai(next));
  };

  return (
    <div className="space-y-2">
      {label && <label className="text-[11px] font-bold text-slate-600 block">{label}</label>}
      <select
        value={matchedPreset ? matchedPreset.id : "custom"}
        onChange={(e) => {
          const preset = WORK_SCHEDULE_PRESETS.find((p) => p.id === e.target.value);
          if (preset) {
            onChange(preset.value);
          } else if (offIndices.length === 0) {
            onChange("พุธ");
          }
        }}
        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
      >
        {WORK_SCHEDULE_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
        <option value="custom">ทำงานทุกวัน / กำหนดวันหยุดเอง</option>
      </select>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] font-bold text-slate-500 mr-1">วันหยุด:</span>
        {DAY_SHORT_TH.map((dayLabel, idx) => {
          const isOff = offIndices.includes(idx);
          return (
            <button
              key={dayLabel}
              type="button"
              onClick={() => toggleDay(idx)}
              className={`rounded-lg px-2 py-1 text-[11px] font-extrabold border transition ${
                isOff
                  ? "bg-rose-500 text-white border-rose-500 shadow-2xs"
                  : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {dayLabel}
            </button>
          );
        })}
        <span className="text-[10px] font-bold text-rose-600 ml-1">
          ({formatOffDaysThai(offIndices)})
        </span>
      </div>
    </div>
  );
}
