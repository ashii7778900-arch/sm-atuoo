import React, { useEffect, useState } from "react";
import { Check, Globe, Hash, Loader2, Lock, MessageSquare, Share2, Users } from "lucide-react";
import { ChatThread, ContactUser, PublicRoomSummary } from "../types";
import { safeFetchJson } from "../utils/apiClient";
import { formatUserIdentity } from "../utils/contactDisplay";
import { AvatarView } from "./AvatarView";

interface ContactsViewProps {
  authToken: string;
  currentUserEmail: string;
  currentUserRole?: "admin" | "member";
  allowMemberToMemberChat?: boolean;
  contacts: ContactUser[];
  publicRooms: PublicRoomSummary[];
  initialTab?: "contacts" | "rooms" | "new_group";
  onOpenChat: (chat: ChatThread) => void;
  onOpenShareLink?: () => void;
}

export const ContactsView: React.FC<ContactsViewProps> = ({
  authToken,
  currentUserEmail,
  currentUserRole = "member",
  allowMemberToMemberChat = true,
  contacts,
  publicRooms,
  initialTab = "contacts",
  onOpenChat,
  onOpenShareLink,
}) => {
  const privateModeLocked = !allowMemberToMemberChat && currentUserRole !== "admin";
  const [mode, setMode] = useState<"contacts" | "rooms" | "new_group">(
    privateModeLocked ? "contacts" : initialTab
  );
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [isPublicRoom, setIsPublicRoom] = useState(false);
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(privateModeLocked ? "contacts" : initialTab);
  }, [initialTab, privateModeLocked]);

  const otherContacts = contacts.filter((c) => c.email !== currentUserEmail);

  const handleStartDirectChat = async (targetEmail: string) => {
    setBusyId(targetEmail);
    setError(null);
    try {
      const res = await safeFetchJson<{ chat: ChatThread }>(
        "/api/chats/direct",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetEmail }),
        },
        authToken
      );
      onOpenChat(res.chat);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start chat.");
    } finally {
      setBusyId(null);
    }
  };

  const handleJoinPublicRoom = async (roomId: string) => {
    setBusyId(roomId);
    setError(null);
    try {
      const res = await safeFetchJson<{ chat: ChatThread }>(
        `/api/chats/${encodeURIComponent(roomId)}/join`,
        { method: "POST" },
        authToken
      );
      onOpenChat(res.chat);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setBusyId(null);
    }
  };

  const toggleMember = (email: string) => {
    setSelectedEmails((prev) =>
      prev.includes(email) ? prev.filter((e) => e !== email) : [...prev, email]
    );
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setCreatingGroup(true);
    setError(null);
    try {
      const res = await safeFetchJson<{ chat: ChatThread }>(
        "/api/chats/group",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: groupName.trim(),
            description: groupDesc.trim(),
            participantEmails: selectedEmails,
            isPublic: isPublicRoom,
          }),
        },
        authToken
      );
      setGroupName("");
      setGroupDesc("");
      setSelectedEmails([]);
      setIsPublicRoom(false);
      onOpenChat(res.chat);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    } finally {
      setCreatingGroup(false);
    }
  };

  return (
    <div className="h-full w-full max-w-full overflow-y-auto overflow-x-hidden bg-[var(--brand-canvas)] p-3 sm:p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                {privateModeLocked ? "Direct Admin Contact" : "People, Public Rooms & Groups"}
              </h1>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                {privateModeLocked
                  ? "Private Mode is active — message Admin directly for support, niches, and feedback."
                  : "Message any active user, join open chat rooms, or invite friends with your link."}
              </p>
            </div>

            {onOpenShareLink && (
              <button
                type="button"
                onClick={onOpenShareLink}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] whitespace-nowrap"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Share Invite Link</span>
              </button>
            )}

            {!privateModeLocked && (
              <div className="flex max-w-full overflow-x-auto items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => setMode("contacts")}
                  className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === "contacts"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  People ({otherContacts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMode("rooms")}
                  className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === "rooms"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  Public Rooms ({publicRooms.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMode("new_group")}
                  className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    mode === "new_group"
                      ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  New Group / Room
                </button>
              </div>
            )}
          </div>

          {privateModeLocked && (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <Lock className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong>Admin-Only Private Mode:</strong> Member-to-member visibility is currently
                turned off by the Admin. You can chat privately with the Admin below.
              </span>
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          {mode === "contacts" && (
            <div className="mt-4 divide-y divide-slate-100">
              {otherContacts.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  No other users are visible right now. Share the Master Link so friends can join!
                </div>
              ) : (
                otherContacts.map((contact) => (
                  <div
                    key={contact.id}
                    className="flex items-center justify-between gap-4 py-3.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <AvatarView
                          authToken={authToken}
                          dpUrl={contact.dpUrl}
                          name={contact.name}
                          color={contact.avatarColor}
                          sizeClass="h-11 w-11"
                        />
                        {contact.online && (
                          <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-[#25D366]" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {contact.name}
                          </p>
                          {contact.role === "admin" && (
                            <span className="text-[11px] font-semibold text-[var(--brand-primary)]">
                              · Admin
                            </span>
                          )}
                          {contact.online && (
                            <span className="text-[11px] font-medium text-emerald-700">
                              · online
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-500">{contact.about}</p>
                        <p className="truncate font-mono text-[11px] text-teal-700 dark:text-teal-400 font-semibold">
                          {contact.username ? `@${contact.username}` : `@${contact.name.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyId === contact.email}
                      onClick={() => handleStartDirectChat(contact.email)}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                    >
                      {busyId === contact.email ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Message</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {mode === "rooms" && (
            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500">
                  Public rooms are open to everyone registered on the platform.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsPublicRoom(true);
                    setMode("new_group");
                  }}
                  className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                >
                  + Create Public Room
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {publicRooms.map((room) => (
                  <div
                    key={room.id}
                    className="flex items-center justify-between gap-4 py-3.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: room.avatarColor || "var(--brand-primary)" }}
                      >
                        <Hash className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {room.name}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {room.description || "Open community chat room"} ·{" "}
                          <span className="font-mono tabular-nums">{room.memberCount} members</span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyId === room.id}
                      onClick={() => handleJoinPublicRoom(room.id)}
                      className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors ${
                        room.joined
                          ? "bg-[var(--brand-soft)] text-[var(--brand-soft-text)] hover:bg-emerald-200"
                          : "bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-deep)]"
                      }`}
                    >
                      {busyId === room.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{room.joined ? "Open Room" : "Join Room"}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === "new_group" && (
            <form onSubmit={handleCreateGroup} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setIsPublicRoom(false)}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                    !isPublicRoom
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/40"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <Lock className="mt-0.5 h-4 w-4 text-[var(--brand-primary)] shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Private Group</p>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Only selected people can see and chat inside this group.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPublicRoom(true)}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                    isPublicRoom
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/40"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <Globe className="mt-0.5 h-4 w-4 text-[var(--brand-primary)] shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Public Chat Room</p>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Listed in Public Rooms so anyone on the platform can join.
                    </p>
                  </div>
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  {isPublicRoom ? "Public Room Name" : "Group Subject"}
                </label>
                <input
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder={isPublicRoom ? "e.g., Chill Lounge, Tech Help" : "e.g., Family Group, Project Team"}
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="What is this conversation about?"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                />
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-slate-700">
                  Add Participants ({selectedEmails.length} selected)
                </p>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 max-h-60 overflow-y-auto">
                  {otherContacts.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">
                      You can create it now and invite more people anytime.
                    </p>
                  ) : (
                    otherContacts.map((c) => {
                      const picked = selectedEmails.includes(c.email);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleMember(c.email)}
                          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <AvatarView
                              authToken={authToken}
                              dpUrl={c.dpUrl}
                              name={c.name}
                              color={c.avatarColor}
                              sizeClass="h-9 w-9"
                              textClass="text-xs"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                                {c.name}
                              </p>
                              <p className="truncate font-mono text-xs text-slate-500">
                                {c.username ? `@${c.username}` : `@${c.name.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded border ${
                              picked
                                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                                : "border-slate-300 bg-white text-transparent"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingGroup}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
              >
                {creatingGroup ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : isPublicRoom ? (
                  <Hash className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Users className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isPublicRoom ? "Create Public Room" : "Create Group Chat"}</span>
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
