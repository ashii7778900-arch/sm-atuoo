import React, { useState } from "react";
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Globe,
  HelpCircle,
  ImagePlus,
  KeyRound,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut,
  MessageSquareLock,
  Palette,
  RefreshCw,
  Share2,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  UserCircle2,
  Volume2,
  Moon,
  Sun,
  Play,
  Square,
  Upload,
} from "lucide-react";
import { APP_LANGUAGES, type AppLanguageCode, useAppLanguage } from "../contexts/LanguageContext";
import { AppUpdatePost, AuthUser, PlatformConfig, PrivacySettings } from "../types";
import { safeFetchJson } from "../utils/apiClient";
import { formatUserIdentity } from "../utils/contactDisplay";
import {
  CALL_RINGTONE_PRESETS,
  getSavedCallRingtoneId,
  getSavedCustomRingtone,
  NOTIFICATION_SOUND_PRESETS,
  playCallRingtoneMelody,
  playNotificationSoundById,
  setSavedCallRingtoneId,
  setSavedCustomRingtone,
  stopActiveCustomRingtoneAudio,
} from "../utils/notificationSounds";
import {
  APP_ANIMATION_THEMES,
  APP_COLOR_THEMES,
  APP_FONT_PRESETS,
  APP_WALLPAPER_PRESETS,
  WALLPAPER_CATEGORIES,
  applyAnimationThemeToDocument,
  applyFontToDocument,
  applyThemeToDocument,
  DEFAULT_ANIMATION_THEME_ID,
  DEFAULT_FONT_ID,
  DEFAULT_WALLPAPER_ID,
  getAppColorMode,
  getCustomGalleryWallpaper,
  resolveActiveTheme,
  setAppColorMode,
  setCustomGalleryWallpaper,
  type AppWallpaperPreset,
} from "../utils/themes";
import { AuthImageBanner, AvatarView } from "./AvatarView";
import { ImageAdjusterModal } from "./ImageAdjusterModal";
import { PWAInstallBanner } from "./PWAInstallBanner";

type SettingsTab =
  | "profile"
  | "themes"
  | "privacy"
  | "app_lock"
  | "chat_lock"
  | "notifications"
  | "help";

interface ProfileSettingsViewProps {
  authToken: string;
  currentUser: AuthUser;
  platformConfig: PlatformConfig;
  appUpdates?: AppUpdatePost[];
  soundEnabled: boolean;
  selectedSoundId?: string;
  onSelectSoundId?: (soundId: string) => void;
  deviceSaved?: boolean;
  hasAppUpdate?: boolean;
  updatingApp?: boolean;
  userThemeChoice?: string;
  onSelectUserTheme?: (choice: string) => void;
  userWallpaperChoice?: string;
  onSelectUserWallpaper?: (choice: string) => void;
  userFontChoice?: string;
  onSelectUserFont?: (choice: string) => void;
  userAnimChoice?: string;
  onSelectUserAnim?: (choice: string) => void;
  onApplyAppUpdate?: () => void;
  onToggleSound: () => void;
  onToggleDeviceRemember?: (enabled: boolean) => Promise<void>;
  onLockAppNow: () => void;
  onOpenUpdates: () => void;
  onOpenShareLink?: () => void;
  onOpenSupport?: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onSignOut: () => void;
  onDeleteAccount?: () => Promise<void>;
}

const AVATAR_COLORS = [
  "#0369A1",
  "#0284C7",
  "#7C3AED",
  "#D97706",
  "#DC2626",
  "#059669",
  "#4F46E5",
  "#BE123C",
];

async function uploadDataUrlImage(
  dataUrl: string,
  fileName: string,
  authToken: string
): Promise<string> {
  const res = await safeFetchJson<{ mediaUrl: string }>(
    "/api/chat-media",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dataUrl,
        fileName,
        mimeType: "image/jpeg",
      }),
    },
    authToken
  );
  return res.mediaUrl;
}

export const ProfileSettingsView: React.FC<ProfileSettingsViewProps> = ({
  authToken,
  currentUser,
  platformConfig,
  appUpdates = [],
  soundEnabled,
  selectedSoundId = "chime-classic",
  onSelectSoundId,
  deviceSaved = false,
  hasAppUpdate = false,
  updatingApp = false,
  userThemeChoice = "platform",
  onSelectUserTheme,
  userWallpaperChoice = "platform",
  onSelectUserWallpaper,
  userFontChoice = "platform",
  onSelectUserFont,
  userAnimChoice = "platform",
  onSelectUserAnim,
  onApplyAppUpdate,
  onToggleSound,
  onToggleDeviceRemember,
  onLockAppNow,
  onOpenUpdates,
  onOpenShareLink,
  onOpenSupport,
  onUserUpdated,
  onSignOut,
  onDeleteAccount,
}) => {
  const { language, setLanguage, t } = useAppLanguage();
  const brandName = platformConfig.appName || "SM AUTOMATIONS";
  const [rememberBusy, setRememberBusy] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [mobileShowDetail, setMobileShowDetail] = useState(false);
  const [appearanceSection, setAppearanceSection] = useState<
    "themes" | "wallpapers" | "fonts" | "animations"
  >("themes");
  const [wallpaperCat, setWallpaperCat] = useState<AppWallpaperPreset["category"] | "all">("all");

  // Appearance & Ringtone state
  const [colorMode, setColorMode] = useState<"light" | "dark" | "auto">(() => getAppColorMode());
  const [customWallpaper, setCustomWallpaperState] = useState<string | null>(() => getCustomGalleryWallpaper());
  const [selectedCallRing, setSelectedCallRing] = useState<string>(() => getSavedCallRingtoneId());
  const [customRingtone, setCustomRingtone] = useState<{ name: string; dataUrl: string } | null>(() => {
    const saved = getSavedCustomRingtone();
    return saved?.dataUrl ? { dataUrl: saved.dataUrl, name: saved.name || "Custom Ringtone" } : null;
  });
  const [playingRingId, setPlayingRingId] = useState<string | null>(null);
  const wallpaperInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleColorModeChange = (mode: "light" | "dark" | "auto") => {
    setColorMode(mode);
    setAppColorMode(mode);
    const active = resolveActiveTheme(userThemeChoice === "platform" ? platformConfig.themeId : userThemeChoice, platformConfig.accentColor);
    applyThemeToDocument(active, userWallpaperChoice === "platform" ? platformConfig.wallpaperId : userWallpaperChoice);
  };

  const handleWallpaperFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomWallpaperState(reader.result);
        setCustomGalleryWallpaper(reader.result);
        const active = resolveActiveTheme(userThemeChoice === "platform" ? platformConfig.themeId : userThemeChoice, platformConfig.accentColor);
        applyThemeToDocument(active, userWallpaperChoice === "platform" ? platformConfig.wallpaperId : userWallpaperChoice);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveCustomWallpaper = () => {
    setCustomWallpaperState(null);
    setCustomGalleryWallpaper(null);
    const active = resolveActiveTheme(userThemeChoice === "platform" ? platformConfig.themeId : userThemeChoice, platformConfig.accentColor);
    applyThemeToDocument(active, userWallpaperChoice === "platform" ? platformConfig.wallpaperId : userWallpaperChoice);
  };

  const handlePreviewCallRingtone = (ringId: string) => {
    if (playingRingId === ringId) {
      stopActiveCustomRingtoneAudio();
      setPlayingRingId(null);
      return;
    }
    stopActiveCustomRingtoneAudio();
    setPlayingRingId(ringId);
    playCallRingtoneMelody(ringId);
    setTimeout(() => {
      setPlayingRingId((curr) => (curr === ringId ? null : curr));
    }, 4500);
  };

  const handleSelectCallRingtone = (ringId: string) => {
    setSelectedCallRing(ringId);
    setSavedCallRingtoneId(ringId);
    handlePreviewCallRingtone(ringId);
  };

  const handleCustomRingtoneUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const entry = { name: file.name, dataUrl: reader.result };
        setSavedCustomRingtone(entry.dataUrl, entry.name);
        setCustomRingtone(entry);
        setSelectedCallRing("custom-ringtone");
        setSavedCallRingtoneId("custom-ringtone");
        handlePreviewCallRingtone("custom-ringtone");
      }
    };
    reader.readAsDataURL(file);
  };

  // Profile & Privacy state
  const [name, setName] = useState(currentUser.name);
  const [username, setUsername] = useState(currentUser.username || "");
  const [phone, setPhone] = useState(currentUser.phone || "");
  const [age, setAge] = useState(
    typeof currentUser.age === "number" ? String(currentUser.age) : ""
  );
  const [gender, setGender] = useState<"male" | "female" | "other" | "">(
    currentUser.gender || ""
  );
  const [about, setAbout] = useState(
    currentUser.about || `Hey there! I am using ${brandName}.`
  );
  const [avatarColor, setAvatarColor] = useState(
    currentUser.avatarColor || "#0369A1"
  );
  const [dpUrl, setDpUrl] = useState<string | undefined>(currentUser.dpUrl);
  const [bannerUrl, setBannerUrl] = useState<string | undefined>(currentUser.bannerUrl);
  const [pendingAdjust, setPendingAdjust] = useState<{
    file: File;
    mode: "dp" | "banner";
  } | null>(null);
  const [privacy, setPrivacy] = useState<PrivacySettings>({
    lastSeenVisibility: currentUser.privacy?.lastSeenVisibility || "everyone",
    profilePhotoVisibility: currentUser.privacy?.profilePhotoVisibility || "everyone",
    readReceipts:
      typeof currentUser.privacy?.readReceipts === "boolean"
        ? currentUser.privacy.readReceipts
        : true,
  });
  const [uploadingImage, setUploadingImage] = useState<"dp" | "banner" | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updateCheckMessage, setUpdateCheckMessage] = useState<string | null>(null);

  // Chat Lock Password section
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [showRecoveryInputs, setShowRecoveryInputs] = useState(false);

  // App Lock section
  const [appLockCurrentPin, setAppLockCurrentPin] = useState("");
  const [appLockNewPin, setAppLockNewPin] = useState("");
  const [showAppCurrentPin, setShowAppCurrentPin] = useState(false);
  const [showAppNewPin, setShowAppNewPin] = useState(false);
  const [appLockTimeout, setAppLockTimeout] = useState<0 | 1 | 5 | 15>(
    currentUser.appLockTimeoutMinutes || 0
  );
  const [appLockBusy, setAppLockBusy] = useState(false);
  const [appLockNotice, setAppLockNotice] = useState<string | null>(null);
  const [appLockError, setAppLockError] = useState<string | null>(null);
  const [appRecoveryCode, setAppRecoveryCode] = useState("");
  const [showAppRecoveryInputs, setShowAppRecoveryInputs] = useState(false);

  const handleConfirmAdjustedImage = async (dataUrl: string, fileName: string) => {
    if (!pendingAdjust) return;
    const mode = pendingAdjust.mode;
    setPendingAdjust(null);
    setUploadingImage(mode);
    setError(null);
    try {
      const url = await uploadDataUrlImage(dataUrl, fileName, authToken);
      if (mode === "dp") {
        setDpUrl(url);
      } else {
        setBannerUrl(url);
      }
      const res = await safeFetchJson<{ user: AuthUser }>(
        "/api/profile",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mode === "dp" ? { dpUrl: url } : { bannerUrl: url }),
        },
        authToken
      );
      onUserUpdated(res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Could not upload ${mode === "dp" ? "profile photo" : "banner"}.`
      );
    } finally {
      setUploadingImage(null);
    }
  };

  const handleSaveProfileOrPrivacy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await safeFetchJson<{ user: AuthUser }>(
        "/api/profile",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            username: username.trim().replace(/^@+/, ""),
            phone: phone.trim(),
            age: age.trim() ? Number.parseInt(age.trim(), 10) : null,
            gender: gender || null,
            about: about.trim(),
            avatarColor,
            dpUrl: dpUrl || "",
            bannerUrl: bannerUrl || "",
            privacy,
          }),
        },
        authToken
      );
      onUserUpdated(res.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveChatPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinBusy(true);
    setPinError(null);
    setPinNotice(null);
    try {
      const res = await safeFetchJson<{ user: AuthUser }>(
        "/api/chat-lock/set-pin",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPin: currentUser.hasChatLockPin ? currentPin : undefined,
            newPin,
          }),
        },
        authToken
      );
      onUserUpdated(res.user);
      setCurrentPin("");
      setNewPin("");
      setPinNotice("Chat Lock password saved.");
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Could not save lock password.");
    } finally {
      setPinBusy(false);
    }
  };

  const handleForgotChatPin = async () => {
    setPinBusy(true);
    setPinError(null);
    setPinNotice(null);
    try {
      const res = await safeFetchJson<{ message: string }>(
        "/api/chat-lock/forgot",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: "Requested chat lock password reset from Settings" }),
        },
        authToken
      );
      setPinNotice(res.message);
      setShowRecoveryInputs(true);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Could not send request.");
    } finally {
      setPinBusy(false);
    }
  };

  const handleResetChatWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinBusy(true);
    setPinError(null);
    setPinNotice(null);
    try {
      const res = await safeFetchJson<{ user: AuthUser }>(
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
      setRecoveryCode("");
      setNewPin("");
      setShowRecoveryInputs(false);
      setPinNotice("Chat Lock password reset successfully with recovery code!");
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Invalid recovery code.");
    } finally {
      setPinBusy(false);
    }
  };

  const handleSaveAppLock = async (
    e: React.FormEvent,
    overrideEnabled?: boolean
  ) => {
    e.preventDefault();
    setAppLockBusy(true);
    setAppLockError(null);
    setAppLockNotice(null);
    const nextEnabled =
      typeof overrideEnabled === "boolean" ? overrideEnabled : true;
    try {
      const res = await safeFetchJson<{ user: AuthUser }>(
        "/api/app-lock/configure",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            enabled: nextEnabled,
            currentPin: currentUser.hasAppLockPin ? appLockCurrentPin : undefined,
            newPin: appLockNewPin.trim() ? appLockNewPin.trim() : undefined,
            timeoutMinutes: appLockTimeout,
          }),
        },
        authToken
      );
      onUserUpdated(res.user);
      setAppLockCurrentPin("");
      setAppLockNewPin("");
      setAppLockNotice(
        res.user.appLockEnabled
          ? "App Lock is active and protected with your password."
          : "App Lock turned off."
      );
    } catch (err) {
      setAppLockError(
        err instanceof Error ? err.message : "Could not update App Lock."
      );
    } finally {
      setAppLockBusy(false);
    }
  };

  const handleUpdateTimeoutOnly = async (nextTimeout: 0 | 1 | 5 | 15) => {
    setAppLockTimeout(nextTimeout);
    if (!currentUser.hasAppLockPin) return;
    setAppLockBusy(true);
    setAppLockError(null);
    try {
      const res = await safeFetchJson<{ user: AuthUser }>(
        "/api/app-lock/configure",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ timeoutMinutes: nextTimeout }),
        },
        authToken
      );
      onUserUpdated(res.user);
      setAppLockNotice("Auto-lock timer updated.");
    } catch (err) {
      setAppLockError(err instanceof Error ? err.message : "Could not update timer.");
    } finally {
      setAppLockBusy(false);
    }
  };

  const handleForgotAppLock = async () => {
    setAppLockBusy(true);
    setAppLockError(null);
    setAppLockNotice(null);
    try {
      const res = await safeFetchJson<{ message: string }>(
        "/api/app-lock/forgot",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ note: "Forgot App Lock password from Settings" }),
        },
        authToken
      );
      setAppLockNotice(res.message);
      setShowAppRecoveryInputs(true);
    } catch (err) {
      setAppLockError(err instanceof Error ? err.message : "Could not send request.");
    } finally {
      setAppLockBusy(false);
    }
  };

  const handleResetAppLockWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAppLockBusy(true);
    setAppLockError(null);
    setAppLockNotice(null);
    try {
      const res = await safeFetchJson<{ user: AuthUser }>(
        "/api/app-lock/reset-with-code",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recoveryCode: appRecoveryCode.trim(),
            newPin: appLockNewPin,
          }),
        },
        authToken
      );
      onUserUpdated(res.user);
      setAppRecoveryCode("");
      setAppLockNewPin("");
      setShowAppRecoveryInputs(false);
      setAppLockNotice("App Lock password reset successfully!");
    } catch (err) {
      setAppLockError(err instanceof Error ? err.message : "Invalid recovery code.");
    } finally {
      setAppLockBusy(false);
    }
  };

  const settingsMenu: Array<{
    id: SettingsTab;
    title: string;
    subtitle: string;
    icon: typeof UserCircle2;
  }> = [
    {
      id: "profile",
      title: "Profile, DP & Banner",
      subtitle: "Name, bio, interactive DP & banner cropper",
      icon: UserCircle2,
    },
    {
      id: "themes",
      title: `Color Themes (${APP_COLOR_THEMES.length} Presets)`,
      subtitle:
        userThemeChoice === "platform"
          ? "Following Admin Global Theme"
          : `Personal: ${APP_COLOR_THEMES.find((t) => t.id === userThemeChoice)?.name || userThemeChoice}`,
      icon: Palette,
    },
    {
      id: "privacy",
      title: "Privacy",
      subtitle: "Last seen, profile photo visibility, blue ticks",
      icon: Shield,
    },
    {
      id: "app_lock",
      title: "App Lock",
      subtitle: currentUser.appLockEnabled
        ? "Enabled · Password & auto-lock active"
        : "Protect the entire app with a password",
      icon: Smartphone,
    },
    {
      id: "chat_lock",
      title: "Chat Lock",
      subtitle: `${currentUser.lockedChatIds?.length || 0} locked chats · Password & recovery`,
      icon: MessageSquareLock,
    },
    {
      id: "notifications",
      title: "Notifications & Sounds",
      subtitle: soundEnabled ? "Message chimes on" : "Message chimes muted",
      icon: Bell,
    },
    {
      id: "help",
      title: "App Info, Version & Updates",
      subtitle: `${brandName} · v${platformConfig.appVersion || "0.1"}`,
      icon: HelpCircle,
    },
  ];

  const selectMenu = (id: SettingsTab) => {
    setActiveTab(id);
    setMobileShowDetail(true);
  };

  const expiryText = currentUser.accessExpiresAt
    ? new Date(currentUser.accessExpiresAt).toLocaleDateString()
    : "Unlimited";

  return (
    <div className="flex h-full w-full max-w-full overflow-hidden bg-[var(--brand-canvas)]">
      {/* Left Settings Navigation List */}
      <aside
        className={`flex h-full w-full shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 md:w-[300px] lg:w-[350px] xl:w-[390px] ${
          mobileShowDetail ? "hidden md:flex" : "flex"
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            {t("nav_settings")}
          </h1>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("signOut")}</span>
          </button>
        </div>

        {/* Quick Global App Language Switcher */}
        <div className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-5 py-3">
          <label className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
            <span className="inline-flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-[var(--brand-primary)]" />
              <span>{t("appLanguage")}</span>
            </span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as AppLanguageCode)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none"
            >
              {APP_LANGUAGES.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.nativeName} ({opt.name})
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="button"
          onClick={() => selectMenu("profile")}
          className="flex items-center gap-3.5 border-b border-slate-100 dark:border-slate-800 px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
        >
          <AvatarView
            authToken={authToken}
            dpUrl={dpUrl}
            name={currentUser.name}
            color={avatarColor}
            sizeClass="h-14 w-14"
            textClass="text-lg"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
              {currentUser.name}
            </p>
            {currentUser.username && (
              <p className="truncate font-mono text-xs font-semibold text-[var(--brand-primary)]">
                @{currentUser.username}
              </p>
            )}
            <p className="truncate text-xs text-slate-500">{about}</p>
            <p className="truncate font-mono text-[11px] text-slate-400">
              Private: {formatUserIdentity(currentUser.email, currentUser.phone, currentUser.username, true)}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {settingsMenu.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectMenu(item.id)}
                className={`flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors ${
                  active ? "bg-[var(--brand-canvas)]" : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                  <p className="truncate text-xs text-slate-500">{item.subtitle}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            );
          })}

          {onOpenShareLink && (
            <button
              type="button"
              onClick={onOpenShareLink}
              className="flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-[var(--brand-soft)]/60"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[var(--brand-soft-text)]">
                <Share2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Invite a Friend / Share Link</p>
                <p className="truncate text-xs text-slate-500">
                  Copy or share the {brandName} Master Invite Link
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          )}
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              title="Restart App"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] px-3 py-2 text-xs font-semibold text-[var(--brand-soft-text)] hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restart App</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Log Out</span>
            </button>

            {onDeleteAccount && !confirmDeleteAccount && (
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDeleteAccount(true);
                }}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete Account</span>
              </button>
            )}
          </div>

          {onDeleteAccount && confirmDeleteAccount && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 space-y-2">
              <p className="text-[11px] font-semibold text-red-900">
                Delete account permanently? All your sessions & profile will be removed.
              </p>
              {deleteError && <p className="text-[11px] text-red-700">{deleteError}</p>}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={async () => {
                    setDeletingAccount(true);
                    setDeleteError(null);
                    try {
                      await onDeleteAccount();
                    } catch (err) {
                      setDeleteError(
                        err instanceof Error ? err.message : "Could not delete account."
                      );
                      setDeletingAccount(false);
                    }
                  }}
                  className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md bg-red-600 px-2.5 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {deletingAccount ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Trash2 className="h-3 w-3" />
                  )}
                  <span>{deletingAccount ? "Deleting..." : "Yes, Delete Permanently"}</span>
                </button>
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => setConfirmDeleteAccount(false)}
                  className="inline-flex h-8 items-center justify-center rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Right Settings Detail Panel */}
      <main
        className={`h-full min-w-0 flex-1 overflow-y-auto p-4 sm:p-6 ${
          mobileShowDetail ? "block" : "hidden md:block"
        }`}
      >
        <div className="mx-auto max-w-2xl space-y-6 pb-8">
          <button
            type="button"
            onClick={() => setMobileShowDetail(false)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-primary)] md:hidden"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Settings</span>
          </button>

          {/* 1. Profile, DP & Banner (with Interactive Cropper/Adjuster) */}
          {activeTab === "profile" && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="relative h-40 w-full bg-slate-200">
                {bannerUrl ? (
                  <AuthImageBanner
                    authToken={authToken}
                    url={bannerUrl}
                    alt="Profile banner"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    className="h-full w-full opacity-90"
                    style={{
                      background: `linear-gradient(135deg, ${avatarColor}, var(--brand-deep))`,
                    }}
                  />
                )}

                <div className="absolute right-3 top-3 flex items-center gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-black/65 px-3 text-xs font-semibold text-white backdrop-blur-xs hover:bg-black/80">
                    {uploadingImage === "banner" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ImagePlus className="h-3.5 w-3.5" />
                    )}
                    <span>{bannerUrl ? "Adjust / Change Banner" : "Add & Adjust Banner"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setPendingAdjust({ file: f, mode: "banner" });
                        e.target.value = "";
                      }}
                    />
                  </label>

                  {bannerUrl && (
                    <button
                      type="button"
                      title="Remove banner"
                      onClick={() => setBannerUrl(undefined)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-black/65 text-white hover:bg-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="px-6 pb-6">
                <div className="-mt-10 flex flex-wrap items-end gap-4 border-b border-slate-200 pb-5">
                  <div className="relative">
                    <div className="rounded-full border-4 border-white bg-white shadow-xs">
                      <AvatarView
                        authToken={authToken}
                        dpUrl={dpUrl}
                        name={name || currentUser.name}
                        color={avatarColor}
                        sizeClass="h-20 w-20"
                        textClass="text-xl"
                      />
                    </div>
                    <label
                      title="Upload & Adjust DP photo"
                      className="absolute bottom-0 right-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-[var(--brand-primary)] text-white shadow-sm hover:bg-[var(--brand-deep)]"
                    >
                      {uploadingImage === "dp" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Camera className="h-3.5 w-3.5" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) setPendingAdjust({ file: f, mode: "dp" });
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>

                  <div className="pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                        {currentUser.name}
                      </h2>
                      {currentUser.username && (
                        <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--brand-soft-text)]">
                          @{currentUser.username}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
                      Private Account: {formatUserIdentity(currentUser.email, currentUser.phone, currentUser.username, true)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                      Privacy Protected: Other members only see your Name &amp; @username — your Gmail and Phone stay hidden.
                    </p>
                    {dpUrl && (
                      <button
                        type="button"
                        onClick={() => setDpUrl(undefined)}
                        className="mt-1 text-xs text-slate-500 hover:text-red-600 underline"
                      >
                        Remove DP
                      </button>
                    )}
                  </div>
                </div>

                <form onSubmit={handleSaveProfileOrPrivacy} className="mt-5 space-y-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Your Name
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Public Username (<span className="font-mono">@handle</span>)
                      </label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-[var(--brand-primary)]">
                          @
                        </span>
                        <input
                          type="text"
                          value={username}
                          onChange={(e) =>
                            setUsername(e.target.value.replace(/^@+/, "").replace(/\s+/g, "").toLowerCase())
                          }
                          placeholder="ali"
                          className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-7 pr-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Private Phone Number <span className="text-[10px] text-slate-400">(Hidden from users)</span>
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+92 300 1234567"
                        className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Age (عمر)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={120}
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        placeholder="e.g. 22"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Gender (جینڈر)
                      </label>
                      <select
                        value={gender}
                        onChange={(e) =>
                          setGender(e.target.value as "male" | "female" | "other" | "")
                        }
                        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      >
                        <option value="">Not specified</option>
                        <option value="male">Male (مرد)</option>
                        <option value="female">Female (عورت)</option>
                        <option value="other">Other</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        About / Bio
                      </label>
                      <input
                        type="text"
                        value={about}
                        onChange={(e) => setAbout(e.target.value)}
                        placeholder={`Hey there! I am using ${brandName}.`}
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-medium text-slate-700">
                      Fallback Avatar Color
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {AVATAR_COLORS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Color ${hex}`}
                          onClick={() => setAvatarColor(hex)}
                          className={`h-8 w-8 rounded-full border-2 ${
                            avatarColor === hex ? "border-slate-900 scale-110" : "border-white"
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>

                  {error && <p className="text-xs font-medium text-red-700">{error}</p>}

                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : saved ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : null}
                    <span>{saved ? "Saved" : "Save Profile"}</span>
                  </button>
                </form>

                {onToggleDeviceRemember && (
                  <div className="mt-6 rounded-xl border border-teal-200 bg-[var(--brand-soft)]/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Always Stay Signed In (Auto-Open App)
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                          {deviceSaved
                            ? "Your account session is saved on this device. Closing and reopening opens the app directly without asking for Gmail/password."
                            : "Turn this ON to save your login on this device so reopening the app skips Sign In."}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={rememberBusy}
                        onClick={async () => {
                          setRememberBusy(true);
                          setError(null);
                          try {
                            await onToggleDeviceRemember(!deviceSaved);
                          } catch (err) {
                            setError(
                              err instanceof Error
                                ? err.message
                                : "Could not update saved device preference."
                            );
                          } finally {
                            setRememberBusy(false);
                          }
                        }}
                        className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                          deviceSaved
                            ? "bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-deep)]"
                            : "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                        }`}
                      >
                        {rememberBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <KeyRound className="h-3.5 w-3.5" />
                        )}
                        <span>{deviceSaved ? "Saved Always (ON)" : "Enable Auto-Login"}</span>
                      </button>
                    </div>
                  </div>
                )}

                {currentUser.personalInviteCode && (
                  <div className="mt-6 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)]/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Your Saved Rejoin Invite Code
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                          Save this code — if you ever leave the app, enter your Gmail/Phone + this code to restore all your chats.
                        </p>
                        <p className="mt-1.5 font-mono text-sm font-bold text-[var(--brand-primary)]">
                          {currentUser.personalInviteCode}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(currentUser.personalInviteCode!);
                            setCopiedInvite(true);
                            setTimeout(() => setCopiedInvite(false), 1800);
                          } catch {
                            // ignore
                          }
                        }}
                        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--brand-border)] bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-[var(--brand-primary)] hover:bg-[var(--brand-soft)]"
                      >
                        {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedInvite ? "Code Copied" : "Copy Code"}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Account Controls (Log Out &amp; Leave App)
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Sign out or leave {brandName} anytime. Your profile, personal invite code, and ALL previous chats stay 100% saved so you can rejoin anytime.
                    </p>
                  </div>

                  {deleteError && <p className="text-xs font-medium text-red-700">{deleteError}</p>}

                  {!confirmDeleteAccount ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Log Out</span>
                      </button>

                      {onDeleteAccount ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setConfirmDeleteAccount(true);
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Leave App (Keep Data Safe)</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500">
                          Admin master account stays active.
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2.5">
                      <p className="text-xs font-semibold text-amber-950">
                        Leave {brandName} now? Your profile, invite code, and ALL chats will stay saved permanently — rejoin anytime using your Gmail/Phone + Invite Code.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={deletingAccount}
                          onClick={async () => {
                            if (!onDeleteAccount) return;
                            setDeletingAccount(true);
                            setDeleteError(null);
                            try {
                              await onDeleteAccount();
                            } catch (err) {
                              setDeleteError(
                                err instanceof Error ? err.message : "Could not leave app."
                              );
                              setDeletingAccount(false);
                            }
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                        >
                          {deletingAccount ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <LogOut className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {deletingAccount ? "Leaving..." : "Yes, Leave & Keep Data Safe"}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingAccount}
                          onClick={() => setConfirmDeleteAccount(false)}
                          className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Call Ringtones (Lofi, Shorts, Drama OST & Custom Upload) */}
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--brand-primary)]">
                      Call Ringtones ({CALL_RINGTONE_PRESETS.length} OST &amp; Lofi Tones)
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Ringtone that plays for incoming &amp; outgoing audio/video calls.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]">
                      <Upload className="h-3 w-3" />
                      <span>Upload MP3/Audio</span>
                      <input
                        type="file"
                        accept="audio/*"
                        className="sr-only"
                        onChange={handleCustomRingtoneUpload}
                      />
                    </label>
                    {playingRingId && (
                      <button
                        type="button"
                        onClick={() => {
                          stopActiveCustomRingtoneAudio();
                          setPlayingRingId(null);
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-bold text-white"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span>Stop</span>
                      </button>
                    )}
                  </div>
                </div>

                {customRingtone && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                      selectedCallRing === "custom-ringtone"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/60 ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectCallRingtone("custom-ringtone")}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          selectedCallRing === "custom-ringtone"
                            ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                            : "border-slate-300 dark:border-slate-600"
                        }`}
                      >
                        {selectedCallRing === "custom-ringtone" && <Check className="h-3 w-3" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                          Custom Ringtone: {customRingtone.name}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                          Uploaded from your device
                        </span>
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handlePreviewCallRingtone("custom-ringtone")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {playingRingId === "custom-ringtone" ? (
                          <>
                            <Square className="h-3 w-3 text-red-500" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 text-[var(--brand-primary)]" />
                            <span>Play</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label="Remove custom ringtone"
                        onClick={() => {
                          stopActiveCustomRingtoneAudio();
                          setSavedCustomRingtone(null, null);
                          setCustomRingtone(null);
                          if (selectedCallRing === "custom-ringtone") {
                            setSelectedCallRing(CALL_RINGTONE_PRESETS[0].id);
                            setSavedCallRingtoneId(CALL_RINGTONE_PRESETS[0].id);
                          }
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {CALL_RINGTONE_PRESETS.map((ring) => {
                    const isSelected = selectedCallRing === ring.id;
                    const isPlaying = playingRingId === ring.id;
                    return (
                      <div
                        key={ring.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-3 transition ${
                          isSelected
                            ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/60 text-slate-900 dark:text-white ring-1 ring-[var(--brand-primary)]"
                            : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectCallRingtone(ring.id)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              isSelected
                                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                                : "border-slate-300 dark:border-slate-600"
                            }`}
                          >
                            {isSelected && <Check className="h-3 w-3" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                              {ring.name}
                            </span>
                            <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {ring.description}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePreviewCallRingtone(ring.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                          title="Preview Call Ringtone"
                        >
                          {isPlaying ? (
                            <>
                              <Square className="h-3 w-3 text-red-500" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3 text-[var(--brand-primary)]" />
                              <span>Play</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 1B. Color Themes */}
          {activeTab === "themes" && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                  <Palette className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    Color-Graded Themes &amp; Chat Wallpaper
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Choose Light/Dark mode, set your personal photo from gallery as chat wallpaper, or pick designer color themes.
                  </p>
                </div>
              </div>

              {/* 0. App Language Selector */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[var(--brand-primary)]" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {t("appLanguage")} (English, اردو, हिन्दी, Roman Urdu &amp; More)
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {APP_LANGUAGES.map((opt) => {
                    const active = language === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => setLanguage(opt.code)}
                        className={`flex flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                          active
                            ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)] ring-1 ring-[var(--brand-primary)]"
                            : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-400"
                        }`}
                      >
                        <span className="text-xs font-bold">{opt.nativeName}</span>
                        <span className="text-[10px] opacity-70">{opt.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1. Dark & Light Mode Switcher */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2">
                <span className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  {t("appearanceMode")}
                </span>
                <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => handleColorModeChange("light")}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 transition border ${
                      colorMode === "light"
                        ? "border-[var(--brand-primary)] bg-white text-slate-900 shadow-sm ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900"
                    }`}
                  >
                    <Sun className="h-4 w-4 text-amber-500" />
                    <span>Light Mode</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleColorModeChange("dark")}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 transition border ${
                      colorMode === "dark"
                        ? "border-[var(--brand-primary)] bg-slate-950 text-white shadow-sm ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-white"
                    }`}
                  >
                    <Moon className="h-4 w-4 text-indigo-400" />
                    <span>Dark Mode</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleColorModeChange("auto")}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 transition border ${
                      colorMode === "auto"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-sm ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900"
                    }`}
                  >
                    <Palette className="h-4 w-4" />
                    <span>Theme Default</span>
                  </button>
                </div>
              </div>

              {/* 2. Custom Photo Wallpaper from Gallery */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Custom Chat Background (Pick from Gallery)
                  </span>
                  {customWallpaper && (
                    <button
                      type="button"
                      onClick={handleRemoveCustomWallpaper}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove Custom Photo</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <input
                    ref={wallpaperInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleWallpaperFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => wallpaperInputRef.current?.click()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-90"
                  >
                    <Upload className="h-4 w-4" />
                    <span>{customWallpaper ? "Change Photo from Gallery" : "Choose Photo from Gallery"}</span>
                  </button>

                  {customWallpaper ? (
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-16 overflow-hidden rounded-xl border-2 border-[var(--brand-primary)] shadow-sm">
                        <img src={customWallpaper} alt="Custom Background" className="h-full w-full object-cover" />
                      </div>
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Custom photo active as chat wallpaper!
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Upload any family photo, scenic shot or wallpaper from your device to display in all chats.
                    </p>
                  )}
                </div>
              </div>

              {/* Sub-Navigation for Themes, 50 Wallpapers, 20 Fonts, 10 Animations */}
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/90 p-1.5">
                {([
                  { id: "themes", label: `Color Themes (${APP_COLOR_THEMES.length})` },
                  { id: "wallpapers", label: `Wallpapers (${APP_WALLPAPER_PRESETS.length})` },
                  { id: "fonts", label: `Fonts (${APP_FONT_PRESETS.length})` },
                  { id: "animations", label: `Animations (${APP_ANIMATION_THEMES.length})` },
                ] as const).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setAppearanceSection(sub.id)}
                    className={`flex-1 min-w-[110px] rounded-lg px-3 py-2 text-xs font-bold transition whitespace-nowrap ${
                      appearanceSection === sub.id
                        ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                        : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>

              {appearanceSection === "themes" && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => onSelectUserTheme?.("platform")}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                      userThemeChoice === "platform"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Follow Admin Global Theme (Default)
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Automatically matches whenever the Admin changes the {brandName} color theme.
                      </p>
                    </div>
                    {userThemeChoice === "platform" && (
                      <Check className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
                    )}
                  </button>

                  {([
                    { label: "Designer Wallpaper Themes", items: APP_COLOR_THEMES.filter((t) => Boolean(t.wallpaperUrl)) },
                    { label: "Light Color-Graded Themes", items: APP_COLOR_THEMES.filter((t) => !t.isDark && !t.wallpaperUrl) },
                    { label: "Dark Color-Graded Themes", items: APP_COLOR_THEMES.filter((t) => t.isDark && !t.wallpaperUrl) },
                  ] as const).map((group) => (
                    <div key={group.label} className="space-y-2.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {group.label}
                      </p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {group.items.map((t) => {
                          const selected = userThemeChoice === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => onSelectUserTheme?.(t.id)}
                              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                                selected
                                  ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                                  : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:border-slate-300"
                              }`}
                            >
                              {t.wallpaperUrl ? (
                                <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/15 shadow-xs">
                                  <img
                                    src={t.wallpaperUrl}
                                    alt={t.name}
                                    className="h-full w-full object-cover"
                                  />
                                  {selected && (
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                                      <Check className="h-4 w-4 text-white" />
                                    </span>
                                  )}
                                </span>
                              ) : (
                                <span
                                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-black/10 shadow-xs"
                                  style={{ background: t.gradient }}
                                >
                                  {selected && <Check className="h-4 w-4 text-white" />}
                                </span>
                              )}
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-2">
                                  <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                                    {t.name}
                                  </span>
                                  <span className="rounded bg-slate-200/80 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                                    {t.wallpaperUrl ? (t.isDark ? "Wallpaper · Dark" : "Wallpaper") : t.isDark ? "Dark" : "Light"}
                                  </span>
                                </span>
                                <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">
                                  {t.tagline}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {appearanceSection === "wallpapers" && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => onSelectUserWallpaper?.("platform")}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                      userWallpaperChoice === "platform"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Follow Admin Default Wallpaper
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Currently: {platformConfig.wallpaperId || DEFAULT_WALLPAPER_ID}
                      </p>
                    </div>
                    {userWallpaperChoice === "platform" && (
                      <Check className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
                    )}
                  </button>

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setWallpaperCat("all")}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                        wallpaperCat === "all"
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      All ({APP_WALLPAPER_PRESETS.length})
                    </button>
                    {WALLPAPER_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setWallpaperCat(cat.id)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                          wallpaperCat === cat.id
                            ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                            : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {APP_WALLPAPER_PRESETS.filter(
                      (w) => wallpaperCat === "all" || w.category === wallpaperCat
                    ).map((wp) => {
                      const selected = userWallpaperChoice === wp.id;
                      return (
                        <button
                          key={wp.id}
                          type="button"
                          onClick={() => {
                            onSelectUserWallpaper?.(wp.id);
                          }}
                          className={`group overflow-hidden rounded-xl border text-left transition ${
                            selected
                              ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]"
                              : "border-slate-200 dark:border-slate-700 hover:border-slate-400"
                          }`}
                        >
                          <div
                            className="relative h-20 w-full"
                            style={{
                              backgroundImage: wp.imageUrl
                                ? `url(${wp.imageUrl})`
                                : wp.previewCss,
                              backgroundColor: wp.isDark ? "#0F172A" : "#F8FAFC",
                              backgroundSize: "cover",
                              backgroundPosition: "center",
                            }}
                          >
                            {selected && (
                              <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--brand-primary)] text-white shadow">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <div className="bg-white dark:bg-slate-900 px-2.5 py-2">
                            <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                              {wp.name}
                            </p>
                            <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {wp.tagline}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {appearanceSection === "fonts" && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectUserFont?.("platform");
                      applyFontToDocument(platformConfig.fontId || DEFAULT_FONT_ID);
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                      userFontChoice === "platform"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Follow Admin Default Font
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Currently: {platformConfig.fontId || DEFAULT_FONT_ID}
                      </p>
                    </div>
                    {userFontChoice === "platform" && (
                      <Check className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
                    )}
                  </button>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {APP_FONT_PRESETS.map((f) => {
                      const selected = userFontChoice === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            onSelectUserFont?.(f.id);
                            applyFontToDocument(f.id);
                          }}
                          className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition ${
                            selected
                              ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                              : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:border-slate-300"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p
                              style={{ fontFamily: f.displayStack }}
                              className="truncate text-sm font-bold text-slate-900 dark:text-slate-100"
                            >
                              {f.name} — {f.sampleText}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {f.category}
                            </p>
                          </div>
                          {selected && (
                            <Check className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {appearanceSection === "animations" && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectUserAnim?.("platform");
                      applyAnimationThemeToDocument(
                        platformConfig.animationThemeId || DEFAULT_ANIMATION_THEME_ID
                      );
                    }}
                    className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                      userAnimChoice === "platform"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Follow Admin Default Animation Theme
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Currently: {platformConfig.animationThemeId || DEFAULT_ANIMATION_THEME_ID}
                      </p>
                    </div>
                    {userAnimChoice === "platform" && (
                      <Check className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
                    )}
                  </button>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {APP_ANIMATION_THEMES.map((anim) => {
                      const selected = userAnimChoice === anim.id;
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          onClick={() => {
                            onSelectUserAnim?.(anim.id);
                            applyAnimationThemeToDocument(anim.id);
                          }}
                          className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
                            selected
                              ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                              : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:border-slate-300"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                              {anim.name}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              {anim.tagline}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-md bg-slate-200/70 dark:bg-slate-700 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200">
                            {anim.badge}
                          </span>
                          {selected && (
                            <Check className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 2. Privacy */}
          {activeTab === "privacy" && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-200 pb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                  <Shield className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    {brandName} Privacy Settings
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Control who sees your online status, DP & banner, and blue read ticks.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveProfileOrPrivacy} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Last Seen & Online
                  </label>
                  <select
                    value={privacy.lastSeenVisibility}
                    onChange={(e) =>
                      setPrivacy((p) => ({
                        ...p,
                        lastSeenVisibility:
                          e.target.value === "nobody" ? "nobody" : "everyone",
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="everyone">Everyone</option>
                    <option value="nobody">Nobody (Hide Online & Last Seen)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Profile Photo (DP) & Cover Banner
                  </label>
                  <select
                    value={privacy.profilePhotoVisibility}
                    onChange={(e) =>
                      setPrivacy((p) => ({
                        ...p,
                        profilePhotoVisibility:
                          e.target.value === "nobody" ? "nobody" : "everyone",
                      }))
                    }
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="everyone">Everyone</option>
                    <option value="nobody">Nobody (Hide DP & Banner)</option>
                  </select>
                </div>

                <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--brand-canvas)] px-4 py-3 border border-slate-200 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Read Receipts (Blue Ticks)
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      If turned off, others will not see blue ticks when you read their messages.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={privacy.readReceipts}
                    onChange={(e) =>
                      setPrivacy((p) => ({ ...p, readReceipts: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[var(--brand-primary)]"
                  />
                </label>

                {error && <p className="text-xs font-medium text-red-700">{error}</p>}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : saved ? (
                    <Check className="h-4 w-4" />
                  ) : null}
                  <span>{saved ? "Privacy Saved" : "Save Privacy Settings"}</span>
                </button>
              </form>
            </section>
          )}

          {/* 3. App Lock */}
          {activeTab === "app_lock" && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">App Lock</h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {currentUser.appLockEnabled
                        ? "App Lock is ON. Lock the screen anytime or after inactivity."
                        : `Require a password to open ${brandName}.`}
                    </p>
                  </div>
                </div>

                {currentUser.appLockEnabled && (
                  <button
                    type="button"
                    onClick={onLockAppNow}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--brand-deep)]"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>Lock App Now</span>
                  </button>
                )}
              </div>

              {!showAppRecoveryInputs ? (
                <form onSubmit={(e) => handleSaveAppLock(e, true)} className="space-y-4">
                  {currentUser.hasAppLockPin && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Current App Lock Password
                      </label>
                      <div className="relative">
                        <input
                          type={showAppCurrentPin ? "text" : "password"}
                          required
                          value={appLockCurrentPin}
                          onChange={(e) => setAppLockCurrentPin(e.target.value)}
                          placeholder="Enter current App Lock password"
                          className="h-10 w-full rounded-lg border border-slate-300 px-3 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAppCurrentPin((v) => !v)}
                          aria-label={showAppCurrentPin ? "Hide password" : "Show password"}
                          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                        >
                          {showAppCurrentPin ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      {currentUser.hasAppLockPin
                        ? "New App Lock Password (leave blank to keep current)"
                        : "Create App Lock Password (4+ characters)"}
                    </label>
                    <div className="relative">
                      <input
                        type={showAppNewPin ? "text" : "password"}
                        required={!currentUser.hasAppLockPin}
                        minLength={4}
                        value={appLockNewPin}
                        onChange={(e) => setAppLockNewPin(e.target.value)}
                        placeholder="Enter App Lock password"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAppNewPin((v) => !v)}
                        aria-label={showAppNewPin ? "Hide password" : "Show password"}
                        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        {showAppNewPin ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700">
                      Automatically Lock After Inactivity
                    </label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { value: 0, label: "Manual Only" },
                          { value: 1, label: "1 Minute" },
                          { value: 5, label: "5 Minutes" },
                          { value: 15, label: "15 Minutes" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleUpdateTimeoutOnly(opt.value)}
                          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                            appLockTimeout === opt.value
                              ? "bg-[var(--brand-primary)] text-white"
                              : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={appLockBusy}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>
                        {currentUser.appLockEnabled
                          ? "Save App Lock Password"
                          : "Enable App Lock"}
                      </span>
                    </button>

                    {currentUser.appLockEnabled && (
                      <button
                        type="button"
                        disabled={appLockBusy}
                        onClick={(e) => handleSaveAppLock(e, false)}
                        className="inline-flex h-10 items-center rounded-lg border border-red-200 px-3.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        Turn Off App Lock
                      </button>
                    )}

                    {currentUser.hasAppLockPin && (
                      <button
                        type="button"
                        disabled={appLockBusy}
                        onClick={handleForgotAppLock}
                        className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                      >
                        Forgot App Lock Password?
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <form onSubmit={handleResetAppLockWithCode} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Admin Recovery Code
                    </label>
                    <input
                      type="text"
                      required
                      value={appRecoveryCode}
                      onChange={(e) => setAppRecoveryCode(e.target.value)}
                      placeholder="Enter recovery code from Admin"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      New App Lock Password
                    </label>
                    <div className="relative">
                      <input
                        type={showAppNewPin ? "text" : "password"}
                        required
                        minLength={4}
                        value={appLockNewPin}
                        onChange={(e) => setAppLockNewPin(e.target.value)}
                        placeholder="Choose new password"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAppNewPin((v) => !v)}
                        aria-label={showAppNewPin ? "Hide password" : "Show password"}
                        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        {showAppNewPin ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={appLockBusy}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>Reset App Lock Password</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAppRecoveryInputs(false)}
                      className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline"
                    >
                      Back
                    </button>
                  </div>
                </form>
              )}

              {appLockNotice && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900">
                  {appLockNotice}
                </div>
              )}
              {appLockError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
                  {appLockError}
                </div>
              )}
            </section>
          )}

          {/* 4. Chat Lock Password Management */}
          {activeTab === "chat_lock" && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                    <Lock className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                      Chat Lock Password
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {currentUser.hasChatLockPin
                        ? "Chat Lock is active. Change your password or request Admin reset if forgotten."
                        : "Set a password to lock specific chats into your Locked Chats folder."}
                    </p>
                  </div>
                </div>

                {currentUser.hasChatLockPin && (
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={handleForgotChatPin}
                    className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                  >
                    Forgot Lock Password?
                  </button>
                )}
              </div>

              {!showRecoveryInputs ? (
                <form onSubmit={handleSaveChatPin} className="space-y-3">
                  {currentUser.hasChatLockPin && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Current Lock Password
                      </label>
                      <div className="relative">
                        <input
                          type={showCurrentPin ? "text" : "password"}
                          required
                          value={currentPin}
                          onChange={(e) => setCurrentPin(e.target.value)}
                          placeholder="Enter current lock password"
                          className="h-10 w-full rounded-lg border border-slate-300 px-3 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPin((v) => !v)}
                          aria-label={showCurrentPin ? "Hide password" : "Show password"}
                          className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                        >
                          {showCurrentPin ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      {currentUser.hasChatLockPin
                        ? "New Chat Lock Password"
                        : "Create Chat Lock Password (4+ characters)"}
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPin ? "text" : "password"}
                        required
                        minLength={4}
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value)}
                        placeholder="Enter lock password"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPin((v) => !v)}
                        aria-label={showNewPin ? "Hide password" : "Show password"}
                        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        {showNewPin ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={pinBusy}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>
                        {currentUser.hasChatLockPin
                          ? "Update Lock Password"
                          : "Save Chat Lock Password"}
                      </span>
                    </button>

                    {currentUser.hasChatLockPin && (
                      <button
                        type="button"
                        onClick={() => setShowRecoveryInputs(true)}
                        className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100 underline"
                      >
                        Enter Admin Recovery Code
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <form onSubmit={handleResetChatWithCode} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Admin Recovery Access Code
                    </label>
                    <input
                      type="text"
                      required
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder="Enter recovery code from Admin"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      New Chat Lock Password
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPin ? "text" : "password"}
                        required
                        minLength={4}
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value)}
                        placeholder="Choose new password"
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPin((v) => !v)}
                        aria-label={showNewPin ? "Hide password" : "Show password"}
                        className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        {showNewPin ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={pinBusy}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                    >
                      Reset Lock Password
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRecoveryInputs(false)}
                      className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline"
                    >
                      Back
                    </button>
                  </div>
                </form>
              )}

              {pinNotice && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900">
                  {pinNotice}
                </div>
              )}
              {pinError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
                  {pinError}
                </div>
              )}
            </section>
          )}

          {/* 5. Notifications & Sounds */}
          {activeTab === "notifications" && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
              <div className="flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                  <Bell className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    Notifications &amp; Sounds ({NOTIFICATION_SOUND_PRESETS.length - 1} Tones)
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Choose your custom notification tone for messages, calls, and AI alerts.
                  </p>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-xl bg-[var(--brand-canvas)] px-4 py-3.5 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Incoming Message &amp; Call Chime
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Play selected notification sound when new messages, calls, or AI alerts arrive.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={onToggleSound}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
              </label>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Select Alert Tone &amp; Preview
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {NOTIFICATION_SOUND_PRESETS.map((preset) => {
                    const isSelected = selectedSoundId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                          isSelected
                            ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                            : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSoundId?.(preset.id);
                            if (preset.id !== "silent") {
                              playNotificationSoundById(preset.id);
                            }
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              isSelected
                                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                                : "border-slate-300 dark:border-slate-600"
                            }`}
                          >
                            {isSelected && <Check className="h-3 w-3" />}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                              {preset.name}
                            </span>
                            <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {preset.description}
                            </span>
                          </span>
                        </button>
                        {preset.id !== "silent" && (
                          <button
                            type="button"
                            onClick={() => playNotificationSoundById(preset.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                            title={`Test ${preset.name}`}
                          >
                            <Volume2 className="h-3 w-3 text-[var(--brand-primary)]" />
                            <span>Test</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 6. Help, App Version & Updates */}
          {activeTab === "help" && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                    <HelpCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">{brandName}</h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{platformConfig.appTagline}</p>
                  </div>
                </div>
                <span className="rounded-lg bg-[var(--brand-soft)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--brand-primary)]">
                  v{platformConfig.appVersion || "0.1"}
                </span>
              </div>

              <PWAInstallBanner
                variant="settings"
                appName={brandName}
                accentColor={platformConfig.accentColor}
              />

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 text-xs text-slate-700 dark:text-slate-300 space-y-2">
                {!currentUser.email.endsWith("@phone.local") && (
                  <p>
                    <span className="font-semibold">Account Gmail / Email:</span>{" "}
                    <span className="font-mono">{currentUser.email}</span>
                  </p>
                )}
                {currentUser.phone && (
                  <p>
                    <span className="font-semibold">Phone Number:</span>{" "}
                    <span className="font-mono">{currentUser.phone}</span>
                  </p>
                )}
                {currentUser.personalInviteCode && (
                  <p>
                    <span className="font-semibold">Personal Invite Code:</span>{" "}
                    <span className="font-mono font-bold text-[var(--brand-primary)]">
                      {currentUser.personalInviteCode}
                    </span>
                  </p>
                )}
                <p>
                  <span className="font-semibold">Role:</span>{" "}
                  {currentUser.role === "admin" ? "Platform Admin (Asad Kharal)" : "Member"}
                </p>
                <p>
                  <span className="font-semibold">Access Validity:</span>{" "}
                  <span className="font-mono">{expiryText}</span>
                </p>
                <p>
                  <span className="font-semibold">App Version:</span>{" "}
                  <span className="font-mono">v{platformConfig.appVersion || "0.1"}</span>
                </p>
                <p>
                  <span className="font-semibold">App Lock:</span>{" "}
                  {currentUser.appLockEnabled ? "Enabled" : "Off"}
                </p>
                <p>
                  <span className="font-semibold">Locked Chats:</span>{" "}
                  {currentUser.lockedChatIds?.length || 0}
                </p>
              </div>

              {appUpdates.length > 0 && (
                <div className="rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)]/50 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--brand-soft-text)]">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>What&apos;s Updated (Recent Changes)</span>
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Users &amp; Chats Always Safe
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                    {appUpdates.slice(0, 4).map((upd) => (
                      <div key={upd.id} className="py-2 text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {upd.title}
                          </span>
                          {upd.version && (
                            <span className="font-mono text-[10px] font-bold text-[var(--brand-primary)]">
                              v{upd.version}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                          {upd.body}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={updatingApp}
                  onClick={() => {
                    if (onApplyAppUpdate) {
                      onApplyAppUpdate();
                    } else {
                      setUpdateCheckMessage(
                        `Reloading latest v${platformConfig.appVersion || "0.1"}...`
                      );
                      window.location.reload();
                    }
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${updatingApp ? "animate-spin" : ""}`} />
                  <span>
                    {updatingApp
                      ? "Restarting App..."
                      : hasAppUpdate
                      ? `Update & Restart App (v${platformConfig.appVersion})`
                      : "Update & Restart App"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenUpdates}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>View Release Notes &amp; Statuses</span>
                </button>

                {onOpenSupport && (
                  <button
                    type="button"
                    onClick={onOpenSupport}
                    className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--brand-primary)] bg-[var(--brand-soft)] px-4 text-xs font-bold text-[var(--brand-soft-text)] hover:opacity-90"
                  >
                    <LifeBuoy className="h-3.5 w-3.5" />
                    <span>Contact Support (Admin AI)</span>
                  </button>
                )}
              </div>

              {updateCheckMessage && (
                <p className="text-xs font-medium text-emerald-700">{updateCheckMessage}</p>
              )}

              <p className="pt-2 text-center text-xs text-slate-500">
                Made by Asad Kharal · All Rights Reserved 2026
              </p>
            </section>
          )}
        </div>
      </main>

      {pendingAdjust && (
        <ImageAdjusterModal
          file={pendingAdjust.file}
          mode={pendingAdjust.mode}
          title={
            pendingAdjust.mode === "dp"
              ? "Adjust & Crop Profile Photo (DP)"
              : "Adjust & Crop Profile Banner"
          }
          onConfirm={handleConfirmAdjustedImage}
          onCancel={() => setPendingAdjust(null)}
        />
      )}
    </div>
  );
};
