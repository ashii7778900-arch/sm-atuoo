import React, { useState } from "react";
import { Eye, EyeOff, KeyRound, Loader2, Lock, LockOpen, ShieldAlert, X } from "lucide-react";
import { AuthUser } from "../types";
import { safeFetchJson } from "../utils/apiClient";

export type ChatLockModalMode = "unlock_folder" | "setup_and_lock" | "unlock_single_chat";

interface ChatLockModalProps {
  authToken: string;
  mode: ChatLockModalMode;
  targetChatName?: string;
  targetChatId?: string;
  hasExistingPin: boolean;
  onClose: () => void;
  onUnlockedFolder: () => void;
  onUserUpdated: (user: AuthUser) => void;
}

export const ChatLockModal: React.FC<ChatLockModalProps> = ({
  authToken,
  mode,
  targetChatName,
  targetChatId,
  hasExistingPin,
  onClose,
  onUnlockedFolder,
  onUserUpdated,
}) => {
  const [step, setStep] = useState<"pin" | "forgot" | "code">("pin");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);

  const [forgotNote, setForgotNote] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPin, setNewPin] = useState("");
  const [showNewPin, setShowNewPin] = useState(false);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === "unlock_folder") {
        await safeFetchJson<{ unlocked: boolean }>(
          "/api/chat-lock/unlock",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pin }),
          },
          authToken
        );
        onUnlockedFolder();
        onClose();
        return;
      }

      if ((mode === "setup_and_lock" || mode === "unlock_single_chat") && targetChatId) {
        const res = await safeFetchJson<{ user: AuthUser; locked: boolean }>(
          "/api/chat-lock/toggle-chat",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chatId: targetChatId, pin }),
          },
          authToken
        );
        onUserUpdated(res.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify Chat Lock password.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await safeFetchJson<{ message: string }>(
        "/api/chat-lock/forgot",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            note: forgotNote.trim() || `Forgot lock password for ${targetChatName || "Locked Chats"}`,
          }),
        },
        authToken
      );
      setNotice(res.message);
      setStep("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send request to Admin.");
    } finally {
      setBusy(false);
    }
  };

  const handleResetWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await safeFetchJson<{ unlocked: boolean; user: AuthUser }>(
        "/api/chat-lock/reset-with-code",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recoveryCode: recoveryCode.trim(),
            newPin,
          }),
        },
        authToken
      );
      onUserUpdated(res.user);
      if (mode === "unlock_folder") {
        onUnlockedFolder();
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset Chat Lock password.");
    } finally {
      setBusy(false);
    }
  };

  const title =
    step === "forgot"
      ? "Request Admin Recovery Access"
      : step === "code"
      ? "Enter Admin Recovery Code"
      : mode === "setup_and_lock"
      ? "Set Chat Lock Password"
      : mode === "unlock_single_chat"
      ? `Remove Lock on ${targetChatName || "Chat"}`
      : "Unlock Locked Chats";

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
              {mode === "unlock_single_chat" ? (
                <LockOpen className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">{title}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {step === "pin"
                  ? mode === "setup_and_lock"
                    ? `Create a 4+ character password to lock "${targetChatName || "this chat"}".`
                    : "Enter your Chat Lock password to continue."
                  : step === "forgot"
                  ? "Send a reset request to the Admin. When approved, you will receive a recovery code."
                  : "Enter the UNLOCK-XXXXXX code sent by the Admin and pick a new password."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {step === "pin" && (
          <form onSubmit={handlePinSubmit} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                {mode === "setup_and_lock"
                  ? "New Chat Lock Password"
                  : "Chat Lock Password"}
              </label>
              <div className="relative">
                <input
                  type={showPin ? "text" : "password"}
                  required
                  minLength={4}
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter lock password"
                  className="h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 pr-11 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              <span>
                {mode === "setup_and_lock"
                  ? "Save Password & Lock Chat"
                  : mode === "unlock_single_chat"
                  ? "Remove Lock from Chat"
                  : "Unlock Chats"}
              </span>
            </button>

            {hasExistingPin && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setStep("forgot");
                  }}
                  className="font-semibold text-[var(--brand-primary)] hover:underline"
                >
                  Forgot Password? Request Admin Access
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setNotice(null);
                    setStep("code");
                  }}
                  className="font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Have Recovery Code?
                </button>
              </div>
            )}
          </form>
        )}

        {step === "forgot" && (
          <form onSubmit={handleSendForgotRequest} className="mt-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                Your forgotten-lock alert goes directly to the Admin. Once approved, the Admin
                can send you a one-time recovery code in chat or share it with you.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Optional Note to Admin
              </label>
              <input
                type="text"
                value={forgotNote}
                onChange={(e) => setForgotNote(e.target.value)}
                placeholder="e.g., Forgot my lock password, please approve reset"
                className="h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
                {error}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={busy}
                className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Send Access Request to Admin</span>
              </button>
              <button
                type="button"
                onClick={() => setStep("pin")}
                className="h-10 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Back
              </button>
            </div>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={handleResetWithCode} className="mt-5 space-y-4">
            {notice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                {notice}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Admin Recovery Code
              </label>
              <input
                type="text"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="Enter recovery code from Admin"
                className="h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                New Chat Lock Password (4+ characters)
              </label>
              <div className="relative">
                <input
                  type={showNewPin ? "text" : "password"}
                  required
                  minLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Enter new lock password"
                  className="h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 pr-11 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPin((v) => !v)}
                  aria-label={showNewPin ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {showNewPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
                {error}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={busy}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                <span>Reset Password & Unlock</span>
              </button>
              <button
                type="button"
                onClick={() => setStep("pin")}
                className="h-11 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Back
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
