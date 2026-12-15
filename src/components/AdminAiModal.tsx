import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Film,
  Loader2,
  MessageSquareText,
  Mic,
  Paperclip,
  Radio,
  RefreshCw,
  Rocket,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  TerminalSquare,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import {
  AiChatMessage,
  AppUpdatePost,
  AuthUser,
  MediaStudioProject,
  NichePost,
  PlatformConfig,
  UserAiInquiry,
} from "../types";
import { safeFetchJson } from "../utils/apiClient";
import {
  APP_ANIMATION_THEMES,
  APP_COLOR_THEMES,
  APP_FONT_PRESETS,
  APP_WALLPAPER_PRESETS,
  DEFAULT_ANIMATION_THEME_ID,
  DEFAULT_FONT_ID,
  DEFAULT_THEME_ID,
  DEFAULT_WALLPAPER_ID,
  applyAnimationThemeToDocument,
  applyFontToDocument,
  applyThemeToDocument,
  resolveActiveTheme,
} from "../utils/themes";

interface AdminAiModalProps {
  open: boolean;
  authToken: string;
  platformConfig: PlatformConfig;
  initialPrompt?: string;
  refreshSignal?: number;
  onClearInitialPrompt?: () => void;
  onPlatformConfigUpdated: (next: PlatformConfig) => void;
  onAppUpdatesUpdated: (next: AppUpdatePost[]) => void;
  onNichesUpdated: (next: NichePost[]) => void;
  onOpenMediaProject?: (project: MediaStudioProject) => void;
  onInquiriesCleared?: () => void;
  onOpenAdminPanel?: () => void;
  onClose: () => void;
}

type AdminModalTab = "ai" | "updater" | "users" | "inquiries";

const ADMIN_QUICK_COMMANDS = [
  "AI Future 2026 par ek ready Short Video khud banao",
  "TikTok aur YouTube Automation par aaj kal kaun se viral niches trending hain? Live research do",
  "Users ke AI Chatbot messages aur inquiries ki report do",
  "Pending users dikhao aur access status check karo",
  "App ka theme Kittens Studio, Botanical Sage ya Cosmic Aurora wallpaper par set kar do",
  "Naya app update publish karo aur sab users ko notify bhejo",
  "TikTok Automation par ek naya high-RPM niche post add karo",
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
    return "Admin AI abhi busy hai — neeche Retry button dabayein.";
  }
  if (isTransientAiError(trimmed)) {
    return "AI server par is waqt load zyada hai. Neeche Retry button dabayein — dobara foran chal jayega.";
  }
  if (trimmed.includes("{") && trimmed.includes("\"error\"")) {
    return "AI request complete nahi ho saki. Neeche Retry button dabayein.";
  }
  return trimmed.replace(/^Command error:\s*/i, "");
}

export const AdminAiModal: React.FC<AdminAiModalProps> = ({
  open,
  authToken,
  platformConfig,
  initialPrompt,
  refreshSignal = 0,
  onClearInitialPrompt,
  onPlatformConfigUpdated,
  onAppUpdatesUpdated,
  onNichesUpdated,
  onOpenMediaProject,
  onInquiriesCleared,
  onOpenAdminPanel,
  onClose,
}) => {
  const buildWelcomeMessage = (): AiChatMessage => ({
    id: "admin_welcome",
    role: "model",
    text: `Ye aapka dedicated SM Admin AI App Controller hai. Koi bhi sawal poochein, viral research karein, AI video banwayein, ya App Updater tab se poori app ko live update karein.`,
    createdAt: new Date().toISOString(),
  });

  const [activeTab, setActiveTab] = useState<AdminModalTab>("ai");
  const [messages, setMessages] = useState<AiChatMessage[]>([buildWelcomeMessage()]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // In-App App Updater tab state
  const [updaterIdea, setUpdaterIdea] = useState("");
  const [updaterAiBusy, setUpdaterAiBusy] = useState(false);
  const [updaterAiReply, setUpdaterAiReply] = useState<string | null>(null);
  const [updaterAppliedChanges, setUpdaterAppliedChanges] = useState<string[]>([]);
  const [updaterBuilderPrompt, setUpdaterBuilderPrompt] = useState<string | null>(null);
  const [updaterVideoProject, setUpdaterVideoProject] = useState<MediaStudioProject | null>(null);
  const [updaterSaveBusy, setUpdaterSaveBusy] = useState(false);
  const [updaterNotice, setUpdaterNotice] = useState<string | null>(null);
  const [updAppName, setUpdAppName] = useState(platformConfig.appName || "SM AUTOMATIONS");
  const [updTagline, setUpdTagline] = useState(platformConfig.appTagline || "");
  const [updWelcomeMsg, setUpdWelcomeMsg] = useState(
    platformConfig.welcomeMessage || "Welcome to the app made by Asad Kharal"
  );
  const [updBannerMsg, setUpdBannerMsg] = useState(platformConfig.bannerMessage || "");
  const [updFeatureTitle, setUpdFeatureTitle] = useState(
    platformConfig.customFeatureBanner?.title || ""
  );
  const [updFeatureBody, setUpdFeatureBody] = useState(
    platformConfig.customFeatureBanner?.body || ""
  );
  const [updFeatureBadge, setUpdFeatureBadge] = useState(
    platformConfig.customFeatureBanner?.badge || ""
  );
  const [updThemeId, setUpdThemeId] = useState(platformConfig.themeId || DEFAULT_THEME_ID);
  const [updWallpaperId, setUpdWallpaperId] = useState(
    platformConfig.wallpaperId || DEFAULT_WALLPAPER_ID
  );
  const [updFontId, setUpdFontId] = useState(platformConfig.fontId || DEFAULT_FONT_ID);
  const [updAnimId, setUpdAnimId] = useState(
    platformConfig.animationThemeId || DEFAULT_ANIMATION_THEME_ID
  );
  const [updNextVersion, setUpdNextVersion] = useState(() => {
    const parts = String(platformConfig.appVersion || "0.1").split(".");
    const major = Number.parseInt(parts[0] || "0", 10) || 0;
    const minor = Number.parseInt(parts[1] || "1", 10) || 1;
    return `${major}.${minor + 1}`;
  });
  const [updReleaseTitle, setUpdReleaseTitle] = useState("");
  const [updReleaseNotes, setUpdReleaseNotes] = useState("");
  const [updForceRequired, setUpdForceRequired] = useState(
    Boolean(platformConfig.forceUpdateRequired)
  );

  // Inquiries & Users Control List state
  const [inquiries, setInquiries] = useState<UserAiInquiry[]>([]);
  const [inquiriesLoading, setInquiriesLoading] = useState(false);
  const [confirmDeleteAllInquiries, setConfirmDeleteAllInquiries] = useState(false);
  const [deletingAllInquiries, setDeletingAllInquiries] = useState(false);
  const [deletingInquiryId, setDeletingInquiryId] = useState<string | null>(null);
  const [usersList, setUsersList] = useState<AuthUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [userFilter, setUserFilter] = useState<"all" | "active" | "left" | "pending" | "suspended">("all");
  const [userActionBusyId, setUserActionBusyId] = useState<string | null>(null);
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<string | null>(null);
  const [userControlNotice, setUserControlNotice] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [continuousVoice, setContinuousVoice] = useState(false);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);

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
  const continuousVoiceRef = useRef(continuousVoice);
  const openRef = useRef(open);

  useEffect(() => {
    continuousVoiceRef.current = continuousVoice;
  }, [continuousVoice]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const loadAdminOverviewUsers = async () => {
    if (!authToken) return;
    setUsersLoading(true);
    try {
      const res = await safeFetchJson<{ users: AuthUser[] }>(
        "/api/admin/overview",
        {},
        authToken
      );
      if (Array.isArray(res.users)) {
        setUsersList(res.users);
      }
    } catch {
      // ignore
    } finally {
      setUsersLoading(false);
    }
  };

  const loadInquiries = async () => {
    if (!authToken) return;
    setInquiriesLoading(true);
    try {
      const res = await safeFetchJson<{ inquiries: UserAiInquiry[] }>(
        "/api/admin/user-ai-inquiries",
        {},
        authToken
      );
      if (Array.isArray(res.inquiries)) {
        setInquiries(res.inquiries);
      }
    } catch {
      // ignore
    } finally {
      setInquiriesLoading(false);
    }
  };

  const handleDeleteAllInquiries = async () => {
    if (!authToken || deletingAllInquiries) return;
    setDeletingAllInquiries(true);
    try {
      await safeFetchJson<{ ok: boolean; inquiries: UserAiInquiry[] }>(
        "/api/admin/user-ai-inquiries",
        { method: "DELETE" },
        authToken
      );
      setInquiries([]);
      setConfirmDeleteAllInquiries(false);
      onInquiriesCleared?.();
    } catch {
      // ignore
    } finally {
      setDeletingAllInquiries(false);
    }
  };

  const handleDeleteSingleInquiry = async (inquiryId: string) => {
    if (!authToken || deletingInquiryId) return;
    setDeletingInquiryId(inquiryId);
    try {
      const res = await safeFetchJson<{ ok: boolean; inquiries: UserAiInquiry[] }>(
        `/api/admin/user-ai-inquiries/${encodeURIComponent(inquiryId)}`,
        { method: "DELETE" },
        authToken
      );
      const next = Array.isArray(res.inquiries)
        ? res.inquiries
        : inquiries.filter((i) => i.id !== inquiryId);
      setInquiries(next);
      if (next.length === 0) {
        onInquiriesCleared?.();
      }
    } catch {
      // ignore
    } finally {
      setDeletingInquiryId(null);
    }
  };

  useEffect(() => {
    if (open && authToken) {
      safeFetchJson<{ messages: AiChatMessage[] }>(
        "/api/ai/history?botType=admin",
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

      void loadInquiries();
      void loadAdminOverviewUsers();
    }
  }, [open, authToken, refreshSignal]);

  useEffect(() => {
    if (open && initialPrompt) {
      setActiveTab("ai");
      setInput(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt, onClearInitialPrompt, open]);

  useEffect(() => {
    setUpdAppName(platformConfig.appName || "SM AUTOMATIONS");
    setUpdTagline(platformConfig.appTagline || "");
    setUpdWelcomeMsg(platformConfig.welcomeMessage || "Welcome to the app made by Asad Kharal");
    setUpdBannerMsg(platformConfig.bannerMessage || "");
    setUpdFeatureTitle(platformConfig.customFeatureBanner?.title || "");
    setUpdFeatureBody(platformConfig.customFeatureBanner?.body || "");
    setUpdFeatureBadge(platformConfig.customFeatureBanner?.badge || "");
    setUpdThemeId(platformConfig.themeId || DEFAULT_THEME_ID);
    setUpdWallpaperId(platformConfig.wallpaperId || DEFAULT_WALLPAPER_ID);
    setUpdFontId(platformConfig.fontId || DEFAULT_FONT_ID);
    setUpdAnimId(platformConfig.animationThemeId || DEFAULT_ANIMATION_THEME_ID);
    setUpdForceRequired(Boolean(platformConfig.forceUpdateRequired));
    const parts = String(platformConfig.appVersion || "0.1").split(".");
    const major = Number.parseInt(parts[0] || "0", 10) || 0;
    const minor = Number.parseInt(parts[1] || "1", 10) || 1;
    setUpdNextVersion(`${major}.${minor + 1}`);
  }, [platformConfig]);

  useEffect(() => {
    if (open && activeTab === "ai") {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open, activeTab]);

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
      setContinuousVoice(false);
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

  const memberUsers = useMemo(
    () => usersList.filter((u) => u.role !== "admin"),
    [usersList]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return memberUsers
      .filter((u) => (userFilter === "all" ? true : u.status === userFilter))
      .filter((u) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.username || "").toLowerCase().includes(q) ||
          (u.phone || "").toLowerCase().includes(q) ||
          (u.personalInviteCode || "").toLowerCase().includes(q)
        );
      });
  }, [memberUsers, userFilter, userSearch]);

  const pendingInquiryCount = useMemo(
    () => inquiries.filter((i) => i.status === "pending").length || inquiries.length,
    [inquiries]
  );

  if (!open) return null;

  const scheduleNextContinuousListen = () => {
    if (continuousVoiceRef.current && openRef.current) {
      window.setTimeout(() => {
        if (continuousVoiceRef.current && openRef.current) {
          void startVoiceRecording();
        }
      }, 380);
    }
  };

  const playBase64Wav = (msgId: string, base64Wav: string, allowAutoLoop = false) => {
    stopAudioPlayback();
    try {
      const audio = new Audio(`data:audio/wav;base64,${base64Wav}`);
      audioPlayerRef.current = audio;
      setPlayingMsgId(msgId);
      audio.onended = () => {
        setPlayingMsgId((curr) => (curr === msgId ? null : curr));
        audioPlayerRef.current = null;
        if (allowAutoLoop) scheduleNextContinuousListen();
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

  const speakWithBrowserFallback = (msgId: string, rawText: string, allowAutoLoop = false) => {
    try {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setPlayingMsgId(null);
        return false;
      }
      const cleanText = rawText
        .replace(/[*_`#>]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 750);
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
        if (allowAutoLoop) scheduleNextContinuousListen();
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

  const speakTextAsync = async (
    msgId: string,
    text: string,
    showErrorOnFail = false,
    allowAutoLoop = false
  ) => {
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
        playBase64Wav(msgId, res.audioBase64, allowAutoLoop);
        return;
      }
      throw new Error("Empty audio");
    } catch (err) {
      const spoke = speakWithBrowserFallback(msgId, cleanText, allowAutoLoop);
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
      playBase64Wav(msg.id, msg.audioBase64, false);
      return;
    }
    setVoiceError(null);
    await speakTextAsync(msg.id, msg.text, true, false);
  };

  const handleToggleSaveMessage = async (msg: AiChatMessage) => {
    if (msg.id === "admin_welcome" || msg.isError) return;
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
          body: JSON.stringify({ botType: "admin", saved: nextSaved }),
        },
        authToken
      );
    } catch {
      // ignore
    }
  };

  const handleDeleteSingleMessage = async (msgId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    if (msgId === "admin_welcome") return;
    try {
      await safeFetchJson(
        `/api/ai/history/${encodeURIComponent(msgId)}?botType=admin`,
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
        `/api/ai/history?botType=admin&keepSaved=${keepSaved ? "true" : "false"}`,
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

  const handleUserStatusChange = async (
    targetUser: AuthUser,
    status: "active" | "left" | "suspended",
    durationUnit: "months" | "unlimited" = "months"
  ) => {
    setUserActionBusyId(targetUser.id);
    setUserControlNotice(null);
    try {
      const body =
        status === "active"
          ? { status, durationUnit, durationValue: durationUnit === "months" ? 1 : undefined }
          : { status };
      const res = await safeFetchJson<{ user: AuthUser }>(
        `/api/admin/users/${targetUser.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        authToken
      );
      if (res.user) {
        setUsersList((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
        setUserControlNotice(`${res.user.name} (${res.user.id}) is now ${res.user.status}.`);
      }
    } catch (err) {
      setUserControlNotice(err instanceof Error ? err.message : "Could not update user.");
    } finally {
      setUserActionBusyId(null);
    }
  };

  const handleRemoveUser = async (targetUser: AuthUser) => {
    setUserActionBusyId(targetUser.id);
    setConfirmRemoveUserId(null);
    try {
      await safeFetchJson(
        `/api/admin/users/${targetUser.id}`,
        { method: "DELETE" },
        authToken
      );
      setUsersList((prev) => prev.filter((u) => u.id !== targetUser.id));
      setUserControlNotice(`Removed ${targetUser.name} (${targetUser.id}).`);
    } catch (err) {
      setUserControlNotice(err instanceof Error ? err.message : "Could not remove user.");
    } finally {
      setUserActionBusyId(null);
    }
  };

  const applyBackendUpdates = (res: {
    platformConfig?: PlatformConfig;
    appUpdates?: AppUpdatePost[];
    niches?: NichePost[];
  }) => {
    if (res.platformConfig) onPlatformConfigUpdated(res.platformConfig);
    if (Array.isArray(res.appUpdates)) onAppUpdatesUpdated(res.appUpdates);
    if (Array.isArray(res.niches)) onNichesUpdated(res.niches);
  };

  const handleRunAiAppUpdater = async (e: React.FormEvent) => {
    e.preventDefault();
    const idea = updaterIdea.trim();
    if (!idea || updaterAiBusy) return;
    setUpdaterAiBusy(true);
    setUpdaterNotice(null);
    setUpdaterAiReply(null);
    setUpdaterAppliedChanges([]);
    setUpdaterBuilderPrompt(null);
    setUpdaterVideoProject(null);
    try {
      const res = await safeFetchJson<{
        ok: boolean;
        reply: string;
        appliedUpdates?: string[];
        builderPrompt?: string;
        videoProject?: MediaStudioProject;
        platformConfig?: PlatformConfig;
        appUpdates?: AppUpdatePost[];
      }>(
        "/api/admin/app-updater",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "ai", idea }),
        },
        authToken
      );
      applyBackendUpdates(res);
      setUpdaterAiReply(res.reply);
      setUpdaterAppliedChanges(res.appliedUpdates || []);
      if (res.builderPrompt) setUpdaterBuilderPrompt(res.builderPrompt);
      if (res.videoProject) setUpdaterVideoProject(res.videoProject);
      setUpdaterIdea("");
    } catch (err) {
      setUpdaterNotice(err instanceof Error ? err.message : "Could not run AI App Updater.");
    } finally {
      setUpdaterAiBusy(false);
    }
  };

  const handleSaveLiveAppUpdater = async (e: React.FormEvent) => {
    e.preventDefault();
    if (updaterSaveBusy) return;
    setUpdaterSaveBusy(true);
    setUpdaterNotice(null);
    try {
      const featureBannerPayload =
        updFeatureTitle.trim() && updFeatureBody.trim()
          ? {
              title: updFeatureTitle.trim(),
              body: updFeatureBody.trim(),
              ...(updFeatureBadge.trim() ? { badge: updFeatureBadge.trim() } : {}),
            }
          : null;
      const res = await safeFetchJson<{
        ok: boolean;
        appliedUpdates?: string[];
        platformConfig?: PlatformConfig;
        appUpdates?: AppUpdatePost[];
      }>(
        "/api/admin/app-updater",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "apply",
            publishRelease: true,
            appName: updAppName.trim(),
            appTagline: updTagline.trim(),
            welcomeMessage: updWelcomeMsg.trim() || "Welcome to the app made by Asad Kharal",
            bannerMessage: updBannerMsg.trim(),
            customFeatureBanner: featureBannerPayload,
            themeId: updThemeId,
            wallpaperId: updWallpaperId,
            fontId: updFontId,
            animationThemeId: updAnimId,
            version: updNextVersion.trim(),
            releaseTitle: updReleaseTitle.trim(),
            releaseNotes: updReleaseNotes.trim(),
            forceUpdateRequired: updForceRequired,
          }),
        },
        authToken
      );
      applyBackendUpdates(res);
      setUpdReleaseTitle("");
      setUpdReleaseNotes("");
      setUpdaterNotice(
        `Live update published! ${(res.appliedUpdates || []).join(" · ")}`
      );
    } catch (err) {
      setUpdaterNotice(err instanceof Error ? err.message : "Failed to publish live update.");
    } finally {
      setUpdaterSaveBusy(false);
    }
  };

  const sendCommand = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || loading) return;
    setVoiceError(null);
    setActiveTab("ai");

    const tempUserId = `adm_u_${Date.now()}`;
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

    const attemptRequest = () =>
      safeFetchJson<{
        reply: string;
        audioBase64?: string;
        executedActions?: string[];
        builderPrompt?: string;
        videoProject?: MediaStudioProject;
        userMsgId?: string;
        modelMsgId?: string;
        platformConfig?: PlatformConfig;
        appUpdates?: AppUpdatePost[];
        niches?: NichePost[];
      }>(
        "/api/admin/ai-control",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            command: clean,
            speakReply: false,
            history: validHistory,
          }),
        },
        authToken
      );

    try {
      let res;
      try {
        res = await attemptRequest();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : "";
        if (isTransientAiError(msg)) {
          await new Promise((r) => window.setTimeout(r, 700));
          res = await attemptRequest();
        } else {
          throw firstErr;
        }
      }

      applyBackendUpdates(res);
      void loadAdminOverviewUsers();
      void loadInquiries();

      const aiMsgId = res.modelMsgId || `adm_m_${Date.now()}`;
      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === tempUserId && res.userMsgId ? { ...m, id: res.userMsgId } : m
        ),
        {
          id: aiMsgId,
          role: "model",
          text: res.reply,
          audioBase64: res.audioBase64,
          executedActions: res.executedActions,
          builderPrompt: res.builderPrompt,
          videoProject: res.videoProject,
          createdAt: new Date().toISOString(),
        },
      ]);
      setLoading(false);
      if (voiceReplyEnabled) {
        if (res.audioBase64) {
          playBase64Wav(aiMsgId, res.audioBase64, continuousVoiceRef.current);
        } else {
          void speakTextAsync(aiMsgId, res.reply, false, continuousVoiceRef.current);
        }
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "";
      setMessages((prev) => [
        ...prev,
        {
          id: `adm_err_${Date.now()}`,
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
          executedActions?: string[];
          builderPrompt?: string;
          videoProject?: MediaStudioProject;
          userMsgId?: string;
          modelMsgId?: string;
          platformConfig?: PlatformConfig;
          appUpdates?: AppUpdatePost[];
          niches?: NichePost[];
        }>(
          "/api/admin/ai-control-voice",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64: dataUrl,
              mimeType,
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

      applyBackendUpdates(res);
      void loadAdminOverviewUsers();
      void loadInquiries();

      const userMsgId = res.userMsgId || `adm_uv_${Date.now()}`;
      const aiMsgId = res.modelMsgId || `adm_mv_${Date.now() + 1}`;
      setMessages((prev) => [
        ...prev.filter((m) => !m.isError),
        {
          id: userMsgId,
          role: "user",
          text: `Voice Command: ${res.transcript}`,
          createdAt: new Date().toISOString(),
        },
        {
          id: aiMsgId,
          role: "model",
          text: res.reply,
          audioBase64: res.audioBase64,
          executedActions: res.executedActions,
          builderPrompt: res.builderPrompt,
          videoProject: res.videoProject,
          createdAt: new Date().toISOString(),
        },
      ]);
      setLoading(false);
      if (voiceReplyEnabled) {
        if (res.audioBase64) {
          playBase64Wav(aiMsgId, res.audioBase64, continuousVoiceRef.current);
        } else {
          void speakTextAsync(aiMsgId, res.reply, false, continuousVoiceRef.current);
        }
      } else if (continuousVoiceRef.current) {
        scheduleNextContinuousListen();
      }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "";
      setVoiceError(cleanAiErrorText(rawMsg));
    } finally {
      setLoading(false);
    }
  };

  async function startVoiceRecording() {
    if (loading || recording) return;
    setVoiceError(null);
    stopAudioPlayback();

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Direct mic recording unavailable here. Use Record Voice Clip or Open Full Tab.");
      setContinuousVoice(false);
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
      setContinuousVoice(false);
      const name = err instanceof DOMException ? err.name : "";
      const inIframe = typeof window !== "undefined" && window.self !== window.top;
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setVoiceError("No microphone found on device. Attach an audio file instead.");
      } else if (inIframe) {
        setVoiceError(
          "Preview frame mein Mic blocked hai — 'Open Full Tab' kholein ya 'Record Voice Clip' use karein."
        );
      } else {
        setVoiceError(
          "Microphone permission denied. Allow mic in browser settings or attach an audio file."
        );
      }
    }
  }

  const stopAndSendRecording = () => {
    if (!recorderRef.current) return;
    cancelRecordingRef.current = false;
    if (recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const cancelRecording = () => {
    setContinuousVoice(false);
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

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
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
      aria-label="SM Admin AI App and Users Controller"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="flex h-[92dvh] max-h-[100dvh] w-full max-w-full sm:max-w-3xl flex-col overflow-hidden overflow-x-hidden rounded-t-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl sm:h-[720px] sm:rounded-2xl">
        {/* Executive Admin Header */}
        <div
          style={{
            background:
              "var(--brand-header-gradient, linear-gradient(135deg, var(--brand-deep), var(--brand-primary)))",
          }}
          className="flex items-center justify-between gap-2 px-5 py-3.5 text-white"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display truncate text-base font-bold leading-tight">
                SM Admin AI · App &amp; Users Controller
              </h3>
              <p className="truncate text-[11px] text-white/85">
                {platformConfig.appName} v{platformConfig.appVersion} · Users Control, Live Viral Research &amp; User AI Bridge
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenAdminPanel && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdminPanel();
                }}
                className="hidden md:inline-flex h-8 items-center gap-1 rounded-lg bg-white/15 px-2.5 text-[11px] font-semibold text-white hover:bg-white/25"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Admin Panel</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const next = !continuousVoice;
                setContinuousVoice(next);
                if (next) {
                  setVoiceReplyEnabled(true);
                  if (!recording && !loading) {
                    void startVoiceRecording();
                  }
                }
              }}
              title="Auto-Listen Hands-Free Voice Loop"
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors ${
                continuousVoice
                  ? "bg-emerald-500 text-white shadow-xs"
                  : "bg-black/25 text-white/80 hover:bg-white/15"
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${continuousVoice ? "animate-pulse" : ""}`} />
              <span className="hidden sm:inline">
                {continuousVoice ? "Auto-Listen ON" : "Auto-Listen"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !voiceReplyEnabled;
                setVoiceReplyEnabled(next);
                if (!next) {
                  stopAudioPlayback();
                  setContinuousVoice(false);
                }
              }}
              className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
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
              title="Delete Admin AI Chat"
              aria-label="Delete Admin AI Chat"
              className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-white/85 hover:bg-white/15 hover:text-white"
              aria-label="Close Admin AI"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* 4 Modal Switcher Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 px-3 sm:px-4 py-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("ai")}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              activeTab === "ai"
                ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Bot className="h-3.5 w-3.5 shrink-0" />
            <span>AI Controller</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("updater")}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              activeTab === "updater"
                ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Wand2 className="h-3.5 w-3.5 shrink-0" />
            <span>App Updater</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("users");
              void loadAdminOverviewUsers();
            }}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              activeTab === "users"
                ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>Users Control List ({memberUsers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("inquiries");
              void loadInquiries();
            }}
            className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              activeTab === "inquiries"
                ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
            <span>User AI Inquiries</span>
            {pendingInquiryCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                {pendingInquiryCount}
              </span>
            )}
          </button>
        </div>

        {confirmClearOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
            <span className="font-semibold">
              Clear Admin AI chat? Saved/kept messages can be preserved.
            </span>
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

        {/* TAB 1: AI Controller */}
        {activeTab === "ai" && (
          <>
            {/* Quick Admin Command Chips */}
            <div className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-4 py-2">
              <div className="flex gap-2 overflow-x-auto pb-0.5">
                {pendingInquiryCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab("inquiries")}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-100/90 dark:bg-amber-950/80 px-3 py-1.5 text-[11px] font-bold text-amber-950 dark:text-amber-200 hover:bg-amber-200/90 shadow-xs"
                  >
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                    </span>
                    <span>{pendingInquiryCount} User AI Messages</span>
                  </button>
                )}
                {ADMIN_QUICK_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => sendCommand(cmd)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                  >
                    <Sparkles className="h-3 w-3 text-[var(--brand-primary)]" />
                    <span>{cmd.slice(0, 42)}...</span>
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
                const canSaveOrDelete = m.id !== "admin_welcome" && !m.isError;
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
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm shadow-xs ${
                        isUser
                          ? "rounded-br-sm text-white"
                          : "rounded-bl-sm border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-800/95 text-slate-800 dark:text-slate-100"
                      }`}
                    >
                      <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>

                      {!isUser && m.isError && m.retryPayload && (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void sendCommand(m.retryPayload!)}
                          style={{ backgroundColor: "var(--brand-primary)" }}
                          className="mt-2.5 inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white hover:opacity-95 disabled:opacity-60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Retry Command</span>
                        </button>
                      )}

                      {!isUser && m.executedActions && m.executedActions.length > 0 && (
                        <div className="mt-2.5 space-y-1 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/50 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                          <p className="font-bold flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Live App Updates Applied</span>
                          </p>
                          <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                            {m.executedActions.map((act, idx) => (
                              <li key={idx}>{act}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {!isUser && m.videoProject && (
                        <div className="mt-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/90 dark:bg-indigo-950/60 p-3 text-xs space-y-2">
                          <div>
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
                              {m.videoProject.scenes?.length || 0} scenes &amp; voiceover generated
                            </p>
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

                      {!isUser && m.builderPrompt && (
                        <div className="mt-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/90 p-3 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                              <TerminalSquare className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                              <span>AI Studio Builder Prompt</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`bp_${m.id}`, m.builderPrompt!)}
                              style={{ backgroundColor: "var(--brand-primary)" }}
                              className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold text-white hover:opacity-95"
                            >
                              {copiedKey === `bp_${m.id}` ? (
                                <>
                                  <Check className="h-3 w-3" />
                                  <span>Copied!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                            {m.builderPrompt}
                          </pre>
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
                                className="inline-flex items-center gap-1 font-semibold text-[var(--brand-primary)] hover:opacity-80 disabled:opacity-60"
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
                                onClick={() => handleCopy(`msg_${m.id}`, m.text)}
                                className="inline-flex items-center gap-1 font-medium hover:text-[var(--brand-primary)]"
                              >
                                {copiedKey === `msg_${m.id}` ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>Copy</span>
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
                    <span>Admin AI command aur live data process kar raha hai...</span>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {voiceError && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
                <span>{voiceError}</span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-800 hover:bg-slate-100">
                    <Mic className="h-3 w-3" />
                    <span>Record Voice Clip</span>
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
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-800 hover:bg-slate-100"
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
                      <ExternalLink className="h-3 w-3" />
                      <span>Open Full Tab</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setVoiceError(null)}
                    aria-label="Dismiss error"
                    className="rounded p-0.5 hover:bg-red-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendCommand(input);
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
                      {continuousVoice
                        ? `Auto-Listen Active (${formatTimer(recordSeconds)})...`
                        : `Admin Voice Command sun raha hai... (${formatTimer(recordSeconds)})`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={cancelRecording}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Stop</span>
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
                    onClick={() => void startVoiceRecording()}
                    disabled={loading}
                    title="Speak Admin Command"
                    aria-label="Speak Admin Command"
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
                    placeholder="Bol kar ya likh kar viral research, users control, theme ya app command dein..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-[var(--brand-primary)]"
                  />
                  <button
                    type="submit"
                    disabled={loading || !input.trim()}
                    style={{ backgroundColor: "var(--brand-primary)" }}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm hover:opacity-95 disabled:opacity-50"
                    aria-label="Run command"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              )}
            </form>
          </>
        )}

        {/* TAB 2: Dedicated In-App App Updater */}
        {activeTab === "updater" && (
          <div className="flex-1 overflow-y-auto bg-[var(--brand-canvas)] p-4 space-y-4">
            {/* AI Idea App Updater */}
            <form
              onSubmit={handleRunAiAppUpdater}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs"
            >
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    AI App Idea Updater (Live In-App Changes)
                  </h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Jo naya idea aapke zehan mein aaye yahan likhein — AI foran theme, wallpaper, font, animation, welcome greeting, feature card, ya release update khud apply karega.
                  </p>
                </div>
              </div>

              <textarea
                rows={2}
                value={updaterIdea}
                onChange={(e) => setUpdaterIdea(e.target.value)}
                placeholder="e.g., App ka font Playfair kar do, wallpaper Aurora set karo aur sab users ko v0.5 mandatory update bhej do..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-[var(--brand-primary)]"
              />

              <button
                type="submit"
                disabled={updaterAiBusy || !updaterIdea.trim()}
                style={{ backgroundColor: "var(--brand-primary)" }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-bold text-white hover:opacity-95 disabled:opacity-55"
              >
                {updaterAiBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                <span>{updaterAiBusy ? "Applying Update..." : "Apply New Idea with AI"}</span>
              </button>

              {updaterAiReply && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/90 dark:bg-emerald-950/50 p-3 text-xs space-y-2">
                  <p className="whitespace-pre-wrap text-slate-800 dark:text-slate-100">
                    {updaterAiReply}
                  </p>
                  {updaterAppliedChanges.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
                      {updaterAppliedChanges.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  )}
                  {updaterVideoProject && onOpenMediaProject && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenMediaProject(updaterVideoProject);
                        onClose();
                      }}
                      style={{ backgroundColor: "var(--brand-primary)" }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-white"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>Open &amp; Render Video in Studio</span>
                    </button>
                  )}
                  {updaterBuilderPrompt && (
                    <div className="pt-1">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-[11px]">Optional Code Prompt:</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy("upd_bp", updaterBuilderPrompt)}
                          className="text-[11px] font-bold text-[var(--brand-primary)] underline"
                        >
                          {copiedKey === "upd_bp" ? "Copied" : "Copy Prompt"}
                        </button>
                      </div>
                      <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-2 font-mono text-[10px]">
                        {updaterBuilderPrompt}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </form>

            {/* Direct Live App Config & Mandatory Release Push */}
            <form
              onSubmit={handleSaveLiveAppUpdater}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    Live App Updater &amp; Mandatory Release Gate (v{platformConfig.appVersion || "0.1"})
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Branding, 25 Themes, 50 Wallpapers, 20 Fonts, 10 Animations &amp; Version Push sab users ke liye live update karein.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    App Name
                  </label>
                  <input
                    type="text"
                    value={updAppName}
                    onChange={(e) => setUpdAppName(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    Tagline
                  </label>
                  <input
                    type="text"
                    value={updTagline}
                    onChange={(e) => setUpdTagline(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    New User Welcome Greeting
                  </label>
                  <input
                    type="text"
                    value={updWelcomeMsg}
                    onChange={(e) => setUpdWelcomeMsg(e.target.value)}
                    placeholder="Welcome to the app made by Asad Kharal"
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    Announcement Banner
                  </label>
                  <input
                    type="text"
                    value={updBannerMsg}
                    onChange={(e) => setUpdBannerMsg(e.target.value)}
                    placeholder="Live announcement banner text..."
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    Theme ({APP_COLOR_THEMES.length})
                  </label>
                  <select
                    value={updThemeId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setUpdThemeId(id);
                      applyThemeToDocument(resolveActiveTheme(id), updWallpaperId);
                    }}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-slate-900 dark:text-white"
                  >
                    {APP_COLOR_THEMES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.isDark ? "Dark" : "Light"})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    Wallpaper ({APP_WALLPAPER_PRESETS.length})
                  </label>
                  <select
                    value={updWallpaperId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setUpdWallpaperId(id);
                      applyThemeToDocument(resolveActiveTheme(updThemeId), id);
                    }}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-slate-900 dark:text-white"
                  >
                    <option value="none">Default (None)</option>
                    {APP_WALLPAPER_PRESETS.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.category})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    Font ({APP_FONT_PRESETS.length})
                  </label>
                  <select
                    value={updFontId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setUpdFontId(id);
                      applyFontToDocument(id);
                    }}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-slate-900 dark:text-white"
                  >
                    {APP_FONT_PRESETS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.category})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    Animation ({APP_ANIMATION_THEMES.length})
                  </label>
                  <select
                    value={updAnimId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setUpdAnimId(id);
                      applyAnimationThemeToDocument(id);
                    }}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-slate-900 dark:text-white"
                  >
                    {APP_ANIMATION_THEMES.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2 text-xs">
                <p className="font-bold text-slate-800 dark:text-slate-200">
                  Custom Feature Highlight Card (Optional)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={updFeatureTitle}
                    onChange={(e) => setUpdFeatureTitle(e.target.value)}
                    placeholder="Card Title (leave blank to hide)"
                    className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5"
                  />
                  <input
                    type="text"
                    value={updFeatureBadge}
                    onChange={(e) => setUpdFeatureBadge(e.target.value)}
                    placeholder="Badge (e.g. NEW)"
                    className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5"
                  />
                  <input
                    type="text"
                    value={updFeatureBody}
                    onChange={(e) => setUpdFeatureBody(e.target.value)}
                    placeholder="Feature card details..."
                    className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    Next Version
                  </label>
                  <input
                    type="text"
                    value={updNextVersion}
                    onChange={(e) => setUpdNextVersion(e.target.value)}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    Release Title
                  </label>
                  <input
                    type="text"
                    value={updReleaseTitle}
                    onChange={(e) => setUpdReleaseTitle(e.target.value)}
                    placeholder={`${updAppName} v${updNextVersion} Live Update`}
                    className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3"
                  />
                </div>
              </div>

              <textarea
                rows={2}
                value={updReleaseNotes}
                onChange={(e) => setUpdReleaseNotes(e.target.value)}
                placeholder="Release notes for users..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs"
              />

              <label className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 px-3 py-2 text-xs cursor-pointer">
                <div>
                  <span className="font-bold text-amber-950 dark:text-amber-200 block">
                    Mandatory Update Lock Gate
                  </span>
                  <span className="text-[11px] text-amber-800 dark:text-amber-300">
                    When ON, users must click &ldquo;Update App Now&rdquo; before continuing.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={updForceRequired}
                  onChange={(e) => setUpdForceRequired(e.target.checked)}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
              </label>

              {updaterNotice && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                  {updaterNotice}
                </div>
              )}

              <button
                type="submit"
                disabled={updaterSaveBusy}
                style={{ backgroundColor: "var(--brand-primary)" }}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold text-white hover:opacity-95 disabled:opacity-60"
              >
                {updaterSaveBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Rocket className="h-4 w-4" />
                )}
                <span>Save &amp; Push Live Update Now</span>
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: Dedicated Users Control List */}
        {activeTab === "users" && (
          <div className="flex flex-1 flex-col overflow-hidden bg-[var(--brand-canvas)]">
            <div className="border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search by User ID, name, @username, Gmail, phone, or invite code..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--brand-primary)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadAdminOverviewUsers()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${usersLoading ? "animate-spin" : ""}`} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(["all", "active", "left", "pending", "suspended"] as const).map((st) => {
                  const count =
                    st === "all"
                      ? memberUsers.length
                      : memberUsers.filter((u) => u.status === st).length;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setUserFilter(st)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold capitalize border transition ${
                        userFilter === st
                          ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {st} ({count})
                    </button>
                  );
                })}
              </div>

              {userControlNotice && (
                <p className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-900">
                  {userControlNotice}
                </p>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {usersLoading && memberUsers.length === 0 ? (
                <div className="flex items-center gap-2 py-8 text-xs text-slate-500 justify-center">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading users control list...</span>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                  No users matched your filter.
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const busy = userActionBusyId === u.id;
                  const confirmingDelete = confirmRemoveUserId === u.id;
                  return (
                    <div
                      key={u.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-xs space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[10px] font-bold rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-slate-700 dark:text-slate-200">
                              ID: {u.id}
                            </span>
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                              {u.name}
                            </span>
                            {u.username && (
                              <span className="font-mono text-xs text-[var(--brand-primary)]">
                                @{u.username}
                              </span>
                            )}
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                u.status === "active"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : u.status === "left"
                                  ? "bg-amber-100 text-amber-800"
                                  : u.status === "pending"
                                  ? "bg-sky-100 text-sky-800"
                                  : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {u.status}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {!u.email.endsWith("@phone.local") && <span>Gmail: {u.email}</span>}
                            {u.phone && <span>Phone: {u.phone}</span>}
                            {typeof u.age === "number" && <span>Age: {u.age}</span>}
                            {u.gender && <span className="capitalize">Gender: {u.gender}</span>}
                            {u.personalInviteCode && (
                              <span className="font-mono text-[var(--brand-primary)]">
                                Invite: {u.personalInviteCode}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                        {u.status !== "active" && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleUserStatusChange(u, "active", "months")}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <UserCheck className="h-3 w-3" />
                              <span>{u.status === "left" ? "Restore (1 Mo)" : "Approve (1 Mo)"}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleUserStatusChange(u, "active", "unlimited")}
                              className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              Unlimited
                            </button>
                          </>
                        )}
                        {u.status !== "left" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUserStatusChange(u, "left")}
                            className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Mark Left
                          </button>
                        )}
                        {u.status !== "suspended" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleUserStatusChange(u, "suspended")}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            <UserX className="h-3 w-3" />
                            <span>Suspend</span>
                          </button>
                        )}

                        {!confirmingDelete ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmRemoveUserId(u.id)}
                            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Remove</span>
                          </button>
                        ) : (
                          <div className="ml-auto flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveUser(u)}
                              className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white"
                            >
                              Confirm Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveUserId(null)}
                              className="rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 3: User AI Inquiries & Direct Escalations */}
        {activeTab === "inquiries" && (
          <div className="flex flex-1 flex-col overflow-hidden bg-[var(--brand-canvas)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3">
              <div className="min-w-0">
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  User AI Chatbot Escalations &amp; Inquiries ({inquiries.length})
                </h4>
                <p className="text-[11px] text-slate-500">
                  Har user ka sawal unki User ID, Name, @username aur phone ke sath yahan link hota hai.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {inquiries.length > 0 && (
                  <button
                    type="button"
                    disabled={deletingAllInquiries}
                    onClick={() => setConfirmDeleteAllInquiries((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>All Delete</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void loadInquiries()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${inquiriesLoading ? "animate-spin" : ""}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {confirmDeleteAllInquiries && inquiries.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/80 px-4 py-2.5 text-xs text-rose-900 dark:text-rose-100">
                <span className="font-semibold">
                  Kya aap waqai sabhi {inquiries.length} User AI Inquiries delete karna chahte hain?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deletingAllInquiries}
                    onClick={() => void handleDeleteAllInquiries()}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {deletingAllInquiries ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Trash2 className="h-3 w-3" />
                    )}
                    <span>Yes, Delete All</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAllInquiries(false)}
                    className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {inquiriesLoading && inquiries.length === 0 ? (
                <div className="flex items-center gap-2 py-8 text-xs text-slate-500 justify-center">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading User AI inquiries...</span>
                </div>
              ) : inquiries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                  Abhi kisi user ka AI Chatbot message ya escalation nahi aya.
                </div>
              ) : (
                inquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {inq.userId && (
                          <span className="font-mono text-[10px] font-bold rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-slate-700 dark:text-slate-200">
                            ID: {inq.userId}
                          </span>
                        )}
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {inq.userName}
                        </span>
                        {inq.userUsername && (
                          <span className="font-mono text-[11px] text-[var(--brand-primary)]">
                            @{inq.userUsername}
                          </span>
                        )}
                        {inq.escalatedToAdmin && (
                          <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            ESCALATED TO ADMIN AI
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {new Date(inq.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-3 text-[11px] text-slate-500">
                      {!inq.userEmail.endsWith("@phone.local") && <span>{inq.userEmail}</span>}
                      {inq.userPhone && <span>Phone: {inq.userPhone}</span>}
                    </div>

                    <div className="rounded-lg bg-slate-50 dark:bg-slate-800/80 p-2.5 text-xs text-slate-800 dark:text-slate-100">
                      <span className="font-bold text-[var(--brand-primary)]">User Sawal: </span>
                      {inq.question}
                    </div>

                    {inq.aiReply && (
                      <div className="rounded-lg bg-[var(--brand-soft)]/50 p-2.5 text-xs text-slate-700 dark:text-slate-200">
                        <span className="font-bold">AI Jawab: </span>
                        {inq.aiReply}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={deletingInquiryId === inq.id}
                        onClick={() => void handleDeleteSingleInquiry(inq.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-800 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 disabled:opacity-60"
                      >
                        {deletingInquiryId === inq.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        <span>Delete</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab("ai");
                          setInput(
                            `User ${inq.userName} (ID: ${inq.userId || "N/A"}, Email: ${inq.userEmail}) ke is sawal par mujhe mukammal action aur reply suggest karo: "${inq.question}"`
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-primary)] px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-95"
                      >
                        <Bot className="h-3.5 w-3.5" />
                        <span>Handle in Admin AI</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
