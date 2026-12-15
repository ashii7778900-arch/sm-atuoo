import type { MediaStudioArtSpec, MediaStudioFilterParams } from "../types";

export const DEFAULT_FILTER_PARAMS: MediaStudioFilterParams = {
  brightness: 102,
  contrast: 118,
  saturate: 114,
  sepia: 0,
  hueRotate: 0,
  warmth: 8,
  vignette: 30,
  grain: 8,
  tintHex: "#0F766E",
  tintOpacity: 0.1,
  cinemaBars: false,
  overlayCaption: "",
};

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith("data:") && !src.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load selected image."));
    img.src = src;
  });
}

export async function prepareImageDataUrl(src: string, maxDimension = 1280): Promise<string> {
  const img = await loadHtmlImage(src);
  const w = img.naturalWidth || img.width || 800;
  const h = img.naturalHeight || img.height || 800;
  const scale = Math.min(1, maxDimension / Math.max(w, h));
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");
  ctx.drawImage(img, 0, 0, outW, outH);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return { r: 15, g: 118, b: 110 };
  const num = Number.parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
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

export async function applyPhotoFiltersToDataUrl(
  imageSrc: string,
  params: MediaStudioFilterParams
): Promise<string> {
  const img = await loadHtmlImage(imageSrc);
  const w = img.naturalWidth || img.width || 1080;
  const h = img.naturalHeight || img.height || 1080;
  const scale = Math.min(1, 1440 / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas rendering unavailable.");

  // Base CSS filter chain
  ctx.save();
  ctx.filter = [
    `brightness(${Math.max(40, Math.min(180, params.brightness))}%)`,
    `contrast(${Math.max(40, Math.min(200, params.contrast))}%)`,
    `saturate(${Math.max(0, Math.min(220, params.saturate))}%)`,
    `sepia(${Math.max(0, Math.min(100, params.sepia))}%)`,
    `hue-rotate(${Math.max(-90, Math.min(90, params.hueRotate))}deg)`,
  ].join(" ");
  ctx.drawImage(img, 0, 0, width, height);
  ctx.restore();

  // Warmth / coolness color balance overlay
  if (Math.abs(params.warmth) > 1) {
    ctx.save();
    const alpha = Math.min(0.28, Math.abs(params.warmth) / 140);
    ctx.globalCompositeOperation = params.warmth > 0 ? "soft-light" : "color";
    ctx.fillStyle =
      params.warmth > 0
        ? `rgba(255, 168, 66, ${alpha})`
        : `rgba(56, 189, 248, ${alpha})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Artistic style tint wash
  if (params.tintOpacity > 0.01) {
    const { r, g, b } = hexToRgb(params.tintHex);
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${Math.min(0.45, params.tintOpacity)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Subtle film grain texture
  if (params.grain > 2) {
    const grainCanvas = document.createElement("canvas");
    grainCanvas.width = 180;
    grainCanvas.height = 180;
    const gCtx = grainCanvas.getContext("2d");
    if (gCtx) {
      const imgData = gCtx.createImageData(180, 180);
      const data = imgData.data;
      const intensity = Math.min(60, params.grain * 1.4);
      for (let i = 0; i < data.length; i += 4) {
        const v = 128 + (Math.random() - 0.5) * intensity * 2;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 28;
      }
      gCtx.putImageData(imgData, 0, 0);
      const pattern = ctx.createPattern(grainCanvas, "repeat");
      if (pattern) {
        ctx.save();
        ctx.globalCompositeOperation = "soft-light";
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  }

  // Radial vignette
  if (params.vignette > 2) {
    const radius = Math.hypot(width, height) * 0.58;
    const grad = ctx.createRadialGradient(
      width / 2,
      height / 2,
      radius * 0.38,
      width / 2,
      height / 2,
      radius
    );
    const alpha = Math.min(0.78, params.vignette / 100);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, `rgba(2,6,23,${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Cinema letterbox bars
  if (params.cinemaBars) {
    const barH = Math.round(height * 0.085);
    ctx.fillStyle = "#020617";
    ctx.fillRect(0, 0, width, barH);
    ctx.fillRect(0, height - barH, width, barH);
  }

  // Optional overlay caption text
  const caption = String(params.overlayCaption || "").trim();
  if (caption) {
    ctx.save();
    const fontSize = Math.max(22, Math.round(width * 0.042));
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lines = wrapLines(ctx, caption, width * 0.82).slice(0, 2);
    const lineH = fontSize * 1.25;
    const boxH = lines.length * lineH + 24;
    const yBottom = params.cinemaBars ? height - height * 0.1 : height - 28;
    const yTop = yBottom - boxH;

    ctx.fillStyle = "rgba(2, 6, 23, 0.72)";
    const maxW = Math.min(
      width * 0.88,
      Math.max(...lines.map((l) => ctx.measureText(l).width)) + 44
    );
    ctx.beginPath();
    ctx.roundRect((width - maxW) / 2, yTop, maxW, boxH, 16);
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    lines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, yTop + 12 + lineH * (idx + 0.5));
    });
    ctx.restore();
  }

  return canvas.toDataURL("image/png");
}

export function renderPosterArtworkDataUrl(spec: MediaStudioArtSpec): string {
  const dims =
    spec.aspectRatio === "16:9"
      ? { w: 1280, h: 720 }
      : spec.aspectRatio === "9:16"
      ? { w: 1080, h: 1920 }
      : { w: 1080, h: 1080 };

  const canvas = document.createElement("canvas");
  canvas.width = dims.w;
  canvas.height = dims.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const { w, h } = dims;
  // Background Gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w * 0.85, h);
  bgGrad.addColorStop(0, spec.bgTopHex || "#0F172A");
  bgGrad.addColorStop(1, spec.bgBottomHex || "#064E3B");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const accent = hexToRgb(spec.accentHex || "#14B8A6");
  const secondary = hexToRgb(spec.secondaryHex || "#38BDF8");

  // Motif artwork layers
  if (spec.motif === "aurora" || spec.motif === "waves") {
    const orb1 = ctx.createRadialGradient(w * 0.25, h * 0.28, 20, w * 0.25, h * 0.28, w * 0.55);
    orb1.addColorStop(0, `rgba(${accent.r},${accent.g},${accent.b},0.48)`);
    orb1.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb1;
    ctx.fillRect(0, 0, w, h);

    const orb2 = ctx.createRadialGradient(w * 0.8, h * 0.72, 20, w * 0.8, h * 0.72, w * 0.5);
    orb2.addColorStop(0, `rgba(${secondary.r},${secondary.g},${secondary.b},0.42)`);
    orb2.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = orb2;
    ctx.fillRect(0, 0, w, h);

    // Smooth wave ribbons
    ctx.save();
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      const baseY = h * (0.55 + i * 0.08);
      ctx.moveTo(0, baseY);
      ctx.bezierCurveTo(w * 0.3, baseY - 90, w * 0.68, baseY + 110, w, baseY - 30);
      ctx.strokeStyle = i % 2 === 0
        ? `rgba(${accent.r},${accent.g},${accent.b},${0.25 - i * 0.04})`
        : `rgba(${secondary.r},${secondary.g},${secondary.b},${0.22 - i * 0.04})`;
      ctx.lineWidth = 3 + i * 2;
      ctx.stroke();
    }
    ctx.restore();
  } else if (spec.motif === "cybergrid") {
    ctx.save();
    ctx.strokeStyle = `rgba(${accent.r},${accent.g},${accent.b},0.16)`;
    ctx.lineWidth = 1.5;
    const step = 64;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    const glow = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.5);
    glow.addColorStop(0, `rgba(${secondary.r},${secondary.g},${secondary.b},0.42)`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  } else if (spec.motif === "sunburst") {
    ctx.save();
    ctx.translate(w / 2, h * 0.42);
    for (let i = 0; i < 24; i++) {
      ctx.rotate((Math.PI * 2) / 24);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-40, -Math.max(w, h));
      ctx.lineTo(40, -Math.max(w, h));
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0
        ? `rgba(${accent.r},${accent.g},${accent.b},0.09)`
        : `rgba(${secondary.r},${secondary.g},${secondary.b},0.05)`;
      ctx.fill();
    }
    ctx.restore();
  } else {
    // geometric / bokeh
    ctx.save();
    for (let i = 0; i < 16; i++) {
      const cx = ((i * 193) % 100) * 0.01 * w;
      const cy = ((i * 271) % 100) * 0.01 * h;
      const r = 45 + ((i * 37) % 120);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0
        ? `rgba(${accent.r},${accent.g},${accent.b},0.12)`
        : `rgba(${secondary.r},${secondary.g},${secondary.b},0.1)`;
      ctx.fill();
    }
    ctx.restore();
  }

  // Dark contrast vignette so typography pops
  const scrim = ctx.createRadialGradient(w / 2, h / 2, w * 0.12, w / 2, h / 2, Math.max(w, h) * 0.72);
  scrim.addColorStop(0, "rgba(2,6,23,0.12)");
  scrim.addColorStop(1, "rgba(2,6,23,0.68)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, w, h);

  // Inner glass card frame
  const pad = Math.round(Math.min(w, h) * 0.075);
  ctx.save();
  ctx.strokeStyle = `rgba(${accent.r},${accent.g},${accent.b},0.45)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, 28);
  ctx.stroke();
  ctx.restore();

  // Badge pill
  const badgeText = (spec.badge || "SM AI STUDIO").toUpperCase();
  ctx.save();
  const badgeFont = Math.round(Math.min(w, h) * 0.024);
  ctx.font = `800 ${badgeFont}px system-ui, -apple-system, sans-serif`;
  const badgeW = Math.min(w * 0.7, ctx.measureText(badgeText).width + 44);
  const badgeH = badgeFont * 2.1;
  ctx.fillStyle = `rgba(${accent.r},${accent.g},${accent.b},0.22)`;
  ctx.strokeStyle = spec.accentHex || "#14B8A6";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(w / 2 - badgeW / 2, h * 0.24, badgeW, badgeH, 999);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeText, w / 2, h * 0.24 + badgeH / 2);
  ctx.restore();

  // Headline
  ctx.save();
  const headSize = Math.round(Math.min(w, h) * 0.078);
  ctx.font = `900 ${headSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#FFFFFF";
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 24;
  const hLines = wrapLines(ctx, spec.headline || "AI Visual Artwork", w * 0.76).slice(0, 4);
  const hLineHeight = headSize * 1.18;
  const startY = h * 0.48 - ((hLines.length - 1) * hLineHeight) / 2;
  hLines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, startY + idx * hLineHeight);
  });
  ctx.restore();

  // Subheadline
  ctx.save();
  const subSize = Math.round(Math.min(w, h) * 0.032);
  ctx.font = `600 ${subSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(226,232,240,0.92)";
  const sLines = wrapLines(ctx, spec.subheadline || "", w * 0.74).slice(0, 3);
  const sStartY = h * 0.68;
  sLines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, sStartY + idx * (subSize * 1.35));
  });
  ctx.restore();

  // Footer Brand
  ctx.save();
  ctx.font = `700 ${Math.round(Math.min(w, h) * 0.02)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(148,163,184,0.85)";
  ctx.fillText("SM AUTOMATIONS · AI STUDIO ARTWORK", w / 2, h - pad - 22);
  ctx.restore();

  return canvas.toDataURL("image/png");
}
