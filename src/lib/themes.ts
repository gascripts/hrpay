import { ThemeId } from "@/types/hr";

export interface AppTheme {
  id: ThemeId;
  name: string;
  swatch: string;
  gradient: string;
  badge: string;
  accentText: string;
  bgGlow1: string;
  bgGlow2: string;
  isDark?: boolean;
}

export const APP_THEMES: Record<ThemeId, AppTheme> = {
  sunset: {
    id: "sunset",
    name: "Sunset Orange",
    swatch: "#f97316",
    gradient: "from-orange-500 via-rose-500 to-amber-500",
    badge: "bg-orange-500",
    accentText: "text-orange-600",
    bgGlow1: "bg-orange-400/20",
    bgGlow2: "bg-rose-400/20",
  },
  indigo: {
    id: "indigo",
    name: "Indigo Pulse",
    swatch: "#6366f1",
    gradient: "from-indigo-600 via-violet-600 to-pink-500",
    badge: "bg-indigo-600",
    accentText: "text-indigo-600",
    bgGlow1: "bg-indigo-400/20",
    bgGlow2: "bg-pink-400/20",
  },
  emerald: {
    id: "emerald",
    name: "Emerald Mint",
    swatch: "#10b981",
    gradient: "from-emerald-500 via-teal-500 to-cyan-500",
    badge: "bg-emerald-600",
    accentText: "text-emerald-600",
    bgGlow1: "bg-emerald-400/20",
    bgGlow2: "bg-cyan-400/20",
  },
  rose: {
    id: "rose",
    name: "Rose Berry",
    swatch: "#ec4899",
    gradient: "from-pink-500 via-rose-500 to-fuchsia-600",
    badge: "bg-pink-600",
    accentText: "text-pink-600",
    bgGlow1: "bg-pink-400/20",
    bgGlow2: "bg-fuchsia-400/20",
  },
  midnight: {
    id: "midnight",
    name: "Midnight Pro",
    swatch: "#0f172a",
    gradient: "from-slate-800 via-indigo-900 to-slate-900",
    badge: "bg-slate-800",
    accentText: "text-indigo-700",
    bgGlow1: "bg-slate-500/20",
    bgGlow2: "bg-indigo-500/20",
  },
};
