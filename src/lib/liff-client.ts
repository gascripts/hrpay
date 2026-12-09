"use client";

export interface LiffClient {
  init: (config: { liffId: string }) => Promise<void>;
  isLoggedIn: () => boolean;
  login: (config?: { redirectUri?: string }) => void;
  getIDToken: () => string | null;
  isInClient: () => boolean;
  closeWindow: () => void;
}

declare global {
  interface Window {
    liff?: LiffClient;
  }
}

export async function loadLiffSdk(): Promise<LiffClient> {
  if (typeof window === "undefined") {
    throw new Error("LIFF runs in browser only");
  }
  if (window.liff) return window.liff;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="static.line-scdn.net/liff"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("โหลด LINE LIFF SDK ไม่สำเร็จ")));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://static.line-scdn.net/liff/edge/2/sdk.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("โหลด LINE LIFF SDK ไม่สำเร็จ"));
    document.head.appendChild(script);
  });

  if (!window.liff) {
    throw new Error("ไม่พบ window.liff หลังโหลด SDK");
  }
  return window.liff;
}

export async function getConfiguredLiffId(): Promise<string> {
  try {
    const res = await fetch("/api/line/settings", { cache: "no-store" });
    const data = await res.json();
    if (data?.liffId) return String(data.liffId);
  } catch {
    // fallback to env
  }
  return (process.env.NEXT_PUBLIC_LINE_LIFF_ID || "").trim();
}
