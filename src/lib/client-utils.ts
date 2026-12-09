"use client";

export function getOrCreateDeviceInfo(): { deviceId: string; deviceName: string } {
  if (typeof window === "undefined") {
    return { deviceId: "server", deviceName: "Server" };
  }
  const storageKey = "hrpay_device_id";
  let deviceId = window.localStorage.getItem(storageKey);
  if (!deviceId) {
    deviceId = `dev-${crypto.randomUUID().slice(0, 12)}`;
    window.localStorage.setItem(storageKey, deviceId);
  }
  const ua = navigator.userAgent;
  let browser = "Browser";
  if (ua.includes("Edg")) browser = "Edge";
  else if (ua.includes("Chrome")) browser = "Chrome";
  else if (ua.includes("Safari")) browser = "Safari";
  else if (ua.includes("Firefox")) browser = "Firefox";

  let os = "Device";
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Mac")) os = "macOS";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";

  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches;
  return {
    deviceId,
    deviceName: `${browser} on ${os}${isStandalone ? " (PWA)" : ""}`,
  };
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function captureStampedPhoto(
  video: HTMLVideoElement,
  coords: { lat: number; lng: number } | null,
  empCode: string
): Promise<{ dataUrl: string; hash: string }> {
  const canvas = document.createElement("canvas");
  const w = video.videoWidth || 640;
  const h = video.videoHeight || 480;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  ctx.drawImage(video, 0, 0, w, h);

  // Stamp overlay at bottom
  const barHeight = Math.max(64, Math.round(h * 0.16));
  ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
  ctx.fillRect(0, h - barHeight, w, barHeight);

  // Accent bar
  const grad = ctx.createLinearGradient(0, h - barHeight, w, h - barHeight);
  grad.addColorStop(0, "#6366f1");
  grad.addColorStop(0.5, "#ec4899");
  grad.addColorStop(1, "#f59e0b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - barHeight, w, 4);

  const nowStr = new Date().toLocaleString("th-TH", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const gpsStr = coords
    ? `GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`
    : "GPS: WFH / No GPS";

  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${Math.max(14, Math.round(h * 0.036))}px sans-serif`;
  ctx.fillText(`HRPay Pulse • ${empCode} • ${nowStr}`, 16, h - barHeight + 28);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `${Math.max(12, Math.round(h * 0.03))}px monospace`;
  ctx.fillText(`${gpsStr}  |  LIVE VERIFIED`, 16, h - barHeight + 52);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
  const hash = await sha256Hex(dataUrl);
  return { dataUrl, hash };
}
