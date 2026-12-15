export type UserRole = "admin" | "member";

export interface PrivacySettings {
  lastSeenVisibility: "everyone" | "nobody";
  profilePhotoVisibility: "everyone" | "nobody";
  readReceipts: boolean;
}

export interface PlatformConfig {
  publicSignupEnabled: boolean;
  requireAdminApproval: boolean;
  allowMemberToMemberChat: boolean;
  aiAutoReplyWhenOffline: boolean;
  appName: string;
  appTagline: string;
  appVersion: string;
  themeId?: string;
  fontId?: string;
  animationThemeId?: string;
  wallpaperId?: string;
  accentColor: string;
  welcomeMessage?: string;
  bannerMessage?: string;
  appBannerUrl?: string;
  masterInviteCode?: string;
  buildId?: string;
  forceUpdateRequired?: boolean;
  updateReleaseId?: string;
  customFeatureBanner?: {
    title: string;
    body: string;
    badge?: string;
  } | null;
}

export interface AppUpdatePost {
  id: string;
  version?: string;
  title: string;
  body: string;
  category: "feature" | "announcement" | "maintenance" | "release";
  imageUrl?: string;
  createdBy: string;
  createdAt: string;
}

export interface NichePost {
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

export interface UserUsageAnalytics {
  loginCount: number;
  activeMinutes: number;
  messagesSent: number;
  statusesPosted: number;
  aiQuestionsAsked: number;
  lastActiveAt?: string;
}

export interface LockResetRequest {
  id: string;
  userEmail: string;
  userName: string;
  scope?: "chat_lock" | "app_lock";
  note?: string;
  status: "pending" | "approved" | "rejected" | "used";
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  phone?: string;
  username?: string;
  name: string;
  age?: number;
  gender?: "male" | "female" | "other";
  role: UserRole;
  createdAt: string;
  status: "active" | "pending" | "suspended" | "left";
  accessExpiresAt?: string;
  approvedAt?: string;
  leftAt?: string;
  lastSeen?: string;
  personalInviteCode?: string;
  joinedInviteCode?: string;
  about?: string;
  avatarColor?: string;
  dpUrl?: string;
  bannerUrl?: string;
  privacy?: PrivacySettings;
  hasChatLockPin?: boolean;
  lockedChatIds?: string[];
  appLockEnabled?: boolean;
  hasAppLockPin?: boolean;
  appLockTimeoutMinutes?: 0 | 1 | 5 | 15;
  analytics?: UserUsageAnalytics;
}

export interface JoinedUserArchiveRecord {
  id: string;
  name: string;
  username: string;
  email: string;
  phone?: string;
  age?: number;
  gender?: "male" | "female" | "other";
  about?: string;
  avatarColor?: string;
  status: "active" | "pending" | "suspended" | "left";
  createdAt: string;
  approvedAt?: string;
  leftAt?: string;
  lastSeen?: string;
  personalInviteCode: string;
  inviteUrl: string;
  rejoinUrl: string;
  analytics?: UserUsageAnalytics;
}

export interface InviteCodeRecord {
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

export interface ContactUser {
  id: string;
  email: string;
  phone?: string;
  username?: string;
  name: string;
  role: UserRole;
  about: string;
  avatarColor: string;
  dpUrl?: string;
  bannerUrl?: string;
  online: boolean;
  lastSeen?: string;
}

export type ChatType = "direct" | "group";

export interface ChatThread {
  id: string;
  type: ChatType;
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
}

export type MessageType = "text" | "image" | "audio" | "video" | "file";

export interface ChatMessage {
  id: string;
  tempId?: string;
  chatId: string;
  senderEmail: string;
  senderName: string;
  type: MessageType;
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

export interface UserStatusUpdate {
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

export interface TypingState {
  chatId: string;
  email: string;
  name: string;
  isTyping: boolean;
}

export interface PublicRoomSummary {
  id: string;
  name: string;
  description?: string;
  avatarColor: string;
  memberCount: number;
  joined: boolean;
  createdBy: string;
}

export interface CallState {
  mode: "audio" | "video";
  direction: "outgoing" | "incoming";
  status: "ringing" | "connecting" | "connected";
  peerEmail: string;
  peerName: string;
  chatId: string;
  offerSdp?: RTCSessionDescriptionInit;
}

export interface AiChatSource {
  title: string;
  uri: string;
}

export interface AiChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  botType?: "user" | "admin";
  saved?: boolean;
  audioBase64?: string;
  forwardedToAdmin?: boolean;
  chatId?: string;
  executedActions?: string[];
  appliedUpdates?: string[];
  videoProject?: MediaStudioProject;
  builderPrompt?: string;
  sources?: AiChatSource[];
  isError?: boolean;
  retryPayload?: string;
  createdAt: string;
}

export interface CreatorAccount {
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

export interface ViralResearchResult {
  platform: "tiktok" | "youtube" | "both";
  query: string;
  report: string;
  sources: AiChatSource[];
  researchedAt: string;
}

export interface UserAiInquiry {
  id: string;
  userId?: string;
  userEmail: string;
  userName: string;
  userUsername?: string;
  userPhone?: string;
  question: string;
  aiReply?: string;
  escalatedToAdmin?: boolean;
  status: "pending" | "reviewed";
  createdAt: string;
}

export interface MediaStudioScene {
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

export interface MediaStudioFilterParams {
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

export interface MediaStudioArtSpec {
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

export interface MediaStudioProject {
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
  scenes?: MediaStudioScene[];
  voiceoverAudioUrl?: string;
  voiceoverAudioBase64?: string;
  filterParams?: MediaStudioFilterParams;
  artSpec?: MediaStudioArtSpec;
  imageUrl?: string;
  sourceImage?: string;
  targetStyle?: string;
  createdBy: string;
  createdAt: string;
}

