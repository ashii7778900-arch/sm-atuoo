import React, { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Bot,
  Check,
  Copy,
  ExternalLink,
  Film,
  LifeBuoy,
  Loader2,
  MessageCircle,
  Mic,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AiChatMessage, MediaStudioProject } from "../types";
import { safeFetchJson } from "../utils/apiClient";

interface AiAssistantModalProps {
  open: boolean;
  authToken: string;
  appName: string;
  adminOnline: boolean;
  initialPrompt?: string;
  initialSupportMode?: boolean;
  onClearInitialPrompt?: () => void;
  onClearInitialSupportMode?: () => void;
  onOpenChatId?: (chatId: string) => void;
  onOpenMediaProject?: (project: MediaStudioProject) => void;
  onClose: () => void;
}

const STARTER_PROMPTS = [
  "AI Future 2026 par ek viral Short Video khud banao",
  "Aaj kal TikTok aur YouTube Automation par kaun se viral trends chal rahe hain? Research karo",
  "TikTok automation kaise start karoon aur high RPM niche kaun si hai?",
  "YouTube automation faceless channel ke liye best tips Urdu mein batayein",
  "Admin se mujhe baat karni hai — mera message unke AI Chatbot tak bhej dein",
];

function pickSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read audio recording."));
    reader.readAsDataURL(blob);
  });
}

function isTransientAiError(msg: string): boolean {
  return /503|429|unavailable|high demand|busy|overloaded|timeout|timed out|network|failed to fetch|econnreset|etimedout/i.test(
    msg
  );
}

function cleanAiErrorText(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return "Asad AI abhi busy hai — neeche Retry button dabayein.";
  }
  if (isTransientAiError(trimmed)) {
    return "AI server par is waqt load zyada hai. Neeche Retry button dabayein — foran jawab mil jayega.";
  }
  if (trimmed.includes("{") && trimmed.includes("\"error\"")) {
    return "AI jawab abhi complete nahi ho saka. Neeche Retry button dabayein.";
  }
  return trimmed.replace(/^Maaf kijiye, is waqt AI jawab nahi de saka:\s*/i, "");
}

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  open,
  authToken,
  appName,
  adminOnline,
  initialPrompt,
  initialSupportMode,
  onClearInitialPrompt,
  onClearInitialSupportMode,
  onOpenChatId,
  onOpenMediaProject,
  onClose,
}) => {
  const buildWelcomeMessage = (): AiChatMessage => ({
    id: "welcome",
    role: "model",
    text: adminOnline
      ? "Main Asad AI hoon — Admin Asad abhi Online hain. Aap Urdu ya English mein sawal poochein, mujhe kahein to main aapke liye complete AI Video khud bana doon, ya 'Send to Admin AI' se unke paas paigham bhejein."
      : "Main Asad AI hoon — Admin abhi Offline hain, isliye main aapki madad kar raha hoon. Likh kar ya Mic se sawal poochein, AI Video banwayein, ya 'Send to Admin AI' se apni User ID ke sath message bhejein.",
    createdAt: new Date().toISOString(),
  });

  const [supportMode, setSupportMode] = useState<"auto" | "creator_tips">("auto");
  const [messages, setMessages] = useState<AiChatMessage[]>([buildWelcomeMessage()]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [supportBannerActive, setSupportBannerActive] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open && authToken) {
      safeFetchJson<{ messages: AiChatMessage[] }>(
        "/api/ai/history?botType=user",
        {},
        authToken
      )
        .then((res) => {
          if (Array.isArray(res.messages) && res.messages.length > 0) {
            setMessages(res.messages);
          } else {
            setMessages([buildWelcomeMessage()]);
          }
        })
        .catch(() => {});
    }
  }, [open, authToken]);

  useEffect(() => {
    if (open && initialPrompt) {
      setInput(initialPrompt);
      setSupportMode("creator_tips");
      onClearInitialPrompt?.();
    }
  }, [initialPrompt, onClearInitialPrompt, open]);

  useEffect(() => {
    if (open && initialSupportMode) {
      setSupportBannerActive(true);
      onClearInitialSupportMode?.();
    }
  }, [initialSupportMode, onClearInitialSupportMode, open]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  const stopAudioPlayback = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.src = "";
      audioPlayerRef.current = null;
    }
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
    setPlayingMsgId(null);
  };

  const cleanupRecorder = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
    setRecording(false);
    setRecordSeconds(0);
  };

  useEffect(() => {
    if (!open) {
      stopAudioPlayback();
      cancelRecordingRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      cleanupRecorder();
    }
  }, [open]);

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      cleanupRecorder();
    };
  }, []);

  if (!open) return null;

  const playBase64Wav = (msgId: string, base64Wav: string) => {
    stopAudioPlayback();
    try {
      const audio = new Audio(`data:audio/wav;base64,${base64Wav}`);
      audioPlayerRef.current = audio;
      setPlayingMsgId(msgId);
      audio.onended = () => {
        setPlayingMsgId((curr) => (curr === msgId ? null : curr));
        audioPlayerRef.current = null;
      };
      audio.onerror = () => {
        setPlayingMsgId((curr) => (curr === msgId ? null : curr));
        audioPlayerRef.current = null;
      };
      void audio.play().catch(() => {
        setPlayingMsgId(null);
      });
    } catch {
      setPlayingMsgId(null);
    }
  };

  const speakWithBrowserFallback = (msgId: string, rawText: string) => {
    try {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setPlayingMsgId(null);
        return false;
      }
      const cleanText = rawText
        .replace(/[*_`#>]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 650);
      if (!cleanText) return false;
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      const voices = window.speechSynthesis.getVoices();
      const preferredVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith("ur")) ||
        voices.find((v) => v.lang.toLowerCase().startsWith("hi")) ||
        voices.find((v) => v.lang.toLowerCase().startsWith("en-gb")) ||
        voices.find((v) => v.lang.toLowerCase().startsWith("en"));
      if (preferredVoice) {
        utter.voice = preferredVoice;
        utter.lang = preferredVoice.lang;
      } else {
        utter.lang = "en-US";
      }
      utter.rate = 1.08;
      utter.pitch = 1.0;
      setPlayingMsgId(msgId);
      utter.onend = () => {
        setPlayingMsgId((curr) => (curr === msgId ? null : curr));
      };
      utter.onerror = () => {
        setPlayingMsgId((curr) => (curr === msgId ? null : curr));
      };
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      setPlayingMsgId(null);
      return false;
    }
  };

  const speakTextAsync = async (msgId: string, text: string, showErrorOnFail = false) => {
    const cleanText = text.trim();
    if (!cleanText) return;
    stopAudioPlayback();
    setTtsLoadingId(msgId);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch("/api/ai/tts", {
        method: "POST",
        credentials: "include",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "SM-AUTOMATIONS",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ text: cleanText }),
      });
      if (!resp.ok) {
        throw new Error("TTS service unavailable");
      }
      const res = (await resp.json()) as { audioBase64?: string };
      if (res.audioBase64) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, audioBase64: res.audioBase64 } : m))
        );
        playBase64Wav(msgId, res.audioBase64);
        return;
      }
      throw new Error("Empty audio");
    } catch (err) {
      const spoke = speakWithBrowserFallback(msgId, cleanText);
      if (!spoke && showErrorOnFail) {
        setVoiceError(err instanceof Error ? err.message : "Could not play voice reply.");
      }
    } finally {
      window.clearTimeout(timeoutId);
      setTtsLoadingId((curr) => (curr === msgId ? null : curr));
    }
  };

  const handleTogglePlayMessage = async (msg: AiChatMessage) => {
    if (playingMsgId === msg.id) {
      stopAudioPlayback();
      return;
    }
    if (msg.audioBase64) {
      playBase64Wav(msg.id, msg.audioBase64);
      return;
    }
    setVoiceError(null);
    await speakTextAsync(msg.id, msg.text, true);
  };

  const handleToggleSaveMessage = async (msg: AiChatMessage) => {
    if (msg.id === "welcome" || msg.isError) return;
    const nextSaved = !msg.saved;
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, saved: nextSaved } : m))
    );
    try {
      await safeFetchJson(
        `/api/ai/history/${encodeURIComponent(msg.id)}/save`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ botType: "user", saved: nextSaved }),
        },
        authToken
      );
    } catch {
      // keep optimistic or ignore if welcome message
    }
  };

  const handleDeleteSingleMessage = async (msgId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    if (msgId === "welcome") return;
    try {
      await safeFetchJson(
        `/api/ai/history/${encodeURIComponent(msgId)}?botType=user`,
        { method: "DELETE" },
        authToken
      );
    } catch {
      // ignore
    }
  };

  const handleClearChatHistory = async (keepSaved: boolean) => {
    setConfirmClearOpen(false);
    try {
      const res = await safeFetchJson<{ ok: boolean; messages: AiChatMessage[] }>(
        `/api/ai/history?botType=user&keepSaved=${keepSaved ? "true" : "false"}`,
        { method: "DELETE" },
        authToken
      );
      if (Array.isArray(res.messages) && res.messages.length > 0) {
        setMessages(res.messages);
      } else {
        setMessages([buildWelcomeMessage()]);
      }
    } catch {
      setMessages((prev) => (keepSaved ? prev.filter((m) => m.saved) : [buildWelcomeMessage()]));
    }
  };

  const handleEscalateToAdmin = async () => {
    const clean = input.trim() || "Admin! Mujhe support aur guidance ki zaroorat hai, please meri ID par rabta karein.";
    if (escalating || loading) return;
    setEscalating(true);
    setVoiceError(null);
    const tempUId = `u_esc_${Date.now()}`;
    try {
      const res = await safeFetchJson<{
        ok: boolean;
        reply: string;
        userMsgId?: string;
        modelMsgId?: string;
      }>(
        "/api/ai/escalate-to-admin",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: clean }),
        },
        authToken
      );
      const uId = res.userMsgId || tempUId;
      const mId = res.modelMsgId || `m_esc_${Date.now()}`;
      setMessages((prev) => [
        ...prev.filter((m) => !m.isError),
        { id: uId, role: "user", text: clean, createdAt: new Date().toISOString() },
        {
          id: mId,
          role: "model",
          text: res.reply,
          forwardedToAdmin: true,
          createdAt: new Date().toISOString(),
        },
      ]);
      setInput("");
      setSupportBannerActive(false);
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : "Could not send to Admin AI.");
    } finally {
      setEscalating(false);
    }
  };

  const sendQuestion = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || loading) return;
    setVoiceError(null);

    const tempUserId = `u_${Date.now()}`;
    const userMsg: AiChatMessage = {
      id: tempUserId,
      role: "user",
      text: clean,
      createdAt: new Date().toISOString(),
    };
    const validHistory = messages
      .filter((m) => !m.isError)
      .concat(userMsg)
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev.filter((m) => !m.isError), userMsg]);
    setInput("");
    setLoading(true);

    const attemptAsk = () =>
      safeFetchJson<{
        reply: string;
        audioBase64?: string;
        forwardedToAdmin?: boolean;
        userMsgId?: string;
        modelMsgId?: string;
        sources?: Array<{ title: string; uri: string }>;
        chatId?: string;
        videoProject?: MediaStudioProject;
      }>(
        "/api/ai/assistant",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: clean,
            mode: supportMode,
            speakReply: false,
            history: validHistory,
          }),
        },
        authToken
      );

    try {
      let res;
      try {
        res = await attemptAsk();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : "";
        if (isTransientAiError(msg)) {
          await new Promise((r) => window.setTimeout(r, 700));
          res = await attemptAsk();
        } else {
          throw firstErr;
        }
      }

      const aiMsgId = res.modelMsgId || `m_${Date.now()}`;
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === tempUserId && res.userMsgId ? { ...m, id: res.userMsgId } : m
        ),
        {
          id: aiMsgId,
          role: "model",
          text: res.reply,
          audioBase64: res.audioBase64,
          forwardedToAdmin: res.forwardedToAdmin,
          sources: res.sources,
          chatId: res.chatId,
          videoProject: res.videoProject,
          createdAt: new Date().toISOString(),
        },
      ]);
      setLoading(false);
      if (voiceReplyEnabled) {
        if (res.audioBase64) {
          playBase64Wav(aiMsgId, res.audioBase64);
        } else {
          void speakTextAsync(aiMsgId, res.reply);
        }
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "";
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: "model",
          text: cleanAiErrorText(rawMsg),
          isError: true,
          retryPayload: clean,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const sendVoiceAudioBlob = async (blob: Blob, explicitMime?: string) => {
    if (loading) return;
    setVoiceError(null);
    setLoading(true);

    try {
      const dataUrl = await blobToDataUrl(blob);
      const mimeType = explicitMime || blob.type || "audio/webm";
      const validHistory = messages
        .filter((m) => !m.isError)
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      const attemptVoice = () =>
        safeFetchJson<{
          transcript: string;
          reply: string;
          audioBase64?: string;
          forwardedToAdmin?: boolean;
          userMsgId?: string;
          modelMsgId?: string;
          chatId?: string;
          videoProject?: MediaStudioProject;
        }>(
          "/api/ai/assistant-voice",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64: dataUrl,
              mimeType,
              mode: supportMode,
              speakReply: false,
              history: validHistory,
            }),
          },
          authToken
        );

      let res;
      try {
        res = await attemptVoice();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : "";
        if (isTransientAiError(msg)) {
          await new Promise((r) => window.setTimeout(r, 700));
          res = await attemptVoice();
        } else {
          throw firstErr;
        }
      }

      const userMsgId = res.userMsgId || `uv_${Date.now()}`;
      const aiMsgId = res.modelMsgId || `mv_${Date.now() + 1}`;
      setMessages((prev) => [
        ...prev.filter((m) => !m.isError),
        {
          id: userMsgId,
          role: "user",
          text: `Voice: ${res.transcript}`,
          createdAt: new Date().toISOString(),
        },
        {
          id: aiMsgId,
          role: "model",
          text: res.reply,
          audioBase64: res.audioBase64,
          forwardedToAdmin: res.forwardedToAdmin,
          chatId: res.chatId,
          videoProject: res.videoProject,
          createdAt: new Date().toISOString(),
        },
      ]);
      setLoading(false);
      if (voiceReplyEnabled) {
        if (res.audioBase64) {
          playBase64Wav(aiMsgId, res.audioBase64);
        } else {
          void speakTextAsync(aiMsgId, res.reply);
        }
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "";
      setVoiceError(cleanAiErrorText(rawMsg));
    } finally {
      setLoading(false);
    }
  };

  const startVoiceRecording = async () => {
    if (loading || recording) return;
    setVoiceError(null);
    stopAudioPlayback();

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError(
        "Microphone recording is unavailable in this browser. Attach an audio file or open in a full tab."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferredMime = pickSupportedRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      cancelRecordingRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const cancelled = cancelRecordingRef.current;
        const mime = recorder.mimeType || preferredMime || "audio/webm";
        const recordedBlob = new Blob(chunksRef.current, { type: mime });
        cleanupRecorder();
        if (!cancelled && recordedBlob.size > 0) {
          void sendVoiceAudioBlob(recordedBlob, mime);
        }
      };

      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      cleanupRecorder();
      const name = err instanceof DOMException ? err.name : "";
      const inIframe = typeof window !== "undefined" && window.self !== window.top;
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setVoiceError("No microphone found on this device. Attach an audio file instead.");
      } else if (inIframe) {
        setVoiceError(
          "Preview frame mein Mic blocked hai — 'Open Full Tab' kholein ya 'Record via Device Mic' use karein."
        );
      } else {
        setVoiceError(
          "Microphone access denied. Allow mic permission in browser settings or attach an audio file."
        );
      }
    }
  };

  const stopAndSendRecording = () => {
    if (!recorderRef.current) return;
    cancelRecordingRef.current = false;
    if (recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    if (!recorderRef.current) {
      cleanupRecorder();
      return;
    }
    cancelRecordingRef.current = true;
    if (recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupRecorder();
    }
  };

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void sendVoiceAudioBlob(file, file.type || "audio/mp3");
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Asad AI Urdu Voice and Text Assistant"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="flex h-[92dvh] max-h-[100dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl sm:h-[640px] sm:rounded-2xl">
        {/* Header */}
        <div
          style={{
            background: "var(--brand-header-gradient, linear-gradient(135deg, var(--brand-deep), var(--brand-primary)))",
          }}
          className="flex items-center justify-between px-5 py-4 text-white"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <Bot className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display truncate text-base font-bold leading-tight">
                Asad AI · Urdu Voice & Text
              </h3>
              <p className="truncate text-[11px] text-white/85">
                {adminOnline
                  ? `Admin Online · Khud Jawab Denge (${appName})`
                  : "Admin Offline · Instant Urdu AI Support Active"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={escalating || loading}
              onClick={() => void handleEscalateToAdmin()}
              title="Send your message directly to Admin AI with your full User ID"
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-white/20 px-2.5 text-[11px] font-bold text-white hover:bg-white/30 disabled:opacity-60"
            >
              <LifeBuoy className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{escalating ? "Sending..." : "Send to Admin AI"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !voiceReplyEnabled;
                setVoiceReplyEnabled(next);
                if (!next) stopAudioPlayback();
              }}
              title={voiceReplyEnabled ? "Mute auto voice replies" : "Enable voice replies"}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                voiceReplyEnabled
                  ? "bg-white/20 text-white"
                  : "bg-black/25 text-white/75 hover:bg-white/15"
              }`}
            >
              {voiceReplyEnabled ? (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Voice ON</span>
                </>
              ) : (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Voice OFF</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen((v) => !v)}
              title="Delete AI Chat History"
              aria-label="Delete AI Chat History"
              className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white"
              aria-label="Close AI Assistant"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {confirmClearOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
            <span className="font-semibold">Clear AI chat? Saved/kept messages stay safe if chosen.</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleClearChatHistory(true)}
                className="rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-800"
              >
                Clear (Keep Saved)
              </button>
              <button
                type="button"
                onClick={() => void handleClearChatHistory(false)}
                className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
              >
                Delete All
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {supportBannerActive && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--brand-border)] bg-[var(--brand-soft)] px-4 py-2 text-xs text-[var(--brand-soft-text)]">
            <span className="font-semibold">
              Support Mode: Apna masla likh kar &ldquo;Send to Admin AI&rdquo; dabayein — aapki User ID ke sath seedha Admin ke AI Chatbot ko jayega.
            </span>
            <button
              type="button"
              disabled={escalating}
              onClick={() => void handleEscalateToAdmin()}
              className="rounded-lg bg-[var(--brand-primary)] px-3 py-1 text-[11px] font-bold text-white hover:opacity-90"
            >
              {escalating ? "Sending..." : "Send Now with My ID"}
            </button>
          </div>
        )}

        {/* Mode Switcher + Starter Prompts */}
        <div className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-4 py-2.5 space-y-2">
          {adminOnline && (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                Admin Online ({appName}):
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setSupportMode("auto")}
                  style={
                    supportMode === "auto"
                      ? { backgroundColor: "var(--brand-primary)", color: "#fff" }
                      : undefined
                  }
                  className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    supportMode === "auto"
                      ? ""
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Admin AI Handoff
                </button>
                <button
                  type="button"
                  onClick={() => setSupportMode("creator_tips")}
                  style={
                    supportMode === "creator_tips"
                      ? { backgroundColor: "var(--brand-primary)", color: "#fff" }
                      : undefined
                  }
                  className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                    supportMode === "creator_tips"
                      ? ""
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Creator AI Tips
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-2 overflow-x-auto pb-0.5">
            {STARTER_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendQuestion(q)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
              >
                <Sparkles className="h-3 w-3 text-[var(--brand-primary)]" />
                {q.slice(0, 38)}...
              </button>
            ))}
          </div>
        </div>

        {/* Messages */}
        <div
          style={{
            backgroundColor: "var(--brand-canvas)",
            backgroundImage: "var(--brand-wall-image, none), var(--brand-wall-gradient)",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
          className="flex-1 space-y-3 overflow-y-auto p-4"
        >
          {messages.map((m) => {
            const isUser = m.role === "user";
            const isPlaying = playingMsgId === m.id;
            const isLoadingTts = ttsLoadingId === m.id;
            const canSaveOrDelete = m.id !== "welcome" && !m.isError;
            return (
              <div
                key={m.id}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div
                  style={
                    isUser
                      ? { backgroundImage: "var(--brand-gradient)" }
                      : undefined
                  }
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                    isUser
                      ? "rounded-br-sm text-white"
                      : "rounded-bl-sm border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 text-slate-800 dark:text-slate-100"
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>

                  {!isUser && m.sources && m.sources.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-200 dark:border-slate-700 pt-2">
                      {m.sources.map((src, i) => (
                        <a
                          key={`${src.uri}_${i}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-[var(--brand-primary)] hover:underline"
                        >
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          <span className="max-w-[160px] truncate">{src.title || src.uri}</span>
                        </a>
                      ))}
                    </div>
                  )}

                  {!isUser && m.isError && m.retryPayload && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void sendQuestion(m.retryPayload!)}
                      style={{ backgroundColor: "var(--brand-primary)" }}
                      className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white hover:opacity-95 disabled:opacity-60"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </button>
                  )}

                  {!isUser && m.forwardedToAdmin && m.chatId && onOpenChatId && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenChatId(m.chatId!);
                        onClose();
                      }}
                      style={{
                        backgroundColor: "var(--brand-soft)",
                        color: "var(--brand-soft-text)",
                      }}
                      className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold hover:opacity-90"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Open Admin Live Chat</span>
                    </button>
                  )}

                  {!isUser && m.videoProject && (
                    <div className="mt-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/90 dark:bg-indigo-950/60 p-3 text-xs space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                            <Film className="h-3 w-3 shrink-0" />
                            <span>
                              Studio Video Ready ·{" "}
                              {m.videoProject.videoFormat === "long" ? "Long Video" : "Short Video"} ·{" "}
                              {m.videoProject.language || "Urdu"}
                            </span>
                          </span>
                          <p className="mt-0.5 font-bold text-slate-900 dark:text-white truncate">
                            {m.videoProject.title}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            {m.videoProject.scenes?.length || 0} scenes, voiceover &amp; visuals generated
                          </p>
                        </div>
                      </div>
                      {onOpenMediaProject && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenMediaProject(m.videoProject!);
                            onClose();
                          }}
                          style={{ backgroundColor: "var(--brand-primary)" }}
                          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white hover:opacity-95"
                        >
                          <Film className="h-3.5 w-3.5 shrink-0" />
                          <span>Open &amp; Render Video in Studio</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div
                    className={`mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px] ${
                      isUser ? "text-white/80" : "text-slate-400"
                    }`}
                  >
                    <span>
                      {new Date(m.createdAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {m.saved ? " · Saved" : ""}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {canSaveOrDelete && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleToggleSaveMessage(m)}
                            title={m.saved ? "Remove from Saved" : "Save / Keep message"}
                            className={`inline-flex items-center gap-1 font-medium ${
                              isUser
                                ? "text-white/90 hover:text-white"
                                : m.saved
                                ? "text-amber-600 font-bold"
                                : "hover:text-[var(--brand-primary)]"
                            }`}
                          >
                            <Bookmark className={`h-3 w-3 ${m.saved ? "fill-current" : ""}`} />
                            <span>{m.saved ? "Saved" : "Save"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSingleMessage(m.id)}
                            title="Delete message"
                            className={`inline-flex items-center gap-1 font-medium ${
                              isUser ? "text-white/85 hover:text-white" : "hover:text-rose-600"
                            }`}
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </>
                      )}
                      {!isUser && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleTogglePlayMessage(m)}
                            disabled={isLoadingTts}
                            className="inline-flex items-center gap-1 font-medium text-[var(--brand-primary)] hover:opacity-80 disabled:opacity-60"
                          >
                            {isLoadingTts ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : isPlaying ? (
                              <Square className="h-3 w-3 fill-current" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                            <span>{isPlaying ? "Stop" : "Listen"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopy(m.id, m.text)}
                            className="inline-flex items-center gap-1 font-medium hover:text-[var(--brand-primary)]"
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="h-3 w-3 text-[var(--brand-primary)]" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {loading && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--brand-primary)]" />
                <span>
                  {adminOnline && supportMode === "auto"
                    ? "Admin ko paigham bheja ja raha hai..."
                    : "Asad AI sun aur likh raha hai..."}
                </span>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Voice error banner */}
        {voiceError && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
            <span>{voiceError}</span>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-800 hover:bg-slate-100">
                <Mic className="h-3 w-3" />
                <span>Record via Device Mic</span>
                <input
                  type="file"
                  accept="audio/*"
                  capture
                  className="sr-only"
                  onChange={handleAudioFileUpload}
                />
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 font-semibold text-slate-800 border border-slate-300 hover:bg-slate-100"
              >
                <Paperclip className="h-3 w-3" />
                <span>Attach Audio</span>
              </button>
              {typeof window !== "undefined" && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-800 hover:bg-slate-100"
                >
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  <span>Open Full Tab</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setVoiceError(null)}
                aria-label="Dismiss voice error"
                className="rounded p-0.5 hover:bg-red-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Input / Voice Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="sr-only"
            onChange={handleAudioFileUpload}
          />

          {recording ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2">
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" />
                <span className="text-xs font-semibold text-red-900">
                  Bol kar sawal poochein... ({formatTimer(recordSeconds)})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancelRecording}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={stopAndSendRecording}
                  style={{ backgroundColor: "var(--brand-primary)" }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold text-white hover:opacity-95"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Send Voice</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={startVoiceRecording}
                disabled={loading}
                title="Speak to Asad AI (Bol kar sawal poochein)"
                aria-label="Speak to Asad AI"
                style={{
                  backgroundColor: "var(--brand-soft)",
                  color: "var(--brand-soft-text)",
                }}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:opacity-90 disabled:opacity-50"
              >
                <Mic className="h-4 w-4" />
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  adminOnline && supportMode === "auto"
                    ? "Admin ko paigham bhejein ya Creator AI Tips chunein..."
                    : "Likh kar ya Mic se bol kar sawal poochein..."
                }
                className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-[var(--brand-primary)]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                style={{ backgroundColor: "var(--brand-primary)" }}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          )}
          <p className="mt-1.5 text-center text-[10px] text-slate-400">
            Made by Asad Kharal · All Rights Reserved 2026
          </p>
        </form>
      </div>
    </div>
  );
};
