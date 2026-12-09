"use client";

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from "lucide-react";
import { PopupToast as PopupToastType } from "@/types/hr";

interface Props {
  toasts: PopupToastType[];
  onDismiss: (id: string) => void;
}

const STYLE_MAP = {
  success: {
    bg: "from-emerald-500/95 to-teal-600/95",
    icon: CheckCircle2,
    ring: "ring-emerald-300/60",
  },
  warning: {
    bg: "from-amber-500/95 to-orange-500/95",
    icon: AlertTriangle,
    ring: "ring-amber-300/60",
  },
  error: {
    bg: "from-rose-500/95 to-pink-600/95",
    icon: XCircle,
    ring: "ring-rose-300/60",
  },
  info: {
    bg: "from-indigo-500/95 to-violet-600/95",
    icon: Info,
    ring: "ring-indigo-300/60",
  },
};

export function PopupToastContainer({ toasts, onDismiss }: Props) {
  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-3 w-[calc(100vw-2rem)] max-w-sm pointer-events-none">
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => {
          const cfg = STYLE_MAP[toast.type];
          const Icon = cfg.icon;
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -24, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 60, scale: 0.9 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
              className={`pointer-events-auto relative overflow-hidden rounded-2xl bg-gradient-to-r ${cfg.bg} text-white p-4 shadow-2xl ring-2 ${cfg.ring} backdrop-blur-xl`}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-xl bg-white/20 p-2 shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm leading-tight">{toast.title}</p>
                  <p className="text-xs text-white/90 mt-1 leading-relaxed">{toast.message}</p>
                </div>
                <button
                  onClick={() => onDismiss(toast.id)}
                  className="p-1 rounded-lg hover:bg-white/20 transition-colors shrink-0"
                  aria-label="ปิดการแจ้งเตือน"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: 5, ease: "linear" }}
                style={{ transformOrigin: "left" }}
                className="absolute bottom-0 left-0 right-0 h-1 bg-white/40"
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
