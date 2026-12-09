"use client";

import { useEffect, useState } from "react";
import { BellRing, BellOff } from "lucide-react";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushNotificationToggle({
  employeeId,
  onNotify,
  variant = "icon",
}: {
  employeeId: number;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  variant?: "icon" | "pill";
}) {
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      return;
    }

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);

    let cancelled = false;

    const autoSubscribe = async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          if (!cancelled) setSubscribed(true);
          // Sync existing subscription with backend for current employeeId
          await fetch("/api/push", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "subscribe",
              employeeId,
              subscription: existing.toJSON(),
            }),
          }).catch(() => {});
          return;
        }

        if (!vapidKey || (isIos && !isStandalone)) return;

        let perm = Notification.permission;
        if (perm === "default") {
          const promptKey = `hrpay_push_autoprompt_${employeeId}`;
          if (!sessionStorage.getItem(promptKey)) {
            sessionStorage.setItem(promptKey, "1");
            perm = await Notification.requestPermission();
          }
        }

        if (perm === "granted") {
          const newSub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey),
          });
          const res = await fetch("/api/push", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "subscribe",
              employeeId,
              subscription: newSub.toJSON(),
            }),
          });
          if (res.ok && !cancelled) {
            setSubscribed(true);
          }
        }
      } catch {
        // Silent fail on auto-subscribe; user can still toggle manually
      }
    };

    autoSubscribe();
    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  const handleToggle = async () => {
    if (typeof window === "undefined") return;

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);

    if (isIos && !isStandalone) {
      onNotify(
        "วิธีเปิดแจ้งเตือนบน iPhone",
        "กดปุ่ม แชร์ (Share) ด้านล่าง Safari แล้วเลือก 'เพิ่มไปยังหน้าจอโฮม' จากนั้นเปิดแอปจากไอคอนเพื่อกดเปิดแจ้งเตือน",
        "info"
      );
      return;
    }

    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      onNotify("เบราว์เซอร์ไม่รองรับ", "อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับ Web Push Notification", "warning");
      return;
    }

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      onNotify("ยังไม่ได้ตั้งค่า VAPID Key", "กรุณาเพิ่ม NEXT_PUBLIC_VAPID_PUBLIC_KEY ใน Environment Variables", "error");
      return;
    }

    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        await fetch("/api/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "unsubscribe", subscription: existing.toJSON() }),
        });
        await existing.unsubscribe();
        setSubscribed(false);
        onNotify("ปิดการแจ้งเตือนแล้ว", "เครื่องนี้จะไม่ได้รับการแจ้งเตือนแบบ Push", "info");
        return;
      }

      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        onNotify("ไม่ได้รับอนุญาต", "กรุณาอนุญาตการแจ้งเตือนในการตั้งค่าเบราว์เซอร์", "warning");
        return;
      }

      const newSub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });

      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "subscribe",
          employeeId,
          subscription: newSub.toJSON(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onNotify("บันทึกการแจ้งเตือนไม่สำเร็จ", data.error || "ไม่สามารถบันทึกข้อมูลลงฐานข้อมูลได้", "error");
        return;
      }

      setSubscribed(true);
      const testRes = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", employeeId }),
      });
      const testData = await testRes.json().catch(() => ({}));

      if (testData?.sent > 0) {
        onNotify("เปิดแจ้งเตือนแบบแอปสำเร็จ 🔔", "พร้อมรับแจ้งเตือนแชต ประกาศ อนุมัติ และเงินเดือนแล้ว", "success");
      } else {
        onNotify(
          "บันทึกแล้วแต่ส่งทดสอบไม่ได้",
          `พบข้อมูล ${testData?.subscriptionsFound ?? 0} รายการ • ${testData?.diagnostics?.lastError || "ตรวจสอบ VAPID Keys ใน Vercel"}`,
          "warning"
        );
      }
    } catch (err) {
      onNotify("เปิดแจ้งเตือนไม่สำเร็จ", err instanceof Error ? err.message : "กรุณาลองใหม่", "error");
    } finally {
      setBusy(false);
    }
  };

  if (variant === "pill") {
    return (
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy}
        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold border-2 shadow-xs active:scale-95 transition ${
          subscribed
            ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
            : "bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200"
        }`}
      >
        {subscribed ? <BellRing className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
        <span>{busy ? "กำลังดำเนินการ..." : subscribed ? "Push: เปิดอยู่" : "Push: ปิดอยู่"}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={busy}
      title={subscribed ? "เปิดรับ Push Notification อยู่ (คลิกเพื่อปิด)" : "คลิกเพื่อเปิดรับแจ้งเตือนแบบแอป"}
      className={`p-2 rounded-xl shadow-xs border active:scale-90 transition ${
        subscribed
          ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-600 border-emerald-200"
          : "bg-amber-50 hover:bg-amber-100 text-amber-600 border-amber-200"
      }`}
    >
      {subscribed ? <BellRing className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
    </button>
  );
}