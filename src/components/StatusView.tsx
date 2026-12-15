import React, { useEffect, useRef, useState } from "react";
import {
  Eye,
  Loader2,
  Megaphone,
  Mic,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wrench,
  X,
} from "lucide-react";
import { AppUpdatePost, AuthUser, PlatformConfig, UserStatusUpdate } from "../types";
import { safeFetchJson } from "../utils/apiClient";
import { AuthMedia } from "./AuthMedia";
import { AuthImageBanner, AvatarView } from "./AvatarView";

interface StatusViewProps {
  authToken: string;
  currentUser: AuthUser;
  statuses: UserStatusUpdate[];
  appUpdates: AppUpdatePost[];
  platformConfig: PlatformConfig;
  hasAppUpdate?: boolean;
  updatingApp?: boolean;
  onApplyAppUpdate?: () => void;
  onStatusAdded: (status: UserStatusUpdate) => void;
  onStatusViewed: (status: UserStatusUpdate) => void;
}

const STATUS_COLORS = ["#0369A1", "#0C4A6E", "#059669", "#7C3AED", "#BE123C", "#1E293B"];

function pickStatusAudioMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
    return undefined;
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

export const StatusView: React.FC<StatusViewProps> = ({
  authToken,
  currentUser,
  statuses,
  appUpdates,
  platformConfig,
  hasAppUpdate = false,
  updatingApp = false,
  onApplyAppUpdate,
  onStatusAdded,
  onStatusViewed,
}) => {
  const [composerMode, setComposerMode] = useState<"visual" | "audio">("visual");
  const [text, setText] = useState("");
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [audioMimeType, setAudioMimeType] = useState<string>("audio/webm");
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewingStatus, setViewingStatus] = useState<UserStatusUpdate | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelRef = useRef(false);
  const recSecRef = useRef(0);

  const cleanupRecorder = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
    setRecordingVoice(false);
  };

  useEffect(() => {
    return () => {
      cancelRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      cleanupRecorder();
    };
  }, []);

  const handleImagePick = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setImageDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleAudioFilePick = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAudioDataUrl(reader.result);
        setAudioMimeType(file.type || "audio/mpeg");
        setAudioDurationSec(Math.max(1, Math.round(file.size / 16000)));
        setComposerMode("audio");
      }
    };
    reader.readAsDataURL(file);
  };

  const startVoiceRecording = async () => {
    if (recordingVoice) return;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Mic recording is unavailable here — use Upload Audio File instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = pickStatusAudioMime();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      cancelRef.current = false;
      recSecRef.current = 0;
      setRecordSeconds(0);

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const cancelled = cancelRef.current;
        const resolvedMime = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        const finalDuration = Math.max(1, recSecRef.current);
        cleanupRecorder();
        if (!cancelled && blob.size > 0) {
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === "string") {
              setAudioDataUrl(reader.result);
              setAudioMimeType(resolvedMime);
              setAudioDurationSec(finalDuration);
            }
          };
          reader.readAsDataURL(blob);
        }
      };

      recorderRef.current = rec;
      rec.start();
      setRecordingVoice(true);
      timerRef.current = window.setInterval(() => {
        recSecRef.current += 1;
        setRecordSeconds(recSecRef.current);
      }, 1000);
    } catch {
      cleanupRecorder();
      setError("Microphone permission unavailable here — attach an audio file below.");
    }
  };

  const stopVoiceRecording = () => {
    cancelRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupRecorder();
    }
  };

  const handlePostStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (composerMode === "audio" && !audioDataUrl) return;
    if (composerMode === "visual" && !text.trim() && !imageDataUrl) return;
    setSubmitting(true);
    setError(null);

    try {
      let uploadedMediaUrl: string | undefined;
      if (composerMode === "audio" && audioDataUrl) {
        const up = await safeFetchJson<{ mediaUrl: string }>(
          "/api/chat-media",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dataUrl: audioDataUrl,
              fileName: `voice-status-${Date.now()}.webm`,
              mimeType: audioMimeType || "audio/webm",
            }),
          },
          authToken
        );
        uploadedMediaUrl = up.mediaUrl;
      } else if (imageDataUrl) {
        const up = await safeFetchJson<{ mediaUrl: string }>(
          "/api/chat-media",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dataUrl: imageDataUrl,
              fileName: "status-photo.jpg",
            }),
          },
          authToken
        );
        uploadedMediaUrl = up.mediaUrl;
      }

      const res = await safeFetchJson<{ status: UserStatusUpdate }>(
        "/api/statuses",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type:
              composerMode === "audio" && uploadedMediaUrl
                ? "audio"
                : uploadedMediaUrl
                ? "image"
                : "text",
            text: text.trim(),
            bgColor,
            mediaUrl: uploadedMediaUrl,
            ...(composerMode === "audio" ? { durationSec: audioDurationSec || 1 } : {}),
          }),
        },
        authToken
      );
      onStatusAdded(res.status);
      setText("");
      setImageDataUrl(null);
      setAudioDataUrl(null);
      setAudioDurationSec(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post status.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenStatus = async (st: UserStatusUpdate) => {
    setViewingStatus(st);
    if (!st.viewedBy.includes(currentUser.email)) {
      try {
        const res = await safeFetchJson<{ status: UserStatusUpdate }>(
          `/api/statuses/${encodeURIComponent(st.id)}/view`,
          { method: "POST" },
          authToken
        );
        onStatusViewed(res.status);
      } catch {
        // ignore view count failure
      }
    }
  };

  return (
    <div className="h-full w-full max-w-full overflow-y-auto overflow-x-hidden bg-[var(--brand-canvas)] p-3 sm:p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Platform Banner & Live App Updates */}
        <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          {platformConfig.appBannerUrl && (
            <AuthImageBanner
              authToken={authToken}
              url={platformConfig.appBannerUrl}
              alt={platformConfig.appName}
              className="h-44 w-full object-cover"
            />
          )}
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  {platformConfig.appName} · App Updates (v{platformConfig.appVersion || "0.1"})
                </h2>
                {platformConfig.bannerMessage && (
                  <p className="mt-1 text-sm font-medium text-[var(--brand-primary)]">
                    {platformConfig.bannerMessage}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  All previous users, saved profiles &amp; chats remain 100% preserved across every update.
                </p>
              </div>

              <button
                type="button"
                disabled={updatingApp}
                onClick={() => {
                  if (onApplyAppUpdate) {
                    onApplyAppUpdate();
                  } else {
                    window.location.reload();
                  }
                }}
                style={
                  hasAppUpdate
                    ? { background: "var(--brand-gradient, var(--brand-primary))" }
                    : undefined
                }
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold transition-opacity disabled:opacity-60 ${
                  hasAppUpdate
                    ? "text-white shadow-sm hover:opacity-95"
                    : "border border-[var(--brand-border)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)] hover:opacity-90"
                }`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${updatingApp ? "animate-spin" : ""}`} />
                <span>
                  {updatingApp
                    ? "Restarting..."
                    : hasAppUpdate
                    ? "Update & Restart App"
                    : "Restart & Load Latest"}
                </span>
              </button>
            </div>

            {appUpdates.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-2">
                  {appUpdates.map((upd) => (
                    <article key={upd.id} className="py-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {upd.category === "feature" || upd.category === "release" ? (
                            <Sparkles className="h-4 w-4 text-[var(--brand-primary)]" />
                          ) : upd.category === "maintenance" ? (
                            <Wrench className="h-4 w-4 text-amber-600" />
                          ) : (
                            <Megaphone className="h-4 w-4 text-sky-600" />
                          )}
                          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{upd.title}</h3>
                          {upd.version && (
                            <span className="font-mono text-[11px] font-bold text-[var(--brand-primary)]">
                              v{upd.version}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {new Date(upd.createdAt).toLocaleDateString([], {
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {upd.body}
                      </p>
                      {upd.imageUrl && (
                        <AuthMedia
                          url={upd.imageUrl}
                          authToken={authToken}
                          type="image"
                          alt={upd.title}
                        />
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

        {/* 24h Status Composer */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                Status Updates (24 Hours)
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Post a text, photo, or Voice Note status update to your {platformConfig.appName} community.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setComposerMode("visual")}
                className={`rounded-lg px-3 py-1.5 transition whitespace-nowrap ${
                  composerMode === "visual"
                    ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Text / Photo
              </button>
              <button
                type="button"
                onClick={() => setComposerMode("audio")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition whitespace-nowrap ${
                  composerMode === "audio"
                    ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Voice Note</span>
              </button>
            </div>
          </div>

          <form onSubmit={handlePostStatus} className="mt-5 space-y-4">
            {composerMode === "visual" ? (
              <div
                className="rounded-xl p-5 text-white transition-colors"
                style={{ backgroundColor: bgColor }}
              >
                <textarea
                  rows={3}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type a status update..."
                  className="w-full resize-none bg-transparent text-center font-display text-lg font-semibold text-white placeholder:text-white/70 focus:outline-none"
                />
                {imageDataUrl && (
                  <div className="mt-3 flex justify-center">
                    <img
                      src={imageDataUrl}
                      alt="Status preview"
                      referrerPolicy="no-referrer"
                      className="max-h-40 rounded-lg object-contain"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div
                className="rounded-xl p-5 text-white space-y-4 transition-colors"
                style={{ backgroundColor: bgColor }}
              >
                <div className="flex flex-col items-center justify-center gap-3 text-center">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white/90">
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    <span>Voice Note Status</span>
                  </div>

                  {recordingVoice ? (
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <span className="inline-flex items-center gap-2 rounded-lg bg-black/30 px-3 py-1.5 font-mono text-sm font-bold">
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-400" />
                        <span>
                          Recording {Math.floor(recordSeconds / 60)}:
                          {String(recordSeconds % 60).padStart(2, "0")}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={stopVoiceRecording}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-white px-4 text-xs font-bold text-slate-900 hover:bg-slate-100"
                      >
                        <Square className="h-3.5 w-3.5 fill-current text-rose-600" />
                        <span>Stop &amp; Preview</span>
                      </button>
                    </div>
                  ) : audioDataUrl ? (
                    <div className="w-full max-w-md space-y-2.5">
                      <audio controls src={audioDataUrl} className="w-full" />
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAudioDataUrl(null);
                            setAudioDurationSec(0);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-black/30 px-3 text-xs font-semibold text-white hover:bg-black/45"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Re-record / Clear</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void startVoiceRecording()}
                        className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-4 text-xs font-bold text-slate-900 shadow-sm hover:bg-slate-100"
                      >
                        <Mic className="h-4 w-4 text-rose-600" aria-hidden="true" />
                        <span>Record Voice Note</span>
                      </button>
                      <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-black/30 px-4 text-xs font-semibold text-white hover:bg-black/45">
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        <span>Upload Audio File</span>
                        <input
                          type="file"
                          accept="audio/*"
                          className="sr-only"
                          onChange={(e) => {
                            handleAudioFilePick(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  )}

                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Optional caption for your voice note..."
                    className="w-full max-w-md rounded-lg bg-black/25 px-3 py-2 text-center text-xs text-white placeholder:text-white/70 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {STATUS_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select color ${hex}`}
                    onClick={() => setBgColor(hex)}
                    className={`h-7 w-7 rounded-full border-2 ${
                      bgColor === hex ? "border-slate-900 scale-110" : "border-white"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}

                {composerMode === "visual" && (
                  <label className="ml-2 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{imageDataUrl ? "Change Photo" : "Add Photo"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => handleImagePick(e.target.files?.[0])}
                    />
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  submitting ||
                  recordingVoice ||
                  (composerMode === "audio" ? !audioDataUrl : !text.trim() && !imageDataUrl)
                }
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{composerMode === "audio" ? "Send Voice Status" : "Post Status"}</span>
              </button>
            </div>

            {error && <p className="text-xs font-medium text-red-700">{error}</p>}
          </form>
        </section>

        {/* Recent Status Updates */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent Statuses ({statuses.length})
          </h2>

          {statuses.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              No active statuses right now. Share the first update above!
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {statuses.map((st) => {
                const seenByMe = st.viewedBy.includes(currentUser.email);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => handleOpenStatus(st)}
                    className="flex w-full items-center justify-between gap-4 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-lg px-2"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`rounded-full p-0.5 border-2 ${
                          seenByMe ? "border-slate-300 dark:border-slate-600" : "border-[var(--brand-primary)]"
                        }`}
                      >
                        <AvatarView
                          authToken={authToken}
                          dpUrl={st.ownerDpUrl}
                          name={st.ownerName}
                          color={st.avatarColor}
                          sizeClass="h-11 w-11"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {st.ownerName}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {st.type === "audio"
                            ? `Voice Note${st.durationSec ? ` (${st.durationSec}s)` : ""}${st.text ? ` · ${st.text}` : ""}`
                            : st.text || "Photo status"}{" "}
                          ·{" "}
                          <span className="font-mono tabular-nums">
                            {new Date(st.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{st.viewedBy.length}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Fullscreen Status Viewer */}
      {viewingStatus && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div
            className="relative flex w-full max-w-md flex-col justify-between rounded-2xl p-6 text-white min-h-[420px]"
            style={{ backgroundColor: viewingStatus.bgColor || "var(--brand-deep)" }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AvatarView
                  authToken={authToken}
                  dpUrl={viewingStatus.ownerDpUrl}
                  name={viewingStatus.ownerName}
                  color={viewingStatus.avatarColor}
                  sizeClass="h-9 w-9"
                />
                <div>
                  <p className="text-sm font-bold">{viewingStatus.ownerName}</p>
                  <p className="font-mono text-xs text-white/80 tabular-nums">
                    {new Date(viewingStatus.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close status"
                onClick={() => setViewingStatus(null)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/30 text-white hover:bg-black/50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="my-6 flex flex-1 flex-col items-center justify-center space-y-4 text-center">
              {viewingStatus.mediaUrl && viewingStatus.type === "audio" && (
                <div className="w-full rounded-xl bg-black/35 p-4 space-y-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-white/85">
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Voice Note Status
                      {viewingStatus.durationSec ? ` (${viewingStatus.durationSec}s)` : ""}
                    </span>
                  </p>
                  <AuthMedia
                    url={viewingStatus.mediaUrl}
                    authToken={authToken}
                    type="audio"
                    alt={viewingStatus.text || "Voice note status"}
                  />
                </div>
              )}
              {viewingStatus.mediaUrl && viewingStatus.type !== "audio" && (
                <AuthMedia
                  url={viewingStatus.mediaUrl}
                  authToken={authToken}
                  type="image"
                  alt={viewingStatus.text || "Status photo"}
                />
              )}
              {viewingStatus.text && (
                <p className="font-display text-xl font-bold leading-relaxed">
                  {viewingStatus.text}
                </p>
              )}
            </div>

            <div className="flex items-center justify-center gap-1.5 text-xs text-white/80 font-mono tabular-nums">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{viewingStatus.viewedBy.length} views</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
