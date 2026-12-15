import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { AuthUser, PlatformConfig } from "../types";
import { ADMIN_EMAIL_ADDRESS, signInWithGooglePopup } from "../firebase";
import { safeFetchJson } from "../utils/apiClient";
import {
  clearRememberedDeviceToken,
  clearSavedAccountHint,
  getRememberedDeviceToken,
  getSavedAccountHint,
  saveAccountHint,
  saveRememberedDeviceToken,
  saveUserVaultBackup,
  type UserVaultBackup,
} from "../utils/deviceRemember";
import {
  applyThemeToDocument,
  DEFAULT_THEME_ID,
  getUserThemeChoice,
  resolveActiveTheme,
} from "../utils/themes";
import {
  applyAnimationThemeToDocument,
  applyFontToDocument,
  DEFAULT_ANIMATION_THEME_ID,
  DEFAULT_FONT_ID,
  getUserAnimationChoice,
  getUserFontChoice,
} from "../utils/wallpaperCatalog";
import { PWAInstallBanner } from "./PWAInstallBanner";

interface AuthScreenProps {
  initialPendingUser?: AuthUser | null;
  initialExpiredError?: string | null;
  hasAppUpdate?: boolean;
  updatingApp?: boolean;
  latestReleaseTitle?: string | null;
  onApplyAppUpdate?: () => void;
  onAuthenticated: (
    token: string,
    user: AuthUser,
    remembered?: boolean,
    vaultBackup?: UserVaultBackup,
    isNewSignup?: boolean
  ) => void;
}

interface AuthStatusResponse {
  adminEmail: string;
  adminClaimed: boolean;
  hasEnvAdminPasscode: boolean;
  publicSignupEnabled?: boolean;
  platformConfig?: PlatformConfig;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialPendingUser = null,
  initialExpiredError = null,
  hasAppUpdate = false,
  updatingApp = false,
  latestReleaseTitle = null,
  onApplyAppUpdate,
  onAuthenticated,
}) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse>({
    adminEmail: "ashii7778900@gmail.com",
    adminClaimed: true,
    hasEnvAdminPasscode: false,
    publicSignupEnabled: true,
    platformConfig: {
      publicSignupEnabled: true,
      requireAdminApproval: true,
      allowMemberToMemberChat: true,
      aiAutoReplyWhenOffline: true,
      appName: "SM AUTOMATIONS",
      appTagline: "Private Messaging, Creator Niches & Urdu AI Hub",
      appVersion: "0.1",
      themeId: DEFAULT_THEME_ID,
      accentColor: "#0369A1",
    },
  });

  const [mode, setMode] = useState<"login" | "register" | "rejoin" | "claim">("login");
  const [signupMethod, setSignupMethod] = useState<"phone" | "email">("phone");
  const [openedFromInvite, setOpenedFromInvite] = useState(false);
  const [invitePreview, setInvitePreview] = useState<{
    appName?: string;
    recipientName?: string;
    targetEmail?: string;
    targetPhone?: string;
  } | null>(null);

  const [pendingUser, setPendingUser] = useState<AuthUser | null>(initialPendingUser);
  const [expiredError, setExpiredError] = useState<string | null>(initialExpiredError);
  const [checkingPending, setCheckingPending] = useState(false);

  const [savedHint] = useState(() => getSavedAccountHint());
  const [identifier, setIdentifier] = useState(() => getSavedAccountHint()?.identifier || "");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState<"male" | "female" | "other" | "">("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberAlways, setRememberAlways] = useState(true);
  const [inviteCode, setInviteCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeletePending, setConfirmDeletePending] = useState(false);
  const [deletingPending, setDeletingPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPendingUser(initialPendingUser);
  }, [initialPendingUser]);

  useEffect(() => {
    setExpiredError(initialExpiredError);
  }, [initialExpiredError]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const pathMatch = window.location.pathname.match(
      /(?:^|\/)(((?:SM|CHAT|CLIP)-[0-9A-Za-z]{6}-[0-9A-Za-z]{6})|(?:CLIP-[0-9A-Za-z]{6}))(?=$|\/)/i
    );
    const rejoinParam = (
      searchParams.get("rejoin") ||
      hashParams.get("rejoin") ||
      ""
    ).trim();
    const accountParam = (
      searchParams.get("account") ||
      hashParams.get("account") ||
      ""
    ).trim();
    const inviteParam = (
      searchParams.get("invite") ||
      hashParams.get("invite") ||
      pathMatch?.[1] ||
      ""
    ).trim();

    if (rejoinParam) {
      setInviteCode(rejoinParam.toUpperCase());
      if (accountParam) {
        setIdentifier(accountParam);
      }
      setMode("rejoin");
    } else if (inviteParam) {
      setOpenedFromInvite(true);
      safeFetchJson<{
        valid: boolean;
        appName?: string;
        recipientName?: string;
        targetEmail?: string;
        targetPhone?: string;
      }>(`/api/invites/preview/${encodeURIComponent(inviteParam)}`)
        .then((preview) => {
          if (preview.valid) {
            setInvitePreview(preview);
            if (preview.recipientName) {
              setName((prev) => prev || preview.recipientName || "");
            }
            if (preview.targetEmail) {
              setEmail((prev) => prev || preview.targetEmail || "");
              setSignupMethod("email");
            } else if (preview.targetPhone) {
              setPhone((prev) => prev || preview.targetPhone || "");
              setSignupMethod("phone");
            }
          }
        })
        .catch(() => undefined);
    }

    safeFetchJson<AuthStatusResponse>("/api/auth/status")
      .then((res) => {
        setAuthStatus(res);
        if (rejoinParam) {
          setInviteCode(rejoinParam.toUpperCase());
          if (accountParam) setIdentifier(accountParam);
          setMode("rejoin");
        } else if (inviteParam) {
          setInviteCode(inviteParam.toUpperCase());
          setMode("register");
        } else if (!res.adminClaimed) {
          setMode("claim");
          setEmail(res.adminEmail);
          setName("Asad Kharal");
        }
      })
      .catch(() => {
        if (rejoinParam) {
          setInviteCode(rejoinParam.toUpperCase());
          setMode("rejoin");
        } else if (inviteParam) {
          setInviteCode(inviteParam.toUpperCase());
          setMode("register");
        }
      })
      .finally(() => setStatusLoading(false));
  }, []);

  useEffect(() => {
    const choice = getUserThemeChoice();
    const theme =
      choice && choice !== "platform"
        ? resolveActiveTheme(choice)
        : resolveActiveTheme(
            authStatus.platformConfig?.themeId || DEFAULT_THEME_ID,
            authStatus.platformConfig?.accentColor
          );
    applyThemeToDocument(theme, authStatus.platformConfig?.wallpaperId);
    const fontChoice = getUserFontChoice();
    applyFontToDocument(
      fontChoice !== "platform"
        ? fontChoice
        : authStatus.platformConfig?.fontId || DEFAULT_FONT_ID
    );
    const animChoice = getUserAnimationChoice();
    applyAnimationThemeToDocument(
      animChoice !== "platform"
        ? animChoice
        : authStatus.platformConfig?.animationThemeId || DEFAULT_ANIMATION_THEME_ID
    );
  }, [
    authStatus.platformConfig?.themeId,
    authStatus.platformConfig?.accentColor,
    authStatus.platformConfig?.wallpaperId,
    authStatus.platformConfig?.fontId,
    authStatus.platformConfig?.animationThemeId,
  ]);

  const checkSessionStatus = async () => {
    setCheckingPending(true);
    try {
      const res = await safeFetchJson<{
        authenticated: boolean;
        token?: string;
        deviceToken?: string;
        vaultBackup?: UserVaultBackup;
        user?: AuthUser;
        pendingApproval?: boolean;
        accessExpired?: boolean;
        error?: string;
      }>("/api/auth/session");
      if (res.authenticated && res.token && res.user) {
        if (res.deviceToken) {
          await saveRememberedDeviceToken(res.deviceToken);
        }
        if (res.vaultBackup) {
          saveUserVaultBackup(res.vaultBackup);
        }
        onAuthenticated(res.token, res.user, Boolean(res.deviceToken), res.vaultBackup);
      } else if (res.accessExpired) {
        setPendingUser(null);
        setExpiredError(res.error || "Access period expired. Contact Admin.");
      } else if (res.pendingApproval && res.user) {
        if (res.vaultBackup) {
          saveUserVaultBackup(res.vaultBackup);
        }
        setPendingUser(res.user);
      }
    } catch {
      // ignore transient poll errors
    } finally {
      setCheckingPending(false);
    }
  };

  // Auto-poll every 4s while waiting for Admin activation so user enters automatically
  useEffect(() => {
    if (!pendingUser) return;
    const timer = window.setInterval(() => {
      void checkSessionStatus();
    }, 4000);
    return () => window.clearInterval(timer);
  });

  const handleResetPendingOrExpired = async () => {
    try {
      window.localStorage.setItem("sm_explicit_signout", "1");
    } catch {
      // ignore
    }
    try {
      await navigator.credentials?.preventSilentAccess?.();
    } catch {
      // ignore
    }
    const savedDevToken = await getRememberedDeviceToken();
    await clearRememberedDeviceToken();
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "SM-AUTOMATIONS",
        },
        body: JSON.stringify(savedDevToken ? { deviceToken: savedDevToken } : {}),
      });
    } catch {
      // ignore
    }
    setPendingUser(null);
    setExpiredError(null);
    setConfirmDeletePending(false);
    setError(null);
  };

  const handleDeletePendingAccount = async () => {
    setDeletingPending(true);
    setError(null);
    try {
      const savedDevToken = await getRememberedDeviceToken();
      const res = await fetch("/api/account/delete-pending", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "SM-AUTOMATIONS",
        },
        body: JSON.stringify(savedDevToken ? { deviceToken: savedDevToken } : {}),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Could not delete account.");
      }
      await clearRememberedDeviceToken();
      clearSavedAccountHint();
      setIdentifier("");
      setPassword("");
      setPendingUser(null);
      setExpiredError(null);
      setConfirmDeletePending(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete account.");
    } finally {
      setDeletingPending(false);
    }
  };

  const tryBrowserSaveCredential = async (id: string, pass: string, displayName?: string) => {
    try {
      window.localStorage.removeItem("sm_explicit_signout");
    } catch {
      // ignore
    }
    try {
      const w = window as unknown as {
        PasswordCredential?: new (data: {
          id: string;
          password: string;
          name?: string;
        }) => Credential;
      };
      if (w.PasswordCredential && navigator.credentials?.store) {
        const cred = new w.PasswordCredential({
          id,
          password: pass,
          name: displayName || id,
        });
        await navigator.credentials.store(cred);
      }
    } catch {
      // ignore unsupported or iframe restrictions
    }
  };

  const handleInviteFieldChange = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.includes("account=")) {
      const accMatch = trimmed.match(/account=([^&#\s]+)/i);
      if (accMatch?.[1]) {
        try {
          const decodedAcc = decodeURIComponent(accMatch[1]);
          setIdentifier((prev) => prev || decodedAcc);
        } catch {
          // ignore
        }
      }
    }
    if (trimmed.includes("rejoin=")) {
      const r = trimmed.match(/rejoin=([A-Za-z0-9_-]+)/i);
      if (r?.[1]) {
        setInviteCode(r[1].toUpperCase());
        return;
      }
    }
    if (trimmed.includes("invite=")) {
      const m = trimmed.match(/invite=([A-Za-z0-9_-]+)/i);
      if (m?.[1]) {
        setInviteCode(m[1].toUpperCase());
        return;
      }
    }
    const pathMatch = trimmed.match(
      /(?:^|\/|\s)(((?:SM|CHAT|CLIP)-[0-9A-Za-z]{6}-[0-9A-Za-z]{6})|(?:CLIP-[0-9A-Za-z]{6}))(?=$|[\/?#&\s])/i
    );
    if (pathMatch?.[1]) {
      setInviteCode(pathMatch[1].toUpperCase());
      return;
    }
    setInviteCode(raw.toUpperCase());
  };

  const switchMode = (next: "login" | "register" | "rejoin" | "claim") => {
    setMode(next);
    setError(null);
    if (next === "claim") {
      setEmail(authStatus.adminEmail);
      if (!name) setName("Asad Kharal");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setExpiredError(null);
    setSubmitting(true);

    try {
      if (mode === "claim") {
        const res = await safeFetchJson<{
          token: string;
          deviceToken?: string;
          vaultBackup?: UserVaultBackup;
          user: AuthUser;
        }>("/api/auth/claim-admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: authStatus.adminEmail,
            name: name.trim() || "Asad Kharal",
            password,
            rememberAlways,
          }),
        });
        if (rememberAlways) {
          saveAccountHint(authStatus.adminEmail, res.user.name);
          await tryBrowserSaveCredential(authStatus.adminEmail, password, res.user.name);
          if (res.deviceToken) {
            await saveRememberedDeviceToken(res.deviceToken, {
              identifier: authStatus.adminEmail,
              displayName: res.user.name,
            });
          }
          if (res.vaultBackup) {
            saveUserVaultBackup(res.vaultBackup);
          }
        } else {
          await clearRememberedDeviceToken();
          clearSavedAccountHint();
        }
        onAuthenticated(
          res.token,
          res.user,
          Boolean(rememberAlways && res.deviceToken),
          rememberAlways ? res.vaultBackup : undefined
        );
      } else if (mode === "register") {
        const parsedAge = Number.parseInt(age.trim(), 10);
        if (!Number.isFinite(parsedAge) || parsedAge < 10 || parsedAge > 120) {
          throw new Error("Please enter your age (10–120).");
        }
        if (!gender) {
          throw new Error("Please select your gender.");
        }
        const rawRes = await fetch("/api/auth/register", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: email.trim() || undefined,
            phone: phone.trim() || undefined,
            name: name.trim(),
            username: username.trim().replace(/^@+/, "") || undefined,
            age: parsedAge,
            gender,
            password,
            inviteCode: inviteCode.trim() || undefined,
            rememberAlways,
          }),
        });
        const data = (await rawRes.json()) as {
          token?: string;
          deviceToken?: string;
          vaultBackup?: UserVaultBackup;
          user?: AuthUser;
          pendingApproval?: boolean;
          error?: string;
        };
        if (!rawRes.ok && !data.pendingApproval) {
          throw new Error(data.error || "Registration failed.");
        }
        const savedId =
          data.user?.username
            ? `@${data.user.username}`
            : email.trim() || phone.trim();
        if (rememberAlways) {
          if (savedId) {
            saveAccountHint(savedId, name.trim());
            await tryBrowserSaveCredential(
              email.trim() || phone.trim() || savedId,
              password,
              name.trim()
            );
          }
          if (data.deviceToken) {
            await saveRememberedDeviceToken(data.deviceToken, {
              identifier: savedId,
              displayName: name.trim(),
            });
          }
          if (data.vaultBackup) {
            saveUserVaultBackup(data.vaultBackup);
          }
        } else {
          await clearRememberedDeviceToken();
          clearSavedAccountHint();
        }
        if (data.pendingApproval && data.user) {
          setPendingUser(data.user);
          return;
        }
        if (data.token && data.user) {
          onAuthenticated(
            data.token,
            data.user,
            Boolean(rememberAlways && data.deviceToken),
            rememberAlways ? data.vaultBackup : undefined,
            true
          );
        }
      } else if (mode === "rejoin") {
        const rawRes = await fetch("/api/auth/rejoin", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: identifier.trim(),
            inviteCode: inviteCode.trim(),
            rememberAlways,
          }),
        });
        const data = (await rawRes.json()) as {
          token?: string;
          deviceToken?: string;
          vaultBackup?: UserVaultBackup;
          user?: AuthUser;
          pendingApproval?: boolean;
          accessExpired?: boolean;
          error?: string;
        };
        if (data.pendingApproval && data.user) {
          setPendingUser(data.user);
          return;
        }
        if (data.accessExpired) {
          setExpiredError(data.error || "Your access period has expired.");
          return;
        }
        if (!rawRes.ok) {
          throw new Error(data.error || "Could not rejoin with those details.");
        }
        if (data.token && data.user) {
          const hintId = data.user.email.endsWith("@phone.local")
            ? data.user.phone || (data.user.username ? `@${data.user.username}` : identifier.trim())
            : data.user.email;
          if (rememberAlways) {
            saveAccountHint(hintId, data.user.name);
            if (data.deviceToken) {
              await saveRememberedDeviceToken(data.deviceToken, {
                identifier: hintId,
                displayName: data.user.name,
              });
            }
            if (data.vaultBackup) {
              saveUserVaultBackup(data.vaultBackup);
            }
          } else {
            await clearRememberedDeviceToken();
            clearSavedAccountHint();
          }
          onAuthenticated(
            data.token,
            data.user,
            Boolean(rememberAlways && data.deviceToken),
            rememberAlways ? data.vaultBackup : undefined
          );
        }
      } else {
        const rawRes = await fetch("/api/auth/login", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: identifier.trim(),
            password,
            rememberAlways,
          }),
        });
        const data = (await rawRes.json()) as {
          token?: string;
          deviceToken?: string;
          vaultBackup?: UserVaultBackup;
          user?: AuthUser;
          pendingApproval?: boolean;
          accessExpired?: boolean;
          error?: string;
        };
        if (data.pendingApproval && data.user) {
          if (rememberAlways) {
            saveAccountHint(identifier.trim(), data.user.name);
            await tryBrowserSaveCredential(identifier.trim(), password, data.user.name);
            if (data.deviceToken) {
              await saveRememberedDeviceToken(data.deviceToken, {
                identifier: identifier.trim(),
                displayName: data.user.name,
              });
            }
            if (data.vaultBackup) {
              saveUserVaultBackup(data.vaultBackup);
            }
          } else {
            await clearRememberedDeviceToken();
            clearSavedAccountHint();
          }
          setPendingUser(data.user);
          return;
        }
        if (data.accessExpired) {
          setExpiredError(data.error || "Your access period has expired.");
          return;
        }
        if (!rawRes.ok) {
          throw new Error(data.error || "Sign in failed.");
        }
        if (data.token && data.user) {
          if (rememberAlways) {
            saveAccountHint(identifier.trim(), data.user.name);
            await tryBrowserSaveCredential(identifier.trim(), password, data.user.name);
            if (data.deviceToken) {
              await saveRememberedDeviceToken(data.deviceToken, {
                identifier: identifier.trim(),
                displayName: data.user.name,
              });
            }
            if (data.vaultBackup) {
              saveUserVaultBackup(data.vaultBackup);
            }
          } else {
            await clearRememberedDeviceToken();
            clearSavedAccountHint();
          }
          onAuthenticated(
            data.token,
            data.user,
            Boolean(rememberAlways && data.deviceToken),
            rememberAlways ? data.vaultBackup : undefined
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminGoogleSignIn = async () => {
    if (submitting) return;
    setError(null);
    setExpiredError(null);
    setSubmitting(true);
    try {
      const fbUser = await signInWithGooglePopup();
      const expectedEmail = (authStatus.adminEmail || ADMIN_EMAIL_ADDRESS).toLowerCase();
      if (!fbUser.email || fbUser.email.toLowerCase() !== expectedEmail) {
        throw new Error(
          `Signed in as ${fbUser.email || "unknown account"}. Admin Gmail sign-in requires ${expectedEmail}.`
        );
      }
      const idToken = await fbUser.getIdToken();
      const res = await safeFetchJson<{
        token: string;
        deviceToken?: string;
        vaultBackup?: UserVaultBackup;
        user: AuthUser;
      }>("/api/auth/google-admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, rememberAlways }),
      });
      if (rememberAlways) {
        saveAccountHint(res.user.email, res.user.name);
        if (res.deviceToken) {
          await saveRememberedDeviceToken(res.deviceToken, {
            identifier: res.user.email,
            displayName: res.user.name,
          });
        }
        if (res.vaultBackup) {
          saveUserVaultBackup(res.vaultBackup);
        }
      }
      onAuthenticated(
        res.token,
        res.user,
        Boolean(rememberAlways && res.deviceToken),
        rememberAlways ? res.vaultBackup : undefined,
        false
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Admin Google sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const isPublicOpen = authStatus.publicSignupEnabled !== false;
  const brandName = authStatus.platformConfig?.appName || "SM AUTOMATIONS";
  const brandTagline =
    authStatus.platformConfig?.appTagline ||
    "Private Messaging, Creator Niches & Urdu AI Hub";
  const resolvedTheme = resolveActiveTheme(
    authStatus.platformConfig?.themeId || DEFAULT_THEME_ID,
    authStatus.platformConfig?.accentColor
  );
  const accentColor = resolvedTheme.primary;
  const loginIsPhone = Boolean(identifier.trim()) && !identifier.includes("@");

  return (
    <div className="min-h-screen bg-[var(--brand-canvas)] px-4 py-8 sm:px-6 sm:py-12 text-slate-900 dark:text-slate-100 flex items-center justify-center">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2.5">
          <div className="mx-auto h-16 w-16 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white shadow-md">
            <img
              src="/src/assets/images/sm_connect_logo_1797071567167.jpg"
              alt={brandName}
              className="h-full w-full object-cover"
            />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {brandName}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{brandTagline}</p>
            <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
              Made by Asad Kharal · v{authStatus.platformConfig?.appVersion || "0.1"}
            </p>
          </div>
        </div>

        {hasAppUpdate && onApplyAppUpdate && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border border-white/15 bg-[var(--brand-deep)] px-4 py-3 text-xs font-semibold text-white shadow-sm"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-300" />
              <span className="truncate">
                {latestReleaseTitle
                  ? `Naya update ready hai: ${latestReleaseTitle}`
                  : `${brandName} ka naya update ready hai`}
              </span>
            </div>
            <button
              type="button"
              disabled={updatingApp}
              onClick={onApplyAppUpdate}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-bold text-[var(--brand-deep)] hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${updatingApp ? "animate-spin" : ""}`} />
              <span>{updatingApp ? "Restarting..." : "Update & Restart App"}</span>
            </button>
          </div>
        )}

        {/* Invite link dual-mode prompt: Run Online OR Download & Install App */}
        {openedFromInvite && (
          <PWAInstallBanner
            variant="invite"
            appName={brandName}
            accentColor={accentColor}
            gradient={resolvedTheme.gradient}
            inviteCode={inviteCode || undefined}
            onContinueOnline={() => {
              const target =
                document.getElementById("auth-name") ||
                document.getElementById("auth-identifier");
              target?.scrollIntoView({ behavior: "smooth", block: "center" });
              target?.focus();
            }}
          />
        )}

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          {pendingUser ? (
            <div className="space-y-4 py-2 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                <Clock className="h-7 w-7" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Waiting for Admin Activation
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Hello <span className="font-semibold text-slate-900">{pendingUser.name}</span>!
                  Your account details are saved on this device. Admin has been notified — as soon
                  as Admin activates your access, this screen will open your app automatically.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left text-xs text-slate-700 space-y-1">
                <p>
                  <span className="font-semibold">Account:</span>{" "}
                  <span className="font-mono">{pendingUser.phone || pendingUser.email}</span>
                </p>
                <p>
                  <span className="font-semibold">Status:</span>{" "}
                  <span className="font-semibold text-amber-700">Pending Admin Approval</span>
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={checkSessionStatus}
                  disabled={checkingPending || deletingPending}
                  style={{ backgroundColor: accentColor }}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checkingPending ? "animate-spin" : ""}`} />
                  <span>Check Activation Now</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetPendingOrExpired}
                  disabled={deletingPending}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Log Out</span>
                </button>
              </div>

              <div className="pt-1 border-t border-slate-100">
                {!confirmDeletePending ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePending(true)}
                    className="text-xs font-semibold text-red-600 hover:underline"
                  >
                    Delete Account Permanently
                  </button>
                ) : (
                  <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                    <p className="font-semibold">
                      Permanently delete this account? You will need to create a new account to join again.
                    </p>
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        disabled={deletingPending}
                        onClick={handleDeletePendingAccount}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-red-600 px-3 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        {deletingPending ? "Deleting..." : "Yes, Delete Permanently"}
                      </button>
                      <button
                        type="button"
                        disabled={deletingPending}
                        onClick={() => setConfirmDeletePending(false)}
                        className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {error && (
                <p className="text-xs font-medium text-red-700">{error}</p>
              )}
            </div>
          ) : expiredError ? (
            <div className="space-y-4 py-2 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                <ShieldAlert className="h-7 w-7" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Access Validity Expired
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{expiredError}</p>
              </div>
              <button
                type="button"
                onClick={handleResetPendingOrExpired}
                style={{ backgroundColor: accentColor }}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white"
              >
                Back to Sign In
              </button>
            </div>
          ) : statusLoading ? (
            <div className="flex items-center justify-center py-10 text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--brand-primary)]" aria-hidden="true" />
              <span>Loading {brandName}...</span>
            </div>
          ) : (
            <>
              <div className="flex border-b border-slate-200 dark:border-slate-700 text-xs font-semibold">
                {!authStatus.adminClaimed && (
                  <button
                    type="button"
                    onClick={() => switchMode("claim")}
                    className={`flex-1 border-b-2 pb-3 text-center transition-colors ${
                      mode === "claim"
                        ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                        : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    }`}
                  >
                    Admin Setup
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className={`flex-1 border-b-2 pb-3 text-center transition-colors ${
                    mode === "login"
                      ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                      : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("register")}
                  className={`flex-1 border-b-2 pb-3 text-center transition-colors ${
                    mode === "register"
                      ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                      : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  {isPublicOpen ? "Create Account" : "Invite Join"}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("rejoin")}
                  className={`flex-1 border-b-2 pb-3 text-center transition-colors ${
                    mode === "rejoin"
                      ? "border-[var(--brand-primary)] text-[var(--brand-primary)]"
                      : "border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  Rejoin Member
                </button>
              </div>

              <form
                method="post"
                action="/api/auth/login"
                onSubmit={handleSubmit}
                autoComplete="on"
                className="mt-5 space-y-4"
              >
                {mode === "login" && savedHint && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] px-3.5 py-2 text-xs text-[var(--brand-soft-text)]">
                    <div className="min-w-0">
                      <p className="font-semibold truncate">
                        Saved Account: {savedHint.displayName || savedHint.identifier}
                      </p>
                      <p className="truncate font-mono text-[11px] opacity-85">
                        {savedHint.identifier}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        clearSavedAccountHint();
                        setIdentifier("");
                        setPassword("");
                      }}
                      className="shrink-0 text-[11px] font-semibold hover:underline"
                    >
                      Use other
                    </button>
                  </div>
                )}
                {mode === "claim" && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                      <span>First-Time Admin Account Setup</span>
                    </div>
                    <p className="mt-1">
                      Set your password for{" "}
                      <span className="font-mono font-semibold text-slate-900">
                        {authStatus.adminEmail}
                      </span>{" "}
                      to manage users, TikTok/YouTube niches, updates, and lock approvals.
                    </p>
                  </div>
                )}

                {mode === "register" && (
                  <>
                    {(invitePreview?.recipientName ||
                      invitePreview?.targetEmail ||
                      invitePreview?.targetPhone) && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                        <p className="font-bold">
                          Personal {invitePreview.appName || brandName} Invitation
                        </p>
                        <p className="mt-0.5">
                          Invited:{" "}
                          <span className="font-semibold">
                            {invitePreview.recipientName ||
                              invitePreview.targetEmail ||
                              invitePreview.targetPhone}
                          </span>
                        </p>
                      </div>
                    )}

                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                        <UserPlus className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                        <span>
                          {isPublicOpen
                            ? "Create Account (Auto-Saves Session)"
                            : "Join with Invite Code"}
                        </span>
                      </div>
                      <p className="mt-1">
                        Create your account once — your session stays saved so reopening opens the app directly.
                      </p>
                    </div>

                    {/* Account creation method switcher */}
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSignupMethod("phone");
                          setError(null);
                        }}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                          signupMethod === "phone"
                            ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Phone Number</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSignupMethod("email");
                          setError(null);
                        }}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
                          signupMethod === "email"
                            ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Gmail / Email</span>
                      </button>
                    </div>
                  </>
                )}

                {mode === "rejoin" && (
                  <div className="rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] p-3 text-xs leading-relaxed text-[var(--brand-soft-text)]">
                    <div className="flex items-center gap-1.5 font-bold">
                      <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Rejoin &amp; Restore Profile + All Chats</span>
                    </div>
                    <p className="mt-1">
                      Left the app earlier? Enter your saved Gmail (or Phone / @username) and Invite Code — your profile &amp; all previous chats will open intact.
                    </p>
                  </div>
                )}

                {(mode === "register" || mode === "claim") && (
                  <>
                    <div>
                      <label
                        htmlFor="auth-name"
                        className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Display Name
                      </label>
                      <input
                        id="auth-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={mode === "claim" ? "Asad Kharal" : "Ali Hassan"}
                        className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                      />
                    </div>

                    {mode === "register" && (
                      <div>
                        <label
                          htmlFor="auth-username"
                          className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Username (<span className="font-mono">@handle</span>)
                        </label>
                        <div className="relative">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-[var(--brand-primary)]">
                            @
                          </span>
                          <input
                            id="auth-username"
                            name="username-handle"
                            type="text"
                            autoComplete="nickname"
                            value={username}
                            onChange={(e) =>
                              setUsername(e.target.value.replace(/^@+/, "").replace(/\s+/g, "").toLowerCase())
                            }
                            placeholder="ali (auto-generated if blank)"
                            className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-7 pr-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          Others only see your Name &amp; <span className="font-mono">@username</span> — your Gmail &amp; Phone stay private.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {mode === "register" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="auth-age"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Age (عمر)
                      </label>
                      <input
                        id="auth-age"
                        name="age"
                        type="number"
                        min={10}
                        max={120}
                        required
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        placeholder="e.g. 22"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-gender"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Gender (جینڈر)
                      </label>
                      <select
                        id="auth-gender"
                        name="gender"
                        required
                        value={gender}
                        onChange={(e) =>
                          setGender(e.target.value as "male" | "female" | "other" | "")
                        }
                        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      >
                        <option value="">Select</option>
                        <option value="male">Male (مرد)</option>
                        <option value="female">Female (عورت)</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                  </div>
                )}

                {(mode === "login" || mode === "rejoin") && (
                  <div>
                    <label
                      htmlFor="auth-identifier"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {mode === "rejoin"
                        ? "Your Gmail, Phone Number, or @username"
                        : "@username, Phone Number, or Gmail"}
                    </label>
                    <div className="relative">
                      {loginIsPhone ? (
                        <Phone
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--brand-primary)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Mail
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                      )}
                      <input
                        id="auth-identifier"
                        name="username"
                        type="text"
                        autoComplete="username"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={
                          mode === "rejoin"
                            ? "you@gmail.com or +923001234567"
                            : "@ali, +923001234567, or you@gmail.com"
                        }
                        className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                      />
                    </div>
                  </div>
                )}

                {mode === "rejoin" && (
                  <div>
                    <label
                      htmlFor="auth-rejoin-invite"
                      className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Your Personal Invite Code (or Recovery Link)
                    </label>
                    <input
                      id="auth-rejoin-invite"
                      type="text"
                      required
                      value={inviteCode}
                      onChange={(e) => handleInviteFieldChange(e.target.value)}
                      placeholder="SM-XXXXXX-YYYYYY"
                      className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-sm uppercase text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                    />
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Forgot your code or setup? Ask Admin to share your saved profile recovery link.
                    </p>
                  </div>
                )}

                {mode === "claim" && (
                  <div>
                    <label
                      htmlFor="auth-admin-email"
                      className="mb-1 block text-xs font-medium text-slate-700"
                    >
                      Admin Gmail Address
                    </label>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-admin-email"
                        type="email"
                        required
                        readOnly
                        value={authStatus.adminEmail}
                        className="h-10 w-full rounded-lg border border-slate-300 bg-slate-100 pl-9 pr-3 text-sm text-slate-700"
                      />
                    </div>
                  </div>
                )}

                {mode === "register" && signupMethod === "phone" && (
                  <>
                    <div>
                      <label
                        htmlFor="auth-phone"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Mobile / Phone Number
                      </label>
                      <div className="relative">
                        <Phone
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-phone"
                          name="phone"
                          type="tel"
                          autoComplete="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+92 300 1234567"
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="auth-email-opt"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Gmail / Email <span className="text-slate-400">(Optional)</span>
                      </label>
                      <div className="relative">
                        <Mail
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-email-opt"
                          name="email"
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@gmail.com"
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                        />
                      </div>
                    </div>
                  </>
                )}

                {mode === "register" && signupMethod === "email" && (
                  <>
                    <div>
                      <label
                        htmlFor="auth-email"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Gmail / Email Address
                      </label>
                      <div className="relative">
                        <Mail
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@gmail.com"
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="auth-phone-opt"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Phone Number <span className="text-slate-400">(Optional)</span>
                      </label>
                      <div className="relative">
                        <Phone
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-phone-opt"
                          name="phone"
                          type="tel"
                          autoComplete="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+92 300 1234567"
                          className="h-10 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                        />
                      </div>
                    </div>
                  </>
                )}

                {mode === "register" && (!isPublicOpen || inviteCode.trim().length > 0) && (
                  <div>
                    <label
                      htmlFor="auth-invite"
                      className="mb-1 block text-xs font-medium text-slate-700"
                    >
                      Invite Code or Link {isPublicOpen ? "(Optional)" : ""}
                    </label>
                    <input
                      id="auth-invite"
                      type="text"
                      required={!isPublicOpen}
                      value={inviteCode}
                      onChange={(e) => handleInviteFieldChange(e.target.value)}
                      placeholder="SM-XXXXXX-YYYYYY"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                    />
                  </div>
                )}

                {mode !== "rejoin" && (
                  <div>
                    <label
                      htmlFor="auth-password"
                      className="mb-1 block text-xs font-medium text-slate-700"
                    >
                      {mode === "claim"
                        ? "Create Admin Password (min 6 chars)"
                        : mode === "register"
                        ? "Your Personal Code / Password (Min 4 chars — apni marzi ka)"
                        : "Password / Personal Code"}
                    </label>
                    <div className="relative">
                      <KeyRound
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-password"
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={mode === "login" ? "current-password" : "new-password"}
                        required
                        minLength={mode === "login" ? 1 : mode === "claim" ? 6 : 4}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          mode === "register"
                            ? "Apna yaad rehne wala code likhein (min 4)"
                            : "Enter password or code"
                        }
                        className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-10 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        title={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <label className="flex items-start gap-2.5 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] px-3.5 py-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberAlways}
                    onChange={(e) => setRememberAlways(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--brand-primary)]"
                  />
                  <div className="text-xs leading-snug">
                    <p className="font-semibold text-[var(--brand-soft-text)]">
                      Save Gmail/Number & Password Always on This Device
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      اپنا لاگ ان ہمیشہ محفوظ رکھیں — ایپ بند کر کے دوبارہ کھولنے پر سیدھا ایپ کھلے گی (جب تک سائن آؤٹ نہ کریں)۔
                    </p>
                  </div>
                </label>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  style={{ background: resolvedTheme.gradient }}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Please wait...</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {mode === "claim"
                          ? "Activate Admin Account"
                          : mode === "register"
                          ? "Create Account & Enter"
                          : mode === "rejoin"
                          ? "Rejoin & Restore All Chats"
                          : "Sign In"}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>

                {(mode === "login" || mode === "claim") && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleAdminGoogleSignIn()}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                    <span>Sign in with Admin Gmail (Google)</span>
                  </button>
                )}
              </form>
            </>
          )}
        </section>

        {!openedFromInvite && (
          <div className="flex justify-center">
            <PWAInstallBanner
              variant="compact"
              appName={brandName}
              accentColor={accentColor}
              gradient={resolvedTheme.gradient}
            />
          </div>
        )}

        <footer className="text-center text-xs text-slate-500">
          Made by <span className="font-semibold text-slate-700">Asad Kharal</span> · All Rights Reserved 2026
        </footer>
      </div>
    </div>
  );
};
