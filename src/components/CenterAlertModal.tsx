"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from "lucide-react";
import { PopupToast } from "@/types/hr";

interface Props {
  toasts: PopupToast[];
  onDismiss: (id: string) => void;
}

const STYLE_MAP: Record<
  PopupToast["type"],
  { bg: string; icon: typeof CheckCircle2; iconColor: string }
> = {
  success: {
    bg: "bg-white/95 border-emerald-200 text-slate-800",
    icon: CheckCircle2,
    iconColor: "text-emerald-500",
  },
  warning: {
    bg: "bg-amber-50/95 border-amber-300 text-amber-950",
    icon: AlertTriangle,
    iconColor: "text-amber-500",
  },
  error: {
    bg: "bg-rose-50/95 border-rose-300 text-rose-950",
    icon: XCircle,
    iconColor: "text-rose-500",
  },
  info: {
    bg: "bg-white/95 border-sky-200 text-slate-800",
    icon: Info,
    iconColor: "text-sky-500",
  },
};

export function CenterAlertModal({ toasts, onDismiss }: Props) {
  return (
    <div className="pointer-events-none fixed top-4 right-4 z-[200] flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm">
      <AnimatePresence>
        {toasts.map((toast) => {
          const st = STYLE_MAP[toast.type] || STYLE_MAP.info;
          const Icon = st.icon;
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 48, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 48, scale: 0.9 }}
              transition={{ type: "spring", stiffness: 360, damping: 24 }}
              className={`pointer-events-auto rounded-2xl border-2 backdrop-blur-xl shadow-xl px-3.5 py-2.5 flex items-start gap-2.5 ${st.bg} ${
                toast.type === "warning" || toast.type === "error" ? "alert-btn-attention" : ""
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 animate-icon-float ${st.iconColor}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black leading-snug truncate">{toast.title}</p>
                {toast.message && (
                  <p className="text-[11px] opacity-80 leading-snug mt-0.5 line-clamp-2">
                    {toast.message}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className="p-1 rounded-full hover:bg-black/5 opacity-60 hover:opacity-100 shrink-0"
                aria-label="ปิด"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}