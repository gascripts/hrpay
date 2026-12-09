import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Noto_Sans_Thai, Mali, Chakra_Petch } from "next/font/google";
import "./globals.css";
import { PwaAutoUpdater } from "@/components/PwaAutoUpdater";

const mali = Mali({
  variable: "--font-mali",
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const notoThai = Noto_Sans_Thai({
  variable: "--font-noto-thai",
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const chakraPetch = Chakra_Petch({
  variable: "--font-digital",
  subsets: ["latin"],
  weight: ["600", "700"],
});

export const metadata: Metadata = {
  title: "HRPay Pulse — ระบบลงเวลา HR & Payroll ยุคใหม่",
  description:
    "ระบบลงเวลาพนักงาน GPS + กล้องประทับเวลา ป้องกันรูปซ้ำ ตรวจสอบอุปกรณ์ อนุมัติลา วันหยุด และคำนวณเงินเดือน Payroll เต็มรูปแบบ",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "HRPay Pulse",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#6366f1",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="th"
      className={`${mali.variable} ${jakarta.variable} ${notoThai.variable} ${chakraPetch.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans selection:bg-sky-500 selection:text-white">
        <PwaAutoUpdater />
        {children}
      </body>
    </html>
  );
}
