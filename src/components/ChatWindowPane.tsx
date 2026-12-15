import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  CornerUpRight,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  LockOpen,
  LogOut,
  Mic,
  MoreHorizontal,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  PinOff,
  Reply,
  Search,
  Send,
  Smile,
  Square,
  Star,
  Timer,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  ChatMessage,
  ChatThread,
  ContactUser,
  MessageType,
  TypingState,
} from "../types";
import { safeFetchJson } from "../utils/apiClient";
import { formatUserIdentity } from "../utils/contactDisplay";
import { AuthMedia } from "./AuthMedia";
import { AuthImageBanner, AvatarView } from "./AvatarView";

interface ChatWindowPaneProps {
  authToken: string;
  currentUserEmail: string;
  currentUserRole: "admin" | "member";
  appName?: string;
  chat: ChatThread | null;
  allChats: ChatThread[];
  messages: ChatMessage[];
  contacts: ContactUser[];
  typingUsers: TypingState[];
  isChatLocked: boolean;
  onRequestToggleLockChat: (chatId: string) => void;
  onBackMobile: () => void;
  onSendMessage: (payload: {
    chatId: string;
    msgType: MessageType;
    text: string;
    mediaUrl?: string;
    mediaName?: string;
    mimeType?: string;
    replyToId?: string;
  }) => void;
  onEditMessage: (messageId: string, text: string) => void;
  onForwardMessage: (messageId: string, targetChatId: string) => void;
  onStarMessage: (messageId: string) => void;
  onPinMessage: (chatId: string, messageId?: string) => void;
  onEmitTyping: (chatId: string, isTyping: boolean) => void;
  onReactMessage: (messageId: string, emoji: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onDeleteMessageForMe: (messageId: string) => void;
  onClearChat: (chatId: string) => void;
  onDeleteChat: (chatId: string, scope: "me" | "everyone") => void;
  onMarkChatRead: (chatId: string) => void;
  onStartCall: (mode: "audio" | "video", peerEmail: string, peerName: string, chatId: string) => void;
  onChatUpdated: (chat: ChatThread) => void;
  onLeftGroup: (chatId: string) => void;
}

const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "🙏", "🔥", "🎉", "👏"];

function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDateDivider(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (isToday) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear()
  ) {
    return "Yesterday";
  }
  return date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

export const ChatWindowPane: React.FC<ChatWindowPaneProps> = ({
  authToken,
  currentUserEmail,
  currentUserRole,
  appName = "SM AUTOMATIONS",
  chat,
  allChats,
  messages,
  contacts,
  typingUsers,
  isChatLocked,
  onRequestToggleLockChat,
  onBackMobile,
  onSendMessage,
  onEditMessage,
  onForwardMessage,
  onStarMessage,
  onPinMessage,
  onEmitTyping,
  onReactMessage,
  onDeleteMessage,
  onDeleteMessageForMe,
  onClearChat,
  onDeleteChat,
  onMarkChatRead,
  onStartCall,
  onChatUpdated,
  onLeftGroup,
}) => {
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showChatInfo, setShowChatInfo] = useState(false);
  const [confirmChatAction, setConfirmChatAction] = useState<
    "clear" | "delete_me" | "delete_everyone" | null
  >(null);
  const [groupBusy, setGroupBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [openMenuMsgId, setOpenMenuMsgId] = useState<string | null>(null);

  // Voice Note recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const chatMessages = useMemo(() => {
    if (!chat) return [];
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (m.chatId !== chat.id) return false;
      if (!q) return true;
      return (
        m.text.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.mediaName || "").toLowerCase().includes(q)
      );
    });
  }, [chat, messages, searchQuery]);

  // Mark messages read when viewing chat
  useEffect(() => {
    if (!chat) return;
    const hasUnread = messages.some(
      (m) =>
        m.chatId === chat.id &&
        m.senderEmail !== currentUserEmail &&
        !m.readBy.includes(currentUserEmail)
    );
    if (hasUnread) {
      onMarkChatRead(chat.id);
    }
  }, [chat, messages, currentUserEmail, onMarkChatRead]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat?.id, chatMessages.length]);

  useEffect(() => {
    setReplyTo(null);
    setEditingMsg(null);
    setForwardingMsg(null);
    setShowEmojiPicker(false);
    setOpenMenuMsgId(null);
    setShowChatInfo(false);
    setConfirmChatAction(null);
    setUploadError(null);
  }, [chat?.id]);

  if (!chat) {
    return (
      <div
        style={{
          backgroundColor: "var(--brand-canvas)",
          backgroundImage: "var(--brand-wall-gradient)",
        }}
        className="flex h-full flex-col items-center justify-center p-8 text-center"
      >
        <div className="max-w-md space-y-3">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-primary)]">
            <Users className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
            {appName}
          </h2>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Select a conversation from the sidebar, join a public room, or lock sensitive chats
            with your private password. Real-time messaging, voice notes, disappearing messages, and
            video calls are ready.
          </p>
        </div>
      </div>
    );
  }

  const otherDirectEmail =
    chat.type === "direct"
      ? chat.participantEmails.find((e) => e !== currentUserEmail) || currentUserEmail
      : null;
  const directContact = otherDirectEmail
    ? contacts.find((c) => c.email === otherDirectEmail)
    : null;

  const safeDirectChatName =
    chat.name && !chat.name.includes("@") && !/^\+?\d{7,}$/.test(chat.name.trim())
      ? chat.name
      : "";
  const displayName =
    chat.type === "direct"
      ? directContact?.name ||
        safeDirectChatName ||
        (directContact?.username ? `@${directContact.username}` : "Member")
      : chat.name;
  const displayHandle =
    chat.type === "direct"
      ? directContact?.username
        ? `@${directContact.username}`
        : directContact?.name
        ? formatUserIdentity(otherDirectEmail || "", undefined, undefined, false)
        : undefined
      : undefined;
  const displayColor =
    chat.type === "direct"
      ? directContact?.avatarColor || chat.avatarColor
      : chat.avatarColor;
  const displayDpUrl =
    chat.type === "direct" ? directContact?.dpUrl : chat.avatarUrl;

  const activeTypers = typingUsers.filter(
    (t) => t.chatId === chat.id && t.isTyping && t.email !== currentUserEmail
  );

  let subtitle = "";
  if (activeTypers.length > 0) {
    subtitle =
      chat.type === "group"
        ? `${activeTypers.map((t) => t.name.split(" ")[0]).join(", ")} typing...`
        : "typing...";
  } else if (chat.type === "direct") {
    if (directContact?.online) {
      subtitle = "online";
    } else if (directContact?.lastSeen) {
      subtitle = `last seen ${formatMessageTime(directContact.lastSeen)}`;
    } else {
      subtitle = directContact?.about || "tap for contact info";
    }
  } else {
    subtitle = `${chat.isPublic ? "Public room" : "Private group"} · ${
      chat.participantEmails.length
    } members`;
  }

  if (chat.disappearingHours && chat.disappearingHours > 0) {
    subtitle += ` · Disappearing ${chat.disappearingHours === 24 ? "24h" : "7d"}`;
  }

  const pinnedMessage = chat.pinnedMessageId
    ? messages.find((m) => m.id === chat.pinnedMessageId && !m.deletedForEveryone)
    : null;

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!editingMsg) {
      onEmitTyping(chat.id, val.trim().length > 0);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = window.setTimeout(() => {
        onEmitTyping(chat.id, false);
      }, 2000);
    }
  };

  const handleSubmitText = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;

    if (editingMsg) {
      onEditMessage(editingMsg.id, clean);
      setEditingMsg(null);
      setDraft("");
      return;
    }

    onSendMessage({
      chatId: chat.id,
      msgType: "text",
      text: clean,
      replyToId: replyTo?.id,
    });
    setDraft("");
    setReplyTo(null);
    setShowEmojiPicker(false);
    onEmitTyping(chat.id, false);
  };

  const handleFileAttachment = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 9.5 * 1024 * 1024) {
      setUploadError("File must be under 9.5 MB.");
      return;
    }

    setUploading(true);
    setUploadError(null);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") resolve(reader.result);
          else reject(new Error("Could not read file."));
        };
        reader.onerror = () => reject(new Error("Could not read file."));
        reader.readAsDataURL(file);
      });

      const uploaded = await safeFetchJson<{
        mediaUrl: string;
        mimeType: string;
        mediaName: string;
      }>(
        "/api/chat-media",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dataUrl,
            fileName: file.name,
            mimeType: file.type,
          }),
        },
        authToken
      );

      let msgType: MessageType = "file";
      if (uploaded.mimeType.startsWith("image/")) msgType = "image";
      else if (uploaded.mimeType.startsWith("video/")) msgType = "video";
      else if (uploaded.mimeType.startsWith("audio/")) msgType = "audio";

      onSendMessage({
        chatId: chat.id,
        msgType,
        text: draft.trim(),
        mediaUrl: uploaded.mediaUrl,
        mediaName: uploaded.mediaName,
        mimeType: uploaded.mimeType,
        replyToId: replyTo?.id,
      });
      setDraft("");
      setReplyTo(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to upload attachment.");
    } finally {
      setUploading(false);
    }
  };

  const startVoiceRecording = async () => {
    setUploadError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setUploadError(
        "Voice recording is unavailable in this browser — you can attach an audio file instead."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const supportedType = preferredTypes.find((t) =>
        typeof MediaRecorder.isTypeSupported === "function"
          ? MediaRecorder.isTypeSupported(t)
          : false
      );
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordTimerRef.current) {
          window.clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setIsRecording(false);
        setRecordSeconds(0);

        const chosenType = recorder.mimeType || supportedType || "audio/webm";
        const ext = chosenType.includes("mp4")
          ? "m4a"
          : chosenType.includes("ogg")
          ? "ogg"
          : "webm";
        const blob = new Blob(audioChunksRef.current, { type: chosenType });
        if (blob.size < 200) return;

        setUploading(true);
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              typeof reader.result === "string"
                ? resolve(reader.result)
                : reject(new Error("Could not process voice note."));
            reader.onerror = () => reject(new Error("Voice note error."));
            reader.readAsDataURL(blob);
          });

          const uploaded = await safeFetchJson<{
            mediaUrl: string;
            mimeType: string;
            mediaName: string;
          }>(
            "/api/chat-media",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                dataUrl,
                fileName: `voice-note-${Date.now()}.${ext}`,
                mimeType: blob.type || chosenType,
              }),
            },
            authToken
          );

          onSendMessage({
            chatId: chat.id,
            msgType: "audio",
            text: "",
            mediaUrl: uploaded.mediaUrl,
            mediaName: uploaded.mediaName,
            mimeType: uploaded.mimeType,
            replyToId: replyTo?.id,
          });
          setReplyTo(null);
        } catch (err) {
          setUploadError(err instanceof Error ? err.message : "Could not send voice note.");
        } finally {
          setUploading(false);
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : "";
      const inIframe = typeof window !== "undefined" && window.self !== window.top;
      if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setUploadError(
          "No microphone detected on this device — tap Record via Device Mic or Attach Audio File."
        );
      } else if (
        inIframe &&
        (errName === "NotAllowedError" ||
          errName === "PermissionDeniedError" ||
          errName === "SecurityError")
      ) {
        setUploadError(
          "Voice recording is blocked inside this embedded preview frame. Tap Open Full Tab for direct mic recording, or use Record via Device Mic / Attach Audio File."
        );
      } else if (
        errName === "NotAllowedError" ||
        errName === "PermissionDeniedError" ||
        errName === "SecurityError"
      ) {
        setUploadError(
          "Microphone permission blocked by browser. Allow mic access in browser settings, or tap Record via Device Mic / Attach Audio File."
        );
      } else {
        setUploadError(
          "Microphone unavailable in this browser — tap Record via Device Mic, Attach Audio File, or Open Full Tab."
        );
      }
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleSetDisappearingHours = async (hours: 0 | 24 | 168) => {
    setGroupBusy(true);
    try {
      const res = await safeFetchJson<{ chat: ChatThread }>(
        `/api/chats/${encodeURIComponent(chat.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ disappearingHours: hours }),
        },
        authToken
      );
      onChatUpdated(res.chat);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not update disappearing messages."
      );
    } finally {
      setGroupBusy(false);
    }
  };

  const handleUploadGroupDp = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setUploadError("Group photo must be under 8 MB.");
      return;
    }
    setGroupBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Could not read image."));
        reader.onerror = () => reject(new Error("Could not read image."));
        reader.readAsDataURL(file);
      });
      const up = await safeFetchJson<{ mediaUrl: string }>(
        "/api/chat-media",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataUrl, fileName: file.name, mimeType: file.type }),
        },
        authToken
      );
      const res = await safeFetchJson<{ chat: ChatThread }>(
        `/api/chats/${encodeURIComponent(chat.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ avatarUrl: up.mediaUrl }),
        },
        authToken
      );
      onChatUpdated(res.chat);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Could not upload group photo.");
    } finally {
      setGroupBusy(false);
    }
  };

  const handleAddGroupMember = async (email: string) => {
    setGroupBusy(true);
    try {
      const res = await safeFetchJson<{ chat: ChatThread }>(
        `/api/chats/${encodeURIComponent(chat.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ addMemberEmail: email }),
        },
        authToken
      );
      onChatUpdated(res.chat);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Could not add member.");
    } finally {
      setGroupBusy(false);
    }
  };

  const handleLeaveGroup = async () => {
    setGroupBusy(true);
    try {
      await safeFetchJson(
        `/api/chats/${encodeURIComponent(chat.id)}/leave`,
        { method: "POST" },
        authToken
      );
      onLeftGroup(chat.id);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Could not leave group.");
    } finally {
      setGroupBusy(false);
    }
  };

  const otherParticipantsCount = Math.max(1, chat.participantEmails.length - 1);
  const canManageGroup =
    chat.type === "group" &&
    (chat.createdBy === currentUserEmail || currentUserRole === "admin");
  const nonMembers = contacts.filter(
    (c) => !chat.participantEmails.includes(c.email)
  );

  return (
    <div
      style={{
        backgroundColor: "var(--brand-chat-wall)",
        backgroundImage: "var(--brand-wall-image, none), var(--brand-wall-gradient)",
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
      className="relative flex h-full flex-col"
    >
      {/* Chat Top Header */}
      <header className="flex items-center justify-between gap-1.5 sm:gap-2 border-b border-[var(--brand-border)] bg-[var(--brand-surface)]/95 backdrop-blur-xs px-2.5 sm:px-4 py-2 sm:py-2.5 shrink-0">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to chats"
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 md:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowChatInfo(true)}
            className="flex min-w-0 items-center gap-3 text-left rounded-lg pr-2 py-0.5 hover:bg-black/5 dark:hover:bg-white/5"
          >
            <AvatarView
              authToken={authToken}
              dpUrl={displayDpUrl}
              name={displayName}
              color={displayColor}
              sizeClass="h-10 w-10"
              kind={
                chat.type === "group"
                  ? chat.isPublic
                    ? "public"
                    : "group"
                  : "direct"
              }
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{displayName}</h2>
                {displayHandle && (
                  <span className="hidden sm:inline truncate font-mono text-[11px] font-medium text-[var(--brand-primary)]">
                    {displayHandle}
                  </span>
                )}
                {isChatLocked && (
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" aria-label="Chat Locked" />
                )}
              </div>
              <p
                className={`truncate text-xs ${
                  activeTypers.length > 0 || subtitle.startsWith("online")
                    ? "font-medium text-[var(--brand-primary)]"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {subtitle}
              </p>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {chat.type === "direct" && otherDirectEmail && otherDirectEmail !== currentUserEmail && (
            <>
              <button
                type="button"
                title={directContact?.online ? "Voice Call" : "User is offline"}
                aria-label="Voice Call"
                disabled={!directContact?.online}
                onClick={() =>
                  onStartCall("audio", otherDirectEmail, displayName, chat.id)
                }
                className="flex min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] items-center justify-center rounded-full text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                title={directContact?.online ? "Video Call" : "User is offline"}
                aria-label="Video Call"
                disabled={!directContact?.online}
                onClick={() =>
                  onStartCall("video", otherDirectEmail, displayName, chat.id)
                }
                className="flex min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] items-center justify-center rounded-full text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                <Video className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onRequestToggleLockChat(chat.id)}
            title={isChatLocked ? "Remove Chat Lock" : "Lock this Chat"}
            aria-label={isChatLocked ? "Remove Chat Lock" : "Lock this Chat"}
            className={`flex min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] items-center justify-center rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800 ${
              isChatLocked ? "text-[var(--brand-primary)]" : "text-slate-700 dark:text-slate-300"
            }`}
          >
            {isChatLocked ? (
              <Lock className="h-4 w-4" aria-hidden="true" />
            ) : (
              <LockOpen className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSearch((prev) => !prev);
              setSearchQuery("");
            }}
            aria-label="Search messages"
            className="flex min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] items-center justify-center rounded-full text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setShowChatInfo((v) => !v)}
            aria-label="Chat info and privacy settings"
            className="flex min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] items-center justify-center rounded-full text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            <Info className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Search Bar */}
      {showSearch && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-[var(--brand-surface)] px-4 py-2">
          <input
            type="search"
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search inside this conversation..."
            className="h-9 w-full rounded-lg bg-slate-100 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30"
          />
        </div>
      )}

      {/* Pinned Message Banner */}
      {pinnedMessage && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-[var(--brand-surface)] px-4 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" aria-hidden="true" />
            <div className="min-w-0">
              <span className="font-semibold text-[var(--brand-primary)]">Pinned · {pinnedMessage.senderName}: </span>
              <span className="truncate text-slate-700 dark:text-slate-300">
                {pinnedMessage.text || pinnedMessage.mediaName || pinnedMessage.type}
              </span>
            </div>
          </div>
          <button
            type="button"
            title="Unpin message"
            onClick={() => onPinMessage(chat.id, undefined)}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Message Feed */}
      <div
        className="flex-1 overflow-y-auto bg-white/25 dark:bg-slate-950/35 px-4 py-4 md:px-10 space-y-2"
        style={{
          backgroundImage:
            "radial-gradient(rgba(11, 20, 26, 0.04) 1px, transparent 0)",
          backgroundSize: "20px 20px",
        }}
      >
        {chatMessages.map((msg, idx) => {
          const isMine = msg.senderEmail === currentUserEmail;
          const prev = idx > 0 ? chatMessages[idx - 1] : null;
          const showDateBadge =
            !prev ||
            new Date(prev.createdAt).toDateString() !==
              new Date(msg.createdAt).toDateString();

          const quoted = msg.replyToId
            ? messages.find((m) => m.id === msg.replyToId)
            : null;

          const otherReaders = msg.readBy.filter((e) => e !== msg.senderEmail).length;
          const otherDelivered = msg.deliveredTo.filter((e) => e !== msg.senderEmail).length;
          const allRead = otherReaders >= otherParticipantsCount;
          const anyDelivered = otherDelivered > 0 || otherReaders > 0;
          const isStarred = Boolean(msg.starredBy?.includes(currentUserEmail));
          const isPinned = chat.pinnedMessageId === msg.id;

          const reactionEntries = Object.entries(msg.reactions || {}).filter(
            ([, list]) => list.length > 0
          );

          return (
            <React.Fragment key={msg.id}>
              {showDateBadge && (
                <div className="my-3 flex justify-center">
                  <span className="rounded-lg bg-white/90 dark:bg-slate-800/90 px-3 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 shadow-xs">
                    {formatDateDivider(msg.createdAt)}
                  </span>
                </div>
              )}

              <div
                className={`group flex flex-col ${
                  isMine ? "items-end" : "items-start"
                }`}
              >
                <div
                  style={
                    isMine
                      ? { backgroundImage: "var(--brand-bubble-out-gradient)" }
                      : undefined
                  }
                  className={`relative max-w-[85%] rounded-xl px-3 py-2 shadow-xs sm:max-w-[68%] ${
                    isMine
                      ? "bg-[var(--brand-bubble-out)] text-[var(--brand-bubble-out-text)] rounded-tr-xs"
                      : "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-tl-xs"
                  }`}
                >
                  {/* Group or AI Sender Label + Mobile-accessible Menu Trigger */}
                  <div className="mb-0.5 flex items-center justify-between gap-3">
                    {!isMine && msg.isAiReply ? (
                      <p className="text-[11px] font-bold text-[var(--brand-primary)]">
                        Asad AI · Urdu Auto-Reply
                      </p>
                    ) : !isMine && chat.type === "group" ? (
                      <p className="text-[11px] font-bold text-[var(--brand-primary)]">
                        {msg.senderName}
                      </p>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      aria-label="Message actions"
                      onClick={() =>
                        setOpenMenuMsgId((cur) => (cur === msg.id ? null : msg.id))
                      }
                      className="rounded p-0.5 text-slate-400 opacity-75 hover:bg-black/5 hover:text-slate-700 dark:hover:text-slate-200 group-hover:opacity-100"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {msg.forwardedFromName && !msg.deletedForEveryone && (
                    <p className="mb-1 flex items-center gap-1 text-[11px] italic text-slate-500">
                      <CornerUpRight className="h-3 w-3" aria-hidden="true" />
                      <span>Forwarded</span>
                    </p>
                  )}

                  {/* Quoted Reply */}
                  {quoted && !msg.deletedForEveryone && (
                    <div className="mb-1.5 rounded-md bg-black/5 dark:bg-white/10 px-2.5 py-1.5 text-xs">
                      <p className="font-semibold text-[var(--brand-primary)]">{quoted.senderName}</p>
                      <p className="truncate text-slate-600 dark:text-slate-300">
                        {quoted.deletedForEveryone
                          ? "This message was deleted"
                          : quoted.text || quoted.mediaName || quoted.type}
                      </p>
                    </div>
                  )}

                  {/* Content */}
                  {msg.deletedForEveryone ? (
                    <p className="italic text-xs text-slate-500">
                      This message was deleted
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {msg.mediaUrl && msg.type !== "text" && (
                        <AuthMedia
                          url={msg.mediaUrl}
                          authToken={authToken}
                          type={msg.type}
                          fileName={msg.mediaName}
                        />
                      )}
                      {msg.text && (
                        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                          {msg.text}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Footer Time + Edited + Star + Receipts */}
                  <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-slate-500 font-mono tabular-nums">
                    {msg.expiresAt && (
                      <Timer className="h-2.5 w-2.5 text-slate-400" aria-hidden="true" />
                    )}
                    {isPinned && <Pin className="h-2.5 w-2.5 text-[var(--brand-primary)]" aria-hidden="true" />}
                    {isStarred && (
                      <Star
                        className="h-2.5 w-2.5 fill-amber-400 text-amber-500"
                        aria-hidden="true"
                      />
                    )}
                    {msg.editedAt && <span className="font-sans italic">edited</span>}
                    <span>{formatMessageTime(msg.createdAt)}</span>
                    {isMine && !msg.deletedForEveryone && (
                      <span aria-label={allRead ? "Read" : anyDelivered ? "Delivered" : "Sent"}>
                        {allRead ? (
                          <CheckCheck className="h-3.5 w-3.5 text-[#53BDEB]" aria-hidden="true" />
                        ) : anyDelivered ? (
                          <CheckCheck className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                        ) : (
                          <Check className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                        )}
                      </span>
                    )}
                  </div>

                  {/* Action Popover (tap or click menu trigger) */}
                  {openMenuMsgId === msg.id && (
                    <div
                      className={`absolute top-8 z-30 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-lg ${
                        isMine ? "right-0" : "left-0"
                      }`}
                    >
                      {!msg.deletedForEveryone && (
                        <>
                          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-1.5 pb-1.5 mb-1">
                            {QUICK_EMOJIS.slice(0, 6).map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => {
                                  onReactMessage(msg.id, em);
                                  setOpenMenuMsgId(null);
                                }}
                                className="text-base transition-transform hover:scale-125"
                              >
                                {em}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setReplyTo(msg);
                              setEditingMsg(null);
                              setOpenMenuMsgId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Reply className="h-3.5 w-3.5" />
                            <span>Reply</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setForwardingMsg(msg);
                              setOpenMenuMsgId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <CornerUpRight className="h-3.5 w-3.5" />
                            <span>Forward</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onStarMessage(msg.id);
                              setOpenMenuMsgId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Star className="h-3.5 w-3.5" />
                            <span>{isStarred ? "Remove from Saved" : "Save / Keep Message"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onPinMessage(chat.id, msg.id);
                              setOpenMenuMsgId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pin className="h-3.5 w-3.5" />
                            <span>{isPinned ? "Unpin" : "Pin in Chat"}</span>
                          </button>

                          {isMine && msg.type === "text" && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsg(msg);
                                setReplyTo(null);
                                setDraft(msg.text);
                                setOpenMenuMsgId(null);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit Message</span>
                            </button>
                          )}
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onDeleteMessageForMe(msg.id);
                          setOpenMenuMsgId(null);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete for Me</span>
                      </button>

                      {!msg.deletedForEveryone && (isMine || currentUserRole === "admin") && (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteMessage(msg.id);
                            setOpenMenuMsgId(null);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete for Everyone</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Reaction chips */}
                {reactionEntries.length > 0 && (
                  <div className="mt-0.5 flex flex-wrap gap-1 px-1">
                    {reactionEntries.map(([emoji, usersList]) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => onReactMessage(msg.id, emoji)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-xs shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700"
                      >
                        <span>{emoji}</span>
                        <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300 tabular-nums">
                          {usersList.length}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Upload / Recording Alert */}
      {uploadError && (
        <div className="border-t border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/70 px-4 py-2 text-xs font-medium text-red-800 dark:text-red-200 flex flex-wrap items-center justify-between gap-2">
          <span>{uploadError}</span>
          <div className="flex flex-wrap items-center gap-2">
            {uploadError.toLowerCase().includes("microphone") ||
            uploadError.toLowerCase().includes("recording") ||
            uploadError.toLowerCase().includes("voice") ? (
              <>
                <label className="cursor-pointer rounded-md border border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--brand-soft-text)] hover:opacity-90">
                  <span>Record via Device Mic</span>
                  <input
                    type="file"
                    accept="audio/*"
                    capture
                    className="sr-only"
                    onChange={(e) => {
                      handleFileAttachment(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <label className="cursor-pointer rounded-md border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-red-800 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/50">
                  <span>Attach Audio File</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="sr-only"
                    onChange={(e) => {
                      handleFileAttachment(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {typeof window !== "undefined" && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    <span>Open Full Tab</span>
                  </a>
                )}
              </>
            ) : null}
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Edit or Reply Bar */}
      {(replyTo || editingMsg) && (
        <div className="flex items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 bg-[var(--brand-surface)] px-4 py-2">
          <div className="min-w-0 rounded-md bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs flex-1">
            <p className="font-semibold text-[var(--brand-primary)]">
              {editingMsg ? "Editing message" : `Replying to ${replyTo?.senderName}`}
            </p>
            <p className="truncate text-slate-600 dark:text-slate-300">
              {editingMsg
                ? editingMsg.text
                : replyTo?.text || replyTo?.mediaName || replyTo?.type}
            </p>
          </div>
          <button
            type="button"
            aria-label="Cancel"
            onClick={() => {
              setReplyTo(null);
              if (editingMsg) {
                setEditingMsg(null);
                setDraft("");
              }
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Emoji Popover */}
      {showEmojiPicker && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-[var(--brand-surface)] px-4 py-2.5 flex flex-wrap gap-2">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => handleDraftChange(draft + em)}
              className="rounded-md p-1.5 text-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {/* Bottom Composer */}
      <form
        onSubmit={handleSubmitText}
        className="flex items-center gap-1.5 sm:gap-2 border-t border-slate-200 dark:border-slate-800 bg-[var(--brand-surface)] px-2 sm:px-3 py-2 sm:py-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shrink-0"
      >
        <button
          type="button"
          aria-label="Emoji"
          onClick={() => setShowEmojiPicker((v) => !v)}
          className="flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] shrink-0 items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
        >
          <Smile className="h-5 w-5" aria-hidden="true" />
        </button>

        <label
          title="Attach photo, video, audio, or document"
          className="flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
        >
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin text-[var(--brand-primary)]" aria-hidden="true" />
          ) : (
            <Paperclip className="h-5 w-5" aria-hidden="true" />
          )}
          <input
            type="file"
            accept="image/*,video/*,audio/*,.pdf,.txt"
            disabled={uploading || isRecording}
            className="sr-only"
            onChange={(e) => {
              handleFileAttachment(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>

        {isRecording ? (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-sm">
            <span className="truncate font-medium text-red-600">
              Recording...{" "}
              <span className="font-mono tabular-nums">{recordSeconds}s</span>
            </span>
            <button
              type="button"
              onClick={stopVoiceRecording}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              <span>Stop &amp; Send</span>
            </button>
          </div>
        ) : (
          <input
            type="text"
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            placeholder={editingMsg ? "Update your message..." : "Type a message"}
            className="h-10 sm:h-11 min-w-0 flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 sm:px-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30"
          />
        )}

        {!isRecording &&
          (draft.trim() ? (
            <button
              type="submit"
              aria-label={editingMsg ? "Save edited message" : "Send message"}
              className="flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-deep)]"
            >
              {editingMsg ? (
                <Check className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Send className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={uploading}
              aria-label="Record voice message"
              onClick={startVoiceRecording}
              className="flex min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-deep)] disabled:opacity-50"
            >
              <Mic className="h-5 w-5" aria-hidden="true" />
            </button>
          ))}
      </form>

      {/* Forward Message Modal */}
      {forwardingMsg && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Forward Message To...</h3>
              <button
                type="button"
                onClick={() => setForwardingMsg(null)}
                className="rounded-full p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {allChats.map((target) => {
                const otherEm =
                  target.type === "direct"
                    ? target.participantEmails.find((e) => e !== currentUserEmail)
                    : null;
                const contact = otherEm
                  ? contacts.find((c) => c.email === otherEm)
                  : null;
                const label =
                  target.type === "direct"
                    ? contact?.name || target.name
                    : target.name;
                return (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => {
                      onForwardMessage(forwardingMsg.id, target.id);
                      setForwardingMsg(null);
                    }}
                    className="flex w-full items-center justify-between py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800 px-2 rounded-lg"
                  >
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {label}
                    </span>
                    <Send className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Contact / Group Info, Disappearing Messages & Chat Lock Drawer */}
      {showChatInfo && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-y-0 right-0 z-40 flex w-full max-w-xs flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-3.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {chat.type === "direct"
                ? "Contact Info & Privacy"
                : chat.isPublic
                ? "Room Info & Privacy"
                : "Group Info & Privacy"}
            </h3>
            <button
              type="button"
              onClick={() => setShowChatInfo(false)}
              className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto">
            {/* Banner + DP */}
            <div className="relative h-28 w-full bg-slate-200">
              {chat.type === "direct" && directContact?.bannerUrl ? (
                <AuthImageBanner
                  authToken={authToken}
                  url={directContact.bannerUrl}
                  alt={`${displayName} banner`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className="h-full w-full opacity-90"
                  style={{
                    background: `linear-gradient(135deg, ${displayColor || "var(--brand-primary)"}, var(--brand-deep))`,
                  }}
                />
              )}
            </div>

            <div className="px-4 pb-5 space-y-5">
              <div className="-mt-9 flex items-end justify-between">
                <div className="relative rounded-full border-4 border-white dark:border-slate-900 bg-white dark:bg-slate-900 shadow-xs">
                  <AvatarView
                    authToken={authToken}
                    dpUrl={displayDpUrl}
                    name={displayName}
                    color={displayColor}
                    sizeClass="h-16 w-16"
                    textClass="text-lg"
                    kind={
                      chat.type === "group"
                        ? chat.isPublic
                          ? "public"
                          : "group"
                        : "direct"
                    }
                  />
                  {canManageGroup && (
                    <label
                      title="Change Group DP"
                      className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-2 border-white dark:border-slate-900 bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-deep)]"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          handleUploadGroupDp(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>

              <div>
                <p className="text-base font-bold text-slate-900 dark:text-slate-100">{displayName}</p>
                {chat.type === "direct" && directContact ? (
                  <>
                    <p className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                      {directContact.username ? `@${directContact.username}` : `@${directContact.name.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">{directContact.about}</p>
                  </>
                ) : (
                  chat.description && (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{chat.description}</p>
                  )
                )}
              </div>

              {/* Chat Lock Toggle */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                    <Lock className="h-4 w-4 text-[var(--brand-primary)]" />
                    <span>Chat Lock</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestToggleLockChat(chat.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isChatLocked
                        ? "bg-amber-100 text-amber-900 hover:bg-amber-200"
                        : "bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-deep)]"
                    }`}
                  >
                    {isChatLocked ? "Unlock Chat" : "Lock Chat"}
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {isChatLocked
                    ? "This chat is inside your password-protected Locked Chats folder."
                    : "Lock this chat with your password so nobody else can open it."}
                </p>
              </div>

              {/* Disappearing Messages Timer */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Timer className="h-4 w-4 text-[var(--brand-primary)]" />
                  <span>Disappearing Messages</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 0, label: "Off" },
                      { value: 24, label: "24h" },
                      { value: 168, label: "7 Days" },
                    ] as const
                  ).map((opt) => {
                    const active = (chat.disappearingHours || 0) === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={groupBusy}
                        onClick={() => handleSetDisappearingHours(opt.value)}
                        className={`rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? "bg-[var(--brand-primary)] text-white"
                            : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500">
                  New messages sent in this chat automatically expire after the selected duration.
                </p>
              </div>

              {/* Clear & Delete Chat Actions */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Trash2 className="h-4 w-4 text-red-600" />
                  <span>Clear &amp; Delete Chat</span>
                </div>

                {confirmChatAction ? (
                  <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/50 p-2.5 space-y-2 text-xs">
                    <p className="font-semibold text-red-900 dark:text-red-200">
                      {confirmChatAction === "clear"
                        ? "Clear all messages in this chat for you?"
                        : confirmChatAction === "delete_everyone"
                        ? "Permanently delete this chat & all messages for everyone?"
                        : "Remove this chat from your chat list (Delete for Me)?"}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (confirmChatAction === "clear") {
                            onClearChat(chat.id);
                          } else if (confirmChatAction === "delete_everyone") {
                            onDeleteChat(chat.id, "everyone");
                          } else {
                            onDeleteChat(chat.id, "me");
                          }
                          setConfirmChatAction(null);
                          setShowChatInfo(false);
                        }}
                        className="rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmChatAction(null)}
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-200"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setConfirmChatAction("clear")}
                      className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-amber-600" />
                      <span>Clear Chat for Me</span>
                    </button>

                    {chat.id !== "chat_team_community" && (
                      <button
                        type="button"
                        onClick={() => setConfirmChatAction("delete_me")}
                        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs font-semibold text-amber-900 dark:text-amber-300 hover:bg-amber-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete Chat for Me</span>
                      </button>
                    )}

                    {chat.id !== "chat_team_community" &&
                      (currentUserRole === "admin" || chat.createdBy === currentUserEmail) && (
                        <button
                          type="button"
                          onClick={() => setConfirmChatAction("delete_everyone")}
                          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Chat for Everyone</span>
                        </button>
                      )}
                  </div>
                )}
              </div>

              {/* Group Members */}
              {chat.type === "group" && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-500">
                    Members ({chat.participantEmails.length})
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {chat.participantEmails.map((em) => {
                      const person = contacts.find((c) => c.email === em);
                      const memberLabel =
                        person?.name || (em === currentUserEmail ? "You" : "Member");
                      const memberHandle = person?.username
                        ? `@${person.username}`
                        : person?.name
                        ? `@${person.name.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`
                        : "@member";
                      return (
                        <div key={em} className="flex items-center justify-between py-2 gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AvatarView
                              authToken={authToken}
                              dpUrl={person?.dpUrl}
                              name={memberLabel}
                              color={person?.avatarColor}
                              sizeClass="h-8 w-8"
                              textClass="text-xs"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {memberLabel}
                                {em === chat.createdBy ? " (Creator)" : ""}
                              </p>
                              <p className="truncate font-mono text-[11px] text-teal-700 dark:text-teal-400 font-medium">
                                {memberHandle}
                              </p>
                            </div>
                          </div>
                          {person?.online && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-[#25D366]" title="Online" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {canManageGroup && nonMembers.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-500">Add Member</p>
                  <div className="space-y-1.5">
                    {nonMembers.map((nm) => (
                      <button
                        key={nm.id}
                        type="button"
                        disabled={groupBusy}
                        onClick={() => handleAddGroupMember(nm.email)}
                        className="flex w-full items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">{nm.name}</span>
                        <UserPlus className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {chat.type === "group" && chat.id !== "chat_team_community" && (
            <div className="border-t border-slate-200 p-4">
              <button
                type="button"
                disabled={groupBusy}
                onClick={handleLeaveGroup}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" />
                <span>Leave {chat.isPublic ? "Room" : "Group"}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
