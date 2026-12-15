import React, { useState } from "react";
import { CheckCircle2, Download, Share2, Smartphone, X } from "lucide-react";
import { useOnlineStatus, usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallBannerProps {
  appName: string;
  accentColor?: string;
  gradient?: string;
  variant?: "invite" | "compact" | "settings";
  inviteCode?: string;
  onContinueOnline?: () => void;
}

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({
  appName,
  accentColor = "#0369A1",
  gradient,
  variant = "compact",
  inviteCode,
  onContinueOnline,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  if (isInstalled || justInstalled) {
    if (variant === "settings") {
      return (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>{appName} is installed on your device as an app.</span>
        </div>
      );
    }
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setJustInstalled(true);
        return;
      }
    }
    setShowGuide(true);
  };

  const ctaBackground = gradient || "var(--brand-gradient, " + accentColor + ")";

  if (variant === "compact") {
    if (!isInstallable && !isIOS) return null;
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          title={`Download & Install ${appName}`}
          aria-label={`Download and install ${appName}`}
          style={{ background: ctaBackground }}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Install App</span>
        </button>
        {showGuide && (
          <InstallGuideModal
            appName={appName}
            isIOS={isIOS}
            onClose={() => setShowGuide(false)}
          />
        )}
      </>
    );
  }

  if (variant === "settings") {
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] p-4">
          <div className="flex items-center gap-3">
            <div
              style={{ background: ctaBackground }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
            >
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">Download & Install {appName}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Add {appName} to your mobile home screen or desktop for instant full-screen access.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleInstallClick}
            style={{ background: ctaBackground }}
            className="inline-flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-semibold text-white hover:opacity-95 shadow-xs"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isInstallable ? "Install App Now" : "How to Install"}</span>
          </button>
        </div>

        {showGuide && (
          <InstallGuideModal
            appName={appName}
            isIOS={isIOS}
            onClose={() => setShowGuide(false)}
          />
        )}
      </>
    );
  }

  // Invite landing dual-mode card: Run Online OR Download / Install App
  return (
    <>
      <div className="rounded-2xl border border-[var(--brand-border)] bg-white dark:bg-slate-900 p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div
            style={{ background: ctaBackground }}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
          >
            <Smartphone className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Use {appName} Online or Install App
              </h2>
              {inviteCode && (
                <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--brand-soft-text)]">
                  {inviteCode}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Choose how you want to use {appName}: run it directly online in your browser, or
              download &amp; install it on your phone or computer. Your account stays auto-saved on
              this device.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleInstallClick}
                style={{ background: ctaBackground }}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3.5 text-xs font-semibold text-white shadow-xs hover:opacity-95"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isInstallable
                    ? "Download & Install App"
                    : isIOS
                    ? "Install on iPhone / iPad"
                    : "Download / Install App"}
                </span>
              </button>

              <button
                type="button"
                onClick={onContinueOnline}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] px-3.5 text-xs font-semibold text-[var(--brand-soft-text)] hover:opacity-90"
              >
                <span>Run Online (Browser)</span>
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              {isInstallable
                ? "One-tap app install ready · Both modes save your session automatically"
                : "Works online in any browser or as an installed app on Android, iPhone & Desktop"}
            </p>
          </div>
        </div>
      </div>

      {showGuide && (
        <InstallGuideModal
          appName={appName}
          isIOS={isIOS}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
};

const InstallGuideModal: React.FC<{
  appName: string;
  isIOS: boolean;
  onClose: () => void;
}> = ({ appName, isIOS, onClose }) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Install {appName}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Download to your home screen</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          {isIOS ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-4 space-y-2">
              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Share2 className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                <span>iPhone / iPad (Safari):</span>
              </p>
              <ol className="list-decimal pl-4 space-y-1">
                <li>
                  Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> — {appName} will install like a native app.
                </li>
              </ol>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3.5 space-y-1.5">
                <p className="font-bold text-slate-900 dark:text-white">Android (Chrome / Edge):</p>
                <p>
                  Tap the browser menu <strong>⋮</strong> (top right) and select{" "}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3.5 space-y-1.5">
                <p className="font-bold text-slate-900 dark:text-white">Desktop (Chrome / Edge):</p>
                <p>
                  Click the <strong>Install</strong> icon on the right side of the address bar, or
                  open this link outside an iframe tab to install directly.
                </p>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 h-10 w-full rounded-xl bg-[var(--brand-primary)] text-xs font-semibold text-white hover:bg-[var(--brand-deep)]"
        >
          Got it
        </button>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg lg:bottom-4">
      <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
      <span>Offline Mode — Reconnecting when internet returns</span>
    </div>
  );
};
