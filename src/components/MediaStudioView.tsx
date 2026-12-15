import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Clock,
  Copy,
  Download,
  Film,
  Gauge,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Mic,
  Play,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Upload,
  UserCheck,
  Video,
  Volume2,
  Wand2,
} from "lucide-react";
import { useAppLanguage } from "../contexts/LanguageContext";
import backdropUrban from "../assets/images/backdrop_cinematic_urban_1796909195419.jpg";
import backdropAbstract from "../assets/images/backdrop_dynamic_abstract_1796909196328.jpg";
import backdropLuxury from "../assets/images/backdrop_luxury_minimal_1796909195837.jpg";
import backdropTech from "../assets/images/backdrop_tech_editorial_1796909194213.jpg";
import type {
  AuthUser,
  MediaStudioFilterParams,
  MediaStudioProject,
} from "../types";
import { fetchAuthenticatedBlobUrl, safeFetchJson } from "../utils/apiClient";
import {
  compileAutoReadyVideo,
  type CompiledVideoResult,
} from "../utils/autoVideoMaker";
import {
  applyPhotoFiltersToDataUrl,
  DEFAULT_FILTER_PARAMS,
  prepareImageDataUrl,
  renderPosterArtworkDataUrl,
} from "../utils/photoEditor";
import {
  LONG_DURATION_OPTIONS,
  SHORT_DURATION_OPTIONS,
  VIDEO_LANGUAGE_CATALOG,
  VOICE_SPEED_OPTIONS,
  getVoiceCharactersForLanguage,
  resolveVoiceCharacter,
  type VideoFormatMode,
  type VideoImageSourceMode,
} from "../utils/videoStudioHelpers";
import { AuthMedia } from "./AuthMedia";

interface MediaStudioViewProps {
  authToken: string;
  currentUser: AuthUser;
  pendingProject?: MediaStudioProject | null;
  onConsumePendingProject?: () => void;
}

interface TopicAnalysisResult {
  title: string;
  hook: string;
  summary: string;
  suggestedTopics: string[];
  recommendedCharacterStyle: string;
  recommendedVoiceCharacterId: string;
  detectedLanguageHint?: string;
}

const SAMPLE_TOPICS = [
  "Mysterious Deep Sea Discoveries & Lost Cities",
  "AI Future & Robotics Evolution (Cinematic)",
  "Luxury Real Estate & Mansions Tour (USA)",
  "Islamic History & Epic Battles (Faceless Reels)",
  "Passive Income & Digital Business Success Story",
];

const ARTISTIC_STYLES = [
  { id: "cinematic", name: "Cinematic 4K", desc: "Moody teal & orange contrast + cinema bars" },
  { id: "3d_render", name: "Vibrant 3D Glow", desc: "Crisp highlights & rich studio color" },
  { id: "anime", name: "Anime Pop", desc: "Bright vivid colors & dreamy pink tint" },
  { id: "cyberpunk", name: "Cyberpunk Neon", desc: "Violet-blue night glow & deep contrast" },
  { id: "vintage", name: "Vintage 90s Film", desc: "Warm nostalgic grain & soft sepia" },
  { id: "watercolor", name: "Soft Pastel Glow", desc: "Airy bright exposure & pastel warmth" },
  { id: "sketch", name: "Noir Monochrome", desc: "High-contrast dramatic black & white" },
  { id: "oil_painting", name: "Golden Classical", desc: "Rich golden warmth & deep vignette" },
];

const SAMPLE_GALLERY_IMAGES = [
  { name: "Cinematic Urban", url: backdropUrban },
  { name: "Tech Editorial", url: backdropTech },
  { name: "Luxury Minimal", url: backdropLuxury },
  { name: "Dynamic Abstract", url: backdropAbstract },
];

const CHARACTER_STYLE_OPTIONS = [
  { id: "auto", label: "Auto Match Story" },
  { id: "warrior_hero", label: "Historical / Warrior" },
  { id: "ai_robot", label: "AI / Tech Robot" },
  { id: "entrepreneur", label: "Business / Luxury" },
  { id: "explorer_space", label: "Space Explorer" },
  { id: "deep_sea", label: "Deep Sea" },
  { id: "detective_mystery", label: "Mystery / Detective" },
  { id: "family_drama", label: "Family / Drama" },
  { id: "luxury_car", label: "Racing / Cars" },
  { id: "scholar_student", label: "Scholar / Islamic" },
];

export const MediaStudioView: React.FC<MediaStudioViewProps> = ({
  authToken,
  pendingProject,
  onConsumePendingProject,
}) => {
  const { t } = useAppLanguage();
  const [projects, setProjects] = useState<MediaStudioProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [mediaType, setMediaType] = useState<"video" | "transform" | "photo">("video");

  // Video Maker controls (Guided Interactive Setup + Short/Long + Voice Characters + Backend Images)
  const [videoFormat, setVideoFormat] = useState<VideoFormatMode>("short");
  const [topicInput, setTopicInput] = useState("");
  const [youtubeUrlInput, setYoutubeUrlInput] = useState("");
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9" | "1:1">("9:16");
  const [language, setLanguage] = useState("Urdu");
  const [durationMinutes, setDurationMinutes] = useState<number>(0.5);
  const [showCaptions, setShowCaptions] = useState<boolean>(true);
  const [characterStyle, setCharacterStyle] = useState<string>("auto");
  const [voiceCharacterId, setVoiceCharacterId] = useState<string>("zoya_storyteller");
  const [voiceSpeed, setVoiceSpeed] = useState<number>(1.0);
  const [imageSourceMode, setImageSourceMode] = useState<VideoImageSourceMode>("backend_scene_art");
  const [imageToolUrl, setImageToolUrl] = useState<string>("");
  const [wizardNotice, setWizardNotice] = useState<string>("");

  // Interactive Topic/Link Analysis & Voice Preview & Tool Test states
  const [analyzingInput, setAnalyzingInput] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<TopicAnalysisResult | null>(null);
  const [previewingCharId, setPreviewingCharId] = useState<string | null>(null);
  const [testingToolLink, setTestingToolLink] = useState(false);
  const [toolTestResult, setToolTestResult] = useState<{
    ok: boolean;
    message: string;
    previewDataUrl?: string;
  } | null>(null);

  // Gallery Photo Editor controls
  const [selectedStyle, setSelectedStyle] = useState("cinematic");
  const [selectedImage, setSelectedImage] = useState<string>(SAMPLE_GALLERY_IMAGES[0].url);
  const [isCustomUpload, setIsCustomUpload] = useState(false);

  // Generation & render states
  const [generating, setGenerating] = useState(false);
  const [retryingVoiceId, setRetryingVoiceId] = useState<string | null>(null);
  const [updatingSceneKey, setUpdatingSceneKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Rendered outputs stored per project ID
  const [videoResults, setVideoResults] = useState<Record<string, CompiledVideoResult>>({});
  const [renderingVideoId, setRenderingVideoId] = useState<string | null>(null);
  const [renderProgress, setRenderProgress] = useState<{ pct: number; label: string }>({
    pct: 0,
    label: "",
  });

  const [editedImages, setEditedImages] = useState<
    Record<string, { before: string; after: string; params: MediaStudioFilterParams }>
  >({});
  const [posterImages, setPosterImages] = useState<Record<string, string>>({});
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [projectSpeedOverrides, setProjectSpeedOverrides] = useState<Record<string, number>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sceneUploadInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSceneUploadRef = useRef<{ projectId: string; sceneNumber: number } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const signalStopEarlyRef = useRef<{ stop?: () => void }>({});
  const setupPanelRef = useRef<HTMLDivElement | null>(null);
  const projectsSectionRef = useRef<HTMLDivElement | null>(null);

  const sortedVoiceCharacters = useMemo(
    () => getVoiceCharactersForLanguage(language),
    [language]
  );

  const activeDurationOptions =
    videoFormat === "short" ? SHORT_DURATION_OPTIONS : LONG_DURATION_OPTIONS;

  useEffect(() => {
    if (!authToken) return;
    setLoadingProjects(true);
    safeFetchJson<{ projects: MediaStudioProject[] }>("/api/media-studio", {}, authToken)
      .then((res) => {
        if (Array.isArray(res.projects)) {
          setProjects(res.projects);
          const nextPosters: Record<string, string> = {};
          for (const p of res.projects) {
            if (p.type === "photo" && p.artSpec) {
              const url = renderPosterArtworkDataUrl(p.artSpec);
              if (url) nextPosters[p.id] = url;
            }
          }
          setPosterImages((prev) => ({ ...nextPosters, ...prev }));
        }
      })
      .catch(() => {})
      .finally(() => setLoadingProjects(false));
  }, [authToken]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!pendingProject) return;
    setMediaType("video");
    setProjects((prev) => [
      pendingProject,
      ...prev.filter((p) => p.id !== pendingProject.id),
    ]);
    window.setTimeout(() => {
      projectsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    if (
      pendingProject.type === "video" &&
      pendingProject.scenes &&
      pendingProject.scenes.length > 0 &&
      !videoResults[pendingProject.id] &&
      !renderingVideoId
    ) {
      void triggerAutoVideoCompile(pendingProject, pendingProject.voiceSpeed ?? 1.0);
    }
    onConsumePendingProject?.();
  }, [pendingProject]);

  const handleSelectVideoFormat = (nextFormat: VideoFormatMode) => {
    setVideoFormat(nextFormat);
    if (nextFormat === "short") {
      setAspectRatio("9:16");
      if (durationMinutes > 1.5) setDurationMinutes(0.5);
    } else {
      setAspectRatio("16:9");
      if (durationMinutes < 2) setDurationMinutes(2);
    }
  };

  const handleAnalyzeTopicOrLink = async (overrideTopic?: string) => {
    const rawTopic = (overrideTopic !== undefined ? overrideTopic : topicInput).trim();
    const rawUrl = youtubeUrlInput.trim();
    if (!rawTopic && !rawUrl) {
      setErrorMsg("Please enter a topic or paste a link first to analyze.");
      return;
    }
    setAnalyzingInput(true);
    setErrorMsg("");
    try {
      const res = await safeFetchJson<{ analysis: TopicAnalysisResult }>(
        "/api/media-studio/analyze",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: rawTopic,
            youtubeUrl: rawUrl,
            videoFormat,
          }),
        },
        authToken
      );
      if (res.analysis) {
        setAnalysisResult(res.analysis);
        if (res.analysis.recommendedCharacterStyle) {
          setCharacterStyle(res.analysis.recommendedCharacterStyle);
        }
        if (res.analysis.recommendedVoiceCharacterId) {
          setVoiceCharacterId(res.analysis.recommendedVoiceCharacterId);
        }
        setWizardNotice(
          "Topic analyzed! Now choose your Video Language, Voiceover Character & Speed, and Image Source below."
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not analyze topic or link."
      );
    } finally {
      setAnalyzingInput(false);
    }
  };

  const handlePreviewVoiceCharacter = async (charId: string) => {
    if (previewingCharId) return;
    setPreviewingCharId(charId);
    setErrorMsg("");
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
        setPlayingAudioId(null);
      }
      const res = await safeFetchJson<{ audioBase64: string }>(
        "/api/media-studio/preview-voice",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            language,
            voiceCharacterId: charId,
          }),
        },
        authToken
      );
      if (res.audioBase64) {
        const audio = new Audio(`data:audio/wav;base64,${res.audioBase64}`);
        audio.playbackRate = voiceSpeed;
        audioRef.current = audio;
        setPlayingAudioId(`preview_${charId}`);
        audio.onended = () => setPlayingAudioId(null);
        audio.onerror = () => setPlayingAudioId(null);
        await audio.play();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Voice preview failed."
      );
    } finally {
      setPreviewingCharId(null);
    }
  };

  const handleTestToolLink = async () => {
    if (!imageToolUrl.trim() || testingToolLink) return;
    setTestingToolLink(true);
    setToolTestResult(null);
    setErrorMsg("");
    try {
      const res = await safeFetchJson<{
        ok: boolean;
        directImageEndpoint: boolean;
        message: string;
        previewDataUrl?: string;
      }>(
        "/api/media-studio/test-tool-link",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageToolUrl: imageToolUrl.trim(),
            aspectRatio,
          }),
        },
        authToken
      );
      setToolTestResult({
        ok: Boolean(res.ok),
        message: res.message,
        previewDataUrl: res.previewDataUrl,
      });
    } catch (err) {
      setToolTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Could not verify tool link.",
      });
    } finally {
      setTestingToolLink(false);
    }
  };

  const triggerAutoVideoCompile = async (
    proj: MediaStudioProject,
    overrideSpeed?: number
  ) => {
    if (!proj.scenes || proj.scenes.length === 0 || renderingVideoId) return;
    const speedToUse =
      overrideSpeed ?? projectSpeedOverrides[proj.id] ?? proj.voiceSpeed ?? 1.0;
    setRenderingVideoId(proj.id);
    setRenderProgress({ pct: 3, label: "Loading scene images & voiceover..." });
    signalStopEarlyRef.current = {};
    try {
      const compiled = await compileAutoReadyVideo({
        title: proj.title,
        hook: proj.hook,
        scenes: proj.scenes,
        aspectRatio: proj.aspectRatio || "9:16",
        showCaptions: proj.showCaptions !== false,
        voiceSpeed: speedToUse,
        voiceoverAudioBase64: proj.voiceoverAudioBase64,
        voiceoverAudioUrl: proj.voiceoverAudioUrl,
        authToken,
        onProgress: (pct, label) => setRenderProgress({ pct, label }),
        signalStopEarly: signalStopEarlyRef.current,
      });
      setVideoResults((prev) => ({ ...prev, [proj.id]: compiled }));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not render ready video file in this browser."
      );
    } finally {
      setRenderingVideoId(null);
      setRenderProgress({ pct: 0, label: "" });
    }
  };

  const handleRetryVoice = async (proj: MediaStudioProject) => {
    if (retryingVoiceId) return;
    setRetryingVoiceId(proj.id);
    setErrorMsg("");
    try {
      const res = await safeFetchJson<{ project: MediaStudioProject }>(
        `/api/media-studio/${proj.id}/retry-voice`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            voiceCharacterId: proj.voiceCharacterId || voiceCharacterId,
            language: proj.language || language,
            voiceSpeed: projectSpeedOverrides[proj.id] ?? proj.voiceSpeed ?? voiceSpeed,
          }),
        },
        authToken
      );
      if (res.project) {
        setProjects((prev) =>
          prev.map((p) => (p.id === res.project.id ? res.project : p))
        );
        await triggerAutoVideoCompile(res.project);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not generate AI voiceover."
      );
    } finally {
      setRetryingVoiceId(null);
    }
  };

  const handleRegenerateSceneImage = async (
    projId: string,
    sceneNumber: number,
    imageBase64?: string
  ) => {
    const key = `${projId}_${sceneNumber}`;
    if (updatingSceneKey) return;
    setUpdatingSceneKey(key);
    setErrorMsg("");
    try {
      const res = await safeFetchJson<{ project: MediaStudioProject }>(
        `/api/media-studio/${projId}/scene/${sceneNumber}/image`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(imageBase64 ? { imageBase64 } : {}),
            ...(imageToolUrl.trim() ? { imageToolUrl: imageToolUrl.trim() } : {}),
          }),
        },
        authToken
      );
      if (res.project) {
        setProjects((prev) =>
          prev.map((p) => (p.id === res.project.id ? res.project : p))
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not update scene image."
      );
    } finally {
      setUpdatingSceneKey(null);
    }
  };

  const handleSceneFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = pendingSceneUploadRef.current;
    e.target.value = "";
    pendingSceneUploadRef.current = null;
    if (!file || !target) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        void handleRegenerateSceneImage(
          target.projectId,
          target.sceneNumber,
          reader.result
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateMedia = async (overrideTopic?: string) => {
    const rawTopic = (overrideTopic !== undefined ? overrideTopic : topicInput).trim();
    const rawYt = youtubeUrlInput.trim();
    if (generating) return;
    if (mediaType === "video" && !rawTopic && !rawYt) return;
    if (mediaType === "photo" && !rawTopic) return;

    setGenerating(true);
    setErrorMsg("");
    setWizardNotice("");

    try {
      if (mediaType === "transform") {
        const cleanDataUrl = await prepareImageDataUrl(selectedImage, 1024);
        const res = await safeFetchJson<{ project: MediaStudioProject }>(
          "/api/media-studio/transform-image",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              imageBase64: cleanDataUrl,
              style: selectedStyle,
              prompt: rawTopic || `Enhance photo in ${selectedStyle} style`,
            }),
          },
          authToken
        );
        if (res.project) {
          const appliedParams = res.project.filterParams || DEFAULT_FILTER_PARAMS;
          const afterDataUrl = await applyPhotoFiltersToDataUrl(selectedImage, appliedParams);
          setEditedImages((prev) => ({
            ...prev,
            [res.project.id]: {
              before: selectedImage,
              after: afterDataUrl,
              params: appliedParams,
            },
          }));
          setProjects((prev) => [res.project, ...prev]);
          if (overrideTopic === undefined) setTopicInput("");
        }
      } else {
        const res = await safeFetchJson<{ project: MediaStudioProject }>(
          "/api/media-studio",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: mediaType,
              videoFormat,
              topic: rawTopic,
              youtubeUrl: rawYt,
              aspectRatio:
                mediaType === "photo" && aspectRatio === "9:16"
                  ? "1:1"
                  : aspectRatio,
              language,
              durationMinutes,
              showCaptions,
              characterStyle,
              voiceCharacterId,
              voiceSpeed,
              imageSourceMode:
                imageSourceMode === "custom_tool_link" && !imageToolUrl.trim()
                  ? "backend_scene_art"
                  : imageSourceMode,
              imageToolUrl: imageToolUrl.trim(),
            }),
          },
          authToken
        );
        if (res.project) {
          setProjects((prev) => [res.project, ...prev]);
          if (overrideTopic === undefined) {
            setTopicInput("");
            if (mediaType === "video") {
              setYoutubeUrlInput("");
              setAnalysisResult(null);
            }
          }
          if (res.project.type === "photo" && res.project.artSpec) {
            const artUrl = renderPosterArtworkDataUrl(res.project.artSpec);
            if (artUrl) {
              setPosterImages((prev) => ({ ...prev, [res.project.id]: artUrl }));
            }
          }
          if (res.project.type === "video" && res.project.scenes?.length) {
            setGenerating(false);
            await triggerAutoVideoCompile(res.project, res.project.voiceSpeed ?? voiceSpeed);
            return;
          }
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not process AI request.");
    } finally {
      setGenerating(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSelectedImage(reader.result);
        setIsCustomUpload(true);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleLiveFilterAdjust = async (
    projId: string,
    patch: Partial<MediaStudioFilterParams>
  ) => {
    const existing = editedImages[projId];
    if (!existing) return;
    const nextParams = { ...existing.params, ...patch };
    try {
      const updatedUrl = await applyPhotoFiltersToDataUrl(existing.before, nextParams);
      setEditedImages((prev) => ({
        ...prev,
        [projId]: { ...existing, after: updatedUrl, params: nextParams },
      }));
    } catch {
      // ignore
    }
  };

  const handlePlayVoiceover = async (proj: MediaStudioProject) => {
    if (playingAudioId === proj.id && audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      setPlayingAudioId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    try {
      let src = "";
      if (proj.voiceoverAudioBase64) {
        src = proj.voiceoverAudioBase64.startsWith("data:")
          ? proj.voiceoverAudioBase64
          : `data:audio/wav;base64,${proj.voiceoverAudioBase64}`;
      } else if (proj.voiceoverAudioUrl) {
        src = await fetchAuthenticatedBlobUrl(proj.voiceoverAudioUrl, authToken);
      }
      if (!src) return;
      const audio = new Audio(src);
      audio.playbackRate =
        projectSpeedOverrides[proj.id] ?? proj.voiceSpeed ?? 1.0;
      audioRef.current = audio;
      setPlayingAudioId(proj.id);
      audio.onended = () => setPlayingAudioId(null);
      audio.onerror = () => setPlayingAudioId(null);
      await audio.play();
    } catch {
      setPlayingAudioId(null);
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await safeFetchJson(`/api/media-studio/${id}`, { method: "DELETE" }, authToken);
      setProjects((prev) => prev.filter((p) => p.id !== id));
    } catch {
      // ignore
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleDownloadDataOrBlob = (url: string, filename: string) => {
    try {
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // ignore
    }
  };

  const handleDownloadTxt = (proj: MediaStudioProject) => {
    try {
      const file = new Blob([proj.promptOrScript], { type: "text/plain" });
      const url = URL.createObjectURL(file);
      handleDownloadDataOrBlob(
        url,
        `${proj.title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_script.txt`
      );
    } catch {
      // ignore
    }
  };

  const selectedVoiceChar = resolveVoiceCharacter(voiceCharacterId);

  return (
    <div className="flex h-full w-full max-w-full flex-1 flex-col overflow-y-auto overflow-x-hidden bg-[var(--brand-canvas)] p-3 sm:p-6 md:p-8">
      <input
        ref={sceneUploadInputRef}
        type="file"
        accept="image/*"
        onChange={handleSceneFileUpload}
        className="hidden"
      />
      <div className="mx-auto w-full max-w-5xl space-y-6">
        {/* Header Banner */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-r from-slate-950 via-slate-900 to-teal-950 p-4 sm:p-6 text-white shadow-lg overflow-hidden">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-teal-300">
                <Clapperboard className="h-4 w-4 shrink-0" />
                <span className="truncate">Auto Video Maker &amp; Gallery Photo Studio</span>
              </div>
              <h2 className="mt-1 font-display text-lg sm:text-2xl font-extrabold tracking-tight">
                {t("studioHeaderTitle")}
              </h2>
              <p className="mt-1 text-xs text-slate-300 sm:text-sm leading-relaxed">
                Short &amp; Long Video modes, Topic/Link Analyzer, Urdu &amp; English Voiceover Characters with Speed control, and Direct Backend Scene Images.
              </p>
            </div>
            <div className="flex flex-wrap shrink-0 rounded-xl bg-white/10 p-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  setMediaType("video");
                  setAspectRatio(videoFormat === "long" ? "16:9" : "9:16");
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  mediaType === "video"
                    ? "bg-[var(--brand-primary)] text-white shadow-sm"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Video className="h-4 w-4 shrink-0" />
                <span>{t("autoVideoMaker")}</span>
              </button>
              <button
                type="button"
                onClick={() => setMediaType("transform")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  mediaType === "transform"
                    ? "bg-[var(--brand-primary)] text-white shadow-sm"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Wand2 className="h-4 w-4 shrink-0" />
                <span>{t("galleryPhotoEditor")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMediaType("photo");
                  setAspectRatio("1:1");
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                  mediaType === "photo"
                    ? "bg-[var(--brand-primary)] text-white shadow-sm"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <ImageIcon className="h-4 w-4 shrink-0" />
                <span>{t("posterMaker")}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Studio Workspace Controls */}
        <div
          ref={setupPanelRef}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-4 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {mediaType === "video"
                ? "Interactive AI Video Setup Wizard (Short / Long · Topic or Link)"
                : mediaType === "transform"
                ? "Gallery Photo AI Editor & Color Grader"
                : "AI Poster, Thumbnail & Photo Prompts Generator"}
            </h3>

            {mediaType !== "transform" && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-[11px] font-bold">
                  {(mediaType === "video"
                    ? (["9:16", "16:9", "1:1"] as const)
                    : (["1:1", "16:9", "9:16"] as const)
                  ).map((ratio) => (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => setAspectRatio(ratio)}
                      className={`rounded-md px-2.5 py-1 transition ${
                        aspectRatio === ratio
                          ? "bg-[var(--brand-primary)] text-white"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {ratio === "9:16"
                        ? "9:16 Reels"
                        : ratio === "16:9"
                        ? "16:9 YouTube"
                        : "1:1 Square"}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* VIDEO MAKER: SHORT vs LONG + TOPIC/LINK INPUT + ANALYZE */}
          {mediaType === "video" && (
            <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3.5 sm:p-4">
              {/* Part 1: Short Video vs Long Video Format */}
              <div className="space-y-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Film className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  <span>1. Video Format Select Karein: Short Video ya Long Video?</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectVideoFormat("short")}
                    className={`rounded-xl border p-3 text-left transition ${
                      videoFormat === "short"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        Short Video (Reels / TikTok / Shorts)
                      </span>
                      <span className="shrink-0 whitespace-nowrap rounded bg-teal-600/15 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-300">
                        9:16 · 30s–90s
                      </span>
                    </div>
                    <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                      Fast 3-second hook, punchy 5–7 visual scenes &amp; vertical high-retention captions.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectVideoFormat("long")}
                    className={`rounded-xl border p-3 text-left transition ${
                      videoFormat === "long"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        Long Video (YouTube Automation)
                      </span>
                      <span className="shrink-0 whitespace-nowrap rounded bg-indigo-600/15 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                        16:9 · 2–8 Min
                      </span>
                    </div>
                    <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                      Full documentary chapters, 8–14 story scenes &amp; multi-part voiceover narration.
                    </span>
                  </button>
                </div>
              </div>

              {/* Duration Pills for chosen Short/Long format */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Clock className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  <span>
                    {videoFormat === "short"
                      ? "Short Video Duration (Seconds):"
                      : "Long Video Duration (Minutes):"}
                  </span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeDurationOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDurationMinutes(opt.value)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                        durationMinutes === opt.value
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-xs"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* YOUTUBE / WEB LINK + TOPIC + ANALYZE */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Search className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  <span>2. Topic ya Link Dein aur Analyze Karein (Data Analysis)</span>
                </span>
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                  <Link2 className="h-4 w-4 shrink-0 text-rose-500" />
                  <input
                    type="url"
                    value={youtubeUrlInput}
                    onChange={(e) => setYoutubeUrlInput(e.target.value)}
                    placeholder="Optional: Paste YouTube or Article Link (https://youtube.com/watch?v=... or any URL)"
                    className="min-w-0 flex-1 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white outline-none placeholder:text-slate-400"
                  />
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={topicInput}
                    onChange={(e) => setTopicInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleGenerateMedia();
                      }
                    }}
                    placeholder="Enter video topic (e.g. AI Future 2026, Salahuddin Ayyubi Story)..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white outline-none focus:border-[var(--brand-primary)]"
                  />
                  <button
                    type="button"
                    disabled={analyzingInput || (!topicInput.trim() && !youtubeUrlInput.trim())}
                    onClick={() => void handleAnalyzeTopicOrLink()}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[var(--brand-primary)] bg-white dark:bg-slate-900 px-4 py-2.5 text-xs font-bold text-[var(--brand-primary)] hover:bg-[var(--brand-primary)]/10 disabled:opacity-50"
                  >
                    {analyzingInput ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Search className="h-4 w-4" />
                        <span>Analyze Topic / Link</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Analyzed Topic Suggestions */}
                {analysisResult && (
                  <div className="rounded-xl border border-teal-300 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/40 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-teal-900 dark:text-teal-200">
                        Analysis Ready: {analysisResult.title}
                      </span>
                      <span className="rounded-md bg-teal-600/15 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-300">
                        Recommended Voice: {resolveVoiceCharacter(analysisResult.recommendedVoiceCharacterId).name}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300">
                      {analysisResult.summary}
                    </p>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-teal-800 dark:text-teal-300">
                        Select Topic Angle (click to use):
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {analysisResult.suggestedTopics.map((angle) => (
                          <button
                            key={angle}
                            type="button"
                            onClick={() => {
                              setTopicInput(angle);
                              setWizardNotice(
                                `Selected angle: "${angle}". Now choose Language, Voiceover Character & Speed, and Image Source below!`
                              );
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                              topicInput === angle
                                ? "border-teal-600 bg-teal-600 text-white"
                                : "border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-teal-500"
                            }`}
                          >
                            {angle}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 3: Language Selection */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Globe className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  <span>3. Kis Zaban Mein Video Banani Hai? (Language)</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {VIDEO_LANGUAGE_CATALOG.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setLanguage(opt.value)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                        language === opt.value
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-xs"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 4: Voiceover Characters + Preview + Speed Control */}
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Mic className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                    <span>
                      4. Voiceover Character Select Karein ({language}) — Selected: {selectedVoiceChar.name}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <Gauge className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Speed: {voiceSpeed.toFixed(2)}x
                    </span>
                  </div>
                </div>

                {/* Voice Speed Presets & Slider */}
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    Voice Speed:
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {VOICE_SPEED_OPTIONS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => setVoiceSpeed(sp)}
                        className={`rounded px-2 py-0.5 text-[11px] font-bold transition ${
                          Math.abs(voiceSpeed - sp) < 0.02
                            ? "bg-[var(--brand-primary)] text-white"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    aria-label="Voiceover playback speed"
                    min={0.7}
                    max={1.5}
                    step={0.05}
                    value={voiceSpeed}
                    onChange={(e) => setVoiceSpeed(Number(e.target.value))}
                    className="min-w-[110px] flex-1 accent-[var(--brand-primary)]"
                  />
                </div>

                {/* Voice Characters Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {sortedVoiceCharacters.map((vc) => {
                    const isSelected = voiceCharacterId === vc.id;
                    const isBestMatch = vc.recommendedLanguages.some(
                      (l) => l.toLowerCase() === language.toLowerCase()
                    );
                    const isPreviewPlaying = playingAudioId === `preview_${vc.id}`;
                    const isPreviewLoading = previewingCharId === vc.id;
                    return (
                      <div
                        key={vc.id}
                        className={`rounded-xl border p-2.5 transition flex flex-col justify-between gap-2 ${
                          isSelected
                            ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 ring-1 ring-[var(--brand-primary)]"
                            : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setVoiceCharacterId(vc.id)}
                          className="text-left w-full"
                        >
                          <span className="flex items-center justify-between gap-1">
                            <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                              {vc.name}
                            </span>
                            <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                              {vc.gender === "female" ? "Female" : "Male"}
                            </span>
                          </span>
                          <span className="block text-[11px] font-semibold text-[var(--brand-primary)] truncate">
                            {vc.roleTitle}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
                            {vc.recommendedCategory}
                            {isBestMatch ? ` · Fits ${language}` : ""}
                          </span>
                        </button>
                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            aria-label={`Select ${vc.name}`}
                            onClick={() => setVoiceCharacterId(vc.id)}
                            className={`text-[10px] font-bold ${
                              isSelected
                                ? "text-[var(--brand-primary)]"
                                : "text-slate-500 hover:text-slate-800 dark:hover:text-white"
                            }`}
                          >
                            {isSelected ? "Selected" : "Select"}
                          </button>
                          <button
                            type="button"
                            aria-label={`Preview ${vc.name} voice`}
                            disabled={Boolean(previewingCharId)}
                            onClick={() => void handlePreviewVoiceCharacter(vc.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)] disabled:opacity-50"
                          >
                            {isPreviewLoading ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                            <span>{isPreviewPlaying ? "Playing..." : "Preview Voice"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Step 5: Direct Scene Images Source (Backend Gemini Tool Link or Built-in Scene Art) */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <ImageIcon className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  <span>5. Images Kahan Se Banani Hain? (Backend Direct Images — No Prompts-Only)</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setImageSourceMode("backend_scene_art")}
                    className={`rounded-xl border p-3 text-left transition ${
                      imageSourceMode === "backend_scene_art"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    }`}
                  >
                    <span className="block text-xs font-extrabold text-slate-900 dark:text-white">
                      Built-in Backend Scene Artwork (Direct Images)
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                      Automatically creates direct story-accurate scene images on the backend for every scene.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setImageSourceMode("custom_tool_link")}
                    className={`rounded-xl border p-3 text-left transition ${
                      imageSourceMode === "custom_tool_link"
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 ring-1 ring-[var(--brand-primary)]"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    }`}
                  >
                    <span className="block text-xs font-extrabold text-slate-900 dark:text-white">
                      Gemini / Custom Image Tool Link (Runs on Backend)
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                      Paste your Gemini image tool or webhook URL — backend calls it to fetch direct scene images.
                    </span>
                  </button>
                </div>

                {imageSourceMode === "custom_tool_link" && (
                  <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        value={imageToolUrl}
                        onChange={(e) => setImageToolUrl(e.target.value)}
                        placeholder="Paste Gemini Image Tool / Webhook URL (https://...)"
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-[var(--brand-primary)]"
                      />
                      <button
                        type="button"
                        disabled={testingToolLink || !imageToolUrl.trim()}
                        onClick={() => void handleTestToolLink()}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        {testingToolLink ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        <span>Test Tool Link</span>
                      </button>
                    </div>
                    {toolTestResult && (
                      <div
                        className={`rounded-lg p-2.5 text-xs flex flex-wrap items-center gap-3 ${
                          toolTestResult.ok
                            ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800"
                            : "bg-rose-50 text-rose-800 border border-rose-200"
                        }`}
                      >
                        <span className="flex-1">{toolTestResult.message}</span>
                        {toolTestResult.previewDataUrl && (
                          <img
                            src={toolTestResult.previewDataUrl}
                            alt="Tool Link Test Preview"
                            className="h-14 w-14 rounded-md object-cover border border-emerald-300"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Step 6: Captions & Visual Story Character Style */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-700">
                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <Subtitles className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                    <span>6. Video Par Captions Lagane Hain? (Subtitles)</span>
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCaptions(true)}
                      className={`rounded-lg border px-3 py-2 text-xs font-bold transition ${
                        showCaptions
                          ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      Yes — With Captions
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCaptions(false)}
                      className={`rounded-lg border px-3 py-2 text-xs font-bold transition ${
                        !showCaptions
                          ? "border-slate-800 bg-slate-800 text-white shadow-xs"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      No — Clean (No Captions)
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                    <UserCheck className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                    <span>7. Story Character Visual Theme</span>
                  </span>
                  <select
                    aria-label="Story Character Visual Theme"
                    value={characterStyle}
                    onChange={(e) => setCharacterStyle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 outline-none focus:border-[var(--brand-primary)]"
                  >
                    {CHARACTER_STYLE_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {wizardNotice && (
                <div className="rounded-lg border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-2 text-xs font-semibold text-teal-900 dark:text-teal-200">
                  {wizardNotice}
                </div>
              )}

              {/* Final Generate Video CTA */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Mode: <strong>{videoFormat === "short" ? "Short Video" : "Long Video"}</strong> ·{" "}
                  <strong>{language}</strong> · Voice: <strong>{selectedVoiceChar.name}</strong> ({voiceSpeed}x)
                </p>
                <button
                  type="button"
                  disabled={
                    generating ||
                    Boolean(renderingVideoId) ||
                    (!topicInput.trim() && !youtubeUrlInput.trim())
                  }
                  onClick={() => void handleGenerateMedia()}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-6 py-3 text-xs font-bold text-white shadow-sm hover:bg-[var(--brand-deep)] disabled:opacity-50"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      <span>Building Story, Direct Images &amp; Voice...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 shrink-0" />
                      <span>
                        Generate {videoFormat === "short" ? "Short" : "Long"} Ready Video
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* GALLERY PHOTO EDITOR PANEL (Preserved 100%) */}
          {mediaType === "transform" && (
            <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3 sm:p-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  1. Upload Photo from Gallery or Pick Studio Sample
                </span>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[var(--brand-deep)]"
                  >
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    <span>Upload Photo from Gallery</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2">
                  <div className="relative overflow-hidden rounded-lg bg-slate-950 aspect-[4/3] flex items-center justify-center">
                    <img
                      src={selectedImage}
                      alt="Selected Gallery Photo"
                      className="h-full w-full object-contain"
                    />
                    <span className="absolute top-2 left-2 rounded-md bg-slate-950/75 px-2 py-0.5 text-[10px] font-bold text-white">
                      {isCustomUpload ? "Your Gallery Photo" : "Studio Sample"}
                    </span>
                  </div>
                </div>

                <div className="md:col-span-7 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Or pick a studio image to test edits:
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {SAMPLE_GALLERY_IMAGES.map((img) => (
                      <button
                        key={img.name}
                        type="button"
                        onClick={() => {
                          setSelectedImage(img.url);
                          setIsCustomUpload(false);
                        }}
                        className={`group relative overflow-hidden rounded-xl border-2 transition ${
                          selectedImage === img.url
                            ? "border-[var(--brand-primary)] shadow-md"
                            : "border-transparent opacity-85 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={img.url}
                          alt={img.name}
                          className="h-20 w-full object-cover transition group-hover:scale-105"
                        />
                        <span className="absolute inset-x-0 bottom-0 bg-slate-950/75 p-1 text-[10px] font-medium text-white text-center truncate">
                          {img.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  2. Choose AI Edit Style Preset
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ARTISTIC_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setSelectedStyle(st.id)}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        selectedStyle === st.id
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-slate-900 dark:text-white"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400"
                      }`}
                    >
                      <p className="text-xs font-bold">{st.name}</p>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {st.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* MAIN PROMPT / TOPIC COMPOSER FOR PHOTO & GALLERY EDITOR TABS (Preserved 100%) */}
          {mediaType !== "video" && (
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleGenerateMedia();
                  }
                }}
                placeholder={
                  mediaType === "transform"
                    ? "Optional: Describe edits (e.g. Bright face, sunset glow, cinema bars, text: ASAD STUDIO)..."
                    : "Enter poster or photo topic (e.g. YouTube Thumbnail: Secret Income 2026)..."
                }
                className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-white outline-none focus:border-[var(--brand-primary)]"
              />
              <button
                type="button"
                disabled={
                  generating ||
                  Boolean(renderingVideoId) ||
                  (mediaType === "photo" ? !topicInput.trim() : false)
                }
                onClick={() => void handleGenerateMedia()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)] px-6 py-3 text-xs font-bold text-white shadow-sm hover:bg-[var(--brand-deep)] disabled:opacity-50"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>
                      {mediaType === "transform" ? "Editing Photo..." : "Creating Artwork..."}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span>{mediaType === "transform" ? "AI Edit Photo" : "Generate Photo"}</span>
                  </>
                )}
              </button>
            </div>
          )}

          {renderingVideoId && (
            <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-teal-800 dark:text-teal-200">
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  {renderProgress.label || "Rendering Smooth HD Video..."}
                </span>
                <div className="flex items-center gap-2">
                  <span>{renderProgress.pct}%</span>
                  <button
                    type="button"
                    onClick={() => signalStopEarlyRef.current.stop?.()}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 text-white px-2.5 py-1 text-[11px] font-bold hover:bg-slate-700"
                  >
                    <Square className="h-3 w-3" />
                    <span>Finish Video Early</span>
                  </button>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-teal-200 dark:bg-teal-900">
                <div
                  className="h-full bg-[var(--brand-primary)] transition-all duration-300"
                  style={{ width: `${renderProgress.pct}%` }}
                />
              </div>
            </div>
          )}

          {mediaType !== "transform" && (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {mediaType === "video"
                  ? "Quick Viral Topics (Click to Select & Analyze Language / Voice / Images)"
                  : "Quick Viral Topics"}
              </p>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    disabled={generating || Boolean(renderingVideoId)}
                    onClick={() => {
                      setTopicInput(topic);
                      if (mediaType === "video") {
                        setWizardNotice(
                          `Topic selected: "${topic}". Pick Language (${language}), Voiceover Character (${selectedVoiceChar.name}) & Speed (${voiceSpeed}x), and Image Source — or click Analyze Topic!`
                        );
                        setupPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                      } else {
                        void handleGenerateMedia(topic);
                      }
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                  >
                    {topic}
                  </button>
                ))}
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800">
              {errorMsg}
            </p>
          )}
        </div>

        {/* PROJECTS GALLERY & READY OUTPUTS */}
        <div ref={projectsSectionRef} className="space-y-4">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Ready Media Projects ({projects.length})
          </h3>

          {loadingProjects ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin mr-2 shrink-0" />
              <span>Loading saved studio projects...</span>
            </div>
          ) : projects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center text-sm text-slate-500">
              No projects yet. Choose Short or Long Video, paste a link or topic, select your voiceover character &amp; speed, and build your ready video!
            </div>
          ) : (
            <div className="grid gap-5">
              {projects.map((proj) => {
                const compiledVid = videoResults[proj.id];
                const editedPair = editedImages[proj.id];
                const posterUrl = posterImages[proj.id];
                const isRenderingThis = renderingVideoId === proj.id;
                const activeProjSpeed =
                  projectSpeedOverrides[proj.id] ?? proj.voiceSpeed ?? 1.0;

                return (
                  <article
                    key={proj.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 shadow-sm space-y-4 overflow-hidden"
                  >
                    {/* Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${
                            proj.type === "video"
                              ? "bg-indigo-600"
                              : proj.type === "photo"
                              ? "bg-teal-600"
                              : "bg-purple-600"
                          }`}
                        >
                          {proj.type === "video" ? (
                            <Film className="h-4 w-4" />
                          ) : proj.type === "photo" ? (
                            <ImageIcon className="h-4 w-4" />
                          ) : (
                            <Wand2 className="h-4 w-4" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--brand-primary)]">
                            {proj.type === "video"
                              ? `${proj.videoFormat === "long" ? "Long Video" : "Short Video"} (${proj.aspectRatio || "9:16"}) · ${proj.language || "Urdu"}${proj.voiceCharacterName ? ` · ${proj.voiceCharacterName}` : ""}`
                              : proj.type === "photo"
                              ? `AI Artwork (${proj.aspectRatio || "1:1"})`
                              : `Gallery Photo Edit (${proj.targetStyle || "cinematic"})`}
                          </span>
                          <h4 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                            {proj.title}
                          </h4>
                        </div>
                      </div>

                      <div className="flex flex-wrap shrink-0 items-center gap-2">
                        {proj.type === "video" && proj.scenes && proj.scenes.length > 0 && (
                          <>
                            <select
                              aria-label="Render speed for project"
                              value={activeProjSpeed}
                              onChange={(e) =>
                                setProjectSpeedOverrides((prev) => ({
                                  ...prev,
                                  [proj.id]: Number(e.target.value),
                                }))
                              }
                              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
                            >
                              {VOICE_SPEED_OPTIONS.map((sp) => (
                                <option key={sp} value={sp}>
                                  {sp}x
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={Boolean(renderingVideoId)}
                              onClick={() => void triggerAutoVideoCompile(proj, activeProjSpeed)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-[var(--brand-deep)] disabled:opacity-50"
                            >
                              {isRenderingThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                              ) : (
                                <Play className="h-3.5 w-3.5 shrink-0" />
                              )}
                              <span>{compiledVid ? "Re-Render Video" : "Render Ready Video"}</span>
                            </button>
                          </>
                        )}

                        {(proj.voiceoverAudioBase64 || proj.voiceoverAudioUrl) ? (
                          <button
                            type="button"
                            onClick={() => void handlePlayVoiceover(proj)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                          >
                            <Volume2 className="h-3.5 w-3.5 shrink-0" />
                            <span>{playingAudioId === proj.id ? "Stop Voice" : "Play Voice"}</span>
                          </button>
                        ) : proj.type === "video" ? (
                          <button
                            type="button"
                            disabled={retryingVoiceId === proj.id}
                            onClick={() => void handleRetryVoice(proj)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                          >
                            {retryingVoiceId === proj.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>Generate AI Voice</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => handleCopyText(proj.id, proj.promptOrScript)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                        >
                          <Copy className="h-3.5 w-3.5 shrink-0" />
                          <span>{copiedId === proj.id ? "Copied!" : "Copy Text"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadTxt(proj)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)]"
                        >
                          <Download className="h-3.5 w-3.5 shrink-0" />
                          <span>Script</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteProject(proj.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete project"
                          aria-label={`Delete project ${proj.title}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* REAL READY VIDEO PLAYER OUTPUT */}
                    {proj.type === "video" && compiledVid && (
                      <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-slate-950 p-3 sm:p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {compiledVid.hasVoiceTrack ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>
                                  Voiceover: Active ({proj.voiceCharacterName || "AI Voice"} · {activeProjSpeed}x) · {compiledVid.durationSec}s ·{" "}
                                  {proj.showCaptions !== false ? "With Captions" : "No Captions"}
                                </span>
                              </span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  <span>Voice Track Missing ({compiledVid.durationSec}s)</span>
                                </span>
                                <button
                                  type="button"
                                  disabled={retryingVoiceId === proj.id}
                                  onClick={() => void handleRetryVoice(proj)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                                >
                                  <RefreshCw className={`h-3 w-3 ${retryingVoiceId === proj.id ? "animate-spin" : ""}`} />
                                  <span>Retry AI Voice</span>
                                </button>
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadDataOrBlob(
                                compiledVid.videoBlobUrl,
                                `${proj.title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}.webm`
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-600"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <span>Download Video (.webm)</span>
                          </button>
                        </div>
                        <div className="flex justify-center bg-black rounded-lg overflow-hidden">
                          <video
                            src={compiledVid.videoBlobUrl}
                            controls
                            playsInline
                            className="max-h-[420px] w-auto max-w-full"
                          />
                        </div>
                      </div>
                    )}

                    {/* REAL EDITED PHOTO BEFORE / AFTER + LIVE SLIDERS */}
                    {proj.type === "transform" && editedPair && (
                      <div className="space-y-4 rounded-xl border border-purple-200 dark:border-purple-900/60 bg-slate-50 dark:bg-slate-800/50 p-3 sm:p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-purple-700 dark:text-purple-300">
                            <Sparkles className="h-3.5 w-3.5" />
                            Before vs After Edited Photo
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadDataOrBlob(
                                editedPair.after,
                                `${proj.title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_edited.png`
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[var(--brand-deep)]"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <span>Download Edited Photo (.png)</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 overflow-hidden relative">
                            <img
                              src={editedPair.before}
                              alt="Original"
                              className="w-full max-h-72 object-contain mx-auto"
                            />
                            <span className="absolute top-2 left-2 rounded bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white">
                              Original
                            </span>
                          </div>
                          <div className="rounded-lg border-2 border-[var(--brand-primary)] bg-slate-950 overflow-hidden relative">
                            <img
                              src={editedPair.after}
                              alt="AI Edited"
                              className="w-full max-h-72 object-contain mx-auto"
                            />
                            <span className="absolute top-2 left-2 rounded bg-[var(--brand-primary)] px-2 py-0.5 text-[10px] font-bold text-white">
                              AI Edited
                            </span>
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2.5">
                          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <Sliders className="h-3.5 w-3.5" />
                            Fine-Tune Photo Live
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                            <label className="space-y-1">
                              <span className="flex justify-between font-semibold text-slate-700 dark:text-slate-300">
                                <span>Brightness</span>
                                <span>{Math.round(editedPair.params.brightness)}%</span>
                              </span>
                              <input
                                type="range"
                                min={60}
                                max={150}
                                value={editedPair.params.brightness}
                                onChange={(e) =>
                                  void handleLiveFilterAdjust(proj.id, {
                                    brightness: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[var(--brand-primary)]"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="flex justify-between font-semibold text-slate-700 dark:text-slate-300">
                                <span>Contrast</span>
                                <span>{Math.round(editedPair.params.contrast)}%</span>
                              </span>
                              <input
                                type="range"
                                min={65}
                                max={165}
                                value={editedPair.params.contrast}
                                onChange={(e) =>
                                  void handleLiveFilterAdjust(proj.id, {
                                    contrast: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[var(--brand-primary)]"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="flex justify-between font-semibold text-slate-700 dark:text-slate-300">
                                <span>Saturation</span>
                                <span>{Math.round(editedPair.params.saturate)}%</span>
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={190}
                                value={editedPair.params.saturate}
                                onChange={(e) =>
                                  void handleLiveFilterAdjust(proj.id, {
                                    saturate: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[var(--brand-primary)]"
                              />
                            </label>
                            <label className="space-y-1">
                              <span className="flex justify-between font-semibold text-slate-700 dark:text-slate-300">
                                <span>Vignette</span>
                                <span>{Math.round(editedPair.params.vignette)}%</span>
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={90}
                                value={editedPair.params.vignette}
                                onChange={(e) =>
                                  void handleLiveFilterAdjust(proj.id, {
                                    vignette: Number(e.target.value),
                                  })
                                }
                                className="w-full accent-[var(--brand-primary)]"
                              />
                            </label>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 pt-1">
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editedPair.params.cinemaBars}
                                onChange={(e) =>
                                  void handleLiveFilterAdjust(proj.id, {
                                    cinemaBars: e.target.checked,
                                  })
                                }
                                className="accent-[var(--brand-primary)]"
                              />
                              <span>Cinema Bars</span>
                            </label>
                            <input
                              type="text"
                              value={editedPair.params.overlayCaption || ""}
                              onChange={(e) =>
                                void handleLiveFilterAdjust(proj.id, {
                                  overlayCaption: e.target.value,
                                })
                              }
                              placeholder="Optional text caption on photo..."
                              className="min-w-0 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs text-slate-900 dark:text-white outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* REAL GENERATED POSTER / PHOTO ARTWORK */}
                    {proj.type === "photo" && posterUrl && (
                      <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-slate-950 p-3 sm:p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-teal-300">
                            Generated HD Studio Artwork
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadDataOrBlob(
                                posterUrl,
                                `${proj.title.replace(/[^a-z0-9]/gi, "_").toLowerCase()}_artwork.png`
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-primary)] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[var(--brand-deep)]"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <span>Download Photo (.png)</span>
                          </button>
                        </div>
                        <div className="flex justify-center bg-black rounded-lg overflow-hidden">
                          <img
                            src={posterUrl}
                            alt={proj.title}
                            className="max-h-80 w-auto max-w-full object-contain"
                          />
                        </div>
                      </div>
                    )}

                    {/* SCENE CARDS WITH DIRECT GENERATED IMAGES FOR VIDEO PROJECTS */}
                    {proj.type === "video" && proj.scenes && proj.scenes.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {proj.scenes.map((sc) => {
                          const sceneKey = `${proj.id}_${sc.sceneNumber}`;
                          const isUpdatingThisScene = updatingSceneKey === sceneKey;
                          return (
                            <div
                              key={sc.sceneNumber}
                              className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-2 flex flex-col justify-between"
                              style={{
                                background: `linear-gradient(135deg, ${sc.bgTopHex || "#0F172A"}, ${sc.bgBottomHex || "#042F2E"})`,
                                color: "#FFFFFF",
                              }}
                            >
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-[10px] font-bold opacity-85">
                                  <span>SCENE {sc.sceneNumber}</span>
                                  <span>
                                    {sc.audioDurationSec
                                      ? `${sc.audioDurationSec.toFixed(1)}s`
                                      : `${sc.durationSec || 4}s`}
                                  </span>
                                </div>
                                {sc.imageUrl && (
                                  <div className="overflow-hidden rounded-lg border border-white/15 bg-slate-950/60 max-h-40 flex items-center justify-center">
                                    <AuthMedia
                                      url={sc.imageUrl}
                                      authToken={authToken}
                                      type="image"
                                      alt={sc.headline || `Scene ${sc.sceneNumber}`}
                                    />
                                  </div>
                                )}
                                {sc.characterType && (
                                  <span className="inline-block rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-teal-200">
                                    Character: {sc.characterType.replace(/_/g, " ")}
                                  </span>
                                )}
                                <p className="font-bold text-sm leading-snug">
                                  {sc.headline || `Scene ${sc.sceneNumber}`}
                                </p>
                                <p className="text-[11px] text-amber-300 font-medium">{sc.caption}</p>
                                <p className="text-[10px] text-slate-300 line-clamp-2">
                                  {sc.narration}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5 pt-2 border-t border-white/15">
                                <button
                                  type="button"
                                  disabled={Boolean(updatingSceneKey)}
                                  onClick={() =>
                                    void handleRegenerateSceneImage(proj.id, sc.sceneNumber)
                                  }
                                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-white/15 px-2 py-1 text-[10px] font-bold text-white hover:bg-white/25 disabled:opacity-50"
                                >
                                  {isUpdatingThisScene ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <RefreshCw className="h-3 w-3" />
                                  )}
                                  <span>Regen Image</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(updatingSceneKey)}
                                  onClick={() => {
                                    pendingSceneUploadRef.current = {
                                      projectId: proj.id,
                                      sceneNumber: sc.sceneNumber,
                                    };
                                    sceneUploadInputRef.current?.click();
                                  }}
                                  className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-white/15 px-2 py-1 text-[10px] font-bold text-white hover:bg-white/25 disabled:opacity-50"
                                >
                                  <Upload className="h-3 w-3" />
                                  <span>Upload Image</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* SCRIPT / NOTES COLLAPSIBLE BOX */}
                    <div className="max-h-60 overflow-y-auto rounded-xl bg-slate-50 dark:bg-slate-800/80 p-3 sm:p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                      {proj.promptOrScript}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
                      <span className="truncate">
                        {proj.youtubeUrl ? `YouTube: ${proj.youtubeUrl}` : `Topic: ${proj.topic}`}
                      </span>
                      <span className="shrink-0">{new Date(proj.createdAt).toLocaleString()}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <footer className="border-t border-slate-200 dark:border-slate-800 pt-4 text-center text-xs text-slate-500 pb-6">
          Made by <span className="font-semibold text-slate-700 dark:text-slate-300">Asad Kharal</span> · All Rights Reserved 2026
        </footer>
      </div>
    </div>
  );
};
