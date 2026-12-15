import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  Film,
  Globe,
  Image as ImageIcon,
  LifeBuoy,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  Palette,
  Play,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trash2,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { APP_LANGUAGES, useAppLanguage } from "../contexts/LanguageContext";
import { AuthUser, PlatformConfig } from "../types";
import {
  CALL_RINGTONE_PRESETS,
  getSavedCallRingtoneId,
  playCallRingtoneMelody,
  setSavedCallRingtoneId,
} from "../utils/notificationSounds";
import {
  AppThemePreset,
  applyThemeToDocument,
  getAppColorMode,
  getCustomGalleryWallpaper,
  setAppColorMode,
  setCustomGalleryWallpaper,
} from "../utils/themes";

interface FeaturesSidebarDrawerProps {
  open: boolean;
  onClose: () => void;
  currentUser: AuthUser;
  platformConfig: PlatformConfig;
  currentTheme: AppThemePreset;
  activeSection: string;
  onNavigateSection: (section: "chats" | "status" | "niches" | "media" | "contacts" | "admin" | "profile") => void;
  onOpenAi: () => void;
  onOpenSupport: () => void;
  onOpenShareModal: () => void;
  onLockApp: () => void;
  onSignOut: () => void;
  unreadCount?: number;
  pendingAdminCount?: number;
}

export const FeaturesSidebarDrawer: React.FC<FeaturesSidebarDrawerProps> = ({
  open,
  onClose,
  currentUser,
  platformConfig,
  currentTheme,
  activeSection,
  onNavigateSection,
  onOpenAi,
  onOpenSupport,
  onOpenShareModal,
  onLockApp,
  onSignOut,
  unreadCount = 0,
  pendingAdminCount = 0,
}) => {
  const { language, setLanguage, isRtl, t } = useAppLanguage();
  const [colorMode, setColorModeState] = useState<"light" | "dark" | "auto">(() => getAppColorMode());
  const [customWallpaper, setCustomWallpaperState] = useState<string | null>(() => getCustomGalleryWallpaper());
  const [selectedCallRing, setSelectedCallRing] = useState<string>(() => getSavedCallRingtoneId());
  const [playingRingId, setPlayingRingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setColorModeState(getAppColorMode());
      setCustomWallpaperState(getCustomGalleryWallpaper());
      setSelectedCallRing(getSavedCallRingtoneId());
    }
  }, [open]);

  if (!open) return null;

  const handleColorModeChange = (mode: "light" | "dark" | "auto") => {
    setColorModeState(mode);
    setAppColorMode(mode);
    applyThemeToDocument(currentTheme);
  };

  const handleWallpaperFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomWallpaperState(reader.result);
        setCustomGalleryWallpaper(reader.result);
        applyThemeToDocument(currentTheme);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveCustomWallpaper = () => {
    setCustomWallpaperState(null);
    setCustomGalleryWallpaper(null);
    applyThemeToDocument(currentTheme);
  };

  const handlePreviewCallRingtone = (ringId: string) => {
    if (playingRingId === ringId) {
      setPlayingRingId(null);
      return;
    }
    setPlayingRingId(ringId);
    playCallRingtoneMelody(ringId);
    setTimeout(() => {
      setPlayingRingId((curr) => (curr === ringId ? null : curr));
    }, 3500);
  };

  const handleSelectCallRingtone = (ringId: string) => {
    setSelectedCallRing(ringId);
    setSavedCallRingtoneId(ringId);
    handlePreviewCallRingtone(ringId);
  };

  const navItems = [
    {
      id: "chats" as const,
      label: t("nav_chats"),
      desc: "Direct messages, team rooms & media",
      icon: MessageCircle,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    {
      id: "media" as const,
      label: t("nav_media"),
      desc: "Video maker, photo maker & gallery transformer",
      icon: Film,
      highlight: true,
    },
    {
      id: "niches" as const,
      label: t("nav_niches"),
      desc: "Viral creator niches & live AI research",
      icon: TrendingUp,
    },
    {
      id: "status" as const,
      label: t("nav_status"),
      desc: "24h stories, app updates & changelogs",
      icon: Sparkles,
    },
    {
      id: "contacts" as const,
      label: t("nav_contacts"),
      desc: "Members directory, public chat rooms & groups",
      icon: Users,
    },
    ...(currentUser.role === "admin"
      ? [
          {
            id: "admin" as const,
            label: t("nav_admin"),
            desc: "Full app controls, user management & updates",
            icon: ShieldCheck,
            badge: pendingAdminCount > 0 ? pendingAdminCount : undefined,
          },
        ]
      : []),
    {
      id: "profile" as const,
      label: t("settingsTitle"),
      desc: "Language, themes, privacy, security & account",
      icon: Palette,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex bg-slate-950/60 backdrop-blur-xs transition-opacity"
      onClick={onClose}
    >
      <div
        dir={isRtl ? "rtl" : "ltr"}
        className="relative flex h-full w-[88vw] max-w-sm sm:max-w-md flex-col overflow-y-auto bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl transition-transform"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div
          style={{
            background: "var(--brand-header-gradient, linear-gradient(135deg, var(--brand-deep), var(--brand-primary)))",
          }}
          className="flex items-center justify-between p-4 text-white shrink-0"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 shadow-inner">
              <Sparkles className="h-6 w-6 text-teal-200" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-display text-base font-extrabold tracking-tight">
                  {platformConfig.appName || "SM AUTOMATIONS"}
                </h2>
                <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
                  v{platformConfig.appVersion || "0.1"}
                </span>
              </div>
              <p className="truncate text-xs text-teal-100/90">
                {t("featuresQuickControls")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close features sidebar"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Quick User Card */}
        <div className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white font-bold text-sm shadow-sm"
                style={{ backgroundColor: currentUser.avatarColor || "var(--brand-primary)" }}
              >
                {(currentUser.name || "U").slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                  {currentUser.name}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {currentUser.email}
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                currentUser.role === "admin"
                  ? "bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200"
                  : "bg-teal-100 text-teal-900 dark:bg-teal-900/60 dark:text-teal-200"
              }`}
            >
              {currentUser.role}
            </span>
          </div>
        </div>

        {/* Quick Toggles: App Language, Light/Dark Mode, Custom Chat Wallpaper & Ringtone */}
        <div className="border-b border-slate-100 dark:border-slate-800 p-4 space-y-4">
          {/* 0. Global App Language Switcher */}
          <div>
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              <Globe className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              <span>{t("appLanguage")}</span>
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {APP_LANGUAGES.map((opt) => {
                const active = language === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLanguage(opt.code)}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)] ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400"
                    }`}
                  >
                    <span className="truncate">{opt.nativeName}</span>
                    <span className="text-[10px] opacity-70">{opt.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 1. Dark & Light Theme Switch */}
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              {t("appearanceMode")}
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleColorModeChange("light")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  colorMode === "light"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                <Sun className="h-3.5 w-3.5 text-amber-500" />
                <span>{t("light")}</span>
              </button>
              <button
                type="button"
                onClick={() => handleColorModeChange("dark")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  colorMode === "dark"
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-white"
                }`}
              >
                <Moon className="h-3.5 w-3.5 text-indigo-400" />
                <span>{t("dark")}</span>
              </button>
              <button
                type="button"
                onClick={() => handleColorModeChange("auto")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  colorMode === "auto"
                    ? "bg-[var(--brand-primary)] text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                <span>{t("theme")}</span>
              </button>
            </div>
          </div>

          {/* 2. Gallery Photo Chat Wallpaper */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {t("chatThemePhoto")}
              </span>
              {customWallpaper && (
                <button
                  type="button"
                  onClick={handleRemoveCustomWallpaper}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Reset Default</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleWallpaperFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
              >
                <ImageIcon className="h-4 w-4 text-[var(--brand-primary)]" />
                <span>{customWallpaper ? "Change Gallery Photo" : "Set Photo from Gallery"}</span>
              </button>
              {customWallpaper && (
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs">
                  <img src={customWallpaper} alt="Custom Wallpaper" className="h-full w-full object-cover" />
                </div>
              )}
            </div>
          </div>

          {/* 3. Pakistani Drama Call Ringtone */}
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              {t("dramaRingtones")}
            </span>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {CALL_RINGTONE_PRESETS.map((ring) => {
                const isSelected = selectedCallRing === ring.id;
                const isPlaying = playingRingId === ring.id;
                return (
                  <div
                    key={ring.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2 text-xs transition ${
                      isSelected
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/60 text-slate-900 dark:text-white"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectCallRingtone(ring.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <p className="font-bold truncate">{ring.name}</p>
                      <p className="text-[10px] text-slate-500 truncate">{ring.description}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePreviewCallRingtone(ring.id)}
                      title="Preview Pakistani Drama Ringtone"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-primary)] text-white hover:opacity-90"
                    >
                      {isPlaying ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Feature Navigation List */}
        <div className="flex-1 p-3 space-y-1">
          <span className="block px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {t("allFeatures")}
          </span>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigateSection(item.id);
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition ${
                  isActive
                    ? "bg-[var(--brand-primary)] text-white font-semibold shadow-xs"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-[var(--brand-soft)] text-[var(--brand-primary)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{item.label}</p>
                    <p
                      className={`text-[10px] truncate ${
                        isActive ? "text-white/80" : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {item.desc}
                    </p>
                  </div>
                </div>

                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold ${
                      isActive ? "bg-white text-[var(--brand-primary)]" : "bg-[var(--brand-primary)] text-white"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Extra Quick Action Buttons */}
        <div className="border-t border-slate-100 dark:border-slate-800 p-4 space-y-2">
          <button
            type="button"
            onClick={() => {
              onOpenAi();
              onClose();
            }}
            className="flex w-full items-center justify-between rounded-xl bg-gradient-to-r from-[var(--brand-deep)] to-[var(--brand-primary)] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:opacity-95"
          >
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4" />
              <span>{currentUser.role === "admin" ? t("adminAi") : t("asadAi")}</span>
            </div>
            <Sparkles className="h-3.5 w-3.5 text-teal-200" />
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenSupport();
                onClose();
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
            >
              <LifeBuoy className="h-3.5 w-3.5 text-teal-600" />
              <span>{t("support")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenShareModal();
                onClose();
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100"
            >
              <Share2 className="h-3.5 w-3.5 text-indigo-600" />
              <span>{t("shareApp")}</span>
            </button>
          </div>

          <div className="flex items-center justify-between pt-2">
            {currentUser.appLockEnabled ? (
              <button
                type="button"
                onClick={() => {
                  onLockApp();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 hover:underline"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{t("lockApp")}</span>
              </button>
            ) : <div />}

            <button
              type="button"
              onClick={() => {
                onSignOut();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:underline"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t("signOut")}</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-100 dark:border-slate-800 p-3 text-center text-[10px] text-slate-400">
          Made by Asad Kharal · All Rights Reserved 2026
        </div>
      </div>
    </div>
  );
};
