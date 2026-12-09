import { NextResponse } from "next/server";
import { BUILD_ID } from "@/lib/build-info";

export async function GET() {
  const swSource = `const CACHE_NAME = "hrpay-pulse-${BUILD_ID}";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(["/manifest.json", "/icon.svg"]).catch(() => {}))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "HRPAY_SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  if (
    event.request.method !== "GET" ||
    !event.request.url.startsWith(self.location.origin) ||
    event.request.url.includes("/api/") ||
    event.request.headers.get("RSC") === "1"
  ) {
    return;
  }

  // ดึงหน้าเว็บหลักจากเซิร์ฟเวอร์ใหม่เสมอ และคืนค่า Response ที่ถูกต้องเสมอแม้เน็ตหลุด
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .catch(() => caches.match(event.request))
        .then(
          (res) =>
            res ||
            new Response("ไม่สามารถเชื่อมต่อเครือข่ายได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วรีเฟรชอีกครั้ง", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
        )
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .catch(() => caches.match(event.request))
      .then((res) => res || new Response("", { status: 504 }))
  );
});

// รับ Push Notification แม้ปิดแอปไปแล้ว + ส่งสัญญาณเข้าหน้าแอปถ้าเปิดอยู่
self.addEventListener("push", (event) => {
  let data = { title: "HRPay Pulse", body: "มีการแจ้งเตือนใหม่", url: "/" };
  try {
    if (event.data) {
      data = { ...data, ...event.data.json() };
    }
  } catch {
    if (event.data) data.body = event.data.text();
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(data.title, {
        body: data.body,
        icon: "/icon.svg",
        badge: "/icon.svg",
        tag: "hrpay-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        renotify: true,
        vibrate: [180, 80, 180],
        data: { url: data.url || "/" },
      }),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          client.postMessage({ type: "HRPAY_PUSH_RECEIVED", payload: data });
        }
      }),
    ])
  );
});

// เมื่อแตะที่แจ้งเตือน ให้เปิดหรือโฟกัสหน้าแอปแล้วพาไปหน้าที่ระบุ
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.postMessage({ type: "HRPAY_PUSH_NAVIGATE", url: targetUrl });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
`;

  return new NextResponse(swSource, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate, max-age=0",
      "Service-Worker-Allowed": "/",
    },
  });
}
