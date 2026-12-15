import type { MediaStudioScene } from "../types";

export function sanitizeSvgArtwork(rawSvg: string): string | null {
  const trimmed = String(rawSvg || "").trim();
  const start = trimmed.indexOf("<svg");
  const end = trimmed.lastIndexOf("</svg>");
  if (start === -1 || end === -1 || end <= start) return null;
  let svg = trimmed.slice(start, end + 6);

  // Remove dangerous tags or inline scripts/handlers
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");

  if (!/xmlns\s*=/.test(svg)) {
    svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

function escapeXml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildDeterministicSceneSvg(
  scene: Pick<
    MediaStudioScene,
    | "sceneNumber"
    | "headline"
    | "visualPrompt"
    | "accentHex"
    | "bgTopHex"
    | "bgBottomHex"
    | "characterType"
    | "characterAction"
  >,
  aspectRatio: "9:16" | "16:9" | "1:1" = "9:16"
): string {
  const w = aspectRatio === "16:9" ? 1280 : 720;
  const h = aspectRatio === "16:9" ? 720 : aspectRatio === "1:1" ? 720 : 1280;
  const bgTop = scene.bgTopHex || "#0F172A";
  const bgBot = scene.bgBottomHex || "#064E3B";
  const accent = scene.accentHex || "#14B8A6";
  const cx = w / 2;
  const cy = Math.round(h * 0.46);
  const charType = String(scene.characterType || "storyteller_default").toLowerCase();

  const stars = Array.from({ length: 24 }, (_, idx) => {
    const sx = ((idx * 197 + scene.sceneNumber * 73) % (w - 40)) + 20;
    const sy = ((idx * 131 + scene.sceneNumber * 41) % Math.round(h * 0.55)) + 20;
    const r = 1.2 + (idx % 3) * 0.9;
    const op = (0.25 + (idx % 4) * 0.16).toFixed(2);
    return `<circle cx="${sx}" cy="${sy}" r="${r}" fill="#FFFFFF" opacity="${op}"/>`;
  }).join("");

  // Rich skyline / landscape silhouette
  const horizonY = Math.round(h * 0.72);
  const skyline = Array.from({ length: 12 }, (_, i) => {
    const bw = Math.ceil(w / 11);
    const bx = i * bw - 10;
    const bh = 60 + ((i * 53 + scene.sceneNumber * 29) % 150);
    return `<rect x="${bx}" y="${horizonY - bh}" width="${bw + 4}" height="${bh + h - horizonY}" rx="4" fill="#020617" opacity="0.58"/>`;
  }).join("");

  let characterArtwork = "";
  if (charType === "ai_robot") {
    characterArtwork = `
      <ellipse cx="${cx}" cy="${cy + 145}" rx="135" ry="26" fill="none" stroke="${accent}" stroke-width="4" opacity="0.75"/>
      <rect x="${cx - 72}" y="${cy - 10}" width="144" height="125" rx="28" fill="#0F172A" stroke="${accent}" stroke-width="4"/>
      <circle cx="${cx}" cy="${cy + 48}" r="24" fill="${accent}" opacity="0.9"/>
      <circle cx="${cx}" cy="${cy + 48}" r="11" fill="#FDE047"/>
      <rect x="${cx - 56}" y="${cy - 115}" width="112" height="90" rx="24" fill="#1E293B" stroke="${accent}" stroke-width="4"/>
      <rect x="${cx - 36}" y="${cy - 82}" width="72" height="22" rx="11" fill="#38BDF8"/>
      <line x1="${cx}" y1="${cy - 115}" x2="${cx}" y2="${cy - 148}" stroke="${accent}" stroke-width="4"/>
      <circle cx="${cx}" cy="${cy - 154}" r="8" fill="#FDE047"/>
    `;
  } else if (charType === "warrior_hero") {
    characterArtwork = `
      <path d="M${cx - 170} ${cy + 150} L${cx - 170} ${cy - 60} Q${cx} ${cy - 210} ${cx + 170} ${cy - 60} L${cx + 170} ${cy + 150} Z" fill="#0F172A" opacity="0.55"/>
      <path d="M${cx - 34} ${cy - 40} Q${cx - 135} ${cy + 45} ${cx - 115} ${cy + 150} L${cx + 45} ${cy + 135} Z" fill="#991B1B" opacity="0.9"/>
      <path d="M${cx - 48} ${cy + 130} L${cx - 34} ${cy - 40} L${cx + 34} ${cy - 40} L${cx + 48} ${cy + 130} Z" fill="#0F172A" stroke="${accent}" stroke-width="4"/>
      <circle cx="${cx}" cy="${cy - 78}" r="34" fill="#0F172A" stroke="${accent}" stroke-width="3"/>
      <ellipse cx="${cx}" cy="${cy - 102}" rx="42" ry="16" fill="${accent}"/>
      <line x1="${cx + 52}" y1="${cy + 30}" x2="${cx + 132}" y2="${cy - 118}" stroke="#E2E8F0" stroke-width="7" stroke-linecap="round"/>
      <line x1="${cx + 38}" y1="${cy + 16}" x2="${cx + 72}" y2="${cy + 36}" stroke="#F59E0B" stroke-width="6" stroke-linecap="round"/>
    `;
  } else if (charType === "explorer_space") {
    characterArtwork = `
      <circle cx="${cx - 125}" cy="${cy - 110}" r="42" fill="${accent}" opacity="0.85"/>
      <ellipse cx="${cx - 125}" cy="${cy - 110}" rx="74" ry="18" transform="rotate(-18 ${cx - 125} ${cy - 110})" fill="none" stroke="#FDE047" stroke-width="3.5"/>
      <rect x="${cx - 52}" y="${cy - 24}" width="104" height="128" rx="32" fill="#F8FAFC" stroke="${accent}" stroke-width="4"/>
      <circle cx="${cx}" cy="${cy - 78}" r="44" fill="#F8FAFC" stroke="${accent}" stroke-width="4"/>
      <ellipse cx="${cx}" cy="${cy - 78}" rx="28" ry="20" fill="#0284C7"/>
      <ellipse cx="${cx - 8}" cy="${cy - 84}" rx="9" ry="5" fill="#BAE6FD" opacity="0.8"/>
    `;
  } else if (charType === "entrepreneur" || charType === "luxury_car") {
    characterArtwork = `
      <polyline points="${cx - 165},${cy + 65} ${cx - 75},${cy + 5} ${cx - 5},${cy + 25} ${cx + 145},${cy - 95}" fill="none" stroke="#10B981" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <polygon points="${cx + 145},${cy - 95} ${cx + 115},${cy - 92} ${cx + 138},${cy - 65}" fill="#10B981"/>
      <path d="M${cx - 56} ${cy + 135} L${cx - 38} ${cy - 28} L${cx + 38} ${cy - 28} L${cx + 56} ${cy + 135} Z" fill="#0F172A" stroke="${accent}" stroke-width="4"/>
      <polygon points="${cx},${cy - 24} ${cx - 10},${cy + 34} ${cx},${cy + 56} ${cx + 10},${cy + 34}" fill="#F59E0B"/>
      <circle cx="${cx}" cy="${cy - 68}" r="32" fill="#0F172A" stroke="${accent}" stroke-width="3.5"/>
    `;
  } else {
    characterArtwork = `
      <circle cx="${cx}" cy="${cy - 66}" r="36" fill="#0F172A" stroke="${accent}" stroke-width="4"/>
      <rect x="${cx - 58}" y="${cy - 20}" width="116" height="132" rx="34" fill="#0F172A" stroke="${accent}" stroke-width="4"/>
      <rect x="${cx + 76}" y="${cy - 36}" width="26" height="52" rx="13" fill="${accent}"/>
      <line x1="${cx + 89}" y1="${cy + 16}" x2="${cx + 89}" y2="${cy + 84}" stroke="#E2E8F0" stroke-width="4"/>
      <line x1="${cx + 68}" y1="${cy + 84}" x2="${cx + 110}" y2="${cy + 84}" stroke="#E2E8F0" stroke-width="4" stroke-linecap="round"/>
    `;
  }

  const moodTag = escapeXml(
    (scene.characterAction || scene.headline || `Scene ${scene.sceneNumber}`).slice(0, 42)
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBot}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="46%" r="48%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#020617" stop-opacity="0.92"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  ${stars}
  <circle cx="${cx}" cy="${cy}" r="${Math.round(Math.min(w, h) * 0.42)}" fill="url(#glow)"/>
  ${skyline}
  <rect x="0" y="${horizonY}" width="${w}" height="${h - horizonY}" fill="url(#floor)"/>
  <line x1="0" y1="${horizonY}" x2="${w}" y2="${horizonY}" stroke="${accent}" stroke-width="2.5" opacity="0.55"/>
  ${characterArtwork}
  <rect x="${cx - 170}" y="${horizonY + 28}" width="340" height="38" rx="19" fill="#020617" fill-opacity="0.65" stroke="${accent}" stroke-opacity="0.45"/>
  <text x="${cx}" y="${horizonY + 52}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="#E2E8F0">${moodTag}</text>
</svg>`;
}
