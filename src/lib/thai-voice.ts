"use client";

const VOICE_PREF_KEY = "hrpay_thai_voice_enabled";
const ACTIVE_USER_KEY = "hrpay_active_prefs_emp_id";

export interface UserNotificationPrefs {
  voiceAlert: boolean;
  browserSound: boolean;
  chatSound: boolean;
  popupAlert: boolean;
  desktopToast: boolean;
}

const DEFAULT_PREFS: UserNotificationPrefs = {
  voiceAlert: true,
  browserSound: true,
  chatSound: true,
  popupAlert: true,
  desktopToast: true,
};

let currentAudio: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;
let audioUnlocked = false;
let unlockerInstalled = false;
let cachedVoices: SpeechSynthesisVoice[] = [];
let lastChimeAt = 0;

function getActiveEmployeeId(): number | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(ACTIVE_USER_KEY);
  const parsed = raw ? Number(raw) : 0;
  return parsed > 0 ? parsed : null;
}

export function setActivePrefsEmployeeId(employeeId: number | null): void {
  if (typeof window === "undefined") return;
  try {
    if (employeeId && employeeId > 0) {
      window.localStorage.setItem(ACTIVE_USER_KEY, String(employeeId));
    } else {
      window.localStorage.removeItem(ACTIVE_USER_KEY);
    }
  } catch {
    // ignore
  }
}

export function getUserNotificationPrefs(employeeId?: number | null): UserNotificationPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_PREFS };
  const targetId = employeeId || getActiveEmployeeId();
  const legacyVoice = window.localStorage.getItem(VOICE_PREF_KEY);
  const fallbackVoice = legacyVoice === null ? true : legacyVoice === "true";

  if (targetId) {
    try {
      const raw = window.localStorage.getItem(`hrpay_user_prefs_${targetId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_PREFS,
          voiceAlert: fallbackVoice,
          ...parsed,
        };
      }
    } catch {
      // ignore
    }
  }

  return {
    ...DEFAULT_PREFS,
    voiceAlert: fallbackVoice,
  };
}

export function saveUserNotificationPrefs(
  employeeId: number,
  partial: Partial<UserNotificationPrefs>
): UserNotificationPrefs {
  const current = getUserNotificationPrefs(employeeId);
  const next: UserNotificationPrefs = { ...current, ...partial };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(`hrpay_user_prefs_${employeeId}`, JSON.stringify(next));
      window.localStorage.setItem(ACTIVE_USER_KEY, String(employeeId));
      window.localStorage.setItem(VOICE_PREF_KEY, String(next.voiceAlert));
      window.dispatchEvent(new CustomEvent("hrpay:prefs-updated", { detail: { employeeId, prefs: next } }));
    } catch {
      // ignore
    }
  }
  return next;
}

export function isThaiVoiceEnabled(): boolean {
  return getUserNotificationPrefs().voiceAlert;
}

export function setThaiVoiceEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VOICE_PREF_KEY, String(enabled));
    const empId = getActiveEmployeeId();
    if (empId) {
      saveUserNotificationPrefs(empId, { voiceAlert: enabled });
    } else {
      window.dispatchEvent(new CustomEvent("hrpay:prefs-updated"));
    }
  } catch {
    // ignore
  }
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") {
    return sharedAudioCtx;
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === "running") {
      audioUnlocked = true;
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function loadSpeechVoices() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      cachedVoices = voices;
    }
  } catch {
    // ignore
  }
}

export function isBrowserAudioUnlocked(): boolean {
  if (sharedAudioCtx && sharedAudioCtx.state === "running") return true;
  return audioUnlocked;
}

export async function unlockBrowserAudio(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  loadSpeechVoices();
  const ctx = getSharedAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (ctx.state === "running") {
      // Play a silent 1-sample buffer to ensure browser audio hardware is unlocked
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      audioUnlocked = true;
      window.dispatchEvent(new CustomEvent("hrpay:audio-unlocked"));
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function installAudioUnlocker(): void {
  if (typeof window === "undefined" || unlockerInstalled) return;
  unlockerInstalled = true;

  loadSpeechVoices();
  if ("speechSynthesis" in window && "onvoiceschanged" in window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = loadSpeechVoices;
  }

  const handleFirstGesture = () => {
    void unlockBrowserAudio().then((ok) => {
      if (ok) {
        window.removeEventListener("pointerdown", handleFirstGesture, true);
        window.removeEventListener("keydown", handleFirstGesture, true);
        window.removeEventListener("touchstart", handleFirstGesture, true);
        window.removeEventListener("click", handleFirstGesture, true);
      }
    });
  };

  window.addEventListener("pointerdown", handleFirstGesture, { capture: true, passive: true });
  window.addEventListener("keydown", handleFirstGesture, { capture: true, passive: true });
  window.addEventListener("touchstart", handleFirstGesture, { capture: true, passive: true });
  window.addEventListener("click", handleFirstGesture, { capture: true, passive: true });
}

export type ChimeTone = "success" | "warning" | "info" | "notification" | "chat";

export async function playNotificationChime(
  tone: ChimeTone = "notification",
  force = false
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const prefs = getUserNotificationPrefs();
  if (!force) {
    if (tone === "chat" && !prefs.chatSound) return false;
    if (tone !== "chat" && !prefs.browserSound) return false;
  }

  const nowMs = Date.now();
  if (!force && nowMs - lastChimeAt < 350) {
    return true;
  }
  lastChimeAt = nowMs;

  const ctx = getSharedAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (ctx.state !== "running") return false;
    if (!audioUnlocked) {
      audioUnlocked = true;
      window.dispatchEvent(new CustomEvent("hrpay:audio-unlocked"));
    }

    const now = ctx.currentTime + 0.01;
    const notes =
      tone === "warning"
        ? [523.25, 392.0]
        : tone === "chat"
        ? [659.25, 880.0, 1046.5]
        : tone === "notification"
        ? [783.99, 1046.5, 1318.51]
        : [587.33, 880.0];

    notes.forEach((freq, idx) => {
      const startAt = now + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone === "warning" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.linearRampToValueAtTime(0.28, startAt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.36);
    });
    return true;
  } catch {
    return false;
  }
}

export async function testBrowserAlertSound(employeeId?: number | null): Promise<boolean> {
  const unlocked = await unlockBrowserAudio();
  const chimed = await playNotificationChime("notification", true);
  const prefs = getUserNotificationPrefs(employeeId);
  if (prefs.voiceAlert) {
    speakThai("ทดสอบเสียงแจ้งเตือนบนเบราว์เซอร์เรียบร้อยค่ะ", "notification", true);
  }
  return unlocked || chimed;
}

function fallbackBrowserSpeech(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    loadSpeechVoices();
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "th-TH";
    utterance.rate = 1.0;
    const voices = cachedVoices.length > 0 ? cachedVoices : window.speechSynthesis.getVoices();
    const thVoice = voices.find((v) => v.lang.toLowerCase().includes("th"));
    if (thVoice) utterance.voice = thVoice;
    window.speechSynthesis.speak(utterance);
  } catch {
    // ignore
  }
}

export function speakThai(
  text: string,
  tone: ChimeTone = "success",
  force = false
): void {
  if (typeof window === "undefined") return;
  const prefs = getUserNotificationPrefs();

  if (force || prefs.browserSound) {
    void playNotificationChime(tone, force);
  }

  if (!force && !prefs.voiceAlert) return;

  try {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    const audio = new Audio(`/api/tts?text=${encodeURIComponent(text)}`);
    audio.volume = 1.0;
    currentAudio = audio;
    audio.play().catch(() => {
      fallbackBrowserSpeech(text);
    });
  } catch {
    fallbackBrowserSpeech(text);
  }
}

export function triggerAlertSoundAndNotification(opts: {
  tone: ChimeTone;
  title?: string;
  body?: string;
  spokenText?: string;
}): void {
  if (typeof window === "undefined") return;
  const prefs = getUserNotificationPrefs();

  if (opts.tone === "chat") {
    if (prefs.chatSound) {
      void playNotificationChime("chat", true);
    }
  } else if (prefs.browserSound) {
    void playNotificationChime(opts.tone, true);
  }

    if (opts.spokenText && prefs.voiceAlert) {
    try {
      if (currentAudio) {
        currentAudio.pause();
        currentAudio = null;
      }
      const audio = new Audio(`/api/tts?text=${encodeURIComponent(opts.spokenText)}`);
      audio.volume = 1.0;
      audio.onended = () => {
        if (currentAudio === audio) currentAudio = null;
      };
      audio.onerror = () => {
        if (currentAudio === audio) currentAudio = null;
      };
      currentAudio = audio;
      audio.play().catch(() => fallbackBrowserSpeech(opts.spokenText!));
    } catch {
      fallbackBrowserSpeech(opts.spokenText);
    }
  }

  if (
    opts.title &&
    prefs.desktopToast &&
    "Notification" in window &&
    Notification.permission === "granted" &&
    document.visibilityState === "hidden"
  ) {
    try {
      new Notification(opts.title, {
        body: opts.body || "",
        icon: "/icon.svg",
      });
    } catch {
      // ignore
    }
  }
}
