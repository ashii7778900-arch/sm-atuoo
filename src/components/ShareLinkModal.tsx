import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Link2,
  Loader2,
  Mail,
  Phone,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { InviteCodeRecord, JoinedUserArchiveRecord } from "../types";
import { safeFetchJson } from "../utils/apiClient";

interface ShareLinkModalProps {
  authToken: string;
  appName: string;
  accentColor?: string;
  isAdmin: boolean;
  onClose: () => void;
  onOpenAdminPanel?: () => void;
}

interface SavedRecipientInvite extends InviteCodeRecord {
  inviteUrl?: string;
}

interface ShareLinkResponse {
  isAdmin: boolean;
  appName?: string;
  appSlug?: string;
  directAppUrl?: string;
  inviteCode?: string;
  recipientName?: string;
  targetEmail?: string;
  targetPhone?: string;
  inviteUrl: string | null;
  masterInviteUrl?: string | null;
  savedRecipientInvites?: SavedRecipientInvite[];
  joinedUsers?: JoinedUserArchiveRecord[];
  appUrl: string;
  sharedUrlActive: boolean;
  publicSignupEnabled: boolean;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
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

export const ShareLinkModal: React.FC<ShareLinkModalProps> = ({
  authToken,
  appName,
  accentColor = "#0369A1",
  isAdmin,
  onClose,
  onOpenAdminPanel,
}) => {
  const [data, setData] = useState<ShareLinkResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deletingInviteCode, setDeletingInviteCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDeleteInvite = async (code: string) => {
    if (!window.confirm(`Are you sure you want to delete saved invite ${code}?`)) return;
    setDeletingInviteCode(code);
    try {
      await safeFetchJson<{ success: boolean }>(
        `/api/admin/invites/${code}`,
        { method: "DELETE" },
        authToken
      );
      loadShareLink();
    } catch (err: any) {
      alert(err?.message || "Failed to delete invite.");
    } finally {
      setDeletingInviteCode(null);
    }
  };

  // Personalized Gmail / Phone invite builder (Admin)
  const [inviteMethod, setInviteMethod] = useState<"email" | "phone">("email");
  const [recipientName, setRecipientName] = useState("");
  const [targetEmail, setTargetEmail] = useState("");
  const [targetPhone, setTargetPhone] = useState("");

  // Joined Users & Saved Profiles Archive state (Admin)
  const [memberSearch, setMemberSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "left" | "pending">("all");
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const loadShareLink = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await safeFetchJson<ShareLinkResponse>(
        "/api/invites/share-link",
        {},
        authToken
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load share link.");
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    loadShareLink();
  }, [loadShareLink]);

  const handleCreatePersonalizedInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setCreating(true);
    setError(null);
    try {
      const payload = {
        recipientName: recipientName.trim() || undefined,
        targetEmail: inviteMethod === "email" ? targetEmail.trim() || undefined : undefined,
        targetPhone: inviteMethod === "phone" ? targetPhone.trim() || undefined : undefined,
      };
      const created = await safeFetchJson<{
        invite: SavedRecipientInvite;
        inviteUrl: string;
        appName: string;
        sharedUrlActive: boolean;
      }>(
        "/api/admin/invites",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        authToken
      );

      const newSaved: SavedRecipientInvite = {
        ...created.invite,
        inviteUrl: created.inviteUrl,
      };
      setData((prev) => ({
        isAdmin: true,
        appName: created.appName || appName,
        inviteCode: created.invite.code,
        recipientName: created.invite.recipientName,
        targetEmail: created.invite.targetEmail,
        targetPhone: created.invite.targetPhone,
        inviteUrl: created.inviteUrl,
        masterInviteUrl: prev?.masterInviteUrl || prev?.inviteUrl,
        savedRecipientInvites: [newSaved, ...(prev?.savedRecipientInvites || [])],
        joinedUsers: prev?.joinedUsers,
        appUrl: prev?.appUrl || window.location.origin,
        sharedUrlActive: created.sharedUrlActive,
        publicSignupEnabled: prev?.publicSignupEnabled ?? true,
      }));
      setRecipientName("");
      setTargetEmail("");
      setTargetPhone("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate personalized invite.");
    } finally {
      setCreating(false);
    }
  };

  const effectiveAppName = data?.appName || appName;
  const masterShareUrl =
    data?.masterInviteUrl || data?.inviteUrl || data?.appUrl || window.location.origin;
  const activeShareUrl = data?.inviteUrl || masterShareUrl;

  const activeTargetEmail =
    data?.targetEmail || (inviteMethod === "email" ? targetEmail.trim() : "");
  const activeTargetPhone =
    data?.targetPhone || (inviteMethod === "phone" ? targetPhone.trim() : "");
  const activeRecipientName = data?.recipientName || recipientName.trim();

  const greeting = activeRecipientName ? `Hi ${activeRecipientName}, ` : "";
  const fullInviteMessage = `${greeting}You are invited to ${effectiveAppName}! Open this link to Download & Install the app and create your account${
    activeTargetEmail
      ? ` (${activeTargetEmail})`
      : activeTargetPhone
      ? ` (${activeTargetPhone})`
      : ""
  }:\n${activeShareUrl}`;

  const whatsappDigits = activeTargetPhone.replace(/\D/g, "");
  const whatsappUrl = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(fullInviteMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(fullInviteMessage)}`;

  const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1${
    activeTargetEmail ? `&to=${encodeURIComponent(activeTargetEmail)}` : ""
  }&su=${encodeURIComponent(
    `${effectiveAppName} — Your Invitation Link`
  )}&body=${encodeURIComponent(fullInviteMessage)}`;

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } else {
      setError("Could not access clipboard — please copy the link from the box below.");
    }
  };

  const handleNativeShare = async () => {
    if (!navigator.share) return;
    try {
      await navigator.share({
        title: `${effectiveAppName} Invitation`,
        text: fullInviteMessage,
        url: activeShareUrl,
      });
    } catch {
      // cancelled
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-4">
          <div className="flex items-center gap-2.5">
            <div
              style={{ backgroundColor: accentColor }}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
            >
              <Share2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {effectiveAppName} — Master Link & Saved Invites
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Use one consistent Master Link for TikTok/friends, or save person-specific links below.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--brand-primary)]" />
            <span>Preparing invitation links...</span>
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            {data && !data.sharedUrlActive && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <span className="font-semibold">Public Shared URL not active yet:</span> Click{" "}
                  <strong>Share / Deploy</strong> at the top-right of AI Studio so friends & TikTok
                  visitors can open this link directly.
                </div>
              </div>
            )}

            {/* 1. Single Consistent Branded Master App Link (/SM-AUTOMATIONS/...) */}
            <div className="rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--brand-soft-text)]">
                  {effectiveAppName} Official Link (Carries App Name)
                </span>
                {data?.inviteCode && (
                  <button
                    type="button"
                    onClick={() => handleCopy("master_code", data.inviteCode!)}
                    className="font-mono text-[11px] font-bold text-[var(--brand-soft-text)] hover:underline"
                  >
                    {copiedKey === "master_code" ? "Code Copied!" : `Code: ${data.inviteCode}`}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    readOnly
                    value={masterShareUrl}
                    onClick={(e) => e.currentTarget.select()}
                    className="h-10 w-full rounded-xl border border-[var(--brand-border)] bg-white dark:bg-slate-900 pl-9 pr-3 font-mono text-xs text-slate-800 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy("master_link", masterShareUrl)}
                  style={{ backgroundColor: accentColor }}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white hover:opacity-95"
                >
                  {copiedKey === "master_link" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
              {data?.directAppUrl && (
                <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[var(--brand-soft-text)]">
                  <span className="truncate font-mono">Short Link: {data.directAppUrl}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy("short_link", data.directAppUrl!)}
                    className="shrink-0 font-semibold hover:underline"
                  >
                    {copiedKey === "short_link" ? "Copied!" : "Copy Short URL"}
                  </button>
                </div>
              )}
            </div>

            {/* Direct Share Buttons */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-3 text-xs font-semibold text-white hover:opacity-95"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {activeTargetPhone
                    ? `Send on WhatsApp (${activeTargetPhone})`
                    : "Send on WhatsApp"}
                </span>
              </a>

              <a
                href={gmailComposeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <Mail className="h-3.5 w-3.5 text-red-600" />
                <span className="truncate">
                  {activeTargetEmail ? `Send to ${activeTargetEmail}` : "Send via Gmail"}
                </span>
              </a>

              <button
                type="button"
                onClick={() => handleCopy("msg", fullInviteMessage)}
                className="flex h-10 items-center justify-center gap-2 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] px-3 text-xs font-semibold text-[var(--brand-soft-text)] hover:opacity-90"
              >
                {copiedKey === "msg" ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>Message Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>Copy Invite Message</span>
                  </>
                )}
              </button>

              {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <Share2 className="h-4 w-4 text-[var(--brand-primary)]" />
                  <span>Share via Device</span>
                </button>
              )}
            </div>

            {/* 2. Admin Personalized Gmail / Phone Invite Generator + Saved Log */}
            {isAdmin && (
              <>
                <form
                  onSubmit={handleCreatePersonalizedInvite}
                  className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <UserPlus className="h-4 w-4 text-[var(--brand-primary)]" />
                      <span>Save Person-Specific Link (Gmail or Number)</span>
                    </span>
                    <div className="flex rounded-lg bg-white dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setInviteMethod("email")}
                        className={`flex items-center gap-1 rounded-md px-2.5 py-1 ${
                          inviteMethod === "email"
                            ? "bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <Mail className="h-3 w-3" />
                        <span>Gmail</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInviteMethod("phone")}
                        className={`flex items-center gap-1 rounded-md px-2.5 py-1 ${
                          inviteMethod === "phone"
                            ? "bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <Phone className="h-3 w-3" />
                        <span>Number</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Person Name (e.g. Bilal)"
                      className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                    {inviteMethod === "email" ? (
                      <input
                        type="email"
                        required
                        value={targetEmail}
                        onChange={(e) => setTargetEmail(e.target.value)}
                        placeholder="friend@gmail.com"
                        className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                    ) : (
                      <input
                        type="tel"
                        required
                        value={targetPhone}
                        onChange={(e) => setTargetPhone(e.target.value)}
                        placeholder="+92 300 1234567"
                        className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
                      />
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={creating}
                    style={{ backgroundColor: accentColor }}
                    className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {creating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>Create & Save Person Link</span>
                  </button>
                </form>

                {/* Saved Recipient Links History */}
                {data?.savedRecipientInvites && data.savedRecipientInvites.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                      <BookmarkCheck className="h-4 w-4 text-[var(--brand-primary)]" />
                      <span>
                        Saved Recipient Invites ({data.savedRecipientInvites.length})
                      </span>
                    </div>
                    <div className="max-h-44 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
                      {data.savedRecipientInvites.map((inv) => {
                        const url = inv.inviteUrl || masterShareUrl;
                        return (
                          <div
                            key={inv.code}
                            className="flex items-center justify-between gap-2 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900 dark:text-white">
                                {inv.recipientName || inv.targetEmail || inv.targetPhone || inv.code}
                              </p>
                              <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {inv.targetEmail || inv.targetPhone || inv.code} ·{" "}
                                {inv.usedByEmails.length} joined
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleCopy(`saved_${inv.code}`, url)}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-[var(--brand-primary)] hover:bg-[var(--brand-soft)]"
                              >
                                {copiedKey === `saved_${inv.code}` ? "Copied!" : "Copy Link"}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteInvite(inv.code)}
                                disabled={deletingInviteCode === inv.code}
                                title="Delete invite"
                                className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 p-1.5 text-red-700 dark:text-red-400 hover:bg-red-100 disabled:opacity-50"
                              >
                                {deletingInviteCode === inv.code ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Joined Users & Saved Profiles Archive (Always Preserved Even After Leave) */}
                {Array.isArray(data?.joinedUsers) && (
                  <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                        <UserCheck className="h-4 w-4 text-[var(--brand-primary)]" />
                        <span>
                          Joined Users &amp; Saved Profiles ({data.joinedUsers.length})
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        Always Saved · Never Removed on Update/Leave
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[180px]">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="Search name, @username, Gmail, phone, code..."
                          className="h-8 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--brand-primary)] focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
                        {(
                          [
                            { id: "all", label: "All" },
                            { id: "active", label: "Active" },
                            { id: "left", label: "Left (Saved)" },
                            { id: "pending", label: "Pending" },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStatusFilter(tab.id)}
                            className={`rounded-md px-2 py-1 transition-colors ${
                              statusFilter === tab.id
                                ? "bg-white dark:bg-slate-900 text-[var(--brand-primary)] shadow-xs"
                                : "text-slate-600 dark:text-slate-300"
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {(() => {
                      const q = memberSearch.trim().toLowerCase();
                      const filteredUsers = data.joinedUsers.filter((u) => {
                        if (statusFilter !== "all" && u.status !== statusFilter) return false;
                        if (!q) return true;
                        return (
                          u.name.toLowerCase().includes(q) ||
                          (u.username || "").toLowerCase().includes(q) ||
                          u.email.toLowerCase().includes(q) ||
                          (u.phone || "").toLowerCase().includes(q) ||
                          u.personalInviteCode.toLowerCase().includes(q)
                        );
                      });

                      if (filteredUsers.length === 0) {
                        return (
                          <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                            {data.joinedUsers.length === 0
                              ? "No members have joined yet. Share your link above to add users."
                              : "No saved user profiles match your search/filter."}
                          </p>
                        );
                      }

                      return (
                        <div className="max-h-72 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
                          {filteredUsers.map((u) => {
                            const isExpanded = expandedUserId === u.id;
                            const realEmail = !u.email.endsWith("@phone.local") ? u.email : "";
                            const setupSummary = [
                              `Hi ${u.name}, here is your saved ${effectiveAppName} profile & rejoin setup:`,
                              `Name: ${u.name}${u.username ? ` (@${u.username})` : ""}`,
                              realEmail ? `Gmail: ${realEmail}` : null,
                              u.phone ? `Phone: ${u.phone}` : null,
                              `Personal Invite Code: ${u.personalInviteCode}`,
                              `Click to Rejoin & Restore All Chats:\n${u.rejoinUrl}`,
                            ]
                              .filter(Boolean)
                              .join("\n");

                            const waDigits = (u.phone || "").replace(/\D/g, "");
                            const waRecoveryUrl = waDigits
                              ? `https://wa.me/${waDigits}?text=${encodeURIComponent(setupSummary)}`
                              : `https://wa.me/?text=${encodeURIComponent(setupSummary)}`;
                            const gmailRecoveryUrl = `https://mail.google.com/mail/?view=cm&fs=1${
                              realEmail ? `&to=${encodeURIComponent(realEmail)}` : ""
                            }&su=${encodeURIComponent(
                              `${effectiveAppName} — Your Profile & Rejoin Link`
                            )}&body=${encodeURIComponent(setupSummary)}`;

                            return (
                              <div key={u.id} className="py-2.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedUserId(isExpanded ? null : u.id)
                                    }
                                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:opacity-90"
                                  >
                                    <div
                                      style={{ backgroundColor: u.avatarColor || accentColor }}
                                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                                    >
                                      {u.name.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="truncate font-bold text-slate-900 dark:text-white">
                                          {u.name}
                                        </span>
                                        {u.username && (
                                          <span className="font-mono text-[11px] font-semibold text-[var(--brand-primary)]">
                                            @{u.username}
                                          </span>
                                        )}
                                        <span
                                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                            u.status === "active"
                                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                              : u.status === "left"
                                              ? "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200"
                                              : u.status === "pending"
                                              ? "bg-amber-100 text-amber-800"
                                              : "bg-rose-100 text-rose-800"
                                          }`}
                                        >
                                          {u.status === "left"
                                            ? "LEFT · SAVED"
                                            : u.status.toUpperCase()}
                                        </span>
                                      </div>
                                      <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                        Code: {u.personalInviteCode}
                                        {realEmail ? ` · ${realEmail}` : u.phone ? ` · ${u.phone}` : ""}
                                      </p>
                                    </div>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedUserId(isExpanded ? null : u.id)
                                    }
                                    aria-label={isExpanded ? "Collapse profile" : "View profile details"}
                                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                  >
                                    <User className="h-3 w-3" />
                                    <span>{isExpanded ? "Hide" : "Profile"}</span>
                                    {isExpanded ? (
                                      <ChevronUp className="h-3 w-3" />
                                    ) : (
                                      <ChevronDown className="h-3 w-3" />
                                    )}
                                  </button>
                                </div>

                                {isExpanded && (
                                  <div className="mt-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-3 space-y-2.5">
                                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 text-[11px] text-slate-700 dark:text-slate-300">
                                      <p>
                                        <span className="font-semibold">Gmail:</span>{" "}
                                        <span className="font-mono">{realEmail || "Not provided"}</span>
                                      </p>
                                      <p>
                                        <span className="font-semibold">Phone:</span>{" "}
                                        <span className="font-mono">{u.phone || "Not provided"}</span>
                                      </p>
                                      <p>
                                        <span className="font-semibold">Age / Gender:</span>{" "}
                                        {u.age ? `${u.age} yrs` : "—"}
                                        {u.gender ? ` · ${u.gender}` : ""}
                                      </p>
                                      <p>
                                        <span className="font-semibold">Invite Code:</span>{" "}
                                        <span className="font-mono font-bold text-[var(--brand-primary)]">
                                          {u.personalInviteCode}
                                        </span>
                                      </p>
                                      <p>
                                        <span className="font-semibold">Joined:</span>{" "}
                                        {new Date(u.createdAt).toLocaleDateString()}
                                      </p>
                                      <p>
                                        <span className="font-semibold">
                                          {u.leftAt ? "Left (Saved):" : "Last Active:"}
                                        </span>{" "}
                                        {u.leftAt
                                          ? new Date(u.leftAt).toLocaleString()
                                          : u.lastSeen
                                          ? new Date(u.lastSeen).toLocaleString()
                                          : "—"}
                                      </p>
                                      {u.about && (
                                        <p className="sm:col-span-2">
                                          <span className="font-semibold">Bio:</span> {u.about}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        readOnly
                                        value={u.rejoinUrl}
                                        onClick={(e) => e.currentTarget.select()}
                                        aria-label={`Rejoin link for ${u.name}`}
                                        className="h-8 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-200"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleCopy(`rejoin_${u.id}`, u.rejoinUrl)}
                                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                                      >
                                        {copiedKey === `rejoin_${u.id}` ? (
                                          <Check className="h-3 w-3 text-emerald-600" />
                                        ) : (
                                          <Copy className="h-3 w-3" />
                                        )}
                                        <span>{copiedKey === `rejoin_${u.id}` ? "Copied" : "Copy Rejoin"}</span>
                                      </button>
                                    </div>

                                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                                      <button
                                        type="button"
                                        onClick={() => handleCopy(`setup_${u.id}`, setupSummary)}
                                        style={{ backgroundColor: accentColor }}
                                        className="inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold text-white hover:opacity-95"
                                      >
                                        {copiedKey === `setup_${u.id}` ? (
                                          <Check className="h-3 w-3" />
                                        ) : (
                                          <Copy className="h-3 w-3" />
                                        )}
                                        <span>
                                          {copiedKey === `setup_${u.id}` ? "Setup Copied!" : "Copy Setup"}
                                        </span>
                                      </button>

                                      <a
                                        href={waRecoveryUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-[#25D366] px-2.5 text-[11px] font-semibold text-white hover:opacity-95"
                                      >
                                        <Send className="h-3 w-3" />
                                        <span>Send WhatsApp</span>
                                      </a>

                                      <a
                                        href={gmailRecoveryUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100"
                                      >
                                        <Mail className="h-3 w-3 text-red-600" />
                                        <span>Send Gmail</span>
                                      </a>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </>
            )}

            {isAdmin && onOpenAdminPanel && (
              <div className="flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdminPanel();
                  }}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                >
                  Open Full Admin Controls & Analytics →
                </button>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                {error}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
