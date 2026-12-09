"use client";

import { useState } from "react";
import { Search, MapPin, Navigation, Loader2 } from "lucide-react";

interface Props {
  latitude: number;
  longitude: number;
  radiusMeters: number;
  onChange: (lat: number, lng: number, address?: string) => void;
  onRadiusChange?: (radius: number) => void;
}

interface SearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

const PRESET_PINS = [
  { name: "อโศก (Asoke)", lat: 13.736717, lng: 100.560318 },
  { name: "สยาม (Siam)", lat: 13.746241, lng: 100.53474 },
  { name: "บางนา (Bangna)", lat: 13.668217, lng: 100.634598 },
  { name: "สีลม (Silom)", lat: 13.72917, lng: 100.53415 },
  { name: "เชียงใหม่ (CMX)", lat: 18.788344, lng: 98.985301 },
];

export function GpsMapPicker({
  latitude,
  longitude,
  radiusMeters,
  onChange,
  onRadiusChange,
}: Props) {
  const [queryText, setQueryText] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);

  const searchPlace = async () => {
    if (!queryText.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(
          queryText
        )}`
      );
      const data = await res.json();
      setResults(Array.isArray(data) ? data : []);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const useCurrentGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      onChange(
        Number(pos.coords.latitude.toFixed(6)),
        Number(pos.coords.longitude.toFixed(6)),
        "พิกัด GPS ปัจจุบัน"
      );
    });
  };

  const bboxDelta = 0.008;
  const bbox = `${longitude - bboxDelta},${latitude - bboxDelta},${longitude + bboxDelta},${latitude + bboxDelta}`;
  const osmUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${latitude},${longitude}`;

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                searchPlace();
              }
            }}
            placeholder="ค้นหาชื่อสถานที่ ถนน อาคาร หรือจังหวัด..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        <button
          type="button"
          onClick={searchPlace}
          disabled={searching}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-bold"
        >
          {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          ค้นหา
        </button>
        <button
          type="button"
          onClick={useCurrentGps}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold"
        >
          <Navigation className="w-3.5 h-3.5" />
          พิกัดฉัน
        </button>
      </div>

      {/* Search Results Dropdown */}
      {results.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-40 overflow-y-auto shadow-sm">
          {results.map((r) => (
            <button
              key={r.place_id}
              type="button"
              onClick={() => {
                onChange(Number(Number(r.lat).toFixed(6)), Number(Number(r.lon).toFixed(6)), r.display_name);
                setResults([]);
              }}
              className="w-full text-left px-3 py-2 text-xs hover:bg-indigo-50 flex items-start gap-2"
            >
              <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
              <span className="text-slate-700 line-clamp-2">{r.display_name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Quick Preset Pins */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold text-slate-500">ปักหมุดด่วน:</span>
        {PRESET_PINS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => onChange(p.lat, p.lng, p.name)}
            className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:border-indigo-400 hover:text-indigo-600"
          >
            📍 {p.name}
          </button>
        ))}
      </div>

      {/* Interactive Map Frame */}
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-200 h-56">
        <iframe
          title="Geofence Map"
          src={osmUrl}
          className="w-full h-full border-0"
          loading="lazy"
        />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-24 h-24 rounded-full border-2 border-indigo-600/70 bg-indigo-500/15 animate-pulse" />
        </div>
        <div className="absolute bottom-2 left-2 bg-white/95 backdrop-blur px-2.5 py-1 rounded-lg shadow text-[11px] font-bold text-slate-700">
          📌 {latitude.toFixed(5)}, {longitude.toFixed(5)} • รัศมี {radiusMeters} ม.
        </div>
      </div>

      {/* Radius Slider */}
      {onRadiusChange && (
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-slate-700 whitespace-nowrap">
            ระยะห่างที่อนุญาต: <span className="text-indigo-600">{radiusMeters} เมตร</span>
          </span>
          <input
            type="range"
            min={50}
            max={2000}
            step={50}
            value={radiusMeters}
            onChange={(e) => onRadiusChange(Number(e.target.value))}
            className="flex-1 accent-indigo-600"
          />
        </div>
      )}
    </div>
  );
}
