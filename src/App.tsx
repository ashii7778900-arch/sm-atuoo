import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  BellOff,
  Bot,
  CircleDot,
  Clapperboard,
  Film,
  LifeBuoy,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  RefreshCw,
  Settings,
  Share2,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useAppLanguage } from "./contexts/LanguageContext";
import { AdminAiModal } from "./components/AdminAiModal";
import { AdminPanelSection } from "./components/AdminPanelSection";
import { AiAssistantModal } from "./components/AiAssistantModal";
import { AppLockOverlay } from "./components/AppLockOverlay";
import { AuthScreen } from "./components/AuthScreen";
import { AvatarView } from "./components/AvatarView";
import { CallModal } from "./components/CallModal";
import { ChatListPane } from "./components/ChatListPane";
import { ChatLockModal, ChatLockModalMode } from "./components/ChatLockModal";
import { ChatWindowPane } from "./components/ChatWindowPane";
import { ContactsView } from "./components/ContactsView";
import { FeaturesSidebarDrawer } from "./components/FeaturesSidebarDrawer";
import { MediaStudioView } from "./components/MediaStudioView";
import { NichesView } from "./components/NichesView";
import { OfflineIndicator, PWAInstallBanner } from "./components/PWAInstallBanner";
import { ProfileSettingsView } from "./components/ProfileSettingsView";
import { ShareLinkModal } from "./components/ShareLinkModal";
import { StatusView } from "./components/StatusView";
import {
  AppUpdatePost,
  AuthUser,
  CallState,
  ChatMessage,
  ChatThread,
  ContactUser,
  LockResetRequest,
  MediaStudioProject,
  MessageType,
  NichePost,
  PlatformConfig,
  PublicRoomSummary,
  TypingState,
  UserStatusUpdate,
} from "./types";
import { onAuthStateChanged } from "firebase/auth";
import { ADMIN_EMAIL_ADDRESS, auth, signOutFirebase } from "./firebase";
import {
  getAdminCloudBackupManifest,
  pullAdminCloudBackupSnapshot,
  pushAdminCloudBackupSnapshot,
  syncMemberProfileToCloud,
  type ServerDatabaseSnapshot,
} from "./services/cloudPersistence";
import { safeFetchJson } from "./utils/apiClient";
import { evaluateAppUpdateState } from "./utils/appUpdateGate";
import {
  clearRememberedDeviceToken,
  clearSavedAccountHint,
  clearUserVaultBackup,
  getRememberedDeviceToken,
  getUserVaultBackup,
  saveAccountHint,
  saveRememberedDeviceToken,
  saveUserVaultBackup,
  type UserVaultBackup,
} from "./utils/deviceRemember";
import {
  getSavedNotificationSoundId,
  playNotificationSoundById,
  setSavedNotificationSoundId,
} from "./utils/notificationSounds";
import {
  applyAnimationThemeToDocument,
  applyFontToDocument,
  applyThemeToDocument,
  DEFAULT_ANIMATION_THEME_ID,
  DEFAULT_FONT_ID,
  DEFAULT_THEME_ID,
  DEFAULT_WALLPAPER_ID,
  getUserAnimationChoice,
  getUserFontChoice,
  getUserThemeChoice,
  getUserWallpaperChoice,
  resolveActiveTheme,
  setUserAnimationChoice,
  setUserFontChoice,
  setUserThemeChoice,
  setUserWallpaperChoice,
} from "./utils/themes";

type NavSection = "chats" | "status" | "niches" | "media" | "contacts" | "admin" | "profile";

const CLIENT_VERSION_KEY = "sm_connect_client_version";
const CLIENT_RELEASE_ID_KEY = "sm_client_seen_release_id";
const EXPLICIT_SIGNOUT_KEY = "sm_explicit_signout";
const BRAND_LOGO_URL = "/src/assets/images/sm_connect_logo_1797071567167.jpg";
const CLIENT_BUNDLE_BUILD_ID =
  typeof __APP_BUILD_ID__ === "string" ? __APP_BUILD_ID__ : "";
const DEVICE_VAULT_CACHE_NAME = "sm_automations_device_vault_v1";

const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  publicSignupEnabled: true,
  requireAdminApproval: true,
  allowMemberToMemberChat: true,
  aiAutoReplyWhenOffline: true,
  appName: "SM AUTOMATIONS",
  appTagline: "Private Messaging, Creator Niches & Urdu AI Hub",
  appVersion: "0.1",
  themeId: DEFAULT_THEME_ID,
  accentColor: "#0369A1",
};

interface SessionFetchResult {
  authenticated: boolean;
  token?: string;
  deviceToken?: string;
  user?: AuthUser;
  vaultBackup?: UserVaultBackup;
  pendingApproval?: boolean;
  accessExpired?: boolean;
  invalidDeviceToken?: boolean;
  error?: string;
}

let pendingSessionCheckPromise: Promise<SessionFetchResult> | null = null;
const pendingDeviceRestoreMap = new Map<string, Promise<SessionFetchResult>>();

function fetchAuthSessionDedup(): Promise<SessionFetchResult> {
  if (!pendingSessionCheckPromise) {
    pendingSessionCheckPromise = safeFetchJson<SessionFetchResult>("/api/auth/session")
      .catch((): SessionFetchResult => ({ authenticated: false }))
      .finally(() => {
        window.setTimeout(() => {
          pendingSessionCheckPromise = null;
        }, 250);
      });
  }
  return pendingSessionCheckPromise;
}

function fetchDeviceRestoreDedup(deviceToken: string): Promise<SessionFetchResult> {
  const existing = pendingDeviceRestoreMap.get(deviceToken);
  if (existing) return existing;
  const req = safeFetchJson<SessionFetchResult>("/api/auth/device-restore", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceToken }),
  })
    .catch((): SessionFetchResult => ({ authenticated: false }))
    .finally(() => {
      window.setTimeout(() => {
        pendingDeviceRestoreMap.delete(deviceToken);
      }, 250);
    });
  pendingDeviceRestoreMap.set(deviceToken, req);
  return req;
}

export default function App() {
  const { t } = useAppLanguage();
  // Auth token strictly in React memory (never persisted to localStorage);
  // returning sessions auto-restore from the HttpOnly signed cookie via /api/auth/session.
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [deviceSaved, setDeviceSaved] = useState(false);
  const [sessionChecking, setSessionChecking] = useState(true);
  const [initialPendingUser, setInitialPendingUser] = useState<AuthUser | null>(null);
  const [initialExpiredError, setInitialExpiredError] = useState<string | null>(null);

  const [section, setSection] = useState<NavSection>("chats");
  const [contactsInitialTab, setContactsInitialTab] = useState<
    "contacts" | "rooms" | "new_group"
  >("contacts");

  const [chats, setChats] = useState<ChatThread[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [contacts, setContacts] = useState<ContactUser[]>([]);
  const [statuses, setStatuses] = useState<UserStatusUpdate[]>([]);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingState[]>([]);
  const [niches, setNiches] = useState<NichePost[]>([]);

  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [appUpdates, setAppUpdates] = useState<AppUpdatePost[]>([]);
  const [lockResetRequests, setLockResetRequests] = useState<LockResetRequest[]>([]);
  const [pendingUsersCount, setPendingUsersCount] = useState(0);
  const [adminRefreshSignal, setAdminRefreshSignal] = useState(0);

  // Version & Live Build Update prompt state
  const [clientSeenVersion, setClientSeenVersion] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(CLIENT_VERSION_KEY);
    } catch {
      return null;
    }
  });
  const [clientSeenReleaseId, setClientSeenReleaseId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(CLIENT_RELEASE_ID_KEY);
    } catch {
      return null;
    }
  });
  const [serverBuildId, setServerBuildId] = useState<string | null>(null);
  const [serverUpdateReleaseId, setServerUpdateReleaseId] = useState<string | null>(null);
  const [serverForceUpdateRequired, setServerForceUpdateRequired] = useState<boolean>(false);
  const [latestReleaseTitle, setLatestReleaseTitle] = useState<string | null>(null);
  const [latestReleaseNotes, setLatestReleaseNotes] = useState<string | null>(null);
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);
  const notifiedUpdateKeyRef = useRef<string | null>(null);

  // Welcome greeting & AI Studio video handoff state
  const [welcomeBannerMessage, setWelcomeBannerMessage] = useState<string | null>(null);
  const [dismissedFeatureTitle, setDismissedFeatureTitle] = useState<string | null>(null);
  const [pendingMediaProject, setPendingMediaProject] = useState<MediaStudioProject | null>(null);

  // AI Urdu Assistant modal state
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState<string | undefined>(undefined);
  const [aiInitialSupportMode, setAiInitialSupportMode] = useState(false);
  const [aiInquiryBadgeCount, setAiInquiryBadgeCount] = useState(0);

  // Chat Lock & App Lock session unlock state
  const [lockedFolderUnlocked, setLockedFolderUnlocked] = useState(false);
  const [appLocked, setAppLocked] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [featuresDrawerOpen, setFeaturesDrawerOpen] = useState(false);
  const [lockModalState, setLockModalState] = useState<{
    mode: ChatLockModalMode;
    chatId?: string;
    chatName?: string;
  } | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [selectedSoundId, setSelectedSoundId] = useState<string>(() =>
    getSavedNotificationSoundId()
  );
  const [activeCall, setActiveCall] = useState<CallState | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const incomingCallSignalsRef = useRef<((msg: Record<string, unknown>) => void) | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  const soundEnabledRef = useRef<boolean>(true);
  const selectedSoundIdRef = useRef<string>(selectedSoundId);
  const currentUserRef = useRef<AuthUser | null>(null);
  const lockedUnlockedRef = useRef<boolean>(false);
  const [firebaseUserEmail, setFirebaseUserEmail] = useState<string | null>(null);
  const cloudBootSyncedRef = useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && fbUser.emailVerified && fbUser.email) {
        setFirebaseUserEmail(fbUser.email.toLowerCase());
      } else {
        setFirebaseUserEmail(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    selectedSoundIdRef.current = selectedSoundId;
    setSavedNotificationSoundId(selectedSoundId);
  }, [selectedSoundId]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    lockedUnlockedRef.current = lockedFolderUnlocked;
  }, [lockedFolderUnlocked]);

  // Theme, Wallpaper, Font & Animation choices ("platform" follows Admin global setting)
  const [userThemeChoice, setUserThemeChoiceState] = useState<string>(() =>
    getUserThemeChoice()
  );
  const [userWallpaperChoice, setUserWallpaperChoiceState] = useState<string>(() =>
    getUserWallpaperChoice()
  );
  const [userFontChoice, setUserFontChoiceState] = useState<string>(() =>
    getUserFontChoice()
  );
  const [userAnimChoice, setUserAnimChoiceState] = useState<string>(() =>
    getUserAnimationChoice()
  );

  const activeTheme = useMemo(() => {
    if (userThemeChoice && userThemeChoice !== "platform") {
      return resolveActiveTheme(userThemeChoice);
    }
    return resolveActiveTheme(
      platformConfig.themeId || DEFAULT_THEME_ID,
      platformConfig.accentColor
    );
  }, [userThemeChoice, platformConfig.themeId, platformConfig.accentColor]);

  const effectiveWallpaperId = useMemo(() => {
    if (userWallpaperChoice && userWallpaperChoice !== "platform") {
      return userWallpaperChoice;
    }
    return platformConfig.wallpaperId || DEFAULT_WALLPAPER_ID;
  }, [userWallpaperChoice, platformConfig.wallpaperId]);

  const effectiveFontId = useMemo(() => {
    if (userFontChoice && userFontChoice !== "platform") {
      return userFontChoice;
    }
    return platformConfig.fontId || DEFAULT_FONT_ID;
  }, [userFontChoice, platformConfig.fontId]);

  const effectiveAnimId = useMemo(() => {
    if (userAnimChoice && userAnimChoice !== "platform") {
      return userAnimChoice;
    }
    return platformConfig.animationThemeId || DEFAULT_ANIMATION_THEME_ID;
  }, [userAnimChoice, platformConfig.animationThemeId]);

  useEffect(() => {
    applyThemeToDocument(activeTheme, effectiveWallpaperId);
  }, [activeTheme, effectiveWallpaperId]);

  useEffect(() => {
    applyFontToDocument(effectiveFontId);
  }, [effectiveFontId]);

  useEffect(() => {
    applyAnimationThemeToDocument(effectiveAnimId);
  }, [effectiveAnimId]);

  const handleSelectUserTheme = useCallback((choice: string) => {
    setUserThemeChoice(choice);
    setUserThemeChoiceState(choice || "platform");
  }, []);

  const handleSelectUserWallpaper = useCallback((choice: string) => {
    setUserWallpaperChoice(choice);
    setUserWallpaperChoiceState(choice || "platform");
  }, []);

  const handleSelectUserFont = useCallback((choice: string) => {
    setUserFontChoice(choice);
    setUserFontChoiceState(choice || "platform");
  }, []);

  const handleSelectUserAnim = useCallback((choice: string) => {
    setUserAnimationChoice(choice);
    setUserAnimChoiceState(choice || "platform");
  }, []);

  useEffect(() => {
    document.title = platformConfig.appName || "SM AUTOMATIONS";
  }, [platformConfig.appName]);

  // Auto-restore saved account session on launch (zero re-login needed for returning users)
  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      try {
        const res = await fetchAuthSessionDedup();
        if (!active) return;

        if (res.authenticated && res.token && res.user) {
          try {
            window.localStorage.removeItem(EXPLICIT_SIGNOUT_KEY);
          } catch {
            // ignore
          }
          const hintMeta = {
            identifier: res.user.phone || res.user.email,
            displayName: res.user.name,
          };
          saveAccountHint(hintMeta.identifier, hintMeta.displayName);
          if (res.vaultBackup) {
            saveUserVaultBackup(res.vaultBackup);
          }
          if (res.deviceToken) {
            await saveRememberedDeviceToken(res.deviceToken, hintMeta);
            if (active) setDeviceSaved(true);
          } else {
            const existingDev = await getRememberedDeviceToken();
            if (active) setDeviceSaved(Boolean(existingDev));
          }
          setAuthToken(res.token);
          setCurrentUser(res.user);
          setInitialPendingUser(null);
          setInitialExpiredError(null);
          return;
        }
        if (res.pendingApproval && res.user) {
          saveAccountHint(res.user.phone || res.user.email, res.user.name);
          if (res.vaultBackup) {
            saveUserVaultBackup(res.vaultBackup);
          }
          const existingDev = await getRememberedDeviceToken();
          if (active) setDeviceSaved(Boolean(existingDev));
          setInitialPendingUser(res.user);
          return;
        }
        if (res.accessExpired && res.error) {
          setInitialExpiredError(res.error);
          return;
        }

        let explicitlySignedOut = false;
        try {
          explicitlySignedOut = window.localStorage.getItem(EXPLICIT_SIGNOUT_KEY) === "1";
        } catch {
          explicitlySignedOut = false;
        }
        if (explicitlySignedOut) return;

        // Secondary silent restore using server-revocable IndexedDB/Cache/OPFS device token (works even when 3P iframe cookies are blocked)
        const savedDevToken = await getRememberedDeviceToken();
        if (!active) return;
        if (savedDevToken) {
          const devRes = await fetchDeviceRestoreDedup(savedDevToken);
          if (!active) return;

          if (devRes.authenticated && devRes.token && devRes.user) {
            const hintMeta = {
              identifier: devRes.user.phone || devRes.user.email,
              displayName: devRes.user.name,
            };
            saveAccountHint(hintMeta.identifier, hintMeta.displayName);
            if (devRes.vaultBackup) {
              saveUserVaultBackup(devRes.vaultBackup);
            }
            await saveRememberedDeviceToken(devRes.deviceToken || savedDevToken, hintMeta);
            if (active) {
              setDeviceSaved(true);
              setAuthToken(devRes.token);
              setCurrentUser(devRes.user);
              setInitialPendingUser(null);
              setInitialExpiredError(null);
            }
            return;
          }
          if (devRes.pendingApproval && devRes.user) {
            const hintMeta = {
              identifier: devRes.user.phone || devRes.user.email,
              displayName: devRes.user.name,
            };
            saveAccountHint(hintMeta.identifier, hintMeta.displayName);
            if (devRes.vaultBackup) {
              saveUserVaultBackup(devRes.vaultBackup);
            }
            if (devRes.deviceToken) {
              await saveRememberedDeviceToken(devRes.deviceToken, hintMeta);
            }
            if (active) {
              setDeviceSaved(true);
              setInitialPendingUser(devRes.user);
            }
            return;
          }
          if (devRes.accessExpired && devRes.error) {
            if (active) setInitialExpiredError(devRes.error);
            return;
          }
          // If server restarted or wiped ephemeral disk after deploy, auto-rehydrate user & session from local UserVaultBackup
          if (devRes.invalidDeviceToken) {
            const isSuspended = Boolean(devRes.error?.toLowerCase().includes("suspend"));
            if (!isSuspended) {
              const vault = await getUserVaultBackup();
              if (vault) {
                await fetch("/api/system/rehydrate", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    userVault: [vault],
                    deviceToken: savedDevToken,
                  }),
                }).catch(() => undefined);
                const retryRes = await safeFetchJson<SessionFetchResult>("/api/auth/device-restore", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ deviceToken: savedDevToken }),
                }).catch((): SessionFetchResult => ({ authenticated: false }));
                if (!active) return;
                if (retryRes.authenticated && retryRes.token && retryRes.user) {
                  const hintMeta = {
                    identifier: retryRes.user.phone || retryRes.user.email,
                    displayName: retryRes.user.name,
                  };
                  saveAccountHint(hintMeta.identifier, hintMeta.displayName);
                  if (retryRes.vaultBackup) {
                    saveUserVaultBackup(retryRes.vaultBackup);
                  }
                  await saveRememberedDeviceToken(retryRes.deviceToken || savedDevToken, hintMeta);
                  setDeviceSaved(true);
                  setAuthToken(retryRes.token);
                  setCurrentUser(retryRes.user);
                  setInitialPendingUser(null);
                  setInitialExpiredError(null);
                  return;
                }
                if (retryRes.pendingApproval && retryRes.user) {
                  setDeviceSaved(true);
                  setInitialPendingUser(retryRes.user);
                  return;
                }
                if (retryRes.accessExpired && retryRes.error) {
                  setInitialExpiredError(retryRes.error);
                  return;
                }
              }
            }
            await clearRememberedDeviceToken();
            if (active) setDeviceSaved(false);
          }
        }

        // Tertiary silent restore from browser native credential vault
        if (navigator.credentials?.get) {
          const cred = (await navigator.credentials
            .get({
              password: true,
              mediation: "silent",
            } as CredentialRequestOptions)
            .catch(() => null)) as (Credential & { id?: string; password?: string }) | null;
          if (!active) return;

          if (cred?.id && cred?.password) {
            const loginRes = await fetch("/api/auth/login", {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                identifier: cred.id,
                password: cred.password,
                rememberAlways: true,
              }),
            });
            const loginData = (await loginRes.json().catch(() => ({}))) as {
              token?: string;
              deviceToken?: string;
              user?: AuthUser;
              vaultBackup?: UserVaultBackup;
              pendingApproval?: boolean;
              accessExpired?: boolean;
              error?: string;
            };
            if (!active) return;

            if (loginRes.ok && loginData.token && loginData.user) {
              const hintMeta = {
                identifier: loginData.user.phone || loginData.user.email,
                displayName: loginData.user.name,
              };
              saveAccountHint(hintMeta.identifier, hintMeta.displayName);
              if (loginData.vaultBackup) {
                saveUserVaultBackup(loginData.vaultBackup);
              }
              if (loginData.deviceToken) {
                await saveRememberedDeviceToken(loginData.deviceToken, hintMeta);
                setDeviceSaved(true);
              }
              setAuthToken(loginData.token);
              setCurrentUser(loginData.user);
              setInitialPendingUser(null);
              setInitialExpiredError(null);
            } else if (loginData.pendingApproval && loginData.user) {
              const hintMeta = {
                identifier: loginData.user.phone || loginData.user.email,
                displayName: loginData.user.name,
              };
              saveAccountHint(hintMeta.identifier, hintMeta.displayName);
              if (loginData.vaultBackup) {
                saveUserVaultBackup(loginData.vaultBackup);
              }
              if (loginData.deviceToken) {
                await saveRememberedDeviceToken(loginData.deviceToken, hintMeta);
                setDeviceSaved(true);
              }
              setInitialPendingUser(loginData.user);
            } else if (loginData.accessExpired && loginData.error) {
              setInitialExpiredError(loginData.error);
            }
          }
        }
      } catch {
        // ignore transient network errors
      } finally {
        if (active) setSessionChecking(false);
      }
    };

    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  // Listen for Service Worker background refresh events
  useEffect(() => {
    const onSwUpdate = () => setSwUpdateAvailable(true);
    window.addEventListener("sm:sw-update", onSwUpdate);
    return () => window.removeEventListener("sm:sw-update", onSwUpdate);
  }, []);

  // Poll /api/version periodically & on tab focus/visibility so deployed updates notify open/installed apps immediately
  useEffect(() => {
    let active = true;
    const checkServerVersion = async () => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          appName?: string;
          appVersion?: string;
          buildId?: string;
          themeId?: string;
          fontId?: string;
          animationThemeId?: string;
          wallpaperId?: string;
          accentColor?: string;
          welcomeMessage?: string;
          forceUpdateRequired?: boolean;
          updateReleaseId?: string;
          latestRelease?: { title?: string; body?: string } | null;
        };
        if (!active) return;
        if (data.buildId) {
          setServerBuildId(data.buildId);
        }
        if (data.updateReleaseId) {
          setServerUpdateReleaseId(data.updateReleaseId);
        }
        if (typeof data.forceUpdateRequired === "boolean") {
          setServerForceUpdateRequired(data.forceUpdateRequired);
        }
        if (data.latestRelease?.title) {
          setLatestReleaseTitle(data.latestRelease.title);
        }
        if (data.latestRelease?.body) {
          setLatestReleaseNotes(data.latestRelease.body);
        }
        if (
          data.appVersion ||
          data.buildId ||
          data.appName ||
          data.themeId ||
          data.fontId ||
          data.animationThemeId ||
          data.wallpaperId ||
          data.accentColor ||
          data.welcomeMessage
        ) {
          setPlatformConfig((prev) => ({
            ...prev,
            ...(data.appName ? { appName: data.appName } : {}),
            ...(data.appVersion ? { appVersion: data.appVersion } : {}),
            ...(data.buildId ? { buildId: data.buildId } : {}),
            ...(data.themeId ? { themeId: data.themeId } : {}),
            ...(data.fontId ? { fontId: data.fontId } : {}),
            ...(data.animationThemeId ? { animationThemeId: data.animationThemeId } : {}),
            ...(data.wallpaperId ? { wallpaperId: data.wallpaperId } : {}),
            ...(data.accentColor ? { accentColor: data.accentColor } : {}),
            ...(data.welcomeMessage ? { welcomeMessage: data.welcomeMessage } : {}),
            ...(typeof data.forceUpdateRequired === "boolean"
              ? { forceUpdateRequired: data.forceUpdateRequired }
              : {}),
            ...(data.updateReleaseId ? { updateReleaseId: data.updateReleaseId } : {}),
          }));
        }
      } catch {
        // ignore transient offline error
      }
    };

    void checkServerVersion();
    const intervalId = window.setInterval(() => {
      void checkServerVersion();
    }, 45_000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void checkServerVersion();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, []);

  // Track client version & releaseId to show "Update App Now" prompt or mandatory gate
  useEffect(() => {
    const serverVer = platformConfig.appVersion;
    if (!serverVer) return;
    if (!clientSeenVersion) {
      setClientSeenVersion(serverVer);
      try {
        window.localStorage.setItem(CLIENT_VERSION_KEY, serverVer);
      } catch {
        // ignore storage quota errors
      }
    }
  }, [platformConfig.appVersion, clientSeenVersion]);

  useEffect(() => {
    const relId = serverUpdateReleaseId || platformConfig.updateReleaseId;
    if (!relId) return;
    if (!clientSeenReleaseId) {
      setClientSeenReleaseId(relId);
      try {
        window.localStorage.setItem(CLIENT_RELEASE_ID_KEY, relId);
      } catch {
        // ignore
      }
    }
  }, [serverUpdateReleaseId, platformConfig.updateReleaseId, clientSeenReleaseId]);

  const effectiveServerBuildId = serverBuildId || platformConfig.buildId || null;
  const effectiveReleaseId = serverUpdateReleaseId || platformConfig.updateReleaseId || null;
  const updateGate = evaluateAppUpdateState({
    clientSeenVersion,
    clientSeenReleaseId,
    clientBundleBuildId: CLIENT_BUNDLE_BUILD_ID,
    serverVersion: platformConfig.appVersion,
    serverReleaseId: effectiveReleaseId,
    serverBuildId: effectiveServerBuildId,
    forceUpdateRequired:
      serverForceUpdateRequired || Boolean(platformConfig.forceUpdateRequired),
    swUpdateAvailable,
    isAdmin: currentUser?.role === "admin",
  });
  const hasAppUpdate = updateGate.hasAppUpdate;
  const isMandatoryUpdateLock = updateGate.isMandatoryLock;

  useEffect(() => {
    if (!hasAppUpdate) return;
    const updateKey = `${platformConfig.appVersion || "0.1"}:${effectiveReleaseId || "none"}:${
      effectiveServerBuildId || "sw"
    }:${swUpdateAvailable ? "1" : "0"}`;
    if (notifiedUpdateKeyRef.current === updateKey) return;
    notifiedUpdateKeyRef.current = updateKey;

    if (soundEnabledRef.current) {
      playNotificationSoundById(selectedSoundIdRef.current);
    }
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const appLabel = platformConfig.appName || "SM AUTOMATIONS";
        new Notification(`${appLabel} — Update Available`, {
          body: latestReleaseTitle
            ? `${latestReleaseTitle} is ready. Tap "Update App Now" to load the latest version.`
            : `New app update (v${platformConfig.appVersion || "latest"}) is ready — tap "Update App Now".`,
          icon: "/pwa-192x192.png",
        });
      }
    } catch {
      // ignore Notification permission or iframe restrictions
    }
  }, [
    hasAppUpdate,
    platformConfig.appName,
    platformConfig.appVersion,
    effectiveReleaseId,
    effectiveServerBuildId,
    swUpdateAvailable,
    latestReleaseTitle,
  ]);

  const handleApplyAppUpdate = async () => {
    setUpdatingApp(true);
    const targetVer = platformConfig.appVersion || "0.1";
    const targetRelId = effectiveReleaseId || "";
    try {
      try {
        window.localStorage.setItem(CLIENT_VERSION_KEY, targetVer);
        if (targetRelId) {
          window.localStorage.setItem(CLIENT_RELEASE_ID_KEY, targetRelId);
        }
      } catch {
        // ignore
      }
      setClientSeenVersion(targetVer);
      if (targetRelId) setClientSeenReleaseId(targetRelId);
      if (window.__smApplySwUpdate) {
        await window.__smApplySwUpdate().catch(() => undefined);
      }
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          regs.map(async (r) => {
            await r.update().catch(() => undefined);
            if (r.waiting) {
              r.waiting.postMessage({ type: "SKIP_WAITING" });
            }
          })
        );
      }
      if ("caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(
          keys
            .filter((k) => k !== DEVICE_VAULT_CACHE_NAME)
            .map((k) => window.caches.delete(k).catch(() => false))
        );
      }
    } finally {
      window.location.reload();
    }
  };

  // Auto-lock app on inactivity when App Lock timeout is configured
  useEffect(() => {
    if (!authToken || !currentUser?.appLockEnabled || appLocked) return;
    const timeoutMin = Number(currentUser.appLockTimeoutMinutes || 0);
    if (!timeoutMin || timeoutMin <= 0) return;

    let timerId: number | null = null;
    const resetTimer = () => {
      if (timerId) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        setAppLocked(true);
      }, timeoutMin * 60_000);
    };

    resetTimer();
    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "keydown",
      "touchstart",
      "click",
    ];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    return () => {
      if (timerId) window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [authToken, currentUser?.appLockEnabled, currentUser?.appLockTimeoutMinutes, appLocked]);

  // Usage Analytics Heartbeat (1 minute active time increments while app is open & visible)
  useEffect(() => {
    if (!authToken || !currentUser) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        safeFetchJson<{ ok: boolean }>(
          "/api/analytics/heartbeat",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ minutes: 1 }),
          },
          authToken
        ).catch(() => undefined);
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [authToken, currentUser]);

  const applySyncData = useCallback(
    (data: {
      chats?: ChatThread[];
      messages?: ChatMessage[];
      contacts?: ContactUser[];
      statuses?: UserStatusUpdate[];
      publicRooms?: PublicRoomSummary[];
      niches?: NichePost[];
      platformConfig?: PlatformConfig;
      appUpdates?: AppUpdatePost[];
      lockResetRequests?: LockResetRequest[];
      pendingUsersCount?: number;
    }) => {
      if (data.platformConfig) {
        setPlatformConfig(data.platformConfig);
      }
      if (Array.isArray(data.appUpdates)) {
        setAppUpdates(data.appUpdates);
      }
      if (Array.isArray(data.niches)) {
        setNiches(data.niches);
      }
      if (Array.isArray(data.lockResetRequests)) {
        setLockResetRequests(data.lockResetRequests);
      }
      if (typeof data.pendingUsersCount === "number") {
        setPendingUsersCount(data.pendingUsersCount);
      }
      if (Array.isArray(data.chats)) {
        setChats(data.chats);
        const lockedSet = new Set(currentUserRef.current?.lockedChatIds || []);
        setActiveChatId((prev) => {
          if (prev) return prev;
          const firstUnlocked = data.chats?.find(
            (c) => !lockedSet.has(c.id) || lockedUnlockedRef.current
          );
          return firstUnlocked?.id || null;
        });
      }
      if (Array.isArray(data.messages)) {
        setMessages(data.messages);
      }
      if (Array.isArray(data.contacts)) {
        setContacts(data.contacts);
      }
      if (Array.isArray(data.statuses)) {
        setStatuses(data.statuses);
      }
      if (Array.isArray(data.publicRooms)) {
        setPublicRooms(data.publicRooms);
      }
    },
    []
  );

  // Initial REST bootstrap + live WebSocket connection
  useEffect(() => {
    if (!authToken || !currentUser) return;

    let cancelled = false;

    safeFetchJson<{
      chats: ChatThread[];
      messages: ChatMessage[];
      contacts: ContactUser[];
      statuses: UserStatusUpdate[];
      publicRooms: PublicRoomSummary[];
      niches?: NichePost[];
      platformConfig?: PlatformConfig;
      appUpdates?: AppUpdatePost[];
      lockResetRequests?: LockResetRequest[];
      pendingUsersCount?: number;
    }>("/api/chats/bootstrap", {}, authToken)
      .then((res) => {
        if (!cancelled) applySyncData(res);
      })
      .catch(() => undefined);

    const connectWs = () => {
      if (cancelled) return;
      const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "auth", token: authToken }));
          setWsConnected(true);
        }
      };

      ws.onmessage = (event) => {
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(event.data as string) as Record<string, unknown>;
        } catch {
          return;
        }

        const evType = payload.type;
        if (evType === "init:sync") {
          applySyncData(
            payload as {
              chats?: ChatThread[];
              messages?: ChatMessage[];
              contacts?: ContactUser[];
              statuses?: UserStatusUpdate[];
              publicRooms?: PublicRoomSummary[];
              niches?: NichePost[];
              platformConfig?: PlatformConfig;
              appUpdates?: AppUpdatePost[];
              lockResetRequests?: LockResetRequest[];
              pendingUsersCount?: number;
            }
          );
          return;
        }

        if (evType === "platform:config" && payload.platformConfig) {
          const nextCfg = payload.platformConfig as PlatformConfig;
          setPlatformConfig(nextCfg);
          if (typeof nextCfg.forceUpdateRequired === "boolean") {
            setServerForceUpdateRequired(nextCfg.forceUpdateRequired);
          }
          if (nextCfg.updateReleaseId) {
            setServerUpdateReleaseId(nextCfg.updateReleaseId);
          }
          return;
        }

        if (evType === "app:update-available") {
          const nextVer = typeof payload.appVersion === "string" ? payload.appVersion : undefined;
          const nextRelId =
            typeof payload.updateReleaseId === "string" ? payload.updateReleaseId : undefined;
          const nextForce = Boolean(payload.forceUpdateRequired);
          if (typeof payload.title === "string" && payload.title) {
            setLatestReleaseTitle(payload.title);
          }
          if (typeof payload.body === "string" && payload.body) {
            setLatestReleaseNotes(payload.body);
          }
          if (nextRelId) {
            setServerUpdateReleaseId(nextRelId);
          }
          setServerForceUpdateRequired(nextForce);
          setPlatformConfig((prev) => ({
            ...prev,
            ...(nextVer ? { appVersion: nextVer } : {}),
            ...(nextRelId ? { updateReleaseId: nextRelId } : {}),
            forceUpdateRequired: nextForce,
          }));
          if (soundEnabledRef.current) {
            playNotificationSoundById(selectedSoundIdRef.current);
          }
          return;
        }

        if (evType === "app_updates:update" && Array.isArray(payload.appUpdates)) {
          setAppUpdates(payload.appUpdates as AppUpdatePost[]);
          return;
        }

        if (evType === "niches:update" && Array.isArray(payload.niches)) {
          setNiches(payload.niches as NichePost[]);
          return;
        }

        if (evType === "admin:user_joined") {
          setPendingUsersCount((c) => c + 1);
          setAdminRefreshSignal((s) => s + 1);
          setNoticeBanner(
            String(payload.notice || "New user registered and is waiting for your activation.")
          );
          if (soundEnabledRef.current) playNotificationSoundById(selectedSoundIdRef.current);
          return;
        }

        if (evType === "admin:user_login") {
          setAdminRefreshSignal((s) => s + 1);
          if (payload.notice) {
            setNoticeBanner(String(payload.notice));
          }
          return;
        }

        if (evType === "user:activated" && payload.user) {
          setCurrentUser(payload.user as AuthUser);
          setNoticeBanner("Your account was updated by Admin!");
          if (soundEnabledRef.current) playNotificationSoundById(selectedSoundIdRef.current);
          return;
        }

        if (evType === "lock_reset:requested" && payload.request) {
          const reqItem = payload.request as LockResetRequest;
          setLockResetRequests((prev) => [
            reqItem,
            ...prev.filter((r) => r.id !== reqItem.id),
          ]);
          const scopeLabel = reqItem.scope === "app_lock" ? "App Lock" : "Chat Lock";
          setNoticeBanner(`New ${scopeLabel} recovery request from ${reqItem.userName}.`);
          if (soundEnabledRef.current) playNotificationSoundById(selectedSoundIdRef.current);
          return;
        }

        if (evType === "lock_reset:updated" && payload.request) {
          const reqItem = payload.request as LockResetRequest;
          setLockResetRequests((prev) =>
            prev.map((r) => (r.id === reqItem.id ? reqItem : r))
          );
          return;
        }

        if (evType === "lock_reset:approved_notice") {
          setNoticeBanner(
            String(
              payload.message ||
                "Admin approved your Chat Lock access request. Check your messages for the recovery code."
            )
          );
          if (soundEnabledRef.current) {
            playNotificationSoundById(selectedSoundIdRef.current);
          }
          return;
        }

        if (evType === "admin:ai_inquiry") {
          const inq = payload.inquiry as { userName?: string; userId?: string; question?: string } | undefined;
          const pending = Number(payload.pendingCount || 1);
          setAiInquiryBadgeCount(pending);
          setAdminRefreshSignal((n) => n + 1);
          if (inq?.userName) {
            setNoticeBanner(
              `User AI Handoff (${inq.userName} · ID: ${inq.userId || "member"}): ${(inq.question || "").slice(0, 80)}`
            );
          }
          if (soundEnabledRef.current) {
            playNotificationSoundById(selectedSoundIdRef.current);
          }
          return;
        }

        if (evType === "presence:update") {
          const onlineSet = new Set(
            Array.isArray(payload.onlineEmails)
              ? (payload.onlineEmails as string[])
              : []
          );
          const lastSeenMap = (payload.lastSeenMap || {}) as Record<string, string>;
          setContacts((prev) =>
            prev.map((c) => ({
              ...c,
              online: onlineSet.has(c.email),
              lastSeen: lastSeenMap[c.email] || c.lastSeen,
            }))
          );
          return;
        }

        if (evType === "contacts:update") {
          if (Array.isArray(payload.contacts)) {
            setContacts(payload.contacts as ContactUser[]);
          }
          if (payload.updatedChat) {
            const up = payload.updatedChat as ChatThread;
            setChats((prev) => {
              const idx = prev.findIndex((c) => c.id === up.id);
              if (idx === -1) return [up, ...prev];
              const copy = [...prev];
              copy[idx] = up;
              return copy;
            });
          }
          return;
        }

        if (evType === "rooms:update" && Array.isArray(payload.publicRooms)) {
          setPublicRooms(payload.publicRooms as PublicRoomSummary[]);
          return;
        }

        if (evType === "chat:created" && payload.chat) {
          const newChat = payload.chat as ChatThread;
          setChats((prev) =>
            prev.some((c) => c.id === newChat.id) ? prev : [newChat, ...prev]
          );
          return;
        }

        if (evType === "chat:updated" && payload.chat) {
          const upChat = payload.chat as ChatThread;
          setChats((prev) => {
            const idx = prev.findIndex((c) => c.id === upChat.id);
            if (idx === -1) return [upChat, ...prev];
            const copy = [...prev];
            copy[idx] = upChat;
            return copy;
          });
          return;
        }

        if (evType === "message:new" && payload.message) {
          const incoming = payload.message as ChatMessage;
          const chatSummary = payload.chatSummary as Partial<ChatThread> | undefined;

          if (
            incoming.senderEmail !== currentUser.email &&
            incoming.chatId !== activeChatIdRef.current &&
            soundEnabledRef.current
          ) {
            playNotificationSoundById(selectedSoundIdRef.current);
          }

          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            if (incoming.tempId) {
              const hasTemp = prev.some((m) => m.id === incoming.tempId);
              if (hasTemp) {
                return prev.map((m) => (m.id === incoming.tempId ? incoming : m));
              }
            }
            return [...prev, incoming];
          });

          if (chatSummary?.id) {
            setChats((prev) => {
              const next = prev.map((c) =>
                c.id === chatSummary.id
                  ? {
                      ...c,
                      lastMessagePreview: chatSummary.lastMessagePreview,
                      lastMessageAt: chatSummary.lastMessageAt,
                      lastMessageSender: chatSummary.lastMessageSender,
                    }
                  : c
              );
              return [...next].sort(
                (a, b) =>
                  new Date(b.lastMessageAt || b.updatedAt).getTime() -
                  new Date(a.lastMessageAt || a.updatedAt).getTime()
              );
            });
          }
          return;
        }

        if (evType === "message:receipt") {
          const messageId = String(payload.messageId || "");
          const deliveredTo = Array.isArray(payload.deliveredTo)
            ? (payload.deliveredTo as string[])
            : null;
          const readBy = Array.isArray(payload.readBy)
            ? (payload.readBy as string[])
            : null;

          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId
                ? {
                    ...m,
                    deliveredTo: deliveredTo || m.deliveredTo,
                    readBy: readBy || m.readBy,
                  }
                : m
            )
          );
          return;
        }

        if (evType === "message:updated" && payload.message) {
          const updated = payload.message as ChatMessage;
          const chatSummary = payload.chatSummary as Partial<ChatThread> | undefined;

          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? updated : m))
          );

          if (chatSummary?.id) {
            setChats((prev) =>
              prev.map((c) =>
                c.id === chatSummary.id
                  ? { ...c, lastMessagePreview: chatSummary.lastMessagePreview }
                  : c
              )
            );
          }
          return;
        }

        if (evType === "message:removed_for_me" && payload.messageId) {
          const removedId = String(payload.messageId);
          const chatSummary = payload.chatSummary as Partial<ChatThread> | undefined;

          setMessages((prev) => prev.filter((m) => m.id !== removedId));

          if (chatSummary?.id) {
            setChats((prev) =>
              prev.map((c) =>
                c.id === chatSummary.id
                  ? {
                      ...c,
                      lastMessagePreview: chatSummary.lastMessagePreview,
                      lastMessageAt: chatSummary.lastMessageAt,
                      lastMessageSender: chatSummary.lastMessageSender,
                    }
                  : c
              )
            );
          }
          return;
        }

        if (evType === "chat:cleared_for_me" && payload.chatId) {
          const targetChatId = String(payload.chatId);
          const clearedAt = payload.clearedAt ? String(payload.clearedAt) : "";
          setMessages((prev) =>
            prev.filter(
              (m) =>
                m.chatId !== targetChatId ||
                Boolean(m.starredBy?.includes(currentUser.email)) ||
                (Boolean(clearedAt) && m.createdAt > clearedAt)
            )
          );
          setChats((prev) =>
            prev.map((c) =>
              c.id === targetChatId ? { ...c, lastMessagePreview: "Chat cleared (saved kept)" } : c
            )
          );
          return;
        }

        if (evType === "chat:deleted" && payload.chatId) {
          const targetChatId = String(payload.chatId);
          setChats((prev) => prev.filter((c) => c.id !== targetChatId));
          setMessages((prev) => prev.filter((m) => m.chatId !== targetChatId));
          if (activeChatIdRef.current === targetChatId) {
            setActiveChatId(null);
            setMobileShowChat(false);
          }
          return;
        }

        if (evType === "typing") {
          const item: TypingState = {
            chatId: String(payload.chatId || ""),
            email: String(payload.email || ""),
            name: String(payload.name || ""),
            isTyping: Boolean(payload.isTyping),
          };
          setTypingUsers((prev) => {
            const filtered = prev.filter(
              (t) => !(t.chatId === item.chatId && t.email === item.email)
            );
            return item.isTyping ? [...filtered, item] : filtered;
          });
          return;
        }

        if (evType === "status:created" && payload.status) {
          const st = payload.status as UserStatusUpdate;
          setStatuses((prev) => (prev.some((s) => s.id === st.id) ? prev : [st, ...prev]));
          return;
        }

        if (evType === "status:updated" && payload.status) {
          const st = payload.status as UserStatusUpdate;
          setStatuses((prev) => prev.map((s) => (s.id === st.id ? st : s)));
          return;
        }

        // WebRTC call signaling
        if (evType === "call:offer" && payload.sdp) {
          setActiveCall({
            mode: payload.mode === "video" ? "video" : "audio",
            direction: "incoming",
            status: "ringing",
            peerEmail: String(payload.fromEmail || ""),
            peerName: String(payload.fromName || "Caller"),
            chatId: String(payload.chatId || ""),
            offerSdp: payload.sdp as RTCSessionDescriptionInit,
          });
          if (soundEnabledRef.current) {
            playNotificationSoundById(selectedSoundIdRef.current);
          }
          return;
        }

        if (
          evType === "call:answer" ||
          evType === "call:ice" ||
          evType === "call:reject" ||
          evType === "call:hangup"
        ) {
          incomingCallSignalsRef.current?.(payload);
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
        if (!cancelled) {
          reconnectTimerRef.current = window.setTimeout(connectWs, 2000);
        }
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [authToken, currentUser?.email, applySyncData]);

  // Automatic Firestore cloud sync for member profile & permanent Admin database vault across updates/redeploys
  useEffect(() => {
    if (!authToken || !currentUser || !firebaseUserEmail) return;
    syncMemberProfileToCloud(currentUser).catch(() => undefined);

    if (
      currentUser.role !== "admin" ||
      firebaseUserEmail !== ADMIN_EMAIL_ADDRESS.toLowerCase()
    ) {
      return;
    }

    let cancelled = false;
    const runBootCloudSync = async () => {
      if (cloudBootSyncedRef.current) return;
      cloudBootSyncedRef.current = true;
      try {
        const [manifest, serverSnapshot] = await Promise.all([
          getAdminCloudBackupManifest(),
          safeFetchJson<ServerDatabaseSnapshot>("/api/admin/database/backup", {}, authToken),
        ]);
        if (cancelled) return;

        const serverUserCount = serverSnapshot.users?.length || 0;
        const serverChatCount = serverSnapshot.chats?.length || 0;
        const serverMsgCount = serverSnapshot.messages?.length || 0;

        if (
          manifest?.exists &&
          (manifest.userCount > serverUserCount ||
            manifest.chatCount > serverChatCount ||
            manifest.messageCount > serverMsgCount)
        ) {
          const pulled = await pullAdminCloudBackupSnapshot();
          if (pulled && !cancelled) {
            await safeFetchJson(
              "/api/admin/database/restore",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(pulled),
              },
              authToken
            );
            const refreshed = await safeFetchJson<{
              chats: ChatThread[];
              messages: ChatMessage[];
              contacts: ContactUser[];
              statuses: UserStatusUpdate[];
              publicRooms: PublicRoomSummary[];
              niches?: NichePost[];
              platformConfig?: PlatformConfig;
              appUpdates?: AppUpdatePost[];
              lockResetRequests?: LockResetRequest[];
              pendingUsersCount?: number;
            }>("/api/chats/bootstrap", {}, authToken);
            if (!cancelled) {
              applySyncData(refreshed);
              setAdminRefreshSignal((s) => s + 1);
            }
          }
        } else if (serverSnapshot) {
          await pushAdminCloudBackupSnapshot(serverSnapshot);
        }
      } catch {
        cloudBootSyncedRef.current = false;
      }
    };

    void runBootCloudSync();
    return () => {
      cancelled = true;
    };
  }, [authToken, currentUser, firebaseUserEmail, applySyncData]);

  // Debounced automatic Admin Cloud Backup push when users/chats/messages/settings change
  useEffect(() => {
    if (
      !authToken ||
      currentUser?.role !== "admin" ||
      firebaseUserEmail !== ADMIN_EMAIL_ADDRESS.toLowerCase() ||
      !cloudBootSyncedRef.current
    ) {
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const snapshot = await safeFetchJson<ServerDatabaseSnapshot>(
          "/api/admin/database/backup",
          {},
          authToken
        );
        await pushAdminCloudBackupSnapshot(snapshot);
      } catch {
        // ignore transient cloud sync hiccups
      }
    }, 4500);

    return () => window.clearTimeout(timer);
  }, [
    authToken,
    currentUser?.role,
    firebaseUserEmail,
    chats.length,
    messages.length,
    contacts.length,
    niches.length,
    statuses.length,
    appUpdates.length,
    pendingUsersCount,
    platformConfig,
  ]);

  const lockedChatIds = useMemo(
    () => currentUser?.lockedChatIds || [],
    [currentUser?.lockedChatIds]
  );

  const totalUnreadCount = useMemo(() => {
    if (!currentUser) return 0;
    const lockedSet = new Set(lockedChatIds);
    return messages.filter(
      (m) =>
        (!lockedSet.has(m.chatId) || lockedFolderUnlocked) &&
        m.senderEmail !== currentUser.email &&
        !m.readBy.includes(currentUser.email)
    ).length;
  }, [messages, currentUser, lockedChatIds, lockedFolderUnlocked]);

  const pendingLockRequestCount = useMemo(
    () => lockResetRequests.filter((r) => r.status === "pending").length,
    [lockResetRequests]
  );

  const adminOnline = useMemo(() => {
    if (currentUser?.role === "admin") return true;
    return contacts.some((c) => c.role === "admin" && c.online);
  }, [contacts, currentUser?.role]);

  const handleToggleDeviceRemember = async (enabled: boolean) => {
    if (!authToken) return;
    const res = await safeFetchJson<{ enabled: boolean; deviceToken?: string }>(
      "/api/auth/remember-device",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      },
      authToken
    );
    if (res.enabled && res.deviceToken) {
      await saveRememberedDeviceToken(
        res.deviceToken,
        currentUser
          ? {
              identifier: currentUser.phone || currentUser.email,
              displayName: currentUser.name,
            }
          : undefined
      );
      setDeviceSaved(true);
      try {
        window.localStorage.removeItem(EXPLICIT_SIGNOUT_KEY);
      } catch {
        // ignore
      }
    } else {
      await clearRememberedDeviceToken();
      setDeviceSaved(false);
    }
  };

  const resetClientSessionState = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setAuthToken(null);
    setCurrentUser(null);
    setInitialPendingUser(null);
    setInitialExpiredError(null);
    setChats([]);
    setMessages([]);
    setContacts([]);
    setStatuses([]);
    setPublicRooms([]);
    setNiches([]);
    setAppUpdates([]);
    setLockResetRequests([]);
    setPendingUsersCount(0);
    setLockedFolderUnlocked(false);
    setAppLocked(false);
    setLockModalState(null);
    setNoticeBanner(null);
    setActiveChatId(null);
    setActiveCall(null);
    setMobileShowChat(false);
    setSection("chats");
  };

  const handleSignOut = async () => {
    try {
      window.localStorage.setItem(EXPLICIT_SIGNOUT_KEY, "1");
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
    await clearUserVaultBackup();
    await signOutFirebase();
    cloudBootSyncedRef.current = false;
    setDeviceSaved(false);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "SM-AUTOMATIONS",
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(savedDevToken ? { deviceToken: savedDevToken } : {}),
      });
    } catch {
      // ignore network issue on signout
    }
    resetClientSessionState();
  };

  const handleDeleteOwnAccount = async () => {
    await safeFetchJson<{ ok: boolean; left?: boolean }>(
      "/api/account/leave",
      { method: "POST" },
      authToken
    );
    try {
      window.localStorage.setItem(EXPLICIT_SIGNOUT_KEY, "1");
    } catch {
      // ignore
    }
    try {
      await navigator.credentials?.preventSilentAccess?.();
    } catch {
      // ignore
    }
    await clearRememberedDeviceToken();
    await clearUserVaultBackup();
    await signOutFirebase();
    clearSavedAccountHint();
    cloudBootSyncedRef.current = false;
    setDeviceSaved(false);
    resetClientSessionState();
  };

  if (sessionChecking) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--brand-deep)] px-4 text-center text-white">
        <img
          src={BRAND_LOGO_URL}
          alt="SM AUTOMATIONS Logo"
          className="h-20 w-20 rounded-2xl object-cover shadow-lg ring-2 ring-white/25"
        />
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight">
          {platformConfig.appName || "SM AUTOMATIONS"}
        </h1>
        <div className="mt-3 flex items-center gap-2 text-xs text-white/85">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Opening your saved session...</span>
        </div>
        <p className="mt-8 text-[11px] text-white/75">
          Made by Asad Kharal · All Rights Reserved 2026
        </p>
      </div>
    );
  }

  if (!authToken || !currentUser) {
    return (
      <AuthScreen
        initialPendingUser={initialPendingUser}
        initialExpiredError={initialExpiredError}
        hasAppUpdate={hasAppUpdate}
        updatingApp={updatingApp}
        latestReleaseTitle={latestReleaseTitle}
        onApplyAppUpdate={handleApplyAppUpdate}
        onAuthenticated={(token, user, remembered, vaultBackup, isNewSignup) => {
          try {
            window.localStorage.removeItem(EXPLICIT_SIGNOUT_KEY);
          } catch {
            // ignore
          }
          saveAccountHint(user.phone || user.email, user.name);
          if (vaultBackup) {
            saveUserVaultBackup(vaultBackup);
          }
          const welcomeKey = `sm_welcomed_${user.id}`;
          let shouldGreet = Boolean(isNewSignup);
          try {
            if (!window.localStorage.getItem(welcomeKey)) {
              shouldGreet = true;
              window.localStorage.setItem(welcomeKey, "1");
            }
          } catch {
            // ignore
          }
          if (shouldGreet) {
            setWelcomeBannerMessage(
              platformConfig.welcomeMessage || "Welcome to the app made by Asad Kharal"
            );
          }
          setAuthToken(token);
          setCurrentUser(user);
          if (typeof remembered === "boolean") {
            setDeviceSaved(remembered);
          }
          setInitialPendingUser(null);
          setInitialExpiredError(null);
          setLockedFolderUnlocked(false);
          setAppLocked(false);
        }}
      />
    );
  }

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const handleSendMessage = (payload: {
    chatId: string;
    msgType: MessageType;
    text: string;
    mediaUrl?: string;
    mediaName?: string;
    mimeType?: string;
    replyToId?: string;
  }) => {
    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const optimistic: ChatMessage = {
      id: tempId,
      tempId,
      chatId: payload.chatId,
      senderEmail: currentUser.email,
      senderName: currentUser.name,
      type: payload.msgType,
      text: payload.text,
      mediaUrl: payload.mediaUrl,
      mediaName: payload.mediaName,
      mimeType: payload.mimeType,
      replyToId: payload.replyToId,
      reactions: {},
      deliveredTo: [currentUser.email],
      readBy: [currentUser.email],
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    sendWs({ type: "message:send", tempId, ...payload });
  };

  const handleSelectChat = (chatId: string) => {
    setActiveChatId(chatId);
    setMobileShowChat(true);
    setSection("chats");
  };

  const handleToggleLockedFolder = () => {
    if (lockedFolderUnlocked) {
      setLockedFolderUnlocked(false);
      if (activeChatId && lockedChatIds.includes(activeChatId)) {
        setActiveChatId(null);
        setMobileShowChat(false);
      }
      return;
    }
    setLockModalState({ mode: "unlock_folder" });
  };

  const handleRequestToggleLockChat = async (chatId: string) => {
    const targetChat = chats.find((c) => c.id === chatId);
    const chatLabel = targetChat?.name || "this chat";
    const isCurrentlyLocked = lockedChatIds.includes(chatId);

    if (!currentUser.hasChatLockPin) {
      setLockModalState({
        mode: "setup_and_lock",
        chatId,
        chatName: chatLabel,
      });
      return;
    }

    if (isCurrentlyLocked) {
      setLockModalState({
        mode: "unlock_single_chat",
        chatId,
        chatName: chatLabel,
      });
      return;
    }

    try {
      const res = await safeFetchJson<{ user: AuthUser; locked: boolean }>(
        "/api/chat-lock/toggle-chat",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chatId }),
        },
        authToken
      );
      setCurrentUser(res.user);
      if (res.locked && !lockedFolderUnlocked && activeChatId === chatId) {
        setActiveChatId(null);
        setMobileShowChat(false);
      }
      setNoticeBanner(
        res.locked
          ? `"${chatLabel}" moved to Locked Chats.`
          : `"${chatLabel}" unlocked.`
      );
    } catch (err) {
      setNoticeBanner(err instanceof Error ? err.message : "Could not update chat lock.");
    }
  };

  const activeChat = chats.find((c) => c.id === activeChatId) || null;
  const activeChatLocked = Boolean(activeChat && lockedChatIds.includes(activeChat.id));
  const accentHex = activeTheme.primary;

  const navButtons: Array<{
    id: NavSection;
    label: string;
    icon: typeof MessageCircle;
    visible: boolean;
    badge?: number;
  }> = [
    {
      id: "chats",
      label: t("nav_chats"),
      icon: MessageCircle,
      visible: true,
      badge: totalUnreadCount,
    },
    { id: "status", label: t("nav_status"), icon: CircleDot, visible: true },
    {
      id: "niches",
      label: t("nav_niches"),
      icon: Clapperboard,
      visible: true,
      badge: niches.length > 0 ? niches.length : undefined,
    },
    {
      id: "media",
      label: t("nav_media"),
      icon: Film,
      visible: true,
    },
    { id: "contacts", label: t("nav_contacts"), icon: Users, visible: true },
    {
      id: "admin",
      label: t("nav_admin"),
      icon: ShieldCheck,
      visible: currentUser.role === "admin",
      badge: pendingLockRequestCount + pendingUsersCount,
    },
    { id: "profile", label: t("nav_settings"), icon: Settings, visible: true },
  ];

  return (
    <div className="flex h-[100dvh] min-h-[100dvh] max-h-[100dvh] w-full max-w-full flex-col overflow-hidden bg-[var(--brand-canvas)] text-slate-900 dark:text-slate-100 md:flex-row">
      {/* Tablet & Laptop Left Navigation Rail */}
      <aside className="hidden md:flex w-16 shrink-0 flex-col items-center justify-between gap-3 overflow-y-auto overflow-x-hidden border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-3">
        <div className="flex flex-col items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSection("chats")}
            title={`${platformConfig.appName} v${platformConfig.appVersion || "0.1"} — Made by Asad Kharal`}
            className="overflow-hidden rounded-xl shadow-xs ring-1 ring-slate-200 dark:ring-slate-700 shrink-0"
          >
            <img
              src={BRAND_LOGO_URL}
              alt={platformConfig.appName}
              className="h-10 w-10 object-cover"
            />
          </button>

          <button
            type="button"
            title="All Features & Quick Controls Sidebar"
            aria-label="Toggle Features Sidebar"
            onClick={() => setFeaturesDrawerOpen((v) => !v)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-deep)] shadow-xs transition"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>

          <nav aria-label="Main sections" className="mt-0.5 flex flex-col items-center gap-1.5">
            {navButtons
              .filter((b) => b.visible)
              .map((btn) => {
                const Icon = btn.icon;
                const active = section === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    title={btn.label}
                    aria-label={btn.label}
                    onClick={() => {
                      if (btn.id === "contacts") setContactsInitialTab("contacts");
                      setSection(btn.id);
                    }}
                    className={`relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                      active
                        ? "bg-[var(--brand-soft)] text-[var(--brand-primary)]"
                        : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    {btn.badge && btn.badge > 0 ? (
                      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--brand-primary)] px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                        {btn.badge > 99 ? "99+" : btn.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="flex flex-col items-center gap-1.5 shrink-0 pb-1">
          <button
            type="button"
            title={
              currentUser.role === "admin"
                ? "SM Admin AI · App Controller & Builder"
                : "Asad AI · Urdu Assistant"
            }
            aria-label={
              currentUser.role === "admin"
                ? "Open Admin AI App Controller"
                : "Open Asad AI Urdu Assistant"
            }
            onClick={() => {
              if (currentUser.role === "admin") setAiInquiryBadgeCount(0);
              setAiModalOpen(true);
            }}
            className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white shadow-xs hover:bg-[var(--brand-deep)]"
          >
            <Bot className="h-4 w-4" aria-hidden="true" />
            {currentUser.role === "admin" && aiInquiryBadgeCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9px] font-bold text-white">
                {aiInquiryBadgeCount > 99 ? "99+" : aiInquiryBadgeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            title="Support · Send to Admin AI"
            aria-label="Open Support"
            onClick={() => {
              if (currentUser.role !== "admin") setAiInitialSupportMode(true);
              setAiModalOpen(true);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] hover:opacity-90"
          >
            <LifeBuoy className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            title="Share App & Invite Link"
            aria-label="Share App & Invite Link"
            onClick={() => setShareModalOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] hover:opacity-90"
          >
            <Share2 className="h-4 w-4" aria-hidden="true" />
          </button>

          {currentUser.appLockEnabled && (
            <button
              type="button"
              title="Lock App Now"
              aria-label="Lock App Now"
              onClick={() => setAppLocked(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-soft-text)] hover:opacity-90"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            title={soundEnabled ? "Mute notification sound" : "Enable notification sound"}
            aria-label="Toggle notification sound"
            onClick={() => setSoundEnabled((s) => !s)}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {soundEnabled ? (
              <Bell className="h-4 w-4" aria-hidden="true" />
            ) : (
              <BellOff className="h-4 w-4 text-slate-400" aria-hidden="true" />
            )}
          </button>

          <span
            title={wsConnected ? "Connected in real time" : "Reconnecting..."}
            className={`h-2.5 w-2.5 rounded-full ${
              wsConnected ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />

          <button
            type="button"
            title={`${currentUser.name} (Settings)`}
            onClick={() => setSection("profile")}
            className="rounded-full"
          >
            <AvatarView
              authToken={authToken}
              dpUrl={currentUser.dpUrl}
              name={currentUser.name}
              color={currentUser.avatarColor}
              sizeClass="h-10 w-10"
              textClass="text-xs"
            />
          </button>

          <button
            type="button"
            title="Sign out"
            aria-label="Sign out"
            onClick={handleSignOut}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <LogOut className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Welcome Greeting Banner for New / First-Visit Users */}
        {welcomeBannerMessage && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 border-b border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-4 py-2.5 text-xs font-bold text-emerald-900 dark:text-emerald-100 shrink-0"
          >
            <span>{welcomeBannerMessage}</span>
            <button
              type="button"
              onClick={() => setWelcomeBannerMessage(null)}
              aria-label="Dismiss welcome greeting"
              className="rounded p-0.5 hover:bg-black/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Custom Admin Feature Highlight Card */}
        {platformConfig.customFeatureBanner?.title &&
          platformConfig.customFeatureBanner.title !== dismissedFeatureTitle && (
            <div className="flex items-center justify-between gap-3 border-b border-[var(--brand-border)] bg-[var(--brand-soft)]/80 px-4 py-2 text-xs text-[var(--brand-soft-text)] shrink-0">
              <div className="min-w-0 flex flex-wrap items-center gap-2">
                {platformConfig.customFeatureBanner.badge && (
                  <span className="rounded bg-[var(--brand-primary)] px-1.5 py-0.5 text-[10px] font-bold text-white uppercase">
                    {platformConfig.customFeatureBanner.badge}
                  </span>
                )}
                <span className="font-bold truncate">
                  {platformConfig.customFeatureBanner.title}:
                </span>
                <span className="truncate">{platformConfig.customFeatureBanner.body}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDismissedFeatureTitle(platformConfig.customFeatureBanner?.title || null)
                }
                aria-label="Dismiss feature banner"
                className="rounded p-0.5 hover:bg-black/10 shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

        {/* In-App Version & Build Update Banner */}
        {hasAppUpdate && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 bg-[var(--brand-deep)] px-4 py-2.5 text-xs font-semibold text-white shrink-0"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-300" />
              <span className="truncate">
                {latestReleaseTitle
                  ? `${t("updateReady")}: ${latestReleaseTitle} (v${platformConfig.appVersion})`
                  : `${t("updateReady")}: ${platformConfig.appName} v${platformConfig.appVersion}`}
              </span>
            </div>
            <button
              type="button"
              disabled={updatingApp}
              onClick={handleApplyAppUpdate}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-white px-3 text-xs font-bold text-[var(--brand-deep)] shadow-xs hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${updatingApp ? "animate-spin" : ""}`} />
              <span>{updatingApp ? "..." : t("updateAndRestart")}</span>
            </button>
          </div>
        )}

        {noticeBanner && (
          <div className="flex items-center justify-between gap-3 border-b border-[var(--brand-border)] bg-[var(--brand-soft)] px-4 py-2 text-xs font-semibold text-[var(--brand-soft-text)] shrink-0">
            <span>{noticeBanner}</span>
            <div className="flex items-center gap-2">
              <PWAInstallBanner
                variant="compact"
                appName={platformConfig.appName}
                accentColor={accentHex}
              />
              <button
                type="button"
                onClick={() => setNoticeBanner(null)}
                aria-label="Dismiss notification"
                className="rounded p-0.5 hover:bg-black/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Unified Compact Mobile Top Header (shown across all phone views except inside an open chat) */}
        {!(section === "chats" && mobileShowChat) && (
          <header className="flex md:hidden shrink-0 items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setFeaturesDrawerOpen(true)}
                title="All Features & Quick Controls"
                aria-label="Open Features Sidebar"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white shadow-xs hover:bg-[var(--brand-deep)]"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="truncate font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                {platformConfig.appName}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                title="Share App & Invite Link"
                aria-label="Share App & Invite Link"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[var(--brand-primary)]"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (currentUser.role !== "admin") setAiInitialSupportMode(true);
                  setAiModalOpen(true);
                }}
                aria-label="Open Support"
                className="flex h-9 items-center gap-1 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] px-2.5 text-[11px] font-bold text-[var(--brand-soft-text)] whitespace-nowrap"
              >
                <LifeBuoy className="h-3.5 w-3.5 shrink-0" />
                <span>{t("support")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (currentUser.role === "admin") setAiInquiryBadgeCount(0);
                  setAiModalOpen(true);
                }}
                aria-label={
                  currentUser.role === "admin"
                    ? "Open SM Admin AI App Controller"
                    : "Open Asad AI Urdu Assistant"
                }
                className="relative flex h-9 items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-2.5 text-[11px] font-bold text-white shadow-xs hover:bg-[var(--brand-deep)] whitespace-nowrap"
              >
                <Bot className="h-3.5 w-3.5 shrink-0" />
                <span>{currentUser.role === "admin" ? t("adminAi") : t("asadAi")}</span>
                {currentUser.role === "admin" && aiInquiryBadgeCount > 0 && (
                  <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 font-mono text-[9px] font-bold text-white">
                    {aiInquiryBadgeCount}
                  </span>
                )}
              </button>
            </div>
          </header>
        )}

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {section === "chats" && (
            <>
              <div
                className={`h-full w-full shrink-0 md:w-[300px] lg:w-[350px] xl:w-[390px] ${
                  mobileShowChat ? "hidden md:block" : "block"
                }`}
              >
                <ChatListPane
                  authToken={authToken}
                  currentUserEmail={currentUser.email}
                  chats={chats}
                  messages={messages}
                  contacts={contacts}
                  activeChatId={activeChatId}
                  lockedChatIds={lockedChatIds}
                  lockedFolderUnlocked={lockedFolderUnlocked}
                  appLockEnabled={Boolean(currentUser.appLockEnabled)}
                  onLockAppNow={() => setAppLocked(true)}
                  onOpenShareLink={() => setShareModalOpen(true)}
                  onOpenSettings={() => {
                    setMobileShowChat(false);
                    setSection("profile");
                  }}
                  onToggleLockedFolder={handleToggleLockedFolder}
                  onSelectChat={handleSelectChat}
                  onOpenNewChat={() => {
                    setContactsInitialTab("contacts");
                    setSection("contacts");
                  }}
                  onOpenPublicRooms={() => {
                    setContactsInitialTab("rooms");
                    setSection("contacts");
                  }}
                  onOpenNewGroup={() => {
                    setContactsInitialTab("new_group");
                    setSection("contacts");
                  }}
                  onClearChat={(chatId) =>
                    sendWs({ type: "chat:clear", chatId })
                  }
                  onDeleteChat={(chatId, scope) =>
                    sendWs({ type: "chat:delete", chatId, scope })
                  }
                />
              </div>

              <div
                className={`h-full min-w-0 flex-1 ${
                  mobileShowChat ? "block" : "hidden md:block"
                }`}
              >
                <ChatWindowPane
                  authToken={authToken}
                  currentUserEmail={currentUser.email}
                  currentUserRole={currentUser.role}
                  appName={platformConfig.appName}
                  chat={activeChat}
                  allChats={chats}
                  messages={messages}
                  contacts={contacts}
                  typingUsers={typingUsers}
                  isChatLocked={activeChatLocked}
                  onRequestToggleLockChat={handleRequestToggleLockChat}
                  onBackMobile={() => setMobileShowChat(false)}
                  onSendMessage={handleSendMessage}
                  onEditMessage={(messageId, text) =>
                    sendWs({ type: "message:edit", messageId, text })
                  }
                  onForwardMessage={(messageId, targetChatId) =>
                    sendWs({ type: "message:forward", messageId, targetChatId })
                  }
                  onStarMessage={(messageId) =>
                    sendWs({ type: "message:star", messageId })
                  }
                  onPinMessage={(chatId, messageId) =>
                    sendWs({ type: "message:pin", chatId, messageId })
                  }
                  onEmitTyping={(chatId, isTyping) =>
                    sendWs({ type: "typing", chatId, isTyping })
                  }
                  onReactMessage={(messageId, emoji) =>
                    sendWs({ type: "message:react", messageId, emoji })
                  }
                  onDeleteMessage={(messageId) =>
                    sendWs({ type: "message:delete", messageId })
                  }
                  onDeleteMessageForMe={(messageId) =>
                    sendWs({ type: "message:delete_for_me", messageId })
                  }
                  onClearChat={(chatId) =>
                    sendWs({ type: "chat:clear", chatId })
                  }
                  onDeleteChat={(chatId, scope) =>
                    sendWs({ type: "chat:delete", chatId, scope })
                  }
                  onMarkChatRead={(chatId) =>
                    sendWs({ type: "message:read", chatId })
                  }
                  onStartCall={(mode, peerEmail, peerName, chatId) =>
                    setActiveCall({
                      mode,
                      direction: "outgoing",
                      status: "ringing",
                      peerEmail,
                      peerName,
                      chatId,
                    })
                  }
                  onChatUpdated={(up) =>
                    setChats((prev) => prev.map((c) => (c.id === up.id ? up : c)))
                  }
                  onLeftGroup={(leftId) => {
                    setChats((prev) => prev.filter((c) => c.id !== leftId));
                    setActiveChatId(null);
                    setMobileShowChat(false);
                  }}
                />
              </div>
            </>
          )}

          {section === "status" && (
            <div className="h-full w-full overflow-hidden">
              <StatusView
                authToken={authToken}
                currentUser={currentUser}
                statuses={statuses}
                appUpdates={appUpdates}
                platformConfig={platformConfig}
                hasAppUpdate={hasAppUpdate}
                updatingApp={updatingApp}
                onApplyAppUpdate={handleApplyAppUpdate}
                onStatusAdded={(st) =>
                  setStatuses((prev) =>
                    prev.some((s) => s.id === st.id) ? prev : [st, ...prev]
                  )
                }
                onStatusViewed={(st) =>
                  setStatuses((prev) => prev.map((s) => (s.id === st.id ? st : s)))
                }
              />
            </div>
          )}

          {section === "niches" && (
            <div className="h-full w-full overflow-hidden">
              <NichesView
                authToken={authToken}
                currentUser={currentUser}
                niches={niches}
                onNichesUpdated={setNiches}
                onAskAiAboutNiche={(question) => {
                  setAiInitialPrompt(question);
                  setAiModalOpen(true);
                }}
              />
            </div>
          )}

          {section === "media" && (
            <div className="h-full w-full overflow-hidden">
              <MediaStudioView
                authToken={authToken}
                currentUser={currentUser}
                pendingProject={pendingMediaProject}
                onConsumePendingProject={() => setPendingMediaProject(null)}
              />
            </div>
          )}

          {section === "contacts" && (
            <div className="h-full w-full overflow-hidden">
              <ContactsView
                authToken={authToken}
                currentUserEmail={currentUser.email}
                currentUserRole={currentUser.role}
                allowMemberToMemberChat={platformConfig.allowMemberToMemberChat}
                contacts={contacts}
                publicRooms={publicRooms}
                initialTab={contactsInitialTab}
                onOpenShareLink={() => setShareModalOpen(true)}
                onOpenChat={(chat) => {
                  setChats((prev) =>
                    prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev]
                  );
                  setActiveChatId(chat.id);
                  setMobileShowChat(true);
                  setSection("chats");
                }}
              />
            </div>
          )}

          {section === "admin" && currentUser.role === "admin" && (
            <div className="h-full w-full max-w-full overflow-y-auto overflow-x-hidden bg-[var(--brand-canvas)] p-3 sm:p-6">
              <div className="mx-auto w-full max-w-5xl">
                <AdminPanelSection
                  authToken={authToken}
                  currentUser={currentUser}
                  platformConfig={platformConfig}
                  appUpdates={appUpdates}
                  liveLockRequests={lockResetRequests}
                  refreshSignal={adminRefreshSignal}
                  onOpenAdminAi={() => setAiModalOpen(true)}
                  onPlatformConfigUpdated={setPlatformConfig}
                  onAppUpdatesUpdated={setAppUpdates}
                  onLockRequestsUpdated={setLockResetRequests}
                  onPendingCountChange={setPendingUsersCount}
                />
              </div>
            </div>
          )}

          {section === "profile" && (
            <div className="h-full w-full overflow-hidden">
              <ProfileSettingsView
                authToken={authToken}
                currentUser={currentUser}
                platformConfig={platformConfig}
                appUpdates={appUpdates}
                userThemeChoice={userThemeChoice}
                onSelectUserTheme={handleSelectUserTheme}
                userWallpaperChoice={userWallpaperChoice}
                onSelectUserWallpaper={handleSelectUserWallpaper}
                userFontChoice={userFontChoice}
                onSelectUserFont={handleSelectUserFont}
                userAnimChoice={userAnimChoice}
                onSelectUserAnim={handleSelectUserAnim}
                soundEnabled={soundEnabled}
                selectedSoundId={selectedSoundId}
                onSelectSoundId={(id) => {
                  setSelectedSoundId(id);
                  setSoundEnabled(id !== "silent");
                }}
                deviceSaved={deviceSaved}
                hasAppUpdate={hasAppUpdate}
                updatingApp={updatingApp}
                onApplyAppUpdate={handleApplyAppUpdate}
                onToggleSound={() => setSoundEnabled((s) => !s)}
                onToggleDeviceRemember={handleToggleDeviceRemember}
                onLockAppNow={() => setAppLocked(true)}
                onOpenUpdates={() => {
                  setMobileShowChat(false);
                  setSection("status");
                }}
                onOpenShareLink={() => setShareModalOpen(true)}
                onOpenSupport={() => {
                  if (currentUser.role !== "admin") setAiInitialSupportMode(true);
                  setAiModalOpen(true);
                }}
                onUserUpdated={(u) => setCurrentUser(u)}
                onSignOut={handleSignOut}
                onDeleteAccount={
                  currentUser.role !== "admin" ? handleDeleteOwnAccount : undefined
                }
              />
            </div>
          )}
        </div>
      </div>

      {/* Mobile Bottom Tab Bar (hidden on tablet/laptop md+ and inside an active chat) */}
      {!(section === "chats" && mobileShowChat) && (
        <nav
          aria-label="Mobile navigation"
          className="flex shrink-0 items-center justify-between gap-0.5 overflow-x-auto border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-1 py-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] md:hidden"
        >
          {navButtons
            .filter((b) => b.visible)
            .map((btn) => {
              const Icon = btn.icon;
              const active = section === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    if (btn.id === "contacts") setContactsInitialTab("contacts");
                    setMobileShowChat(false);
                    setSection(btn.id);
                  }}
                  className={`relative flex min-h-[44px] min-w-[52px] flex-1 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-medium ${
                    active
                      ? "text-[var(--brand-primary)] font-semibold bg-[var(--brand-soft)]/50"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="max-w-full truncate">{btn.label}</span>
                  {btn.badge && btn.badge > 0 ? (
                    <span className="absolute right-1.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--brand-primary)] px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                      {btn.badge > 9 ? "9+" : btn.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
        </nav>
      )}

      {/* Separate AI Chatbots: Admin AI App Controller vs Member Support/Urdu AI */}
      {currentUser.role === "admin" ? (
        <AdminAiModal
          open={aiModalOpen}
          authToken={authToken}
          platformConfig={platformConfig}
          initialPrompt={aiInitialPrompt}
          refreshSignal={adminRefreshSignal}
          onClearInitialPrompt={() => setAiInitialPrompt(undefined)}
          onPlatformConfigUpdated={setPlatformConfig}
          onAppUpdatesUpdated={setAppUpdates}
          onNichesUpdated={setNiches}
          onOpenMediaProject={(project) => {
            setAiModalOpen(false);
            setPendingMediaProject(project);
            setMobileShowChat(false);
            setSection("media");
          }}
          onInquiriesCleared={() => setAiInquiryBadgeCount(0)}
          onOpenAdminPanel={() => {
            setAiModalOpen(false);
            setMobileShowChat(false);
            setSection("admin");
          }}
          onClose={() => setAiModalOpen(false)}
        />
      ) : (
        <AiAssistantModal
          open={aiModalOpen}
          authToken={authToken}
          appName={platformConfig.appName}
          adminOnline={adminOnline}
          initialPrompt={aiInitialPrompt}
          initialSupportMode={aiInitialSupportMode}
          onClearInitialPrompt={() => setAiInitialPrompt(undefined)}
          onClearInitialSupportMode={() => setAiInitialSupportMode(false)}
          onOpenChatId={(chatId) => {
            setAiModalOpen(false);
            setActiveChatId(chatId);
            setMobileShowChat(true);
            setSection("chats");
          }}
          onOpenMediaProject={(project) => {
            setAiModalOpen(false);
            setPendingMediaProject(project);
            setMobileShowChat(false);
            setSection("media");
          }}
          onClose={() => setAiModalOpen(false)}
        />
      )}

      {/* Chat Lock Password / Forgot / Recovery Code Modal */}
      {lockModalState && (
        <ChatLockModal
          authToken={authToken}
          mode={lockModalState.mode}
          targetChatId={lockModalState.chatId}
          targetChatName={lockModalState.chatName}
          hasExistingPin={Boolean(currentUser.hasChatLockPin)}
          onClose={() => setLockModalState(null)}
          onUnlockedFolder={() => setLockedFolderUnlocked(true)}
          onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
        />
      )}

      {/* Real WebRTC Audio/Video Call Modal */}
      {activeCall && (
        <CallModal
          call={activeCall}
          sendSignal={sendWs}
          incomingSignalsRef={incomingCallSignalsRef}
          onClose={() => setActiveCall(null)}
        />
      )}

      {/* Fullscreen App Lock Overlay */}
      {appLocked && currentUser.appLockEnabled && (
        <AppLockOverlay
          authToken={authToken}
          currentUser={currentUser}
          platformConfig={platformConfig}
          onUnlocked={() => setAppLocked(false)}
          onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
          onSignOut={handleSignOut}
        />
      )}

      {shareModalOpen && (
        <ShareLinkModal
          authToken={authToken}
          appName={platformConfig.appName}
          accentColor={accentHex}
          isAdmin={currentUser.role === "admin"}
          onClose={() => setShareModalOpen(false)}
          onOpenAdminPanel={() => {
            setMobileShowChat(false);
            setSection("admin");
          }}
        />
      )}

      <FeaturesSidebarDrawer
        open={featuresDrawerOpen}
        onClose={() => setFeaturesDrawerOpen(false)}
        currentUser={currentUser}
        platformConfig={platformConfig}
        currentTheme={activeTheme}
        activeSection={section}
        onNavigateSection={(sec) => {
          if (sec === "contacts") setContactsInitialTab("contacts");
          setMobileShowChat(false);
          setSection(sec);
        }}
        onOpenAi={() => {
          if (currentUser.role === "admin") setAiInquiryBadgeCount(0);
          setAiModalOpen(true);
        }}
        onOpenSupport={() => {
          if (currentUser.role !== "admin") setAiInitialSupportMode(true);
          setAiModalOpen(true);
        }}
        onOpenShareModal={() => setShareModalOpen(true)}
        onLockApp={() => setAppLocked(true)}
        onSignOut={handleSignOut}
        unreadCount={totalUnreadCount}
        pendingAdminCount={pendingLockRequestCount + pendingUsersCount}
      />

      {/* Mandatory Update Lock Gate Modal for non-admin users */}
      {isMandatoryUpdateLock && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mandatory-update-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-white dark:bg-slate-900 p-6 text-center shadow-2xl space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--brand-primary)] text-white shadow-lg">
              <RefreshCw className={`h-7 w-7 ${updatingApp ? "animate-spin" : ""}`} />
            </div>
            <div className="space-y-1.5">
              <span className="inline-block rounded-md bg-[var(--brand-soft)] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[var(--brand-soft-text)]">
                v{platformConfig.appVersion || "0.2"} Required
              </span>
              <h2
                id="mandatory-update-title"
                className="font-display text-xl font-extrabold text-slate-900 dark:text-white"
              >
                {latestReleaseTitle || `${platformConfig.appName} Update Ready`}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {latestReleaseNotes ||
                  "Admin ne app ka naya update publish kar diya hai. Aage barhne ke liye neeche 'Update App Now' button dabayein."}
              </p>
            </div>
            <button
              type="button"
              disabled={updatingApp}
              onClick={handleApplyAppUpdate}
              style={{ backgroundColor: "var(--brand-primary)" }}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-bold text-white shadow-md hover:opacity-95 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${updatingApp ? "animate-spin" : ""}`} />
              <span>{updatingApp ? "Updating..." : "Update App Now"}</span>
            </button>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
