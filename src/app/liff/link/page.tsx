"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, AlertCircle, MessageCircle, Loader2 } from "lucide-react";
import { getConfiguredLiffId, loadLiffSdk } from "@/lib/liff-client";

export default function LiffLinkPage() {
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("กำลังเชื่อมต่อบัญชี LINE...");
  const [lineName, setLineName] = useState("");
  const [inLineApp, setInLineApp] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const linkToken = params.get("linkToken") || "";
        if (!linkToken) {
          setStatus("error");
          setMessage("ไม่พบ linkToken กรุณากดปุ่ม 'เชื่อมต่อ LINE' ใหม่อีกครั้งจากหน้าโปรไฟล์");
          return;
        }

        const liffId = await getConfiguredLiffId();
        if (!liffId) {
          setStatus("error");
          setMessage("ยังไม่ได้ตั้งค่า LIFF ID ในหลังบ้าน HR Control Panel");
          return;
        }

        const liff = await loadLiffSdk();
        await liff.init({ liffId });
        setInLineApp(liff.isInClient());

        if (!liff.isLoggedIn()) {
          liff.login({ redirectUri: window.location.href });
          return;
        }

        const idToken = liff.getIDToken();
        if (!idToken) {
          setStatus("error");
          setMessage("ไม่สามารถอ่าน LINE idToken ได้ กรุณาตรวจสอบสิทธิ์ openid ใน LINE Login Channel");
          return;
        }

        const res = await fetch("/api/line/link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "verify_liff", linkToken, idToken }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setStatus("error");
          setMessage(data.error || "เชื่อมต่อบัญชี LINE ไม่สำเร็จ");
          return;
        }

        setLineName(String(data.lineDisplayName || "LINE User"));
        setStatus("success");
        setMessage("เชื่อมต่อบัญชี LINE กับรหัสพนักงานเรียบร้อยแล้ว!");
      } catch (err) {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการเชื่อมต่อ LINE");
      }
    })();
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 via-white to-sky-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white border border-emerald-100 shadow-xl p-7 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[#06C755] text-white flex items-center justify-center shadow-lg">
          {status === "loading" ? (
            <Loader2 className="w-8 h-8 animate-spin" />
          ) : status === "success" ? (
            <CheckCircle2 className="w-8 h-8" />
          ) : (
            <AlertCircle className="w-8 h-8" />
          )}
        </div>

        <h1 className="text-lg font-black text-slate-900 flex items-center justify-center gap-2">
          <MessageCircle className="w-5 h-5 text-[#06C755]" />
          เชื่อมต่อบัญชี LINE • HRPay Pulse
        </h1>

        <p
          className={`text-xs font-bold leading-relaxed ${
            status === "error" ? "text-rose-600" : status === "success" ? "text-emerald-700" : "text-slate-600"
          }`}
        >
          {message}
        </p>

        {lineName && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-extrabold text-emerald-900">
            บัญชี LINE: {lineName}
          </div>
        )}

        <div className="pt-2 flex flex-col gap-2">
          {inLineApp ? (
            <button
              type="button"
              onClick={() => window.liff?.closeWindow()}
              className="w-full rounded-full bg-[#06C755] text-white py-3 text-xs font-black shadow"
            >
              ปิดหน้าต่างนี้
            </button>
          ) : (
            <a
              href="/?tab=profile"
              className="w-full rounded-full bg-gradient-to-r from-[#17C3D4] to-[#0284C7] text-white py-3 text-xs font-black shadow inline-block"
            >
              กลับเข้าสู่แอป HRPay Pulse
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
