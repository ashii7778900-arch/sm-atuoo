import React, { useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  Bot,
  CheckCircle2,
  Clapperboard,
  Edit3,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  Video,
  X,
} from "lucide-react";
import {
  AuthUser,
  CreatorAccount,
  NichePost,
  ViralResearchResult,
} from "../types";
import { AuthMedia } from "./AuthMedia";
import { safeFetchJson } from "../utils/apiClient";

interface NichesViewProps {
  authToken: string;
  currentUser: AuthUser;
  niches: NichePost[];
  onNichesUpdated: (next: NichePost[]) => void;
  onAskAiAboutNiche: (question: string) => void;
}

const VIRAL_RESEARCH_PRESETS = [
  "TikTok Creativity Program Faceless High-RPM Trends",
  "YouTube Documentary & Mystery Faceless Niches",
  "AI Storytelling & History Shorts Viral Formats",
  "Finance, Luxury & Tech Comparison Automation",
];

export const NichesView: React.FC<NichesViewProps> = ({
  authToken,
  currentUser,
  niches,
  onNichesUpdated,
  onAskAiAboutNiche,
}) => {
  const isAdmin = currentUser.role === "admin";
  const [activePlatform, setActivePlatform] = useState<"all" | "tiktok" | "youtube">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // TikTok & YouTube Automation Creator Accounts state
  const [accounts, setAccounts] = useState<CreatorAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [accPlatform, setAccPlatform] = useState<"tiktok" | "youtube">("tiktok");
  const [accChannelName, setAccChannelName] = useState("");
  const [accHandle, setAccHandle] = useState("");
  const [accNiche, setAccNiche] = useState("");
  const [accCountry, setAccCountry] = useState("USA / Tier-1");
  const [accMonetized, setAccMonetized] = useState(false);
  const [accNotes, setAccNotes] = useState("");
  const [accSaving, setAccSaving] = useState(false);
  const [accError, setAccError] = useState("");

  // Live Viral AI Research state
  const [researchPlatform, setResearchPlatform] = useState<"both" | "tiktok" | "youtube">("both");
  const [researchTopic, setResearchTopic] = useState("");
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState("");
  const [researchResult, setResearchResult] = useState<ViralResearchResult | null>(null);
  const [publishingResearch, setPublishingResearch] = useState(false);

  const [platform, setPlatform] = useState<"tiktok" | "youtube">("tiktok");
  const [title, setTitle] = useState("");
  const [nicheCategory, setNicheCategory] = useState("");
  const [summary, setSummary] = useState("");
  const [tips, setTips] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [cpmOrRpmNote, setCpmOrRpmNote] = useState("");
  const [pinned, setPinned] = useState(true);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (!authToken) return;
    setAccountsLoading(true);
    safeFetchJson<{ accounts: CreatorAccount[] }>(
      "/api/creator-accounts",
      {},
      authToken
    )
      .then((res) => {
        if (Array.isArray(res.accounts)) setAccounts(res.accounts);
      })
      .catch(() => {})
      .finally(() => setAccountsLoading(false));
  }, [authToken]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accChannelName.trim() || !accHandle.trim()) {
      setAccError("Channel Name aur @Handle lazmi likhein.");
      return;
    }
    setAccSaving(true);
    setAccError("");
    try {
      const res = await safeFetchJson<{ account: CreatorAccount }>(
        "/api/creator-accounts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: accPlatform,
            channelName: accChannelName.trim(),
            handle: accHandle.trim(),
            niche: accNiche.trim() || "Automation Faceless",
            targetCountry: accCountry.trim() || "USA / Tier-1",
            monetized: accMonetized,
            notes: accNotes.trim(),
          }),
        },
        authToken
      );
      if (res.account) {
        setAccounts((prev) => [res.account, ...prev]);
        setAccChannelName("");
        setAccHandle("");
        setAccNiche("");
        setAccNotes("");
        setAccMonetized(false);
        setShowAccountForm(false);
      }
    } catch (err) {
      setAccError(err instanceof Error ? err.message : "Could not save account.");
    } finally {
      setAccSaving(false);
    }
  };

  const handleDeleteAccount = async (id: string) => {
    try {
      await safeFetchJson<{ ok: boolean }>(
        `/api/creator-accounts/${id}`,
        { method: "DELETE" },
        authToken
      );
      setAccounts((prev) => prev.filter((a) => a.id !== id));
    } catch {
      // ignore
    }
  };

  const handleRunViralResearch = async (overrideTopic?: string, overridePlat?: "both" | "tiktok" | "youtube") => {
    if (researchLoading) return;
    const plat = overridePlat || researchPlatform;
    const topicVal = typeof overrideTopic === "string" ? overrideTopic : researchTopic;
    setResearchLoading(true);
    setResearchError("");
    try {
      const res = await safeFetchJson<ViralResearchResult>(
        "/api/ai/research-viral",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: plat,
            topic: topicVal.trim(),
          }),
        },
        authToken
      );
      setResearchResult(res);
    } catch (err) {
      setResearchError(
        err instanceof Error
          ? err.message
          : "Live research abhi busy hai — 5 seconds baad Retry karein."
      );
    } finally {
      setResearchLoading(false);
    }
  };

  const handlePublishResearchAsNiche = async () => {
    if (!isAdmin || !researchResult || publishingResearch) return;
    setPublishingResearch(true);
    try {
      const targetPlat: "tiktok" | "youtube" =
        researchResult.platform === "youtube" ? "youtube" : "tiktok";
      const res = await safeFetchJson<{ niches: NichePost[] }>(
        "/api/niches",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: targetPlat,
            title: `Live Trend Research: ${researchResult.query.slice(0, 70)}`,
            nicheCategory:
              targetPlat === "youtube"
                ? "YouTube Automation · Live AI Research"
                : "TikTok Automation · Live AI Research",
            summary: researchResult.report.slice(0, 1200),
            tips:
              researchResult.sources.length > 0
                ? `Live Sources:\n${researchResult.sources.map((s) => `• ${s.title}: ${s.uri}`).join("\n")}`
                : "Researched live via SM AI Trend Engine.",
            targetAudience: "Tier-1 / Global",
            cpmOrRpmNote: targetPlat === "youtube" ? "$8 – $18 CPM" : "$0.80 – $1.60 RPM",
            pinned: true,
          }),
        },
        authToken
      );
      onNichesUpdated(res.niches);
      setResearchError("");
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : "Could not publish research.");
    } finally {
      setPublishingResearch(false);
    }
  };

  const tiktokCount = useMemo(
    () => niches.filter((n) => n.platform === "tiktok").length,
    [niches]
  );
  const youtubeCount = useMemo(
    () => niches.filter((n) => n.platform === "youtube").length,
    [niches]
  );

  const filteredNiches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...niches]
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })
      .filter((n) => (activePlatform === "all" ? true : n.platform === activePlatform))
      .filter((n) => {
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.summary.toLowerCase().includes(q) ||
          n.nicheCategory.toLowerCase().includes(q) ||
          n.tips.toLowerCase().includes(q)
        );
      });
  }, [activePlatform, niches, searchQuery]);

  const tiktokPosts = filteredNiches.filter((n) => n.platform === "tiktok");
  const youtubePosts = filteredNiches.filter((n) => n.platform === "youtube");

  const openCreateForm = (defaultPlatform: "tiktok" | "youtube") => {
    setEditingId(null);
    setPlatform(defaultPlatform);
    setTitle("");
    setNicheCategory(
      defaultPlatform === "tiktok" ? "TikTok Automation · High RPM" : "YouTube Automation · Long-Form"
    );
    setSummary("");
    setTips("");
    setTargetAudience("USA / UK / Tier-1");
    setCpmOrRpmNote(defaultPlatform === "tiktok" ? "$0.80 – $1.50 RPM" : "$8 – $16 CPM");
    setPinned(true);
    setMediaFile(null);
    setFeedback("");
    setShowEditor(true);
  };

  const openEditForm = (item: NichePost) => {
    setEditingId(item.id);
    setPlatform(item.platform);
    setTitle(item.title);
    setNicheCategory(item.nicheCategory);
    setSummary(item.summary);
    setTips(item.tips);
    setTargetAudience(item.targetAudience || "");
    setCpmOrRpmNote(item.cpmOrRpmNote || "");
    setPinned(Boolean(item.pinned));
    setMediaFile(null);
    setFeedback("");
    setShowEditor(true);
  };

  const uploadOptionalMedia = async (file: File): Promise<string> => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read image."));
      reader.readAsDataURL(file);
    });
    const uploaded = await safeFetchJson<{ mediaUrl: string }>(
      "/api/chat-media",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl, fileName: file.name, mimeType: file.type }),
      },
      authToken
    );
    return uploaded.mediaUrl;
  };

  const handleSaveNiche = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !summary.trim()) {
      setFeedback("Title and niche details are required.");
      return;
    }
    setSubmitting(true);
    setFeedback("");
    try {
      let uploadedMediaUrl: string | undefined;
      if (mediaFile) {
        uploadedMediaUrl = await uploadOptionalMedia(mediaFile);
      }

      if (editingId) {
        const res = await safeFetchJson<{ niches: NichePost[] }>(
          `/api/niches/${editingId}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              platform,
              title,
              nicheCategory,
              summary,
              tips,
              targetAudience,
              cpmOrRpmNote,
              pinned,
              ...(uploadedMediaUrl ? { mediaUrl: uploadedMediaUrl } : {}),
            }),
          },
          authToken
        );
        onNichesUpdated(res.niches);
      } else {
        const res = await safeFetchJson<{ niches: NichePost[] }>(
          "/api/niches",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              platform,
              title,
              nicheCategory,
              summary,
              tips,
              targetAudience,
              cpmOrRpmNote,
              pinned,
              mediaUrl: uploadedMediaUrl,
            }),
          },
          authToken
        );
        onNichesUpdated(res.niches);
      }
      setShowEditor(false);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not save niche update.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteNiche = async (id: string) => {
    try {
      const res = await safeFetchJson<{ niches: NichePost[] }>(
        `/api/niches/${id}`,
        { method: "DELETE" },
        authToken
      );
      onNichesUpdated(res.niches);
    } catch {
      // ignore
    }
  };

  const renderNicheCard = (item: NichePost) => (
    <article
      key={item.id}
      className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-slate-900 p-5 shadow-sm transition hover:border-teal-300 hover:shadow-md"
    >
      <div>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wide">
              <span
                className={
                  item.platform === "tiktok" ? "text-rose-600" : "text-[var(--brand-primary)]"
                }
              >
                {item.nicheCategory}
              </span>
              {item.pinned && (
                <span className="inline-flex items-center gap-1 text-amber-600">
                  <Bookmark className="h-3 w-3 fill-amber-500" />
                  Featured
                </span>
              )}
            </div>
            <h4 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {item.title}
            </h4>
          </div>

          {isAdmin && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => openEditForm(item)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-300"
                title="Edit niche"
              >
                <Edit3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleDeleteNiche(item.id)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                title="Delete niche"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {(item.targetAudience || item.cpmOrRpmNote) && (
          <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Audience
              </span>
              <span className="font-semibold text-slate-800">
                {item.targetAudience || "Global"}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Est. RPM / CPM
              </span>
              <span className="font-semibold text-[var(--brand-primary)] tabular-nums">
                {item.cpmOrRpmNote || "Creator Tier"}
              </span>
            </div>
          </div>
        )}

        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{item.summary}</p>

        {item.tips && (
          <div className="mt-3 rounded-xl border border-teal-100 bg-[var(--brand-soft)]/50 p-3">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-soft-text)]">
              Action Blueprint
            </p>
            <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {item.tips}
            </p>
          </div>
        )}

        {item.mediaUrl && (
          <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <AuthMedia
              url={item.mediaUrl}
              authToken={authToken}
              type="image"
              alt={item.title}
            />
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
        <span className="text-slate-400 tabular-nums">
          {new Date(item.updatedAt || item.createdAt).toLocaleDateString()}
        </span>
        <button
          type="button"
          onClick={() =>
            onAskAiAboutNiche(
              `Assalam-o-Alaikum! Mujhe "${item.title}" (${item.platform === "tiktok" ? "TikTok Automation" : "YouTube Automation"}) niche par kaam karne ka step-by-step Urdu guide dein.`
            )
          }
          className="inline-flex items-center gap-1.5 font-semibold text-[var(--brand-primary)] hover:text-teal-900"
        >
          <Bot className="h-3.5 w-3.5" />
          Ask Urdu AI Guide
        </button>
      </div>
    </article>
  );

  return (
    <div className="flex h-full w-full max-w-full flex-1 flex-col overflow-y-auto overflow-x-hidden bg-[var(--brand-canvas)]">
      {/* Header Banner */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-5 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--brand-primary)]">
              <TrendingUp className="h-4 w-4" />
              <span>Creator Growth Hub · Live Updates</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              TikTok & YouTube Automation Niches
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Daily updated profitable niches, faceless hooks, and growth strategies shared directly with members.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => openCreateForm("tiktok")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-800"
                >
                  <Plus className="h-4 w-4" />
                  Post TikTok Niche
                </button>
                <button
                  type="button"
                  onClick={() => openCreateForm("youtube")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[var(--brand-deep)]"
                >
                  <Plus className="h-4 w-4" />
                  Post YouTube Niche
                </button>
              </>
            )}
          </div>
        </div>

        {/* Controls row */}
        <div className="mx-auto mt-4 flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex max-w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setActivePlatform("all")}
              className={`shrink-0 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                activePlatform === "all"
                  ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              Both Hubs ({niches.length})
            </button>
            <button
              type="button"
              onClick={() => setActivePlatform("tiktok")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                activePlatform === "tiktok"
                  ? "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5 shrink-0" />
              TikTok Automation ({tiktokCount})
            </button>
            <button
              type="button"
              onClick={() => setActivePlatform("youtube")}
              className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                activePlatform === "youtube"
                  ? "bg-white dark:bg-slate-900 text-[var(--brand-soft-text)] shadow-sm"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              <Video className="h-3.5 w-3.5 shrink-0" />
              YouTube Automation ({youtubeCount})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search niche, RPM, or tips..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-2 pl-9 pr-3 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-[var(--brand-primary)] focus:bg-white dark:focus:bg-slate-950"
            />
          </div>
        </div>
      </div>

      {/* Main Two-Section Niche Workspace */}
      <div className="mx-auto w-full max-w-6xl space-y-8 p-5 sm:p-8">
        {/* Live Viral AI Trend Research + Automation Accounts Grid */}
        <section className="grid gap-5 lg:grid-cols-2">
          {/* Panel A: Live AI Viral Trend Research */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--brand-primary)]">
                  <Globe className="h-3.5 w-3.5" />
                  <span>Live Web + Google Search AI</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Live Viral Trend Research (TikTok &amp; YouTube)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  AI live internet se check kar ke batayega aaj kal kaun se niches, hooks aur formats viral chal rahe hain.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(["both", "tiktok", "youtube"] as const).map((plat) => (
                <button
                  key={plat}
                  type="button"
                  onClick={() => setResearchPlatform(plat)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold border transition ${
                    researchPlatform === plat
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {plat === "both" ? "Both Platforms" : plat === "tiktok" ? "TikTok Only" : "YouTube Only"}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={researchTopic}
                onChange={(e) => setResearchTopic(e.target.value)}
                placeholder="Topic likhein (e.g. Horror stories, Luxury cars, Islamic facts) ya khali chhodein..."
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white outline-none focus:border-[var(--brand-primary)]"
              />
              <button
                type="button"
                disabled={researchLoading}
                onClick={() => void handleRunViralResearch()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[var(--brand-deep)] disabled:opacity-60"
              >
                {researchLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Researching...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Research Live Trends</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {VIRAL_RESEARCH_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={researchLoading}
                  onClick={() => {
                    setResearchTopic(preset);
                    void handleRunViralResearch(preset);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                >
                  {preset}
                </button>
              ))}
            </div>

            {researchError && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {researchError}
              </p>
            )}

            {researchResult && (
              <div className="rounded-xl border border-[var(--brand-border)] bg-[var(--brand-canvas)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-2">
                  <div>
                    <p className="text-xs font-bold text-[var(--brand-primary)]">
                      Live Report · {researchResult.platform.toUpperCase()}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {researchResult.query} · {new Date(researchResult.researchedAt).toLocaleTimeString()}
                    </p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={publishingResearch}
                      onClick={() => void handlePublishResearchAsNiche()}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-primary)] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{publishingResearch ? "Publishing..." : "Publish to Niche Hub"}</span>
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                  {researchResult.report}
                </div>

                {researchResult.sources && researchResult.sources.length > 0 && (
                  <div className="border-t border-slate-200 dark:border-slate-700 pt-2">
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Verified Live Sources
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {researchResult.sources.map((src, i) => (
                        <a
                          key={`${src.uri}_${i}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-[var(--brand-primary)] hover:underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="max-w-[180px] truncate">{src.title || src.uri}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Panel B: TikTok & YouTube Automation Creator Accounts */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>TikTok &amp; YouTube Automation Channels</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                  Creator Accounts ({accounts.length})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Apna TikTok ya YouTube Automation channel add karein aur usi niche par AI viral research run karein.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountForm((v) => !v)}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 dark:bg-[var(--brand-primary)] px-3 py-2 text-xs font-bold text-white hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showAccountForm ? "Close" : "Add Account"}</span>
              </button>
            </div>

            {showAccountForm && (
              <form
                onSubmit={handleCreateAccount}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-3.5 space-y-3"
              >
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAccPlatform("tiktok")}
                    className={`rounded-lg border py-2 text-xs font-bold ${
                      accPlatform === "tiktok"
                        ? "border-rose-500 bg-rose-50 text-rose-700"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    TikTok Automation
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccPlatform("youtube")}
                    className={`rounded-lg border py-2 text-xs font-bold ${
                      accPlatform === "youtube"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    YouTube Automation
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={accChannelName}
                    onChange={(e) => setAccChannelName(e.target.value)}
                    placeholder="Channel Name (e.g. Mystery Vault)"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs outline-none focus:border-[var(--brand-primary)]"
                  />
                  <input
                    type="text"
                    required
                    value={accHandle}
                    onChange={(e) => setAccHandle(e.target.value)}
                    placeholder="@handle"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs outline-none focus:border-[var(--brand-primary)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={accNiche}
                    onChange={(e) => setAccNiche(e.target.value)}
                    placeholder="Niche (e.g. AI History)"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs outline-none focus:border-[var(--brand-primary)]"
                  />
                  <input
                    type="text"
                    value={accCountry}
                    onChange={(e) => setAccCountry(e.target.value)}
                    placeholder="Target Country (USA / UK)"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs outline-none focus:border-[var(--brand-primary)]"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={accMonetized}
                      onChange={(e) => setAccMonetized(e.target.checked)}
                      className="h-4 w-4 accent-[var(--brand-primary)]"
                    />
                    Monetized / Creativity Beta Active
                  </label>
                  <button
                    type="submit"
                    disabled={accSaving}
                    className="rounded-lg bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                  >
                    {accSaving ? "Saving..." : "Save Account"}
                  </button>
                </div>
                {accError && <p className="text-xs font-medium text-rose-600">{accError}</p>}
              </form>
            )}

            {accountsLoading ? (
              <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading saved automation channels...</span>
              </div>
            ) : accounts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
                Abhi koi TikTok ya YouTube Automation account add nahi kiya gaya. &ldquo;Add Account&rdquo; par click kar ke shuru karein.
              </div>
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            acc.platform === "tiktok"
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                              : "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300"
                          }`}
                        >
                          {acc.platform}
                        </span>
                        <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {acc.channelName}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--brand-primary)]">
                          {acc.handle}
                        </span>
                        {acc.monetized && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                            Monetized
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Niche: {acc.niche} · {acc.targetCountry}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setResearchPlatform(acc.platform);
                          setResearchTopic(acc.niche);
                          void handleRunViralResearch(acc.niche, acc.platform);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--brand-primary)]/40 bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--brand-soft-text)] hover:opacity-90"
                      >
                        <TrendingUp className="h-3 w-3" />
                        <span>Research Niche</span>
                      </button>
                      {(isAdmin || acc.createdBy === currentUser.email) && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteAccount(acc.id)}
                          title="Delete account"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {(activePlatform === "all" || activePlatform === "tiktok") && (
          <section className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-white shadow-md">
              <img
                src="/src/assets/images/tiktok_niche_cover_1797062731384.jpg"
                alt="TikTok Automation Studio"
                className="h-44 w-full object-cover opacity-55 sm:h-48"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-transparent" />
              <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-7">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-400">
                  <Clapperboard className="h-4 w-4" />
                  <span>Part 1 · Short-Form Creativity</span>
                </div>
                <h3 className="mt-1 font-display text-2xl font-extrabold">
                  TikTok Automation
                </h3>
                <p className="mt-1 max-w-xl text-xs text-slate-200 sm:text-sm">
                  1-minute+ viral formats, Tier-1 hooks, visual storytelling niches, and Admin monetization updates.
                </p>
              </div>
            </div>

            {tiktokPosts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                No TikTok Automation niches matched your filter yet.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {tiktokPosts.map(renderNicheCard)}
              </div>
            )}
          </section>
        )}

        {(activePlatform === "all" || activePlatform === "youtube") && (
          <section className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-emerald-950 text-white shadow-md">
              <img
                src="/src/assets/images/youtube_niche_cover_1797062729235.jpg"
                alt="YouTube Automation Studio"
                className="h-44 w-full object-cover opacity-55 sm:h-48"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-emerald-950/65 to-transparent" />
              <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-7">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-300">
                  <Video className="h-4 w-4" />
                  <span>Part 2 · Long-Form Faceless Channels</span>
                </div>
                <h3 className="mt-1 font-display text-2xl font-extrabold">
                  YouTube Automation
                </h3>
                <p className="mt-1 max-w-xl text-xs text-slate-200 sm:text-sm">
                  High-CPM documentary niches, thumbnail psychology, script structures, and channel scaling playbooks.
                </p>
              </div>
            </div>

            {youtubePosts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                No YouTube Automation niches matched your filter yet.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {youtubePosts.map(renderNicheCard)}
              </div>
            )}
          </section>
        )}

        <footer className="border-t border-slate-200 dark:border-slate-800 pt-4 text-center text-xs text-slate-500">
          Made by <span className="font-semibold text-slate-700 dark:text-slate-300">Asad Kharal</span> · All Rights Reserved 2026
        </footer>
      </div>

      {/* Admin Niche Create / Edit Modal */}
      {showEditor && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveNiche}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[var(--brand-primary)]" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingId ? "Edit Niche Update" : "Publish Niche Update"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPlatform("tiktok")}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${
                    platform === "tiktok"
                      ? "border-rose-500 bg-rose-50 text-rose-700"
                      : "border-slate-200 dark:border-slate-800 text-slate-600"
                  }`}
                >
                  TikTok Automation
                </button>
                <button
                  type="button"
                  onClick={() => setPlatform("youtube")}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${
                    platform === "youtube"
                      ? "border-teal-600 bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                      : "border-slate-200 dark:border-slate-800 text-slate-600"
                  }`}
                >
                  YouTube Automation
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Niche Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Luxury Tech Comparison Shorts"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Category Tag
                  </label>
                  <input
                    type="text"
                    value={nicheCategory}
                    onChange={(e) => setNicheCategory(e.target.value)}
                    placeholder="High RPM / Faceless"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Est. RPM / CPM
                  </label>
                  <input
                    type="text"
                    value={cpmOrRpmNote}
                    onChange={(e) => setCpmOrRpmNote(e.target.value)}
                    placeholder="$0.90 - $1.50 RPM"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Target Audience
                </label>
                <input
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  placeholder="USA, UK, Canada"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Niche Summary & Opportunity
                </label>
                <textarea
                  required
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Explain the niche format, why it works, and content style..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Step-by-Step Tips / Hooks
                </label>
                <textarea
                  rows={3}
                  value={tips}
                  onChange={(e) => setTips(e.target.value)}
                  placeholder="1. Hook idea...\n2. Editing pacing...\n3. Posting frequency..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-700"
                  />
                  Feature at top of hub
                </label>
                <label className="cursor-pointer rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50">
                  {mediaFile ? mediaFile.name.slice(0, 18) : "Attach Reference Photo"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              {feedback && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {feedback}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditor(false)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[var(--brand-primary)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--brand-deep)] disabled:opacity-60"
                >
                  {submitting ? "Publishing..." : editingId ? "Save Changes" : "Publish to Users"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
