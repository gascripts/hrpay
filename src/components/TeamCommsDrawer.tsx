"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MessageCircle,
  PhoneCall,
  Send,
  X,
  BellRing,
  CheckCircle2,
  XCircle,
  UserCheck,
  Shield,
  ArrowLeft,
} from "lucide-react";
import { Employee, NotificationItem } from "@/types/hr";
import { formatThaiDateTime } from "@/lib/utils";
import { EmployeeNameDisplay } from "./EmployeeNameDisplay";
import { speakThai, triggerAlertSoundAndNotification } from "@/lib/thai-voice";
import { EmployeeAvatar } from "./EmployeeAvatar";
import { ModalPortal } from "./ModalPortal";

interface Props {
  currentUser: Employee;
  onRefreshBootstrap: () => Promise<void>;
  onNotify: (title: string, message: string, type: "success" | "warning" | "error" | "info") => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideFloatingButton?: boolean;
  onCountsChange?: (unreadCount: number, pendingTasksCount: number) => void;
  onNotificationsSync?: (items: NotificationItem[]) => void;
  targetPeerId?: number | null;
  onTargetPeerHandled?: () => void;
}

interface ContactPerson {
  id: number;
  emp_code: string;
  full_name: string;
  nickname?: string;
  phone: string;
  role: string;
  position: string;
  avatar_color: string;
  profile_photo_url?: string;
  manager_id: number | null;
  department_name?: string;
}

export function TeamCommsDrawer({
  currentUser,
  onRefreshBootstrap,
  onNotify,
  open: controlledOpen,
  onOpenChange,
  hideFloatingButton = false,
  onCountsChange,
  onNotificationsSync,
  targetPeerId = null,
  onTargetPeerHandled,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const [activeTab, setActiveTab] = useState<"chat" | "tasks">("chat");
  const [contacts, setContacts] = useState<ContactPerson[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<ContactPerson | null>(null);
  const [messages, setMessages] = useState<Record<string, unknown>[]>([]);
  const [unreadMap, setUnreadMap] = useState<Record<number, number>>({});
  const [pendingTasks, setPendingTasks] = useState<Record<string, unknown>[]>([]);
  const [draftMsg, setDraftMsg] = useState("");
  const [sending, setSending] = useState(false);

  const snoozeStorageKey = `hrpay_snooze_tasks_${currentUser.id}`;
  const [snoozedUntil, setSnoozedUntil] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(snoozeStorageKey);
    const parsed = raw ? Number(raw) : 0;
    return parsed > Date.now() ? parsed : null;
  });
  const [snoozeMenuOpen, setSnoozeMenuOpen] = useState(false);

  const prevUnreadTotalRef = useRef<number>(0);
  const initialPollDoneRef = useRef<boolean>(false);
  const lastIncomingMsgIdRef = useRef<number>(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const isManagerOrHr =
    currentUser.role === "supervisor" ||
    currentUser.role === "manager" ||
    currentUser.role === "hr" ||
    currentUser.role === "admin";

  useEffect(() => {
    if (!snoozedUntil) return;
    const msLeft = snoozedUntil - Date.now();
    if (msLeft <= 0) {
      setSnoozedUntil(null);
      window.localStorage.removeItem(snoozeStorageKey);
      return;
    }
    const timer = setTimeout(() => {
      setSnoozedUntil(null);
      window.localStorage.removeItem(snoozeStorageKey);
    }, msLeft);
    return () => clearTimeout(timer);
  }, [snoozedUntil, snoozeStorageKey]);

  const snoozeAlertForHours = (hours: number) => {
    const until = Date.now() + hours * 3600 * 1000;
    setSnoozedUntil(until);
    setSnoozeMenuOpen(false);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(snoozeStorageKey, String(until));
    }
    onNotify(
      `ปิดแจ้งเตือนค้างอนุมัติชั่วคราว ${hours === 1 ? "1 ชั่วโมง" : "1 วัน"}`,
      "จะไม่บังเมนูส่วนอื่นชั่วคราว สามารถกดเปิดดูรายการรออนุมัติได้จากปุ่มแชต/เมนู",
      "info"
    );
  };

  const visibleContacts = useMemo(() => {
    const rawUser = currentUser as unknown as Record<string, unknown>;
    const myManagerId = rawUser.manager_id ? Number(rawUser.manager_id) : null;

    return contacts.filter((c) => {
      if (Number(c.id) === Number(currentUser.id)) return false;
      if (myManagerId && Number(c.id) === myManagerId) return true;
      if (c.role === "hr" || c.role === "admin") return true;
      if (isManagerOrHr) {
        if (Number(c.manager_id) === Number(currentUser.id)) return true;
        if (currentUser.role === "hr" || currentUser.role === "admin") return true;
      }
      return false;
    });
  }, [contacts, currentUser, isManagerOrHr]);

  const totalUnread = useMemo(
    () => Object.values(unreadMap).reduce((sum, n) => sum + n, 0),
    [unreadMap]
  );

  useEffect(() => {
    onCountsChange?.(totalUnread, pendingTasks.length);
  }, [totalUnread, pendingTasks.length, onCountsChange]);

  const pollComms = useCallback(async () => {
    try {
      const peerQuery = open && selectedPeer ? `&peerId=${selectedPeer.id}` : "";
      const badgeQuery = !open && !targetPeerId ? "&badge=1" : "";
      const res = await fetch(`/api/communications?userId=${currentUser.id}&light=1${badgeQuery}${peerQuery}`);
      const data = await res.json();
      if (!data.ok) return;

      if (open || targetPeerId) {
        setContacts(data.contacts || []);
      }
      setPendingTasks(data.pendingTasks || []);

      if (Array.isArray(data.notifications) && onNotificationsSync) {
        onNotificationsSync(data.notifications as NotificationItem[]);
      }

      const nextUnread: Record<number, number> = {};
      let nextTotal = 0;
      for (const row of data.unreadBySender || []) {
        nextUnread[Number(row.sender_id)] = Number(row.cnt);
        nextTotal += Number(row.cnt);
      }
      setUnreadMap(nextUnread);

      const incomingMsgs = Array.isArray(data.messages) ? (data.messages as Record<string, unknown>[]) : [];
      const latestGlobal = data.latestIncomingMessage as Record<string, unknown> | null | undefined;
      const latestGlobalId = latestGlobal ? Number(latestGlobal.id || 0) : 0;
      const latestIncoming = incomingMsgs
        .filter((m) => Number(m.sender_id) !== Number(currentUser.id))
        .at(-1);
      const latestIncomingId = Math.max(latestGlobalId, latestIncoming ? Number(latestIncoming.id || 0) : 0);

      if (
        initialPollDoneRef.current &&
        ((latestIncomingId > lastIncomingMsgIdRef.current && latestIncomingId > 0) ||
          nextTotal > prevUnreadTotalRef.current)
      ) {
        const senderLabel = String(latestGlobal?.sender_name || latestIncoming?.sender_name || "");
        const msgText = String(latestGlobal?.message || latestIncoming?.message || "").slice(0, 80);
        triggerAlertSoundAndNotification({
          tone: "chat",
          title: senderLabel ? `ข้อความใหม่จาก ${senderLabel} 💬` : "ข้อความแชตใหม่ 💬",
          body: msgText || `มีข้อความที่ยังไม่ได้อ่าน ${nextTotal} ข้อความ`,
          spokenText: "มีข้อความแชตใหม่เข้ามากรุณาตรวจสอบค่ะ",
        });
      }
      initialPollDoneRef.current = true;
      prevUnreadTotalRef.current = nextTotal;
      if (latestIncomingId > lastIncomingMsgIdRef.current) {
        lastIncomingMsgIdRef.current = latestIncomingId;
      }

      if (selectedPeer) {
        setMessages(incomingMsgs);
        if (open && nextUnread[Number(selectedPeer.id)] > 0) {
          fetch("/api/communications", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "mark_chat_read", userId: currentUser.id, peerId: selectedPeer.id }),
          }).catch(() => {});
        }
      }
    } catch {
      // ignore
    }
  }, [currentUser.id, selectedPeer, onNotificationsSync, open, targetPeerId]);

  useEffect(() => {
    pollComms();
    const intervalMs = open ? 6000 : 20000;
    const timer = setInterval(() => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      pollComms();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [pollComms, open]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!targetPeerId || contacts.length === 0) return;
    const match = contacts.find((c) => Number(c.id) === Number(targetPeerId));
    if (match) {
      setActiveTab("chat");
      setSelectedPeer(match);
      fetch("/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_chat_read", userId: currentUser.id, peerId: match.id }),
      }).catch(() => {});
      onTargetPeerHandled?.();
    }
  }, [targetPeerId, contacts, currentUser.id, onTargetPeerHandled]);

  const handleSelectPeer = async (peer: ContactPerson) => {
    setSelectedPeer(peer);
    await fetch("/api/communications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_chat_read", userId: currentUser.id, peerId: peer.id }),
    });
    await pollComms();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeer || !draftMsg.trim()) return;
    setSending(true);
    try {
      const res = await fetch("/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send_message",
          senderId: currentUser.id,
          receiverId: selectedPeer.id,
          message: draftMsg,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setDraftMsg("");
        await pollComms();
      }
    } finally {
      setSending(false);
    }
  };

  const handleResolveTask = async (
    task: Record<string, unknown>,
    decision: "approved" | "rejected"
  ) => {
    const res = await fetch("/api/communications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "resolve_and_archive",
        persistentId: task.id,
        refType: task.ref_type,
        refId: task.ref_id,
        employeeId: task.requester_id,
        docCategory: task.ref_type,
        title: task.title,
        details: task.summary,
        decision,
        approvedBy: currentUser.full_name,
        approvedByRole: currentUser.role,
      }),
    });
    const data = await res.json();
    if (data.ok) {
      speakThai(
        decision === "approved"
          ? "อนุมัติคำขอและจัดเก็บเอกสารเข้าคลังถาวรเรียบร้อยแล้วค่ะ"
          : "บันทึกการปฏิเสธคำขอเรียบร้อยแล้วค่ะ",
        "success"
      );
      onNotify(
        decision === "approved" ? "อนุมัติ & จัดเก็บเอกสารเข้าคลังถาวรแล้ว 🔒" : "ปฏิเสธคำขอแล้ว",
        `เลขที่อ้างอิงคลังเอกสาร: ${data.archive?.archive_code || "-"}`,
        "success"
      );
      await pollComms();
      await onRefreshBootstrap();
    }
  };

  return (
    <>
      {!hideFloatingButton && isManagerOrHr && pendingTasks.length > 0 && !snoozedUntil && (
        <div className="no-print fixed bottom-20 right-4 sm:right-6 z-40 w-[calc(100vw-2rem)] max-w-xs sm:max-w-sm">
          <div className="rounded-3xl bg-gradient-to-r from-amber-500 to-rose-600 text-white p-3.5 shadow-2xl flex items-start justify-between gap-2 border border-white/25">
            <button
              type="button"
              onClick={() => {
                setOpen(true);
                setActiveTab("tasks");
              }}
              className="flex items-center gap-2.5 text-left min-w-0 flex-1"
            >
              <BellRing className="w-5 h-5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-black truncate">
                  รออนุมัติค้างดำเนินการ ({pendingTasks.length})
                </p>
                <p className="text-[10px] text-white/90 truncate">
                  แตะเพื่อจัดการ • กด × เพื่อปิดชั่วคราว
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSnoozeMenuOpen((v) => !v)}
              title="ปิดการแจ้งเตือนชั่วคราว"
              className="p-1.5 rounded-full bg-black/20 hover:bg-black/35 text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {snoozeMenuOpen && (
            <div className="mt-2 rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 p-2 text-xs space-y-1">
              <p className="px-2.5 py-1 text-[10px] font-extrabold text-slate-400">
                ซ่อนการแจ้งเตือนนี้ชั่วคราว:
              </p>
              <button
                type="button"
                onClick={() => snoozeAlertForHours(1)}
                className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 font-bold"
              >
                ⏱️ ปิดชั่วคราว 1 ชั่วโมง
              </button>
              <button
                type="button"
                onClick={() => snoozeAlertForHours(24)}
                className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 font-bold"
              >
                📅 ปิดชั่วคราว 1 วัน (24 ชม.)
              </button>
            </div>
          )}
        </div>
      )}

      {!hideFloatingButton && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="no-print fixed bottom-4 right-4 sm:right-6 z-40 rounded-full app-nav-skin px-4 sm:px-5 py-3 text-white shadow-2xl flex items-center gap-2 hover:scale-105 transition-transform"
        >
          <MessageCircle className="w-5 h-5 text-emerald-300" />
          <span className="text-xs font-extrabold">แชต & โทรด่วน</span>
          {(totalUnread > 0 || pendingTasks.length > 0) && (
            <span className="rounded-full bg-rose-500 text-white px-2 py-0.5 text-[10px] font-black">
              {totalUnread + pendingTasks.length}
            </span>
          )}
        </button>
      )}

      <ModalPortal>
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[120] bg-slate-950/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5"
              onClick={() => setOpen(false)}
            >
              <motion.div
                initial={{ y: 40, scale: 0.97, opacity: 0 }}
                animate={{ y: 0, scale: 1, opacity: 1 }}
                exit={{ y: 40, scale: 0.97, opacity: 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 28 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white rounded-t-[2rem] sm:rounded-[2rem] max-w-3xl w-full h-[88vh] sm:h-[620px] max-h-[calc(100vh-1.5rem)] flex flex-col overflow-hidden shadow-2xl border-2 border-white/80"
              >
                <div className="bg-gradient-to-r from-sky-500 via-cyan-500 to-indigo-600 text-white p-4 sm:p-5 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("chat");
                        setSelectedPeer(null);
                      }}
                      className={`rounded-full px-3.5 sm:px-4 py-1.5 text-xs font-extrabold transition shadow-xs ${
                        activeTab === "chat" ? "bg-white text-slate-950" : "bg-white/20 text-white hover:bg-white/30"
                      }`}
                    >
                      💬 แชต & โทรด่วน ({visibleContacts.length})
                    </button>
                    {isManagerOrHr && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("tasks")}
                        className={`rounded-full px-3.5 sm:px-4 py-1.5 text-xs font-extrabold transition shadow-xs ${
                          activeTab === "tasks" ? "bg-white text-slate-950" : "bg-white/20 text-white hover:bg-white/30"
                        }`}
                      >
                        🔔 ค้างอนุมัติ ({pendingTasks.length})
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {activeTab === "chat" && (
                  <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-12 overflow-hidden text-xs">
                    {/* รายชื่อผู้ติดต่อ: บนมือถือซ่อนเมื่อกำลังเปิดห้องแชต */}
                    <div
                      className={`${
                        selectedPeer ? "hidden sm:block" : "block"
                      } sm:col-span-5 border-r border-slate-200 overflow-y-auto min-h-0 overscroll-contain p-3 space-y-2 bg-slate-50`}
                    >
                      <p className="text-[11px] font-extrabold text-slate-500 px-2">
                        หัวหน้างาน / ผู้รับผิดชอบ / ฝ่าย HR
                      </p>
                      {visibleContacts.map((person) => {
                        const rawUser = currentUser as unknown as Record<string, unknown>;
                        const isDirectMgr = Number(rawUser.manager_id) === Number(person.id);
                        const unread = unreadMap[person.id] || 0;
                        const isSelected = selectedPeer?.id === person.id;

                        return (
                          <div
                            key={person.id}
                            onClick={() => handleSelectPeer(person)}
                            className={`cursor-pointer rounded-2xl p-2.5 border transition flex items-center justify-between gap-2 ${
                              isSelected
                                ? "border-indigo-500 bg-indigo-50/90 shadow-sm"
                                : "border-slate-200 bg-white hover:bg-slate-100/70"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <EmployeeAvatar
                                name={person.full_name}
                                color={person.avatar_color}
                                photoUrl={person.profile_photo_url}
                                size="sm"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  {isDirectMgr ? (
                                    <span className="rounded-full bg-amber-100 text-amber-800 px-1.5 py-0.2 text-[9px] font-extrabold">
                                      <UserCheck className="w-2.5 h-2.5 inline mr-0.5" /> หัวหน้า
                                    </span>
                                  ) : person.role === "hr" || person.role === "admin" ? (
                                    <span className="rounded-full bg-indigo-100 text-indigo-800 px-1.5 py-0.2 text-[9px] font-extrabold">
                                      <Shield className="w-2.5 h-2.5 inline mr-0.5" /> {person.role.toUpperCase()}
                                    </span>
                                  ) : null}
                                  {unread > 0 && (
                                    <span className="rounded-full bg-rose-500 text-white px-1.5 py-0.2 text-[9px] font-bold">
                                      {unread}
                                    </span>
                                  )}
                                </div>
                                <p className="font-extrabold text-slate-900 mt-0.5 leading-tight">
                                  <EmployeeNameDisplay employee={person} />
                                </p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  {person.position || person.department_name || "-"}
                                </p>
                              </div>
                            </div>

                            {person.phone ? (
                              <a
                                href={`tel:${person.phone}`}
                                onClick={(e) => e.stopPropagation()}
                                title={`โทรหา ${person.full_name} (${person.phone})`}
                                className="shrink-0 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white p-2.5 shadow"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                              </a>
                            ) : (
                              <span className="text-[10px] text-slate-400">ไม่มีเบอร์</span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* ห้องแชต: บนมือถือแสดงเมื่อเลือกผู้ติดต่อแล้ว พร้อมปุ่มย้อนกลับ */}
                    <div
                      className={`${
                        selectedPeer ? "flex" : "hidden sm:flex"
                      } sm:col-span-7 flex-col min-h-0 h-full overflow-hidden bg-white`}
                    >
                      {selectedPeer ? (
                        <>
                          <div className="p-3 sm:p-3.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70 shrink-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={() => setSelectedPeer(null)}
                                className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 px-2.5 py-1.5 font-extrabold shrink-0 active:scale-95 transition"
                                title="กลับไปหน้ารายชื่อแชต"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                                <span className="sm:hidden">กลับ</span>
                              </button>
                              <EmployeeAvatar
                                name={selectedPeer.full_name}
                                color={selectedPeer.avatar_color}
                                photoUrl={selectedPeer.profile_photo_url}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="font-extrabold text-slate-900 leading-tight">
                                  <EmployeeNameDisplay employee={selectedPeer} />
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  โทร: {selectedPeer.phone || "ไม่ระบุเบอร์"}
                                </p>
                              </div>
                            </div>
                            {selectedPeer.phone && (
                              <a
                                href={`tel:${selectedPeer.phone}`}
                                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 text-white px-3 py-1.5 font-bold shadow shrink-0"
                              >
                                <PhoneCall className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">โทรออกทันที</span>
                              </a>
                            )}
                          </div>

                          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2.5">
                            {messages.map((m) => {
                              const isMine = Number(m.sender_id) === Number(currentUser.id);
                              return (
                                <div
                                  key={String(m.id)}
                                  className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                                >
                                  <div
                                    className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 leading-relaxed break-words ${
                                      isMine
                                        ? "bg-indigo-600 text-white rounded-br-sm"
                                        : "bg-slate-100 text-slate-900 rounded-bl-sm"
                                    }`}
                                  >
                                    <p>{String(m.message)}</p>
                                  </div>
                                  <span className="text-[9px] text-slate-400 mt-0.5">
                                    {formatThaiDateTime(String(m.created_at))}
                                  </span>
                                </div>
                              );
                            })}
                            <div ref={chatEndRef} />
                          </div>

                          <form
                            onSubmit={handleSendMessage}
                            className="p-3 border-t border-slate-100 flex items-center gap-2 shrink-0 bg-white"
                          >
                            <input
                              value={draftMsg}
                              onChange={(e) => setDraftMsg(e.target.value)}
                              placeholder="พิมพ์ข้อความประสานงาน / แจ้งขออนุมัติ..."
                              className="flex-1 bg-slate-50 rounded-2xl border border-slate-200 px-3.5 py-2.5 outline-none focus:border-indigo-400"
                            />
                            <button
                              type="submit"
                              disabled={sending || !draftMsg.trim()}
                              className="rounded-full bg-indigo-600 hover:bg-indigo-700 text-white p-3 shadow disabled:opacity-50 shrink-0"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          </form>
                        </>
                      ) : (
                        <div className="flex-1 flex items-center justify-center text-slate-400 p-6 text-center">
                          เลือกชื่อหัวหน้างาน ผู้รับผิดชอบ หรือ HR ทางด้านซ้ายเพื่อแชตหรือโทรติดต่อทันที
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeTab === "tasks" && (
                  <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-3 text-xs">
                    <p className="font-bold text-slate-600">
                      รายการขออนุมัติที่ส่งถึงคุณ (แจ้งเตือนค้างไว้จนกว่าจะจัดการเสร็จ และบันทึกเข้าคลังเอกสารล็อกถาวร)
                    </p>
                    {pendingTasks.map((task) => (
                      <div
                        key={String(task.id)}
                        className="rounded-3xl border border-amber-200 bg-amber-50/50 p-4 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 font-extrabold text-[10px]">
                            {String(task.title)}
                          </span>
                          <p className="font-bold text-slate-900 text-sm">{String(task.summary)}</p>
                          {Boolean(task.requester_phone) && (
                            <a
                              href={`tel:${String(task.requester_phone)}`}
                              className="inline-flex items-center gap-1 text-emerald-700 font-bold hover:underline"
                            >
                              <PhoneCall className="w-3 h-3" /> โทรสอบถามพนักงาน ({String(task.requester_phone)})
                            </a>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleResolveTask(task, "approved")}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 font-bold shadow"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> อนุมัติ & เก็บถาวร
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolveTask(task, "rejected")}
                            className="inline-flex items-center gap-1 rounded-full bg-rose-100 hover:bg-rose-200 text-rose-700 px-4 py-2 font-bold"
                          >
                            <XCircle className="w-3.5 h-3.5" /> ปฏิเสธ
                          </button>
                        </div>
                      </div>
                    ))}
                    {pendingTasks.length === 0 && (
                      <p className="text-center text-slate-400 py-12">ไม่มีรายการขออนุมัติค้างดำเนินการ</p>
                    )}
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </>
  );
}