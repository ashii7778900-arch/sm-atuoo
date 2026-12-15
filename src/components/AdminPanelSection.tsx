import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  ImagePlus,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  Rocket,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  UserX,
  X,
} from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import {
  ADMIN_EMAIL_ADDRESS,
  auth,
  signInWithGooglePopup,
} from "../firebase";
import {
  getAdminCloudBackupManifest,
  pullAdminCloudBackupSnapshot,
  pushAdminCloudBackupSnapshot,
  type ServerDatabaseSnapshot,
} from "../services/cloudPersistence";
import {
  AppUpdatePost,
  AuthUser,
  InviteCodeRecord,
  JoinedUserArchiveRecord,
  LockResetRequest,
  PlatformConfig,
} from "../types";
import { safeFetchJson } from "../utils/apiClient";
import { formatUserIdentity } from "../utils/contactDisplay";
import { AuthImageBanner } from "./AvatarView";
import { ImageAdjusterModal } from "./ImageAdjusterModal";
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

interface AnalyticsSummary {
  totalUsers: number;
  activeUsers: number;
  pendingUsers: number;
  suspendedUsers: number;
  expiredUsers: number;
  onlineCount: number;
  totalMessages: number;
  totalActiveMinutes: number;
  totalAiQuestions: number;
  totalStatuses: number;
}

interface AdminPanelSectionProps {
  authToken: string;
  currentUser: AuthUser;
  platformConfig: PlatformConfig;
  appUpdates: AppUpdatePost[];
  liveLockRequests: LockResetRequest[];
  refreshSignal?: number;
  onPlatformConfigUpdated: (config: PlatformConfig) => void;
  onAppUpdatesUpdated: (updates: AppUpdatePost[]) => void;
  onLockRequestsUpdated: (requests: LockResetRequest[]) => void;
  onPendingCountChange?: (count: number) => void;
  onOpenAdminAi?: () => void;
}

function bumpVersionClient(ver: string | undefined): string {
  const parts = String(ver || "0.1")
    .split(".")
    .map((n) => Number.parseInt(n, 10));
  if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
    return `${parts[0]}.${parts[1] + 1}`;
  }
  return "0.2";
}

function formatExpiryBadge(expiresAt?: string): { text: string; expired: boolean } {
  if (!expiresAt) return { text: "Unlimited", expired: false };
  const ms = new Date(expiresAt).getTime();
  if (Number.isNaN(ms)) return { text: "Unlimited", expired: false };
  const diffMs = ms - Date.now();
  if (diffMs <= 0) return { text: "Expired", expired: true };
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return {
    text: `${days}d left (${new Date(ms).toLocaleDateString()})`,
    expired: false,
  };
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // iframe clipboard permission may block async clipboard API; fall back below
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const AdminPanelSection: React.FC<AdminPanelSectionProps> = ({
  authToken,
  currentUser,
  platformConfig,
  appUpdates,
  liveLockRequests,
  refreshSignal = 0,
  onPlatformConfigUpdated,
  onAppUpdatesUpdated,
  onLockRequestsUpdated,
  onPendingCountChange,
  onOpenAdminAi,
}) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [joinedUsers, setJoinedUsers] = useState<JoinedUserArchiveRecord[]>([]);
  const [expandedUserProfileId, setExpandedUserProfileId] = useState<string | null>(null);
  const [invites, setInvites] = useState<InviteCodeRecord[]>([]);
  const [masterInviteUrl, setMasterInviteUrl] = useState<string>("");
  const [analyticsSummary, setAnalyticsSummary] = useState<AnalyticsSummary | null>(null);
  const [publicSignupEnabled, setPublicSignupEnabled] = useState<boolean>(
    platformConfig.publicSignupEnabled
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [baseAppUrl, setBaseAppUrl] = useState<string>(() => window.location.origin);
  const [sharedUrlActive, setSharedUrlActive] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deletingInviteCode, setDeletingInviteCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDeleteInvite = async (code: string) => {
    if (!window.confirm(`Are you sure you want to delete invite ${code}?`)) return;
    setDeletingInviteCode(code);
    try {
      await safeFetchJson<{ success: boolean }>(
        `/api/admin/invites/${code}`,
        { method: "DELETE" },
        authToken
      );
      loadOverview();
    } catch (err: any) {
      alert(err?.message || "Failed to delete invite.");
    } finally {
      setDeletingInviteCode(null);
    }
  };

  // Per-user duration picker state
  const [userDurations, setUserDurations] = useState<
    Record<string, { value: string; unit: "days" | "months" | "unlimited" }>
  >({});
  const [userBusyId, setUserBusyId] = useState<string | null>(null);
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<string | null>(null);

  // Live App Customization form state
  const [appName, setAppName] = useState(platformConfig.appName);
  const [appTagline, setAppTagline] = useState(platformConfig.appTagline);
  const [welcomeMessage, setWelcomeMessage] = useState(
    platformConfig.welcomeMessage || "Welcome to the app made by Asad Kharal"
  );
  const [themeId, setThemeId] = useState(platformConfig.themeId || DEFAULT_THEME_ID);
  const [wallpaperId, setWallpaperId] = useState(
    platformConfig.wallpaperId || DEFAULT_WALLPAPER_ID
  );
  const [fontId, setFontId] = useState(platformConfig.fontId || DEFAULT_FONT_ID);
  const [animationThemeId, setAnimationThemeId] = useState(
    platformConfig.animationThemeId || DEFAULT_ANIMATION_THEME_ID
  );
  const [accentColor, setAccentColor] = useState(platformConfig.accentColor);
  const [bannerMessage, setBannerMessage] = useState(platformConfig.bannerMessage || "");
  const [appBannerUrl, setAppBannerUrl] = useState<string | undefined>(
    platformConfig.appBannerUrl
  );
  const [pendingBannerFile, setPendingBannerFile] = useState<File | null>(null);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [savedBranding, setSavedBranding] = useState(false);

  const [allowMemberToMemberChatVal, setAllowMemberToMemberChatVal] = useState(
    platformConfig.allowMemberToMemberChat
  );
  const [requireAdminApprovalVal, setRequireAdminApprovalVal] = useState(
    platformConfig.requireAdminApproval
  );
  const [aiAutoReplyWhenOfflineVal, setAiAutoReplyWhenOfflineVal] = useState(
    platformConfig.aiAutoReplyWhenOffline
  );
  const [savedPrivacySettings, setSavedPrivacySettings] = useState(false);

  const handleSavePrivacySettings = async () => {
    const res = await patchSettings({
      allowMemberToMemberChat: allowMemberToMemberChatVal,
      requireAdminApproval: requireAdminApprovalVal,
      aiAutoReplyWhenOffline: aiAutoReplyWhenOfflineVal,
    });
    if (res) {
      setSavedPrivacySettings(true);
      setTimeout(() => setSavedPrivacySettings(false), 3000);
    }
  };

  // App Version Release state
  const [nextVersionInput, setNextVersionInput] = useState(() =>
    bumpVersionClient(platformConfig.appVersion)
  );
  const [releaseTitle, setReleaseTitle] = useState("");
  const [releaseNotes, setReleaseNotes] = useState("");
  const [forceUpdate, setForceUpdate] = useState(Boolean(platformConfig.forceUpdateRequired));
  const [releasingVersion, setReleasingVersion] = useState(false);
  const [releaseNotice, setReleaseNotice] = useState<string | null>(null);

  // Publish App Update form state
  const [updTitle, setUpdTitle] = useState("");
  const [updBody, setUpdBody] = useState("");
  const [updCategory, setUpdCategory] = useState<"feature" | "announcement" | "maintenance">(
    "feature"
  );
  const [postingUpdate, setPostingUpdate] = useState(false);

  // Chat Lock & App Lock Recovery Approval state
  const [masterRecoveryCode, setMasterRecoveryCode] = useState("");
  const [showMasterCode, setShowMasterCode] = useState(false);
  const [lockActionBusyId, setLockActionBusyId] = useState<string | null>(null);
  const [issuedCodes, setIssuedCodes] = useState<Record<string, string>>({});

  // Personalized invite inputs
  const [inviteRecipientName, setInviteRecipientName] = useState("");
  const [inviteTargetEmail, setInviteTargetEmail] = useState("");
  const [inviteTargetPhone, setInviteTargetPhone] = useState("");

  // Permanent Firestore Cloud Vault & JSON Backup state
  const [cloudEmail, setCloudEmail] = useState<string | null>(
    auth.currentUser?.email || null
  );
  const [cloudManifest, setCloudManifest] = useState<{
    exists: boolean;
    userCount: number;
    chatCount: number;
    messageCount: number;
    inviteCount: number;
    version: number;
  } | null>(null);
  const [cloudBusy, setCloudBusy] = useState<
    "connect" | "sync" | "restore" | "export" | "import" | null
  >(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);

  useEffect(() => {
    setPublicSignupEnabled(platformConfig.publicSignupEnabled);
    setAppName(platformConfig.appName);
    setAppTagline(platformConfig.appTagline);
    setWelcomeMessage(
      platformConfig.welcomeMessage || "Welcome to the app made by Asad Kharal"
    );
    setThemeId(platformConfig.themeId || DEFAULT_THEME_ID);
    setWallpaperId(platformConfig.wallpaperId || DEFAULT_WALLPAPER_ID);
    setFontId(platformConfig.fontId || DEFAULT_FONT_ID);
    setAnimationThemeId(platformConfig.animationThemeId || DEFAULT_ANIMATION_THEME_ID);
    setAccentColor(platformConfig.accentColor);
    setBannerMessage(platformConfig.bannerMessage || "");
    setAppBannerUrl(platformConfig.appBannerUrl);
    setNextVersionInput(bumpVersionClient(platformConfig.appVersion));
    setForceUpdate(Boolean(platformConfig.forceUpdateRequired));
    setAllowMemberToMemberChatVal(platformConfig.allowMemberToMemberChat);
    setRequireAdminApprovalVal(platformConfig.requireAdminApproval);
    setAiAutoReplyWhenOfflineVal(platformConfig.aiAutoReplyWhenOffline);
  }, [platformConfig]);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const data = await safeFetchJson<{
        users: AuthUser[];
        joinedUsers?: JoinedUserArchiveRecord[];
        invites: InviteCodeRecord[];
        masterInviteUrl?: string;
        analyticsSummary?: AnalyticsSummary;
        settings?: PlatformConfig;
        masterRecoveryCode?: string;
        appUpdates?: AppUpdatePost[];
        lockResetRequests?: LockResetRequest[];
        sharedAppUrl?: string;
        sharedUrlActive?: boolean;
      }>("/api/admin/overview", {}, authToken);
      setUsers(data.users);
      if (Array.isArray(data.joinedUsers)) {
        setJoinedUsers(data.joinedUsers);
      }
      setInvites(data.invites);
      if (data.masterInviteUrl) {
        setMasterInviteUrl(data.masterInviteUrl);
      }
      if (data.analyticsSummary) {
        setAnalyticsSummary(data.analyticsSummary);
        onPendingCountChange?.(data.analyticsSummary.pendingUsers);
      } else {
        onPendingCountChange?.(
          data.users.filter((u) => u.role !== "admin" && u.status === "pending").length
        );
      }
      if (data.settings) {
        onPlatformConfigUpdated(data.settings);
      }
      if (typeof data.masterRecoveryCode === "string") {
        setMasterRecoveryCode(data.masterRecoveryCode);
      }
      if (Array.isArray(data.appUpdates)) {
        onAppUpdatesUpdated(data.appUpdates);
      }
      if (Array.isArray(data.lockResetRequests)) {
        onLockRequestsUpdated(data.lockResetRequests);
      }
      if (data.sharedAppUrl) {
        setBaseAppUrl(data.sharedAppUrl);
      }
      if (typeof data.sharedUrlActive === "boolean") {
        setSharedUrlActive(data.sharedUrlActive);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load admin overview.");
    } finally {
      setLoading(false);
    }
  }, [
    authToken,
    onPlatformConfigUpdated,
    onAppUpdatesUpdated,
    onLockRequestsUpdated,
    onPendingCountChange,
  ]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview, refreshSignal]);

  const refreshCloudManifest = useCallback(async () => {
    try {
      const m = await getAdminCloudBackupManifest();
      setCloudManifest(m);
    } catch {
      // ignore permission/offline manifest error in card preview
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setCloudEmail(fbUser?.email || null);
      if (
        fbUser?.emailVerified &&
        fbUser.email?.toLowerCase() === ADMIN_EMAIL_ADDRESS.toLowerCase()
      ) {
        void refreshCloudManifest();
      } else {
        setCloudManifest(null);
      }
    });
    return () => unsub();
  }, [refreshCloudManifest]);

  const handleConnectGoogleCloud = async () => {
    setCloudBusy("connect");
    setError(null);
    setCloudNotice(null);
    try {
      const fbUser = await signInWithGooglePopup();
      setCloudEmail(fbUser.email || null);
      if (fbUser.email?.toLowerCase() !== ADMIN_EMAIL_ADDRESS.toLowerCase()) {
        setError(
          `Signed into ${fbUser.email}. Cloud Vault requires Admin Google account ${ADMIN_EMAIL_ADDRESS}.`
        );
        return;
      }
      await refreshCloudManifest();
      const snapshot = await safeFetchJson<ServerDatabaseSnapshot>(
        "/api/admin/database/backup",
        {},
        authToken
      );
      const result = await pushAdminCloudBackupSnapshot(snapshot, false);
      await refreshCloudManifest();
      setCloudNotice(
        result.uploadedRecords > 0
          ? `Connected & synced ${result.uploadedRecords} records to Cloud Vault!`
          : `Connected to Google Cloud Vault (${ADMIN_EMAIL_ADDRESS}). Auto-sync active!`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not connect Google Cloud Backup."
      );
    } finally {
      setCloudBusy(null);
    }
  };

  const handleSyncToCloudNow = async () => {
    setCloudBusy("sync");
    setError(null);
    setCloudNotice(null);
    try {
      const snapshot = await safeFetchJson<ServerDatabaseSnapshot>(
        "/api/admin/database/backup",
        {},
        authToken
      );
      const result = await pushAdminCloudBackupSnapshot(snapshot, true);
      await refreshCloudManifest();
      setCloudNotice(
        `Cloud Vault updated: ${result.uploadedRecords} records (${result.totalTracked} total tracked) saved permanently.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cloud backup sync failed.");
    } finally {
      setCloudBusy(null);
    }
  };

  const handleRestoreFromCloudNow = async () => {
    setCloudBusy("restore");
    setError(null);
    setCloudNotice(null);
    try {
      const cloudData = await pullAdminCloudBackupSnapshot();
      if (!cloudData) {
        setCloudNotice("No cloud backup snapshot found yet. Click Sync to Cloud first.");
        return;
      }
      const restored = await safeFetchJson<{
        ok: boolean;
        restoredUsers?: number;
        totalUsers?: number;
        totalMessages?: number;
      }>(
        "/api/admin/database/restore",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ database: cloudData }),
        },
        authToken
      );
      await loadOverview();
      setCloudNotice(
        `Restored from Cloud Vault: ${restored.totalUsers ?? 0} users & ${
          restored.totalMessages ?? 0
        } messages active!`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore from Cloud Vault.");
    } finally {
      setCloudBusy(null);
    }
  };

  const handleDownloadJsonBackup = async () => {
    setCloudBusy("export");
    setError(null);
    try {
      const res = await fetch("/api/admin/database/backup", {
        credentials: "include",
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error("Failed to download JSON backup.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sm-automations-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setCloudNotice("JSON backup file downloaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not download backup.");
    } finally {
      setCloudBusy(null);
    }
  };

  const handleImportJsonBackup = async (file: File) => {
    setCloudBusy("import");
    setError(null);
    setCloudNotice(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const restored = await safeFetchJson<{
        ok: boolean;
        totalUsers?: number;
        totalMessages?: number;
      }>(
        "/api/admin/database/restore",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ database: parsed }),
        },
        authToken
      );
      await loadOverview();
      setCloudNotice(
        `JSON backup restored: ${restored.totalUsers ?? 0} users & ${
          restored.totalMessages ?? 0
        } messages merged!`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid JSON backup file.");
    } finally {
      setCloudBusy(null);
    }
  };

  const patchSettings = async (patch: Record<string, unknown>) => {
    setSavingSettings(true);
    setError(null);
    try {
      const res = await safeFetchJson<{
        settings: PlatformConfig;
        masterRecoveryCode?: string;
      }>(
        "/api/admin/settings",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        authToken
      );
      setPublicSignupEnabled(res.settings.publicSignupEnabled);
      onPlatformConfigUpdated(res.settings);
      if (typeof res.masterRecoveryCode === "string") {
        setMasterRecoveryCode(res.masterRecoveryCode);
      }
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update settings.");
      return null;
    } finally {
      setSavingSettings(false);
    }
  };

  const handleConfirmAdjustedAppBanner = async (dataUrl: string, fileName: string) => {
    setPendingBannerFile(null);
    setUploadingBanner(true);
    setError(null);
    try {
      const uploaded = await safeFetchJson<{ mediaUrl: string }>(
        "/api/chat-media",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataUrl, fileName, mimeType: "image/jpeg" }),
        },
        authToken
      );
      setAppBannerUrl(uploaded.mediaUrl);
      await patchSettings({ appBannerUrl: uploaded.mediaUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload adjusted app banner.");
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleSaveCustomization = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedBranding(false);
    const res = await patchSettings({
      appName: appName.trim(),
      appTagline: appTagline.trim(),
      welcomeMessage: welcomeMessage.trim() || "Welcome to the app made by Asad Kharal",
      themeId,
      wallpaperId,
      fontId,
      animationThemeId,
      accentColor,
      bannerMessage: bannerMessage.trim(),
      appBannerUrl: appBannerUrl || "",
      ...(masterRecoveryCode.trim()
        ? { masterRecoveryCode: masterRecoveryCode.trim() }
        : {}),
    });
    if (res) {
      setSavedBranding(true);
      setTimeout(() => setSavedBranding(false), 2200);
    }
  };

  const handleReleaseVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    setReleasingVersion(true);
    setError(null);
    setReleaseNotice(null);
    try {
      const res = await safeFetchJson<{
        settings: PlatformConfig;
        appUpdates: AppUpdatePost[];
      }>(
        "/api/admin/release-version",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            version: nextVersionInput.trim(),
            title: releaseTitle.trim() || undefined,
            notes: releaseNotes.trim() || undefined,
            forceUpdate,
          }),
        },
        authToken
      );
      onPlatformConfigUpdated(res.settings);
      onAppUpdatesUpdated(res.appUpdates);
      setReleaseTitle("");
      setReleaseNotes("");
      setReleaseNotice(
        `Version v${res.settings.appVersion} released${
          forceUpdate ? " (Mandatory Update Lock Gate ON)" : ""
        }! Every active user will now see the Update prompt.`
      );
      setTimeout(() => setReleaseNotice(null), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish version release.");
    } finally {
      setReleasingVersion(false);
    }
  };

  const handlePostAppUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updTitle.trim() || !updBody.trim()) return;
    setPostingUpdate(true);
    setError(null);
    try {
      const res = await safeFetchJson<{ appUpdates: AppUpdatePost[] }>(
        "/api/admin/app-updates",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: updTitle.trim(),
            body: updBody.trim(),
            category: updCategory,
          }),
        },
        authToken
      );
      onAppUpdatesUpdated(res.appUpdates);
      setUpdTitle("");
      setUpdBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish app update.");
    } finally {
      setPostingUpdate(false);
    }
  };

  const handleDeleteAppUpdate = async (id: string) => {
    try {
      const res = await safeFetchJson<{ appUpdates: AppUpdatePost[] }>(
        `/api/admin/app-updates/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        authToken
      );
      onAppUpdatesUpdated(res.appUpdates);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete update.");
    }
  };

  const handleApproveLockRequest = async (reqId: string, sendViaChat: boolean) => {
    setLockActionBusyId(reqId);
    setError(null);
    try {
      const res = await safeFetchJson<{
        request: LockResetRequest;
        recoveryCode: string;
      }>(
        `/api/admin/lock-requests/${encodeURIComponent(reqId)}/approve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sendViaChat }),
        },
        authToken
      );
      onLockRequestsUpdated(
        liveLockRequests.map((r) => (r.id === reqId ? res.request : r))
      );
      setIssuedCodes((prev) => ({ ...prev, [reqId]: res.recoveryCode }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve request.");
    } finally {
      setLockActionBusyId(null);
    }
  };

  const handleRejectLockRequest = async (reqId: string) => {
    setLockActionBusyId(reqId);
    setError(null);
    try {
      const res = await safeFetchJson<{ request: LockResetRequest }>(
        `/api/admin/lock-requests/${encodeURIComponent(reqId)}/reject`,
        { method: "POST" },
        authToken
      );
      onLockRequestsUpdated(
        liveLockRequests.map((r) => (r.id === reqId ? res.request : r))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject request.");
    } finally {
      setLockActionBusyId(null);
    }
  };

  const handleCreateInvite = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setCreatingInvite(true);
    setError(null);
    try {
      const data = await safeFetchJson<{ invite: InviteCodeRecord }>(
        "/api/admin/invites",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipientName: inviteRecipientName.trim() || undefined,
            targetEmail: inviteTargetEmail.trim() || undefined,
            targetPhone: inviteTargetPhone.trim() || undefined,
          }),
        },
        authToken
      );
      setInvites((prev) => [data.invite, ...prev]);
      setInviteRecipientName("");
      setInviteTargetEmail("");
      setInviteTargetPhone("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create invite.");
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleToggleInvite = async (code: string, active: boolean) => {
    try {
      const data = await safeFetchJson<{ invite: InviteCodeRecord }>(
        `/api/admin/invites/${encodeURIComponent(code)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active }),
        },
        authToken
      );
      setInvites((prev) => prev.map((i) => (i.code === code ? data.invite : i)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update invite.");
    }
  };

  const getUserDuration = (userId: string) =>
    userDurations[userId] || { value: "30", unit: "days" as const };

  const setUserDurationField = (
    userId: string,
    patch: Partial<{ value: string; unit: "days" | "months" | "unlimited" }>
  ) => {
    setUserDurations((prev) => {
      const current = prev[userId] || { value: "30", unit: "days" as const };
      return { ...prev, [userId]: { ...current, ...patch } };
    });
  };

  const handleUpdateUserAccess = async (
    userId: string,
    nextStatus: "active" | "suspended",
    applyDuration: boolean
  ) => {
    setUserBusyId(userId);
    setError(null);
    const dur = getUserDuration(userId);
    try {
      const data = await safeFetchJson<{ user: AuthUser }>(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: nextStatus,
            ...(applyDuration
              ? {
                  durationUnit: dur.unit,
                  durationValue:
                    dur.unit === "unlimited"
                      ? undefined
                      : Number.parseInt(dur.value, 10) || 30,
                }
              : {}),
          }),
        },
        authToken
      );
      setUsers((prev) => {
        const next = prev.map((u) => (u.id === userId ? data.user : u));
        onPendingCountChange?.(
          next.filter((u) => u.role !== "admin" && u.status === "pending").length
        );
        return next;
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update user.");
    } finally {
      setUserBusyId(null);
    }
  };

  const handleRemoveUserFromList = async (userId: string) => {
    setUserBusyId(userId);
    setError(null);
    try {
      await safeFetchJson<{ ok: boolean; removedUserId: string }>(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
        },
        authToken
      );
      setConfirmRemoveUserId(null);
      setUsers((prev) => {
        const next = prev.filter((u) => u.id !== userId);
        onPendingCountChange?.(
          next.filter((u) => u.role !== "admin" && u.status === "pending").length
        );
        return next;
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove user from list.");
    } finally {
      setUserBusyId(null);
    }
  };

  const normalizedBase = baseAppUrl.trim().replace(/\/+$/, "") || window.location.origin;

  const appSlug =
    platformConfig.appName
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "SM-AUTOMATIONS";

  const buildInviteLink = (code: string) =>
    `${normalizedBase}/${appSlug}/${encodeURIComponent(code)}`;

  const effectiveMasterUrl =
    masterInviteUrl ||
    (platformConfig.masterInviteCode
      ? buildInviteLink(platformConfig.masterInviteCode)
      : normalizedBase);

  const handleCopy = async (key: string, value: string) => {
    const copied = await copyTextWithFallback(value);
    if (copied) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } else {
      setError(
        "Browser blocked clipboard access — click inside the box and press Ctrl+C / Cmd+C."
      );
    }
  };

  if (currentUser.role !== "admin") {
    return null;
  }

  const memberAccounts = users.filter((u) => u.role !== "admin");
  const pendingAccounts = memberAccounts.filter((u) => u.status === "pending");

  return (
    <div className="space-y-6 pb-8">
      {/* 0. Admin AI App Controller Launcher */}
      {onOpenAdminAi && (
        <section className="rounded-2xl border border-[var(--brand-primary)]/30 bg-gradient-to-r from-[var(--brand-soft)] via-white to-[var(--brand-soft)] dark:via-slate-900 p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white shadow-xs">
                <Bot className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                    SM Admin AI — App Controller
                  </h2>
                  <span className="rounded-md bg-[var(--brand-primary)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                    Admin Only
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Talk or type in Urdu/English to change 25 Light, Dark &amp; Wallpaper themes,
                  50 wallpapers, 20 fonts, 10 animation themes, open the Live App Updater,
                  approve members, post niches, or create AI videos directly.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenAdminAi}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-white shadow-xs hover:opacity-95"
              style={{ background: "var(--brand-gradient, var(--brand-primary))" }}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Open Admin AI Controller</span>
            </button>
          </div>
        </section>
      )}

      {/* 0B. Permanent Cloud Database (Firestore Vault + JSON Backup) */}
      <section className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-start gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
              <Cloud className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Permanent Cloud Database (Survives Every Update)
                </h2>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                    cloudEmail?.toLowerCase() === ADMIN_EMAIL_ADDRESS.toLowerCase()
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
                      : "bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200"
                  }`}
                >
                  {cloudEmail?.toLowerCase() === ADMIN_EMAIL_ADDRESS.toLowerCase()
                    ? "Cloud Auto-Sync ON"
                    : "Connect Google Vault"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                All registered users, chats, messages, invites, and settings auto-save to Google Cloud
                Firestore ({ADMIN_EMAIL_ADDRESS}) so nothing is ever lost when the app updates or
                redeploys.
              </p>
            </div>
          </div>

          {cloudManifest && cloudManifest.exists && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 px-3 py-2 text-[11px] font-medium text-emerald-900 dark:text-emerald-200 tabular-nums">
              <span>Cloud v{cloudManifest.version}</span>
              <span>·</span>
              <span>{cloudManifest.userCount} users</span>
              <span>·</span>
              <span>{cloudManifest.chatCount} chats</span>
              <span>·</span>
              <span>{cloudManifest.messageCount} msgs</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {cloudEmail?.toLowerCase() !== ADMIN_EMAIL_ADDRESS.toLowerCase() ? (
            <button
              type="button"
              disabled={cloudBusy !== null}
              onClick={handleConnectGoogleCloud}
              style={{ background: "var(--brand-gradient, var(--brand-primary))" }}
              className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold text-white shadow-xs hover:opacity-95 disabled:opacity-60"
            >
              {cloudBusy === "connect" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Cloud className="h-3.5 w-3.5" />
              )}
              <span>Sign in {ADMIN_EMAIL_ADDRESS} for Cloud Sync</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={cloudBusy !== null}
                onClick={handleSyncToCloudNow}
                style={{ background: "var(--brand-gradient, var(--brand-primary))" }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold text-white shadow-xs hover:opacity-95 disabled:opacity-60"
              >
                {cloudBusy === "sync" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Cloud className="h-3.5 w-3.5" />
                )}
                <span>Sync All Users &amp; Chats to Cloud</span>
              </button>

              <button
                type="button"
                disabled={cloudBusy !== null}
                onClick={handleRestoreFromCloudNow}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 disabled:opacity-60"
              >
                {cloudBusy === "restore" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Restore From Cloud Now</span>
              </button>
            </>
          )}

          <button
            type="button"
            disabled={cloudBusy !== null}
            onClick={handleDownloadJsonBackup}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download JSON Backup</span>
          </button>

          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700">
            <Upload className="h-3.5 w-3.5" />
            <span>Import JSON Backup</span>
            <input
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportJsonBackup(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {cloudNotice && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
            {cloudNotice}
          </div>
        )}
      </section>

      {/* 1. Live Usage Analytics Overview */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Live Platform Analytics & Activity
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Real-time member usage, active time, messages, and Asad AI queries across{" "}
                {platformConfig.appName}.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh Stats</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Active / Total Members</span>
              <Users className="h-4 w-4 text-[var(--brand-primary)]" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {analyticsSummary?.activeUsers ?? 0}
              <span className="text-sm font-normal text-slate-500">
                /{analyticsSummary?.totalUsers ?? memberAccounts.length}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-emerald-700 font-medium tabular-nums">
              {analyticsSummary?.onlineCount ?? 0} online right now
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Pending / Expired</span>
              <CalendarClock className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {analyticsSummary?.pendingUsers ?? pendingAccounts.length}
              <span className="text-sm font-normal text-slate-500">
                {" "}
                / {analyticsSummary?.expiredUsers ?? 0}
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-amber-800 font-medium">
              Awaiting activation / renewal
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Messages & Statuses</span>
              <MessageSquare className="h-4 w-4 text-[var(--brand-primary)]" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {analyticsSummary?.totalMessages ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              {analyticsSummary?.totalStatuses ?? 0} statuses posted
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Active Usage & AI</span>
              <Activity className="h-4 w-4 text-[var(--brand-primary)]" />
            </div>
            <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {analyticsSummary?.totalActiveMinutes ?? 0}m
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
              {analyticsSummary?.totalAiQuestions ?? 0} Urdu AI answers
            </p>
          </div>
        </div>
      </section>

      {/* 2. Pending Account Approvals & Member Access Duration (Days / Months) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                pendingAccounts.length > 0
                  ? "bg-amber-100 text-amber-800"
                  : "bg-[var(--brand-soft)] text-[var(--brand-primary)]"
              }`}
            >
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                User Activations, Access Duration & Per-User Analytics (
                {pendingAccounts.length} Pending)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Activate new signups for specific Days, Months, or Unlimited validity, monitor each
                user&apos;s activity, and suspend or renew anytime.
              </p>
            </div>
          </div>
        </div>

        {memberAccounts.length === 0 ? (
          <p className="text-xs text-slate-500">
            No member accounts registered yet. Share your Master Invite Link below to invite users.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {[...pendingAccounts, ...memberAccounts.filter((u) => u.status !== "pending")].map(
              (u) => {
                const dur = getUserDuration(u.id);
                const expiry = formatExpiryBadge(u.accessExpiresAt);
                const stats = u.analytics;
                const archiveRec = joinedUsers.find((j) => j.id === u.id);
                const personalCode =
                  u.personalInviteCode || archiveRec?.personalInviteCode || "";
                const rejoinUrl =
                  archiveRec?.rejoinUrl ||
                  `${normalizedBase}/?rejoin=${encodeURIComponent(
                    personalCode || platformConfig.masterInviteCode || ""
                  )}&account=${encodeURIComponent(
                    !u.email.endsWith("@phone.local") ? u.email : u.phone || u.username || ""
                  )}`;
                const isProfileExpanded = expandedUserProfileId === u.id;
                const realEmail = !u.email.endsWith("@phone.local") ? u.email : "";
                const recoveryMessage = [
                  `Hi ${u.name}, here is your saved ${platformConfig.appName} profile & rejoin link:`,
                  `Name: ${u.name}${u.username ? ` (@${u.username})` : ""}`,
                  realEmail ? `Gmail: ${realEmail}` : null,
                  u.phone ? `Phone: ${u.phone}` : null,
                  personalCode ? `Personal Invite Code: ${personalCode}` : null,
                  `Click to Rejoin & Restore All Chats:\n${rejoinUrl}`,
                ]
                  .filter(Boolean)
                  .join("\n");
                const waDigits = (u.phone || "").replace(/\D/g, "");
                const waRecoveryHref = waDigits
                  ? `https://wa.me/${waDigits}?text=${encodeURIComponent(recoveryMessage)}`
                  : `https://wa.me/?text=${encodeURIComponent(recoveryMessage)}`;
                const gmailRecoveryHref = `https://mail.google.com/mail/?view=cm&fs=1${
                  realEmail ? `&to=${encodeURIComponent(realEmail)}` : ""
                }&su=${encodeURIComponent(
                  `${platformConfig.appName} — Your Profile & Rejoin Link`
                )}&body=${encodeURIComponent(recoveryMessage)}`;

                return (
                  <div
                    key={u.id}
                    className={`py-4 space-y-3 ${
                      u.status === "pending" ? "bg-amber-50/60 -mx-3 px-3 rounded-xl" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{u.name}</span>
                          {u.username && (
                            <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--brand-soft-text)]">
                              @{u.username}
                            </span>
                          )}
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              u.status === "pending"
                                ? "bg-amber-200 text-amber-950"
                                : u.status === "left"
                                ? "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"
                                : expiry.expired
                                ? "bg-red-100 text-red-800"
                                : u.status === "active"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-200 text-slate-700"
                            }`}
                          >
                            {u.status === "pending"
                              ? "PENDING APPROVAL"
                              : u.status === "left"
                              ? "LEFT · DATA SAVED"
                              : expiry.expired
                              ? "EXPIRED"
                              : u.status.toUpperCase()}
                          </span>
                          {personalCode && (
                            <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--brand-soft-text)]">
                              Code: {personalCode}
                            </span>
                          )}
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
                            Validity: {expiry.text}
                          </span>
                          {typeof u.age === "number" && (
                            <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-medium text-teal-800">
                              Age: {u.age}
                            </span>
                          )}
                          {u.gender && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-700">
                              {u.gender}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs text-slate-600 dark:text-slate-400">
                          Admin View: {formatUserIdentity(u.email, u.phone, u.username, true)}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                          <span>Logins: {stats?.loginCount ?? 0}</span>
                          <span>·</span>
                          <span>Active: {stats?.activeMinutes ?? 0}m</span>
                          <span>·</span>
                          <span>Msgs: {stats?.messagesSent ?? 0}</span>
                          <span>·</span>
                          <span>Statuses: {stats?.statusesPosted ?? 0}</span>
                          <span>·</span>
                          <span>AI Queries: {stats?.aiQuestionsAsked ?? 0}</span>
                          {stats?.lastActiveAt && (
                            <>
                              <span>·</span>
                              <span>
                                Last active: {new Date(stats.lastActiveAt).toLocaleString()}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedUserProfileId(isProfileExpanded ? null : u.id)
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          <User className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                          <span>{isProfileExpanded ? "Hide Profile" : "Profile & Rejoin"}</span>
                          {isProfileExpanded ? (
                            <ChevronUp className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>

                        {dur.unit !== "unlimited" && (
                          <input
                            type="number"
                            min={1}
                            max={365}
                            aria-label={`Duration amount for ${u.name}`}
                            value={dur.value}
                            onChange={(e) => setUserDurationField(u.id, { value: e.target.value })}
                            className="h-8 w-16 rounded-md border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                          />
                        )}
                        <select
                          aria-label={`Duration unit for ${u.name}`}
                          value={dur.unit}
                          onChange={(e) =>
                            setUserDurationField(u.id, {
                              unit: e.target.value as "days" | "months" | "unlimited",
                            })
                          }
                          className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800"
                        >
                          <option value="days">Days</option>
                          <option value="months">Months</option>
                          <option value="unlimited">Unlimited</option>
                        </select>

                        <button
                          type="button"
                          disabled={userBusyId === u.id}
                          onClick={() => handleUpdateUserAccess(u.id, "active", true)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          <span>
                            {u.status === "pending"
                              ? "Approve & Activate"
                              : u.status === "left"
                              ? "Restore & Activate"
                              : "Set Validity & Active"}
                          </span>
                        </button>

                        {u.status === "active" && (
                          <button
                            type="button"
                            disabled={userBusyId === u.id}
                            onClick={() => handleUpdateUserAccess(u.id, "suspended", false)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            <span>Suspend</span>
                          </button>
                        )}

                        {confirmRemoveUserId === u.id ? (
                          <div className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-2 py-1">
                            <span className="text-[11px] font-semibold text-red-900">
                              Remove?
                            </span>
                            <button
                              type="button"
                              disabled={userBusyId === u.id}
                              onClick={() => handleRemoveUserFromList(u.id)}
                              className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                            >
                              {userBusyId === u.id ? "..." : "Yes, Remove"}
                            </button>
                            <button
                              type="button"
                              disabled={userBusyId === u.id}
                              onClick={() => setConfirmRemoveUserId(null)}
                              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={userBusyId === u.id}
                            onClick={() => setConfirmRemoveUserId(u.id)}
                            title="Suspend & Remove from list permanently"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-red-200 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove from List</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isProfileExpanded && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-3.5 space-y-2.5 text-xs">
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 text-slate-700 dark:text-slate-300">
                          <p>
                            <span className="font-semibold">Gmail:</span>{" "}
                            <span className="font-mono">{realEmail || "Not set"}</span>
                          </p>
                          <p>
                            <span className="font-semibold">Phone:</span>{" "}
                            <span className="font-mono">{u.phone || "Not set"}</span>
                          </p>
                          <p>
                            <span className="font-semibold">Invite Code:</span>{" "}
                            <span className="font-mono font-bold text-[var(--brand-primary)]">
                              {personalCode || "—"}
                            </span>
                          </p>
                          <p>
                            <span className="font-semibold">Age / Gender:</span>{" "}
                            {typeof u.age === "number" ? `${u.age} yrs` : "—"}
                            {u.gender ? ` · ${u.gender}` : ""}
                          </p>
                          <p>
                            <span className="font-semibold">Joined:</span>{" "}
                            {new Date(u.createdAt).toLocaleDateString()}
                          </p>
                          <p>
                            <span className="font-semibold">
                              {u.leftAt ? "Left (Saved):" : "Last Seen:"}
                            </span>{" "}
                            {u.leftAt
                              ? new Date(u.leftAt).toLocaleString()
                              : u.lastSeen
                              ? new Date(u.lastSeen).toLocaleString()
                              : "—"}
                          </p>
                          {u.about && (
                            <p className="sm:col-span-3">
                              <span className="font-semibold">Bio / About:</span> {u.about}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(`usr_setup_${u.id}`, recoveryMessage)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 text-[11px] font-semibold text-white hover:bg-[var(--brand-deep)]"
                          >
                            {copiedKey === `usr_setup_${u.id}` ? (
                              <Check className="h-3.5 w-3.5" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {copiedKey === `usr_setup_${u.id}`
                                ? "Recovery Setup Copied!"
                                : "Copy Profile & Rejoin Setup"}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopy(`usr_rejoin_${u.id}`, rejoinUrl)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            <span>
                              {copiedKey === `usr_rejoin_${u.id}`
                                ? "Link Copied!"
                                : "Copy Rejoin Link"}
                            </span>
                          </button>

                          <a
                            href={waRecoveryHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-[11px] font-semibold text-white hover:opacity-95"
                          >
                            <Send className="h-3 w-3" />
                            <span>Send on WhatsApp</span>
                          </a>

                          <a
                            href={gmailRecoveryHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                          >
                            <Mail className="h-3 w-3 text-red-600" />
                            <span>Send via Gmail</span>
                          </a>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }
            )}
          </div>
        )}
      </section>

      {/* 3. Privacy Mode, Approval Rules & AI Auto-Reply + App Versioning */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Privacy & Automation Switches */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Community Privacy & AI Controls
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Switch anytime between open member-to-member chat and strict Admin-only private mode.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Members Can See & Chat With Each Other
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {allowMemberToMemberChatVal
                    ? "ON: Users can discover members, join groups, and message each other."
                    : "PRIVATE MODE (OFF): Users only see & chat with Admin (hidden from other users)."}
                </p>
              </div>
              <input
                type="checkbox"
                disabled={savingSettings}
                checked={allowMemberToMemberChatVal}
                onChange={(e) => setAllowMemberToMemberChatVal(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Require Admin Approval for New Signups
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  New accounts stay pending until you activate them and assign Days/Months validity.
                </p>
              </div>
              <input
                type="checkbox"
                disabled={savingSettings}
                checked={requireAdminApprovalVal}
                onChange={(e) => setRequireAdminApprovalVal(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <Bot className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Asad AI Urdu Auto-Reply When Admin Offline
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Automatically replies in polite Urdu/Roman Urdu when a user messages you directly
                    while you are offline.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                disabled={savingSettings}
                checked={aiAutoReplyWhenOfflineVal}
                onChange={(e) => setAiAutoReplyWhenOfflineVal(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
            </label>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleSavePrivacySettings}
                disabled={savingSettings}
                style={{ backgroundColor: accentColor }}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold text-white hover:opacity-95 disabled:opacity-60 shadow-sm transition"
              >
                {savingSettings ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : savedPrivacySettings ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>Privacy & AI Settings Saved Successfully!</span>
                  </>
                ) : (
                  <span>Save Privacy & AI Settings</span>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Version Control (0.1 -> 0.2 ...) */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
                <Rocket className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  App Version Release (Live v{platformConfig.appVersion || "0.1"})
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Publish the next version so every user gets an in-app &quot;Update App Now&quot; prompt.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleReleaseVersion} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Next Version
                </label>
                <input
                  type="text"
                  required
                  value={nextVersionInput}
                  onChange={(e) => setNextVersionInput(e.target.value)}
                  placeholder="0.2"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Release Title (optional)
                </label>
                <input
                  type="text"
                  value={releaseTitle}
                  onChange={(e) => setReleaseTitle(e.target.value)}
                  placeholder={`${platformConfig.appName} v${nextVersionInput} Release`}
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                What&apos;s New in This Version
              </label>
              <textarea
                rows={2}
                value={releaseNotes}
                onChange={(e) => setReleaseNotes(e.target.value)}
                placeholder="Describe new TikTok/YouTube niche guides, UI upgrades, or fixes..."
                className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 px-3 py-2 text-xs cursor-pointer">
              <div>
                <p className="font-bold text-amber-950 dark:text-amber-200">
                  Mandatory Update Lock Gate
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  Lock user screens on an Update prompt until they click &ldquo;Update App Now&rdquo;.
                </p>
              </div>
              <input
                type="checkbox"
                checked={forceUpdate}
                onChange={(e) => setForceUpdate(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
            </label>

            {releaseNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
                {releaseNotice}
              </div>
            )}

            <button
              type="submit"
              disabled={releasingVersion}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
            >
              {releasingVersion ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Rocket className="h-3.5 w-3.5" />
              )}
              <span>Publish v{nextVersionInput || "0.2"} to All Users</span>
            </button>
          </form>
        </section>
      </div>

      {/* 4. Chat Lock & App Lock Recovery Requests */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                App Lock & Chat Lock Access Requests (
                {liveLockRequests.filter((r) => r.status === "pending").length} Pending)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                When users forget their App Lock or Chat Lock password, approve to send your Recovery
                Code back to them.
              </p>
            </div>
          </div>

          {masterRecoveryCode && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
              <span className="text-slate-500">Recovery Code:</span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {showMasterCode ? masterRecoveryCode : "••••••••"}
              </span>
              <button
                type="button"
                onClick={() => setShowMasterCode((v) => !v)}
                aria-label={showMasterCode ? "Hide recovery code" : "Show recovery code"}
                className="rounded p-1 text-slate-500 hover:bg-slate-200"
              >
                {showMasterCode ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => handleCopy("master_rec", masterRecoveryCode)}
                className="rounded px-2 py-0.5 font-semibold text-[var(--brand-primary)] hover:bg-[var(--brand-soft)]"
              >
                {copiedKey === "master_rec" ? "Copied" : "Copy"}
              </button>
            </div>
          )}
        </div>

        {liveLockRequests.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No forgotten lock requests yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
            {liveLockRequests.map((req) => {
              const code = issuedCodes[req.id];
              return (
                <div key={req.id} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900 dark:text-slate-100">{req.userName}</span>
                        <span className="font-mono text-slate-500">({req.userEmail})</span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {req.scope === "app_lock" ? "App Lock" : "Chat Lock"}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            req.status === "pending"
                              ? "bg-amber-100 text-amber-900"
                              : req.status === "approved"
                              ? "bg-emerald-100 text-emerald-800"
                              : req.status === "used"
                              ? "bg-slate-100 text-slate-700"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {req.status.toUpperCase()}
                        </span>
                      </div>
                      {req.note && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">Note: {req.note}</p>}
                    </div>

                    {req.status === "pending" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={lockActionBusyId === req.id}
                          onClick={() => handleApproveLockRequest(req.id, true)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>Approve & Send in Chat</span>
                        </button>
                        <button
                          type="button"
                          disabled={lockActionBusyId === req.id}
                          onClick={() => handleApproveLockRequest(req.id, false)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                          <span>Approve Only</span>
                        </button>
                        <button
                          type="button"
                          disabled={lockActionBusyId === req.id}
                          onClick={() => handleRejectLockRequest(req.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {code && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
                      <span className="font-medium text-emerald-900">
                        Recovery code: <strong className="font-mono text-sm">{code}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`rec_${req.id}`, code)}
                        className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 font-semibold text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                      >
                        <Copy className="h-3 w-3" />
                        <span>{copiedKey === `rec_${req.id}` ? "Copied" : "Copy Code"}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Live App Customization & Publish App Updates */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand-primary)]">
              <Palette className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Customize App & Cover Banner
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Rename the app, set colors, or adjust & crop the cover banner for every user.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveCustomization} className="space-y-4">
            {appBannerUrl && (
              <div className="relative overflow-hidden rounded-xl border border-slate-200">
                <AuthImageBanner
                  authToken={authToken}
                  url={appBannerUrl}
                  alt="App banner"
                  className="h-32 w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setAppBannerUrl(undefined)}
                  className="absolute right-2 top-2 rounded-lg bg-black/60 p-1.5 text-white hover:bg-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">App Name</label>
              <input
                type="text"
                required
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Welcome Tagline
              </label>
              <input
                type="text"
                value={appTagline}
                onChange={(e) => setAppTagline(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                New User Welcome Greeting
              </label>
              <input
                type="text"
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                placeholder="Welcome to the app made by Asad Kharal"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Announcement Banner Text (Updates Tab)
              </label>
              <input
                type="text"
                value={bannerMessage}
                onChange={(e) => setBannerMessage(e.target.value)}
                placeholder="e.g., New TikTok & YouTube Automation niches posted!"
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Global Wallpaper ({APP_WALLPAPER_PRESETS.length})
                </label>
                <select
                  value={wallpaperId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setWallpaperId(id);
                    applyThemeToDocument(resolveActiveTheme(themeId, accentColor), id);
                  }}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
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
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Global Font ({APP_FONT_PRESETS.length})
                </label>
                <select
                  value={fontId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setFontId(id);
                    applyFontToDocument(id);
                  }}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {APP_FONT_PRESETS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.category})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Animation Theme ({APP_ANIMATION_THEMES.length})
                </label>
                <select
                  value={animationThemeId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setAnimationThemeId(id);
                    applyAnimationThemeToDocument(id);
                  }}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {APP_ANIMATION_THEMES.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Admin Lock Recovery Code
              </label>
              <div className="relative">
                <input
                  type={showMasterCode ? "text" : "password"}
                  minLength={4}
                  value={masterRecoveryCode}
                  onChange={(e) => setMasterRecoveryCode(e.target.value)}
                  placeholder="Enter recovery code"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 pr-10 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowMasterCode((v) => !v)}
                  aria-label={showMasterCode ? "Hide recovery code" : "Show recovery code"}
                  className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                >
                  {showMasterCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Global Color-Graded Theme ({APP_COLOR_THEMES.length} Presets · Live Preview)
                </p>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">Custom:</span>
                  <input
                    type="color"
                    aria-label="Custom accent color"
                    value={accentColor}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setAccentColor(hex);
                      applyThemeToDocument(resolveActiveTheme(themeId, hex));
                    }}
                    className="h-7 w-9 cursor-pointer rounded border border-slate-200 dark:border-slate-700 bg-white p-0.5"
                  />
                </div>
              </div>

              {([
                { label: "Designer Wallpaper Themes", items: APP_COLOR_THEMES.filter((t) => Boolean(t.wallpaperUrl)) },
                { label: "Light Color-Graded Themes", items: APP_COLOR_THEMES.filter((t) => !t.isDark && !t.wallpaperUrl) },
                { label: "Dark Color-Graded Themes", items: APP_COLOR_THEMES.filter((t) => t.isDark && !t.wallpaperUrl) },
              ] as const).map((group) => (
                <div key={group.label} className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {group.items.map((t) => {
                      const selected = themeId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setThemeId(t.id);
                            setAccentColor(t.primary);
                            applyThemeToDocument(resolveActiveTheme(t.id, t.primary));
                          }}
                          className={`flex items-center gap-2 rounded-xl border p-2 text-left transition ${
                            selected
                              ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] ring-1 ring-[var(--brand-primary)]"
                              : "border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:border-slate-300"
                          }`}
                        >
                          {t.wallpaperUrl ? (
                            <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-black/15 shadow-xs">
                              <img
                                src={t.wallpaperUrl}
                                alt={t.name}
                                className="h-full w-full object-cover"
                              />
                              {selected && (
                                <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                                  <Check className="h-3.5 w-3.5 text-white" />
                                </span>
                              )}
                            </span>
                          ) : (
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/10 shadow-xs"
                              style={{ background: t.gradient }}
                            >
                              {selected && <Check className="h-3.5 w-3.5 text-white" />}
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[11px] font-bold text-slate-900 dark:text-slate-100">
                              {t.name}
                            </span>
                            <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400">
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

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                {uploadingBanner ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5" />
                )}
                <span>{appBannerUrl ? "Adjust & Change Banner" : "Upload & Adjust Banner"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setPendingBannerFile(f);
                    e.target.value = "";
                  }}
                />
              </label>

              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
              >
                {savedBranding ? <Check className="h-3.5 w-3.5" /> : null}
                <span>{savedBranding ? "Changes Published" : "Publish App Changes"}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Publish App Update Posts */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-800">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                Post Announcements & Updates ({appUpdates.length})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Publish changelog posts or announcements into everyone&apos;s Updates tab.
              </p>
            </div>
          </div>

          <form onSubmit={handlePostAppUpdate} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                value={updTitle}
                onChange={(e) => setUpdTitle(e.target.value)}
                placeholder="Update title"
                className="h-10 sm:col-span-2 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
              <select
                value={updCategory}
                onChange={(e) =>
                  setUpdCategory(e.target.value as "feature" | "announcement" | "maintenance")
                }
                className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800"
              >
                <option value="feature">New Feature</option>
                <option value="announcement">Announcement</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>

            <textarea
              rows={3}
              required
              value={updBody}
              onChange={(e) => setUpdBody(e.target.value)}
              placeholder="Describe what's new in this update..."
              className="w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
            />

            <button
              type="submit"
              disabled={postingUpdate}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
            >
              {postingUpdate ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Publish Update</span>
            </button>
          </form>

          {appUpdates.length > 0 && (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border-t border-slate-200 pt-2">
              {appUpdates.map((upd) => (
                <div key={upd.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">{upd.title}</p>
                    <p className="line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">{upd.body}</p>
                  </div>
                  <button
                    type="button"
                    title="Delete update"
                    onClick={() => handleDeleteAppUpdate(upd.id)}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 6. Single Master Invite Link & Saved Personal Invites */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--brand-primary)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Admin Control · {currentUser.email}</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Master App Invite Link & Saved Person Invites
            </h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
              Use one permanent Master Link for TikTok, friends & groups — or save named Gmail/Phone
              links below so you always know who each link belongs to.
            </p>
          </div>
        </div>

        {/* Single Permanent Master Link */}
        <div className="mt-4 rounded-xl border border-[var(--brand-primary)]/25 bg-[var(--brand-soft)]/70 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[var(--brand-soft-text)]">
                Permanent {platformConfig.appName} Master Link (Same Link for Everyone)
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Anyone opening this link can download/install the app and create their account.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy("master_url", effectiveMasterUrl)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white hover:bg-[var(--brand-deep)]"
              >
                {copiedKey === "master_url" ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === "master_url" ? "Master Link Copied" : "Copy Master Link"}</span>
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `Join ${platformConfig.appName} — Private Messaging, TikTok & YouTube Automation Hub:\n${effectiveMasterUrl}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-semibold text-white hover:opacity-95"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>

          <input
            type="text"
            readOnly
            aria-label="Permanent Master Invite URL"
            value={effectiveMasterUrl}
            onClick={(e) => e.currentTarget.select()}
            className="h-9 w-full rounded-lg border border-teal-200 bg-white px-3 font-mono text-xs text-slate-800"
          />
        </div>

        {/* Personalized Gmail / Phone Invite Generator */}
        <form
          onSubmit={handleCreateInvite}
          className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 p-4"
        >
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Save a Personal Invite Link (Name, Gmail, or Phone)
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Saved below with the person&apos;s name/Gmail/number so you never lose track of who
              you invited.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <input
              type="text"
              value={inviteRecipientName}
              onChange={(e) => setInviteRecipientName(e.target.value)}
              placeholder="Person Name"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
            />
            <div className="relative">
              <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="email"
                value={inviteTargetEmail}
                onChange={(e) => setInviteTargetEmail(e.target.value)}
                placeholder="User Gmail"
                className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="tel"
                value={inviteTargetPhone}
                onChange={(e) => setInviteTargetPhone(e.target.value)}
                placeholder="Phone +92300..."
                className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={creatingInvite}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
            >
              {creatingInvite ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Save Recipient Link</span>
            </button>
          </div>
        </form>

        {/* Registration Mode Switcher */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-800/60 px-4 py-3">
          <div className="flex items-center gap-3">
            {publicSignupEnabled ? (
              <Globe className="h-5 w-5 text-[var(--brand-primary)]" aria-hidden="true" />
            ) : (
              <Lock className="h-5 w-5 text-amber-700" aria-hidden="true" />
            )}
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {publicSignupEnabled
                  ? "Public Sign-Up Open (Anyone with link can register)"
                  : "Invite-Only Access (Invite code required to register)"}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {publicSignupEnabled
                  ? "Great for sharing on TikTok or with friends."
                  : "Only users with an active invite link or code below can join."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-white p-1 border border-slate-200">
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => patchSettings({ publicSignupEnabled: true })}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                publicSignupEnabled
                  ? "bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100"
              }`}
            >
              Public Open
            </button>
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => patchSettings({ publicSignupEnabled: false })}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                !publicSignupEnabled
                  ? "bg-amber-100 text-amber-900"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100"
              }`}
            >
              Invite-Only
            </button>
          </div>
        </div>

        {!sharedUrlActive && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <span className="font-semibold">App is currently in private Dev Preview mode:</span>{" "}
              To invite other people from their own browsers, click{" "}
              <span className="font-semibold">Share</span> or{" "}
              <span className="font-semibold">Deploy</span> in the top-right first so your public
              Shared App URL goes live.
            </div>
          </div>
        )}

        <div className="mt-4">
          <label
            htmlFor="invite-base-url"
            className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
          >
            Public App URL for Invite Links
          </label>
          <input
            id="invite-base-url"
            type="url"
            value={baseAppUrl}
            onChange={(e) => setBaseAppUrl(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-800 focus:border-[var(--brand-primary)] focus:bg-white focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center py-8 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--brand-primary)]" aria-hidden="true" />
            <span>Loading saved invite links...</span>
          </div>
        ) : (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Saved Invite Directory ({joinedUsers.length + invites.filter(i => i.isMaster).length})
            </h3>
            <div className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
              {invites.filter(i => i.isMaster).map((inv) => {
                const inviteUrl = buildInviteLink(inv.code);
                const inviteMessage = `You are invited to join ${platformConfig.appName}! Open this link to download and install: ${inviteUrl}`;
                return (
                  <div key={inv.code} className="space-y-2.5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-md bg-[var(--brand-primary)] px-2 py-0.5 text-[10px] font-bold text-white">
                          MASTER LINK
                        </span>
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{inv.code}</span>
                        <span className="font-medium text-emerald-700">Active</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(`link_${inv.code}`, inviteUrl)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--brand-primary)] px-2.5 text-xs font-medium text-white hover:bg-[var(--brand-deep)] whitespace-nowrap"
                      >
                        {copiedKey === `link_${inv.code}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>Copy Master Link</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              {joinedUsers.map((u) => {
                const inviteUrl = u.inviteUrl;
                const isLeft = u.status === "left";
                const isActive = u.status === "active";
                const inviteMessage = `Hi ${u.name}, you are invited to ${platformConfig.appName}! Join here: ${inviteUrl}`;
                const waDigits = (u.phone || "").replace(/\D/g, "");
                const waHref = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(inviteMessage)}` : `https://wa.me/?text=${encodeURIComponent(inviteMessage)}`;
                const gmailHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(u.email)}&su=${encodeURIComponent(`${platformConfig.appName} — Personal Invite`)}&body=${encodeURIComponent(inviteMessage)}`;

                return (
                  <div key={u.id} className="space-y-2.5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{u.personalInviteCode}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold px-2 py-0.5 rounded-md text-[11px] ${
                            isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : isLeft
                              ? "bg-rose-100 text-rose-800 font-bold"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {isActive ? "Active (In App)" : isLeft ? "App Left (Left)" : u.status.toUpperCase()}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700 dark:text-slate-300 font-semibold">{u.name} ({u.email})</span>
                      </div>

                      <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 font-semibold text-[var(--brand-soft-text)] text-[11px]">
                        Single User Link
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(`link_${u.personalInviteCode}`, inviteUrl)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--brand-primary)] px-2.5 text-xs font-medium text-white hover:bg-[var(--brand-deep)] whitespace-nowrap"
                      >
                        {copiedKey === `link_${u.personalInviteCode}` ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Link Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copy Invite Link</span>
                          </>
                        )}
                      </button>

                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#25D366] px-2.5 text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap"
                      >
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        <span>WhatsApp</span>
                      </a>

                      <a
                        href={gmailHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Mail className="h-3 w-3 text-red-600" aria-hidden="true" />
                        <span>Send Gmail</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <footer className="pt-2 text-center text-xs text-slate-500">
        Made by Asad Kharal · All Rights Reserved 2026
      </footer>

      {pendingBannerFile && (
        <ImageAdjusterModal
          file={pendingBannerFile}
          mode="banner"
          title="Adjust App Cover Banner"
          onConfirm={handleConfirmAdjustedAppBanner}
          onCancel={() => setPendingBannerFile(null)}
        />
      )}
    </div>
  );
};
