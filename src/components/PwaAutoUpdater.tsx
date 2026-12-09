"use client";

import { useEffect } from "react";
import { BUILD_ID } from "@/lib/build-info";

async function clearAllCaches() {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((k) => window.caches.delete(k)));
  } catch {
    // ignore cache clear error
  }
}

export function PwaAutoUpdater() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    // Clean up cache-busting query param after reload so URL stays tidy
    try {
      const currentUrl = new URL(window.location.href);
      if (currentUrl.searchParams.has("_v")) {
        currentUrl.searchParams.delete("_v");
        window.history.replaceState(null, "", currentUrl.toString());
      }
    } catch {
      // ignore
    }

    let reloading = false;
    let swReg: ServiceWorkerRegistration | null = null;

    const triggerHardReload = async (newBuildId?: string) => {
      if (reloading) return;
      const targetVersion = newBuildId || String(Date.now());
      try {
        const guardKey = `hrpay_reloaded_${targetVersion}`;
        if (sessionStorage.getItem(guardKey)) return;
        sessionStorage.setItem(guardKey, "1");
      } catch {
        // ignore sessionStorage error
      }

      reloading = true;
      await clearAllCaches();
      if (swReg) {
        try {
          await swReg.update();
        } catch {
          // ignore
        }
      }

      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("_v", targetVersion);
        window.location.replace(nextUrl.toString());
      } catch {
        window.location.reload();
      }
    };

    const onControllerChange = () => {
      void triggerHardReload();
    };

    const registerAndMonitorSw = async () => {
      if (!("serviceWorker" in navigator)) return;
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", {
          updateViaCache: "none",
        });
        swReg = reg;
        reg.addEventListener("updatefound", () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              newWorker.postMessage({ type: "HRPAY_SKIP_WAITING" });
            }
          });
        });
        await reg.update().catch(() => {});
      } catch {
        // ignore SW registration failure
      }
    };

    const checkServerVersion = async () => {
      if (
        reloading ||
        document.visibilityState !== "visible" ||
        navigator.onLine === false
      ) {
        return;
      }
      if (swReg) {
        swReg.update().catch(() => {});
      }
      if (process.env.NODE_ENV !== "production") return;
      try {
        const res = await fetch(`/api/version?t=${Date.now()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { buildId?: string };
        if (data?.buildId && data.buildId !== BUILD_ID) {
          await triggerHardReload(data.buildId);
        }
      } catch {
        // ignore network error
      }
    };

    void registerAndMonitorSw();
    void checkServerVersion();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    }

    const onActive = () => {
      void checkServerVersion();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void checkServerVersion();
      }
    };

    document.addEventListener("visibilitychange", onActive);
    window.addEventListener("focus", onActive);
    window.addEventListener("online", onActive);
    window.addEventListener("pageshow", onPageShow);
    const timer = setInterval(checkServerVersion, 90_000);

    return () => {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      }
      document.removeEventListener("visibilitychange", onActive);
      window.removeEventListener("focus", onActive);
      window.removeEventListener("online", onActive);
      window.removeEventListener("pageshow", onPageShow);
      clearInterval(timer);
    };
  }, []);

  return null;
}
