import React, { useMemo, useState } from "react";
import {
  Hash,
  Lock,
  LockOpen,
  Menu,
  MessageSquarePlus,
  MoreVertical,
  Search,
  Settings,
  Share2,
  Star,
  Timer,
  Trash2,
  Users,
} from "lucide-react";
import { useAppLanguage } from "../contexts/LanguageContext";
import { ChatMessage, ChatThread, ContactUser } from "../types";
import { AvatarView } from "./AvatarView";

interface ChatListPaneProps {
  authToken: string;
  currentUserEmail: string;
  chats: ChatThread[];
  messages: ChatMessage[];
  contacts: ContactUser[];
  activeChatId: string | null;
  lockedChatIds: string[];
  lockedFolderUnlocked: boolean;
  appLockEnabled?: boolean;
  onLockAppNow?: () => void;
  onOpenSettings?: () => void;
  onOpenShareLink?: () => void;
  onOpenFeaturesSidebar?: () => void;
  onToggleLockedFolder: () => void;
  onSelectChat: (chatId: string) => void;
  onOpenNewChat: () => void;
  onOpenPublicRooms: () => void;
  onOpenNewGroup: () => void;
  onClearChat?: (chatId: string) => void;
  onDeleteChat?: (chatId: string, scope: "me" | "everyone") => void;
}

function formatChatTime(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  const now = new Date();
  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const ChatListPane: React.FC<ChatListPaneProps> = ({
  authToken,
  currentUserEmail,
  chats,
  messages,
  contacts,
  activeChatId,
  lockedChatIds,
  lockedFolderUnlocked,
  appLockEnabled,
  onLockAppNow,
  onOpenSettings,
  onOpenShareLink,
  onOpenFeaturesSidebar,
  onToggleLockedFolder,
  onSelectChat,
  onOpenNewChat,
  onOpenPublicRooms,
  onOpenNewGroup,
  onClearChat,
  onDeleteChat,
}) => {
  const { t } = useAppLanguage();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "groups" | "rooms" | "starred">("all");
  const [openChatMenuId, setOpenChatMenuId] = useState<string | null>(null);

  const lockedSet = useMemo(() => new Set(lockedChatIds), [lockedChatIds]);

  const unreadByChat = useMemo(() => {
    const map: Record<string, number> = {};
    for (const m of messages) {
      if (m.senderEmail !== currentUserEmail && !m.readBy.includes(currentUserEmail)) {
        map[m.chatId] = (map[m.chatId] || 0) + 1;
      }
    }
    return map;
  }, [messages, currentUserEmail]);

  const starredMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages
      .filter((m) => !m.deletedForEveryone && m.starredBy?.includes(currentUserEmail))
      .filter((m) => !lockedSet.has(m.chatId) || lockedFolderUnlocked)
      .filter((m) => {
        if (!q) return true;
        return (
          m.text.toLowerCase().includes(q) ||
          m.senderName.toLowerCase().includes(q) ||
          (m.mediaName || "").toLowerCase().includes(q)
        );
      })
      .reverse();
  }, [messages, currentUserEmail, search, lockedSet, lockedFolderUnlocked]);

  const lockedChatsCount = useMemo(
    () => chats.filter((c) => lockedSet.has(c.id)).length,
    [chats, lockedSet]
  );

  const enrichedChats = useMemo(() => {
    return chats
      .filter((chat) => {
        if (lockedSet.has(chat.id) && !lockedFolderUnlocked) return false;
        return true;
      })
      .map((chat) => {
        if (chat.type === "direct") {
          const otherEmail =
            chat.participantEmails.find((e) => e !== currentUserEmail) || currentUserEmail;
          const contact = contacts.find((c) => c.email === otherEmail);
          const safeChatName =
            chat.name && !chat.name.includes("@") && !/^\+?\d{7,}$/.test(chat.name.trim())
              ? chat.name
              : "";
          const displayHandle = contact?.username
            ? `@${contact.username}`
            : contact?.name
            ? `@${contact.name.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`
            : undefined;
          return {
            ...chat,
            displayName: contact?.name || safeChatName || displayHandle || "Member",
            displayHandle,
            displayColor: contact?.avatarColor || chat.avatarColor,
            displayDpUrl: contact?.dpUrl,
            isOnline: Boolean(contact?.online),
            isLocked: lockedSet.has(chat.id),
            unreadCount: unreadByChat[chat.id] || 0,
          };
        }
        return {
          ...chat,
          displayName: chat.name,
          displayHandle: undefined as string | undefined,
          displayColor: chat.avatarColor,
          displayDpUrl: chat.avatarUrl,
          isOnline: false,
          isLocked: lockedSet.has(chat.id),
          unreadCount: unreadByChat[chat.id] || 0,
        };
      })
      .filter((c) => {
        if (filter === "unread" && c.unreadCount === 0) return false;
        if (filter === "groups" && (c.type !== "group" || c.isPublic)) return false;
        if (filter === "rooms" && !(c.type === "group" && c.isPublic)) return false;
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
          c.displayName.toLowerCase().includes(q) ||
          (c.lastMessagePreview || "").toLowerCase().includes(q)
        );
      });
  }, [
    chats,
    contacts,
    currentUserEmail,
    unreadByChat,
    filter,
    search,
    lockedSet,
    lockedFolderUnlocked,
  ]);

  return (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          {onOpenFeaturesSidebar && (
            <button
              type="button"
              onClick={onOpenFeaturesSidebar}
              title="All Features & Quick Controls"
              aria-label="Open Features Sidebar"
              className="flex md:hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-primary)] text-white shadow-xs hover:bg-[var(--brand-deep)]"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
            {t("nav_chats")}
          </h1>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onOpenNewChat}
            title="New direct chat"
            aria-label="New direct chat"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <MessageSquarePlus className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenPublicRooms}
            title="Public chat rooms"
            aria-label="Public chat rooms"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Hash className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenNewGroup}
            title="New group"
            aria-label="New group"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Users className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </button>
          {onOpenShareLink && (
            <button
              type="button"
              onClick={onOpenShareLink}
              title="Share App & Invite Link"
              aria-label="Share App & Invite Link"
              className="hidden md:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full text-[var(--brand-primary)] hover:bg-[var(--brand-soft)]"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {appLockEnabled && onLockAppNow && (
            <button
              type="button"
              onClick={onLockAppNow}
              title="Lock App"
              aria-label="Lock App"
              className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full text-[var(--brand-primary)] hover:bg-[var(--brand-soft)]"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Settings"
              aria-label="Settings"
              className="hidden md:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Settings className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Search & Filter */}
      <div className="space-y-2.5 px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              filter === "starred" ? "Search starred messages" : "Search chats or messages"
            }
            className="h-9 w-full rounded-lg bg-slate-100 dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "unread", label: "Unread" },
              { id: "rooms", label: "Rooms" },
              { id: "groups", label: "Groups" },
              { id: "starred", label: "Starred" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? "bg-[var(--brand-soft)] text-[var(--brand-soft-text)] font-semibold"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Locked Chats Folder Row */}
      {lockedChatsCount > 0 && filter !== "starred" && (
        <button
          type="button"
          onClick={onToggleLockedFolder}
          className="flex w-full items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand-soft-text)]">
              {lockedFolderUnlocked ? (
                <LockOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Lock className="h-4 w-4" aria-hidden="true" />
              )}
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {lockedFolderUnlocked ? "Locked Chats Unlocked" : "Locked Chats"}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lockedFolderUnlocked
                  ? "Tap to hide locked chats again"
                  : "Tap and enter password to open"}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[var(--brand-soft)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--brand-primary)] tabular-nums">
            {lockedChatsCount}
          </span>
        </button>
      )}

      {/* Chat List or Starred Feed */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
        {filter === "starred" ? (
          starredMessages.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              No starred messages yet. Tap the star icon on any message to bookmark it here.
            </div>
          ) : (
            starredMessages.map((msg) => {
              const parentChat = chats.find((c) => c.id === msg.chatId);
              return (
                <button
                  key={msg.id}
                  type="button"
                  onClick={() => {
                    setFilter("all");
                    onSelectChat(msg.chatId);
                  }}
                  className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70"
                >
                  <div className="flex w-full items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--brand-primary)] truncate">
                      {msg.senderName} · {parentChat?.name || "Chat"}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                      {formatChatTime(msg.createdAt)}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs text-slate-700 dark:text-slate-300">
                    {msg.text || msg.mediaName || msg.type}
                  </p>
                </button>
              );
            })
          )
        ) : enrichedChats.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No chats match your filter. Start a direct chat, join a public room, or create a group.
          </div>
        ) : (
          enrichedChats.map((chat) => {
            const isActive = chat.id === activeChatId;
            const menuOpen = openChatMenuId === chat.id;
            return (
              <div
                key={chat.id}
                className={`group relative flex w-full items-center gap-3 px-4 py-3 transition-colors ${
                  isActive
                    ? "bg-[var(--brand-soft)]/70 dark:bg-slate-800"
                    : "hover:bg-slate-50 dark:hover:bg-slate-800/60"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setOpenChatMenuId(null);
                    onSelectChat(chat.id);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div className="relative shrink-0">
                    <AvatarView
                      authToken={authToken}
                      dpUrl={chat.displayDpUrl}
                      name={chat.displayName}
                      color={chat.displayColor}
                      sizeClass="h-12 w-12"
                      kind={
                        chat.type === "group"
                          ? chat.isPublic
                            ? "public"
                            : "group"
                          : "direct"
                      }
                    />
                    {chat.type === "direct" && chat.isOnline && (
                      <span
                        title="Online"
                        className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900 bg-emerald-500"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {chat.displayName}
                        </span>
                        {chat.displayHandle && (
                          <span className="hidden sm:inline truncate font-mono text-[10px] font-medium text-[var(--brand-primary)]">
                            {chat.displayHandle}
                          </span>
                        )}
                        {chat.isLocked && (
                          <Lock
                            className="h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]"
                            aria-label="Locked chat"
                          />
                        )}
                        {chat.disappearingHours && chat.disappearingHours > 0 ? (
                          <Timer
                            className="h-3.5 w-3.5 shrink-0 text-slate-400"
                            aria-label="Disappearing messages active"
                          />
                        ) : null}
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] tabular-nums ${
                          chat.unreadCount > 0
                            ? "font-semibold text-[var(--brand-primary)]"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {formatChatTime(chat.lastMessageAt || chat.updatedAt)}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-slate-600 dark:text-slate-400">
                        {chat.type === "group" && chat.lastMessageSender
                          ? `${chat.lastMessageSender}: `
                          : ""}
                        {chat.lastMessagePreview || "Tap to open chat"}
                      </p>
                      {chat.unreadCount > 0 && (
                        <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--brand-primary)] px-1.5 font-mono text-[11px] font-bold text-white tabular-nums">
                          {chat.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                {(onClearChat || onDeleteChat) && (
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      aria-label={`Actions for ${chat.displayName}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenChatMenuId((cur) => (cur === chat.id ? null : chat.id));
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <MoreVertical className="h-4 w-4" aria-hidden="true" />
                    </button>

                    {menuOpen && (
                      <div className="absolute right-0 top-8 z-30 w-44 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl">
                        {onClearChat && (
                          <button
                            type="button"
                            onClick={() => {
                              onClearChat(chat.id);
                              setOpenChatMenuId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-amber-600" />
                            <span>Clear Chat for Me</span>
                          </button>
                        )}
                        {onDeleteChat && chat.id !== "chat_team_community" && (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteChat(chat.id, "me");
                              setOpenChatMenuId(null);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete Chat for Me</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
