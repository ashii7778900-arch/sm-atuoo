import React, { useState } from "react";
import { Eye, EyeOff, KeyRound, Loader2, Lock, LogOut, ShieldAlert } from "lucide-react";
import { AuthUser, PlatformConfig } from "../types";
import { safeFetchJson } from "../utils/apiClient";
import { AvatarView } from "./AvatarView";

interface AppLockOverlayProps {
  authToken: string;
  currentUser: AuthUser;
  platformConfig: PlatformConfig;
  onUnlocked: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onSignOut: () => void;
}

export const AppLockOverlay: React.FC<AppLockOverlayProps> = ({
  authToken,
  currentUser,
  platformConfig,
  onUnlocked,
  onUserUpdated,
  onSignOut,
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

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await safeFetchJson<{ unlocked: boolean }>(
        "/api/app-lock/unlock",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin }),
        },
        authToken
      );
      setPin("");
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wrong App Lock password.");
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await safeFetchJson<{ message: string }>(
        "/api/app-lock/forgot",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            note: forgotNote.trim() || "Forgot App Lock password — need recovery access",
          }),
        },
        authToken
      );
      setNotice(res.message);
      setStep("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send request to Admin.");
    } finally {
      setBusy(false);
    }
  };

  const handleResetWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await safeFetchJson<{ unlocked: boolean; user: AuthUser }>(
        "/api/app-lock/reset-with-code",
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
      setRecoveryCode("");
      setNewPin("");
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid recovery code.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B141A]/90 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-7 shadow-2xl">
        <div className="flex flex-col items-center text-center">
          <div className="relative">
            <AvatarView
              authToken={authToken}
              dpUrl={currentUser.dpUrl}
              name={currentUser.name}
              color={currentUser.avatarColor}
              sizeClass="h-16 w-16"
              textClass="text-xl"
            />
            <span
              style={{ backgroundColor: platformConfig.accentColor || "var(--brand-primary)" }}
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-white"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>

          <h1 className="mt-4 font-display text-xl font-bold text-slate-900 dark:text-white">
            {platformConfig.appName} Locked
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Signed in as <span className="font-semibold text-slate-800 dark:text-slate-100">{currentUser.name}</span>
          </p>
        </div>

        {step === "pin" && (
          <form onSubmit={handleUnlock} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                App Lock Password
              </label>
              <div className="relative">
                <input
                  type={showPin ? "text" : "password"}
                  required
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter your App Lock password"
                  className="h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 px-3.5 pr-11 text-sm text-slate-900 dark:text-white focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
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
              style={{ backgroundColor: platformConfig.accentColor || "var(--brand-primary)" }}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              <span>Unlock App</span>
            </button>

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
                Forgot App Lock Password?
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setStep("code");
                }}
                className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline"
              >
                Enter Recovery Code
              </button>
            </div>
          </form>
        )}

        {step === "forgot" && (
          <form onSubmit={handleForgot} className="mt-6 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p>
                Send a reset request to the Admin. Once approved, enter your Admin recovery code to
                unlock and choose a new App Lock password.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Note to Admin (optional)
              </label>
              <input
                type="text"
                value={forgotNote}
                onChange={(e) => setForgotNote(e.target.value)}
                placeholder="e.g., Forgot my App Lock password"
                className="h-10 w-full rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-[var(--brand-primary)] focus:outline-none"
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
                <span>Request Admin Access</span>
              </button>
              <button
                type="button"
                onClick={() => setStep("pin")}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Back
              </button>
            </div>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={handleResetWithCode} className="mt-6 space-y-4">
            {notice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900">
                {notice}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Admin Recovery Code
              </label>
              <input
                type="text"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="Enter recovery code from Admin"
                className="h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 px-3.5 font-mono text-sm text-slate-900 dark:text-white focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                New App Lock Password
              </label>
              <div className="relative">
                <input
                  type={showNewPin ? "text" : "password"}
                  required
                  minLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Choose new password (4+ chars)"
                  className="h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 px-3.5 pr-11 text-sm text-slate-900 dark:text-white focus:border-[var(--brand-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPin((v) => !v)}
                  aria-label={showNewPin ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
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
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                <span>Reset & Unlock App</span>
              </button>
              <button
                type="button"
                onClick={() => setStep("pin")}
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Back
              </button>
            </div>
          </form>
        )}

        <div className="mt-6 border-t border-slate-100 pt-4 text-center">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out of account</span>
          </button>
        </div>
      </div>
    </div>
  );
};
