import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import { GoogleGenAI, ThinkingLevel, Type, type FunctionDeclaration } from "@google/genai";
import { createServer as createViteServer } from "vite";
import { WebSocket, WebSocketServer } from "ws";
import {
  clampVoiceSpeed,
  extractImageFromToolPayload,
  getSpeechLanguageCode,
  getTargetSceneCountForFormat,
  isSafeExternalToolUrl,
  resolveVoiceCharacter,
  type VideoFormatMode,
  type VideoImageSourceMode,
} from "./src/utils/videoStudioHelpers";
import {
  buildDeterministicSceneSvg,
  sanitizeSvgArtwork,
} from "./src/utils/sceneArtSvg";
import {
  detectChatbotVideoIntent,
  stripUnwantedSalamGreeting,
} from "./src/utils/chatbotHelpers";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_EMAIL = "ashii7778900@gmail.com";
const RUNTIME_SESSION_SECRET = crypto.randomBytes(32).toString("hex");

function collectServerHashFiles(dirPath: string, out: string[]) {
  if (!fs.existsSync(dirPath)) return;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectServerHashFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
}

function resolveServerBuildId(): string {
  const distMetaPath = path.resolve(__dirname, "dist", "build-meta.json");
  if (process.env.NODE_ENV === "production" && fs.existsSync(distMetaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(distMetaPath, "utf-8")) as { buildId?: string };
      if (parsed?.buildId && typeof parsed.buildId === "string") {
        return parsed.buildId;
      }
    } catch {
      // fall through to computed hash
    }
  }
  const hash = crypto.createHash("sha256");
  const files: string[] = [];
  for (const top of ["package.json", "index.html", "vite.config.ts"]) {
    const full = path.resolve(__dirname, top);
    if (fs.existsSync(full)) files.push(full);
  }
  collectServerHashFiles(path.resolve(__dirname, "src"), files);
  files.sort((a, b) => a.localeCompare(b));
  for (const full of files) {
    const rel = path.relative(__dirname, full).replace(/\\/g, "/");
    hash.update(rel);
    hash.update("\0");
    hash.update(fs.readFileSync(full));
    hash.update("\0");
  }
  return `sm_b_${hash.digest("hex").slice(0, 12)}`;
}

const SERVER_BUILD_ID = resolveServerBuildId();

function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || RUNTIME_SESSION_SECRET;
}

// ---------- Persistent Local Store (Free Built-In JSON + Media Files) ----------
const DATA_DIR = process.env.SM_DATA_DIR?.trim()
  ? path.resolve(process.env.SM_DATA_DIR.trim())
  : path.resolve(__dirname, "data");
const MEDIA_DIR = path.resolve(DATA_DIR, "media");
const DB_FILE = path.resolve(DATA_DIR, "studio-db.json");
const BACKUP_DB_FILE = path.resolve(DATA_DIR, "studio-db.backup.json");
const SEED_DB_FILE = path.resolve(__dirname, "studio-db.seed.json");

function cleanUsername(raw?: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_.]/g, "")
    .slice(0, 24);
}

function resolveUserUsername(u: { username?: string; name: string; email?: string }): string {
  if (u.username && cleanUsername(u.username)) {
    return cleanUsername(u.username);
  }
  const fromName = cleanUsername(u.name);
  if (fromName.length >= 3) return fromName;
  const fromEmail = (u.email || "").split("@")[0] || "";
  const cleanedEmail = cleanUsername(fromEmail);
  if (cleanedEmail.length >= 3) return cleanedEmail;
  return `user_${(u.name || "member").slice(0, 4).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
}

const AVATAR_PALETTE = [
  "#008069",
  "#0284C7",
  "#7C3AED",
  "#D97706",
  "#DC2626",
  "#059669",
  "#4F46E5",
  "#0D9488",
];

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function normalizePhoneNumber(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim().replace(/[\s\-().]/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("00")) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  if (!/^\+?\d{7,15}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function phoneDigitsComparable(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  // Normalize common 03XXXXXXXXX <-> 923XXXXXXXXX local/intl format
  if (digits.length === 11 && digits.startsWith("03")) {
    return `92${digits.slice(1)}`;
  }
  return digits;
}

function phoneMatches(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return phoneDigitsComparable(a) === phoneDigitsComparable(b);
}

interface StoredPrivacySettings {
  lastSeenVisibility: "everyone" | "nobody";
  profilePhotoVisibility: "everyone" | "nobody";
  readReceipts: boolean;
}

interface StoredUserAnalytics {
  loginCount: number;
  activeMinutes: number;
  messagesSent: number;
  statusesPosted: number;
  aiQuestionsAsked: number;
  lastActiveAt?: string;
  lastHeartbeatMs?: number;
}

interface StoredUser {
  id: string;
  email: string;
  phone?: string;
  username?: string;
  name: string;
  age?: number;
  gender?: "male" | "female" | "other";
  role: "admin" | "member";
  passwordHash: string;
  salt: string;
  status: "active" | "pending" | "suspended" | "left";
  accessExpiresAt?: string;
  approvedAt?: string;
  leftAt?: string;
  personalInviteCode?: string;
  joinedInviteCode?: string;
  about?: string;
  avatarColor?: string;
  dpUrl?: string;
  bannerUrl?: string;
  privacy?: StoredPrivacySettings;
  chatLockHash?: string;
  chatLockSalt?: string;
  lockedChatIds?: string[];
  appLockEnabled?: boolean;
  appLockTimeoutMinutes?: 0 | 1 | 5 | 15;
  appLockHash?: string;
  appLockSalt?: string;
  analytics?: StoredUserAnalytics;
  lastSeen?: string;
  createdAt: string;
}

interface StoredInvite {
  code: string;
  createdBy: string;
  createdAt: string;
  usedByEmails: string[];
  active: boolean;
  isMaster?: boolean;
  recipientName?: string;
  targetEmail?: string;
  targetPhone?: string;
}

function buildAppSlug(appName: string): string {
  const slug = String(appName || "SM AUTOMATIONS")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return slug || "SM-AUTOMATIONS";
}

function buildBrandedInviteUrl(baseUrl: string, code: string, appName: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return `${cleanBase}/${buildAppSlug(appName)}/${encodeURIComponent(code)}`;
}

interface StoredChat {
  id: string;
  type: "direct" | "group";
  name: string;
  description?: string;
  isPublic?: boolean;
  pinnedMessageId?: string;
  disappearingHours?: 0 | 24 | 168;
  avatarColor: string;
  avatarUrl?: string;
  participantEmails: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastMessagePreview?: string;
  lastMessageAt?: string;
  lastMessageSender?: string;
  clearedAtBy?: Record<string, string>;
  hiddenFor?: string[];
}

interface StoredMessage {
  id: string;
  chatId: string;
  senderEmail: string;
  senderName: string;
  type: "text" | "image" | "audio" | "video" | "file";
  text: string;
  mediaUrl?: string;
  mediaName?: string;
  mimeType?: string;
  replyToId?: string;
  forwardedFromName?: string;
  isAiReply?: boolean;
  reactions: Record<string, string[]>;
  starredBy?: string[];
  deliveredTo: string[];
  readBy: string[];
  editedAt?: string;
  expiresAt?: string;
  deletedForEveryone?: boolean;
  deletedFor?: string[];
  createdAt: string;
}

interface StoredStatus {
  id: string;
  ownerEmail: string;
  ownerName: string;
  avatarColor: string;
  ownerDpUrl?: string;
  type: "text" | "image" | "audio";
  text: string;
  bgColor: string;
  mediaUrl?: string;
  durationSec?: number;
  viewedBy: string[];
  createdAt: string;
  expiresAt: string;
}

interface StoredMediaMeta {
  id: string;
  fileName: string;
  mimeType: string;
  originalName: string;
  ownerEmail: string;
  createdAt: string;
}

interface StoredAppUpdate {
  id: string;
  version?: string;
  title: string;
  body: string;
  category: "feature" | "announcement" | "maintenance" | "release";
  imageUrl?: string;
  createdBy: string;
  createdAt: string;
}

interface StoredNichePost {
  id: string;
  platform: "tiktok" | "youtube";
  title: string;
  nicheCategory: string;
  summary: string;
  tips: string;
  targetAudience?: string;
  cpmOrRpmNote?: string;
  mediaUrl?: string;
  pinned?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredLockResetRequest {
  id: string;
  userEmail: string;
  userName: string;
  scope?: "chat_lock" | "app_lock";
  note?: string;
  status: "pending" | "approved" | "rejected" | "used";
  recoveryCodeHash?: string;
  recoveryCodeSalt?: string;
  recoveryExpiresAt?: string;
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

const THEME_PRIMARY_HEX_MAP: Record<string, string> = {
  "ocean-cobalt": "#0369A1",
  "royal-sapphire": "#4338CA",
  "crimson-ruby": "#BE123C",
  "amber-bronze": "#B45309",
  "plum-violet": "#7E22CE",
  "emerald-studio": "#0F766E",
  "rose-quartz": "#BE185D",
  "graphite-steel": "#334155",
  "frost-mint": "#0D9488",
  "sunset-coral": "#EA580C",
  "obsidian-dark": "#0284C7",
  "midnight-gold": "#D97706",
  "carbon-crimson": "#E11D48",
  "forest-night": "#059669",
  "midnight-indigo": "#6366F1",
  "emerald-obsidian": "#10B981",
  "indigo-slate": "#2563EB",
  "jade-marble": "#047857",
  "velvet-plum": "#A855F7",
  "solar-amber": "#D97706",
  "wallpaper-cats": "#D97706",
  "wallpaper-dogs": "#0369A1",
  "wallpaper-botanical": "#0D9488",
  "wallpaper-aurora": "#6366F1",
  "wallpaper-minimal": "#C2410C",
};

interface PlatformSettings {
  publicSignupEnabled: boolean;
  requireAdminApproval: boolean;
  allowMemberToMemberChat: boolean;
  aiAutoReplyWhenOffline: boolean;
  appName: string;
  appTagline: string;
  appVersion: string;
  themeId: string;
  fontId?: string;
  animationThemeId?: string;
  wallpaperId?: string;
  accentColor: string;
  welcomeMessage?: string;
  bannerMessage?: string;
  appBannerUrl?: string;
  masterRecoveryCode?: string;
  masterInviteCode?: string;
  forceUpdateRequired?: boolean;
  updateReleaseId?: string;
  customFeatureBanner?: {
    title: string;
    body: string;
    badge?: string;
  } | null;
}

interface StoredPersistentSession {
  id: string;
  cookieHash: string;
  bearerHash: string;
  recentBearerHashes?: string[];
  deviceRememberHash?: string;
  userId: string;
  email: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

interface StoredUserAiInquiry {
  id: string;
  userId?: string;
  userEmail: string;
  userName: string;
  userUsername: string;
  userPhone?: string;
  question: string;
  aiReply?: string;
  escalatedToAdmin?: boolean;
  status: "pending" | "reviewed";
  createdAt: string;
}

interface StoredAiChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  botType: "user" | "admin";
  saved?: boolean;
  forwardedToAdmin?: boolean;
  executedActions?: string[];
  appliedUpdates?: string[];
  videoProject?: StoredMediaProject;
  builderPrompt?: string;
  sources?: Array<{ title: string; uri: string }>;
  createdAt: string;
}

interface StoredCreatorAccount {
  id: string;
  platform: "tiktok" | "youtube";
  channelName: string;
  handle: string;
  niche: string;
  targetCountry: string;
  monetized: boolean;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

interface StoredMediaScene {
  sceneNumber: number;
  headline?: string;
  caption?: string;
  visualPrompt: string;
  narration: string;
  durationSec?: number;
  audioDurationSec?: number;
  imageUrl?: string;
  imageSource?: "custom_tool_link" | "backend_scene_art" | "custom_upload";
  accentHex?: string;
  bgTopHex?: string;
  bgBottomHex?: string;
  moodKeyword?: string;
  characterType?: string;
  characterAction?: string;
}

interface StoredMediaFilterParams {
  brightness: number;
  contrast: number;
  saturate: number;
  sepia: number;
  hueRotate: number;
  warmth: number;
  vignette: number;
  grain: number;
  tintHex: string;
  tintOpacity: number;
  cinemaBars: boolean;
  overlayCaption?: string;
}

interface StoredMediaArtSpec {
  headline: string;
  subheadline: string;
  badge?: string;
  bgTopHex: string;
  bgBottomHex: string;
  accentHex: string;
  secondaryHex: string;
  motif: "aurora" | "cybergrid" | "bokeh" | "sunburst" | "waves" | "geometric";
  aspectRatio: "1:1" | "16:9" | "9:16";
}

interface StoredMediaProject {
  id: string;
  type: "video" | "photo" | "transform";
  videoFormat?: "short" | "long";
  topic: string;
  youtubeUrl?: string;
  aspectRatio?: "1:1" | "16:9" | "9:16";
  language?: string;
  durationMinutes?: number;
  showCaptions?: boolean;
  characterStyle?: string;
  voiceCharacterId?: string;
  voiceCharacterName?: string;
  voiceSpeed?: number;
  imageSourceMode?: "backend_scene_art" | "custom_tool_link" | "custom_upload";
  imageToolUrl?: string;
  title: string;
  hook?: string;
  promptOrScript: string;
  fullNarration?: string;
  scenes?: StoredMediaScene[];
  voiceoverAudioUrl?: string;
  filterParams?: StoredMediaFilterParams;
  artSpec?: StoredMediaArtSpec;
  imageUrl?: string;
  sourceImage?: string;
  targetStyle?: string;
  createdBy: string;
  createdAt: string;
}

interface WhatsAppDatabase {
  users: StoredUser[];
  invites: StoredInvite[];
  chats: StoredChat[];
  messages: StoredMessage[];
  statuses: StoredStatus[];
  media: StoredMediaMeta[];
  appUpdates: StoredAppUpdate[];
  niches: StoredNichePost[];
  lockResetRequests: StoredLockResetRequest[];
  persistentSessions: StoredPersistentSession[];
  pendingUserAiInquiries: StoredUserAiInquiry[];
  aiChats?: Record<string, StoredAiChatMessage[]>;
  creatorAccounts?: StoredCreatorAccount[];
  mediaProjects?: StoredMediaProject[];
  settings: PlatformSettings;
}

function ensureStorageDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
}

function getInviteSecret(): string {
  const base =
    process.env.SESSION_SECRET?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    "whatsapp-invite-fallback";
  return crypto.createHash("sha256").update(`clippulse-invite-v1:${base}`).digest("hex");
}

function signInviteSeed(seed: string): string {
  return crypto
    .createHmac("sha256", getInviteSecret())
    .update(seed)
    .digest("hex")
    .slice(0, 6)
    .toUpperCase();
}

function generateInviteCode(): string {
  const seed = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `SM-${seed}-${signInviteSeed(seed)}`;
}

function verifySignedInviteCode(code: string): boolean {
  const match = code.match(/^(?:SM|CLIP|CHAT)-([0-9A-F]{6})-([0-9A-F]{6})$/);
  if (!match) return false;
  const [, seed, sig] = match;
  const expected = signInviteSeed(seed);
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

function normalizeInviteCodeInput(rawInput: unknown): string {
  const raw = String(rawInput || "").trim();
  if (!raw) return "";
  if (raw.includes("invite=")) {
    try {
      const parsed = new URL(
        raw.startsWith("http") ? raw : `https://dummy.local/?${raw.replace(/^[?#]+/, "")}`
      );
      const param = parsed.searchParams.get("invite");
      if (param) return param.trim().toUpperCase();
    } catch {
      const m = raw.match(/invite=([A-Za-z0-9_-]+)/i);
      if (m?.[1]) return m[1].trim().toUpperCase();
    }
  }
  const pathMatch = raw.match(
    /(?:^|\/|\s)(((?:SM|CHAT|CLIP)-[0-9A-Za-z]{6}-[0-9A-Za-z]{6})|(?:CLIP-[0-9A-Za-z]{6}))(?=$|[\/?#&\s])/i
  );
  if (pathMatch?.[1]) {
    return pathMatch[1].trim().toUpperCase();
  }
  return raw.toUpperCase();
}

async function resolveAppUrlStatus(req: express.Request): Promise<{
  inviteBaseUrl: string;
  sharedUrlActive: boolean;
  unpublishedSharedUrl?: string;
}> {
  const envUrl = process.env.APP_URL?.trim();
  const host = req.get("host");
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
  const requestOrigin = host ? `${proto}://${host}`.replace(/\/+$/, "") : "";
  const isLocalReq =
    !requestOrigin ||
    requestOrigin.includes("localhost") ||
    requestOrigin.includes("127.0.0.1") ||
    requestOrigin.includes("0.0.0.0");

  const validEnvUrl =
    envUrl && envUrl !== "MY_APP_URL" && !envUrl.includes("clippulse-studio-")
      ? envUrl.replace(/\/+$/, "")
      : "";

  const currentBase = (!isLocalReq ? requestOrigin : validEnvUrl || requestOrigin) || validEnvUrl;

  if (!currentBase.includes("://ais-dev-")) {
    return { inviteBaseUrl: currentBase, sharedUrlActive: true };
  }

  const sharedCandidate = currentBase.replace("://ais-dev-", "://ais-pre-");
  try {
    const check = await fetch(`${sharedCandidate}/api/health`, {
      method: "GET",
      signal: AbortSignal.timeout(1500),
    });
    if (check.ok || (check.status !== 404 && check.status < 500)) {
      return { inviteBaseUrl: sharedCandidate, sharedUrlActive: true };
    }
  } catch {
    // shared candidate not deployed yet
  }

  return {
    inviteBaseUrl: currentBase,
    sharedUrlActive: false,
    unpublishedSharedUrl: sharedCandidate,
  };
}

function defaultMasterRecoveryCode(): string {
  return process.env.MASTER_RECOVERY_CODE?.trim() || "Asad2599";
}

function getEffectiveMasterRecoveryCode(db: WhatsAppDatabase): string {
  const configured = db.settings.masterRecoveryCode?.trim();
  return configured || defaultMasterRecoveryCode();
}

function sanitizePublicPlatformConfig(settings: PlatformSettings) {
  return {
    publicSignupEnabled: settings.publicSignupEnabled,
    requireAdminApproval: settings.requireAdminApproval,
    allowMemberToMemberChat: settings.allowMemberToMemberChat,
    aiAutoReplyWhenOffline: settings.aiAutoReplyWhenOffline,
    appName: settings.appName,
    appTagline: settings.appTagline,
    appVersion: settings.appVersion || "0.1",
    themeId: settings.themeId || "ocean-cobalt",
    fontId: settings.fontId || "plus-jakarta",
    animationThemeId: settings.animationThemeId || "silk-fade",
    wallpaperId: settings.wallpaperId || "none",
    accentColor: settings.accentColor || "#0369A1",
    welcomeMessage: settings.welcomeMessage || "Welcome to the app made by Asad Kharal",
    bannerMessage: settings.bannerMessage,
    appBannerUrl: settings.appBannerUrl,
    masterInviteCode: settings.masterInviteCode,
    buildId: SERVER_BUILD_ID,
    forceUpdateRequired: Boolean(settings.forceUpdateRequired),
    updateReleaseId: settings.updateReleaseId || "",
    customFeatureBanner: settings.customFeatureBanner || null,
  };
}

function defaultPlatformSettings(): PlatformSettings {
  return {
    publicSignupEnabled: true,
    requireAdminApproval: true,
    allowMemberToMemberChat: true,
    aiAutoReplyWhenOffline: true,
    appName: "SM AUTOMATIONS",
    appTagline: "Private Messaging, Creator Niches & Urdu AI Hub",
    appVersion: "0.1",
    themeId: "ocean-cobalt",
    fontId: "plus-jakarta",
    animationThemeId: "silk-fade",
    wallpaperId: "none",
    accentColor: "#0369A1",
    welcomeMessage: "Welcome to the app made by Asad Kharal",
    bannerMessage: "",
    appBannerUrl: undefined,
    masterRecoveryCode: defaultMasterRecoveryCode(),
    forceUpdateRequired: false,
    updateReleaseId: "rel_initial",
    customFeatureBanner: null,
  };
}

function defaultStarterNiches(): StoredNichePost[] {
  const now = new Date().toISOString();
  return [
    {
      id: "niche_tiktok_starter",
      platform: "tiktok",
      title: "High-Retention Faceless Storytelling & Facts",
      nicheCategory: "TikTok Automation · Creativity Program",
      summary:
        "1-minute+ vertical visual stories (psychology, mystery facts, luxury tech) formatted for Tier-1 audiences (US, UK, CA) with strong 3-second hooks.",
      tips: "1. First 3 seconds mein curiosity hook lagayein.\n2. Captions bold aur readable rakhein.\n3. Video duration 62–75 seconds rakhein for RPM eligibility.",
      targetAudience: "USA / UK / Tier-1",
      cpmOrRpmNote: "$0.60 – $1.40 RPM",
      pinned: true,
      createdBy: ADMIN_EMAIL,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "niche_youtube_starter",
      platform: "youtube",
      title: "Documentary & AI Business Case Studies",
      nicheCategory: "YouTube Automation · Long-Form",
      summary:
        "8–14 minute deep-dive faceless documentaries explaining brand turnarounds, tech breakthroughs, and digital income systems.",
      tips: "1. High-CTR thumbnail mein 2-3 words max rakhein.\n2. First 30 seconds mein clear payoff promise dein.\n3. Clean chapters + voice pacing maintain karein.",
      targetAudience: "Global English / Tech & Finance",
      cpmOrRpmNote: "$6 – $15 CPM",
      pinned: true,
      createdBy: ADMIN_EMAIL,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function mergeDbUsers(target: StoredUser[], source: StoredUser[]): boolean {
  let changed = false;
  for (const s of source) {
    if (!s || !s.email) continue;
    const existingIndex = target.findIndex(
      (t) => t.id === s.id || t.email === s.email || (t.phone && s.phone && phoneMatches(t.phone, s.phone))
    );
    if (existingIndex < 0) {
      if (!s.username) {
        s.username = resolveUserUsername(s);
      }
      target.push(s);
      changed = true;
    } else {
      const t = target[existingIndex];
      if (!t.username && s.username) {
        t.username = s.username;
        changed = true;
      }
      if (!t.phone && s.phone) {
        t.phone = s.phone;
        changed = true;
      }
      if (!t.dpUrl && s.dpUrl) {
        t.dpUrl = s.dpUrl;
        changed = true;
      }
      if (!t.about && s.about) {
        t.about = s.about;
        changed = true;
      }
      if (t.status === "pending" && s.status === "active") {
        t.status = "active";
        t.approvedAt = t.approvedAt || s.approvedAt || new Date().toISOString();
        changed = true;
      }
      if (!t.personalInviteCode && s.personalInviteCode) {
        t.personalInviteCode = s.personalInviteCode;
        changed = true;
      }
      if (!t.joinedInviteCode && s.joinedInviteCode) {
        t.joinedInviteCode = s.joinedInviteCode;
        changed = true;
      }
      if (!t.leftAt && s.leftAt) {
        t.leftAt = s.leftAt;
        changed = true;
      }
      if (!t.accessExpiresAt && s.accessExpiresAt) {
        t.accessExpiresAt = s.accessExpiresAt;
        changed = true;
      }
    }
  }
  return changed;
}

function tryReadRawDb(filePath: string): Partial<WhatsAppDatabase> | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw) as Partial<WhatsAppDatabase>;
  } catch {
    return null;
  }
}

function readDb(): WhatsAppDatabase {
  ensureStorageDirs();
  const defaults = defaultPlatformSettings();
  let candidateDb = tryReadRawDb(DB_FILE);
  const backupDb = tryReadRawDb(BACKUP_DB_FILE);
  const seedDb = !candidateDb && !backupDb ? tryReadRawDb(SEED_DB_FILE) : null;

  if (!candidateDb && !backupDb && !seedDb) {
    const masterCode = generateInviteCode();
    const initial: WhatsAppDatabase = {
      users: [],
      invites: [
        {
          code: masterCode,
          createdBy: ADMIN_EMAIL,
          createdAt: new Date().toISOString(),
          usedByEmails: [],
          active: true,
          isMaster: true,
        },
      ],
      chats: [],
      messages: [],
      statuses: [],
      media: [],
      appUpdates: [],
      niches: defaultStarterNiches(),
      lockResetRequests: [],
      persistentSessions: [],
      pendingUserAiInquiries: [],
      aiChats: {},
      creatorAccounts: [],
      mediaProjects: [],
      settings: {
        ...defaultPlatformSettings(),
        masterInviteCode: masterCode,
      },
    };
    writeDb(initial);
    return initial;
  }

  // Primary source is candidateDb, then backupDb, then seedDb
  const base = candidateDb || backupDb || seedDb || {};
  const extraSources = [backupDb, seedDb, candidateDb].filter(
    (s): s is Partial<WhatsAppDatabase> => Boolean(s) && s !== base
  );

  const loadedUsers: StoredUser[] = Array.isArray(base.users) ? [...base.users] : [];
  for (const extra of extraSources) {
    if (Array.isArray(extra.users)) {
      mergeDbUsers(loadedUsers, extra.users);
    }
  }

  // Ensure every user has a username
  for (const u of loadedUsers) {
    if (!u.username) {
      u.username = resolveUserUsername(u);
    }
  }

  const loadedInvites = Array.isArray(base.invites) ? [...base.invites] : [];
  for (const extra of extraSources) {
    if (Array.isArray(extra.invites)) {
      for (const inv of extra.invites) {
        if (!loadedInvites.some((i) => i.code === inv.code)) {
          loadedInvites.push(inv);
        }
      }
    }
  }

  // Merge chats deduplicated by id
  const chatMap = new Map<string, StoredChat>();
  if (Array.isArray(base.chats)) {
    for (const c of base.chats) chatMap.set(c.id, c);
  }
  for (const extra of extraSources) {
    if (Array.isArray(extra.chats)) {
      for (const c of extra.chats) {
        if (!chatMap.has(c.id)) {
          chatMap.set(c.id, c);
        }
      }
    }
  }

  // Merge messages deduplicated by id
  const msgMap = new Map<string, StoredMessage>();
  if (Array.isArray(base.messages)) {
    for (const m of base.messages) msgMap.set(m.id, m);
  }
  for (const extra of extraSources) {
    if (Array.isArray(extra.messages)) {
      for (const m of extra.messages) {
        if (!msgMap.has(m.id)) {
          msgMap.set(m.id, m);
        }
      }
    }
  }

  // Merge media projects
  const mpMap = new Map<string, StoredMediaProject>();
  if (Array.isArray(base.mediaProjects)) {
    for (const p of base.mediaProjects) mpMap.set(p.id, p);
  }
  for (const extra of extraSources) {
    if (Array.isArray(extra.mediaProjects)) {
      for (const p of extra.mediaProjects) {
        if (!mpMap.has(p.id)) {
          mpMap.set(p.id, p);
        }
      }
    }
  }

  // Merge aiChats
  const mergedAiChats: Record<string, StoredAiChatMessage[]> = {
    ...(base.aiChats && typeof base.aiChats === "object" ? base.aiChats : {}),
  };
  for (const extra of extraSources) {
    if (extra.aiChats && typeof extra.aiChats === "object") {
      for (const [k, v] of Object.entries(extra.aiChats)) {
        if (!mergedAiChats[k]) {
          mergedAiChats[k] = v;
        } else {
          const existingIds = new Set(mergedAiChats[k].map(m => m.id));
          for (const m of v) {
            if (!existingIds.has(m.id)) {
              mergedAiChats[k].push(m);
              existingIds.add(m.id);
            }
          }
        }
      }
    }
  }

  const existingMaster =
    loadedInvites.find((i) => i.isMaster && i.active)?.code ||
    loadedInvites.find((i) => i.active)?.code;

  const savedAppName =
    typeof base.settings?.appName === "string" &&
    base.settings.appName.trim() &&
    base.settings.appName.trim() !== "WhatsApp Pulse" &&
    base.settings.appName.trim() !== "NexaPulse" &&
    base.settings.appName.trim() !== "Raabta" &&
    base.settings.appName.trim() !== "SM Connect"
      ? base.settings.appName.trim()
      : defaults.appName;
  const savedTagline =
    typeof base.settings?.appTagline === "string" &&
    base.settings.appTagline.trim() &&
    !base.settings.appTagline.includes("WhatsApp")
      ? base.settings.appTagline.trim()
      : defaults.appTagline;

  const db: WhatsAppDatabase = {
    users: loadedUsers,
    invites: loadedInvites,
    chats: Array.from(chatMap.values()),
    messages: Array.from(msgMap.values()),
    statuses: Array.isArray(base.statuses) ? base.statuses : [],
    media: Array.isArray(base.media) ? base.media : [],
    appUpdates: Array.isArray(base.appUpdates) ? base.appUpdates : [],
    niches: Array.isArray(base.niches) ? base.niches : defaultStarterNiches(),
    lockResetRequests: Array.isArray(base.lockResetRequests) ? base.lockResetRequests : [],
    persistentSessions: Array.isArray(base.persistentSessions)
      ? base.persistentSessions
      : [],
    pendingUserAiInquiries: Array.isArray(base.pendingUserAiInquiries)
      ? base.pendingUserAiInquiries
      : [],
    aiChats: mergedAiChats,
    creatorAccounts: Array.isArray(base.creatorAccounts) ? base.creatorAccounts : [],
    mediaProjects: Array.from(mpMap.values()),
    settings: {
      publicSignupEnabled:
        typeof base.settings?.publicSignupEnabled === "boolean"
          ? base.settings.publicSignupEnabled
          : defaults.publicSignupEnabled,
      requireAdminApproval:
        typeof base.settings?.requireAdminApproval === "boolean"
          ? base.settings.requireAdminApproval
          : defaults.requireAdminApproval,
      allowMemberToMemberChat:
        typeof base.settings?.allowMemberToMemberChat === "boolean"
          ? base.settings.allowMemberToMemberChat
          : defaults.allowMemberToMemberChat,
      aiAutoReplyWhenOffline:
        typeof base.settings?.aiAutoReplyWhenOffline === "boolean"
          ? base.settings.aiAutoReplyWhenOffline
          : defaults.aiAutoReplyWhenOffline,
      appName: savedAppName,
      appTagline: savedTagline,
      appVersion:
        typeof base.settings?.appVersion === "string" && base.settings.appVersion.trim()
          ? base.settings.appVersion.trim()
          : defaults.appVersion,
      themeId:
        typeof base.settings?.themeId === "string" &&
        Object.prototype.hasOwnProperty.call(THEME_PRIMARY_HEX_MAP, base.settings.themeId)
          ? base.settings.themeId
          : defaults.themeId,
      fontId:
        typeof base.settings?.fontId === "string" && base.settings.fontId.trim()
          ? base.settings.fontId.trim()
          : defaults.fontId,
      animationThemeId:
        typeof base.settings?.animationThemeId === "string" && base.settings.animationThemeId.trim()
          ? base.settings.animationThemeId.trim()
          : defaults.animationThemeId,
      wallpaperId:
        typeof base.settings?.wallpaperId === "string" && base.settings.wallpaperId.trim()
          ? base.settings.wallpaperId.trim()
          : defaults.wallpaperId,
      accentColor:
        typeof base.settings?.accentColor === "string" &&
        /^#[0-9a-fA-F]{6}$/.test(base.settings.accentColor)
          ? !base.settings?.themeId &&
            base.settings.accentColor.toUpperCase() === "#0F766E"
            ? defaults.accentColor
            : base.settings.accentColor
          : defaults.accentColor,
      welcomeMessage:
        typeof base.settings?.welcomeMessage === "string" && base.settings.welcomeMessage.trim()
          ? base.settings.welcomeMessage.trim()
          : defaults.welcomeMessage,
      bannerMessage:
        typeof base.settings?.bannerMessage === "string"
          ? base.settings.bannerMessage
          : "",
      appBannerUrl:
        typeof base.settings?.appBannerUrl === "string"
          ? base.settings.appBannerUrl
          : undefined,
      masterRecoveryCode:
        typeof base.settings?.masterRecoveryCode === "string" &&
        base.settings.masterRecoveryCode.trim()
          ? base.settings.masterRecoveryCode.trim()
          : defaults.masterRecoveryCode,
      masterInviteCode:
        typeof base.settings?.masterInviteCode === "string" &&
        base.settings.masterInviteCode.trim()
          ? base.settings.masterInviteCode.trim()
          : existingMaster,
      forceUpdateRequired:
        typeof base.settings?.forceUpdateRequired === "boolean"
          ? base.settings.forceUpdateRequired
          : defaults.forceUpdateRequired,
      updateReleaseId:
        typeof base.settings?.updateReleaseId === "string" && base.settings.updateReleaseId.trim()
          ? base.settings.updateReleaseId.trim()
          : defaults.updateReleaseId,
      customFeatureBanner:
        base.settings?.customFeatureBanner &&
        typeof base.settings.customFeatureBanner === "object" &&
        typeof base.settings.customFeatureBanner.title === "string" &&
        typeof base.settings.customFeatureBanner.body === "string"
          ? {
              title: base.settings.customFeatureBanner.title,
              body: base.settings.customFeatureBanner.body,
              ...(typeof base.settings.customFeatureBanner.badge === "string"
                ? { badge: base.settings.customFeatureBanner.badge }
                : {}),
            }
          : null,
    },
  };

  return db;
}

function writeDb(db: WhatsAppDatabase) {
  ensureStorageDirs();
  const serialized = JSON.stringify(db, null, 2);
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, serialized, "utf-8");
  fs.renameSync(tmpFile, DB_FILE);

  try {
    fs.writeFileSync(BACKUP_DB_FILE, serialized, "utf-8");
  } catch {
    // ignore
  }
  try {
    fs.writeFileSync(SEED_DB_FILE, serialized, "utf-8");
  } catch {
    // ignore
  }
}

function ensureTeamCommunityChat(db: WhatsAppDatabase): { changed: boolean; group: StoredChat } {
  const activeEmails = Array.from(
    new Set(
      [ADMIN_EMAIL, ...db.users.filter((u) => u.status === "active").map((u) => u.email)]
    )
  );
  let group = db.chats.find((c) => c.id === "chat_team_community");
  let changed = false;

  if (!group) {
    const now = new Date().toISOString();
    group = {
      id: "chat_team_community",
      type: "group",
      name: "General Community",
      description: "Main public chat room for all members & announcements",
      isPublic: true,
      avatarColor: "#008069",
      participantEmails: activeEmails,
      createdBy: ADMIN_EMAIL,
      createdAt: now,
      updatedAt: now,
      lastMessagePreview: "Welcome to the chat room — say hello!",
      lastMessageAt: now,
    };
    db.chats.unshift(group);
    changed = true;
  } else {
    if (!group.isPublic) {
      group.isPublic = true;
      changed = true;
    }
    const merged = Array.from(new Set([...group.participantEmails, ...activeEmails]));
    if (merged.length !== group.participantEmails.length) {
      group.participantEmails = merged;
      changed = true;
    }
  }
  return { changed, group };
}

// ---------- Password Hashing & Signed Session Tokens ----------
function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { hash, salt };
}

function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(storedHash, "hex");
  if (candidate.length !== target.length) return false;
  return crypto.timingSafeEqual(candidate, target);
}

function verifyConstantTimeString(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

interface SessionPayload {
  userId: string;
  email: string;
  role: "admin" | "member";
  exp: number;
}

function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8")) as SessionPayload;
    if (!parsed?.userId || !parsed?.email || typeof parsed.exp !== "number") return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function normalizePrivacy(p?: Partial<StoredPrivacySettings>): StoredPrivacySettings {
  return {
    lastSeenVisibility: p?.lastSeenVisibility === "nobody" ? "nobody" : "everyone",
    profilePhotoVisibility: p?.profilePhotoVisibility === "nobody" ? "nobody" : "everyone",
    readReceipts: typeof p?.readReceipts === "boolean" ? p.readReceipts : true,
  };
}

function isUserAccessExpired(u: StoredUser): boolean {
  if (u.role === "admin" || !u.accessExpiresAt) return false;
  const expMs = new Date(u.accessExpiresAt).getTime();
  return Number.isFinite(expMs) && Date.now() > expMs;
}

function ensureUserAnalytics(u: StoredUser): StoredUserAnalytics {
  if (!u.analytics) {
    u.analytics = {
      loginCount: 0,
      activeMinutes: 0,
      messagesSent: 0,
      statusesPosted: 0,
      aiQuestionsAsked: 0,
    };
  }
  return u.analytics;
}

function ensureMasterInvite(db: WhatsAppDatabase): { invite: StoredInvite; changed: boolean } {
  let changed = false;
  let master =
    (db.settings.masterInviteCode &&
      db.settings.masterInviteCode.startsWith("SM-") &&
      db.invites.find((i) => i.code === db.settings.masterInviteCode && i.active)) ||
    db.invites.find(
      (i) => i.isMaster && i.active && i.code.startsWith("SM-") && verifySignedInviteCode(i.code)
    ) ||
    db.invites.find(
      (i) =>
        i.active &&
        i.code.startsWith("SM-") &&
        !i.recipientName &&
        !i.targetEmail &&
        !i.targetPhone &&
        verifySignedInviteCode(i.code)
    );

  if (!master) {
    // Keep legacy CLIP-* / CHAT-* invites active so previously shared links still work,
    // while upgrading the primary Master Invite Link to SM- branding.
    for (const inv of db.invites) {
      if (inv.isMaster) {
        inv.isMaster = false;
        changed = true;
      }
    }
    master = {
      code: generateInviteCode(),
      createdBy: ADMIN_EMAIL,
      createdAt: new Date().toISOString(),
      usedByEmails: [],
      active: true,
      isMaster: true,
    };
    db.invites.unshift(master);
    changed = true;
  } else {
    for (const inv of db.invites) {
      if (inv !== master && inv.isMaster) {
        inv.isMaster = false;
        changed = true;
      }
    }
    if (!master.isMaster) {
      master.isMaster = true;
      changed = true;
    }
  }

  if (db.settings.masterInviteCode !== master.code) {
    db.settings.masterInviteCode = master.code;
    changed = true;
  }

  return { invite: master, changed };
}

function bumpAppVersionString(currentVersion: string): string {
  const parts = String(currentVersion || "0.1")
    .trim()
    .split(".")
    .map((p) => Number.parseInt(p, 10));
  if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    const major = parts[0];
    const minor = parts[1] + 1;
    if (minor >= 10) {
      return `${major + 1}.0`;
    }
    return `${major}.${minor}`;
  }
  return "0.2";
}

function ensurePersonalInviteForUser(db: WhatsAppDatabase, user: StoredUser): { code: string; changed: boolean } {
  if (user.role === "admin") {
    const master = ensureMasterInvite(db);
    return { code: master.invite.code, changed: master.changed };
  }
  let changed = false;
  let inv = user.personalInviteCode
    ? db.invites.find((i) => i.code === user.personalInviteCode && i.active)
    : undefined;

  if (!inv) {
    inv = db.invites.find(
      (i) =>
        i.active &&
        !i.isMaster &&
        ((!user.email.endsWith("@phone.local") && i.targetEmail === user.email) ||
          (user.phone && i.targetPhone && phoneMatches(i.targetPhone, user.phone)))
    );
  }

  if (!inv) {
    const hasRealEmail = user.email && !user.email.endsWith("@phone.local");
    inv = {
      code: generateInviteCode(),
      createdBy: ADMIN_EMAIL,
      createdAt: user.createdAt || new Date().toISOString(),
      usedByEmails: [user.phone && !hasRealEmail ? user.phone : user.email],
      active: true,
      recipientName: user.name,
      ...(hasRealEmail ? { targetEmail: user.email } : {}),
      ...(user.phone ? { targetPhone: user.phone } : {}),
    };
    db.invites.unshift(inv);
    changed = true;
  }

  if (user.personalInviteCode !== inv.code) {
    user.personalInviteCode = inv.code;
    changed = true;
  }
  return { code: inv.code, changed };
}

function buildJoinedUsersArchive(db: WhatsAppDatabase, cleanBase: string) {
  let changed = false;
  const members = db.users.filter((u) => u.role !== "admin");
  const list = members.map((u) => {
    const res = ensurePersonalInviteForUser(db, u);
    if (res.changed) changed = true;
    const code = res.code;
    const accountHint =
      u.email && !u.email.endsWith("@phone.local")
        ? u.email
        : u.phone || `@${resolveUserUsername(u)}`;
    return {
      id: u.id,
      name: u.name,
      username: resolveUserUsername(u),
      email: u.email,
      phone: u.phone,
      age: u.age,
      gender: u.gender,
      about: u.about || `Hey there! I am using ${db.settings.appName}.`,
      avatarColor: u.avatarColor,
      status: u.status,
      createdAt: u.createdAt,
      approvedAt: u.approvedAt,
      leftAt: u.leftAt,
      lastSeen: u.lastSeen,
      personalInviteCode: code,
      inviteUrl: buildBrandedInviteUrl(cleanBase, code, db.settings.appName),
      rejoinUrl: `${cleanBase}/?rejoin=${encodeURIComponent(code)}&account=${encodeURIComponent(accountHint)}`,
      analytics: normalizeUserAnalytics(u.analytics),
    };
  });
  return { joinedUsers: list, changed };
}

function ensureCurrentBuildChangelog(db: WhatsAppDatabase): boolean {
  const buildEntryId = `upd_build_${SERVER_BUILD_ID}`;
  if (db.appUpdates.some((u) => u.id === buildEntryId)) {
    return false;
  }
  const now = new Date().toISOString();
  db.appUpdates.unshift({
    id: buildEntryId,
    version: db.settings.appVersion || "0.1",
    title: "AI Reliability, Joined Users Archive & Safe Rejoin Update",
    body: [
      "• Fixed Admin & Member AI Chatbots against 503 high-demand errors with automatic multi-model retries & 1-tap Retry.",
      "• Added Joined Users & Saved Profile Archive in Share Links so every member's name, Gmail, phone, status & personal invite link stay preserved.",
      "• Leaving the app now keeps your profile, invite code & all chats safe forever — rejoin anytime with just your Gmail/Phone & Invite Code.",
      "• Previous users, chats & data remain 100% safe across every app update.",
    ].join("\n"),
    category: "release",
    createdBy: ADMIN_EMAIL,
    createdAt: now,
  });
  db.appUpdates = db.appUpdates.slice(0, 40);
  return true;
}

function normalizeUserAnalytics(a?: Partial<StoredUserAnalytics>): StoredUserAnalytics {
  return {
    loginCount: typeof a?.loginCount === "number" ? a.loginCount : 0,
    activeMinutes: typeof a?.activeMinutes === "number" ? a.activeMinutes : 0,
    messagesSent: typeof a?.messagesSent === "number" ? a.messagesSent : 0,
    statusesPosted: typeof a?.statusesPosted === "number" ? a.statusesPosted : 0,
    aiQuestionsAsked: typeof a?.aiQuestionsAsked === "number" ? a.aiQuestionsAsked : 0,
    lastActiveAt: typeof a?.lastActiveAt === "string" ? a.lastActiveAt : undefined,
  };
}

function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    email: u.email,
    phone: u.phone,
    username: resolveUserUsername(u),
    name: u.name,
    age: u.age,
    gender: u.gender,
    role: u.role,
    status: u.status,
    accessExpiresAt: u.accessExpiresAt,
    approvedAt: u.approvedAt,
    leftAt: u.leftAt,
    lastSeen: u.lastSeen,
    personalInviteCode: u.personalInviteCode,
    joinedInviteCode: u.joinedInviteCode,
    about: u.about || "Hey there! I am using SM AUTOMATIONS.",
    avatarColor: u.avatarColor || pickAvatarColor(u.email),
    dpUrl: u.dpUrl,
    bannerUrl: u.bannerUrl,
    privacy: normalizePrivacy(u.privacy),
    hasChatLockPin: Boolean(u.chatLockHash && u.chatLockSalt),
    lockedChatIds: Array.isArray(u.lockedChatIds) ? u.lockedChatIds : [],
    appLockEnabled: Boolean(u.appLockEnabled && u.appLockHash && u.appLockSalt),
    hasAppLockPin: Boolean(u.appLockHash && u.appLockSalt),
    appLockTimeoutMinutes:
      u.appLockTimeoutMinutes === 1 ||
      u.appLockTimeoutMinutes === 5 ||
      u.appLockTimeoutMinutes === 15
        ? u.appLockTimeoutMinutes
        : (0 as 0 | 1 | 5 | 15),
    analytics: normalizeUserAnalytics(u.analytics),
    createdAt: u.createdAt,
  };
}

function buildUserVaultRecord(u: StoredUser) {
  return {
    id: u.id,
    email: u.email,
    phone: u.phone,
    username: resolveUserUsername(u),
    name: u.name,
    role: u.role,
    status: u.status,
    personalInviteCode: u.personalInviteCode,
    joinedInviteCode: u.joinedInviteCode,
    leftAt: u.leftAt,
    avatarColor: u.avatarColor || pickAvatarColor(u.email),
    about: u.about,
    createdAt: u.createdAt,
    passwordHash: u.passwordHash,
    salt: u.salt,
  };
}

function sanitizeLockRequest(r: StoredLockResetRequest) {
  return {
    id: r.id,
    userEmail: r.userEmail,
    userName: r.userName,
    scope: r.scope === "app_lock" ? ("app_lock" as const) : ("chat_lock" as const),
    note: r.note,
    status: r.status,
    createdAt: r.createdAt,
    resolvedAt: r.resolvedAt,
    resolvedBy: r.resolvedBy,
  };
}

// ---------- Cookie & Auth Middleware Helpers ----------
const SESSION_COOKIE_NAME = "sm_automations_session";
const LEGACY_SESSION_COOKIE_NAMES = [
  "nexapulse_session",
  "raabta_session",
  "sm_connect_session",
];
const SESSION_TTL_DAYS = 365;
const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

function hashOpaqueSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function pruneAndSaveUserSession(
  db: WhatsAppDatabase,
  user: StoredUser,
  existingSession?: StoredPersistentSession,
  rememberAlways = true
): {
  cookieToken?: string;
  bearerToken: string;
  deviceToken?: string;
  deviceSaved: boolean;
  session: StoredPersistentSession;
} {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + SESSION_TTL_MS).toISOString();

  db.persistentSessions = db.persistentSessions.filter(
    (s) => new Date(s.expiresAt).getTime() > nowMs
  );

  const bearerToken = `sm_api_${crypto.randomBytes(32).toString("hex")}`;
  const bearerHash = hashOpaqueSessionToken(bearerToken);

  if (existingSession) {
    let deviceToken: string | undefined;
    if (rememberAlways && !existingSession.deviceRememberHash) {
      deviceToken = `sm_dev_${crypto.randomBytes(32).toString("hex")}`;
      existingSession.deviceRememberHash = hashOpaqueSessionToken(deviceToken);
    } else if (!rememberAlways) {
      delete existingSession.deviceRememberHash;
    }
    // Keep existingSession.cookieHash, existing deviceRememberHash, and recent active
    // bearer tokens stable so concurrent tabs or fast reloads never invalidate each other.
    if (existingSession.bearerHash && existingSession.bearerHash !== bearerHash) {
      const prior = existingSession.recentBearerHashes || [];
      existingSession.recentBearerHashes = [
        existingSession.bearerHash,
        ...prior.filter((h) => h !== existingSession.bearerHash && h !== bearerHash),
      ].slice(0, 5);
    }
    existingSession.bearerHash = bearerHash;
    existingSession.lastUsedAt = nowIso;
    existingSession.expiresAt = expiresAt;
    return {
      bearerToken,
      deviceToken,
      deviceSaved: Boolean(existingSession.deviceRememberHash),
      session: existingSession,
    };
  }

  const deviceToken = rememberAlways
    ? `sm_dev_${crypto.randomBytes(32).toString("hex")}`
    : undefined;
  const deviceRememberHash = deviceToken ? hashOpaqueSessionToken(deviceToken) : undefined;

  // Keep up to 25 active device sessions per user
  const otherSessions = db.persistentSessions.filter((s) => s.userId !== user.id);
  const mySessions = db.persistentSessions
    .filter((s) => s.userId === user.id)
    .sort((a, b) => new Date(b.lastUsedAt).getTime() - new Date(a.lastUsedAt).getTime())
    .slice(0, 24);

  const cookieToken = `sm_sess_${crypto.randomBytes(32).toString("hex")}`;
  const session: StoredPersistentSession = {
    id: `ps_${crypto.randomBytes(8).toString("hex")}`,
    cookieHash: hashOpaqueSessionToken(cookieToken),
    bearerHash,
    ...(deviceRememberHash ? { deviceRememberHash } : {}),
    userId: user.id,
    email: user.email,
    createdAt: nowIso,
    lastUsedAt: nowIso,
    expiresAt,
  };
  db.persistentSessions = [session, ...mySessions, ...otherSessions];
  return {
    cookieToken,
    bearerToken,
    deviceToken,
    deviceSaved: Boolean(deviceRememberHash),
    session,
  };
}

function findSessionByCookieToken(
  db: WhatsAppDatabase,
  rawCookieToken: string
): { session?: StoredPersistentSession; user?: StoredUser } {
  const nowMs = Date.now();
  if (rawCookieToken.startsWith("sm_sess_")) {
    const targetHash = hashOpaqueSessionToken(rawCookieToken);
    const session = db.persistentSessions.find(
      (s) => s.cookieHash === targetHash && new Date(s.expiresAt).getTime() > nowMs
    );
    if (!session) return {};
    const user = db.users.find((u) => u.id === session.userId && u.email === session.email);
    return { session, user };
  }

  // Backwards compatibility for previously signed JWT cookies
  const payload = verifySessionToken(rawCookieToken);
  if (!payload) return {};
  const user = db.users.find((u) => u.id === payload.userId && u.email === payload.email);
  return { user };
}

function authenticateBearerToken(
  db: WhatsAppDatabase,
  token: string
): StoredUser | null {
  if (!token) return null;
  if (token.startsWith("sm_api_")) {
    const nowMs = Date.now();
    const targetHash = hashOpaqueSessionToken(token);
    const session = db.persistentSessions.find(
      (s) =>
        (s.bearerHash === targetHash || s.recentBearerHashes?.includes(targetHash)) &&
        new Date(s.expiresAt).getTime() > nowMs
    );
    if (!session) return null;
    return db.users.find((u) => u.id === session.userId && u.email === session.email) || null;
  }

  const payload = verifySessionToken(token);
  if (!payload) return null;
  return db.users.find((u) => u.id === payload.userId && u.email === payload.email) || null;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function extractIncomingSessionCookies(req: express.Request): string[] {
  const cookies = parseCookies(req.headers.cookie);
  const candidates = [
    cookies[SESSION_COOKIE_NAME],
    ...LEGACY_SESSION_COOKIE_NAMES.map((name) => cookies[name]),
  ];
  return candidates.filter((v): v is string => Boolean(v && v.trim()));
}

function isHttpsRequest(req: express.Request): boolean {
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "").toLowerCase();
  const origin = String(req.headers.origin || "").toLowerCase();
  const referer = String(req.headers.referer || "").toLowerCase();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
  return (
    req.secure ||
    proto.includes("https") ||
    origin.startsWith("https://") ||
    referer.startsWith("https://") ||
    host.endsWith(".run.app")
  );
}

function setSessionCookie(req: express.Request, res: express.Response, token: string) {
  const maxAge = SESSION_TTL_DAYS * 24 * 60 * 60;
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    "HttpOnly",
  ];
  if (isHttpsRequest(req)) {
    attrs.push("Secure", "SameSite=None", "Partitioned");
  } else {
    attrs.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", attrs.join("; "));
}

function clearSessionCookie(req: express.Request, res: express.Response) {
  const https = isHttpsRequest(req);
  const names = [SESSION_COOKIE_NAME, ...LEGACY_SESSION_COOKIE_NAMES];
  const headers = names.map((name) => {
    const attrs = [`${name}=`, "Path=/", "Max-Age=0", "HttpOnly"];
    if (https) {
      attrs.push("Secure", "SameSite=None", "Partitioned");
    } else {
      attrs.push("SameSite=Lax");
    }
    return attrs.join("; ");
  });
  res.setHeader("Set-Cookie", headers);
}

function isSameOriginMutation(req: express.Request): boolean {
  if (req.headers["x-requested-with"]) return true;
  const origin = req.headers.origin;
  const expectedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase();
  if (!origin || !expectedHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

interface AuthedRequest extends express.Request {
  user?: StoredUser;
}

function getBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return header.slice(7).trim() || null;
}

function requireAuth(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: "Please sign in with your account to continue." });
  }
  const db = readDb();
  const user = authenticateBearerToken(db, token);
  if (!user) {
    return res.status(401).json({ error: "Session expired. Please sign in again." });
  }
  if (user.status === "pending") {
    return res.status(403).json({ error: "Your account is awaiting Admin activation." });
  }
  if (user.status !== "active") {
    return res.status(403).json({ error: "Account has been suspended by the Admin." });
  }
  if (isUserAccessExpired(user)) {
    return res.status(403).json({ error: "Your access period has expired. Please contact Admin to renew." });
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: express.Response, next: express.NextFunction) {
  if (!req.user || req.user.role !== "admin" || req.user.email !== ADMIN_EMAIL) {
    return res.status(403).json({ error: "Admin privileges required." });
  }
  next();
}

// ---------- Gemini Server-Side Urdu AI Assistant Helper ----------
const geminiClient = process.env.GEMINI_API_KEY?.trim()
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY.trim(),
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

const ttsGeminiClient = process.env.GEMINI_API_KEY?.trim()
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY.trim(),
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    })
  : null;

const ALLOWED_AI_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
]);

function normalizeAudioMime(rawMime: unknown): string | null {
  const base = String(rawMime || "").split(";")[0].trim().toLowerCase();
  return ALLOWED_AI_AUDIO_MIMES.has(base) ? base : null;
}

function wrapPcm16AsWavBase64(pcmBase64: string, sampleRate = 24000, channels = 1): string {
  const pcmBuffer = Buffer.from(pcmBase64, "base64");
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]).toString("base64");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || "");
  const lower = raw.toLowerCase();
  return (
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("fetch failed") ||
    lower.includes("500") ||
    lower.includes("internal")
  );
}

function formatCleanGeminiError(err: unknown, fallback = "AI service abhi busy hai — kuch seconds baad dobara try karein."): string {
  const raw = (err instanceof Error ? err.message : String(err || "")).trim();
  if (!raw) return fallback;
  if (raw.includes("GEMINI_API_KEY") || raw.includes("not configured")) {
    return "AI assistant configure nahi hai (missing API key).";
  }
  const lower = raw.toLowerCase();
  if (
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded")
  ) {
    return "AI server par is waqt bohot load hai (temporary high demand). Dobara Retry dabayein — foran chal jayega.";
  }
  if (lower.includes("429") || lower.includes("resource_exhausted") || lower.includes("rate limit")) {
    return "AI requests ki temporary limit puri hui hai. 10–15 seconds baad dobara try karein.";
  }
  if (lower.includes("timeout") || lower.includes("timed out")) {
    return "AI response mein thora waqt lag gaya. Retry dabayein.";
  }
  if (raw.startsWith("{") || raw.includes('"error"')) {
    return fallback;
  }
  return raw;
}

const GEMINI_TEXT_RETRY_SCHEDULE = [
  { model: "gemini-4-hydrogen", delayMs: 0, timeoutMs: 14000 },
  { model: "gemini-3.5-flash-lite", delayMs: 280, timeoutMs: 12000 },
  { model: "gemini-4-hydrogen", delayMs: 700, timeoutMs: 16000 },
] as const;

async function generateWithGeminiResilient(params: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  contents: any;
  systemInstruction?: string;
  tools?: Array<{ functionDeclarations: FunctionDeclaration[] }>;
  maxOutputTokensLite?: number;
  preferredModel?: "gemini-3.5-flash-lite" | "gemini-4-hydrogen";
}) {
  if (!geminiClient) {
    throw new Error("AI assistant service is not configured yet.");
  }

  const schedule = params.preferredModel
    ? [
        { model: params.preferredModel, delayMs: 0, timeoutMs: 13000 },
        { model: params.preferredModel, delayMs: 450, timeoutMs: 14000 },
        { model: params.preferredModel, delayMs: 1100, timeoutMs: 15000 },
      ]
    : GEMINI_TEXT_RETRY_SCHEDULE;

  let lastErr: unknown;
  for (let i = 0; i < schedule.length; i++) {
    const step = schedule[i];
    if (step.delayMs > 0) {
      await sleep(step.delayMs + Math.floor(Math.random() * 180));
    }
    try {
      const isHydrogen = step.model === "gemini-4-hydrogen";
      // Never pass ThinkingLevel.MINIMAL or maxOutputTokens to gemini-4-hydrogen
      const config: Record<string, unknown> = {
        ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
        thinkingConfig: {
          thinkingLevel: isHydrogen ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
        },
        ...(params.tools ? { tools: params.tools } : {}),
        ...(!isHydrogen && params.maxOutputTokensLite
          ? { maxOutputTokens: params.maxOutputTokensLite }
          : {}),
      };

      const response = await withTimeout(
        geminiClient.models.generateContent({
          model: step.model,
          contents: params.contents,
          config,
        }),
        step.timeoutMs,
        step.model
      );
      return { response, model: step.model as "gemini-3.5-flash-lite" | "gemini-4-hydrogen" };
    } catch (err) {
      lastErr = err;
      if (!isTransientGeminiError(err) && i > 0) {
        throw err;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("AI service unavailable.");
}

async function transcribeAiVoiceAudio(base64Audio: string, mimeType: string): Promise<string> {
  if (!geminiClient) {
    throw new Error("AI assistant service is not configured yet.");
  }
  const promptText =
    "Transcribe this voice message accurately in the speaker's language (Urdu, Roman Urdu, or English). Return only the spoken words without extra commentary.";
  const audioContents = {
    parts: [
      {
        inlineData: {
          mimeType,
          data: base64Audio,
        },
      },
      { text: promptText },
    ],
  };

  const attempts = [
    { model: "gemini-3.5-transcribe", delayMs: 0, isLite: false },
    { model: "gemini-3.5-flash-lite", delayMs: 300, isLite: true },
    { model: "gemini-4-hydrogen", delayMs: 750, isLite: false },
    { model: "gemini-3.5-flash-lite", delayMs: 1200, isLite: true },
  ];

  let lastErr: unknown;
  for (const step of attempts) {
    if (step.delayMs > 0) await sleep(step.delayMs + Math.floor(Math.random() * 140));
    try {
      const response = await withTimeout(
        geminiClient.models.generateContent({
          model: step.model,
          contents: audioContents,
          ...(step.isLite
            ? {
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                  maxOutputTokens: 320,
                },
              }
            : step.model === "gemini-4-hydrogen"
            ? {
                config: {
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              }
            : {}),
        }),
        12000,
        `STT ${step.model}`
      );
      const text = (response.text || "").trim();
      if (text) return text;
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return "";
}

function saveBufferToMediaStore(
  db: WhatsAppDatabase,
  buffer: Buffer,
  mimeType: string,
  originalName: string,
  ownerEmail: string
): string {
  const mediaId = `med_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const safeDiskFile = path.resolve(MEDIA_DIR, mediaId);
  if (!safeDiskFile.startsWith(MEDIA_DIR + path.sep)) {
    throw new Error("Invalid media path.");
  }
  ensureStorageDirs();
  fs.writeFileSync(safeDiskFile, buffer);
  const meta: StoredMediaMeta = {
    id: mediaId,
    fileName: mediaId,
    mimeType,
    originalName: originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80),
    ownerEmail,
    createdAt: new Date().toISOString(),
  };
  db.media.push(meta);
  return `/api/chat-media/${mediaId}`;
}

function cleanTextForTts(raw: string): string {
  return String(raw || "")
    .replace(/[*#_`~>\[\]]+/g, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractPcmFromWavOrRaw(buf: Buffer): Buffer {
  if (buf.length > 44 && buf.subarray(0, 4).toString("ascii") === "RIFF") {
    const dataChunkIdx = buf.indexOf(Buffer.from("data"));
    if (dataChunkIdx >= 12 && dataChunkIdx + 8 < buf.length) {
      return buf.subarray(dataChunkIdx + 8);
    }
    return buf.subarray(44);
  }
  return buf;
}

async function synthesizeTtsChunkPcm(params: {
  text: string;
  voiceName: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  speechStyle: string;
  languageCode?: string;
  preferFlagship?: boolean;
}): Promise<Buffer | null> {
  if (!ttsGeminiClient) return null;
  const cleaned = cleanTextForTts(params.text).slice(0, 520);
  if (!cleaned) return null;

  const attempts: Array<{
    model: "gemini-3.8-flash-tts" | "gemini-3.8-flash-lite-tts";
    includeLang: boolean;
    includeAnnotations: boolean;
  }> = [
    {
      model: params.preferFlagship ? "gemini-3.8-flash-tts" : "gemini-3.8-flash-lite-tts",
      includeLang: Boolean(params.languageCode),
      includeAnnotations: true,
    },
    {
      model: "gemini-3.8-flash-lite-tts",
      includeLang: false,
      includeAnnotations: true,
    },
    {
      model: "gemini-3.8-flash-lite-tts",
      includeLang: false,
      includeAnnotations: false,
    },
  ];

  for (let i = 0; i < attempts.length; i++) {
    const step = attempts[i];
    if (i > 0) await sleep(280 * i);
    try {
      const interaction = await withTimeout(
        ttsGeminiClient.interactions.create({
          model: step.model,
          input: step.includeAnnotations
            ? [
                {
                  type: "text",
                  text: cleaned,
                  annotations: [
                    {
                      type: "speech_metadata",
                      style: params.speechStyle,
                    },
                  ],
                },
              ]
            : cleaned,
          response_format: { type: "audio" },
          generation_config: {
            speech_config: [
              {
                ...(step.includeLang && params.languageCode
                  ? { language: params.languageCode }
                  : {}),
                voice: params.voiceName,
              },
            ],
          },
          store: false,
        }),
        18000,
        `TTS-${step.model}`
      );

      const audioData = interaction.output_audio?.data;
      if (!audioData) continue;
      const rawBuf = Buffer.from(audioData, "base64");
      const pcm = extractPcmFromWavOrRaw(rawBuf);
      if (pcm.length > 0) return pcm;
    } catch {
      // try next fallback attempt
    }
  }
  return null;
}

async function synthesizePerSceneSpeechWav(params: {
  scenes: StoredMediaScene[];
  languageHint: string;
  voiceCharacterId?: string;
}): Promise<{ wavBase64?: string; sceneDurations: number[] }> {
  if (!ttsGeminiClient || params.scenes.length === 0) {
    return { sceneDurations: params.scenes.map((s) => s.durationSec || 5) };
  }
  const character = resolveVoiceCharacter(params.voiceCharacterId);
  const langCode = getSpeechLanguageCode(params.languageHint);
  const speechStyle = `${character.stylePrompt}. Speak naturally in ${params.languageHint}.`;

  const pcmByScene: Array<Buffer | null> = new Array(params.scenes.length).fill(null);

  for (let i = 0; i < params.scenes.length; i += 3) {
    const batch = params.scenes.slice(i, i + 3);
    const results = await Promise.all(
      batch.map((sc) => {
        const line = cleanTextForTts(sc.narration || sc.caption || sc.headline || "");
        if (!line) return Promise.resolve(null);
        return synthesizeTtsChunkPcm({
          text: line,
          voiceName: character.geminiVoice,
          speechStyle,
          languageCode: langCode,
          preferFlagship: true,
        });
      })
    );
    results.forEach((pcm, offset) => {
      pcmByScene[i + offset] = pcm;
    });
  }

  const validPcm: Buffer[] = [];
  const sceneDurations: number[] = [];
  const silencePad = Buffer.alloc(Math.round(24000 * 0.22) * 2); // 220ms natural beat pause between scenes

  for (let i = 0; i < params.scenes.length; i++) {
    const pcm = pcmByScene[i];
    if (pcm && pcm.length > 0) {
      validPcm.push(pcm);
      if (i < params.scenes.length - 1) validPcm.push(silencePad);
      const sec = Math.max(1.8, Math.round((pcm.length / (24000 * 2) + 0.22) * 100) / 100);
      sceneDurations.push(sec);
    } else {
      sceneDurations.push(params.scenes[i].durationSec || 5);
    }
  }

  if (validPcm.length === 0) {
    const combinedText = params.scenes.map((s) => s.narration || s.caption).join(" ");
    const fallbackWav = await synthesizeLongAiSpeechWav(
      combinedText,
      params.languageHint,
      params.voiceCharacterId
    );
    return { wavBase64: fallbackWav, sceneDurations };
  }

  return {
    wavBase64: wrapPcm16AsWavBase64(Buffer.concat(validPcm).toString("base64")),
    sceneDurations,
  };
}

async function synthesizeLongAiSpeechWav(
  text: string,
  languageHint = "Urdu + English Mix",
  voiceCharacterId?: string
): Promise<string | undefined> {
  if (!ttsGeminiClient) return undefined;
  const cleanedFull = cleanTextForTts(text);
  if (!cleanedFull) return undefined;

  const character = resolveVoiceCharacter(voiceCharacterId);
  const langCode = getSpeechLanguageCode(languageHint);
  const speechStyle = `${character.stylePrompt}. Speak naturally in ${languageHint}.`;

  const rawSentences = cleanedFull
    .split(/(?<=[.!?؟।\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawSentences.length === 0) return undefined;

  const chunks: string[] = [];
  let current = "";
  for (const s of rawSentences) {
    if ((current + " " + s).trim().length > 340 && current) {
      chunks.push(current.trim());
      current = s;
    } else {
      current = (current + " " + s).trim();
    }
    if (chunks.length >= 16) break;
  }
  if (current && chunks.length < 16) {
    chunks.push(current.slice(0, 420));
  }

  const pcmBuffers: Buffer[] = [];
  for (let i = 0; i < chunks.length; i += 3) {
    const batch = chunks.slice(i, i + 3);
    const results = await Promise.all(
      batch.map((c) =>
        synthesizeTtsChunkPcm({
          text: c,
          voiceName: character.geminiVoice,
          speechStyle,
          languageCode: langCode,
          preferFlagship: false,
        })
      )
    );
    for (const buf of results) {
      if (buf && buf.length > 0) pcmBuffers.push(buf);
    }
  }

  if (pcmBuffers.length === 0) {
    return await synthesizeAiSpeechWav(cleanedFull, languageHint, voiceCharacterId);
  }
  return wrapPcm16AsWavBase64(Buffer.concat(pcmBuffers).toString("base64"));
}

async function synthesizeAiSpeechWav(
  text: string,
  languageHint = "Urdu + English Mix",
  voiceCharacterId?: string
): Promise<string | undefined> {
  if (!ttsGeminiClient) return undefined;
  const sentences = cleanTextForTts(text)
    .split(/(?<=[.!?؟\n])\s+/)
    .filter(Boolean);
  const speechText = (sentences.slice(0, 3).join(" ") || cleanTextForTts(text)).slice(0, 360).trim();
  if (!speechText) return undefined;

  const character = resolveVoiceCharacter(voiceCharacterId);
  const langCode = getSpeechLanguageCode(languageHint);
  const pcm = await synthesizeTtsChunkPcm({
    text: speechText,
    voiceName: character.geminiVoice,
    speechStyle: `${character.stylePrompt}. Language: ${languageHint}.`,
    languageCode: langCode,
    preferFlagship: true,
  });
  if (!pcm || pcm.length === 0) return undefined;
  return wrapPcm16AsWavBase64(pcm.toString("base64"));
}

async function generateUrduAiReply(params: {
  db: WhatsAppDatabase;
  userName: string;
  userQuestion: string;
  history?: Array<{ role: "user" | "model"; text: string }>;
}): Promise<string> {
  if (!geminiClient) {
    throw new Error("AI assistant service is not configured yet.");
  }

  const adminOnline = isUserOnline(ADMIN_EMAIL);
  const tiktokNiches = params.db.niches
    .filter((n) => n.platform === "tiktok")
    .slice(0, 5)
    .map((n) => `- [TikTok] ${n.title}: ${n.summary}`)
    .join("\n");
  const youtubeNiches = params.db.niches
    .filter((n) => n.platform === "youtube")
    .slice(0, 5)
    .map((n) => `- [YouTube] ${n.title}: ${n.summary}`)
    .join("\n");

  const systemInstruction = [
    `You are "Asad AI", the helpful Urdu/Roman-Urdu & English assistant inside ${params.db.settings.appName} (created by Asad Kharal, All Rights Reserved 2026).`,
    `Admin (${ADMIN_EMAIL}) is currently ${adminOnline ? "ONLINE" : "OFFLINE"}. When Admin is offline, you cover for Admin and help users immediately.`,
    `CRITICAL GREETING RULE: NEVER start your reply with "Assalam-o-Alaikum", "Wa-Alaikum-Assalam", "السلام علیکم", or "وعلیکم السلام" unless the user literally greeted you with Salam in their current message. Go straight to listening closely and answering the exact question directly.`,
    `CRITICAL QUALITY & DIRECTNESS RULE: Respond clearly and directly in natural Urdu, Roman Urdu, or English matching the user's language (2-6 clear points).`,
    `Be practical and helpful on creator topics: TikTok Automation, YouTube Automation, AI video creation, niche selection, video hooks, thumbnails, consistency, and using this app safely.`,
    `Do NOT promise guaranteed earnings or give spammy advice.`,
    tiktokNiches ? `Latest TikTok Automation Niches by Admin:\n${tiktokNiches}` : "",
    youtubeNiches ? `Latest YouTube Automation Niches by Admin:\n${youtubeNiches}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const contents = [
    ...(Array.isArray(params.history)
      ? params.history.slice(-6).map((h) => ({
          role: h.role === "model" ? "model" : "user",
          parts: [{ text: String(h.text || "").slice(0, 1000) }],
        }))
      : []),
    {
      role: "user",
      parts: [{ text: `${params.userName}: ${params.userQuestion.slice(0, 1200)}` }],
    },
  ];

  const { response } = await generateWithGeminiResilient({
    contents,
    systemInstruction,
    maxOutputTokensLite: 650,
  });

  const rawReply = (response.text || "").trim();
  if (!rawReply) {
    throw new Error("AI assistant returned an empty response.");
  }
  return stripUnwantedSalamGreeting(rawReply, params.userQuestion);
}

// ---------- Real-Time WebSocket Presence & Broadcast Helpers ----------
const onlineSocketsByEmail = new Map<string, Set<WebSocket>>();

function isUserOnline(email: string): boolean {
  const set = onlineSocketsByEmail.get(email);
  return Boolean(set && set.size > 0);
}

function sendToEmail(email: string, event: unknown) {
  const sockets = onlineSocketsByEmail.get(email);
  if (!sockets || sockets.size === 0) return;
  const payload = JSON.stringify(event);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastToEmails(emails: string[], event: unknown, excludeEmail?: string) {
  const unique = new Set(emails);
  for (const em of unique) {
    if (excludeEmail && em === excludeEmail) continue;
    sendToEmail(em, event);
  }
}

function broadcastPresenceToAll() {
  const db = readDb();
  const activeUsers = db.users.filter((u) => u.status === "active");
  const activeEmails = activeUsers.map((u) => u.email);

  const onlineEmails = activeUsers
    .filter((u) => normalizePrivacy(u.privacy).lastSeenVisibility === "everyone" && isUserOnline(u.email))
    .map((u) => u.email);

  const lastSeenMap: Record<string, string | undefined> = {};
  for (const u of activeUsers) {
    if (normalizePrivacy(u.privacy).lastSeenVisibility === "everyone" && u.lastSeen) {
      lastSeenMap[u.email] = u.lastSeen;
    }
  }
  broadcastToEmails(activeEmails, {
    type: "presence:update",
    onlineEmails,
    lastSeenMap,
  });
}

function buildContactsSnapshot(
  db: WhatsAppDatabase,
  viewerEmail?: string,
  viewerRole?: "admin" | "member"
) {
  const restrictedToAdminOnly =
    !db.settings.allowMemberToMemberChat && viewerRole !== "admin";

  return db.users
    .filter((u) => u.status === "active" && !isUserAccessExpired(u))
    .filter((u) => {
      if (!restrictedToAdminOnly) return true;
      return u.email === ADMIN_EMAIL || (viewerEmail && u.email === viewerEmail);
    })
    .map((u) => {
      const priv = normalizePrivacy(u.privacy);
      const showPresence = priv.lastSeenVisibility === "everyone";
      const showMedia = priv.profilePhotoVisibility === "everyone";
      const isSelfOrAdmin = viewerRole === "admin" || (viewerEmail && viewerEmail === u.email);
      return {
        id: u.id,
        email: u.email,
        phone: isSelfOrAdmin ? u.phone : undefined,
        username: resolveUserUsername(u),
        name: u.name,
        role: u.role,
        about: u.about || `Hey there! I am using ${db.settings.appName}.`,
        avatarColor: u.avatarColor || pickAvatarColor(u.email),
        dpUrl: showMedia ? u.dpUrl : undefined,
        bannerUrl: showMedia ? u.bannerUrl : undefined,
        online: showPresence ? isUserOnline(u.email) : false,
        lastSeen: showPresence ? u.lastSeen : undefined,
      };
    });
}

function buildActiveStatuses(db: WhatsAppDatabase): StoredStatus[] {
  const now = Date.now();
  return db.statuses
    .filter((s) => new Date(s.expiresAt).getTime() > now)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function buildPublicRoomsSnapshot(db: WhatsAppDatabase, userEmail: string, userRole?: "admin" | "member") {
  if (!db.settings.allowMemberToMemberChat && userRole !== "admin") {
    return [];
  }
  return db.chats
    .filter((c) => c.type === "group" && c.isPublic)
    .map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      avatarColor: c.avatarColor,
      memberCount: c.participantEmails.length,
      joined: c.participantEmails.includes(userEmail),
      createdBy: c.createdBy,
    }));
}

function buildSyncPayloadForUser(db: WhatsAppDatabase, userEmail: string) {
  const now = Date.now();
  const me = db.users.find((u) => u.email === userEmail);
  const restrictedToAdminOnly =
    !db.settings.allowMemberToMemberChat && me?.role !== "admin";

  const visibleMessagesByChat = new Map<string, StoredMessage[]>();

  const candidateChats = db.chats
    .filter((c) => c.participantEmails.includes(userEmail))
    .filter((c) => {
      if (!restrictedToAdminOnly) return true;
      return c.type === "direct" && c.participantEmails.includes(ADMIN_EMAIL);
    });

  const chats: StoredChat[] = [];
  for (const chat of candidateChats) {
    const clearedIso = chat.clearedAtBy?.[userEmail];
    const clearedMs = clearedIso ? new Date(clearedIso).getTime() : 0;

    const chatMessages = db.messages
      .filter((m) => {
        if (m.chatId !== chat.id) return false;
        if (m.deletedFor?.includes(userEmail)) return false;
        // Saved / Starred messages are permanently protected against Clear Chat and expiry timers
        const isSavedByUser = Boolean(m.starredBy?.includes(userEmail));
        if (isSavedByUser) return true;
        if (m.expiresAt && new Date(m.expiresAt).getTime() <= now) return false;
        if (clearedMs && new Date(m.createdAt).getTime() <= clearedMs) return false;
        return true;
      })
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    const isHidden = Boolean(chat.hiddenFor?.includes(userEmail));
    if (isHidden && chatMessages.length === 0) {
      continue;
    }

    visibleMessagesByChat.set(chat.id, chatMessages);
    const lastVisible = chatMessages[chatMessages.length - 1];
    chats.push({
      ...chat,
      lastMessagePreview: lastVisible
        ? formatMessagePreview(lastVisible).slice(0, 120)
        : clearedMs
        ? "Chat cleared"
        : chat.lastMessagePreview,
      lastMessageAt: lastVisible?.createdAt || chat.lastMessageAt,
      lastMessageSender: lastVisible?.senderName || chat.lastMessageSender,
    });
  }

  chats.sort(
    (a, b) =>
      new Date(b.lastMessageAt || b.updatedAt).getTime() -
      new Date(a.lastMessageAt || a.updatedAt).getTime()
  );

  const messages: StoredMessage[] = [];
  for (const c of chats) {
    const list = visibleMessagesByChat.get(c.id);
    if (list) messages.push(...list);
  }
  messages.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const statuses = restrictedToAdminOnly
    ? buildActiveStatuses(db).filter(
        (s) => s.ownerEmail === ADMIN_EMAIL || s.ownerEmail === userEmail
      )
    : buildActiveStatuses(db);

  return {
    type: "init:sync",
    chats,
    messages,
    contacts: buildContactsSnapshot(db, userEmail, me?.role),
    statuses,
    publicRooms: buildPublicRoomsSnapshot(db, userEmail, me?.role),
    platformConfig: sanitizePublicPlatformConfig(db.settings),
    appUpdates: db.appUpdates,
    niches: db.niches,
    ...(me?.role === "admin"
      ? {
          lockResetRequests: db.lockResetRequests.map(sanitizeLockRequest),
          pendingUsersCount: db.users.filter((u) => u.status === "pending").length,
        }
      : {}),
  };
}

function formatMessagePreview(msg: StoredMessage): string {
  if (msg.deletedForEveryone) return "This message was deleted";
  if (msg.type === "image") return msg.text ? `Photo: ${msg.text}` : "Photo";
  if (msg.type === "audio") return "Voice message";
  if (msg.type === "video") return msg.text ? `Video: ${msg.text}` : "Video";
  if (msg.type === "file") return msg.mediaName ? `File: ${msg.mediaName}` : "Document";
  return msg.text;
}

// ---------- Express + HTTP + WebSocket Server ----------
async function startServer() {
  ensureStorageDirs();
  const bootDb = readDb();
  let bootChanged = ensureMasterInvite(bootDb).changed;
  if (ensureCurrentBuildChangelog(bootDb)) bootChanged = true;
  if (bootChanged) writeDb(bootDb);

  const app = express();
  app.set("trust proxy", true);
  app.use((_req, res, next) => {
    res.setHeader("Permissions-Policy", "microphone=*, camera=*");
    next();
  });
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/version", (_req, res) => {
    const db = readDb();
    const latestRelease =
      db.appUpdates.find((u) => u.category === "release") || db.appUpdates[0] || null;
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.json({
      ok: true,
      appName: db.settings.appName,
      appVersion: db.settings.appVersion || "0.1",
      themeId: db.settings.themeId || "ocean-cobalt",
      fontId: db.settings.fontId || "plus-jakarta",
      animationThemeId: db.settings.animationThemeId || "silk-fade",
      wallpaperId: db.settings.wallpaperId || "none",
      accentColor: db.settings.accentColor || "#0369A1",
      welcomeMessage: db.settings.welcomeMessage || "Welcome to the app made by Asad Kharal",
      forceUpdateRequired: Boolean(db.settings.forceUpdateRequired),
      updateReleaseId: db.settings.updateReleaseId || latestRelease?.id || "",
      buildId: SERVER_BUILD_ID,
      latestRelease: latestRelease
        ? {
            id: latestRelease.id,
            version: latestRelease.version,
            title: latestRelease.title,
            body: latestRelease.body,
            createdAt: latestRelease.createdAt,
          }
        : null,
    });
  });

  // ---------- Auth Routes ----------
  app.get("/api/auth/status", (_req, res) => {
    const db = readDb();
    const { changed } = ensureMasterInvite(db);
    if (changed) writeDb(db);
    const adminUser = db.users.find((u) => u.email === ADMIN_EMAIL && u.role === "admin");
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.json({
      adminEmail: ADMIN_EMAIL,
      adminClaimed: Boolean(adminUser) || hasEnvAdminPasscode,
      hasEnvAdminPasscode,
      publicSignupEnabled: db.settings.publicSignupEnabled,
      platformConfig: sanitizePublicPlatformConfig(db.settings),
    });
  });

  app.get("/api/auth/session", (req, res) => {
    const cookieTokens = extractIncomingSessionCookies(req);
    if (cookieTokens.length === 0) {
      return res.json({ authenticated: false });
    }

    const db = readDb();
    let matchedSession: StoredPersistentSession | undefined;
    let user: StoredUser | undefined;
    for (const rawCookie of cookieTokens) {
      const found = findSessionByCookieToken(db, rawCookie);
      if (found.user) {
        matchedSession = found.session;
        user = found.user;
        break;
      }
    }

    if (!user) {
      clearSessionCookie(req, res);
      return res.json({ authenticated: false });
    }
    if (user.status === "pending") {
      return res.json({
        authenticated: false,
        pendingApproval: true,
        user: sanitizeUser(user),
        message: "Your account is saved and awaiting Admin activation.",
      });
    }
    if (user.status === "left") {
      db.persistentSessions = db.persistentSessions.filter((s) => s.userId !== user.id);
      writeDb(db);
      clearSessionCookie(req, res);
      return res.json({
        authenticated: false,
        error: "You left the app earlier. Use Rejoin Member with your Gmail/Phone + Invite Code to restore all your chats.",
      });
    }
    if (user.status !== "active") {
      db.persistentSessions = db.persistentSessions.filter((s) => s.userId !== user.id);
      writeDb(db);
      clearSessionCookie(req, res);
      return res.json({
        authenticated: false,
        error: "This account has been suspended by the Admin.",
      });
    }
    if (isUserAccessExpired(user)) {
      return res.json({
        authenticated: false,
        accessExpired: true,
        user: sanitizeUser(user),
        error: "Your access validity period has expired. Please contact Admin to extend it.",
      });
    }

    const nowIso = new Date().toISOString();
    const analytics = ensureUserAnalytics(user);
    const lastMs = analytics.lastActiveAt ? new Date(analytics.lastActiveAt).getTime() : 0;
    if (!lastMs || Date.now() - lastMs > 30 * 60 * 1000) {
      analytics.loginCount += 1;
    }
    analytics.lastActiveAt = nowIso;
    ensureTeamCommunityChat(db);

    const { cookieToken, bearerToken, deviceToken, deviceSaved } = pruneAndSaveUserSession(
      db,
      user,
      matchedSession,
      matchedSession ? Boolean(matchedSession.deviceRememberHash) : true
    );
    writeDb(db);
    if (cookieToken) {
      setSessionCookie(req, res, cookieToken);
    } else if (cookieTokens[0]) {
      setSessionCookie(req, res, cookieTokens[0]);
    }
    return res.json({
      authenticated: true,
      token: bearerToken,
      deviceSaved,
      ...(deviceToken ? { deviceToken } : {}),
      user: sanitizeUser(user),
      vaultBackup: buildUserVaultRecord(user),
    });
  });

  app.post("/api/auth/device-restore", (req, res) => {
    const rawDevToken = typeof req.body?.deviceToken === "string" ? req.body.deviceToken.trim() : "";
    if (!rawDevToken || !rawDevToken.startsWith("sm_dev_")) {
      return res.json({ authenticated: false, invalidDeviceToken: true });
    }

    const db = readDb();
    const nowMs = Date.now();
    const targetHash = hashOpaqueSessionToken(rawDevToken);
    const matchedSession = db.persistentSessions.find(
      (s) => s.deviceRememberHash === targetHash && new Date(s.expiresAt).getTime() > nowMs
    );
    let user = matchedSession
      ? db.users.find((u) => u.id === matchedSession.userId && u.email === matchedSession.email)
      : undefined;

    if (!user && req.body?.userHint && typeof req.body.userHint === "object") {
      const hint = req.body.userHint as { id?: string; email?: string; phone?: string };
      user = db.users.find(
        (u) =>
          (hint.id && u.id === hint.id) ||
          (hint.email && u.email === hint.email) ||
          (hint.phone && u.phone && phoneMatches(u.phone, hint.phone))
      );
    }

    if (!user) {
      if (matchedSession) {
        db.persistentSessions = db.persistentSessions.filter((s) => s.id !== matchedSession.id);
        writeDb(db);
      }
      return res.json({ authenticated: false, invalidDeviceToken: true });
    }
    if (user.status === "pending") {
      return res.json({
        authenticated: false,
        pendingApproval: true,
        user: sanitizeUser(user),
        message: "Your account is saved and awaiting Admin activation.",
      });
    }
    if (user.status === "left") {
      db.persistentSessions = db.persistentSessions.filter((s) => s.userId !== user.id);
      writeDb(db);
      clearSessionCookie(req, res);
      return res.json({
        authenticated: false,
        invalidDeviceToken: true,
        error: "You left the app earlier. Use Rejoin Member with your Gmail/Phone + Invite Code to restore all your chats.",
      });
    }
    if (user.status !== "active") {
      db.persistentSessions = db.persistentSessions.filter((s) => s.userId !== user.id);
      writeDb(db);
      clearSessionCookie(req, res);
      return res.json({
        authenticated: false,
        invalidDeviceToken: true,
        error: "This account has been suspended by the Admin.",
      });
    }
    if (isUserAccessExpired(user)) {
      return res.json({
        authenticated: false,
        accessExpired: true,
        user: sanitizeUser(user),
        error: "Your access validity period has expired. Please contact Admin to extend it.",
      });
    }

    const analytics = ensureUserAnalytics(user);
    const lastMs = analytics.lastActiveAt ? new Date(analytics.lastActiveAt).getTime() : 0;
    if (!lastMs || nowMs - lastMs > 30 * 60 * 1000) {
      analytics.loginCount += 1;
    }
    analytics.lastActiveAt = new Date(nowMs).toISOString();
    ensureTeamCommunityChat(db);

    const { bearerToken, deviceSaved, session } = pruneAndSaveUserSession(
      db,
      user,
      matchedSession,
      true
    );
    // Issue a fresh cookieHash for this session if user restored across cookie-less storage
    const freshCookieToken = `sm_sess_${crypto.randomBytes(32).toString("hex")}`;
    session.cookieHash = hashOpaqueSessionToken(freshCookieToken);
    writeDb(db);
    setSessionCookie(req, res, freshCookieToken);
    return res.json({
      authenticated: true,
      token: bearerToken,
      deviceSaved,
      user: sanitizeUser(user),
      vaultBackup: buildUserVaultRecord(user),
    });
  });

  app.post("/api/auth/remember-device", requireAuth, (req: AuthedRequest, res) => {
    const enabled = req.body?.enabled !== false;
    const db = readDb();
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) return res.status(404).json({ error: "User not found." });

    const bearer = getBearerToken(req);
    const bearerHash = bearer ? hashOpaqueSessionToken(bearer) : "";
    const existing = db.persistentSessions.find(
      (s) => s.userId === user.id && s.bearerHash === bearerHash
    );

    if (!enabled) {
      for (const s of db.persistentSessions) {
        if (s.userId === user.id) {
          delete s.deviceRememberHash;
        }
      }
      writeDb(db);
      return res.json({ enabled: false });
    }

    const deviceToken = `sm_dev_${crypto.randomBytes(32).toString("hex")}`;
    const deviceRememberHash = hashOpaqueSessionToken(deviceToken);
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

    if (existing) {
      existing.deviceRememberHash = deviceRememberHash;
      existing.lastUsedAt = nowIso;
      existing.expiresAt = expiresAt;
    } else {
      const cookieToken = `sm_sess_${crypto.randomBytes(32).toString("hex")}`;
      db.persistentSessions.unshift({
        id: `ps_${crypto.randomBytes(8).toString("hex")}`,
        cookieHash: hashOpaqueSessionToken(cookieToken),
        bearerHash: bearerHash || hashOpaqueSessionToken(`sm_api_${crypto.randomBytes(32).toString("hex")}`),
        deviceRememberHash,
        userId: user.id,
        email: user.email,
        createdAt: nowIso,
        lastUsedAt: nowIso,
        expiresAt,
      });
      setSessionCookie(req, res, cookieToken);
    }
    writeDb(db);
    return res.json({ enabled: true, deviceToken });
  });

  app.post("/api/auth/logout", (req, res) => {
    if (!isSameOriginMutation(req)) {
      return res.status(403).json({ error: "Invalid request origin." });
    }
    const db = readDb();
    const hashesToRemove = new Set<string>();
    for (const rawCookie of extractIncomingSessionCookies(req)) {
      if (rawCookie.startsWith("sm_sess_")) {
        hashesToRemove.add(hashOpaqueSessionToken(rawCookie));
      }
    }
    const bearer = getBearerToken(req);
    if (bearer && bearer.startsWith("sm_api_")) {
      hashesToRemove.add(hashOpaqueSessionToken(bearer));
    }
    const bodyDev = typeof req.body?.deviceToken === "string" ? req.body.deviceToken.trim() : "";
    if (bodyDev && bodyDev.startsWith("sm_dev_")) {
      hashesToRemove.add(hashOpaqueSessionToken(bodyDev));
    }
    if (hashesToRemove.size > 0) {
      db.persistentSessions = db.persistentSessions.filter(
        (s) =>
          !hashesToRemove.has(s.cookieHash) &&
          !hashesToRemove.has(s.bearerHash) &&
          !(s.recentBearerHashes || []).some((h) => hashesToRemove.has(h)) &&
          (!s.deviceRememberHash || !hashesToRemove.has(s.deviceRememberHash))
      );
      writeDb(db);
    }
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  app.post("/api/auth/claim-admin", (req, res) => {
    const { email, name = "Asad Kharal", password, rememberAlways = true } = req.body ?? {};
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (cleanEmail !== ADMIN_EMAIL) {
      return res.status(403).json({ error: `Only ${ADMIN_EMAIL} can claim the Admin account.` });
    }
    if (process.env.ADMIN_PASSCODE?.trim()) {
      return res.status(403).json({
        error: "Admin passcode is already configured in server secrets. Sign in instead.",
      });
    }
    if (typeof password !== "string" || password.length < 6) {
      return res.status(400).json({ error: "Choose an Admin password of at least 6 characters." });
    }

    const db = readDb();
    if (db.users.some((u) => u.email === ADMIN_EMAIL)) {
      return res.status(409).json({ error: "Admin account is already claimed. Please sign in." });
    }

    const now = new Date().toISOString();
    const { hash, salt } = hashPassword(password);
    const adminUser: StoredUser = {
      id: `usr_${crypto.randomBytes(6).toString("hex")}`,
      email: ADMIN_EMAIL,
      name: String(name || "Asad Kharal").trim().slice(0, 60),
      role: "admin",
      passwordHash: hash,
      salt,
      status: "active",
      about: `Admin · Available on ${db.settings.appName}`,
      avatarColor: "#0F766E",
      analytics: {
        loginCount: 1,
        activeMinutes: 0,
        messagesSent: 0,
        statusesPosted: 0,
        aiQuestionsAsked: 0,
        lastActiveAt: now,
      },
      createdAt: now,
    };
    db.users.push(adminUser);
    ensureMasterInvite(db);
    ensureTeamCommunityChat(db);
    const { cookieToken, bearerToken, deviceToken } = pruneAndSaveUserSession(
      db,
      adminUser,
      undefined,
      rememberAlways !== false
    );
    writeDb(db);

    setSessionCookie(req, res, cookieToken!);
    return res.json({
      token: bearerToken,
      ...(deviceToken ? { deviceToken } : {}),
      user: sanitizeUser(adminUser),
      vaultBackup: buildUserVaultRecord(adminUser),
    });
  });

  app.post("/api/auth/google-admin", async (req, res) => {
    const { idToken, rememberAlways = true } = req.body ?? {};
    if (typeof idToken !== "string" || idToken.trim().length < 20) {
      return res.status(400).json({ error: "Valid Google ID token is required." });
    }
    try {
      const cfgRaw = fs.readFileSync(path.resolve(__dirname, "firebase-applet-config.json"), "utf-8");
      const cfg = JSON.parse(cfgRaw) as { apiKey?: string };
      if (!cfg?.apiKey) {
        return res.status(500).json({ error: "Firebase configuration is missing API key." });
      }
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: idToken.trim() }),
        }
      );
      if (!lookupRes.ok) {
        return res.status(401).json({ error: "Google token verification failed." });
      }
      const lookupData = (await lookupRes.json()) as {
        users?: Array<{ email?: string; emailVerified?: boolean; displayName?: string }>;
      };
      const gUser = lookupData.users?.[0];
      const verifiedEmail = String(gUser?.email || "").trim().toLowerCase();
      if (!gUser || !gUser.emailVerified || verifiedEmail !== ADMIN_EMAIL) {
        return res.status(403).json({
          error: `Only verified Admin Gmail (${ADMIN_EMAIL}) is authorized for Admin Google login.`,
        });
      }

      const db = readDb();
      const now = new Date().toISOString();
      let adminUser = db.users.find((u) => u.email === ADMIN_EMAIL);
      if (!adminUser) {
        const randomPwd = crypto.randomBytes(24).toString("hex");
        const { hash, salt } = hashPassword(randomPwd);
        adminUser = {
          id: `usr_${crypto.randomBytes(6).toString("hex")}`,
          email: ADMIN_EMAIL,
          name: String(gUser.displayName || "Asad Kharal").trim().slice(0, 60),
          role: "admin",
          passwordHash: hash,
          salt,
          status: "active",
          about: `Admin · Available on ${db.settings.appName}`,
          avatarColor: "#0F766E",
          analytics: {
            loginCount: 1,
            activeMinutes: 0,
            messagesSent: 0,
            statusesPosted: 0,
            aiQuestionsAsked: 0,
            lastActiveAt: now,
          },
          createdAt: now,
        };
        db.users.push(adminUser);
      } else {
        adminUser.role = "admin";
        adminUser.status = "active";
        const analytics = ensureUserAnalytics(adminUser);
        analytics.loginCount += 1;
        analytics.lastActiveAt = now;
      }

      ensureMasterInvite(db);
      ensureTeamCommunityChat(db);
      const { cookieToken, bearerToken, deviceToken } = pruneAndSaveUserSession(
        db,
        adminUser,
        undefined,
        rememberAlways !== false
      );
      writeDb(db);

      setSessionCookie(req, res, cookieToken!);
      return res.json({
        token: bearerToken,
        ...(deviceToken ? { deviceToken } : {}),
        user: sanitizeUser(adminUser),
        vaultBackup: buildUserVaultRecord(adminUser),
        platformConfig: sanitizePublicPlatformConfig(db.settings),
      });
    } catch {
      return res.status(500).json({ error: "Could not verify Google Admin login right now." });
    }
  });

  app.post("/api/auth/login", (req, res) => {
    const { identifier, email, phone, password, rememberAlways = true } = req.body ?? {};
    const rawIdent = String(identifier || email || phone || "").trim();
    if (!rawIdent || typeof password !== "string" || !password) {
      return res.status(400).json({
        error: "Email/Gmail or phone number and password are required.",
      });
    }

    const isEmailInput = rawIdent.includes("@");
    const cleanEmail = isEmailInput ? rawIdent.toLowerCase() : "";
    const cleanPhone = !isEmailInput ? normalizePhoneNumber(rawIdent) : null;
    const cleanUserCandidate = cleanUsername(rawIdent);
    if (!isEmailInput && !cleanPhone && !cleanUserCandidate) {
      return res.status(400).json({
        error: "Enter your Username, Gmail/email address, or phone number.",
      });
    }

    const db = readDb();
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const now = new Date().toISOString();

    if (cleanEmail === ADMIN_EMAIL && envPasscode) {
      if (!verifyConstantTimeString(password, envPasscode)) {
        return res.status(401).json({ error: "Invalid credentials." });
      }
      let adminUser = db.users.find((u) => u.email === ADMIN_EMAIL);
      if (!adminUser) {
        const { hash, salt } = hashPassword(password);
        adminUser = {
          id: `usr_${crypto.randomBytes(6).toString("hex")}`,
          email: ADMIN_EMAIL,
          name: "Asad Kharal",
          role: "admin",
          passwordHash: hash,
          salt,
          status: "active",
          about: `Admin · Available on ${db.settings.appName}`,
          avatarColor: "#0F766E",
          analytics: {
            loginCount: 1,
            activeMinutes: 0,
            messagesSent: 0,
            statusesPosted: 0,
            aiQuestionsAsked: 0,
            lastActiveAt: now,
          },
          createdAt: now,
        };
        db.users.push(adminUser);
      } else {
        const a = ensureUserAnalytics(adminUser);
        a.loginCount += 1;
        a.lastActiveAt = now;
      }
      ensureMasterInvite(db);
      ensureTeamCommunityChat(db);
      const { cookieToken, bearerToken, deviceToken } = pruneAndSaveUserSession(
        db,
        adminUser,
        undefined,
        rememberAlways !== false
      );
      writeDb(db);

      if (cookieToken) setSessionCookie(req, res, cookieToken);
      return res.json({
        token: bearerToken,
        ...(deviceToken ? { deviceToken } : {}),
        user: sanitizeUser(adminUser),
        vaultBackup: buildUserVaultRecord(adminUser),
      });
    }

    const user = db.users.find((u) => {
      if (cleanEmail && u.email.toLowerCase() === cleanEmail) return true;
      if (cleanPhone && u.phone && phoneMatches(u.phone, cleanPhone)) return true;
      if (cleanUserCandidate) {
        const uUsername = resolveUserUsername(u);
        if (uUsername === cleanUserCandidate) return true;
      }
      return false;
    });

    if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
      return res.status(401).json({ error: "Invalid username, email/phone, or password." });
    }
    if (user.status === "pending") {
      const { cookieToken, deviceToken } = pruneAndSaveUserSession(
        db,
        user,
        undefined,
        rememberAlways !== false
      );
      writeDb(db);
      if (cookieToken) setSessionCookie(req, res, cookieToken);
      sendToEmail(ADMIN_EMAIL, {
        type: "admin:user_joined",
        user: sanitizeUser(user),
        notice: `${user.name} (${user.phone || user.email}) signed in and is awaiting activation.`,
      });
      return res.status(403).json({
        pendingApproval: true,
        ...(deviceToken ? { deviceToken } : {}),
        user: sanitizeUser(user),
        error: "Your account is awaiting Admin activation. Admin has been notified!",
      });
    }
    if (user.status === "suspended") {
      return res.status(403).json({ error: "This account has been suspended by the Admin." });
    }
    if (user.status === "left") {
      user.status = "active";
      user.leftAt = undefined;
      user.approvedAt = user.approvedAt || now;
    }
    if (isUserAccessExpired(user)) {
      return res.status(403).json({
        accessExpired: true,
        user: sanitizeUser(user),
        error: "Your access period has expired. Please contact Admin to extend your validity.",
      });
    }

    ensurePersonalInviteForUser(db, user);
    const analytics = ensureUserAnalytics(user);
    analytics.loginCount += 1;
    analytics.lastActiveAt = now;
    ensureTeamCommunityChat(db);
    const { cookieToken, bearerToken, deviceToken } = pruneAndSaveUserSession(
      db,
      user,
      undefined,
      rememberAlways !== false
    );
    writeDb(db);

    if (user.role !== "admin") {
      sendToEmail(ADMIN_EMAIL, {
        type: "admin:user_login",
        user: sanitizeUser(user),
        notice: `${user.name} (${user.phone || user.email}) opened ${db.settings.appName}.`,
      });
    }

    if (cookieToken) setSessionCookie(req, res, cookieToken);
    return res.json({
      token: bearerToken,
      ...(deviceToken ? { deviceToken } : {}),
      user: sanitizeUser(user),
      vaultBackup: buildUserVaultRecord(user),
    });
  });

  app.post("/api/auth/rejoin", (req, res) => {
    const { identifier, email, phone, inviteCode, rememberAlways = true } = req.body ?? {};
    const rawIdent = String(identifier || email || phone || "").trim();
    const cleanCode = normalizeInviteCodeInput(inviteCode);

    if (!rawIdent || !cleanCode) {
      return res.status(400).json({
        error: "Apni Gmail / Phone number aur Invite Code dono likhein.",
      });
    }

    const isEmailInput = rawIdent.includes("@");
    const cleanEmail = isEmailInput ? rawIdent.toLowerCase() : "";
    const cleanPhone = !isEmailInput ? normalizePhoneNumber(rawIdent) : null;
    const cleanUserCandidate = cleanUsername(rawIdent);

    const db = readDb();
    const user = db.users.find((u) => {
      if (u.role === "admin") return false;
      if (cleanEmail && u.email.toLowerCase() === cleanEmail) return true;
      if (cleanPhone && u.phone && phoneMatches(u.phone, cleanPhone)) return true;
      if (cleanUserCandidate && resolveUserUsername(u) === cleanUserCandidate) return true;
      return false;
    });

    if (!user) {
      return res.status(404).json({
        error: "Is Gmail ya Phone par koi saved member record nahi mila. Pehle Admin se Invite Code le kar Create Account karein.",
      });
    }
    if (user.status === "suspended") {
      return res.status(403).json({
        error: "This account is suspended by the Admin. Contact Admin to reactivate.",
      });
    }

    ensurePersonalInviteForUser(db, user);
    const matchedInviteRecord = db.invites.find((i) => i.code === cleanCode && i.active);
    const codeMatchesUser =
      (user.personalInviteCode && user.personalInviteCode === cleanCode) ||
      (user.joinedInviteCode && user.joinedInviteCode === cleanCode) ||
      (db.settings.masterInviteCode && db.settings.masterInviteCode === cleanCode) ||
      Boolean(
        matchedInviteRecord &&
          (matchedInviteRecord.isMaster ||
            (!matchedInviteRecord.targetEmail && !matchedInviteRecord.targetPhone) ||
            (matchedInviteRecord.targetEmail &&
              matchedInviteRecord.targetEmail.toLowerCase() === user.email.toLowerCase()) ||
            (matchedInviteRecord.targetPhone &&
              user.phone &&
              phoneMatches(matchedInviteRecord.targetPhone, user.phone)))
      );

    if (!codeMatchesUser) {
      return res.status(401).json({
        error: "Invite code aapke saved account se match nahi karta. Admin se apna Personal Rejoin Invite Code verify karein.",
      });
    }

    if (user.status === "pending") {
      return res.status(403).json({
        pendingApproval: true,
        user: sanitizeUser(user),
        error: "Your account is awaiting Admin activation. Admin has been notified!",
      });
    }
    if (isUserAccessExpired(user)) {
      return res.status(403).json({
        accessExpired: true,
        user: sanitizeUser(user),
        error: "Your access period has expired. Please contact Admin to extend your validity.",
      });
    }

    const now = new Date().toISOString();
    user.status = "active";
    user.leftAt = undefined;
    user.approvedAt = user.approvedAt || now;
    const analytics = ensureUserAnalytics(user);
    analytics.loginCount += 1;
    analytics.lastActiveAt = now;

    ensureTeamCommunityChat(db);
    const { cookieToken, bearerToken, deviceToken } = pruneAndSaveUserSession(
      db,
      user,
      undefined,
      rememberAlways !== false
    );
    writeDb(db);

    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, {
        type: "contacts:update",
        contacts: buildContactsSnapshot(db, u.email, u.role),
      });
    }
    sendToEmail(ADMIN_EMAIL, {
      type: "admin:user_login",
      user: sanitizeUser(user),
      notice: `${user.name} (${user.phone || user.email}) rejoined via Gmail & Invite Code — all previous chats restored!`,
    });

    if (cookieToken) setSessionCookie(req, res, cookieToken);
    return res.json({
      token: bearerToken,
      ...(deviceToken ? { deviceToken } : {}),
      rejoined: true,
      user: sanitizeUser(user),
      vaultBackup: buildUserVaultRecord(user),
    });
  });

  app.post("/api/auth/register", (req, res) => {
    const {
      email,
      phone,
      name,
      age,
      gender,
      password,
      inviteCode,
      rememberAlways = true,
    } = req.body ?? {};
    const rawEmail = String(email || "").trim().toLowerCase();
    const rawPhone = String(phone || "").trim();
    const cleanPhone = rawPhone ? normalizePhoneNumber(rawPhone) : null;
    const cleanName = String(name || "").trim().slice(0, 60);
    const cleanCode = normalizeInviteCodeInput(inviteCode);

    let cleanAge: number | undefined;
    if (age !== undefined && age !== null && String(age).trim() !== "") {
      const parsedAge = Number.parseInt(String(age).trim(), 10);
      if (!Number.isFinite(parsedAge) || parsedAge < 10 || parsedAge > 120) {
        return res.status(400).json({ error: "Please enter a valid age (10–120)." });
      }
      cleanAge = parsedAge;
    }

    const rawGender = typeof gender === "string" ? gender.trim().toLowerCase() : "";
    let cleanGender: StoredUser["gender"] | undefined;
    if (rawGender) {
      if (rawGender === "male" || rawGender === "female" || rawGender === "other") {
        cleanGender = rawGender;
      } else {
        return res.status(400).json({ error: "Please select Male, Female, or Other for gender." });
      }
    }

    if (!rawEmail && !rawPhone) {
      return res.status(400).json({
        error: "Please enter a phone number or Gmail/email address.",
      });
    }
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(rawEmail)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (rawPhone && !cleanPhone) {
      return res.status(400).json({
        error: "Please enter a valid phone number (7-15 digits, e.g. +923001234567).",
      });
    }
    if (!cleanName) {
      return res.status(400).json({ error: "Please enter your name." });
    }
    if (typeof password !== "string" || password.length < 4) {
      return res.status(400).json({
        error: "Choose a personal code or password of at least 4 characters.",
      });
    }

    const db = readDb();
    if (rawEmail && db.users.some((u) => u.email === rawEmail)) {
      return res.status(409).json({
        error: "An account with this email already exists. Sign in instead.",
      });
    }
    if (cleanPhone && db.users.some((u) => u.phone && phoneMatches(u.phone, cleanPhone))) {
      return res.status(409).json({
        error: "An account with this phone number already exists. Sign in instead.",
      });
    }

    let matchedInvite: StoredInvite | undefined;
    if (cleanCode) {
      const existingInvite = db.invites.find((i) => i.code === cleanCode);
      if (existingInvite) {
        if (!existingInvite.active) {
          return res.status(403).json({ error: "This invite link has been revoked by the Admin." });
        }
        matchedInvite = existingInvite;
      } else if (verifySignedInviteCode(cleanCode)) {
        matchedInvite = {
          code: cleanCode,
          createdBy: ADMIN_EMAIL,
          createdAt: new Date().toISOString(),
          usedByEmails: [],
          active: true,
        };
        db.invites.unshift(matchedInvite);
      } else if (!db.settings.publicSignupEnabled) {
        return res.status(403).json({ error: "Invite link or code is invalid or expired." });
      }
    } else if (!db.settings.publicSignupEnabled) {
      return res.status(400).json({ error: "An invite code from the Admin is required." });
    }

    const effectiveHandle =
      rawEmail || `phone_${phoneDigitsComparable(cleanPhone!)}@phone.local`;
    if (db.users.some((u) => u.email === effectiveHandle)) {
      return res.status(409).json({
        error: "An account with this phone number already exists. Sign in instead.",
      });
    }

    const now = new Date().toISOString();
    const initialStatus: StoredUser["status"] = db.settings.requireAdminApproval
      ? "pending"
      : "active";

    let finalUsername = cleanUsername(req.body?.username) || resolveUserUsername({ name: cleanName, email: effectiveHandle });
    if (db.users.some((u) => resolveUserUsername(u) === finalUsername)) {
      finalUsername = `${finalUsername}_${Math.floor(Math.random() * 900 + 100)}`;
    }

    const { hash, salt } = hashPassword(password);
    const newUser: StoredUser = {
      id: `usr_${crypto.randomBytes(6).toString("hex")}`,
      email: effectiveHandle,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      username: finalUsername,
      name: cleanName,
      ...(cleanAge !== undefined ? { age: cleanAge } : {}),
      ...(cleanGender ? { gender: cleanGender } : {}),
      role: "member",
      passwordHash: hash,
      salt,
      status: initialStatus,
      ...(initialStatus === "active" ? { approvedAt: now } : {}),
      ...(matchedInvite ? { joinedInviteCode: matchedInvite.code } : {}),
      about: `Hey there! I am using ${db.settings.appName}.`,
      avatarColor: pickAvatarColor(cleanPhone || effectiveHandle),
      analytics: {
        loginCount: 1,
        activeMinutes: 0,
        messagesSent: 0,
        statusesPosted: 0,
        aiQuestionsAsked: 0,
        lastActiveAt: now,
      },
      createdAt: now,
    };
    ensurePersonalInviteForUser(db, newUser);
    db.users.push(newUser);
    if (matchedInvite) {
      matchedInvite.usedByEmails.push(cleanPhone && !rawEmail ? `${cleanPhone}` : effectiveHandle);
    }

    const { cookieToken, bearerToken, deviceToken } = pruneAndSaveUserSession(
      db,
      newUser,
      undefined,
      rememberAlways !== false
    );
    if (cookieToken) setSessionCookie(req, res, cookieToken);

    const profileBadge = [
      newUser.phone || newUser.email,
      typeof newUser.age === "number" ? `Age ${newUser.age}` : null,
      newUser.gender ? newUser.gender : null,
    ]
      .filter(Boolean)
      .join(" · ");

    if (initialStatus === "pending") {
      writeDb(db);
      sendToEmail(ADMIN_EMAIL, {
        type: "admin:user_joined",
        user: sanitizeUser(newUser),
        pendingUsersCount: db.users.filter((u) => u.status === "pending").length,
        notice: `${newUser.name} (${profileBadge}) just registered and wants activation!`,
      });
      return res.status(202).json({
        pendingApproval: true,
        ...(deviceToken ? { deviceToken } : {}),
        user: sanitizeUser(newUser),
        message: "Account created & saved on this device! Admin has been notified to activate your access.",
      });
    }

    const { group } = ensureTeamCommunityChat(db);
    writeDb(db);

    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, {
        type: "contacts:update",
        contacts: buildContactsSnapshot(db, u.email, u.role),
        updatedChat:
          !db.settings.allowMemberToMemberChat && u.role !== "admin" ? undefined : group,
      });
    }
    sendToEmail(ADMIN_EMAIL, {
      type: "admin:user_joined",
      user: sanitizeUser(newUser),
      notice: `${newUser.name} (${profileBadge}) joined ${db.settings.appName}!`,
    });

    return res.json({
      token: bearerToken,
      ...(deviceToken ? { deviceToken } : {}),
      user: sanitizeUser(newUser),
      vaultBackup: buildUserVaultRecord(newUser),
    });
  });

  function permanentlyRemoveUserFromDb(db: WhatsAppDatabase, targetUser: StoredUser) {
    const targetEmail = targetUser.email;
    const removedChatIds = new Set<string>();

    db.users = db.users.filter((u) => u.id !== targetUser.id);
    db.persistentSessions = db.persistentSessions.filter(
      (s) => s.userId !== targetUser.id && s.email !== targetEmail
    );
    db.statuses = db.statuses.filter((st) => st.ownerEmail !== targetEmail);
    db.lockResetRequests = db.lockResetRequests.filter((r) => r.userEmail !== targetEmail);

    db.chats = db.chats.filter((c) => {
      if (c.type === "direct" && c.participantEmails.includes(targetEmail)) {
        removedChatIds.add(c.id);
        return false;
      }
      if (c.type === "group") {
        c.participantEmails = c.participantEmails.filter((em) => em !== targetEmail);
      }
      return true;
    });
    if (removedChatIds.size > 0) {
      db.messages = db.messages.filter((m) => !removedChatIds.has(m.chatId));
    }

    const sockets = onlineSocketsByEmail.get(targetEmail);
    if (sockets) {
      for (const ws of sockets) {
        try {
          ws.close(4003, "Account deleted");
        } catch {
          // ignore
        }
      }
      onlineSocketsByEmail.delete(targetEmail);
    }
  }

  app.post("/api/account/leave", requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const target = db.users.find((u) => u.id === req.user!.id);
    if (!target) {
      clearSessionCookie(req, res);
      return res.status(404).json({ error: "Account not found." });
    }
    if (target.role === "admin" || target.email === ADMIN_EMAIL) {
      return res.status(400).json({ error: "Primary Admin account cannot leave the workspace." });
    }

    const now = new Date().toISOString();
    target.status = "left";
    target.leftAt = now;
    ensurePersonalInviteForUser(db, target);

    // Clear active device/browser sessions without deleting ANY profile data, invite code, or chats/messages!
    db.persistentSessions = db.persistentSessions.filter(
      (s) => s.userId !== target.id && s.email !== target.email
    );
    writeDb(db);
    clearSessionCookie(req, res);

    const sockets = onlineSocketsByEmail.get(target.email);
    if (sockets) {
      for (const ws of sockets) {
        try {
          ws.close(4002, "User left app");
        } catch {
          // ignore
        }
      }
      onlineSocketsByEmail.delete(target.email);
    }

    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, {
        type: "contacts:update",
        contacts: buildContactsSnapshot(db, u.email, u.role),
      });
    }
    sendToEmail(ADMIN_EMAIL, {
      type: "admin:user_login",
      notice: `${target.name} (${target.phone || target.email}) left the app — profile, invite code & chats kept safely saved.`,
    });
    return res.json({
      ok: true,
      left: true,
      personalInviteCode: target.personalInviteCode,
    });
  });

  app.delete("/api/account", requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const target = db.users.find((u) => u.id === req.user!.id);
    if (!target) {
      clearSessionCookie(req, res);
      return res.status(404).json({ error: "Account not found." });
    }
    if (target.role === "admin" || target.email === ADMIN_EMAIL) {
      return res.status(400).json({ error: "Primary Admin account cannot be permanently deleted." });
    }

    permanentlyRemoveUserFromDb(db, target);
    writeDb(db);
    clearSessionCookie(req, res);

    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, {
        type: "contacts:update",
        contacts: buildContactsSnapshot(db, u.email, u.role),
      });
    }
    sendToEmail(ADMIN_EMAIL, {
      type: "admin:user_login",
      notice: `${target.name} (${target.phone || target.email}) permanently deleted their account.`,
    });
    return res.json({ ok: true });
  });

  app.post("/api/account/delete-pending", (req, res) => {
    if (!isSameOriginMutation(req)) {
      return res.status(403).json({ error: "Invalid request origin." });
    }
    const db = readDb();
    let user: StoredUser | undefined;

    for (const rawCookie of extractIncomingSessionCookies(req)) {
      const found = findSessionByCookieToken(db, rawCookie);
      if (found.user) {
        user = found.user;
        break;
      }
    }
    if (!user && typeof req.body?.deviceToken === "string") {
      const rawDev = req.body.deviceToken.trim();
      if (rawDev.startsWith("sm_dev_")) {
        const targetHash = hashOpaqueSessionToken(rawDev);
        const sess = db.persistentSessions.find(
          (s) => s.deviceRememberHash === targetHash && new Date(s.expiresAt).getTime() > Date.now()
        );
        if (sess) {
          user = db.users.find((u) => u.id === sess.userId && u.email === sess.email);
        }
      }
    }

    if (!user) {
      clearSessionCookie(req, res);
      return res.status(401).json({ error: "No active account session found." });
    }
    if (user.role === "admin" || user.email === ADMIN_EMAIL) {
      return res.status(400).json({ error: "Admin account cannot be deleted." });
    }

    permanentlyRemoveUserFromDb(db, user);
    writeDb(db);
    clearSessionCookie(req, res);

    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, {
        type: "contacts:update",
        contacts: buildContactsSnapshot(db, u.email, u.role),
      });
    }
    return res.json({ ok: true });
  });

  app.get("/api/auth/me", requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: sanitizeUser(req.user!) });
  });

  // ---------- Database Backup, Restore & Rehydrate System ----------
  app.get("/api/admin/database/backup", requireAuth, requireAdmin, (_req, res) => {
    const db = readDb();
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="sm-automations-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.setHeader("Content-Type", "application/json");
    res.send(JSON.stringify(db, null, 2));
  });

  app.post("/api/admin/database/restore", requireAuth, requireAdmin, (req, res) => {
    const incoming = req.body?.database || req.body;
    if (!incoming || typeof incoming !== "object") {
      return res.status(400).json({ error: "Invalid backup JSON provided." });
    }
    const db = readDb();
    let restoredUsers = 0;
    if (Array.isArray(incoming.users)) {
      restoredUsers = incoming.users.length;
      mergeDbUsers(db.users, incoming.users);
    }
    if (Array.isArray(incoming.invites)) {
      for (const inv of incoming.invites) {
        if (!inv?.code) continue;
        const idx = db.invites.findIndex((i) => i.code === inv.code);
        if (idx < 0) {
          db.invites.push(inv);
        } else if (Array.isArray(inv.usedByEmails)) {
          const merged = new Set([...(db.invites[idx].usedByEmails || []), ...inv.usedByEmails]);
          db.invites[idx].usedByEmails = Array.from(merged);
        }
      }
    }
    if (Array.isArray(incoming.chats)) {
      for (const c of incoming.chats) {
        if (!c?.id) continue;
        if (!db.chats.some((existing) => existing.id === c.id)) {
          db.chats.push(c);
        }
      }
    }
    if (Array.isArray(incoming.messages)) {
      const existingIds = new Set(db.messages.map((m) => m.id));
      for (const m of incoming.messages) {
        if (m?.id && !existingIds.has(m.id)) {
          db.messages.push(m);
          existingIds.add(m.id);
        }
      }
      db.messages.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
    if (Array.isArray(incoming.statuses)) {
      for (const st of incoming.statuses) {
        if (st?.id && !db.statuses.some((existing) => existing.id === st.id)) {
          db.statuses.push(st);
        }
      }
    }
    if (Array.isArray(incoming.niches)) {
      for (const n of incoming.niches) {
        if (n?.id && !db.niches.some((existing) => existing.id === n.id)) {
          db.niches.push(n);
        }
      }
    }
    if (Array.isArray(incoming.appUpdates)) {
      for (const u of incoming.appUpdates) {
        if (u?.id && !db.appUpdates.some((existing) => existing.id === u.id)) {
          db.appUpdates.push(u);
        }
      }
    }
    if (Array.isArray(incoming.lockResetRequests)) {
      for (const r of incoming.lockResetRequests) {
        if (r?.id && !db.lockResetRequests.some((existing) => existing.id === r.id)) {
          db.lockResetRequests.push(r);
        }
      }
    }
    if (Array.isArray(incoming.persistentSessions)) {
      for (const s of incoming.persistentSessions) {
        if (s?.id && !db.persistentSessions.some((existing) => existing.id === s.id)) {
          db.persistentSessions.push(s);
        }
      }
    }
    if (Array.isArray(incoming.creatorAccounts)) {
      if (!db.creatorAccounts) db.creatorAccounts = [];
      for (const acc of incoming.creatorAccounts) {
        if (acc?.id && !db.creatorAccounts.some((existing) => existing.id === acc.id)) {
          db.creatorAccounts.push(acc);
        }
      }
    }
    if (incoming.aiChats && typeof incoming.aiChats === "object") {
      if (!db.aiChats) db.aiChats = {};
      for (const [key, list] of Object.entries(incoming.aiChats)) {
        if (!Array.isArray(list)) continue;
        const current = db.aiChats[key] || [];
        const ids = new Set(current.map((m) => m.id));
        for (const item of list) {
          if (item?.id && !ids.has(item.id)) {
            current.push(item);
            ids.add(item.id);
          }
        }
        db.aiChats[key] = current.slice(-150);
      }
    }
    if (incoming.settings && typeof incoming.settings === "object") {
      const s = incoming.settings as Partial<PlatformSettings>;
      if (typeof s.appName === "string" && s.appName.trim()) db.settings.appName = s.appName.trim();
      if (typeof s.appTagline === "string" && s.appTagline.trim()) db.settings.appTagline = s.appTagline.trim();
      if (typeof s.bannerMessage === "string") db.settings.bannerMessage = s.bannerMessage;
      if (typeof s.themeId === "string" && Object.prototype.hasOwnProperty.call(THEME_PRIMARY_HEX_MAP, s.themeId)) {
        db.settings.themeId = s.themeId;
      }
      if (typeof s.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(s.accentColor)) {
        db.settings.accentColor = s.accentColor;
      }
      if (typeof s.publicSignupEnabled === "boolean") db.settings.publicSignupEnabled = s.publicSignupEnabled;
      if (typeof s.requireAdminApproval === "boolean") db.settings.requireAdminApproval = s.requireAdminApproval;
      if (typeof s.allowMemberToMemberChat === "boolean") db.settings.allowMemberToMemberChat = s.allowMemberToMemberChat;
      if (typeof s.aiAutoReplyWhenOffline === "boolean") db.settings.aiAutoReplyWhenOffline = s.aiAutoReplyWhenOffline;
      if (typeof s.masterRecoveryCode === "string" && s.masterRecoveryCode.trim()) {
        db.settings.masterRecoveryCode = s.masterRecoveryCode.trim();
      }
      if (typeof s.masterInviteCode === "string" && s.masterInviteCode.trim()) {
        db.settings.masterInviteCode = s.masterInviteCode.trim();
      }
    }

    ensureTeamCommunityChat(db);
    writeDb(db);

    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, buildSyncPayloadForUser(db, u.email));
    }

    return res.json({
      ok: true,
      message: `Database successfully restored! Total users: ${db.users.length}`,
      totalUsers: db.users.length,
      totalChats: db.chats.length,
      totalMessages: db.messages.length,
      restoredUsers,
    });
  });

  app.post("/api/system/rehydrate", (req, res) => {
    const { userVault, deviceToken } = req.body ?? {};
    if (!Array.isArray(userVault) || userVault.length === 0) {
      return res.json({ ok: true, restored: 0 });
    }
    const db = readDb();
    let restored = 0;
    let changed = false;
    let lastMatchedUser: StoredUser | undefined;

    for (const item of userVault) {
      if (!item || (!item.email && !item.phone)) continue;
      const existing = db.users.find(
        (u) =>
          (item.id && u.id === item.id) ||
          (item.email && u.email === item.email) ||
          (item.phone && u.phone && phoneMatches(u.phone, item.phone))
      );
      if (!existing && item.name) {
        const fallbackHandle = item.email || `phone_${phoneDigitsComparable(item.phone)}@phone.local`;
        const isPrimaryAdmin = fallbackHandle.toLowerCase() === ADMIN_EMAIL;
        const restoredUser: StoredUser = {
          id: item.id || `usr_${crypto.randomBytes(6).toString("hex")}`,
          email: fallbackHandle,
          phone: item.phone,
          username: resolveUserUsername(item),
          name: item.name,
          role: isPrimaryAdmin ? "admin" : "member",
          passwordHash: item.passwordHash || hashPassword("123456").hash,
          salt: item.salt || hashPassword("123456").salt,
          status:
            item.status === "suspended"
              ? "suspended"
              : item.status === "pending"
              ? "pending"
              : item.status === "left"
              ? "left"
              : "active",
          personalInviteCode: item.personalInviteCode,
          joinedInviteCode: item.joinedInviteCode,
          leftAt: item.leftAt,
          createdAt: item.createdAt || new Date().toISOString(),
          about: item.about,
          avatarColor: item.avatarColor || pickAvatarColor(fallbackHandle),
        };
        ensurePersonalInviteForUser(db, restoredUser);
        db.users.push(restoredUser);
        lastMatchedUser = restoredUser;
        restored++;
        changed = true;
      } else if (existing) {
        lastMatchedUser = existing;
      }
    }

    if (
      lastMatchedUser &&
      typeof deviceToken === "string" &&
      deviceToken.trim().startsWith("sm_dev_")
    ) {
      const devHash = hashOpaqueSessionToken(deviceToken.trim());
      const hasSession = db.persistentSessions.some(
        (s) => s.userId === lastMatchedUser!.id && s.deviceRememberHash === devHash
      );
      if (!hasSession) {
        const nowIso = new Date().toISOString();
        const cookieToken = `sm_sess_${crypto.randomBytes(32).toString("hex")}`;
        const bearerToken = `sm_api_${crypto.randomBytes(32).toString("hex")}`;
        db.persistentSessions.unshift({
          id: `ps_${crypto.randomBytes(8).toString("hex")}`,
          cookieHash: hashOpaqueSessionToken(cookieToken),
          bearerHash: hashOpaqueSessionToken(bearerToken),
          deviceRememberHash: devHash,
          userId: lastMatchedUser.id,
          email: lastMatchedUser.email,
          createdAt: nowIso,
          lastUsedAt: nowIso,
          expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
        });
        changed = true;
      }
    }

    if (changed) {
      ensureTeamCommunityChat(db);
      writeDb(db);
    }
    return res.json({ ok: true, restored, totalUsers: db.users.length });
  });

  // ---------- Profile, DP/Banner & Privacy Route ----------
  app.patch("/api/profile", requireAuth, (req: AuthedRequest, res) => {
    const { name, username, about, phone, age, gender, avatarColor, dpUrl, bannerUrl, privacy } = req.body ?? {};
    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user) return res.status(404).json({ error: "User not found." });

    if (typeof username === "string") {
      const candidate = cleanUsername(username);
      if (candidate.length >= 3) {
        const duplicate = db.users.find(
          (u) => u.email !== user.email && resolveUserUsername(u) === candidate
        );
        if (duplicate) {
          return res.status(409).json({ error: "This username is already taken. Please choose another." });
        }
        user.username = candidate;
      }
    }

    if (typeof name === "string" && name.trim()) {
      user.name = name.trim().slice(0, 60);
    }
    if (age !== undefined) {
      if (age === null || String(age).trim() === "") {
        user.age = undefined;
      } else {
        const parsedAge = Number.parseInt(String(age).trim(), 10);
        if (!Number.isFinite(parsedAge) || parsedAge < 10 || parsedAge > 120) {
          return res.status(400).json({ error: "Please enter a valid age (10–120)." });
        }
        user.age = parsedAge;
      }
    }
    if (gender !== undefined) {
      if (gender === null || gender === "") {
        user.gender = undefined;
      } else if (gender === "male" || gender === "female" || gender === "other") {
        user.gender = gender;
      } else {
        return res.status(400).json({ error: "Gender must be male, female, or other." });
      }
    }
    if (typeof about === "string") {
      user.about = about.trim().slice(0, 140) || `Hey there! I am using ${db.settings.appName}.`;
    }
    if (typeof phone === "string") {
      const trimmedPhone = phone.trim();
      if (!trimmedPhone) {
        if (user.email.endsWith("@phone.local")) {
          return res.status(400).json({ error: "Phone number cannot be removed from a phone-only account." });
        }
        user.phone = undefined;
      } else {
        const normalizedPhone = normalizePhoneNumber(trimmedPhone);
        if (!normalizedPhone) {
          return res.status(400).json({ error: "Enter a valid phone number (7-15 digits)." });
        }
        const duplicate = db.users.find(
          (u) => u.email !== user.email && u.phone && phoneMatches(u.phone, normalizedPhone)
        );
        if (duplicate) {
          return res.status(409).json({ error: "This phone number is already used by another account." });
        }
        user.phone = normalizedPhone;
      }
    }
    if (typeof avatarColor === "string" && /^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
      user.avatarColor = avatarColor;
    }
    if (dpUrl === null || dpUrl === "") {
      user.dpUrl = undefined;
    } else if (typeof dpUrl === "string" && dpUrl.startsWith("/api/chat-media/")) {
      user.dpUrl = dpUrl;
    }
    if (bannerUrl === null || bannerUrl === "") {
      user.bannerUrl = undefined;
    } else if (typeof bannerUrl === "string" && bannerUrl.startsWith("/api/chat-media/")) {
      user.bannerUrl = bannerUrl;
    }
    if (privacy && typeof privacy === "object") {
      const currentPriv = normalizePrivacy(user.privacy);
      user.privacy = {
        lastSeenVisibility:
          privacy.lastSeenVisibility === "nobody"
            ? "nobody"
            : privacy.lastSeenVisibility === "everyone"
            ? "everyone"
            : currentPriv.lastSeenVisibility,
        profilePhotoVisibility:
          privacy.profilePhotoVisibility === "nobody"
            ? "nobody"
            : privacy.profilePhotoVisibility === "everyone"
            ? "everyone"
            : currentPriv.profilePhotoVisibility,
        readReceipts:
          typeof privacy.readReceipts === "boolean"
            ? privacy.readReceipts
            : currentPriv.readReceipts,
      };
    }

    writeDb(db);

    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, {
        type: "contacts:update",
        contacts: buildContactsSnapshot(db, u.email, u.role),
      });
    }
    broadcastPresenceToAll();

    res.json({ user: sanitizeUser(user) });
  });

  // ---------- Chat Lock & Admin Approval Recovery Routes ----------
  app.post("/api/chat-lock/set-pin", requireAuth, (req: AuthedRequest, res) => {
    const { currentPin, newPin } = req.body ?? {};
    if (typeof newPin !== "string" || newPin.trim().length < 4 || newPin.trim().length > 32) {
      return res.status(400).json({ error: "Chat lock password must be 4 to 32 characters." });
    }

    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user) return res.status(404).json({ error: "User not found." });

    if (user.chatLockHash && user.chatLockSalt) {
      if (
        typeof currentPin !== "string" ||
        !verifyPassword(currentPin, user.chatLockHash, user.chatLockSalt)
      ) {
        return res.status(401).json({ error: "Current chat lock password is incorrect." });
      }
    }

    const { hash, salt } = hashPassword(newPin.trim());
    user.chatLockHash = hash;
    user.chatLockSalt = salt;
    writeDb(db);
    return res.json({ user: sanitizeUser(user) });
  });

  app.post("/api/chat-lock/toggle-chat", requireAuth, (req: AuthedRequest, res) => {
    const { chatId, pin } = req.body ?? {};
    const cleanChatId = String(chatId || "");
    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    const chat = db.chats.find(
      (c) => c.id === cleanChatId && c.participantEmails.includes(req.user!.email)
    );
    if (!user || !chat) return res.status(404).json({ error: "Chat not found." });

    const locked = Array.isArray(user.lockedChatIds) ? [...user.lockedChatIds] : [];
    const isCurrentlyLocked = locked.includes(cleanChatId);

    if (!user.chatLockHash || !user.chatLockSalt) {
      if (typeof pin !== "string" || pin.trim().length < 4) {
        return res.status(400).json({
          error: "Set a 4+ character chat lock password first.",
        });
      }
      const { hash, salt } = hashPassword(pin.trim());
      user.chatLockHash = hash;
      user.chatLockSalt = salt;
    } else if (isCurrentlyLocked) {
      if (typeof pin !== "string" || !verifyPassword(pin, user.chatLockHash, user.chatLockSalt)) {
        return res.status(401).json({ error: "Incorrect chat lock password." });
      }
    }

    if (isCurrentlyLocked) {
      user.lockedChatIds = locked.filter((id) => id !== cleanChatId);
    } else {
      user.lockedChatIds = Array.from(new Set([...locked, cleanChatId]));
    }
    writeDb(db);
    return res.json({ user: sanitizeUser(user), locked: !isCurrentlyLocked });
  });

  app.post("/api/chat-lock/unlock", requireAuth, (req: AuthedRequest, res) => {
    const { pin } = req.body ?? {};
    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user || !user.chatLockHash || !user.chatLockSalt) {
      return res.status(400).json({ error: "No chat lock password is set." });
    }
    if (typeof pin !== "string" || !verifyPassword(pin, user.chatLockHash, user.chatLockSalt)) {
      return res.status(401).json({ error: "Wrong chat lock password." });
    }
    return res.json({ unlocked: true });
  });

  app.post("/api/chat-lock/forgot", requireAuth, (req: AuthedRequest, res) => {
    const { note = "" } = req.body ?? {};
    const db = readDb();
    const me = req.user!;

    const existingPending = db.lockResetRequests.find(
      (r) =>
        r.userEmail === me.email &&
        r.status === "pending" &&
        (r.scope || "chat_lock") === "chat_lock"
    );
    if (existingPending) {
      return res.json({
        request: sanitizeLockRequest(existingPending),
        message: `Your access request is already waiting for Admin (${ADMIN_EMAIL}).`,
      });
    }

    const reqRecord: StoredLockResetRequest = {
      id: `lreq_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      userEmail: me.email,
      userName: me.name,
      scope: "chat_lock",
      note: String(note || "").trim().slice(0, 200),
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    db.lockResetRequests.unshift(reqRecord);
    db.lockResetRequests = db.lockResetRequests.slice(0, 100);
    writeDb(db);

    sendToEmail(ADMIN_EMAIL, {
      type: "lock_reset:requested",
      request: sanitizeLockRequest(reqRecord),
    });

    return res.status(201).json({
      request: sanitizeLockRequest(reqRecord),
      message: `Access request sent to Admin (${ADMIN_EMAIL}). Once approved, enter the Admin recovery code to unlock.`,
    });
  });

  app.post("/api/chat-lock/reset-with-code", requireAuth, (req: AuthedRequest, res) => {
    const { recoveryCode, newPin } = req.body ?? {};
    const cleanCode = String(recoveryCode || "").trim();
    if (!cleanCode) {
      return res.status(400).json({ error: "Enter the Admin recovery code." });
    }
    if (typeof newPin !== "string" || newPin.trim().length < 4 || newPin.trim().length > 32) {
      return res.status(400).json({ error: "New chat lock password must be 4 to 32 characters." });
    }

    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user) return res.status(404).json({ error: "User not found." });

    const approvedReq = db.lockResetRequests.find(
      (r) =>
        r.userEmail === user.email &&
        r.status === "approved" &&
        (r.scope || "chat_lock") === "chat_lock" &&
        r.recoveryCodeHash &&
        r.recoveryCodeSalt
    );

    const masterCode = getEffectiveMasterRecoveryCode(db);
    const matchesMasterForAdmin =
      user.role === "admin" && verifyConstantTimeString(cleanCode, masterCode);

    if (!matchesMasterForAdmin) {
      if (!approvedReq || !approvedReq.recoveryCodeHash || !approvedReq.recoveryCodeSalt) {
        return res.status(403).json({
          error: "No approved Admin recovery request found. Request access from the Admin first.",
        });
      }
      if (
        approvedReq.recoveryExpiresAt &&
        new Date(approvedReq.recoveryExpiresAt).getTime() < Date.now()
      ) {
        return res.status(403).json({ error: "Recovery code expired. Request a new code from Admin." });
      }
      if (!verifyPassword(cleanCode, approvedReq.recoveryCodeHash, approvedReq.recoveryCodeSalt)) {
        return res.status(401).json({ error: "Invalid Admin recovery code." });
      }
    }

    const { hash, salt } = hashPassword(newPin.trim());
    user.chatLockHash = hash;
    user.chatLockSalt = salt;
    if (approvedReq) {
      approvedReq.status = "used";
      approvedReq.recoveryCodeHash = undefined;
      approvedReq.recoveryCodeSalt = undefined;
    }
    writeDb(db);

    if (approvedReq) {
      sendToEmail(ADMIN_EMAIL, {
        type: "lock_reset:updated",
        request: sanitizeLockRequest(approvedReq),
      });
    }

    return res.json({ unlocked: true, user: sanitizeUser(user) });
  });

  // ---------- App Lock Routes ----------
  app.post("/api/app-lock/configure", requireAuth, (req: AuthedRequest, res) => {
    const { enabled, currentPin, newPin, timeoutMinutes } = req.body ?? {};
    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user) return res.status(404).json({ error: "User not found." });

    const hasExistingPin = Boolean(user.appLockHash && user.appLockSalt);

    // Changing PIN or disabling App Lock when an existing PIN is set requires verifying currentPin
    if (hasExistingPin && (enabled === false || typeof newPin === "string")) {
      if (
        typeof currentPin !== "string" ||
        !verifyPassword(currentPin, user.appLockHash!, user.appLockSalt!)
      ) {
        return res.status(401).json({ error: "Current App Lock password is incorrect." });
      }
    }

    if (typeof newPin === "string" && newPin.trim()) {
      if (newPin.trim().length < 4 || newPin.trim().length > 32) {
        return res.status(400).json({ error: "App Lock password must be 4 to 32 characters." });
      }
      const { hash, salt } = hashPassword(newPin.trim());
      user.appLockHash = hash;
      user.appLockSalt = salt;
    }

    if (enabled === true) {
      if (!user.appLockHash || !user.appLockSalt) {
        return res.status(400).json({ error: "Set an App Lock password (4+ characters) first." });
      }
      user.appLockEnabled = true;
    } else if (enabled === false) {
      user.appLockEnabled = false;
    }

    if (
      timeoutMinutes === 0 ||
      timeoutMinutes === 1 ||
      timeoutMinutes === 5 ||
      timeoutMinutes === 15
    ) {
      user.appLockTimeoutMinutes = timeoutMinutes;
    }

    writeDb(db);
    return res.json({ user: sanitizeUser(user) });
  });

  app.post("/api/app-lock/unlock", requireAuth, (req: AuthedRequest, res) => {
    const { pin } = req.body ?? {};
    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user || !user.appLockHash || !user.appLockSalt) {
      return res.status(400).json({ error: "App Lock password is not set." });
    }
    if (typeof pin !== "string" || !verifyPassword(pin, user.appLockHash, user.appLockSalt)) {
      return res.status(401).json({ error: "Wrong App Lock password." });
    }
    return res.json({ unlocked: true });
  });

  app.post("/api/app-lock/forgot", requireAuth, (req: AuthedRequest, res) => {
    const { note = "" } = req.body ?? {};
    const db = readDb();
    const me = req.user!;

    const existingPending = db.lockResetRequests.find(
      (r) =>
        r.userEmail === me.email &&
        r.status === "pending" &&
        r.scope === "app_lock"
    );
    if (existingPending) {
      return res.json({
        request: sanitizeLockRequest(existingPending),
        message: `Your App Lock request is already waiting for Admin (${ADMIN_EMAIL}).`,
      });
    }

    const reqRecord: StoredLockResetRequest = {
      id: `lreq_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      userEmail: me.email,
      userName: me.name,
      scope: "app_lock",
      note: String(note || "Forgot App Lock password").trim().slice(0, 200),
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    db.lockResetRequests.unshift(reqRecord);
    db.lockResetRequests = db.lockResetRequests.slice(0, 100);
    writeDb(db);

    sendToEmail(ADMIN_EMAIL, {
      type: "lock_reset:requested",
      request: sanitizeLockRequest(reqRecord),
    });

    return res.status(201).json({
      request: sanitizeLockRequest(reqRecord),
      message: `App Lock access request sent to Admin (${ADMIN_EMAIL}). Enter the Admin recovery code once approved.`,
    });
  });

  app.post("/api/app-lock/reset-with-code", requireAuth, (req: AuthedRequest, res) => {
    const { recoveryCode, newPin } = req.body ?? {};
    const cleanCode = String(recoveryCode || "").trim();
    if (!cleanCode) {
      return res.status(400).json({ error: "Enter the Admin recovery code." });
    }
    if (typeof newPin !== "string" || newPin.trim().length < 4 || newPin.trim().length > 32) {
      return res.status(400).json({ error: "New App Lock password must be 4 to 32 characters." });
    }

    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user) return res.status(404).json({ error: "User not found." });

    const approvedReq = db.lockResetRequests.find(
      (r) =>
        r.userEmail === user.email &&
        r.status === "approved" &&
        r.scope === "app_lock" &&
        r.recoveryCodeHash &&
        r.recoveryCodeSalt
    );

    const masterCode = getEffectiveMasterRecoveryCode(db);
    const matchesMasterForAdmin =
      user.role === "admin" && verifyConstantTimeString(cleanCode, masterCode);

    if (!matchesMasterForAdmin) {
      if (!approvedReq || !approvedReq.recoveryCodeHash || !approvedReq.recoveryCodeSalt) {
        return res.status(403).json({
          error: "No approved App Lock recovery request found. Request access from the Admin first.",
        });
      }
      if (
        approvedReq.recoveryExpiresAt &&
        new Date(approvedReq.recoveryExpiresAt).getTime() < Date.now()
      ) {
        return res.status(403).json({ error: "Recovery code expired. Request a new code from Admin." });
      }
      if (!verifyPassword(cleanCode, approvedReq.recoveryCodeHash, approvedReq.recoveryCodeSalt)) {
        return res.status(401).json({ error: "Invalid Admin recovery code." });
      }
    }

    const { hash, salt } = hashPassword(newPin.trim());
    user.appLockHash = hash;
    user.appLockSalt = salt;
    user.appLockEnabled = true;
    if (approvedReq) {
      approvedReq.status = "used";
      approvedReq.recoveryCodeHash = undefined;
      approvedReq.recoveryCodeSalt = undefined;
    }
    writeDb(db);

    if (approvedReq) {
      sendToEmail(ADMIN_EMAIL, {
        type: "lock_reset:updated",
        request: sanitizeLockRequest(approvedReq),
      });
    }

    return res.json({ unlocked: true, user: sanitizeUser(user) });
  });

  // ---------- Admin, Customization, Versioning, Analytics & Lock Approvals ----------
  app.get("/api/admin/overview", requireAuth, requireAdmin, async (req, res) => {
    const db = readDb();
    let changed = ensureMasterInvite(db).changed;
    const urlInfo = await resolveAppUrlStatus(req);
    const cleanBase = urlInfo.inviteBaseUrl.replace(/\/+$/, "");
    const archive = buildJoinedUsersArchive(db, cleanBase);
    if (archive.changed) changed = true;
    if (changed) writeDb(db);

    const members = db.users.filter((u) => u.role !== "admin");
    const analyticsSummary = {
      totalUsers: members.length,
      activeUsers: members.filter((u) => u.status === "active" && !isUserAccessExpired(u)).length,
      pendingUsers: members.filter((u) => u.status === "pending").length,
      suspendedUsers: members.filter((u) => u.status === "suspended").length,
      expiredUsers: members.filter((u) => u.status === "active" && isUserAccessExpired(u)).length,
      onlineCount: members.filter((u) => isUserOnline(u.email)).length,
      totalMessages: db.users.reduce((acc, u) => acc + (u.analytics?.messagesSent || 0), 0),
      totalActiveMinutes: db.users.reduce((acc, u) => acc + (u.analytics?.activeMinutes || 0), 0),
      totalAiQuestions: db.users.reduce((acc, u) => acc + (u.analytics?.aiQuestionsAsked || 0), 0),
      totalStatuses: db.users.reduce((acc, u) => acc + (u.analytics?.statusesPosted || 0), 0),
    };

    const masterInvite = ensureMasterInvite(db).invite;
    res.json({
      users: db.users.map(sanitizeUser),
      joinedUsers: archive.joinedUsers,
      invites: db.invites,
      masterInviteUrl: buildBrandedInviteUrl(cleanBase, masterInvite.code, db.settings.appName),
      settings: sanitizePublicPlatformConfig(db.settings),
      masterRecoveryCode: getEffectiveMasterRecoveryCode(db),
      appUpdates: db.appUpdates,
      niches: db.niches,
      analyticsSummary,
      lockResetRequests: db.lockResetRequests.map(sanitizeLockRequest),
      pendingUserAiInquiries: db.pendingUserAiInquiries || [],
      sharedAppUrl: urlInfo.inviteBaseUrl,
      sharedUrlActive: urlInfo.sharedUrlActive,
      unpublishedSharedUrl: urlInfo.unpublishedSharedUrl,
    });
  });

  app.get("/api/admin/user-ai-inquiries", requireAuth, requireAdmin, (req, res) => {
    const db = readDb();
    res.json({ inquiries: db.pendingUserAiInquiries || [] });
  });

  app.delete("/api/admin/user-ai-inquiries", requireAuth, requireAdmin, (req, res) => {
    const db = readDb();
    db.pendingUserAiInquiries = [];
    writeDb(db);
    res.json({ ok: true, inquiries: [] });
  });

  app.delete("/api/admin/user-ai-inquiries/:id", requireAuth, requireAdmin, (req, res) => {
    const targetId = String(req.params.id || "").trim();
    const db = readDb();
    const current = Array.isArray(db.pendingUserAiInquiries) ? db.pendingUserAiInquiries : [];
    db.pendingUserAiInquiries = current.filter((inq) => inq.id !== targetId);
    writeDb(db);
    res.json({ ok: true, inquiries: db.pendingUserAiInquiries });
  });

  app.patch("/api/admin/settings", requireAuth, requireAdmin, (req, res) => {
    const {
      publicSignupEnabled,
      requireAdminApproval,
      allowMemberToMemberChat,
      aiAutoReplyWhenOffline,
      appName,
      appTagline,
      appVersion,
      themeId,
      fontId,
      animationThemeId,
      wallpaperId,
      accentColor,
      welcomeMessage,
      bannerMessage,
      appBannerUrl,
      masterRecoveryCode,
      forceUpdateRequired,
      customFeatureBanner,
    } = req.body ?? {};
    const db = readDb();
    const prevPrivacyMode = db.settings.allowMemberToMemberChat;

    if (typeof publicSignupEnabled === "boolean") {
      db.settings.publicSignupEnabled = publicSignupEnabled;
    }
    if (typeof requireAdminApproval === "boolean") {
      db.settings.requireAdminApproval = requireAdminApproval;
    }
    if (typeof allowMemberToMemberChat === "boolean") {
      db.settings.allowMemberToMemberChat = allowMemberToMemberChat;
    }
    if (typeof aiAutoReplyWhenOffline === "boolean") {
      db.settings.aiAutoReplyWhenOffline = aiAutoReplyWhenOffline;
    }
    if (typeof appName === "string" && appName.trim()) {
      db.settings.appName = appName.trim().slice(0, 48);
    }
    if (typeof appTagline === "string") {
      db.settings.appTagline = appTagline.trim().slice(0, 140);
    }
    if (typeof appVersion === "string" && appVersion.trim()) {
      db.settings.appVersion = appVersion.trim().slice(0, 16);
    }
    if (
      typeof themeId === "string" &&
      Object.prototype.hasOwnProperty.call(THEME_PRIMARY_HEX_MAP, themeId)
    ) {
      db.settings.themeId = themeId;
      if (typeof accentColor !== "string" || !/^#[0-9a-fA-F]{6}$/.test(accentColor)) {
        db.settings.accentColor = THEME_PRIMARY_HEX_MAP[themeId];
      }
    }
    if (typeof fontId === "string" && fontId.trim()) {
      db.settings.fontId = fontId.trim().slice(0, 40);
    }
    if (typeof animationThemeId === "string" && animationThemeId.trim()) {
      db.settings.animationThemeId = animationThemeId.trim().slice(0, 40);
    }
    if (typeof wallpaperId === "string" && wallpaperId.trim()) {
      db.settings.wallpaperId = wallpaperId.trim().slice(0, 50);
    }
    if (typeof accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(accentColor)) {
      db.settings.accentColor = accentColor;
    }
    if (typeof welcomeMessage === "string") {
      db.settings.welcomeMessage = welcomeMessage.trim().slice(0, 200) || "Welcome to the app made by Asad Kharal";
    }
    if (typeof bannerMessage === "string") {
      db.settings.bannerMessage = bannerMessage.trim().slice(0, 240);
    }
    if (typeof forceUpdateRequired === "boolean") {
      db.settings.forceUpdateRequired = forceUpdateRequired;
    }
    if (customFeatureBanner === null) {
      db.settings.customFeatureBanner = null;
    } else if (customFeatureBanner && typeof customFeatureBanner === "object") {
      const t = String((customFeatureBanner as { title?: string }).title || "").trim().slice(0, 90);
      const b = String((customFeatureBanner as { body?: string }).body || "").trim().slice(0, 320);
      const badge = String((customFeatureBanner as { badge?: string }).badge || "").trim().slice(0, 32);
      if (t && b) {
        db.settings.customFeatureBanner = { title: t, body: b, ...(badge ? { badge } : {}) };
      }
    }
    if (appBannerUrl === null || appBannerUrl === "") {
      db.settings.appBannerUrl = undefined;
    } else if (typeof appBannerUrl === "string" && appBannerUrl.startsWith("/api/chat-media/")) {
      db.settings.appBannerUrl = appBannerUrl;
    }
    if (typeof masterRecoveryCode === "string" && masterRecoveryCode.trim()) {
      const cleanMaster = masterRecoveryCode.trim();
      if (cleanMaster.length < 4 || cleanMaster.length > 32) {
        return res.status(400).json({ error: "Recovery code must be 4 to 32 characters." });
      }
      db.settings.masterRecoveryCode = cleanMaster;
    }
    writeDb(db);

    const publicSettings = sanitizePublicPlatformConfig(db.settings);
    broadcastToEmails(
      db.users.map((u) => u.email),
      { type: "platform:config", platformConfig: publicSettings }
    );

    if (prevPrivacyMode !== db.settings.allowMemberToMemberChat) {
      for (const u of db.users.filter((item) => item.status === "active")) {
        sendToEmail(u.email, buildSyncPayloadForUser(db, u.email));
      }
    }

    res.json({
      settings: publicSettings,
      masterRecoveryCode: getEffectiveMasterRecoveryCode(db),
    });
  });

  app.post("/api/admin/release-version", requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const { version, title, notes, forceUpdate = false } = req.body ?? {};
    const db = readDb();
    const nextVersion =
      typeof version === "string" && version.trim()
        ? version.trim().slice(0, 16)
        : bumpAppVersionString(db.settings.appVersion);
    const cleanTitle =
      String(title || "").trim().slice(0, 90) ||
      `${db.settings.appName} v${nextVersion} Update`;
    const cleanBody =
      String(notes || "").trim().slice(0, 1200) ||
      `New update v${nextVersion} is live. Tap "Update App Now" to get the latest improvements.`;

    const releaseId = `rel_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    db.settings.appVersion = nextVersion;
    db.settings.updateReleaseId = releaseId;
    db.settings.forceUpdateRequired = Boolean(forceUpdate);

    const releasePost: StoredAppUpdate = {
      id: `upd_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      version: nextVersion,
      title: cleanTitle,
      body: cleanBody,
      category: "release",
      createdBy: req.user!.email,
      createdAt: new Date().toISOString(),
    };
    db.appUpdates.unshift(releasePost);
    db.appUpdates = db.appUpdates.slice(0, 40);
    writeDb(db);

    const publicSettings = sanitizePublicPlatformConfig(db.settings);
    const activeEmails = db.users.filter((u) => u.status === "active").map((u) => u.email);
    broadcastToEmails(activeEmails, { type: "platform:config", platformConfig: publicSettings });
    broadcastToEmails(activeEmails, { type: "app_updates:update", appUpdates: db.appUpdates });
    broadcastToEmails(activeEmails, {
      type: "app:update-available",
      appVersion: nextVersion,
      updateReleaseId: releaseId,
      forceUpdateRequired: Boolean(forceUpdate),
      title: cleanTitle,
      body: cleanBody,
    });

    return res.status(201).json({
      settings: publicSettings,
      release: releasePost,
      appUpdates: db.appUpdates,
    });
  });

  app.post("/api/admin/app-updater", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body ?? {};
    const mode = body.mode === "ai" ? "ai" : "apply";

    if (mode === "ai") {
      const idea = String(body.idea || "").trim().slice(0, 2000);
      if (!idea) {
        return res.status(400).json({ error: "Please write what new feature or update you want to apply." });
      }
      try {
        const result = await runAdminAiControlTurn({
          req,
          adminUser: req.user!,
          command: `[IN-APP UPDATER REQUEST] Admin wants this update in the live app right now. Execute all live settings/appearance/feature-banner/welcome-message/niche/release tools needed, and ONLY call generate_ai_studio_prompt if structural TSX code edits are genuinely needed beyond live config: ${idea}`,
        });
        const latestDb = readDb();
        return res.json({
          ok: true,
          reply: result.reply,
          appliedUpdates: result.executedActions,
          builderPrompt: result.builderPrompt,
          videoProject: result.videoProject,
          platformConfig: sanitizePublicPlatformConfig(latestDb.settings),
          appUpdates: latestDb.appUpdates,
        });
      } catch (err) {
        return res.status(503).json({
          error: formatCleanGeminiError(err, "App Updater AI abhi busy hai — dobara try karein."),
        });
      }
    }

    const db = readDb();
    const appliedUpdates: string[] = [];
    if (typeof body.appName === "string" && body.appName.trim()) {
      db.settings.appName = body.appName.trim().slice(0, 48);
      appliedUpdates.push(`App Name -> ${db.settings.appName}`);
    }
    if (typeof body.appTagline === "string") {
      db.settings.appTagline = body.appTagline.trim().slice(0, 140);
      appliedUpdates.push("App Tagline updated");
    }
    if (typeof body.welcomeMessage === "string") {
      db.settings.welcomeMessage = body.welcomeMessage.trim().slice(0, 200) || "Welcome to the app made by Asad Kharal";
      appliedUpdates.push("Welcome greeting updated");
    }
    if (typeof body.bannerMessage === "string") {
      db.settings.bannerMessage = body.bannerMessage.trim().slice(0, 240);
      appliedUpdates.push("Announcement banner updated");
    }
    if (
      typeof body.themeId === "string" &&
      Object.prototype.hasOwnProperty.call(THEME_PRIMARY_HEX_MAP, body.themeId)
    ) {
      db.settings.themeId = body.themeId;
      db.settings.accentColor =
        typeof body.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
          ? body.accentColor
          : THEME_PRIMARY_HEX_MAP[body.themeId];
      appliedUpdates.push(`Theme -> ${body.themeId}`);
    }
    if (typeof body.fontId === "string" && body.fontId.trim()) {
      db.settings.fontId = body.fontId.trim().slice(0, 40);
      appliedUpdates.push(`Font -> ${db.settings.fontId}`);
    }
    if (typeof body.animationThemeId === "string" && body.animationThemeId.trim()) {
      db.settings.animationThemeId = body.animationThemeId.trim().slice(0, 40);
      appliedUpdates.push(`Animation -> ${db.settings.animationThemeId}`);
    }
    if (typeof body.wallpaperId === "string" && body.wallpaperId.trim()) {
      db.settings.wallpaperId = body.wallpaperId.trim().slice(0, 50);
      appliedUpdates.push(`Wallpaper -> ${db.settings.wallpaperId}`);
    }
    if (body.customFeatureBanner === null) {
      db.settings.customFeatureBanner = null;
      appliedUpdates.push("Custom feature card cleared");
    } else if (body.customFeatureBanner && typeof body.customFeatureBanner === "object") {
      const t = String(body.customFeatureBanner.title || "").trim().slice(0, 90);
      const b = String(body.customFeatureBanner.body || "").trim().slice(0, 320);
      const badge = String(body.customFeatureBanner.badge || "").trim().slice(0, 32);
      if (t && b) {
        db.settings.customFeatureBanner = { title: t, body: b, ...(badge ? { badge } : {}) };
        appliedUpdates.push(`Feature Card -> ${t}`);
      }
    }

    if (typeof body.forceUpdateRequired === "boolean") {
      db.settings.forceUpdateRequired = body.forceUpdateRequired;
    }

    let releasePost: StoredAppUpdate | undefined;
    if (body.publishRelease) {
      const nextVersion =
        typeof body.version === "string" && body.version.trim()
          ? body.version.trim().slice(0, 16)
          : bumpAppVersionString(db.settings.appVersion);
      const releaseId = `rel_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      const cleanTitle =
        String(body.releaseTitle || "").trim().slice(0, 90) ||
        `${db.settings.appName} v${nextVersion} Update`;
      const cleanNotes =
        String(body.releaseNotes || "").trim().slice(0, 1200) ||
        appliedUpdates.join(" • ") ||
        `Update v${nextVersion} is now live.`;

      db.settings.appVersion = nextVersion;
      db.settings.updateReleaseId = releaseId;
      releasePost = {
        id: `upd_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        version: nextVersion,
        title: cleanTitle,
        body: cleanNotes,
        category: "release",
        createdBy: req.user!.email,
        createdAt: new Date().toISOString(),
      };
      db.appUpdates.unshift(releasePost);
      db.appUpdates = db.appUpdates.slice(0, 40);
      appliedUpdates.push(
        `Published v${nextVersion}${db.settings.forceUpdateRequired ? " (Mandatory Lock Gate ON)" : ""}`
      );
    }

    writeDb(db);
    const publicSettings = sanitizePublicPlatformConfig(db.settings);
    const activeEmails = db.users.filter((u) => u.status === "active").map((u) => u.email);
    broadcastToEmails(activeEmails, { type: "platform:config", platformConfig: publicSettings });
    if (releasePost) {
      broadcastToEmails(activeEmails, { type: "app_updates:update", appUpdates: db.appUpdates });
      broadcastToEmails(activeEmails, {
        type: "app:update-available",
        appVersion: publicSettings.appVersion,
        updateReleaseId: publicSettings.updateReleaseId,
        forceUpdateRequired: publicSettings.forceUpdateRequired,
        title: releasePost.title,
        body: releasePost.body,
      });
    }

    return res.json({
      ok: true,
      appliedUpdates,
      platformConfig: publicSettings,
      appUpdates: db.appUpdates,
      release: releasePost,
    });
  });

  app.post("/api/admin/app-updates", requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const { title, body, category = "feature", imageUrl } = req.body ?? {};
    const cleanTitle = String(title || "").trim().slice(0, 90);
    const cleanBody = String(body || "").trim().slice(0, 1200);
    if (!cleanTitle || !cleanBody) {
      return res.status(400).json({ error: "Update title and details are required." });
    }
    const cleanCategory = (["feature", "announcement", "maintenance", "release"].includes(
      String(category)
    )
      ? String(category)
      : "feature") as StoredAppUpdate["category"];

    const db = readDb();
    const post: StoredAppUpdate = {
      id: `upd_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      title: cleanTitle,
      body: cleanBody,
      category: cleanCategory,
      imageUrl:
        typeof imageUrl === "string" && imageUrl.startsWith("/api/chat-media/")
          ? imageUrl
          : undefined,
      createdBy: req.user!.email,
      createdAt: new Date().toISOString(),
    };
    db.appUpdates.unshift(post);
    db.appUpdates = db.appUpdates.slice(0, 40);
    writeDb(db);

    broadcastToEmails(
      db.users.map((u) => u.email),
      { type: "app_updates:update", appUpdates: db.appUpdates }
    );
    res.status(201).json({ update: post, appUpdates: db.appUpdates });
  });

  app.delete("/api/admin/app-updates/:id", requireAuth, requireAdmin, (req, res) => {
    const id = String(req.params.id || "");
    const db = readDb();
    db.appUpdates = db.appUpdates.filter((u) => u.id !== id);
    writeDb(db);
    broadcastToEmails(
      db.users.map((u) => u.email),
      { type: "app_updates:update", appUpdates: db.appUpdates }
    );
    res.json({ appUpdates: db.appUpdates });
  });

  // ---------- TikTok & YouTube Automation Niches Routes ----------
  app.get("/api/niches", requireAuth, (_req, res) => {
    const db = readDb();
    res.json({ niches: db.niches });
  });

  app.post("/api/niches", requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const {
      platform,
      title,
      nicheCategory,
      summary,
      tips = "",
      targetAudience = "",
      cpmOrRpmNote = "",
      mediaUrl,
      pinned = false,
    } = req.body ?? {};
    const cleanPlatform = platform === "youtube" ? "youtube" : "tiktok";
    const cleanTitle = String(title || "").trim().slice(0, 100);
    const cleanCategory = String(nicheCategory || "").trim().slice(0, 60) ||
      (cleanPlatform === "tiktok" ? "TikTok Automation" : "YouTube Automation");
    const cleanSummary = String(summary || "").trim().slice(0, 1500);
    const cleanTips = String(tips || "").trim().slice(0, 2000);

    if (!cleanTitle || !cleanSummary) {
      return res.status(400).json({ error: "Niche title and summary are required." });
    }

    const now = new Date().toISOString();
    const db = readDb();
    const post: StoredNichePost = {
      id: `niche_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      platform: cleanPlatform,
      title: cleanTitle,
      nicheCategory: cleanCategory,
      summary: cleanSummary,
      tips: cleanTips,
      targetAudience: String(targetAudience || "").trim().slice(0, 80) || undefined,
      cpmOrRpmNote: String(cpmOrRpmNote || "").trim().slice(0, 60) || undefined,
      mediaUrl:
        typeof mediaUrl === "string" && mediaUrl.startsWith("/api/chat-media/")
          ? mediaUrl
          : undefined,
      pinned: Boolean(pinned),
      createdBy: req.user!.email,
      createdAt: now,
      updatedAt: now,
    };
    db.niches.unshift(post);
    db.niches = db.niches.slice(0, 80);
    writeDb(db);

    broadcastToEmails(
      db.users.filter((u) => u.status === "active").map((u) => u.email),
      { type: "niches:update", niches: db.niches }
    );
    return res.status(201).json({ niche: post, niches: db.niches });
  });

  app.patch("/api/niches/:id", requireAuth, requireAdmin, (req, res) => {
    const id = String(req.params.id || "");
    const {
      platform,
      title,
      nicheCategory,
      summary,
      tips,
      targetAudience,
      cpmOrRpmNote,
      mediaUrl,
      pinned,
    } = req.body ?? {};
    const db = readDb();
    const target = db.niches.find((n) => n.id === id);
    if (!target) return res.status(404).json({ error: "Niche post not found." });

    if (platform === "tiktok" || platform === "youtube") target.platform = platform;
    if (typeof title === "string" && title.trim()) target.title = title.trim().slice(0, 100);
    if (typeof nicheCategory === "string" && nicheCategory.trim()) {
      target.nicheCategory = nicheCategory.trim().slice(0, 60);
    }
    if (typeof summary === "string" && summary.trim()) {
      target.summary = summary.trim().slice(0, 1500);
    }
    if (typeof tips === "string") target.tips = tips.trim().slice(0, 2000);
    if (typeof targetAudience === "string") {
      target.targetAudience = targetAudience.trim().slice(0, 80) || undefined;
    }
    if (typeof cpmOrRpmNote === "string") {
      target.cpmOrRpmNote = cpmOrRpmNote.trim().slice(0, 60) || undefined;
    }
    if (mediaUrl === null || mediaUrl === "") {
      target.mediaUrl = undefined;
    } else if (typeof mediaUrl === "string" && mediaUrl.startsWith("/api/chat-media/")) {
      target.mediaUrl = mediaUrl;
    }
    if (typeof pinned === "boolean") target.pinned = pinned;
    target.updatedAt = new Date().toISOString();
    writeDb(db);

    broadcastToEmails(
      db.users.filter((u) => u.status === "active").map((u) => u.email),
      { type: "niches:update", niches: db.niches }
    );
    return res.json({ niche: target, niches: db.niches });
  });

  app.delete("/api/niches/:id", requireAuth, requireAdmin, (req, res) => {
    const id = String(req.params.id || "");
    const db = readDb();
    db.niches = db.niches.filter((n) => n.id !== id);
    writeDb(db);
    broadcastToEmails(
      db.users.filter((u) => u.status === "active").map((u) => u.email),
      { type: "niches:update", niches: db.niches }
    );
    return res.json({ niches: db.niches });
  });

  // ---------- Usage Analytics Heartbeat & Urdu AI Assistant ----------
  app.post("/api/analytics/heartbeat", requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user) return res.status(404).json({ error: "User not found." });

    const analytics = ensureUserAnalytics(user);
    const nowMs = Date.now();
    if (!analytics.lastHeartbeatMs || nowMs - analytics.lastHeartbeatMs >= 45000) {
      analytics.activeMinutes += 1;
      analytics.lastHeartbeatMs = nowMs;
    }
    analytics.lastActiveAt = new Date(nowMs).toISOString();
    writeDb(db);
    return res.json({ analytics: sanitizeUser(user).analytics });
  });

  function routeMemberQuestionToLiveAdmin(
    db: WhatsAppDatabase,
    sender: StoredUser,
    messageText: string
  ): { chat: StoredChat; createdChat: boolean; message: StoredMessage } {
    const now = new Date().toISOString();
    let dm = db.chats.find(
      (c) =>
        c.type === "direct" &&
        c.participantEmails.length === 2 &&
        c.participantEmails.includes(sender.email) &&
        c.participantEmails.includes(ADMIN_EMAIL)
    );
    let createdChat = false;
    if (!dm) {
      const adminUser = db.users.find((u) => u.email === ADMIN_EMAIL);
      dm = {
        id: `chat_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        type: "direct",
        name: adminUser?.name || "Asad Kharal (Admin)",
        avatarColor: adminUser?.avatarColor || "#0369A1",
        participantEmails: [sender.email, ADMIN_EMAIL],
        createdBy: sender.email,
        createdAt: now,
        updatedAt: now,
      };
      db.chats.unshift(dm);
      createdChat = true;
    }

    const storedMsg: StoredMessage = {
      id: `msg_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
      chatId: dm.id,
      senderEmail: sender.email,
      senderName: sender.name,
      type: "text",
      text: messageText,
      reactions: {},
      deliveredTo: [sender.email, ADMIN_EMAIL],
      readBy: [sender.email],
      createdAt: now,
    };
    db.messages.push(storedMsg);
    if (db.messages.length > 2000) {
      db.messages = db.messages.slice(-2000);
    }
    dm.lastMessagePreview = storedMsg.text.slice(0, 120);
    dm.lastMessageAt = now;
    dm.lastMessageSender = sender.name;
    dm.updatedAt = now;

    const analytics = ensureUserAnalytics(sender);
    analytics.messagesSent += 1;
    analytics.lastActiveAt = now;
    writeDb(db);

    if (createdChat) {
      broadcastToEmails(dm.participantEmails, {
        type: "chat:created",
        chat: dm,
      });
    }
    broadcastToEmails(dm.participantEmails, {
      type: "message:new",
      message: storedMsg,
      chatSummary: {
        id: dm.id,
        lastMessagePreview: dm.lastMessagePreview,
        lastMessageAt: dm.lastMessageAt,
        lastMessageSender: dm.lastMessageSender,
      },
    });

    return { chat: dm, createdChat, message: storedMsg };
  }

  function appendAiChatRecord(
    db: WhatsAppDatabase,
    userEmail: string,
    botType: "user" | "admin",
    items: StoredAiChatMessage[]
  ) {
    if (!db.aiChats) db.aiChats = {};
    const key = `${userEmail}:${botType}`;
    const existing = Array.isArray(db.aiChats[key]) ? db.aiChats[key] : [];
    const merged = [...existing, ...items];
    // Preserve saved messages first, keep up to 150 messages per bot history
    const saved = merged.filter((m) => m.saved);
    const unsaved = merged.filter((m) => !m.saved).slice(-120);
    const dedup = new Map<string, StoredAiChatMessage>();
    for (const m of [...saved, ...unsaved]) {
      dedup.set(m.id, m);
    }
    db.aiChats[key] = Array.from(dedup.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }

  function wantsAdminEscalation(text: string): boolean {
    const lower = text.toLowerCase();
    return /\b(admin|asad|support|contact admin|talk to admin|baat karwao|rabta|rabta karwao|admin ko bhejo|admin say baat|complaint|issue report|escalate)\b/i.test(
      lower
    );
  }

  async function runLiveViralResearch(params: {
    platform: "tiktok" | "youtube" | "both";
    topic?: string;
    language?: string;
  }): Promise<{
    report: string;
    sources: Array<{ title: string; uri: string }>;
  }> {
    if (!geminiClient) {
      throw new Error("AI research service is not configured yet.");
    }
    const cleanPlatform =
      params.platform === "tiktok"
        ? "TikTok Automation & Creativity Program"
        : params.platform === "youtube"
        ? "YouTube Automation (Shorts & Long-Form Faceless)"
        : "TikTok & YouTube Automation";
    const topicPart = params.topic?.trim()
      ? `Focus niche/topic: "${params.topic.trim()}".`
      : "Research the highest-performing trending faceless niches, formats, viral hooks, and RPM/CPM opportunities right now.";

    const prompt = [
      `Research live current viral trends on ${cleanPlatform}.`,
      topicPart,
      `Provide a structured, actionable report in clear Urdu / Roman Urdu + English creator terms with:`,
      `1. Top 4-5 currently trending viral niches/formats`,
      `2. Why they are going viral right now & hook templates`,
      `3. Target country & monetization/CPM-RPM insight`,
      `4. Step-by-step execution checklist for a new TikTok/YouTube Automation account.`,
    ].join("\n\n");

    let response;
    try {
      response = await withTimeout(
        geminiClient.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        22000,
        "ViralResearch-Hydrogen"
      );
    } catch (err) {
      if (!isTransientGeminiError(err)) throw err;
      response = await withTimeout(
        geminiClient.models.generateContent({
          model: "gemini-3.5-flash-lite",
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        }),
        18000,
        "ViralResearch-Lite"
      );
    }

    const report = (response.text || "").trim() || "Live viral research completed.";
    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const sources: Array<{ title: string; uri: string }> = [];
    const seen = new Set<string>();
    for (const chunk of rawChunks) {
      const uri = chunk?.web?.uri;
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        sources.push({
          title: chunk.web?.title || uri,
          uri,
        });
      }
    }
    return { report, sources: sources.slice(0, 8) };
  }

  // Persistent AI Chat History CRUD (User AI & Admin AI)
  app.get("/api/ai/history", requireAuth, (req: AuthedRequest, res) => {
    const botType = req.query.botType === "admin" && req.user!.role === "admin" ? "admin" : "user";
    const db = readDb();
    const key = `${req.user!.email}:${botType}`;
    const messages = Array.isArray(db.aiChats?.[key]) ? db.aiChats![key] : [];
    res.json({ messages });
  });

  app.delete("/api/ai/history", requireAuth, (req: AuthedRequest, res) => {
    const botType = req.query.botType === "admin" && req.user!.role === "admin" ? "admin" : "user";
    const keepSaved = req.query.keepSaved !== "false";
    const db = readDb();
    if (!db.aiChats) db.aiChats = {};
    const key = `${req.user!.email}:${botType}`;
    const existing = Array.isArray(db.aiChats[key]) ? db.aiChats[key] : [];
    db.aiChats[key] = keepSaved ? existing.filter((m) => m.saved) : [];
    writeDb(db);
    res.json({ ok: true, messages: db.aiChats[key] });
  });

  app.delete("/api/ai/history/:msgId", requireAuth, (req: AuthedRequest, res) => {
    const msgId = String(req.params.msgId || "");
    const botType = req.query.botType === "admin" && req.user!.role === "admin" ? "admin" : "user";
    const db = readDb();
    if (!db.aiChats) db.aiChats = {};
    const key = `${req.user!.email}:${botType}`;
    const existing = Array.isArray(db.aiChats[key]) ? db.aiChats[key] : [];
    db.aiChats[key] = existing.filter((m) => m.id !== msgId);
    writeDb(db);
    res.json({ ok: true, messages: db.aiChats[key] });
  });

  app.patch("/api/ai/history/:msgId/save", requireAuth, (req: AuthedRequest, res) => {
    const msgId = String(req.params.msgId || "");
    const botType = req.body?.botType === "admin" && req.user!.role === "admin" ? "admin" : "user";
    const saved = Boolean(req.body?.saved);
    const db = readDb();
    if (!db.aiChats) db.aiChats = {};
    const key = `${req.user!.email}:${botType}`;
    const existing = Array.isArray(db.aiChats[key]) ? db.aiChats[key] : [];
    const target = existing.find((m) => m.id === msgId);
    if (!target) {
      return res.status(404).json({ error: "AI message not found." });
    }
    target.saved = saved;
    writeDb(db);
    res.json({ ok: true, message: target });
  });

  // Live TikTok & YouTube Viral Research Endpoint
  app.post("/api/ai/research-viral", requireAuth, async (req: AuthedRequest, res) => {
    const { platform = "both", topic = "" } = req.body ?? {};
    const cleanPlatform =
      platform === "tiktok" || platform === "youtube" ? platform : "both";
    try {
      const result = await runLiveViralResearch({
        platform: cleanPlatform,
        topic: String(topic || "").slice(0, 300),
      });
      return res.json({
        platform: cleanPlatform,
        query: String(topic || "").trim() || `${cleanPlatform.toUpperCase()} Viral Automation Trends`,
        report: result.report,
        sources: result.sources,
        researchedAt: new Date().toISOString(),
      });
    } catch (err) {
      return res.status(503).json({
        error: formatCleanGeminiError(
          err,
          "Live viral research is waqt busy hai — 5 seconds baad Retry karein."
        ),
      });
    }
  });

  // TikTok & YouTube Automation Creator Accounts Hub
  app.get("/api/creator-accounts", requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const list = Array.isArray(db.creatorAccounts) ? db.creatorAccounts : [];
    const visible =
      req.user!.role === "admin"
        ? list
        : list.filter((a) => a.createdBy === req.user!.email || a.createdBy === ADMIN_EMAIL);
    res.json({ accounts: visible });
  });

  app.post("/api/creator-accounts", requireAuth, (req: AuthedRequest, res) => {
    const {
      platform = "tiktok",
      channelName,
      handle,
      niche = "",
      targetCountry = "USA / Tier-1",
      monetized = false,
      notes = "",
    } = req.body ?? {};
    const cleanName = String(channelName || "").trim().slice(0, 80);
    const cleanHandle = String(handle || "").trim().slice(0, 60);
    if (!cleanName || !cleanHandle) {
      return res.status(400).json({ error: "Channel name and @handle are required." });
    }
    const db = readDb();
    if (!db.creatorAccounts) db.creatorAccounts = [];
    const record: StoredCreatorAccount = {
      id: `ca_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      platform: platform === "youtube" ? "youtube" : "tiktok",
      channelName: cleanName,
      handle: cleanHandle.startsWith("@") ? cleanHandle : `@${cleanHandle}`,
      niche: String(niche || "").trim().slice(0, 80) || "Automation Faceless",
      targetCountry: String(targetCountry || "USA / Tier-1").trim().slice(0, 60),
      monetized: Boolean(monetized),
      notes: String(notes || "").trim().slice(0, 400) || undefined,
      createdBy: req.user!.email,
      createdAt: new Date().toISOString(),
    };
    db.creatorAccounts.unshift(record);
    db.creatorAccounts = db.creatorAccounts.slice(0, 200);
    writeDb(db);
    res.status(201).json({ account: record });
  });

  app.delete("/api/creator-accounts/:id", requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id || "");
    const db = readDb();
    if (!db.creatorAccounts) db.creatorAccounts = [];
    const target = db.creatorAccounts.find((a) => a.id === id);
    if (!target) return res.status(404).json({ error: "Creator account not found." });
    if (req.user!.role !== "admin" && target.createdBy !== req.user!.email) {
      return res.status(403).json({ error: "You can only delete your own creator accounts." });
    }
    db.creatorAccounts = db.creatorAccounts.filter((a) => a.id !== id);
    writeDb(db);
    res.json({ ok: true, id });
  });

  // AI Video Maker & Photo Maker Studio
  app.get("/api/media-studio", requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const list = Array.isArray(db.mediaProjects) ? db.mediaProjects : [];
    const visible =
      req.user!.role === "admin"
        ? list
        : list.filter((p) => p.createdBy === req.user!.email || p.createdBy === ADMIN_EMAIL);
    res.json({ projects: visible });
  });

  function extractFirstUrl(raw: string): string | undefined {
    const match = String(raw || "").match(/https?:\/\/[^\s"'<>]+/i);
    return match ? match[0] : undefined;
  }

  function isYouTubeUrl(url?: string): boolean {
    if (!url) return false;
    return /(youtube\.com|youtu\.be)/i.test(url);
  }

  function safeParseJsonObject<T>(rawText: string): T | null {
    const cleaned = String(rawText || "")
      .trim()
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/i, "")
      .trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      const start = cleaned.indexOf("{");
      const end = cleaned.lastIndexOf("}");
      if (start !== -1 && end > start) {
        try {
          return JSON.parse(cleaned.slice(start, end + 1)) as T;
        } catch {
          return null;
        }
      }
      return null;
    }
  }

  function clampNum(v: unknown, min: number, max: number, fallback: number): number {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function safeHex(v: unknown, fallback: string): string {
    const s = String(v || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
  }

  const PHOTO_STYLE_DEFAULTS: Record<string, StoredMediaFilterParams> = {
    cinematic: {
      brightness: 102,
      contrast: 122,
      saturate: 112,
      sepia: 8,
      hueRotate: -4,
      warmth: 12,
      vignette: 45,
      grain: 14,
      tintHex: "#0F766E",
      tintOpacity: 0.14,
      cinemaBars: true,
    },
    "3d_render": {
      brightness: 108,
      contrast: 118,
      saturate: 142,
      sepia: 0,
      hueRotate: 2,
      warmth: 8,
      vignette: 22,
      grain: 0,
      tintHex: "#6366F1",
      tintOpacity: 0.1,
      cinemaBars: false,
    },
    anime: {
      brightness: 110,
      contrast: 128,
      saturate: 155,
      sepia: 0,
      hueRotate: 6,
      warmth: 10,
      vignette: 18,
      grain: 4,
      tintHex: "#EC4899",
      tintOpacity: 0.11,
      cinemaBars: false,
    },
    cyberpunk: {
      brightness: 98,
      contrast: 132,
      saturate: 148,
      sepia: 0,
      hueRotate: -16,
      warmth: -18,
      vignette: 55,
      grain: 12,
      tintHex: "#A855F7",
      tintOpacity: 0.22,
      cinemaBars: true,
    },
    vintage: {
      brightness: 104,
      contrast: 96,
      saturate: 84,
      sepia: 38,
      hueRotate: -4,
      warmth: 24,
      vignette: 42,
      grain: 26,
      tintHex: "#D97706",
      tintOpacity: 0.14,
      cinemaBars: false,
    },
    watercolor: {
      brightness: 114,
      contrast: 92,
      saturate: 124,
      sepia: 10,
      hueRotate: 4,
      warmth: 14,
      vignette: 15,
      grain: 8,
      tintHex: "#F472B6",
      tintOpacity: 0.1,
      cinemaBars: false,
    },
    sketch: {
      brightness: 112,
      contrast: 145,
      saturate: 12,
      sepia: 12,
      hueRotate: 0,
      warmth: 0,
      vignette: 28,
      grain: 22,
      tintHex: "#334155",
      tintOpacity: 0.12,
      cinemaBars: false,
    },
    oil_painting: {
      brightness: 104,
      contrast: 124,
      saturate: 134,
      sepia: 16,
      hueRotate: 0,
      warmth: 20,
      vignette: 38,
      grain: 18,
      tintHex: "#B45309",
      tintOpacity: 0.14,
      cinemaBars: false,
    },
  };

  async function fetchImageFromCustomToolUrl(params: {
    toolUrl: string;
    prompt: string;
    aspectRatio: "9:16" | "16:9" | "1:1";
    sceneNumber: number;
    headline?: string;
    characterType?: string;
    characterAction?: string;
    topic?: string;
  }): Promise<{ buffer: Buffer; mimeType: string; ext: string } | null> {
    if (!isSafeExternalToolUrl(params.toolUrl)) return null;

    const tryHandleResponse = async (
      resp: Response
    ): Promise<{ buffer: Buffer; mimeType: string; ext: string } | null> => {
      if (!resp.ok) return null;
      const ct = (resp.headers.get("content-type") || "").toLowerCase();
      if (ct.startsWith("image/")) {
        const arr = Buffer.from(await resp.arrayBuffer());
        if (arr.length < 128) return null;
        const mimeType = ct.split(";")[0].trim();
        const ext = mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg" : mimeType.includes("svg") ? "svg" : "png";
        return { buffer: arr, mimeType, ext };
      }
      if (ct.includes("application/json") || ct.includes("text/plain")) {
        const txt = await resp.text();
        try {
          const parsedJson = JSON.parse(txt);
          const extracted = extractImageFromToolPayload(parsedJson);
          if (extracted?.base64) {
            const buffer = Buffer.from(extracted.base64, "base64");
            const mimeType = extracted.mimeType || "image/png";
            const ext = mimeType.includes("jpeg") ? "jpg" : mimeType.includes("svg") ? "svg" : "png";
            if (buffer.length > 64) return { buffer, mimeType, ext };
          }
          if (extracted?.remoteUrl && isSafeExternalToolUrl(extracted.remoteUrl)) {
            const imgResp = await fetch(extracted.remoteUrl, {
              signal: AbortSignal.timeout(12000),
            });
            if (imgResp.ok) {
              const imgCt = (imgResp.headers.get("content-type") || "image/png").split(";")[0].trim();
              if (imgCt.startsWith("image/")) {
                const buffer = Buffer.from(await imgResp.arrayBuffer());
                const ext = imgCt.includes("jpeg") ? "jpg" : imgCt.includes("svg") ? "svg" : "png";
                if (buffer.length > 64) return { buffer, mimeType: imgCt, ext };
              }
            }
          }
        } catch {
          // not JSON image payload
        }
      }
      return null;
    };

    try {
      const postResp = await fetch(params.toolUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "image/*,application/json" },
        body: JSON.stringify({
          prompt: params.prompt,
          aspectRatio: params.aspectRatio,
          sceneNumber: params.sceneNumber,
          headline: params.headline,
          characterType: params.characterType,
          characterAction: params.characterAction,
          topic: params.topic,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const postResult = await tryHandleResponse(postResp);
      if (postResult) return postResult;

      if (postResp.status === 405 || postResp.status === 404 || postResp.status === 400) {
        const u = new URL(params.toolUrl);
        u.searchParams.set("prompt", params.prompt);
        u.searchParams.set("aspectRatio", params.aspectRatio);
        const getResp = await fetch(u.toString(), {
          method: "GET",
          headers: { Accept: "image/*,application/json" },
          signal: AbortSignal.timeout(15000),
        });
        const getResult = await tryHandleResponse(getResp);
        if (getResult) return getResult;
      }
    } catch {
      // fall through
    }
    return null;
  }

  async function generateDirectSceneIllustrationSvg(params: {
    scene: StoredMediaScene;
    aspectRatio: "9:16" | "16:9" | "1:1";
    topic: string;
    toolStyleNotes?: string;
  }): Promise<string> {
    const w = params.aspectRatio === "16:9" ? 1280 : 720;
    const h = params.aspectRatio === "16:9" ? 720 : params.aspectRatio === "1:1" ? 720 : 1280;

    if (geminiClient) {
      try {
        const svgPrompt = [
          `Create a rich, layered, cinematic vector SVG illustration (NOT text-heavy) representing this story scene:`,
          `Topic: ${params.topic}`,
          `Scene ${params.scene.sceneNumber}: ${params.scene.visualPrompt}`,
          `Character: ${params.scene.characterType || "storyteller"} (${params.scene.characterAction || "dynamic pose"})`,
          params.toolStyleNotes ? `Visual Style Reference from Tool Link: ${params.toolStyleNotes}` : "",
          `Colors: bgTop=${params.scene.bgTopHex || "#0F172A"}, bgBottom=${params.scene.bgBottomHex || "#042F2E"}, accent=${params.scene.accentHex || "#14B8A6"}`,
          `Rules:`,
          `- Output ONLY valid raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">...</svg> markup.`,
          `- Include rich gradients, atmospheric depth, silhouette/character artwork, environmental props matching the scene, and dramatic lighting.`,
          `- Do NOT include <script>, <foreignObject>, or event attributes. Keep any text inside SVG minimal so video captions remain crisp.`,
        ]
          .filter(Boolean)
          .join("\n");

        let svgOutputText = "";
        try {
          const liteRes = await withTimeout(
            geminiClient.models.generateContent({
              model: "gemini-3.5-flash-lite",
              contents: svgPrompt,
            }),
            7500,
            `SceneSvg-Lite-${params.scene.sceneNumber}`
          );
          svgOutputText = liteRes.text || "";
        } catch {
          try {
            const hydrogenRes = await withTimeout(
              geminiClient.models.generateContent({
                model: "gemini-4-hydrogen",
                contents: svgPrompt,
                config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
              }),
              7000,
              `SceneSvg-Hydrogen-${params.scene.sceneNumber}`
            );
            svgOutputText = hydrogenRes.text || "";
          } catch {
            svgOutputText = "";
          }
        }
        const sanitized = sanitizeSvgArtwork(svgOutputText);
        if (sanitized && sanitized.length > 180) {
          return sanitized;
        }
      } catch {
        // use deterministic layered SVG illustration fallback
      }
    }
    return buildDeterministicSceneSvg(params.scene, params.aspectRatio);
  }

  async function populateSceneDirectImages(params: {
    db: WhatsAppDatabase;
    scenes: StoredMediaScene[];
    aspectRatio: "9:16" | "16:9" | "1:1";
    topic: string;
    imageSourceMode: VideoImageSourceMode;
    imageToolUrl?: string;
    ownerEmail: string;
  }): Promise<{ toolLinkNotes?: string; usedToolCount: number; usedBackendArtCount: number }> {
    const cleanToolUrl = String(params.imageToolUrl || "").trim();
    let toolStyleNotes = "";
    let usedToolCount = 0;
    let usedBackendArtCount = 0;

    // If user gave a web link (e.g., Gemini Gem / AI Studio link) instead of a raw image API, extract style context once
    if (
      params.imageSourceMode === "custom_tool_link" &&
      cleanToolUrl &&
      isSafeExternalToolUrl(cleanToolUrl) &&
      geminiClient &&
      /(gemini\.google\.com|aistudio\.google\.com|labs\.google)/i.test(cleanToolUrl)
    ) {
      try {
        const inspectRes = await withTimeout(
          geminiClient.interactions.create({
            model: "gemini-4-hydrogen",
            input: `Inspect this Gemini tool link (${cleanToolUrl}) and summarize its visual art style, lighting, character aesthetic, and color direction in 2 concise sentences.`,
            tools: [{ type: "url_context" }],
            generation_config: { thinking_level: "low" },
            store: false,
          }),
          10000,
          "InspectImageToolLink"
        );
        toolStyleNotes = (inspectRes.output_text || "").trim().slice(0, 400);
      } catch {
        // ignore
      }
    }

    for (let i = 0; i < params.scenes.length; i += 3) {
      const batch = params.scenes.slice(i, i + 3);
      await Promise.all(
        batch.map(async (scene) => {
          if (
            params.imageSourceMode === "custom_tool_link" &&
            cleanToolUrl &&
            isSafeExternalToolUrl(cleanToolUrl)
          ) {
            const toolImage = await fetchImageFromCustomToolUrl({
              toolUrl: cleanToolUrl,
              prompt: `${scene.visualPrompt}. Character: ${scene.characterType || "hero"} ${scene.characterAction || ""}. Story: ${params.topic}`,
              aspectRatio: params.aspectRatio,
              sceneNumber: scene.sceneNumber,
              headline: scene.headline,
              characterType: scene.characterType,
              characterAction: scene.characterAction,
              topic: params.topic,
            });
            if (toolImage) {
              scene.imageUrl = saveBufferToMediaStore(
                params.db,
                toolImage.buffer,
                toolImage.mimeType,
                `scene_${scene.sceneNumber}_${Date.now()}.${toolImage.ext}`,
                params.ownerEmail
              );
              scene.imageSource = "custom_tool_link";
              usedToolCount += 1;
              return;
            }
          }

          const svgMarkup = await generateDirectSceneIllustrationSvg({
            scene,
            aspectRatio: params.aspectRatio,
            topic: params.topic,
            toolStyleNotes,
          });
          scene.imageUrl = saveBufferToMediaStore(
            params.db,
            Buffer.from(svgMarkup, "utf-8"),
            "image/svg+xml",
            `scene_${scene.sceneNumber}_${Date.now()}.svg`,
            params.ownerEmail
          );
          scene.imageSource = "backend_scene_art";
          usedBackendArtCount += 1;
        })
      );
    }

    return {
      ...(toolStyleNotes ? { toolLinkNotes: toolStyleNotes } : {}),
      usedToolCount,
      usedBackendArtCount,
    };
  }

  // Step 1 Interactive Wizard: Analyze Topic or Video/Web Link before selecting Language, Voice Character, & Images
  app.post("/api/media-studio/analyze", requireAuth, async (req: AuthedRequest, res) => {
    const { topic = "", youtubeUrl = "", videoFormat = "short" } = req.body ?? {};
    const detectedUrl =
      extractFirstUrl(String(youtubeUrl || "")) || extractFirstUrl(String(topic || ""));
    const cleanUrl = detectedUrl ? detectedUrl.slice(0, 450) : String(youtubeUrl || "").trim().slice(0, 450);
    const cleanTopic = String(topic || "").trim().slice(0, 350);
    const cleanFormat: VideoFormatMode = videoFormat === "long" ? "long" : "short";

    if (!cleanTopic && !cleanUrl) {
      return res.status(400).json({ error: "Please enter a topic or paste a link to analyze." });
    }

    try {
      if (!geminiClient) {
        throw new Error("AI service is not configured.");
      }

      const analyzeSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          hook: { type: Type.STRING },
          summary: { type: Type.STRING },
          suggestedTopics: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          recommendedCharacterStyle: { type: Type.STRING },
          recommendedVoiceCharacterId: { type: Type.STRING },
          detectedLanguageHint: { type: Type.STRING },
        },
        required: ["title", "hook", "summary", "suggestedTopics", "recommendedCharacterStyle"],
      };

      const prompt = [
        `Analyze this ${cleanFormat === "short" ? "Short-Form (Reels/Shorts/TikTok)" : "Long-Form (YouTube Automation Documentary)"} video input:`,
        cleanTopic ? `Topic: "${cleanTopic}"` : "",
        cleanUrl ? `Link to inspect: ${cleanUrl}` : "",
        `Provide:`,
        `- A punchy title, a 1-sentence curiosity hook, and a 2-3 sentence summary of what the video will cover.`,
        `- 3 selectable viral angle / sub-topic ideas ("suggestedTopics") the creator can pick.`,
        `- Best "recommendedCharacterStyle" (exact snake_case ID ONLY): warrior_hero, ai_robot, entrepreneur, explorer_space, deep_sea, detective_mystery, family_drama, luxury_car, scholar_student, storyteller_default.`,
        `- Best "recommendedVoiceCharacterId" (exact snake_case ID ONLY): zoya_storyteller, umar_cinematic, bilal_viral, aisha_host, hamza_hero, sana_news, tariq_mystery, zain_tech, hira_coach, sage_scholar, pip_cartoon, armaan_luxury.`,
      ]
        .filter(Boolean)
        .join("\n\n");

      let analyzeText = "";
      try {
        const liteRes = await withTimeout(
          geminiClient.models.generateContent({
            model: "gemini-3.5-flash-lite",
            contents: prompt,
            config: {
              ...(cleanUrl ? { tools: [{ urlContext: {} }] } : {}),
              responseMimeType: "application/json",
              responseSchema: analyzeSchema,
            },
          }),
          18000,
          "AnalyzeMediaInput-Lite"
        );
        analyzeText = liteRes.text || "";
      } catch {
        const hydrogenRes = await withTimeout(
          geminiClient.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
            config: {
              ...(cleanUrl ? { tools: [{ urlContext: {} }, { googleSearch: {} }] } : {}),
              responseMimeType: "application/json",
              responseSchema: analyzeSchema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
          14000,
          "AnalyzeMediaInput-Hydrogen"
        );
        analyzeText = hydrogenRes.text || "";
      }

      const parsed = safeParseJsonObject<{
        title?: string;
        hook?: string;
        summary?: string;
        suggestedTopics?: string[];
        recommendedCharacterStyle?: string;
        recommendedVoiceCharacterId?: string;
        detectedLanguageHint?: string;
      }>(analyzeText);

      const resolvedChar = resolveVoiceCharacter(parsed?.recommendedVoiceCharacterId);
      const allowedStyles = new Set([
        "warrior_hero",
        "ai_robot",
        "entrepreneur",
        "explorer_space",
        "deep_sea",
        "detective_mystery",
        "family_drama",
        "luxury_car",
        "scholar_student",
        "storyteller_default",
      ]);
      const parsedStyle = String(parsed?.recommendedCharacterStyle || "").trim();

      return res.json({
        analysis: {
          title: String(parsed?.title || cleanTopic || "Analyzed Video Topic").trim().slice(0, 100),
          hook: String(parsed?.hook || "Discover the full story behind this topic.").trim().slice(0, 200),
          summary: String(parsed?.summary || "Ready to convert into scenes, voiceover, and direct visual frames.").trim().slice(0, 500),
          suggestedTopics: Array.isArray(parsed?.suggestedTopics) && parsed!.suggestedTopics.length > 0
            ? parsed!.suggestedTopics.slice(0, 4).map((t) => String(t).trim()).filter(Boolean)
            : [cleanTopic || "Full Breakdown Story", "Hidden Secrets & Facts", "Step-by-Step Guide"],
          recommendedCharacterStyle: allowedStyles.has(parsedStyle) ? parsedStyle : "storyteller_default",
          recommendedVoiceCharacterId: resolvedChar.id,
          detectedLanguageHint: String(parsed?.detectedLanguageHint || "Urdu"),
        },
      });
    } catch (err) {
      return res.status(503).json({
        error: formatCleanGeminiError(err, "Topic/Link analysis abhi busy hai — 5 seconds baad dobara try karein."),
      });
    }
  });

  // Preview any Voiceover Character in the selected language before rendering video
  app.post("/api/media-studio/preview-voice", requireAuth, async (req: AuthedRequest, res) => {
    const {
      language = "Urdu",
      voiceCharacterId = "zoya_storyteller",
      sampleText = "",
    } = req.body ?? {};
    const character = resolveVoiceCharacter(String(voiceCharacterId || ""));
    const cleanLang = String(language || "Urdu").trim();
    const line =
      String(sampleText || "").trim().slice(0, 280) ||
      character.sampleLineByLang[cleanLang] ||
      character.sampleLineByLang.English ||
      "Hello! Ready to narrate your next viral video.";

    try {
      const audioBase64 = await synthesizeAiSpeechWav(line, cleanLang, character.id);
      if (!audioBase64) {
        return res.status(503).json({
          error: "Voice preview abhi generate nahi ho saki — kuch seconds baad try karein.",
        });
      }
      return res.json({
        audioBase64,
        characterId: character.id,
        characterName: character.name,
        language: cleanLang,
      });
    } catch (err) {
      return res.status(503).json({
        error: formatCleanGeminiError(err, "Voice preview unavailable."),
      });
    }
  });

  // Test a user's external Gemini / Image Generator Tool Link on the backend
  app.post("/api/media-studio/test-tool-link", requireAuth, async (req: AuthedRequest, res) => {
    const { imageToolUrl = "", aspectRatio = "9:16" } = req.body ?? {};
    const cleanUrl = String(imageToolUrl || "").trim();
    if (!isSafeExternalToolUrl(cleanUrl)) {
      return res.status(400).json({
        error: "Please enter a valid public https:// or http:// tool link.",
      });
    }

    const ratio: "9:16" | "16:9" | "1:1" =
      aspectRatio === "16:9" || aspectRatio === "1:1" ? aspectRatio : "9:16";

    const directImg = await fetchImageFromCustomToolUrl({
      toolUrl: cleanUrl,
      prompt: "Cinematic golden sunset over futuristic smart city skyline, ultra detailed",
      aspectRatio: ratio,
      sceneNumber: 1,
      headline: "Tool Link Test",
      characterType: "storyteller_default",
      topic: "Studio Image Test",
    });

    if (directImg) {
      const dataUrl = `data:${directImg.mimeType};base64,${directImg.buffer.toString("base64")}`;
      return res.json({
        ok: true,
        directImageEndpoint: true,
        message: "Direct image endpoint verified! Backend received an image directly from your tool link.",
        previewDataUrl: dataUrl,
      });
    }

    return res.json({
      ok: true,
      directImageEndpoint: false,
      message:
        "Link verified as a Gemini/web style reference. When generating videos, the backend will use this link's style context with our built-in Backend Scene Art engine to produce direct scene images.",
    });
  });

  async function generateFullVideoProjectForUser(params: {
    ownerEmail: string;
    topic?: string;
    youtubeUrl?: string;
    videoFormat?: VideoFormatMode;
    aspectRatio?: "1:1" | "16:9" | "9:16";
    language?: string;
    durationMinutes?: number;
    showCaptions?: boolean;
    characterStyle?: string;
    voiceCharacterId?: string;
    voiceSpeed?: number;
    imageSourceMode?: VideoImageSourceMode;
    imageToolUrl?: string;
  }): Promise<StoredMediaProject & { voiceoverAudioBase64?: string }> {
    if (!geminiClient) {
      throw new Error("AI service is not configured.");
    }
    const cleanFormat: VideoFormatMode = params.videoFormat === "long" ? "long" : "short";
    const detectedUrl =
      extractFirstUrl(String(params.youtubeUrl || "")) || extractFirstUrl(String(params.topic || ""));
    const cleanYoutubeUrl =
      detectedUrl && isYouTubeUrl(detectedUrl)
        ? detectedUrl.slice(0, 400)
        : String(params.youtubeUrl || "").trim().slice(0, 400);
    const cleanTopic = String(params.topic || cleanYoutubeUrl || "").trim().slice(0, 350);
    const cleanAspectRatio: "1:1" | "16:9" | "9:16" =
      params.aspectRatio === "16:9" || params.aspectRatio === "1:1"
        ? params.aspectRatio
        : cleanFormat === "long"
        ? "16:9"
        : "9:16";
    const cleanLang = String(params.language || "Urdu").trim().slice(0, 50);
    const cleanDurationMin = Math.min(
      10,
      Math.max(0.5, Number(params.durationMinutes) || (cleanFormat === "long" ? 2 : 0.5))
    );
    const cleanShowCaptions = params.showCaptions !== false;
    const cleanCharacterStyle = String(params.characterStyle || "auto").trim().slice(0, 40);
    const resolvedVoiceChar = resolveVoiceCharacter(String(params.voiceCharacterId || ""));
    const cleanVoiceSpeed = clampVoiceSpeed(params.voiceSpeed ?? 1.0);
    const cleanImageSourceMode: VideoImageSourceMode =
      params.imageSourceMode === "custom_tool_link" || params.imageSourceMode === "custom_upload"
        ? params.imageSourceMode
        : "backend_scene_art";
    const cleanImageToolUrl = String(params.imageToolUrl || "").trim().slice(0, 500);

    let sourceBrief = cleanTopic;
    if (cleanYoutubeUrl || cleanTopic.length > 3) {
      try {
        const researchPrompt = cleanYoutubeUrl
          ? `Inspect this video URL carefully (${cleanYoutubeUrl}) ${cleanTopic && cleanTopic !== cleanYoutubeUrl ? `with extra focus on "${cleanTopic}"` : ""}. Summarize its exact subject, key story beats, characters, hook, and viral takeaways cleanly so we can turn it into a ready-to-publish automation video.`
          : `Outline 4-6 key story beats, intriguing facts, viewer curiosity hooks, and visual character moments for a ${cleanFormat === "long" ? "long-form documentary" : "short-form viral"} video about: "${cleanTopic}".`;
        let researchRes;
        try {
          researchRes = await withTimeout(
            geminiClient.models.generateContent({
              model: "gemini-3.5-flash-lite",
              contents: researchPrompt,
              config: cleanYoutubeUrl ? { tools: [{ urlContext: {} }] } : undefined,
            }),
            9000,
            "VideoResearch-Lite"
          );
        } catch {
          researchRes = await withTimeout(
            geminiClient.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: researchPrompt,
              config: {
                ...(cleanYoutubeUrl ? { tools: [{ urlContext: {} }, { googleSearch: {} }] } : {}),
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            }),
            9000,
            "VideoResearch-Hydrogen"
          );
        }
        if (researchRes.text?.trim()) {
          sourceBrief = researchRes.text.trim().slice(0, 2400);
        }
      } catch {
        // proceed cleanly
      }
    }

    const targetSceneCount = getTargetSceneCountForFormat(cleanFormat, cleanDurationMin);
    const targetWordsHint =
      cleanFormat === "short"
        ? cleanDurationMin <= 0.5
          ? "65 to 90 words total (punchy 30-second Short)"
          : "110 to 150 words total (60-90 second viral Reel/Short)"
        : cleanDurationMin <= 2
        ? "190 to 260 words total (detailed 2-minute YouTube chapters)"
        : cleanDurationMin <= 3
        ? "280 to 360 words total (3-minute rich documentary script)"
        : `${Math.min(620, Math.round(cleanDurationMin * 105))} words total (deep ${cleanDurationMin}-minute YouTube Automation story)`;

    const languageScriptRule =
      cleanLang === "Urdu"
        ? "Write ALL headlines, captions, and spoken narration in natural Urdu script (اردو رسم الخط)."
        : cleanLang === "Hindi"
        ? "Write ALL headlines, captions, and spoken narration in natural Hindi Devanagari script (हिन्दी)."
        : cleanLang === "Roman Urdu"
        ? "Write ALL headlines, captions, and spoken narration in clear Roman Urdu (conversational Pakistani style)."
        : cleanLang === "Arabic"
        ? "Write ALL headlines, captions, and spoken narration in natural Modern Standard Arabic (العربية)."
        : cleanLang === "Turkish"
        ? "Write ALL headlines, captions, and spoken narration in natural Turkish."
        : cleanLang === "Spanish"
        ? "Write ALL headlines, captions, and spoken narration in natural Spanish."
        : cleanLang === "French"
        ? "Write ALL headlines, captions, and spoken narration in natural French."
        : cleanLang === "English"
        ? "Write ALL headlines, captions, and spoken narration in crisp, engaging English."
        : "Write engaging Urdu/Roman Urdu + English mix (natural conversational storytelling).";

    const characterList = [
      "warrior_hero (historical / brave fighter / king)",
      "ai_robot (technology / AI / robotics)",
      "entrepreneur (business / money / luxury success)",
      "explorer_space (space / cosmos / future)",
      "deep_sea (ocean / underwater / mystery sea)",
      "detective_mystery (mystery / crime / secret / horror)",
      "family_drama (emotional / family / life story / relationships)",
      "luxury_car (cars / racing / lifestyle)",
      "scholar_student (education / science / Islamic learning)",
      "storyteller_default (general commentary / creator studio)",
    ].join(", ");

    const structurePrompt = [
      `You are a viral YouTube/TikTok Story & Auto-Video Director.`,
      `Create a complete ready-to-render ${cleanFormat.toUpperCase()} ${cleanAspectRatio} video package based on:`,
      `Topic / Story: "${cleanTopic}"`,
      cleanYoutubeUrl ? `Source Video URL: ${cleanYoutubeUrl}` : "",
      `Research Brief:\n${sourceBrief}`,
      `Video Format: ${cleanFormat === "long" ? "Long-Form YouTube Documentary (structured chapters, rising tension, payoff)" : "Short-Form Vertical Reel/Short (instant 2s hook, rapid storytelling)"}`,
      `Requested Video Length: ${cleanDurationMin} minute(s) -> Produce exactly ${targetSceneCount} sequential scenes.`,
      `Voiceover Character: ${resolvedVoiceChar.name} (${resolvedVoiceChar.roleTitle})`,
      `Voiceover Length Target: ${targetWordsHint}.`,
      `Language Rule: ${languageScriptRule}`,
      `Preferred Character Theme: ${cleanCharacterStyle === "auto" ? "Automatically pick the best characterType for each scene of the story" : cleanCharacterStyle}.`,
      `Available characterType values: ${characterList}.`,
      `Rules:`,
      `- Produce exactly ${targetSceneCount} scenes with continuous storytelling from Hook -> Story/Conflict -> Climax -> Conclusion.`,
      `- Assign EVERY scene the most fitting "characterType" (exact snake_case ID from the list above) AND a short "characterAction" (e.g. "walking in storm", "analyzing data screen", "celebrating success").`,
      `- Write a vivid "visualPrompt" describing the exact scene composition, character, setting, and lighting for direct image generation.`,
      `- Keep each scene's headline short (3-6 bold words), caption crisp (6-12 words), and narration smooth to read aloud.`,
      `- Choose cohesive rich hex colors (bgTopHex, bgBottomHex, accentHex) matching each scene's mood.`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const videoSchema = {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        hook: { type: Type.STRING },
        fullNarration: { type: Type.STRING },
        hashtags: { type: Type.STRING },
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sceneNumber: { type: Type.INTEGER },
              headline: { type: Type.STRING },
              caption: { type: Type.STRING },
              visualPrompt: { type: Type.STRING },
              narration: { type: Type.STRING },
              durationSec: { type: Type.NUMBER },
              accentHex: { type: Type.STRING },
              bgTopHex: { type: Type.STRING },
              bgBottomHex: { type: Type.STRING },
              moodKeyword: { type: Type.STRING },
              characterType: { type: Type.STRING },
              characterAction: { type: Type.STRING },
            },
            required: [
              "sceneNumber",
              "headline",
              "caption",
              "visualPrompt",
              "narration",
              "durationSec",
              "characterType",
            ],
          },
        },
      },
      required: ["title", "hook", "fullNarration", "scenes"],
    };

    let structuredRes;
    try {
      structuredRes = await withTimeout(
        geminiClient.models.generateContent({
          model: "gemini-3.5-flash-lite",
          contents: structurePrompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: videoSchema,
          },
        }),
        22000,
        "VideoPlan-Lite"
      );
    } catch {
      structuredRes = await withTimeout(
        geminiClient.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: structurePrompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: videoSchema,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
        14000,
        "VideoPlan-Hydrogen"
      );
    }

    const parsed = safeParseJsonObject<{
      title?: string;
      hook?: string;
      fullNarration?: string;
      hashtags?: string;
      scenes?: StoredMediaScene[];
    }>(structuredRes.text || "");

    const rawScenes =
      Array.isArray(parsed?.scenes) && parsed!.scenes.length > 0
        ? parsed!.scenes.slice(0, 14)
        : [
            {
              sceneNumber: 1,
              headline: cleanTopic.slice(0, 40),
              caption: "Watch till the end!",
              visualPrompt: `Cinematic opening shot of ${cleanTopic}`,
              narration: `${cleanTopic}.`,
              durationSec: 5,
              accentHex: "#14B8A6",
              bgTopHex: "#0F172A",
              bgBottomHex: "#020617",
              moodKeyword: "tech",
              characterType: cleanCharacterStyle === "auto" ? "storyteller_default" : cleanCharacterStyle,
              characterAction: "Presenting story opening",
            },
          ];

    const perSceneFallbackSec = Math.max(
      4,
      Math.min(18, Math.round((cleanDurationMin * 60) / Math.max(1, rawScenes.length)))
    );
    const cleanScenes: StoredMediaScene[] = rawScenes.map((sc, idx) => ({
      sceneNumber: idx + 1,
      headline: String(sc.headline || `Scene ${idx + 1}`).trim().slice(0, 80),
      caption: String(sc.caption || sc.narration || "").trim().slice(0, 140),
      visualPrompt: String(sc.visualPrompt || cleanTopic).trim().slice(0, 320),
      narration: String(sc.narration || sc.caption || "").trim().slice(0, 380),
      durationSec: clampNum(sc.durationSec, 3, 25, perSceneFallbackSec),
      accentHex: safeHex(sc.accentHex, "#14B8A6"),
      bgTopHex: safeHex(sc.bgTopHex, "#0F172A"),
      bgBottomHex: safeHex(sc.bgBottomHex, "#042F2E"),
      moodKeyword: String(sc.moodKeyword || "cinematic").trim().slice(0, 30),
      characterType: String(
        sc.characterType || (cleanCharacterStyle === "auto" ? "storyteller_default" : cleanCharacterStyle)
      )
        .trim()
        .slice(0, 40),
      characterAction: String(sc.characterAction || "").trim().slice(0, 80) || undefined,
    }));

    const videoTitle = String(parsed?.title || cleanTopic).trim().slice(0, 90);
    const viralHook = String(parsed?.hook || cleanScenes[0]?.caption || "").trim().slice(0, 200);
    const fullNarration = String(
      parsed?.fullNarration || cleanScenes.map((s) => s.narration).join(" ")
    )
      .trim()
      .slice(0, 3200);

    const db = readDb();
    if (!db.mediaProjects) db.mediaProjects = [];

    const [voiceRes] = await Promise.all([
      synthesizePerSceneSpeechWav({
        scenes: cleanScenes,
        languageHint: cleanLang,
        voiceCharacterId: resolvedVoiceChar.id,
      }),
      populateSceneDirectImages({
        db,
        scenes: cleanScenes,
        aspectRatio: cleanAspectRatio,
        topic: cleanTopic,
        imageSourceMode: cleanImageSourceMode,
        imageToolUrl: cleanImageToolUrl,
        ownerEmail: params.ownerEmail,
      }),
    ]);

    cleanScenes.forEach((sc, idx) => {
      sc.audioDurationSec = voiceRes.sceneDurations[idx] || sc.durationSec || 5;
    });

    let voiceoverAudioUrl: string | undefined;
    if (voiceRes.wavBase64) {
      voiceoverAudioUrl = saveBufferToMediaStore(
        db,
        Buffer.from(voiceRes.wavBase64, "base64"),
        "audio/wav",
        `voiceover_${Date.now()}.wav`,
        params.ownerEmail
      );
    }

    const readableScript = [
      `TITLE: ${videoTitle}`,
      `FORMAT: ${cleanFormat.toUpperCase()} (${cleanAspectRatio}) | DURATION: ${cleanDurationMin} min | LANGUAGE: ${cleanLang}`,
      `VOICE CHARACTER: ${resolvedVoiceChar.name} (${cleanVoiceSpeed}x) | CAPTIONS: ${cleanShowCaptions ? "ON" : "OFF"}`,
      cleanYoutubeUrl ? `SOURCE LINK: ${cleanYoutubeUrl}` : "",
      `VIRAL HOOK: ${viralHook}`,
      "",
      ...cleanScenes.map(
        (s) =>
          `[Scene ${s.sceneNumber} · ${s.audioDurationSec || s.durationSec}s · Character: ${s.characterType}] ${s.headline}\nCaption: ${s.caption}\nVisual: ${s.visualPrompt}\nVoiceover: ${s.narration}`
      ),
      parsed?.hashtags ? `\nHASHTAGS: ${parsed.hashtags}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const project: StoredMediaProject = {
      id: `mp_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      type: "video",
      videoFormat: cleanFormat,
      topic: cleanTopic,
      ...(cleanYoutubeUrl ? { youtubeUrl: cleanYoutubeUrl } : {}),
      aspectRatio: cleanAspectRatio,
      language: cleanLang,
      durationMinutes: cleanDurationMin,
      showCaptions: cleanShowCaptions,
      characterStyle: cleanCharacterStyle,
      voiceCharacterId: resolvedVoiceChar.id,
      voiceCharacterName: resolvedVoiceChar.name,
      voiceSpeed: cleanVoiceSpeed,
      imageSourceMode: cleanImageSourceMode,
      ...(cleanImageToolUrl ? { imageToolUrl: cleanImageToolUrl } : {}),
      title: videoTitle,
      hook: viralHook,
      promptOrScript: readableScript,
      fullNarration,
      scenes: cleanScenes,
      ...(voiceoverAudioUrl ? { voiceoverAudioUrl } : {}),
      createdBy: params.ownerEmail,
      createdAt: new Date().toISOString(),
    };

    db.mediaProjects.unshift(project);
    db.mediaProjects = db.mediaProjects.slice(0, 200);
    writeDb(db);

    return {
      ...project,
      ...(voiceRes.wavBase64 ? { voiceoverAudioBase64: voiceRes.wavBase64 } : {}),
    };
  }

  app.post("/api/media-studio", requireAuth, async (req: AuthedRequest, res) => {
    const {
      type = "video",
      videoFormat = "short",
      topic = "",
      youtubeUrl = "",
      aspectRatio = "9:16",
      language = "Urdu",
      durationMinutes = 0.5,
      showCaptions = true,
      characterStyle = "auto",
      voiceCharacterId = "zoya_storyteller",
      voiceSpeed = 1.0,
      imageSourceMode = "backend_scene_art",
      imageToolUrl = "",
    } = req.body ?? {};
    const cleanType = type === "photo" ? "photo" : "video";
    const cleanFormat: VideoFormatMode = videoFormat === "long" ? "long" : "short";
    const detectedUrl = extractFirstUrl(String(youtubeUrl || "")) || extractFirstUrl(String(topic || ""));
    const cleanYoutubeUrl = detectedUrl && isYouTubeUrl(detectedUrl) ? detectedUrl.slice(0, 400) : String(youtubeUrl || "").trim().slice(0, 400);
    const cleanTopic = String(topic || cleanYoutubeUrl || "").trim().slice(0, 350);
    const cleanAspectRatio: "1:1" | "16:9" | "9:16" =
      aspectRatio === "16:9" || aspectRatio === "1:1" ? aspectRatio : cleanType === "photo" ? "1:1" : cleanFormat === "long" ? "16:9" : "9:16";

    if (!cleanTopic && !cleanYoutubeUrl) {
      return res.status(400).json({ error: "Please enter a topic or paste a YouTube video link." });
    }

    try {
      if (!geminiClient) {
        throw new Error("AI service is not configured.");
      }

      if (cleanType === "video") {
        const project = await generateFullVideoProjectForUser({
          ownerEmail: req.user!.email,
          topic: cleanTopic,
          youtubeUrl: cleanYoutubeUrl,
          videoFormat: cleanFormat,
          aspectRatio: cleanAspectRatio,
          language,
          durationMinutes,
          showCaptions,
          characterStyle,
          voiceCharacterId,
          voiceSpeed,
          imageSourceMode,
          imageToolUrl,
        });
        return res.status(201).json({ project });
      }

      // PHOTO / POSTER ARTWORK GENERATOR
      const photoSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          headline: { type: Type.STRING },
          subheadline: { type: Type.STRING },
          badge: { type: Type.STRING },
          bgTopHex: { type: Type.STRING },
          bgBottomHex: { type: Type.STRING },
          accentHex: { type: Type.STRING },
          secondaryHex: { type: Type.STRING },
          motif: { type: Type.STRING },
          promptsText: { type: Type.STRING },
        },
        required: ["title", "headline", "subheadline", "bgTopHex", "bgBottomHex", "accentHex", "secondaryHex", "motif", "promptsText"],
      };

      const photoPrompt = [
        `Design an eye-catching ${cleanAspectRatio} visual poster / thumbnail artwork specification AND 3 pro AI photography prompts for: "${cleanTopic}".`,
        `Choose a visual motif from: aurora, cybergrid, bokeh, sunburst, waves, geometric.`,
        `Make headline punchy (3-7 words) and subheadline descriptive (6-14 words).`,
      ].join("\n\n");

      let photoRes;
      try {
        photoRes = await withTimeout(
          geminiClient.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: photoPrompt,
            config: {
              responseMimeType: "application/json",
              responseSchema: photoSchema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
          15000,
          "PhotoStudio-Hydrogen"
        );
      } catch {
        photoRes = await withTimeout(
          geminiClient.models.generateContent({
            model: "gemini-3.5-flash-lite",
            contents: photoPrompt,
            config: {
              responseMimeType: "application/json",
              responseSchema: photoSchema,
            },
          }),
          12000,
          "PhotoStudio-Lite"
        );
      }

      const parsedPhoto = safeParseJsonObject<{
        title?: string;
        headline?: string;
        subheadline?: string;
        badge?: string;
        bgTopHex?: string;
        bgBottomHex?: string;
        accentHex?: string;
        secondaryHex?: string;
        motif?: string;
        promptsText?: string;
      }>(photoRes.text || "");

      const rawMotif = String(parsedPhoto?.motif || "aurora").toLowerCase();
      const validMotif: StoredMediaArtSpec["motif"] =
        rawMotif === "cybergrid" || rawMotif === "bokeh" || rawMotif === "sunburst" || rawMotif === "waves" || rawMotif === "geometric"
          ? rawMotif
          : "aurora";

      const artSpec: StoredMediaArtSpec = {
        headline: String(parsedPhoto?.headline || cleanTopic).trim().slice(0, 70),
        subheadline: String(parsedPhoto?.subheadline || "AI Studio Visual Composition").trim().slice(0, 140),
        badge: String(parsedPhoto?.badge || "SM AI STUDIO").trim().slice(0, 28),
        bgTopHex: safeHex(parsedPhoto?.bgTopHex, "#0F172A"),
        bgBottomHex: safeHex(parsedPhoto?.bgBottomHex, "#064E3B"),
        accentHex: safeHex(parsedPhoto?.accentHex, "#14B8A6"),
        secondaryHex: safeHex(parsedPhoto?.secondaryHex, "#38BDF8"),
        motif: validMotif,
        aspectRatio: cleanAspectRatio,
      };

      const db = readDb();
      if (!db.mediaProjects) db.mediaProjects = [];

      const project: StoredMediaProject = {
        id: `mp_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        type: "photo",
        topic: cleanTopic,
        aspectRatio: cleanAspectRatio,
        title: String(parsedPhoto?.title || cleanTopic).trim().slice(0, 70),
        promptOrScript: String(parsedPhoto?.promptsText || `Photorealistic 8K composition of ${cleanTopic}`).trim(),
        artSpec,
        createdBy: req.user!.email,
        createdAt: new Date().toISOString(),
      };

      db.mediaProjects.unshift(project);
      db.mediaProjects = db.mediaProjects.slice(0, 200);
      writeDb(db);

      return res.status(201).json({ project });
    } catch (err) {
      return res.status(503).json({
        error: formatCleanGeminiError(err, "AI Media Studio abhi busy hai — 5 seconds baad Retry karein."),
      });
    }
  });

  // Update or regenerate a single scene's direct image (via custom tool link, backend AI art, or user upload)
  app.post("/api/media-studio/:id/scene/:sceneNumber/image", requireAuth, async (req: AuthedRequest, res) => {
    const db = readDb();
    const proj = (db.mediaProjects || []).find((p) => p.id === req.params.id);
    if (!proj) {
      return res.status(404).json({ error: "Media project not found." });
    }
    if (proj.createdBy !== req.user!.email && req.user!.role !== "admin") {
      return res.status(403).json({ error: "Permission denied." });
    }
    const targetNum = Number(req.params.sceneNumber);
    const scene = (proj.scenes || []).find((s) => s.sceneNumber === targetNum);
    if (!scene) {
      return res.status(404).json({ error: "Scene not found." });
    }

    const { imageBase64, imageToolUrl, customPrompt } = req.body ?? {};
    const ratio: "9:16" | "16:9" | "1:1" =
      proj.aspectRatio === "16:9" || proj.aspectRatio === "1:1" ? proj.aspectRatio : "9:16";

    try {
      if (typeof imageBase64 === "string" && imageBase64.startsWith("data:image/")) {
        const match = imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!match || !match[2] || match[2].length > 8_000_000) {
          return res.status(400).json({ error: "Invalid image upload." });
        }
        const mime = match[1].toLowerCase();
        const ext = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : mime.includes("svg") ? "svg" : "png";
        scene.imageUrl = saveBufferToMediaStore(
          db,
          Buffer.from(match[2], "base64"),
          mime,
          `scene_upload_${targetNum}_${Date.now()}.${ext}`,
          req.user!.email
        );
        scene.imageSource = "custom_upload";
        writeDb(db);
        return res.json({ project: proj });
      }

      if (typeof customPrompt === "string" && customPrompt.trim()) {
        scene.visualPrompt = customPrompt.trim().slice(0, 320);
      }

      const activeToolUrl = String(imageToolUrl || proj.imageToolUrl || "").trim();
      const mode: VideoImageSourceMode = activeToolUrl ? "custom_tool_link" : "backend_scene_art";

      await populateSceneDirectImages({
        db,
        scenes: [scene],
        aspectRatio: ratio,
        topic: proj.topic,
        imageSourceMode: mode,
        imageToolUrl: activeToolUrl,
        ownerEmail: req.user!.email,
      });

      writeDb(db);
      return res.json({ project: proj });
    } catch (err) {
      return res.status(503).json({
        error: formatCleanGeminiError(err, "Could not update scene image."),
      });
    }
  });

  app.post("/api/media-studio/:id/retry-voice", requireAuth, async (req: AuthedRequest, res) => {
    const db = readDb();
    const proj = (db.mediaProjects || []).find((p) => p.id === req.params.id);
    if (!proj) {
      return res.status(404).json({ error: "Media project not found." });
    }
    if (proj.createdBy !== req.user!.email && req.user!.role !== "admin") {
      return res.status(403).json({ error: "Permission denied." });
    }
    const { voiceCharacterId, language, voiceSpeed } = req.body ?? {};
    const activeCharacterId = String(voiceCharacterId || proj.voiceCharacterId || "zoya_storyteller");
    const activeLang = String(language || proj.language || "Urdu");
    const activeSpeed = voiceSpeed !== undefined ? clampVoiceSpeed(voiceSpeed) : proj.voiceSpeed || 1.0;

    try {
      let voiceWavBase64: string | undefined;
      if (proj.scenes && proj.scenes.length > 0) {
        const resVoice = await synthesizePerSceneSpeechWav({
          scenes: proj.scenes,
          languageHint: activeLang,
          voiceCharacterId: activeCharacterId,
        });
        voiceWavBase64 = resVoice.wavBase64;
        proj.scenes.forEach((sc, idx) => {
          sc.audioDurationSec = resVoice.sceneDurations[idx] || sc.durationSec || 5;
        });
      } else {
        const textForVoice = proj.fullNarration || proj.promptOrScript || proj.topic;
        voiceWavBase64 = await synthesizeLongAiSpeechWav(textForVoice, activeLang, activeCharacterId);
      }

      if (!voiceWavBase64) {
        return res.status(503).json({
          error: "AI voice service abhi busy hai — 5 seconds baad dobara try karein.",
        });
      }
      const voiceoverAudioUrl = saveBufferToMediaStore(
        db,
        Buffer.from(voiceWavBase64, "base64"),
        "audio/wav",
        `voiceover_${Date.now()}.wav`,
        req.user!.email
      );
      const resolvedChar = resolveVoiceCharacter(activeCharacterId);
      proj.voiceoverAudioUrl = voiceoverAudioUrl;
      proj.voiceCharacterId = resolvedChar.id;
      proj.voiceCharacterName = resolvedChar.name;
      proj.language = activeLang;
      proj.voiceSpeed = activeSpeed;
      writeDb(db);
      return res.json({
        project: {
          ...proj,
          voiceoverAudioBase64: voiceWavBase64,
        },
      });
    } catch (err) {
      return res.status(503).json({
        error: formatCleanGeminiError(err, "Voice synthesis retry failed — try again in a few seconds."),
      });
    }
  });

  app.post("/api/media-studio/transform-image", requireAuth, async (req: AuthedRequest, res) => {
    const { imageBase64, style = "cinematic", prompt = "" } = req.body ?? {};
    const cleanStyle = String(style || "cinematic").trim();
    const cleanPrompt = String(prompt || `Enhance & transform photo in ${cleanStyle} style`).trim().slice(0, 350);

    try {
      if (!geminiClient) {
        throw new Error("AI service is not configured.");
      }

      // Extract inline image data if client uploaded/passed a data URL
      let inlineImagePart: { inlineData: { data: string; mimeType: string } } | null = null;
      if (typeof imageBase64 === "string" && imageBase64.startsWith("data:image/")) {
        const match = imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (match && match[2] && match[2].length < 8_000_000) {
          inlineImagePart = {
            inlineData: {
              mimeType: match[1].toLowerCase(),
              data: match[2],
            },
          };
        }
      }

      const styleDefaults = PHOTO_STYLE_DEFAULTS[cleanStyle] || PHOTO_STYLE_DEFAULTS.cinematic;
      const filterSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          notes: { type: Type.STRING },
          brightness: { type: Type.NUMBER },
          contrast: { type: Type.NUMBER },
          saturate: { type: Type.NUMBER },
          sepia: { type: Type.NUMBER },
          hueRotate: { type: Type.NUMBER },
          warmth: { type: Type.NUMBER },
          vignette: { type: Type.NUMBER },
          grain: { type: Type.NUMBER },
          tintHex: { type: Type.STRING },
          tintOpacity: { type: Type.NUMBER },
          cinemaBars: { type: Type.BOOLEAN },
          overlayCaption: { type: Type.STRING },
        },
        required: ["title", "notes", "brightness", "contrast", "saturate", "vignette", "tintHex", "tintOpacity"],
      };

      const aiTextInstruction = [
        inlineImagePart
          ? `Analyze the uploaded gallery photo carefully (lighting, shadows, skin/subject tone, colors, background).`
          : `Prepare precision color grading and visual retouching parameters.`,
        `Target Style Preset: "${cleanStyle}"`,
        `User Edit Request: "${cleanPrompt}"`,
        `Return exact photo editing parameters tailored to this photo:`,
        `- brightness (70 to 140, 100 neutral), contrast (75 to 150, 100 neutral), saturate (0 to 175, 100 neutral), sepia (0 to 70), hueRotate (-45 to 45), warmth (-35 to 45), vignette (0 to 80), grain (0 to 35), tintHex (#RRGGBB), tintOpacity (0.0 to 0.35), cinemaBars (boolean).`,
        `- Only set overlayCaption (max 40 chars) if the user explicitly asked to add text/title on the photo, otherwise keep overlayCaption empty string "".`,
        `- In notes, explain in natural Urdu/English what color grading & look improvements were applied to their photo.`,
      ].join("\n");

      const contents = inlineImagePart
        ? { parts: [inlineImagePart, { text: aiTextInstruction }] }
        : aiTextInstruction;

      let response;
      try {
        response = await withTimeout(
          geminiClient.models.generateContent({
            model: "gemini-4-hydrogen",
            contents,
            config: {
              responseMimeType: "application/json",
              responseSchema: filterSchema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
          16000,
          "TransformImage-Hydrogen"
        );
      } catch {
        response = await withTimeout(
          geminiClient.models.generateContent({
            model: "gemini-3.5-flash-lite",
            contents,
            config: {
              responseMimeType: "application/json",
              responseSchema: filterSchema,
            },
          }),
          12000,
          "TransformImage-Lite"
        );
      }

      const parsed = safeParseJsonObject<Partial<StoredMediaFilterParams> & { title?: string; notes?: string }>(
        response.text || ""
      );

      const filterParams: StoredMediaFilterParams = {
        brightness: clampNum(parsed?.brightness, 65, 145, styleDefaults.brightness),
        contrast: clampNum(parsed?.contrast, 70, 155, styleDefaults.contrast),
        saturate: clampNum(parsed?.saturate, 0, 180, styleDefaults.saturate),
        sepia: clampNum(parsed?.sepia, 0, 80, styleDefaults.sepia),
        hueRotate: clampNum(parsed?.hueRotate, -50, 50, styleDefaults.hueRotate),
        warmth: clampNum(parsed?.warmth, -35, 45, styleDefaults.warmth),
        vignette: clampNum(parsed?.vignette, 0, 85, styleDefaults.vignette),
        grain: clampNum(parsed?.grain, 0, 38, styleDefaults.grain),
        tintHex: safeHex(parsed?.tintHex, styleDefaults.tintHex),
        tintOpacity: clampNum(parsed?.tintOpacity, 0, 0.36, styleDefaults.tintOpacity),
        cinemaBars: typeof parsed?.cinemaBars === "boolean" ? parsed.cinemaBars : styleDefaults.cinemaBars,
        overlayCaption: String(parsed?.overlayCaption || "").trim().slice(0, 48) || undefined,
      };

      const db = readDb();
      if (!db.mediaProjects) db.mediaProjects = [];

      const project: StoredMediaProject = {
        id: `mp_tr_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        type: "transform",
        topic: cleanPrompt,
        title: String(parsed?.title || `${cleanStyle.replace(/_/g, " ").toUpperCase()} Photo Edit`).trim().slice(0, 70),
        promptOrScript: String(parsed?.notes || `Applied ${cleanStyle} AI color grading & retouching.`).trim(),
        filterParams,
        sourceImage: inlineImagePart ? "Gallery Photo" : "Studio Image",
        targetStyle: cleanStyle,
        createdBy: req.user!.email,
        createdAt: new Date().toISOString(),
      };

      db.mediaProjects.unshift(project);
      db.mediaProjects = db.mediaProjects.slice(0, 200);
      writeDb(db);

      return res.status(201).json({ project });
    } catch (err) {
      return res.status(503).json({
        error: formatCleanGeminiError(err, "Image transformer abhi busy hai — please dobara try karein."),
      });
    }
  });

  app.delete("/api/media-studio/:id", requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id || "");
    const db = readDb();
    if (!db.mediaProjects) db.mediaProjects = [];
    const target = db.mediaProjects.find((p) => p.id === id);
    if (!target) return res.status(404).json({ error: "Project not found." });
    if (req.user!.role !== "admin" && target.createdBy !== req.user!.email) {
      return res.status(403).json({ error: "You can only delete your own projects." });
    }
    db.mediaProjects = db.mediaProjects.filter((p) => p.id !== id);
    writeDb(db);
    res.json({ ok: true, id });
  });

  // Explicit User AI -> Admin AI Handoff with Full User ID
  app.post("/api/ai/escalate-to-admin", requireAuth, (req: AuthedRequest, res) => {
    const { message, note } = req.body ?? {};
    const cleanMsg = String(message || note || "").trim().slice(0, 1500);
    if (!cleanMsg) {
      return res.status(400).json({ error: "Please write your message for the Admin." });
    }
    const db = readDb();
    const user = db.users.find((u) => u.email === req.user!.email);
    if (!user) {
      return res.status(404).json({ error: "User profile not found." });
    }
    const username = resolveUserUsername(user);
    const now = new Date().toISOString();
    const confirmReply = `Ji ${user.name}! Aapka message aapki poori User ID (${user.id} · ${user.name} · @${username}) ke sath seedha Admin ke AI Chatbot ko forward kar diya gaya hai. Admin isay dekh kar foran handle karenge.`;

    if (!db.pendingUserAiInquiries) db.pendingUserAiInquiries = [];
    const inquiry: StoredUserAiInquiry = {
      id: `inq_${crypto.randomBytes(6).toString("hex")}`,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userUsername: username,
      userPhone: user.phone,
      question: cleanMsg,
      aiReply: confirmReply,
      escalatedToAdmin: true,
      status: "pending",
      createdAt: now,
    };
    db.pendingUserAiInquiries.unshift(inquiry);
    if (db.pendingUserAiInquiries.length > 120) {
      db.pendingUserAiInquiries.length = 120;
    }

    const userMsgId = `ai_u_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    const modelMsgId = `ai_m_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
    appendAiChatRecord(db, user.email, "user", [
      {
        id: userMsgId,
        role: "user",
        text: cleanMsg,
        botType: "user",
        createdAt: now,
      },
      {
        id: modelMsgId,
        role: "model",
        text: confirmReply,
        botType: "user",
        forwardedToAdmin: true,
        createdAt: new Date(Date.now() + 1).toISOString(),
      },
    ]);

    writeDb(db);
    sendToEmail(ADMIN_EMAIL, {
      type: "admin:ai_inquiry",
      inquiry,
      pendingCount: db.pendingUserAiInquiries.filter((i) => i.status === "pending").length,
    });

    return res.json({
      ok: true,
      reply: confirmReply,
      forwardedToAdmin: true,
      userMsgId,
      modelMsgId,
      inquiry,
    });
  });

  app.post("/api/ai/assistant", requireAuth, async (req: AuthedRequest, res) => {
    const { question, history, speakReply = false, escalateToAdmin = false } = req.body ?? {};
    const cleanQuestion = String(question || "").trim().slice(0, 1500);
    if (!cleanQuestion) {
      return res.status(400).json({ error: "Please write your question for Asad AI." });
    }

    try {
      const db = readDb();
      const user = db.users.find((u) => u.email === req.user!.email);
      const adminOnlineNow = isUserOnline(ADMIN_EMAIL);
      const shouldEscalate =
        Boolean(escalateToAdmin) || (req.user!.role !== "admin" && wantsAdminEscalation(cleanQuestion));

      const isResearchQuery =
        /\b(viral|trending|trend|research|youtube|tiktok)\b/i.test(cleanQuestion) &&
        /\b(research|trending|viral|aaj kal|today|kya chal)\b/i.test(cleanQuestion);

      let reply: string;
      let sources: Array<{ title: string; uri: string }> | undefined;
      let videoProject: (StoredMediaProject & { voiceoverAudioBase64?: string }) | undefined;

      const lowerQ = cleanQuestion.toLowerCase();
      const videoIntent = detectChatbotVideoIntent(cleanQuestion);
      const isPhotoCmd = lowerQ.startsWith("/image") || lowerQ.includes("generate photo") || lowerQ.includes("image prompt");
      const isTransformCmd = lowerQ.startsWith("/transform") || lowerQ.includes("transform image") || lowerQ.includes("transform photo");

      if (videoIntent.isVideoRequest) {
        videoProject = await generateFullVideoProjectForUser({
          ownerEmail: req.user!.email,
          topic: videoIntent.topic,
          youtubeUrl: videoIntent.youtubeUrl,
          videoFormat: videoIntent.videoFormat,
          aspectRatio: videoIntent.aspectRatio,
          language: videoIntent.language,
        });
        const sceneCount = videoProject.scenes?.length || 1;
        reply = [
          `Aapki complete AI Video tayyar hai: **${videoProject.title}**`,
          `• Format: ${videoProject.videoFormat === "long" ? "Long-Form (16:9)" : "Short / Reel (9:16)"} | Language: ${videoProject.language}`,
          `• Scenes: ${sceneCount} direct visuals + AI Voiceover (${videoProject.voiceCharacterName || "Zoya"}) ready hai.`,
          `• Hook: "${videoProject.hook || videoProject.topic}"`,
          `Neeche **"Open & Render Video in Studio"** button par click karke foran preview aur MP4 export karein.`,
        ].join("\n");
      } else if (isPhotoCmd || isTransformCmd) {
        const mediaType = isPhotoCmd ? "photo" : "transform";
        const targetTopic = cleanQuestion.replace(/^\/(video|image|transform)\s*/i, "").trim() || "Viral AI Media Studio Project";
        const promptText =
          mediaType === "photo"
            ? `Create 3 professional photorealistic AI image generation prompts for: "${targetTopic}".`
            : `Transform concept into professional cinematic artistic style for: "${targetTopic}".`;

        if (!geminiClient) {
          throw new Error("AI service is not configured.");
        }
        let genRes;
        try {
          genRes = await withTimeout(
            geminiClient.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: promptText,
              config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
            }),
            16000,
            "ChatMedia-Hydrogen"
          );
        } catch {
          genRes = await withTimeout(
            geminiClient.models.generateContent({
              model: "gemini-3.5-flash-lite",
              contents: promptText,
            }),
            12000,
            "ChatMedia-Lite"
          );
        }

        const generatedText = genRes.text || "Generated successfully.";
        reply = `AI Media Studio Generated (${mediaType.toUpperCase()}):\n\n${generatedText}\n\n*(Saved to your Media Studio projects library.)*`;

        if (user) {
          if (!db.mediaProjects) db.mediaProjects = [];
          const proj: StoredMediaProject = {
            id: `mp_chat_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
            type: mediaType,
            topic: targetTopic,
            title: targetTopic.slice(0, 60),
            promptOrScript: generatedText,
            createdBy: user.email,
            createdAt: new Date().toISOString(),
          };
          db.mediaProjects.unshift(proj);
        }
      } else if (isResearchQuery) {
        const plat = cleanQuestion.toLowerCase().includes("youtube") && !cleanQuestion.toLowerCase().includes("tiktok")
          ? "youtube"
          : cleanQuestion.toLowerCase().includes("tiktok") && !cleanQuestion.toLowerCase().includes("youtube")
          ? "tiktok"
          : "both";
        const researched = await runLiveViralResearch({ platform: plat, topic: cleanQuestion });
        reply = researched.report;
        sources = researched.sources;
      } else {
        reply = await generateUrduAiReply({
          db,
          userName: req.user!.name,
          userQuestion: cleanQuestion,
          history: Array.isArray(history) ? history : undefined,
        });
      }

      reply = stripUnwantedSalamGreeting(reply, cleanQuestion);

      if (shouldEscalate && user) {
        const username = resolveUserUsername(user);
        reply = `${reply}\n\n[Forwarded to Admin AI]: Aapki poori ID (${user.id} · ${user.name} · @${username}) ke sath aapka message Admin ke AI Chatbot ko deliver kar diya gaya hai.`;
      }

      const now = new Date().toISOString();
      if (user && req.user!.role !== "admin") {
        if (!db.pendingUserAiInquiries) db.pendingUserAiInquiries = [];
        const inq: StoredUserAiInquiry = {
          id: `inq_${crypto.randomBytes(6).toString("hex")}`,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          userUsername: resolveUserUsername(user),
          userPhone: user.phone,
          question: cleanQuestion,
          aiReply: reply,
          escalatedToAdmin: shouldEscalate,
          status: "pending",
          createdAt: now,
        };
        db.pendingUserAiInquiries.unshift(inq);
        if (db.pendingUserAiInquiries.length > 120) {
          db.pendingUserAiInquiries.length = 120;
        }
        sendToEmail(ADMIN_EMAIL, {
          type: "admin:ai_inquiry",
          inquiry: inq,
          pendingCount: db.pendingUserAiInquiries.filter((i) => i.status === "pending").length,
        });
      }

      let userMsgId: string | undefined;
      let modelMsgId: string | undefined;
      const latestDb = readDb();
      const targetUser = latestDb.users.find((u) => u.email === req.user!.email);
      if (targetUser) {
        userMsgId = `ai_u_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
        modelMsgId = `ai_m_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
        const storableProject = videoProject
          ? { ...videoProject, voiceoverAudioBase64: undefined }
          : undefined;
        appendAiChatRecord(latestDb, targetUser.email, "user", [
          {
            id: userMsgId,
            role: "user",
            text: cleanQuestion,
            botType: "user",
            createdAt: now,
          },
          {
            id: modelMsgId,
            role: "model",
            text: reply,
            botType: "user",
            forwardedToAdmin: shouldEscalate,
            ...(storableProject ? { videoProject: storableProject } : {}),
            ...(sources?.length ? { sources } : {}),
            createdAt: new Date(Date.now() + 1).toISOString(),
          },
        ]);
        const analytics = ensureUserAnalytics(targetUser);
        analytics.aiQuestionsAsked += 1;
        analytics.lastActiveAt = now;
        if (!isResearchQuery && !videoIntent.isVideoRequest && (isPhotoCmd || isTransformCmd) && db.mediaProjects?.length) {
          latestDb.mediaProjects = db.mediaProjects;
        }
        if (db.pendingUserAiInquiries?.length) {
          latestDb.pendingUserAiInquiries = db.pendingUserAiInquiries;
        }
        writeDb(latestDb);
      }

      const audioBase64 = speakReply ? await synthesizeAiSpeechWav(reply) : undefined;

      return res.json({
        reply,
        forwardedToAdmin: shouldEscalate,
        userMsgId,
        modelMsgId,
        ...(videoProject ? { videoProject } : {}),
        ...(sources?.length ? { sources } : {}),
        ...(audioBase64 ? { audioBase64 } : {}),
        adminOnline: adminOnlineNow,
        user: targetUser ? sanitizeUser(targetUser) : undefined,
      });
    } catch (err) {
      const fallbackReply = formatCleanGeminiError(
        err,
        "Asad AI abhi high demand par hai — please 5 seconds baad dobara try karein!"
      );
      return res.json({
        reply: fallbackReply,
        forwardedToAdmin: false,
        adminOnline: isUserOnline(ADMIN_EMAIL),
      });
    }
  });

  app.post("/api/ai/assistant-voice", requireAuth, async (req: AuthedRequest, res) => {
    const { audioBase64, mimeType, history, speakReply = true } = req.body ?? {};
    const cleanMime = normalizeAudioMime(mimeType);
    if (!cleanMime) {
      return res.status(400).json({ error: "Unsupported audio format. Use WebM, MP4, MP3, OGG, or WAV." });
    }
    if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
      return res.status(400).json({ error: "No voice recording received." });
    }
    const cleanBase64 = audioBase64.includes(",") ? audioBase64.split(",")[1] : audioBase64.trim();
    const audioBytes = Buffer.from(cleanBase64, "base64");
    if (!audioBytes.length || audioBytes.length > 8 * 1024 * 1024) {
      return res.status(400).json({ error: "Voice recording must be under 8 MB." });
    }

    try {
      const transcript = await transcribeAiVoiceAudio(cleanBase64, cleanMime);
      if (!transcript) {
        return res.status(422).json({
          error: "Could not clearly hear words in the audio. Please speak again clearly.",
        });
      }

      const db = readDb();
      const user = db.users.find((u) => u.email === req.user!.email);
      const adminOnlineNow = isUserOnline(ADMIN_EMAIL);
      const shouldEscalate = req.user!.role !== "admin" && wantsAdminEscalation(transcript);
      const videoIntent = detectChatbotVideoIntent(transcript);

      let reply: string;
      let videoProject: (StoredMediaProject & { voiceoverAudioBase64?: string }) | undefined;

      if (videoIntent.isVideoRequest) {
        videoProject = await generateFullVideoProjectForUser({
          ownerEmail: req.user!.email,
          topic: videoIntent.topic,
          youtubeUrl: videoIntent.youtubeUrl,
          videoFormat: videoIntent.videoFormat,
          aspectRatio: videoIntent.aspectRatio,
          language: videoIntent.language,
        });
        reply = [
          `Aapki complete AI Video tayyar hai: **${videoProject.title}**`,
          `• Format: ${videoProject.videoFormat === "long" ? "Long-Form (16:9)" : "Short / Reel (9:16)"} | Language: ${videoProject.language}`,
          `Neeche **"Open & Render Video in Studio"** button par click karke video preview aur export karein.`,
        ].join("\n");
      } else {
        reply = await generateUrduAiReply({
          db,
          userName: req.user!.name,
          userQuestion: transcript,
          history: Array.isArray(history) ? history : undefined,
        });
      }

      reply = stripUnwantedSalamGreeting(reply, transcript);

      if (shouldEscalate && user) {
        const username = resolveUserUsername(user);
        reply = `${reply}\n\n[Forwarded to Admin AI]: Aapki poori ID (${user.id} · ${user.name} · @${username}) ke sath aapka voice message Admin ke AI Chatbot ko bhej diya gaya hai.`;
      }

      const now = new Date().toISOString();
      if (user && req.user!.role !== "admin") {
        if (!db.pendingUserAiInquiries) db.pendingUserAiInquiries = [];
        const inq: StoredUserAiInquiry = {
          id: `inq_${crypto.randomBytes(6).toString("hex")}`,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          userUsername: resolveUserUsername(user),
          userPhone: user.phone,
          question: transcript,
          aiReply: reply,
          escalatedToAdmin: shouldEscalate,
          status: "pending",
          createdAt: now,
        };
        db.pendingUserAiInquiries.unshift(inq);
        if (db.pendingUserAiInquiries.length > 120) {
          db.pendingUserAiInquiries.length = 120;
        }
        sendToEmail(ADMIN_EMAIL, {
          type: "admin:ai_inquiry",
          inquiry: inq,
          pendingCount: db.pendingUserAiInquiries.filter((i) => i.status === "pending").length,
        });
      }

      let userMsgId: string | undefined;
      let modelMsgId: string | undefined;
      const latestDb = readDb();
      const targetUser = latestDb.users.find((u) => u.email === req.user!.email);
      if (targetUser) {
        userMsgId = `ai_u_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
        modelMsgId = `ai_m_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
        const storableProject = videoProject
          ? { ...videoProject, voiceoverAudioBase64: undefined }
          : undefined;
        appendAiChatRecord(latestDb, targetUser.email, "user", [
          {
            id: userMsgId,
            role: "user",
            text: transcript,
            botType: "user",
            createdAt: now,
          },
          {
            id: modelMsgId,
            role: "model",
            text: reply,
            botType: "user",
            forwardedToAdmin: shouldEscalate,
            ...(storableProject ? { videoProject: storableProject } : {}),
            createdAt: new Date(Date.now() + 1).toISOString(),
          },
        ]);
        const analytics = ensureUserAnalytics(targetUser);
        analytics.aiQuestionsAsked += 1;
        analytics.lastActiveAt = now;
        if (db.pendingUserAiInquiries?.length) {
          latestDb.pendingUserAiInquiries = db.pendingUserAiInquiries;
        }
        writeDb(latestDb);
      }

      const replyAudioBase64 = speakReply ? await synthesizeAiSpeechWav(reply) : undefined;

      return res.json({
        transcript,
        reply,
        forwardedToAdmin: shouldEscalate,
        userMsgId,
        modelMsgId,
        ...(videoProject ? { videoProject } : {}),
        ...(replyAudioBase64 ? { audioBase64: replyAudioBase64 } : {}),
        adminOnline: adminOnlineNow,
        user: targetUser ? sanitizeUser(targetUser) : undefined,
      });
    } catch (err) {
      const fallbackReply = formatCleanGeminiError(
        err,
        "Voice AI abhi high demand par hai — please 5 seconds baad dobara bol kar try karein!"
      );
      return res.json({
        reply: fallbackReply,
        forwardedToAdmin: false,
        adminOnline: isUserOnline(ADMIN_EMAIL),
      });
    }
  });

  // ---------- Dedicated Admin AI App Controller (Gemini Function Calling) ----------
  const ADMIN_AI_TOOLS: FunctionDeclaration[] = [
    {
      name: "get_platform_state",
      description:
        "Inspect current live SM AUTOMATIONS settings, active theme, version, user counts, and latest release.",
      parameters: { type: Type.OBJECT, properties: {} },
    },
    {
      name: "list_users",
      description:
        "List registered member accounts filtered by status ('all', 'pending', 'active', 'left', 'suspended').",
      parameters: {
        type: Type.OBJECT,
        properties: {
          status: {
            type: Type.STRING,
            description: "Optional status filter: all, pending, active, left, or suspended",
          },
        },
      },
    },
    {
      name: "update_app_appearance_and_settings",
      description:
        "Update live app settings, branding, 25 theme presets, 50 wallpapers, 20 stylish fonts, 10 animation themes, new-user welcome greeting, accent color, announcement banner, custom feature highlight banner, signup/approval/privacy rules, offline AI auto-reply, or recovery code, and push live to all users immediately.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          appName: { type: Type.STRING, description: "Brand title of the app" },
          appTagline: { type: Type.STRING, description: "Subtitle / tagline shown on auth & settings" },
          welcomeMessage: { type: Type.STRING, description: "New user welcome greeting (e.g. 'Welcome to the app made by Asad Kharal')" },
          bannerMessage: { type: Type.STRING, description: "Announcement banner message in Updates tab" },
          themeId: {
            type: Type.STRING,
            description:
              "One of: ocean-cobalt, royal-sapphire, crimson-ruby, amber-bronze, plum-violet, emerald-studio, rose-quartz, graphite-steel, frost-mint, sunset-coral, obsidian-dark, midnight-gold, carbon-crimson, forest-night, midnight-indigo, emerald-obsidian, indigo-slate, jade-marble, velvet-plum, solar-amber, wallpaper-cats, wallpaper-dogs, wallpaper-botanical, wallpaper-aurora, wallpaper-minimal",
          },
          fontId: { type: Type.STRING, description: "Font ID e.g. plus-jakarta, outfit, playfair, noto-nastaliq-urdu, amiri, sora" },
          animationThemeId: { type: Type.STRING, description: "Animation theme ID e.g. silk-fade, spring-pop, studio-slide, aurora-breathe, glass-shimmer, magnetic-lift, card-glide, cinema-zoom, gentle-float, crisp-instant" },
          wallpaperId: { type: Type.STRING, description: "Wallpaper preset ID (one of 50 presets e.g. wp-cosmic-aurora, wp-botanical-sage, wp-mesh-cobalt) or none" },
          accentColor: { type: Type.STRING, description: "Hex color like #0369A1" },
          customFeatureBannerTitle: { type: Type.STRING, description: "Optional highlight feature card title shown inside the app" },
          customFeatureBannerBody: { type: Type.STRING, description: "Optional highlight feature card body copy" },
          forceUpdateRequired: { type: Type.BOOLEAN, description: "Whether users must click Update App Now to continue" },
          publicSignupEnabled: { type: Type.BOOLEAN },
          requireAdminApproval: { type: Type.BOOLEAN },
          allowMemberToMemberChat: { type: Type.BOOLEAN },
          aiAutoReplyWhenOffline: { type: Type.BOOLEAN },
          masterRecoveryCode: { type: Type.STRING },
        },
      },
    },
    {
      name: "publish_app_update_and_notify",
      description:
        "Bump the app version, publish a release changelog post, and push an instant 'Update App Now' notification + optional mandatory update lock gate + sound alert to all users.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          version: { type: Type.STRING, description: "Optional explicit version string e.g. 0.2" },
          title: { type: Type.STRING, description: "Update release title" },
          notes: { type: Type.STRING, description: "Detailed changelog or announcement shown to users" },
          forceUpdate: { type: Type.BOOLEAN, description: "If true, lock older client sessions behind Mandatory Update Gate until user clicks Update App Now" },
        },
        required: ["title", "notes"],
      },
    },
    {
      name: "create_studio_video",
      description:
        "Generate a complete ready-to-render AI Studio Video (scene breakdown, TTS voiceover WAV, and direct backend scene visuals) whenever the Admin asks to create a short or long video.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING, description: "Topic or story for the video" },
          youtubeUrl: { type: Type.STRING, description: "Optional source YouTube URL to convert into a video" },
          videoFormat: { type: Type.STRING, description: "'short' (9:16 Reels/Shorts) or 'long' (16:9 YouTube)" },
          language: { type: Type.STRING, description: "Urdu, English, Roman Urdu, Hindi, Arabic, etc." },
          durationMinutes: { type: Type.NUMBER, description: "Target duration e.g. 0.5, 1, 2, 3" },
          voiceCharacterId: { type: Type.STRING, description: "Voiceover character ID e.g. zoya_storyteller, hamza_documentary, zara_english" },
        },
        required: ["topic"],
      },
    },
    {
      name: "manage_user_account",
      description:
        "Approve (with optional days/months/unlimited validity), suspend, or permanently remove a member account by email, phone, name, or userId.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: "Member userId, email, phone, or exact/partial name" },
          action: { type: Type.STRING, description: "One of: approve, suspend, remove" },
          durationUnit: { type: Type.STRING, description: "For approve: unlimited, days, or months" },
          durationValue: { type: Type.INTEGER, description: "Numeric duration when days or months is used" },
        },
        required: ["query", "action"],
      },
    },
    {
      name: "manage_niche_post",
      description:
        "Create or delete a TikTok Automation or YouTube Automation niche post and broadcast it live to all members.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          operation: { type: Type.STRING, description: "create or delete" },
          platform: { type: Type.STRING, description: "tiktok or youtube" },
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          tips: { type: Type.STRING },
          targetAudience: { type: Type.STRING },
          cpmOrRpmNote: { type: Type.STRING },
          nicheId: { type: Type.STRING, description: "Niche ID or title to match when deleting" },
        },
        required: ["operation"],
      },
    },
    {
      name: "create_invite_link",
      description:
        "Create a branded /SM-AUTOMATIONS/SM-XXXXXX-YYYYYY invite link (either personalized for a recipient or return the permanent master link).",
      parameters: {
        type: Type.OBJECT,
        properties: {
          recipientName: { type: Type.STRING },
          targetEmail: { type: Type.STRING },
          targetPhone: { type: Type.STRING },
        },
      },
    },
    {
      name: "send_broadcast_or_dm",
      description:
        "Send a live message from Admin to the public team community chat or as a Direct Message to a specific user.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          target: { type: Type.STRING, description: "'team_community' or a user's name/email/phone" },
          message: { type: Type.STRING },
        },
        required: ["target", "message"],
      },
    },
    {
      name: "generate_ai_studio_prompt",
      description:
        "Generate a clean, copy-ready prompt for Google AI Studio Build whenever the Admin asks for deep source-code UI, new screens, or structural code modifications that live app settings cannot perform directly.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          builderPrompt: {
            type: Type.STRING,
            description: "Detailed instructions written for AI Studio to modify the codebase",
          },
          summary: { type: Type.STRING, description: "Short summary of why this prompt helps" },
        },
        required: ["builderPrompt"],
      },
    },
    {
      name: "get_user_ai_inquiries_report",
      description:
        "Fetch and report all messages and escalations submitted by users to the User AI Chatbot. Includes full User ID, name, username, email, phone, question, AI reply, and status.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          status: {
            type: Type.STRING,
            description: "Optional filter: 'pending', 'all', or 'reviewed'",
          },
        },
      },
    },
    {
      name: "research_viral_trends",
      description:
        "Actively search the live web for what is currently trending & viral on YouTube and TikTok Automation (niches, formats, viral hooks, CPM/RPM) and return grounded research with sources.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          platform: {
            type: Type.STRING,
            description: "One of: tiktok, youtube, or both",
          },
          topic: {
            type: Type.STRING,
            description: "Optional specific niche or angle to research",
          },
        },
      },
    },
  ];

  async function executeAdminToolCall(
    req: express.Request,
    adminUser: StoredUser,
    toolName: string,
    args: Record<string, unknown>,
    executedActions: string[],
    captureBuilderPrompt: (prompt: string) => void,
    captureVideoProject?: (proj: StoredMediaProject & { voiceoverAudioBase64?: string }) => void
  ): Promise<Record<string, unknown>> {
    const db = readDb();

    if (toolName === "get_platform_state") {
      const members = db.users.filter((u) => u.role !== "admin");
      return {
        settings: sanitizePublicPlatformConfig(db.settings),
        availableThemeIds: Object.keys(THEME_PRIMARY_HEX_MAP),
        userStats: {
          totalMembers: members.length,
          activeMembers: members.filter((u) => u.status === "active" && !isUserAccessExpired(u)).length,
          pendingMembers: members.filter((u) => u.status === "pending").length,
          suspendedMembers: members.filter((u) => u.status === "suspended").length,
          onlineMembers: members.filter((u) => isUserOnline(u.email)).length,
        },
        nichesCount: db.niches.length,
        latestUpdate: db.appUpdates[0] || null,
      };
    }

    if (toolName === "list_users") {
      const filterStatus = String(args.status || "all").toLowerCase();
      const users = db.users
        .filter((u) => u.role !== "admin")
        .filter((u) => (filterStatus === "all" ? true : u.status === filterStatus))
        .slice(0, 40)
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          age: u.age,
          gender: u.gender,
          status: u.status,
          online: isUserOnline(u.email),
          accessExpiresAt: u.accessExpiresAt || "unlimited",
        }));
      return { count: users.length, users };
    }

    if (toolName === "create_studio_video") {
      const vidTopic = String(args.topic || "Viral AI Studio Video").trim().slice(0, 350);
      const vidFormat = args.videoFormat === "long" ? "long" : "short";
      const vidLang = String(args.language || "Urdu").trim().slice(0, 40);
      const proj = await generateFullVideoProjectForUser({
        ownerEmail: adminUser.email,
        topic: vidTopic,
        youtubeUrl: typeof args.youtubeUrl === "string" ? args.youtubeUrl : undefined,
        videoFormat: vidFormat,
        aspectRatio: vidFormat === "long" ? "16:9" : "9:16",
        language: vidLang,
        durationMinutes: typeof args.durationMinutes === "number" ? args.durationMinutes : undefined,
        voiceCharacterId: typeof args.voiceCharacterId === "string" ? args.voiceCharacterId : undefined,
      });
      if (captureVideoProject) {
        captureVideoProject(proj);
      }
      executedActions.push(`Created ${vidFormat.toUpperCase()} Studio Video: "${proj.title}"`);
      return {
        ok: true,
        projectId: proj.id,
        title: proj.title,
        scenesCount: proj.scenes?.length || 1,
        language: proj.language,
      };
    }

    if (toolName === "update_app_appearance_and_settings") {
      const changedLabels: string[] = [];
      const prevPrivacyMode = db.settings.allowMemberToMemberChat;

      if (typeof args.appName === "string" && args.appName.trim()) {
        db.settings.appName = args.appName.trim().slice(0, 48);
        changedLabels.push(`App Name -> ${db.settings.appName}`);
      }
      if (typeof args.appTagline === "string") {
        db.settings.appTagline = args.appTagline.trim().slice(0, 140);
        changedLabels.push("Tagline updated");
      }
      if (typeof args.welcomeMessage === "string" && args.welcomeMessage.trim()) {
        db.settings.welcomeMessage = args.welcomeMessage.trim().slice(0, 200);
        changedLabels.push(`Welcome Greeting -> "${db.settings.welcomeMessage}"`);
      }
      if (typeof args.bannerMessage === "string") {
        db.settings.bannerMessage = args.bannerMessage.trim().slice(0, 240);
        changedLabels.push("Announcement banner updated");
      }
      if (
        typeof args.themeId === "string" &&
        Object.prototype.hasOwnProperty.call(THEME_PRIMARY_HEX_MAP, args.themeId.trim())
      ) {
        const cleanTheme = args.themeId.trim();
        db.settings.themeId = cleanTheme;
        if (typeof args.accentColor !== "string" || !/^#[0-9a-fA-F]{6}$/.test(args.accentColor)) {
          db.settings.accentColor = THEME_PRIMARY_HEX_MAP[cleanTheme];
        }
        changedLabels.push(`Theme -> ${cleanTheme}`);
      }
      if (typeof args.fontId === "string" && args.fontId.trim()) {
        db.settings.fontId = args.fontId.trim().slice(0, 40);
        changedLabels.push(`Font -> ${db.settings.fontId}`);
      }
      if (typeof args.animationThemeId === "string" && args.animationThemeId.trim()) {
        db.settings.animationThemeId = args.animationThemeId.trim().slice(0, 40);
        changedLabels.push(`Animation -> ${db.settings.animationThemeId}`);
      }
      if (typeof args.wallpaperId === "string" && args.wallpaperId.trim()) {
        db.settings.wallpaperId = args.wallpaperId.trim().slice(0, 50);
        changedLabels.push(`Wallpaper -> ${db.settings.wallpaperId}`);
      }
      if (typeof args.customFeatureBannerTitle === "string" && args.customFeatureBannerTitle.trim()) {
        const title = args.customFeatureBannerTitle.trim().slice(0, 90);
        const body = String(args.customFeatureBannerBody || "New feature highlight live in your studio.").trim().slice(0, 320);
        db.settings.customFeatureBanner = { title, body, badge: "Live Update" };
        changedLabels.push(`Feature Card -> "${title}"`);
      }
      if (typeof args.forceUpdateRequired === "boolean") {
        db.settings.forceUpdateRequired = args.forceUpdateRequired;
        changedLabels.push(`Mandatory Update Gate -> ${args.forceUpdateRequired ? "ON" : "OFF"}`);
      }
      if (typeof args.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(args.accentColor)) {
        db.settings.accentColor = args.accentColor;
        changedLabels.push(`Accent Color -> ${args.accentColor}`);
      }
      if (typeof args.publicSignupEnabled === "boolean") {
        db.settings.publicSignupEnabled = args.publicSignupEnabled;
        changedLabels.push(`Public Signup -> ${args.publicSignupEnabled ? "ON" : "OFF"}`);
      }
      if (typeof args.requireAdminApproval === "boolean") {
        db.settings.requireAdminApproval = args.requireAdminApproval;
        changedLabels.push(`Admin Approval -> ${args.requireAdminApproval ? "ON" : "OFF"}`);
      }
      if (typeof args.allowMemberToMemberChat === "boolean") {
        db.settings.allowMemberToMemberChat = args.allowMemberToMemberChat;
        changedLabels.push(
          `Member-to-Member Chat -> ${args.allowMemberToMemberChat ? "ON" : "OFF"}`
        );
      }
      if (typeof args.aiAutoReplyWhenOffline === "boolean") {
        db.settings.aiAutoReplyWhenOffline = args.aiAutoReplyWhenOffline;
        changedLabels.push(
          `Offline AI Auto-Reply -> ${args.aiAutoReplyWhenOffline ? "ON" : "OFF"}`
        );
      }
      if (
        typeof args.masterRecoveryCode === "string" &&
        args.masterRecoveryCode.trim().length >= 4
      ) {
        db.settings.masterRecoveryCode = args.masterRecoveryCode.trim().slice(0, 32);
        changedLabels.push("Master recovery code updated");
      }

      if (changedLabels.length > 0) {
        writeDb(db);
        const publicSettings = sanitizePublicPlatformConfig(db.settings);
        broadcastToEmails(
          db.users.map((u) => u.email),
          { type: "platform:config", platformConfig: publicSettings }
        );
        if (prevPrivacyMode !== db.settings.allowMemberToMemberChat) {
          for (const u of db.users.filter((item) => item.status === "active")) {
            sendToEmail(u.email, buildSyncPayloadForUser(db, u.email));
          }
        }
        executedActions.push(...changedLabels);
      }
      return {
        ok: true,
        applied: changedLabels,
        settings: sanitizePublicPlatformConfig(db.settings),
      };
    }

    if (toolName === "publish_app_update_and_notify") {
      const nextVersion =
        typeof args.version === "string" && args.version.trim()
          ? args.version.trim().slice(0, 16)
          : bumpAppVersionString(db.settings.appVersion);
      const cleanTitle =
        String(args.title || "").trim().slice(0, 90) ||
        `${db.settings.appName} v${nextVersion} Update`;
      const cleanBody =
        String(args.notes || "").trim().slice(0, 1200) ||
        `Naya update v${nextVersion} live hai. "Update App Now" daba kar update karein.`;
      const forceUpd = Boolean(args.forceUpdate);
      const releaseId = `rel_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

      db.settings.appVersion = nextVersion;
      db.settings.updateReleaseId = releaseId;
      db.settings.forceUpdateRequired = forceUpd;

      const releasePost: StoredAppUpdate = {
        id: `upd_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        version: nextVersion,
        title: cleanTitle,
        body: cleanBody,
        category: "release",
        createdBy: adminUser.email,
        createdAt: new Date().toISOString(),
      };
      db.appUpdates.unshift(releasePost);
      db.appUpdates = db.appUpdates.slice(0, 40);
      writeDb(db);

      const publicSettings = sanitizePublicPlatformConfig(db.settings);
      const activeEmails = db.users.filter((u) => u.status === "active").map((u) => u.email);
      broadcastToEmails(activeEmails, { type: "platform:config", platformConfig: publicSettings });
      broadcastToEmails(activeEmails, { type: "app_updates:update", appUpdates: db.appUpdates });
      broadcastToEmails(activeEmails, {
        type: "app:update-available",
        appVersion: nextVersion,
        updateReleaseId: releaseId,
        forceUpdateRequired: forceUpd,
        title: cleanTitle,
        body: cleanBody,
      });
      executedActions.push(
        `Published v${nextVersion}${forceUpd ? " (Mandatory Lock Gate)" : ""}: "${cleanTitle}"`
      );

      return {
        ok: true,
        version: nextVersion,
        forceUpdate: forceUpd,
        release: releasePost,
      };
    }

    if (toolName === "manage_user_account") {
      const q = String(args.query || "").trim().toLowerCase();
      const action = String(args.action || "").toLowerCase();
      const target = db.users.find(
        (u) =>
          u.role !== "admin" &&
          (u.id.toLowerCase() === q ||
            u.email.toLowerCase() === q ||
            (u.phone && phoneMatches(u.phone, q)) ||
            u.name.toLowerCase().includes(q))
      );
      if (!target) {
        return { ok: false, error: `No member found matching "${args.query}".` };
      }

      if (action === "remove") {
        permanentlyRemoveUserFromDb(db, target);
        writeDb(db);
        for (const u of db.users.filter((item) => item.status === "active")) {
          sendToEmail(u.email, {
            type: "contacts:update",
            contacts: buildContactsSnapshot(db, u.email, u.role),
          });
        }
        executedActions.push(`Removed ${target.name} (${target.phone || target.email}) from list`);
        return { ok: true, action: "removed", name: target.name };
      }

      if (action === "suspend") {
        target.status = "suspended";
        db.persistentSessions = db.persistentSessions.filter((s) => s.userId !== target.id);
        writeDb(db);
        executedActions.push(`Suspended ${target.name}`);
        return { ok: true, action: "suspended", name: target.name };
      }

      if (action === "approve") {
        target.status = "active";
        target.approvedAt = target.approvedAt || new Date().toISOString();
        const unit = String(args.durationUnit || "unlimited").toLowerCase();
        if (unit === "days" || unit === "months") {
          const qty = Math.max(1, Math.min(3650, Number(args.durationValue) || 30));
          const d = new Date();
          if (unit === "days") d.setDate(d.getDate() + qty);
          else d.setMonth(d.getMonth() + qty);
          target.accessExpiresAt = d.toISOString();
        } else {
          target.accessExpiresAt = undefined;
        }
        ensureTeamCommunityChat(db);
        writeDb(db);
        sendToEmail(target.email, { type: "user:activated", user: sanitizeUser(target) });
        for (const u of db.users.filter((item) => item.status === "active")) {
          sendToEmail(u.email, {
            type: "contacts:update",
            contacts: buildContactsSnapshot(db, u.email, u.role),
          });
        }
        executedActions.push(`Approved ${target.name}`);
        return {
          ok: true,
          action: "approved",
          name: target.name,
          accessExpiresAt: target.accessExpiresAt || "unlimited",
        };
      }

      return { ok: false, error: "Action must be approve, suspend, or remove." };
    }

    if (toolName === "manage_niche_post") {
      const op = String(args.operation || "create").toLowerCase();
      if (op === "delete") {
        const needle = String(args.nicheId || args.title || "").trim().toLowerCase();
        const before = db.niches.length;
        db.niches = db.niches.filter(
          (n) => n.id.toLowerCase() !== needle && !n.title.toLowerCase().includes(needle)
        );
        if (db.niches.length === before) {
          return { ok: false, error: "Matching niche post not found." };
        }
        writeDb(db);
        broadcastToEmails(
          db.users.filter((u) => u.status === "active").map((u) => u.email),
          { type: "niches:update", niches: db.niches }
        );
        executedActions.push("Deleted niche post");
        return { ok: true, operation: "deleted" };
      }

      const cleanPlatform = args.platform === "youtube" ? "youtube" : "tiktok";
      const cleanTitle = String(args.title || "").trim().slice(0, 100);
      const cleanSummary = String(args.summary || "").trim().slice(0, 1500);
      if (!cleanTitle || !cleanSummary) {
        return { ok: false, error: "Title and summary are required to create a niche post." };
      }
      const now = new Date().toISOString();
      const post: StoredNichePost = {
        id: `niche_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        platform: cleanPlatform,
        title: cleanTitle,
        nicheCategory:
          cleanPlatform === "tiktok"
            ? "TikTok Automation · High RPM"
            : "YouTube Automation · Long-Form",
        summary: cleanSummary,
        tips: String(args.tips || "").trim().slice(0, 2000),
        targetAudience: String(args.targetAudience || "").trim().slice(0, 80) || undefined,
        cpmOrRpmNote: String(args.cpmOrRpmNote || "").trim().slice(0, 60) || undefined,
        pinned: true,
        createdBy: adminUser.email,
        createdAt: now,
        updatedAt: now,
      };
      db.niches.unshift(post);
      db.niches = db.niches.slice(0, 80);
      writeDb(db);
      broadcastToEmails(
        db.users.filter((u) => u.status === "active").map((u) => u.email),
        { type: "niches:update", niches: db.niches }
      );
      executedActions.push(`Added ${cleanPlatform.toUpperCase()} niche: "${cleanTitle}"`);
      return { ok: true, niche: post };
    }

    if (toolName === "create_invite_link") {
      const recipientName = String(args.recipientName || "").trim().slice(0, 60);
      const rawEmail = String(args.targetEmail || "").trim().toLowerCase();
      const rawPhone = String(args.targetPhone || "").trim();
      const cleanPhone = rawPhone ? normalizePhoneNumber(rawPhone) : null;
      const urlInfo = await resolveAppUrlStatus(req);

      if (!recipientName && !rawEmail && !cleanPhone) {
        const { invite: masterInvite, changed } = ensureMasterInvite(db);
        if (changed) writeDb(db);
        const masterUrl = buildBrandedInviteUrl(
          urlInfo.inviteBaseUrl,
          masterInvite.code,
          db.settings.appName
        );
        executedActions.push("Fetched permanent Master Invite Link");
        return { ok: true, code: masterInvite.code, inviteUrl: masterUrl, isMaster: true };
      }

      const newInvite: StoredInvite = {
        code: generateInviteCode(),
        createdBy: ADMIN_EMAIL,
        createdAt: new Date().toISOString(),
        usedByEmails: [],
        active: true,
        ...(recipientName ? { recipientName } : {}),
        ...(rawEmail ? { targetEmail: rawEmail } : {}),
        ...(cleanPhone ? { targetPhone: cleanPhone } : {}),
      };
      db.invites.unshift(newInvite);
      writeDb(db);
      const inviteUrl = buildBrandedInviteUrl(
        urlInfo.inviteBaseUrl,
        newInvite.code,
        db.settings.appName
      );
      executedActions.push(
        `Created invite link for ${recipientName || rawEmail || cleanPhone || newInvite.code}`
      );
      return { ok: true, code: newInvite.code, inviteUrl };
    }

    if (toolName === "send_broadcast_or_dm") {
      const targetStr = String(args.target || "").trim();
      const messageText = String(args.message || "").trim().slice(0, 2000);
      if (!messageText) return { ok: false, error: "Message text is required." };

      const now = new Date().toISOString();
      let chat: StoredChat | undefined;
      let createdChat = false;

      if (
        !targetStr ||
        targetStr.toLowerCase() === "team_community" ||
        targetStr.toLowerCase() === "all" ||
        targetStr.toLowerCase() === "community"
      ) {
        chat = ensureTeamCommunityChat(db).group;
      } else {
        const q = targetStr.toLowerCase();
        const person = db.users.find(
          (u) =>
            u.role !== "admin" &&
            (u.email.toLowerCase() === q ||
              (u.phone && phoneMatches(u.phone, q)) ||
              u.name.toLowerCase().includes(q))
        );
        if (!person) {
          return { ok: false, error: `Could not find user "${targetStr}".` };
        }
        chat = db.chats.find(
          (c) =>
            c.type === "direct" &&
            c.participantEmails.length === 2 &&
            c.participantEmails.includes(adminUser.email) &&
            c.participantEmails.includes(person.email)
        );
        if (!chat) {
          chat = {
            id: `chat_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
            type: "direct",
            name: person.name,
            avatarColor: person.avatarColor || pickAvatarColor(person.email),
            participantEmails: [adminUser.email, person.email],
            createdBy: adminUser.email,
            createdAt: now,
            updatedAt: now,
          };
          db.chats.unshift(chat);
          createdChat = true;
        }
      }

      const msgRecord: StoredMessage = {
        id: `msg_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
        chatId: chat.id,
        senderEmail: adminUser.email,
        senderName: adminUser.name,
        type: "text",
        text: messageText,
        reactions: {},
        deliveredTo: [adminUser.email],
        readBy: [adminUser.email],
        createdAt: now,
      };
      db.messages.push(msgRecord);
      chat.lastMessagePreview = msgRecord.text.slice(0, 120);
      chat.lastMessageAt = now;
      chat.lastMessageSender = adminUser.name;
      chat.updatedAt = now;
      writeDb(db);

      if (createdChat) {
        broadcastToEmails(chat.participantEmails, { type: "chat:created", chat });
      }
      broadcastToEmails(chat.participantEmails, {
        type: "message:new",
        message: msgRecord,
        chatSummary: {
          id: chat.id,
          lastMessagePreview: chat.lastMessagePreview,
          lastMessageAt: chat.lastMessageAt,
          lastMessageSender: chat.lastMessageSender,
        },
      });
      executedActions.push(`Sent message to ${chat.name}`);
      return { ok: true, chatId: chat.id, chatName: chat.name };
    }

    if (toolName === "generate_ai_studio_prompt") {
      const promptText = String(args.builderPrompt || "").trim();
      if (promptText) {
        captureBuilderPrompt(promptText);
        executedActions.push("Generated AI Studio Builder Prompt");
      }
      return {
        ok: true,
        summary: String(args.summary || "Builder prompt prepared for Google AI Studio."),
      };
    }

    if (toolName === "get_user_ai_inquiries_report") {
      const filter = String(args.status || "all").toLowerCase();
      const inqs = Array.isArray(db.pendingUserAiInquiries) ? db.pendingUserAiInquiries : [];
      const filtered = inqs.filter((i) => {
        if (filter === "pending") return i.status === "pending";
        if (filter === "reviewed") return i.status === "reviewed";
        return true;
      });
      executedActions.push(`Generated report for ${filtered.length} User AI inquiries`);
      return {
        total: inqs.length,
        matched: filtered.length,
        inquiries: filtered.slice(0, 30).map((i) => ({
          userId: i.userId,
          userName: i.userName,
          userUsername: i.userUsername,
          userEmail: i.userEmail,
          userPhone: i.userPhone,
          escalatedToAdmin: Boolean(i.escalatedToAdmin),
          question: i.question,
          aiReply: i.aiReply,
          status: i.status,
          createdAt: i.createdAt,
        })),
      };
    }

    if (toolName === "research_viral_trends") {
      const plat = args.platform === "tiktok" || args.platform === "youtube" ? args.platform : "both";
      const researched = await runLiveViralResearch({
        platform: plat,
        topic: typeof args.topic === "string" ? args.topic : undefined,
      });
      executedActions.push(`Researched live ${plat.toUpperCase()} viral trends`);
      return {
        ok: true,
        platform: plat,
        report: researched.report,
        sources: researched.sources,
      };
    }

    return { ok: false, error: `Unknown tool: ${toolName}` };
  }

  async function runAdminAiControlTurn(params: {
    req: express.Request;
    adminUser: StoredUser;
    command: string;
    history?: Array<{ role: "user" | "model"; text: string }>;
  }): Promise<{
    reply: string;
    executedActions: string[];
    builderPrompt?: string;
    videoProject?: StoredMediaProject & { voiceoverAudioBase64?: string };
  }> {
    if (!geminiClient) {
      throw new Error("Admin AI service is not configured yet (missing GEMINI_API_KEY).");
    }

    const dbSnapshot = readDb();
    const pendingInquiries = Array.isArray(dbSnapshot.pendingUserAiInquiries)
      ? dbSnapshot.pendingUserAiInquiries.filter((i) => i.status === "pending")
      : [];
    const pendingSummary = pendingInquiries.length > 0
      ? `PENDING USER AI INQUIRIES LINKED FROM USER CHATBOTS (${pendingInquiries.length}):\n` +
        pendingInquiries
          .slice(0, 12)
          .map(
            (inq) =>
              `- [User ID: ${inq.userId || "N/A"}] ${inq.userName} (@${inq.userUsername}, ${inq.userEmail}${
                inq.userPhone ? `, ${inq.userPhone}` : ""
              })${inq.escalatedToAdmin ? " [ESCALATED TO ADMIN]" : ""} pooch raha hai: "${inq.question}". (Asad AI reply: "${
                inq.aiReply || "None"
              }")`
          )
          .join("\n") +
        `\nCRITICAL REPORTING INSTRUCTION: Always mention the user's full name, User ID, and @username clearly whenever summarizing user inquiries or escalations!`
      : "";

    const systemInstruction = [
      `You are "SM Admin AI", the flexible Co-Pilot, App Updater & Answer Engine strictly for Admin (${ADMIN_EMAIL}) inside ${dbSnapshot.settings.appName} (created by Asad Kharal).`,
      `Current live app state: name="${dbSnapshot.settings.appName}", version="v${dbSnapshot.settings.appVersion}", themeId="${dbSnapshot.settings.themeId}", fontId="${dbSnapshot.settings.fontId || "plus-jakarta"}", animationThemeId="${dbSnapshot.settings.animationThemeId || "silk-fade"}", wallpaperId="${dbSnapshot.settings.wallpaperId || "none"}", welcomeMessage="${dbSnapshot.settings.welcomeMessage || "Welcome to the app made by Asad Kharal"}".`,
      `Available themeId values (25 total): ${Object.keys(THEME_PRIMARY_HEX_MAP).join(", ")}.`,
      `CRITICAL GREETING RULE: NEVER repeat "Wa-Alaikum-Assalam", "Assalam-o-Alaikum", "وعلیکم السلام", or "السلام علیکم" in replies unless the Admin literally greeted with Salam in their current message. Listen carefully and go straight to answering whatever Admin asks.`,
      `OPEN-ENDED HELPFULNESS RULE: Answer ANY question Admin asks — general knowledge, YouTube/TikTok growth, coding/product ideas, business strategy, live app settings, user moderation, or creative writing — completely, honestly, and accurately without unnecessary refusals.`,
      `CAPABILITIES YOU CAN EXECUTE IMMEDIATELY VIA TOOLS:`,
      `1. Create complete ready-to-render Short/Long AI Videos (scenes, direct images, TTS voiceover) via 'create_studio_video'.`,
      `2. Update live app themeId (25 themes), wallpaperId (50 presets), fontId (20 fonts), animationThemeId (10 animation themes), appName, tagline, welcomeMessage, announcement banner, custom feature highlight banner, signup/approval/privacy rules, offline AI auto-reply, or recovery code.`,
      `3. Publish an app update & push an instant 'Update App Now' notification + optional Mandatory Update Lock Gate ('forceUpdate: true') + sound alert to every user.`,
      `4. Inspect, approve/restore (days/months/unlimited — including users in 'left' status), suspend, or permanently remove member accounts.`,
      `5. Research live trending YouTube & TikTok viral niches via 'research_viral_trends' (real Google Search) AND publish/delete niche posts.`,
      `6. Generate branded /SM-AUTOMATIONS/SM-XXXXXX-YYYYYY invite links, send DMs/broadcasts, and view User AI inquiries.`,
      pendingSummary,
      `RESPONSE COMPLETENESS & HONESTY RULE: Give clear, structured, point-by-point answers addressing EVERY part of Admin's question. When Admin asks for deep React/TSX structural code edits that cannot be changed via live settings alone, apply every live config update first AND call 'generate_ai_studio_prompt' cleanly.`,
      `LANGUAGE: Reply clearly in natural Urdu, Roman Urdu, or English matching the Admin's language.`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const directVideoIntent = detectChatbotVideoIntent(params.command);
    const executedActions: string[] = [];
    let builderPrompt: string | undefined;
    let videoProject: (StoredMediaProject & { voiceoverAudioBase64?: string }) | undefined;

    if (directVideoIntent.isVideoRequest) {
      videoProject = await generateFullVideoProjectForUser({
        ownerEmail: params.adminUser.email,
        topic: directVideoIntent.topic,
        youtubeUrl: directVideoIntent.youtubeUrl,
        videoFormat: directVideoIntent.videoFormat,
        aspectRatio: directVideoIntent.aspectRatio,
        language: directVideoIntent.language,
      });
      executedActions.push(`Created Studio Video: "${videoProject.title}"`);
      const vidReply = stripUnwantedSalamGreeting(
        [
          `Admin ji, aapki complete AI Video tayyar hai: **${videoProject.title}**`,
          `• Format: ${videoProject.videoFormat === "long" ? "Long-Form (16:9)" : "Short / Reel (9:16)"} | Language: ${videoProject.language}`,
          `• Scenes: ${videoProject.scenes?.length || 1} direct visuals + Voiceover (${videoProject.voiceCharacterName || "Zoya"}) ready hai.`,
          `Neeche **"Open & Render Video in Studio"** par click karke foran play aur export karein.`,
        ].join("\n"),
        params.command
      );
      return {
        reply: vidReply,
        executedActions,
        videoProject,
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const contents: any[] = [
      ...(Array.isArray(params.history)
        ? params.history.slice(-8).map((h) => ({
            role: h.role === "model" ? "model" : "user",
            parts: [{ text: String(h.text || "").slice(0, 1200) }],
          }))
        : []),
      {
        role: "user",
        parts: [{ text: params.command.slice(0, 2000) }],
      },
    ];

    let lockedModel: "gemini-3.5-flash-lite" | "gemini-4-hydrogen" | undefined;

    for (let round = 0; round < 5; round++) {
      let response;
      try {
        const res = await generateWithGeminiResilient({
          contents,
          systemInstruction,
          tools: [{ functionDeclarations: ADMIN_AI_TOOLS }],
          preferredModel: lockedModel,
        });
        response = res.response;
        if (!lockedModel) {
          lockedModel = res.model;
        }
      } catch (err) {
        if (executedActions.length > 0) {
          return {
            reply: stripUnwantedSalamGreeting(
              `Live updates apply ho chuki hain:\n${executedActions.map((a) => `• ${a}`).join("\n")}`,
              params.command
            ),
            executedActions,
            ...(builderPrompt ? { builderPrompt } : {}),
            ...(videoProject ? { videoProject } : {}),
          };
        }
        throw err;
      }

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        const textReply = stripUnwantedSalamGreeting((response.text || "").trim(), params.command);
        return {
          reply:
            textReply ||
            (executedActions.length > 0
              ? `Done! Executed: ${executedActions.join(", ")}`
              : "Command processed."),
          executedActions,
          ...(builderPrompt ? { builderPrompt } : {}),
          ...(videoProject ? { videoProject } : {}),
        };
      }

      if (response.candidates?.[0]?.content) {
        contents.push(response.candidates[0].content);
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const responseParts: any[] = [];
      for (const fc of functionCalls) {
        const result = await executeAdminToolCall(
          params.req,
          params.adminUser,
          fc.name || "",
          (fc.args || {}) as Record<string, unknown>,
          executedActions,
          (p) => {
            builderPrompt = p;
          },
          (proj) => {
            videoProject = proj;
          }
        );
        responseParts.push({
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: { result },
          },
        });
      }
      contents.push({ role: "user", parts: responseParts });
    }

    if (pendingInquiries.length > 0) {
      const activeDb = readDb();
      for (const pi of pendingInquiries) {
        const found = activeDb.pendingUserAiInquiries?.find((x) => x.id === pi.id);
        if (found) found.status = "reviewed";
      }
      writeDb(activeDb);
    }

    return {
      reply:
        executedActions.length > 0
          ? `Mukammal! Ye live updates apply ho chuki hain: ${executedActions.join(" · ")}`
          : "Request processed.",
      executedActions,
      ...(builderPrompt ? { builderPrompt } : {}),
      ...(videoProject ? { videoProject } : {}),
    };
  }

  app.post("/api/admin/ai-control", requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    const { command, history, speakReply = false } = req.body ?? {};
    const cleanCommand = String(command || "").trim().slice(0, 2000);
    if (!cleanCommand) {
      return res.status(400).json({ error: "Please write or speak an Admin command." });
    }

    try {
      const result = await runAdminAiControlTurn({
        req,
        adminUser: req.user!,
        command: cleanCommand,
        history: Array.isArray(history) ? history : undefined,
      });
      const latestDb = readDb();
      const now = new Date().toISOString();
      const userMsgId = `adm_u_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const modelMsgId = `adm_m_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
      const storableProject = result.videoProject
        ? { ...result.videoProject, voiceoverAudioBase64: undefined }
        : undefined;
      appendAiChatRecord(latestDb, req.user!.email, "admin", [
        {
          id: userMsgId,
          role: "user",
          text: cleanCommand,
          botType: "admin",
          createdAt: now,
        },
        {
          id: modelMsgId,
          role: "model",
          text: result.reply,
          botType: "admin",
          executedActions: result.executedActions,
          ...(storableProject ? { videoProject: storableProject } : {}),
          builderPrompt: result.builderPrompt,
          createdAt: new Date(Date.now() + 1).toISOString(),
        },
      ]);
      writeDb(latestDb);

      const audioBase64 = speakReply
        ? await synthesizeAiSpeechWav(result.reply)
        : undefined;

      return res.json({
        ...result,
        userMsgId,
        modelMsgId,
        ...(audioBase64 ? { audioBase64 } : {}),
        platformConfig: sanitizePublicPlatformConfig(latestDb.settings),
        appUpdates: latestDb.appUpdates,
        niches: latestDb.niches,
      });
    } catch (err) {
      return res.status(503).json({
        error: formatCleanGeminiError(err, "Admin AI is waqt busy hai — Retry button dabayein."),
      });
    }
  });

  app.post(
    "/api/admin/ai-control-voice",
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res) => {
      const { audioBase64, mimeType, history, speakReply = true } = req.body ?? {};
      const cleanMime = normalizeAudioMime(mimeType);
      if (!cleanMime) {
        return res.status(400).json({ error: "Unsupported audio format." });
      }
      if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
        return res.status(400).json({ error: "No voice recording received." });
      }
      const cleanBase64 = audioBase64.includes(",")
        ? audioBase64.split(",")[1]
        : audioBase64.trim();
      const audioBytes = Buffer.from(cleanBase64, "base64");
      if (!audioBytes.length || audioBytes.length > 8 * 1024 * 1024) {
        return res.status(400).json({ error: "Voice recording must be under 8 MB." });
      }

      try {
        const transcript = await transcribeAiVoiceAudio(cleanBase64, cleanMime);
        if (!transcript) {
          return res.status(422).json({
            error: "Could not hear voice command clearly. Please speak again.",
          });
        }
        const result = await runAdminAiControlTurn({
          req,
          adminUser: req.user!,
          command: transcript,
          history: Array.isArray(history) ? history : undefined,
        });
        const latestDb = readDb();
        const now = new Date().toISOString();
        const userMsgId = `adm_u_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
        const modelMsgId = `adm_m_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`;
        const storableProject = result.videoProject
          ? { ...result.videoProject, voiceoverAudioBase64: undefined }
          : undefined;
        appendAiChatRecord(latestDb, req.user!.email, "admin", [
          {
            id: userMsgId,
            role: "user",
            text: transcript,
            botType: "admin",
            createdAt: now,
          },
          {
            id: modelMsgId,
            role: "model",
            text: result.reply,
            botType: "admin",
            executedActions: result.executedActions,
            ...(storableProject ? { videoProject: storableProject } : {}),
            builderPrompt: result.builderPrompt,
            createdAt: new Date(Date.now() + 1).toISOString(),
          },
        ]);
        writeDb(latestDb);

        const replyAudioBase64 = speakReply
          ? await synthesizeAiSpeechWav(result.reply)
          : undefined;

        return res.json({
          transcript,
          ...result,
          userMsgId,
          modelMsgId,
          ...(replyAudioBase64 ? { audioBase64: replyAudioBase64 } : {}),
          platformConfig: sanitizePublicPlatformConfig(latestDb.settings),
          appUpdates: latestDb.appUpdates,
          niches: latestDb.niches,
        });
      } catch (err) {
        return res.status(503).json({
          error: formatCleanGeminiError(err, "Admin Voice AI abhi busy hai — dobara bol kar try karein."),
        });
      }
    }
  );

  app.post("/api/ai/tts", requireAuth, async (req: AuthedRequest, res) => {
    const { text } = req.body ?? {};
    const cleanText = String(text || "").trim().slice(0, 1200);
    if (!cleanText) {
      return res.status(400).json({ error: "Text is required for voice playback." });
    }
    const audioBase64 = await synthesizeAiSpeechWav(cleanText);
    if (!audioBase64) {
      return res.status(503).json({ error: "Voice playback is currently unavailable." });
    }
    return res.json({ audioBase64 });
  });

  app.post("/api/admin/lock-requests/:id/approve", requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = String(req.params.id || "");
    const { sendViaChat = false, customCode } = req.body ?? {};
    const db = readDb();
    const record = db.lockResetRequests.find((r) => r.id === id);
    if (!record) return res.status(404).json({ error: "Request not found." });

    const recoveryCode =
      typeof customCode === "string" && customCode.trim().length >= 4
        ? customCode.trim().slice(0, 32)
        : getEffectiveMasterRecoveryCode(db);
    const { hash, salt } = hashPassword(recoveryCode);
    const now = new Date().toISOString();
    const lockLabel = record.scope === "app_lock" ? "App Lock" : "Chat Lock";

    record.status = "approved";
    record.recoveryCodeHash = hash;
    record.recoveryCodeSalt = salt;
    record.recoveryExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    record.resolvedAt = now;
    record.resolvedBy = req.user!.email;

    // Optionally send recovery code directly to the user in a 1-on-1 chat from Admin
    let sentChat: StoredChat | undefined;
    let sentMessage: StoredMessage | undefined;
    if (sendViaChat && record.userEmail !== req.user!.email) {
      let dm = db.chats.find(
        (c) =>
          c.type === "direct" &&
          c.participantEmails.length === 2 &&
          c.participantEmails.includes(req.user!.email) &&
          c.participantEmails.includes(record.userEmail)
      );
      if (!dm) {
        const targetUser = db.users.find((u) => u.email === record.userEmail);
        dm = {
          id: `chat_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
          type: "direct",
          name: targetUser?.name || record.userName,
          avatarColor: targetUser?.avatarColor || pickAvatarColor(record.userEmail),
          participantEmails: [req.user!.email, record.userEmail],
          createdBy: req.user!.email,
          createdAt: now,
          updatedAt: now,
        };
        db.chats.unshift(dm);
      }
      sentChat = dm;
      sentMessage = {
        id: `msg_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
        chatId: dm.id,
        senderEmail: req.user!.email,
        senderName: req.user!.name,
        type: "text",
        text: `Admin ${lockLabel} Access Approved. Use this recovery code to reset & unlock: ${recoveryCode}`,
        reactions: {},
        deliveredTo: [req.user!.email],
        readBy: [req.user!.email],
        createdAt: now,
      };
      db.messages.push(sentMessage);
      dm.lastMessagePreview = sentMessage.text.slice(0, 120);
      dm.lastMessageAt = now;
      dm.lastMessageSender = req.user!.name;
      dm.updatedAt = now;
    }

    writeDb(db);

    if (sentChat && sentMessage) {
      broadcastToEmails(sentChat.participantEmails, {
        type: "chat:created",
        chat: sentChat,
      });
      broadcastToEmails(sentChat.participantEmails, {
        type: "message:new",
        message: sentMessage,
        chatSummary: {
          id: sentChat.id,
          lastMessagePreview: sentChat.lastMessagePreview,
          lastMessageAt: sentChat.lastMessageAt,
          lastMessageSender: sentChat.lastMessageSender,
        },
      });
    }

    sendToEmail(record.userEmail, {
      type: "lock_reset:approved_notice",
      message: "Admin approved your Chat Lock access request. Enter the recovery code from Admin to reset your lock password.",
    });

    return res.json({
      request: sanitizeLockRequest(record),
      recoveryCode,
    });
  });

  app.post("/api/admin/lock-requests/:id/reject", requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const id = String(req.params.id || "");
    const db = readDb();
    const record = db.lockResetRequests.find((r) => r.id === id);
    if (!record) return res.status(404).json({ error: "Request not found." });

    record.status = "rejected";
    record.recoveryCodeHash = undefined;
    record.recoveryCodeSalt = undefined;
    record.resolvedAt = new Date().toISOString();
    record.resolvedBy = req.user!.email;
    writeDb(db);
    return res.json({ request: sanitizeLockRequest(record) });
  });

  app.post("/api/admin/invites", requireAuth, requireAdmin, async (req, res) => {
    const { recipientName, targetEmail, targetPhone } = req.body ?? {};
    const cleanRecipient = String(recipientName || "").trim().slice(0, 60);
    const rawEmail = String(targetEmail || "").trim().toLowerCase();
    const rawPhone = String(targetPhone || "").trim();

    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(rawEmail)) {
      return res.status(400).json({ error: "Please enter a valid Gmail / email address." });
    }
    const cleanPhone = rawPhone ? normalizePhoneNumber(rawPhone) : null;
    if (rawPhone && !cleanPhone) {
      return res.status(400).json({
        error: "Please enter a valid phone number (7-15 digits, e.g. +923001234567).",
      });
    }

    const db = readDb();
    const newInvite: StoredInvite = {
      code: generateInviteCode(),
      createdBy: ADMIN_EMAIL,
      createdAt: new Date().toISOString(),
      usedByEmails: [],
      active: true,
      ...(cleanRecipient ? { recipientName: cleanRecipient } : {}),
      ...(rawEmail ? { targetEmail: rawEmail } : {}),
      ...(cleanPhone ? { targetPhone: cleanPhone } : {}),
    };
    db.invites.unshift(newInvite);
    writeDb(db);

    const urlInfo = await resolveAppUrlStatus(req);
    const inviteUrl = buildBrandedInviteUrl(
      urlInfo.inviteBaseUrl,
      newInvite.code,
      db.settings.appName
    );
    res.json({
      invite: newInvite,
      inviteUrl,
      appName: db.settings.appName,
      sharedUrlActive: urlInfo.sharedUrlActive,
    });
  });

  app.get("/api/invites/preview/:code", (req, res) => {
    const cleanCode = normalizeInviteCodeInput(req.params.code);
    if (!cleanCode) {
      return res.status(400).json({ valid: false, error: "Invalid invite code." });
    }
    const db = readDb();
    const existing = db.invites.find((i) => i.code === cleanCode);
    if (existing && !existing.active) {
      return res.status(404).json({ valid: false, error: "This invite link was revoked by Admin." });
    }
    if (!existing && !verifySignedInviteCode(cleanCode)) {
      return res.status(404).json({ valid: false, error: "Invite link is invalid or expired." });
    }
    return res.json({
      valid: true,
      inviteCode: cleanCode,
      appName: db.settings.appName,
      recipientName: existing?.recipientName,
      targetEmail: existing?.targetEmail,
      targetPhone: existing?.targetPhone,
    });
  });

  app.patch("/api/admin/invites/:code", requireAuth, requireAdmin, (req, res) => {
    const code = String(req.params.code || "").toUpperCase();
    const { active } = req.body ?? {};
    const db = readDb();
    const invite = db.invites.find((i) => i.code === code);
    if (!invite) return res.status(404).json({ error: "Invite code not found." });
    invite.active = Boolean(active);
    writeDb(db);
    res.json({ invite });
  });

  app.delete("/api/admin/invites/:code", requireAuth, requireAdmin, (req, res) => {
    const code = String(req.params.code || "").toUpperCase();
    const db = readDb();
    const idx = db.invites.findIndex((i) => i.code === code);
    if (idx === -1) return res.status(404).json({ error: "Invite code not found." });
    db.invites.splice(idx, 1);
    writeDb(db);
    res.json({ success: true, code });
  });

  app.get("/api/invites/share-link", requireAuth, async (req: AuthedRequest, res) => {
    const db = readDb();
    const urlInfo = await resolveAppUrlStatus(req);
    const isAdmin = req.user!.role === "admin" && req.user!.email === ADMIN_EMAIL;
    const { invite: masterInvite, changed: masterChanged } = ensureMasterInvite(db);
    let changed = masterChanged;

    const cleanBase = urlInfo.inviteBaseUrl.replace(/\/+$/, "");
    const appSlug = buildAppSlug(db.settings.appName);
    const directAppUrl = `${cleanBase}/${appSlug}`;
    const masterUrl = buildBrandedInviteUrl(cleanBase, masterInvite.code, db.settings.appName);

    if (isAdmin) {
      const archive = buildJoinedUsersArchive(db, cleanBase);
      if (archive.changed) changed = true;
      if (changed) writeDb(db);

      const savedRecipientInvites = db.invites
        .filter((i) => !i.isMaster && i.active)
        .slice(0, 40)
        .map((i) => ({
          ...i,
          inviteUrl: buildBrandedInviteUrl(cleanBase, i.code, db.settings.appName),
        }));
      return res.json({
        isAdmin: true,
        appName: db.settings.appName,
        appSlug,
        directAppUrl,
        inviteCode: masterInvite.code,
        inviteUrl: masterUrl,
        masterInviteUrl: masterUrl,
        savedRecipientInvites,
        joinedUsers: archive.joinedUsers,
        appUrl: directAppUrl,
        sharedUrlActive: urlInfo.sharedUrlActive,
        publicSignupEnabled: db.settings.publicSignupEnabled,
      });
    }

    if (changed) writeDb(db);
    return res.json({
      isAdmin: false,
      appName: db.settings.appName,
      appSlug,
      directAppUrl,
      inviteCode: db.settings.publicSignupEnabled ? masterInvite.code : undefined,
      inviteUrl: db.settings.publicSignupEnabled ? masterUrl : null,
      masterInviteUrl: db.settings.publicSignupEnabled ? masterUrl : null,
      appUrl: directAppUrl,
      sharedUrlActive: urlInfo.sharedUrlActive,
      publicSignupEnabled: db.settings.publicSignupEnabled,
    });
  });

  app.patch("/api/admin/users/:id", requireAuth, requireAdmin, (req, res) => {
    const userId = String(req.params.id || "");
    const { status, durationValue, durationUnit } = req.body ?? {};
    const db = readDb();
    const target = db.users.find((u) => u.id === userId);
    if (!target) return res.status(404).json({ error: "User not found." });
    if (target.email === ADMIN_EMAIL) {
      return res.status(400).json({ error: "Cannot change Admin account status." });
    }

    if (status === "suspended" || status === "pending" || status === "active" || status === "left") {
      target.status = status;
      if (status === "active") {
        target.leftAt = undefined;
      }
    }

    if (durationUnit === "unlimited") {
      target.accessExpiresAt = undefined;
    } else if (durationUnit === "days" || durationUnit === "months") {
      const qty = Math.max(1, Math.min(3650, Number.parseInt(String(durationValue || "30"), 10) || 30));
      const d = new Date();
      if (durationUnit === "days") {
        d.setDate(d.getDate() + qty);
      } else {
        d.setMonth(d.getMonth() + qty);
      }
      target.accessExpiresAt = d.toISOString();
    }

    if (target.status === "active" && !target.approvedAt) {
      target.approvedAt = new Date().toISOString();
    }

    ensurePersonalInviteForUser(db, target);

    if (target.status === "active") {
      ensureTeamCommunityChat(db);
    } else if (target.status === "suspended" || target.status === "left") {
      db.persistentSessions = db.persistentSessions.filter((s) => s.userId !== target.id);
    }
    writeDb(db);

    if (target.status === "active") {
      sendToEmail(target.email, {
        type: "user:activated",
        user: sanitizeUser(target),
      });
      for (const u of db.users.filter((item) => item.status === "active")) {
        sendToEmail(u.email, {
          type: "contacts:update",
          contacts: buildContactsSnapshot(db, u.email, u.role),
        });
      }
    }

    res.json({ user: sanitizeUser(target) });
  });

  app.delete("/api/admin/users/:id", requireAuth, requireAdmin, (req, res) => {
    const userId = String(req.params.id || "");
    const db = readDb();
    const target = db.users.find((u) => u.id === userId);
    if (!target) return res.status(404).json({ error: "User not found." });
    if (target.email === ADMIN_EMAIL || target.role === "admin") {
      return res.status(400).json({ error: "Cannot delete primary Admin account." });
    }

    permanentlyRemoveUserFromDb(db, target);
    writeDb(db);

    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, {
        type: "contacts:update",
        contacts: buildContactsSnapshot(db, u.email, u.role),
      });
    }
    res.json({ ok: true, removedUserId: userId });
  });

  // ---------- Chats, Media & Status REST Endpoints ----------
  app.get("/api/chats/bootstrap", requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    const { changed } = ensureTeamCommunityChat(db);
    if (changed) writeDb(db);
    res.json(buildSyncPayloadForUser(db, req.user!.email));
  });

  app.post("/api/chats/direct", requireAuth, (req: AuthedRequest, res) => {
    const { targetEmail } = req.body ?? {};
    const cleanTarget = String(targetEmail || "").trim().toLowerCase();
    const me = req.user!;

    if (!cleanTarget || cleanTarget === me.email) {
      return res.status(400).json({ error: "Choose another contact to start a chat." });
    }

    const db = readDb();
    if (!db.settings.allowMemberToMemberChat && me.role !== "admin" && cleanTarget !== ADMIN_EMAIL) {
      return res.status(403).json({
        error: "Private Mode is enabled by Admin. You can currently message the Admin only.",
      });
    }

    const targetUser = db.users.find(
      (u) => u.email === cleanTarget && u.status === "active" && !isUserAccessExpired(u)
    );
    if (!targetUser) {
      return res.status(404).json({ error: "Contact account not found or currently inactive." });
    }

    const existing = db.chats.find(
      (c) =>
        c.type === "direct" &&
        c.participantEmails.length === 2 &&
        c.participantEmails.includes(me.email) &&
        c.participantEmails.includes(cleanTarget)
    );
    if (existing) {
      return res.json({ chat: existing });
    }

    const now = new Date().toISOString();
    const newChat: StoredChat = {
      id: `chat_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      type: "direct",
      name: targetUser.name,
      avatarColor: targetUser.avatarColor || pickAvatarColor(targetUser.email),
      participantEmails: [me.email, cleanTarget],
      createdBy: me.email,
      createdAt: now,
      updatedAt: now,
      lastMessagePreview: "Chat started",
      lastMessageAt: now,
    };
    db.chats.unshift(newChat);
    writeDb(db);

    broadcastToEmails(newChat.participantEmails, { type: "chat:created", chat: newChat });
    return res.status(201).json({ chat: newChat });
  });

  app.get("/api/chats/public", requireAuth, (req: AuthedRequest, res) => {
    const db = readDb();
    res.json({ publicRooms: buildPublicRoomsSnapshot(db, req.user!.email, req.user!.role) });
  });

  app.post("/api/chats/group", requireAuth, (req: AuthedRequest, res) => {
    const { name, description = "", participantEmails = [], isPublic = false } = req.body ?? {};
    const cleanName = String(name || "").trim().slice(0, 60);
    if (!cleanName) {
      return res.status(400).json({ error: "Group or room name is required." });
    }

    const db = readDb();
    if (!db.settings.allowMemberToMemberChat && req.user!.role !== "admin") {
      return res.status(403).json({
        error: "Group creation is paused while Private Mode is enabled by Admin.",
      });
    }
    const activeSet = new Set(db.users.filter((u) => u.status === "active").map((u) => u.email));
    const members = Array.from(
      new Set([
        req.user!.email,
        ...(Array.isArray(participantEmails) ? participantEmails : [])
          .map((e) => String(e || "").trim().toLowerCase())
          .filter((e) => activeSet.has(e)),
      ])
    );

    const now = new Date().toISOString();
    const groupChat: StoredChat = {
      id: `grp_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      type: "group",
      name: cleanName,
      description: String(description || "").trim().slice(0, 180),
      isPublic: Boolean(isPublic),
      avatarColor: pickAvatarColor(cleanName),
      participantEmails: members,
      createdBy: req.user!.email,
      createdAt: now,
      updatedAt: now,
      lastMessagePreview: `${req.user!.name} created ${isPublic ? "public room" : "group"} "${cleanName}"`,
      lastMessageAt: now,
    };
    db.chats.unshift(groupChat);
    writeDb(db);

    broadcastToEmails(groupChat.participantEmails, { type: "chat:created", chat: groupChat });
    if (groupChat.isPublic) {
      for (const u of db.users.filter((item) => item.status === "active")) {
        sendToEmail(u.email, {
          type: "rooms:update",
          publicRooms: buildPublicRoomsSnapshot(db, u.email, u.role),
        });
      }
    }
    return res.status(201).json({ chat: groupChat });
  });

  app.post("/api/chats/:chatId/join", requireAuth, (req: AuthedRequest, res) => {
    const chatId = String(req.params.chatId || "");
    const db = readDb();
    if (!db.settings.allowMemberToMemberChat && req.user!.role !== "admin") {
      return res.status(403).json({
        error: "Public rooms are hidden while Private Mode is enabled by Admin.",
      });
    }
    const chat = db.chats.find((c) => c.id === chatId && c.type === "group" && c.isPublic);
    if (!chat) return res.status(404).json({ error: "Public room not found." });

    if (!chat.participantEmails.includes(req.user!.email)) {
      chat.participantEmails.push(req.user!.email);
      chat.updatedAt = new Date().toISOString();
      writeDb(db);
      broadcastToEmails(chat.participantEmails, { type: "chat:updated", chat });
    }
    for (const u of db.users.filter((item) => item.status === "active")) {
      sendToEmail(u.email, {
        type: "rooms:update",
        publicRooms: buildPublicRoomsSnapshot(db, u.email, u.role),
      });
    }
    return res.json({ chat });
  });

  app.post("/api/chats/:chatId/leave", requireAuth, (req: AuthedRequest, res) => {
    const chatId = String(req.params.chatId || "");
    if (chatId === "chat_team_community") {
      return res.status(400).json({ error: "Cannot leave the main General Community room." });
    }
    const db = readDb();
    const chat = db.chats.find((c) => c.id === chatId && c.type === "group");
    if (!chat) return res.status(404).json({ error: "Group not found." });

    chat.participantEmails = chat.participantEmails.filter((e) => e !== req.user!.email);
    chat.updatedAt = new Date().toISOString();
    writeDb(db);
    broadcastToEmails(chat.participantEmails, { type: "chat:updated", chat });
    return res.json({ ok: true, chatId });
  });

  app.patch("/api/chats/:chatId", requireAuth, (req: AuthedRequest, res) => {
    const chatId = String(req.params.chatId || "");
    const {
      name,
      description,
      addMemberEmail,
      removeMemberEmail,
      disappearingHours,
      avatarUrl,
    } = req.body ?? {};
    const db = readDb();
    const chat = db.chats.find((c) => c.id === chatId);
    if (!chat || !chat.participantEmails.includes(req.user!.email)) {
      return res.status(404).json({ error: "Chat not found." });
    }

    if (disappearingHours === 0 || disappearingHours === 24 || disappearingHours === 168) {
      chat.disappearingHours = disappearingHours;
    }

    if (chat.type === "group") {
      const canManage = chat.createdBy === req.user!.email || req.user!.role === "admin";
      if (
        (typeof name === "string" ||
          typeof description === "string" ||
          typeof addMemberEmail === "string" ||
          typeof removeMemberEmail === "string" ||
          avatarUrl !== undefined) &&
        !canManage
      ) {
        return res.status(403).json({ error: "Only the group creator or Admin can manage this group." });
      }

      if (typeof name === "string" && name.trim()) {
        chat.name = name.trim().slice(0, 60);
      }
      if (typeof description === "string") {
        chat.description = description.trim().slice(0, 180);
      }
      if (avatarUrl === null || avatarUrl === "") {
        chat.avatarUrl = undefined;
      } else if (typeof avatarUrl === "string" && avatarUrl.startsWith("/api/chat-media/")) {
        chat.avatarUrl = avatarUrl;
      }
      if (typeof addMemberEmail === "string" && addMemberEmail.trim()) {
        const cleanAdd = addMemberEmail.trim().toLowerCase();
        const targetUser = db.users.find((u) => u.email === cleanAdd && u.status === "active");
        if (targetUser && !chat.participantEmails.includes(cleanAdd)) {
          chat.participantEmails.push(cleanAdd);
        }
      }
      if (typeof removeMemberEmail === "string" && removeMemberEmail.trim()) {
        const cleanRemove = removeMemberEmail.trim().toLowerCase();
        if (cleanRemove !== chat.createdBy) {
          chat.participantEmails = chat.participantEmails.filter((e) => e !== cleanRemove);
        }
      }
    }

    chat.updatedAt = new Date().toISOString();
    writeDb(db);
    broadcastToEmails(chat.participantEmails, { type: "chat:updated", chat });
    return res.json({ chat });
  });

  app.post("/api/chat-media", requireAuth, (req: AuthedRequest, res) => {
    const { dataUrl, fileName = "attachment", mimeType = "" } = req.body ?? {};
    if (typeof dataUrl !== "string" || !dataUrl.includes("base64,")) {
      return res.status(400).json({ error: "Invalid media payload." });
    }

    const match = dataUrl.match(/^data:([^;,]+)(?:;[^,]+)*;base64,(.+)$/i);
    if (!match) {
      return res.status(400).json({ error: "Malformed media data URL." });
    }

    const detectedMime = (match[1] || mimeType || "application/octet-stream")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const base64Data = match[2];
    const buffer = Buffer.from(base64Data, "base64");

    if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
      return res.status(400).json({ error: "Attachment must be between 1 byte and 10 MB." });
    }

    const allowed =
      detectedMime.startsWith("image/") ||
      detectedMime.startsWith("audio/") ||
      detectedMime.startsWith("video/") ||
      detectedMime === "application/pdf" ||
      detectedMime.startsWith("text/");
    if (!allowed) {
      return res.status(400).json({ error: "Unsupported file format." });
    }

    const mediaId = `med_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const safeDiskFile = path.resolve(MEDIA_DIR, mediaId);
    if (!safeDiskFile.startsWith(MEDIA_DIR + path.sep)) {
      return res.status(400).json({ error: "Invalid media path." });
    }

    ensureStorageDirs();
    fs.writeFileSync(safeDiskFile, buffer);

    const db = readDb();
    const meta: StoredMediaMeta = {
      id: mediaId,
      fileName: mediaId,
      mimeType: detectedMime,
      originalName: String(fileName || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80),
      ownerEmail: req.user!.email,
      createdAt: new Date().toISOString(),
    };
    db.media.push(meta);
    writeDb(db);

    return res.status(201).json({
      mediaId,
      mediaUrl: `/api/chat-media/${mediaId}`,
      mimeType: detectedMime,
      mediaName: meta.originalName,
    });
  });

  app.get("/api/chat-media/:mediaId", requireAuth, (req: AuthedRequest, res) => {
    const mediaId = String(req.params.mediaId || "");
    if (!/^[a-zA-Z0-9_-]+$/.test(mediaId)) {
      return res.status(400).json({ error: "Invalid media ID." });
    }
    const db = readDb();
    const meta = db.media.find((m) => m.id === mediaId);
    if (!meta) return res.status(404).json({ error: "Media not found." });

    const safeFile = path.resolve(MEDIA_DIR, meta.fileName);
    if (!safeFile.startsWith(MEDIA_DIR + path.sep) || !fs.existsSync(safeFile)) {
      return res.status(404).json({ error: "Media file missing." });
    }

    const stat = fs.statSync(safeFile);
    const totalSize = stat.size;
    const cleanMime = String(meta.mimeType || "application/octet-stream").split(";")[0].trim();
    const rangeHeader = req.headers.range;

    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "private, max-age=3600");

    if (rangeHeader && /^bytes=\d*-\d*$/i.test(rangeHeader)) {
      const [startRaw, endRaw] = rangeHeader.replace(/^bytes=/i, "").split("-");
      const start = startRaw ? Number.parseInt(startRaw, 10) : 0;
      const end = endRaw ? Math.min(totalSize - 1, Number.parseInt(endRaw, 10)) : totalSize - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
        res.status(416).setHeader("Content-Range", `bytes */${totalSize}`);
        return res.end();
      }
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
      res.setHeader("Content-Length", String(end - start + 1));
      res.setHeader("Content-Type", cleanMime);
      return fs.createReadStream(safeFile, { start, end }).pipe(res);
    }

    res.setHeader("Content-Length", String(totalSize));
    res.setHeader("Content-Type", cleanMime);
    fs.createReadStream(safeFile).pipe(res);
  });

  app.post("/api/statuses", requireAuth, (req: AuthedRequest, res) => {
    const { type = "text", text = "", bgColor = "#075E54", mediaUrl, durationSec } = req.body ?? {};
    const cleanText = String(text || "").trim().slice(0, 280);
    if (!cleanText && !mediaUrl) {
      return res.status(400).json({ error: "Write a status message, attach a photo, or record a voice note." });
    }

    const db = readDb();
    const now = Date.now();
    const resolvedType: "text" | "image" | "audio" =
      type === "audio" && typeof mediaUrl === "string"
        ? "audio"
        : type === "image" && typeof mediaUrl === "string"
        ? "image"
        : "text";

    const newStatus: StoredStatus = {
      id: `st_${now}_${crypto.randomBytes(3).toString("hex")}`,
      ownerEmail: req.user!.email,
      ownerName: req.user!.name,
      avatarColor: req.user!.avatarColor || pickAvatarColor(req.user!.email),
      ownerDpUrl:
        normalizePrivacy(req.user!.privacy).profilePhotoVisibility === "everyone"
          ? req.user!.dpUrl
          : undefined,
      type: resolvedType,
      text: cleanText,
      bgColor: /^#[0-9a-fA-F]{6}$/.test(String(bgColor)) ? String(bgColor) : "#075E54",
      mediaUrl: typeof mediaUrl === "string" ? mediaUrl : undefined,
      ...(resolvedType === "audio" && typeof durationSec === "number" && durationSec > 0
        ? { durationSec: Math.min(180, Math.round(durationSec)) }
        : {}),
      viewedBy: [req.user!.email],
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    };
    db.statuses.unshift(newStatus);
    db.statuses = db.statuses.slice(0, 60);
    const author = db.users.find((u) => u.email === req.user!.email);
    if (author) {
      const analytics = ensureUserAnalytics(author);
      analytics.statusesPosted += 1;
      analytics.lastActiveAt = new Date(now).toISOString();
    }
    writeDb(db);

    const recipients =
      !db.settings.allowMemberToMemberChat && req.user!.role !== "admin"
        ? [ADMIN_EMAIL, req.user!.email]
        : db.users.filter((u) => u.status === "active").map((u) => u.email);
    broadcastToEmails(recipients, { type: "status:created", status: newStatus });

    res.status(201).json({ status: newStatus });
  });

  app.post("/api/statuses/:statusId/view", requireAuth, (req: AuthedRequest, res) => {
    const statusId = String(req.params.statusId || "");
    const db = readDb();
    const st = db.statuses.find((s) => s.id === statusId);
    if (!st) return res.status(404).json({ error: "Status not found." });

    if (!st.viewedBy.includes(req.user!.email)) {
      st.viewedBy.push(req.user!.email);
      writeDb(db);
      broadcastToEmails(
        db.users.map((u) => u.email),
        { type: "status:updated", status: st }
      );
    }
    res.json({ status: st });
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : "Internal server error.";
    res.status(500).json({ error: message });
  });

  const server = http.createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === "true" ? false : true,
        ws: { server },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          if (
            filePath.endsWith("index.html") ||
            filePath.endsWith("sw.js") ||
            filePath.endsWith("manifest.webmanifest") ||
            filePath.endsWith("build-meta.json")
          ) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
          }
        },
      })
    );
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // ---------- Attach Real-Time WebSocket Server (/ws) on Same Port ----------
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const pathname = (req.url || "").split("?")[0];
    if (pathname === "/ws") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    }
  });

  wss.on("connection", (ws) => {
    let authedUserEmail: string | null = null;

    const authTimeout = setTimeout(() => {
      if (!authedUserEmail && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, "Auth timeout");
      }
    }, 6000);

    ws.on("message", (rawBuffer) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuffer.toString("utf-8")) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === "auth") {
        const token = typeof msg.token === "string" ? msg.token : "";
        const db = readDb();
        const user = authenticateBearerToken(db, token);
        if (!user) {
          ws.close(4001, "Invalid token");
          return;
        }
        if (user.status !== "active" || isUserAccessExpired(user)) {
          ws.close(4003, "Account inactive or expired");
          return;
        }

        clearTimeout(authTimeout);
        authedUserEmail = user.email;
        if (!onlineSocketsByEmail.has(user.email)) {
          onlineSocketsByEmail.set(user.email, new Set());
        }
        onlineSocketsByEmail.get(user.email)!.add(ws);

        ensureTeamCommunityChat(db);
        const userAnalytics = ensureUserAnalytics(user);
        userAnalytics.lastActiveAt = new Date().toISOString();

        // Mark any messages waiting for this user as delivered
        const updatedDeliveries: Array<{ chatId: string; messageId: string; deliveredTo: string[] }> = [];
        const userChatIds = new Set(
          db.chats.filter((c) => c.participantEmails.includes(user.email)).map((c) => c.id)
        );
        for (const m of db.messages) {
          if (userChatIds.has(m.chatId) && !m.deliveredTo.includes(user.email)) {
            m.deliveredTo.push(user.email);
            updatedDeliveries.push({
              chatId: m.chatId,
              messageId: m.id,
              deliveredTo: m.deliveredTo,
            });
          }
        }
        writeDb(db);

        // Send initial state
        ws.send(JSON.stringify(buildSyncPayloadForUser(db, user.email)));
        broadcastPresenceToAll();

        // Notify senders of newly delivered receipts
        for (const upd of updatedDeliveries) {
          const chat = db.chats.find((c) => c.id === upd.chatId);
          if (chat) {
            broadcastToEmails(chat.participantEmails, {
              type: "message:receipt",
              ...upd,
            });
          }
        }
        return;
      }

      if (!authedUserEmail) return;

      if (msg.type === "message:send") {
        const chatId = String(msg.chatId || "");
        const tempId = typeof msg.tempId === "string" ? msg.tempId : undefined;
        const msgType = (["text", "image", "audio", "video", "file"].includes(String(msg.msgType))
          ? String(msg.msgType)
          : "text") as StoredMessage["type"];
        const text = String(msg.text || "").trim().slice(0, 4000);
        const mediaUrl = typeof msg.mediaUrl === "string" ? msg.mediaUrl : undefined;
        const mediaName = typeof msg.mediaName === "string" ? msg.mediaName : undefined;
        const mimeType = typeof msg.mimeType === "string" ? msg.mimeType : undefined;
        const replyToId = typeof msg.replyToId === "string" ? msg.replyToId : undefined;

        if (!text && !mediaUrl) return;

        const db = readDb();
        const chat = db.chats.find((c) => c.id === chatId);
        const sender = db.users.find((u) => u.email === authedUserEmail);
        if (!chat || !sender || !chat.participantEmails.includes(authedUserEmail)) return;
        if (isUserAccessExpired(sender)) return;

        // Enforce Admin-only privacy mode if disabled for member-to-member chats
        if (
          !db.settings.allowMemberToMemberChat &&
          sender.role !== "admin" &&
          !(chat.type === "direct" && chat.participantEmails.includes(ADMIN_EMAIL))
        ) {
          return;
        }

        const now = new Date().toISOString();
        const deliveredTo = chat.participantEmails.filter(
          (em) => em === authedUserEmail || isUserOnline(em)
        );
        const expiresAt =
          chat.disappearingHours && chat.disappearingHours > 0
            ? new Date(Date.now() + chat.disappearingHours * 3600 * 1000).toISOString()
            : undefined;

        const stored: StoredMessage = {
          id: `msg_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
          chatId,
          senderEmail: sender.email,
          senderName: sender.name,
          type: msgType,
          text,
          mediaUrl,
          mediaName,
          mimeType,
          replyToId,
          reactions: {},
          deliveredTo,
          readBy: [sender.email],
          expiresAt,
          createdAt: now,
        };

        db.messages.push(stored);
        if (db.messages.length > 2000) {
          db.messages = db.messages.slice(-2000);
        }
        const senderAnalytics = ensureUserAnalytics(sender);
        senderAnalytics.messagesSent += 1;
        senderAnalytics.lastActiveAt = now;

        chat.lastMessagePreview = formatMessagePreview(stored).slice(0, 120);
        chat.lastMessageAt = now;
        chat.lastMessageSender = sender.name;
        chat.updatedAt = now;
        if (chat.hiddenFor && chat.hiddenFor.length > 0) {
          chat.hiddenFor = [];
        }
        writeDb(db);

        broadcastToEmails(chat.participantEmails, {
          type: "message:new",
          message: { ...stored, tempId },
          chatSummary: {
            id: chat.id,
            lastMessagePreview: chat.lastMessagePreview,
            lastMessageAt: chat.lastMessageAt,
            lastMessageSender: chat.lastMessageSender,
          },
        });

        // If user messaged Admin directly while Admin is offline, auto-reply with Urdu AI
        if (
          chat.type === "direct" &&
          chat.participantEmails.includes(ADMIN_EMAIL) &&
          sender.email !== ADMIN_EMAIL &&
          msgType === "text" &&
          text &&
          db.settings.aiAutoReplyWhenOffline &&
          !isUserOnline(ADMIN_EMAIL) &&
          geminiClient
        ) {
          const recentHistory = db.messages
            .filter((m) => m.chatId === chat.id && m.id !== stored.id && m.type === "text" && m.text)
            .slice(-6)
            .map((m) => ({
              role: (m.senderEmail === ADMIN_EMAIL ? "model" : "user") as "user" | "model",
              text: m.text,
            }));

          void generateUrduAiReply({
            db,
            userName: sender.name,
            userQuestion: text,
            history: recentHistory,
          })
            .then((aiText) => {
              const latestDb = readDb();
              const latestChat = latestDb.chats.find((c) => c.id === chat.id);
              if (!latestChat || isUserOnline(ADMIN_EMAIL)) return;

              const aiNow = new Date().toISOString();
              const aiMsg: StoredMessage = {
                id: `msg_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
                chatId: latestChat.id,
                senderEmail: ADMIN_EMAIL,
                senderName: "Asad AI (Urdu Assistant)",
                type: "text",
                text: aiText,
                isAiReply: true,
                reactions: {},
                deliveredTo: [ADMIN_EMAIL, sender.email],
                readBy: [ADMIN_EMAIL],
                createdAt: aiNow,
              };
              latestDb.messages.push(aiMsg);
              latestChat.lastMessagePreview = formatMessagePreview(aiMsg).slice(0, 120);
              latestChat.lastMessageAt = aiNow;
              latestChat.lastMessageSender = "Asad AI";
              latestChat.updatedAt = aiNow;
              writeDb(latestDb);

              broadcastToEmails(latestChat.participantEmails, {
                type: "message:new",
                message: aiMsg,
                chatSummary: {
                  id: latestChat.id,
                  lastMessagePreview: latestChat.lastMessagePreview,
                  lastMessageAt: latestChat.lastMessageAt,
                  lastMessageSender: latestChat.lastMessageSender,
                },
              });
            })
            .catch(() => {
              // Silent fallback if AI service temporarily unavailable
            });
        }
        return;
      }

      if (msg.type === "message:read") {
        const chatId = String(msg.chatId || "");
        const db = readDb();
        const chat = db.chats.find((c) => c.id === chatId);
        const reader = db.users.find((u) => u.email === authedUserEmail);
        if (!chat || !reader || !chat.participantEmails.includes(authedUserEmail)) return;

        const sendReadReceipt = normalizePrivacy(reader.privacy).readReceipts;
        const updated: Array<{ chatId: string; messageId: string; deliveredTo: string[]; readBy: string[] }> = [];
        for (const m of db.messages) {
          if (m.chatId === chatId) {
            let dirty = false;
            if (!m.deliveredTo.includes(authedUserEmail)) {
              m.deliveredTo.push(authedUserEmail);
              dirty = true;
            }
            if (sendReadReceipt && !m.readBy.includes(authedUserEmail)) {
              m.readBy.push(authedUserEmail);
              dirty = true;
            }
            if (dirty) {
              updated.push({
                chatId,
                messageId: m.id,
                deliveredTo: m.deliveredTo,
                readBy: m.readBy,
              });
            }
          }
        }
        if (updated.length > 0) {
          writeDb(db);
          for (const u of updated) {
            broadcastToEmails(chat.participantEmails, {
              type: "message:receipt",
              ...u,
            });
          }
        }
        return;
      }

      if (msg.type === "message:edit") {
        const messageId = String(msg.messageId || "");
        const newText = String(msg.text || "").trim().slice(0, 4000);
        if (!messageId || !newText) return;

        const db = readDb();
        const target = db.messages.find((m) => m.id === messageId);
        if (!target || target.senderEmail !== authedUserEmail || target.deletedForEveryone) return;
        const chat = db.chats.find((c) => c.id === target.chatId);
        if (!chat || !chat.participantEmails.includes(authedUserEmail)) return;

        target.text = newText;
        target.editedAt = new Date().toISOString();

        const lastInChat = [...db.messages].reverse().find((m) => m.chatId === chat.id);
        if (lastInChat && lastInChat.id === target.id) {
          chat.lastMessagePreview = formatMessagePreview(target).slice(0, 120);
        }
        writeDb(db);

        broadcastToEmails(chat.participantEmails, {
          type: "message:updated",
          message: target,
          chatSummary: {
            id: chat.id,
            lastMessagePreview: chat.lastMessagePreview,
            lastMessageAt: chat.lastMessageAt,
            lastMessageSender: chat.lastMessageSender,
          },
        });
        return;
      }

      if (msg.type === "message:star") {
        const messageId = String(msg.messageId || "");
        const db = readDb();
        const target = db.messages.find((m) => m.id === messageId);
        if (!target || target.deletedForEveryone) return;
        const chat = db.chats.find((c) => c.id === target.chatId);
        if (!chat || !chat.participantEmails.includes(authedUserEmail)) return;

        const current = target.starredBy || [];
        if (current.includes(authedUserEmail)) {
          target.starredBy = current.filter((e) => e !== authedUserEmail);
        } else {
          target.starredBy = [...current, authedUserEmail];
        }
        writeDb(db);

        broadcastToEmails(chat.participantEmails, {
          type: "message:updated",
          message: target,
        });
        return;
      }

      if (msg.type === "message:pin") {
        const chatId = String(msg.chatId || "");
        const messageId = msg.messageId ? String(msg.messageId) : undefined;
        const db = readDb();
        const chat = db.chats.find((c) => c.id === chatId);
        if (!chat || !chat.participantEmails.includes(authedUserEmail)) return;

        if (messageId) {
          const exists = db.messages.some(
            (m) => m.id === messageId && m.chatId === chatId && !m.deletedForEveryone
          );
          if (!exists) return;
          chat.pinnedMessageId = chat.pinnedMessageId === messageId ? undefined : messageId;
        } else {
          chat.pinnedMessageId = undefined;
        }
        writeDb(db);
        broadcastToEmails(chat.participantEmails, { type: "chat:updated", chat });
        return;
      }

      if (msg.type === "message:forward") {
        const messageId = String(msg.messageId || "");
        const targetChatId = String(msg.targetChatId || "");
        if (!messageId || !targetChatId) return;

        const db = readDb();
        const source = db.messages.find((m) => m.id === messageId);
        const sender = db.users.find((u) => u.email === authedUserEmail);
        if (!source || !sender || source.deletedForEveryone) return;

        const sourceChat = db.chats.find((c) => c.id === source.chatId);
        const targetChat = db.chats.find((c) => c.id === targetChatId);
        if (
          !sourceChat ||
          !targetChat ||
          !sourceChat.participantEmails.includes(authedUserEmail) ||
          !targetChat.participantEmails.includes(authedUserEmail)
        ) {
          return;
        }

        const now = new Date().toISOString();
        const deliveredTo = targetChat.participantEmails.filter(
          (em) => em === authedUserEmail || isUserOnline(em)
        );

        const forwarded: StoredMessage = {
          id: `msg_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`,
          chatId: targetChat.id,
          senderEmail: sender.email,
          senderName: sender.name,
          type: source.type,
          text: source.text,
          mediaUrl: source.mediaUrl,
          mediaName: source.mediaName,
          mimeType: source.mimeType,
          forwardedFromName: source.senderName,
          reactions: {},
          deliveredTo,
          readBy: [sender.email],
          createdAt: now,
        };

        db.messages.push(forwarded);
        targetChat.lastMessagePreview = formatMessagePreview(forwarded).slice(0, 120);
        targetChat.lastMessageAt = now;
        targetChat.lastMessageSender = sender.name;
        targetChat.updatedAt = now;
        writeDb(db);

        broadcastToEmails(targetChat.participantEmails, {
          type: "message:new",
          message: forwarded,
          chatSummary: {
            id: targetChat.id,
            lastMessagePreview: targetChat.lastMessagePreview,
            lastMessageAt: targetChat.lastMessageAt,
            lastMessageSender: targetChat.lastMessageSender,
          },
        });
        return;
      }

      if (msg.type === "message:react") {
        const messageId = String(msg.messageId || "");
        const emoji = String(msg.emoji || "").trim().slice(0, 8);
        if (!messageId || !emoji) return;

        const db = readDb();
        const target = db.messages.find((m) => m.id === messageId);
        if (!target) return;
        const chat = db.chats.find((c) => c.id === target.chatId);
        if (!chat || !chat.participantEmails.includes(authedUserEmail)) return;

        const currentList = target.reactions[emoji] || [];
        if (currentList.includes(authedUserEmail)) {
          target.reactions[emoji] = currentList.filter((e) => e !== authedUserEmail);
          if (target.reactions[emoji].length === 0) delete target.reactions[emoji];
        } else {
          target.reactions[emoji] = [...currentList, authedUserEmail];
        }
        writeDb(db);

        broadcastToEmails(chat.participantEmails, {
          type: "message:updated",
          message: target,
        });
        return;
      }

      if (msg.type === "message:delete") {
        const messageId = String(msg.messageId || "");
        const db = readDb();
        const target = db.messages.find((m) => m.id === messageId);
        const actor = db.users.find((u) => u.email === authedUserEmail);
        if (!target || (!actor || (target.senderEmail !== authedUserEmail && actor.role !== "admin"))) {
          return;
        }
        const chat = db.chats.find((c) => c.id === target.chatId);
        if (!chat) return;

        target.deletedForEveryone = true;
        target.text = "";
        target.mediaUrl = undefined;
        target.reactions = {};

        const lastInChat = [...db.messages].reverse().find((m) => m.chatId === chat.id);
        if (lastInChat && lastInChat.id === target.id) {
          chat.lastMessagePreview = "This message was deleted";
        }
        writeDb(db);

        broadcastToEmails(chat.participantEmails, {
          type: "message:updated",
          message: target,
          chatSummary: {
            id: chat.id,
            lastMessagePreview: chat.lastMessagePreview,
            lastMessageAt: chat.lastMessageAt,
            lastMessageSender: chat.lastMessageSender,
          },
        });
        return;
      }

      if (msg.type === "message:delete_for_me") {
        const messageId = String(msg.messageId || "");
        const db = readDb();
        const target = db.messages.find((m) => m.id === messageId);
        if (!target) return;
        const chat = db.chats.find((c) => c.id === target.chatId);
        if (!chat || !chat.participantEmails.includes(authedUserEmail)) return;

        if (!Array.isArray(target.deletedFor)) {
          target.deletedFor = [];
        }
        if (!target.deletedFor.includes(authedUserEmail)) {
          target.deletedFor.push(authedUserEmail);
          writeDb(db);
        }

        const viewerEmail = authedUserEmail;
        const visibleAfterDelete = db.messages.filter(
          (m) => m.chatId === chat.id && !m.deletedFor?.includes(viewerEmail)
        );
        const lastVisible = visibleAfterDelete[visibleAfterDelete.length - 1];

        sendToEmail(authedUserEmail, {
          type: "message:removed_for_me",
          messageId: target.id,
          chatId: chat.id,
          chatSummary: {
            id: chat.id,
            lastMessagePreview: lastVisible
              ? formatMessagePreview(lastVisible).slice(0, 120)
              : "Chat cleared",
            lastMessageAt: lastVisible?.createdAt || chat.lastMessageAt,
            lastMessageSender: lastVisible?.senderName || chat.lastMessageSender,
          },
        });
        return;
      }

      if (msg.type === "chat:clear") {
        const chatId = String(msg.chatId || "");
        const db = readDb();
        const chat = db.chats.find((c) => c.id === chatId);
        if (!chat || !chat.participantEmails.includes(authedUserEmail)) return;
        const now = new Date().toISOString();
        chat.clearedAtBy = { ...(chat.clearedAtBy || {}), [authedUserEmail]: now };
        writeDb(db);
        sendToEmail(authedUserEmail, {
          type: "chat:cleared_for_me",
          chatId: chat.id,
          clearedAt: now,
        });
        return;
      }

      if (msg.type === "chat:delete") {
        const chatId = String(msg.chatId || "");
        const scope = msg.scope === "everyone" ? "everyone" : "me";
        const db = readDb();
        const chat = db.chats.find((c) => c.id === chatId);
        const actor = db.users.find((u) => u.email === authedUserEmail);
        if (!chat || !actor || !chat.participantEmails.includes(authedUserEmail)) return;

        if (
          scope === "everyone" &&
          chat.id !== "chat_team_community" &&
          (actor.role === "admin" || chat.createdBy === authedUserEmail)
        ) {
          const participants = [...chat.participantEmails];
          db.chats = db.chats.filter((c) => c.id !== chat.id);
          db.messages = db.messages.filter((m) => m.chatId !== chat.id);
          writeDb(db);
          broadcastToEmails(participants, {
            type: "chat:deleted",
            chatId: chat.id,
          });
          return;
        }

        const now = new Date().toISOString();
        chat.clearedAtBy = { ...(chat.clearedAtBy || {}), [authedUserEmail]: now };
        chat.hiddenFor = Array.from(new Set([...(chat.hiddenFor || []), authedUserEmail]));
        writeDb(db);
        sendToEmail(authedUserEmail, {
          type: "chat:deleted",
          chatId: chat.id,
        });
        return;
      }

      if (msg.type === "typing") {
        const chatId = String(msg.chatId || "");
        const isTyping = Boolean(msg.isTyping);
        const db = readDb();
        const chat = db.chats.find((c) => c.id === chatId);
        const sender = db.users.find((u) => u.email === authedUserEmail);
        if (!chat || !sender || !chat.participantEmails.includes(authedUserEmail)) return;

        broadcastToEmails(
          chat.participantEmails,
          {
            type: "typing",
            chatId,
            email: sender.email,
            name: sender.name,
            isTyping,
          },
          sender.email
        );
        return;
      }

      // Real WebRTC P2P Call Signaling (Voice & Video calls)
      if (
        msg.type === "call:offer" ||
        msg.type === "call:answer" ||
        msg.type === "call:ice" ||
        msg.type === "call:reject" ||
        msg.type === "call:hangup"
      ) {
        const targetEmail = String(msg.targetEmail || "").trim().toLowerCase();
        if (!targetEmail || targetEmail === authedUserEmail) return;

        const db = readDb();
        const sender = db.users.find((u) => u.email === authedUserEmail);
        const receiver = db.users.find((u) => u.email === targetEmail && u.status === "active");
        if (!sender || !receiver) return;

        sendToEmail(targetEmail, {
          type: msg.type,
          fromEmail: sender.email,
          fromName: sender.name,
          chatId: typeof msg.chatId === "string" ? msg.chatId : "",
          mode: msg.mode === "video" ? "video" : "audio",
          sdp: msg.sdp,
          candidate: msg.candidate,
          reason: typeof msg.reason === "string" ? msg.reason : undefined,
        });
      }
    });

    ws.on("close", () => {
      clearTimeout(authTimeout);
      if (!authedUserEmail) return;
      const set = onlineSocketsByEmail.get(authedUserEmail);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          onlineSocketsByEmail.delete(authedUserEmail);
          const db = readDb();
          const u = db.users.find((item) => item.email === authedUserEmail);
          if (u) {
            u.lastSeen = new Date().toISOString();
            writeDb(db);
          }
        }
      }
      broadcastPresenceToAll();
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`SM AUTOMATIONS Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
