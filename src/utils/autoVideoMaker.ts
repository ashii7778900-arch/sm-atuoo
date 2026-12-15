import type { MediaStudioScene } from "../types";
import { fetchAuthenticatedBlobUrl } from "./apiClient";
import { drawStoryCharacterAndScene } from "./storyCharacters";
import {
  buildSyncedSceneTimeline,
  clampVoiceSpeed,
  detectRtlScript,
} from "./videoStudioHelpers";

export interface CompiledVideoResult {
  videoBlobUrl: string;
  videoBlob: Blob;
  mimeType: string;
  durationSec: number;
  hasVoiceTrack: boolean;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return { r: 20, g: 184, b: 166 };
  const n = Number.parseInt(clean, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function pickVideoRecorderMime(withAudio: boolean): string | undefined {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
    return undefined;
  }
  // Prefer VP8 / H264 before VP9 so real-time browser encoding stays smooth without CPU stutter
  const candidates = withAudio
    ? [
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=h264,opus",
        "video/webm",
        "video/mp4",
        "video/webm;codecs=vp9,opus",
      ]
    : [
        "video/webm;codecs=vp8",
        "video/webm;codecs=h264",
        "video/webm",
        "video/mp4",
        "video/webm;codecs=vp9",
      ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

async function fetchVoiceoverArrayBuffer(
  voiceoverUrlOrBase64: string,
  authToken?: string
): Promise<ArrayBuffer | null> {
  try {
    if (voiceoverUrlOrBase64.startsWith("data:")) {
      const b64 = voiceoverUrlOrBase64.split(",")[1] || "";
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    }
    if (
      /^[A-Za-z0-9+/=]+$/.test(voiceoverUrlOrBase64.slice(0, 64)) &&
      voiceoverUrlOrBase64.length > 256
    ) {
      const bin = atob(voiceoverUrlOrBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    }
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch(voiceoverUrlOrBase64, {
      credentials: "include",
      headers,
    });
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

async function preloadSceneImages(
  scenes: MediaStudioScene[],
  authToken?: string
): Promise<{
  imageMap: Map<number, HTMLImageElement>;
  blobUrlsToRevoke: string[];
}> {
  const imageMap = new Map<number, HTMLImageElement>();
  const blobUrlsToRevoke: string[] = [];

  await Promise.all(
    scenes.map(async (scene) => {
      if (!scene.imageUrl) return;
      try {
        let srcUrl = scene.imageUrl;
        if (srcUrl.startsWith("/api/") && authToken) {
          const blobUrl = await fetchAuthenticatedBlobUrl(srcUrl, authToken);
          if (blobUrl) {
            srcUrl = blobUrl;
            blobUrlsToRevoke.push(blobUrl);
          }
        }
        const img = new Image();
        img.crossOrigin = "anonymous";
        const loaded = await new Promise<boolean>((resolve) => {
          img.onload = () => resolve(true);
          img.onerror = () => resolve(false);
          img.src = srcUrl;
        });
        if (loaded) {
          if (typeof img.decode === "function") {
            await img.decode().catch(() => {});
          }
          imageMap.set(scene.sceneNumber, img);
        }
      } catch {
        // ignore and use vector fallback for this scene
      }
    })
  );

  return { imageMap, blobUrlsToRevoke };
}

function drawCoverImageKenBurns(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  localProgress: number,
  sceneIndex: number,
  alpha = 1
) {
  const imgW = img.naturalWidth || width;
  const imgH = img.naturalHeight || height;
  if (!imgW || !imgH) return;

  const baseScale = Math.max(width / imgW, height / imgH);
  // Smooth subtle zoom (1.0 -> 1.09 or 1.08 -> 1.01) + gentle horizontal drift
  const zoomDir = sceneIndex % 2 === 0 ? 1 : -1;
  const zoomFactor =
    zoomDir > 0 ? 1.0 + localProgress * 0.085 : 1.085 - localProgress * 0.075;
  const drawW = imgW * baseScale * zoomFactor;
  const drawH = imgH * baseScale * zoomFactor;
  const maxPanX = Math.max(0, (drawW - width) * 0.45);
  const panOffset = (sceneIndex % 2 === 0 ? 1 : -1) * (localProgress - 0.5) * maxPanX;

  const dx = (width - drawW) / 2 + panOffset;
  const dy = (height - drawH) / 2;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

export async function compileAutoReadyVideo(options: {
  title: string;
  hook?: string;
  scenes: MediaStudioScene[];
  aspectRatio?: "9:16" | "16:9" | "1:1";
  showCaptions?: boolean;
  voiceSpeed?: number;
  voiceoverAudioBase64?: string;
  voiceoverAudioUrl?: string;
  authToken?: string;
  onProgress?: (percent: number, stageLabel: string) => void;
  signalStopEarly?: { stop?: () => void };
}): Promise<CompiledVideoResult> {
  const aspect = options.aspectRatio || "9:16";
  const showCaptions = options.showCaptions !== false;
  const voiceSpeed = clampVoiceSpeed(options.voiceSpeed ?? 1.0);
  const width = aspect === "16:9" ? 1280 : 720;
  const height = aspect === "16:9" ? 720 : aspect === "1:1" ? 720 : 1280;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    throw new Error("Canvas rendering is not supported on this device.");
  }

  const safeScenes: MediaStudioScene[] =
    options.scenes.length > 0
      ? options.scenes
      : [
          {
            sceneNumber: 1,
            headline: options.title || "SM AI Video",
            caption: options.hook || "Ready-to-Publish AI Video",
            visualPrompt: options.title || "Visual Storyboard",
            narration: options.hook || "",
            durationSec: 5,
            accentHex: "#14B8A6",
            bgTopHex: "#0F172A",
            bgBottomHex: "#064E3B",
            characterType: "storyteller_default",
          },
        ];

  options.onProgress?.(4, "Loading scene images & voiceover...");

  // Preload direct scene images + voiceover in parallel for zero-stutter rendering
  const audioInput = options.voiceoverAudioBase64 || options.voiceoverAudioUrl;
  const [{ imageMap, blobUrlsToRevoke }, rawAudioBuf] = await Promise.all([
    preloadSceneImages(safeScenes, options.authToken),
    audioInput
      ? fetchVoiceoverArrayBuffer(audioInput, options.authToken)
      : Promise.resolve(null),
  ]);

  let audioCtx: AudioContext | null = null;
  let audioBuffer: AudioBuffer | null = null;
  let analyser: AnalyserNode | null = null;
  let freqData: Uint8Array<ArrayBuffer> | null = null;
  let srcNode: AudioBufferSourceNode | null = null;
  const audioTracks: MediaStreamTrack[] = [];

  if (rawAudioBuf) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume().catch(() => {});
      }
      audioBuffer = await audioCtx.decodeAudioData(rawAudioBuf.slice(0));
      const dest = audioCtx.createMediaStreamDestination();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      const recordGain = audioCtx.createGain();
      recordGain.gain.value = 1.0;

      // Near-silent monitor keeps browser audio clock ticking without speaker echo
      const monitorGain = audioCtx.createGain();
      monitorGain.gain.value = 0.0001;

      srcNode = audioCtx.createBufferSource();
      srcNode.buffer = audioBuffer;
      srcNode.playbackRate.value = voiceSpeed;
      srcNode.connect(analyser);
      analyser.connect(recordGain);
      recordGain.connect(dest);
      recordGain.connect(monitorGain);
      monitorGain.connect(audioCtx.destination);

      audioTracks.push(...dest.stream.getAudioTracks());
    } catch {
      audioCtx?.close().catch(() => {});
      audioCtx = null;
      audioBuffer = null;
      srcNode = null;
    }
  }

  const effectiveAudioDuration = audioBuffer ? audioBuffer.duration / voiceSpeed : 0;
  const targetTotalSec = audioBuffer
    ? Math.max(6, Math.min(600, effectiveAudioDuration + 0.55))
    : Math.max(
        12,
        Math.min(
          300,
          safeScenes.reduce(
            (sum, sc) => sum + (sc.audioDurationSec || sc.durationSec || 5) / voiceSpeed,
            0
          )
        )
      );

  const timeline = buildSyncedSceneTimeline(safeScenes, targetTotalSec, voiceSpeed);

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...audioTracks,
  ]);

  const mimeType = pickVideoRecorderMime(audioTracks.length > 0);
  if (typeof MediaRecorder === "undefined") {
    blobUrlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    throw new Error("Video recorder is unavailable in this browser.");
  }

  const recorder = mimeType
    ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 2_800_000 })
    : new MediaRecorder(combinedStream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const renderFrame = (elapsedSec: number) => {
    let slotIdx = timeline.findIndex(
      (t) => elapsedSec >= t.startSec && elapsedSec <= t.endSec
    );
    if (slotIdx === -1) slotIdx = timeline.length - 1;
    const slot = timeline[slotIdx];
    const scene = slot.scene;
    const localDur = Math.max(0.5, slot.endSec - slot.startSec);
    const localElapsed = Math.max(0, elapsedSec - slot.startSec);
    const localProgress = Math.min(1, localElapsed / localDur);
    const overallProgress = Math.min(1, Math.max(0, elapsedSec / targetTotalSec));

    const accentHex = scene.accentHex || "#14B8A6";
    const accent = hexToRgb(accentHex);

    // Background gradient base
    const bgGrad = ctx.createLinearGradient(0, 0, width * 0.7, height);
    bgGrad.addColorStop(0, scene.bgTopHex || "#0F172A");
    bgGrad.addColorStop(1, scene.bgBottomHex || "#042F2E");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Draw direct scene image (with crossfade from previous scene + smooth Ken Burns motion)
    const sceneImg = imageMap.get(scene.sceneNumber);
    const prevSlot = slotIdx > 0 ? timeline[slotIdx - 1] : null;
    const prevImg = prevSlot ? imageMap.get(prevSlot.scene.sceneNumber) : undefined;
    const transitionDur = 0.42;
    const inTransition = slotIdx > 0 && localElapsed < transitionDur;

    if (inTransition && prevImg) {
      drawCoverImageKenBurns(ctx, prevImg, width, height, 1, slotIdx - 1, 1);
    }

    if (sceneImg) {
      const fadeAlpha = inTransition ? Math.min(1, localElapsed / transitionDur) : 1;
      drawCoverImageKenBurns(ctx, sceneImg, width, height, localProgress, slotIdx, fadeAlpha);

      // Subtle vignette + readability gradient top & bottom so headlines & captions pop cleanly
      const topShade = ctx.createLinearGradient(0, 0, 0, height * 0.28);
      topShade.addColorStop(0, "rgba(2, 6, 23, 0.78)");
      topShade.addColorStop(1, "rgba(2, 6, 23, 0)");
      ctx.fillStyle = topShade;
      ctx.fillRect(0, 0, width, height * 0.28);

      const botShade = ctx.createLinearGradient(0, height * 0.62, 0, height);
      botShade.addColorStop(0, "rgba(2, 6, 23, 0)");
      botShade.addColorStop(1, "rgba(2, 6, 23, 0.86)");
      ctx.fillStyle = botShade;
      ctx.fillRect(0, height * 0.62, width, height * 0.38);
    } else {
      // Legacy vector character fallback if project has no scene imageUrl
      drawStoryCharacterAndScene(ctx, {
        characterType: scene.characterType,
        width,
        height,
        accentHex,
        elapsedSec,
        aspectRatio: aspect,
      });
    }

    const sceneFade = Math.min(1, localProgress * 4.5);

    // Top Scene Indicator Pill
    ctx.save();
    ctx.globalAlpha = 0.95;
    const pillY = aspect === "16:9" ? 24 : 42;
    const badgeLabel = `SCENE ${scene.sceneNumber} / ${safeScenes.length}`;
    ctx.font = "800 16px system-ui, -apple-system, sans-serif";
    const badgeW = ctx.measureText(badgeLabel).width + 30;
    ctx.fillStyle = `rgba(${accent.r},${accent.g},${accent.b},0.34)`;
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(width / 2 - badgeW / 2, pillY, badgeW, 32, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(badgeLabel, width / 2, pillY + 16);
    ctx.restore();

    // Top-mid Bold Scene Headline (RTL-aware for Urdu/Arabic)
    const headlineText = (scene.headline || options.title || "").trim();
    if (headlineText) {
      ctx.save();
      ctx.globalAlpha = sceneFade;
      if ("direction" in ctx) {
        (ctx as CanvasRenderingContext2D & { direction: string }).direction = detectRtlScript(
          headlineText
        )
          ? "rtl"
          : "ltr";
      }
      const headFontSize = aspect === "16:9" ? 40 : 40;
      ctx.font = `900 ${headFontSize}px system-ui, -apple-system, "Noto Nastaliq Urdu", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#FFFFFF";
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 18;
      const headLines = wrapTextLines(ctx, headlineText, width * 0.84).slice(0, 2);
      const headLineH = headFontSize * 1.24;
      const headStartY = aspect === "16:9" ? 96 : 124;
      headLines.forEach((l, idx) => {
        ctx.fillText(l, width / 2, headStartY + idx * headLineH);
      });
      ctx.restore();
    }

    // Audio Waveform Bars synced to voiceover frequency data
    ctx.save();
    const barCount = 22;
    const barGap = 8;
    const barW = 7;
    const totalBarsW = barCount * barW + (barCount - 1) * barGap;
    const startBarX = (width - totalBarsW) / 2;
    const baseBarY = showCaptions
      ? height - (aspect === "16:9" ? 148 : 258)
      : height - (aspect === "16:9" ? 78 : 102);
    if (analyser && freqData) {
      analyser.getByteFrequencyData(freqData);
    }
    for (let i = 0; i < barCount; i++) {
      const rawVal = freqData
        ? freqData[i % freqData.length] / 255
        : audioBuffer
        ? 0.25 + 0.55 * Math.abs(Math.sin(elapsedSec * 7 + i * 0.5))
        : 0.14 + 0.28 * Math.abs(Math.sin(elapsedSec * 4 + i * 0.4));
      const barH = 7 + rawVal * 36;
      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.roundRect(startBarX + i * (barW + barGap), baseBarY - barH / 2, barW, barH, 4);
      ctx.fill();
    }
    ctx.restore();

    // Optional Captions Box (RTL-aware)
    if (showCaptions) {
      const capText = (scene.caption || scene.narration || "").trim();
      if (capText) {
        ctx.save();
        ctx.globalAlpha = Math.max(0.9, sceneFade);
        if ("direction" in ctx) {
          (ctx as CanvasRenderingContext2D & { direction: string }).direction = detectRtlScript(
            capText
          )
            ? "rtl"
            : "ltr";
        }
        const capFont = aspect === "16:9" ? 25 : 28;
        ctx.font = `800 ${capFont}px system-ui, -apple-system, "Noto Nastaliq Urdu", sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const capLines = wrapTextLines(ctx, capText, width * 0.82).slice(0, 3);
        const lineH = capFont * 1.32;
        const boxH = capLines.length * lineH + 26;
        const boxW = Math.min(
          width * 0.9,
          Math.max(...capLines.map((l) => ctx.measureText(l).width)) + 50
        );
        const boxY = height - (aspect === "16:9" ? 118 : 206);

        ctx.fillStyle = "rgba(2, 6, 23, 0.84)";
        ctx.strokeStyle = `rgba(${accent.r},${accent.g},${accent.b},0.7)`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect((width - boxW) / 2, boxY, boxW, boxH, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#FDE047";
        capLines.forEach((line, idx) => {
          ctx.fillText(line, width / 2, boxY + 13 + lineH * (idx + 0.5));
        });
        ctx.restore();
      }
    }

    // Footer + Timeline Progress Bar
    ctx.save();
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(226, 232, 240, 0.78)";
    ctx.fillText("SM AUTOMATIONS · AI VIDEO STUDIO", width / 2, height - 24);

    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(0, height - 8, width, 8);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, height - 8, width * overallProgress, 8);
    ctx.restore();
  };

  return await new Promise<CompiledVideoResult>((resolve, reject) => {
    let rafId: number | null = null;
    let finished = false;
    let lastDrawMs = 0;

    const cleanupMedia = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      blobUrlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };

    const finalizeStop = () => {
      if (finished) return;
      finished = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      try {
        srcNode?.stop();
      } catch {
        // ignore
      }
      try {
        if (recorder.state !== "inactive") {
          recorder.stop();
        }
      } catch {
        // ignore
      }
    };

    if (options.signalStopEarly) {
      options.signalStopEarly.stop = finalizeStop;
    }

    recorder.onerror = () => {
      cleanupMedia();
      audioCtx?.close().catch(() => {});
      reject(new Error("Video encoding failed in browser."));
    };

    recorder.onstop = () => {
      cleanupMedia();
      audioCtx?.close().catch(() => {});
      const finalMime = recorder.mimeType || mimeType || "video/webm";
      const blob = new Blob(chunks, { type: finalMime });
      const blobUrl = URL.createObjectURL(blob);
      options.onProgress?.(100, "Video ready!");
      resolve({
        videoBlobUrl: blobUrl,
        videoBlob: blob,
        mimeType: finalMime,
        durationSec: Math.round(targetTotalSec),
        hasVoiceTrack: audioTracks.length > 0,
      });
    };

    // Prime initial frame cleanly before starting recorder
    renderFrame(0);
    recorder.start(250);
    if (srcNode && audioCtx) {
      try {
        srcNode.start(audioCtx.currentTime + 0.04);
      } catch {
        try {
          srcNode.start(0);
        } catch {
          // ignore
        }
      }
    }

    const startMs = performance.now();
    const tick = (nowMs: number) => {
      if (finished) return;
      const elapsedSec = (nowMs - startMs) / 1000;
      if (elapsedSec >= targetTotalSec) {
        renderFrame(targetTotalSec);
        finalizeStop();
        return;
      }

      // Pace canvas draws smoothly at ~30fps aligned with browser paint cycle
      if (nowMs - lastDrawMs >= 30) {
        lastDrawMs = nowMs;
        renderFrame(elapsedSec);
        const pct = Math.min(98, Math.round(10 + (elapsedSec / targetTotalSec) * 88));
        options.onProgress?.(
          pct,
          `Rendering smooth HD video (${Math.min(
            Math.round(elapsedSec),
            Math.round(targetTotalSec)
          )}s / ${Math.round(targetTotalSec)}s · ${voiceSpeed}x)...`
        );
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
  });
}
