import wallpaperCatsImg from "../assets/images/wallpaper_cute_cats_1797322222531.jpg";
import wallpaperDogsImg from "../assets/images/wallpaper_cute_dogs_1797322222434.jpg";
import wallpaperBotanicalImg from "../assets/images/wallpaper_botanical_sage_1797322222226.jpg";
import wallpaperAuroraImg from "../assets/images/wallpaper_cosmic_aurora_1797322221790.jpg";
import wallpaperMinimalImg from "../assets/images/wallpaper_minimal_warm_1797322223592.jpg";
import backdropUrbanImg from "../assets/images/backdrop_cinematic_urban_1796909195419.jpg";
import backdropAbstractImg from "../assets/images/backdrop_dynamic_abstract_1796909196328.jpg";
import backdropLuxuryImg from "../assets/images/backdrop_luxury_minimal_1796909195837.jpg";
import backdropTechImg from "../assets/images/backdrop_tech_editorial_1796909194213.jpg";

export type WallpaperCategory =
  | "Photography"
  | "Aurora & Mesh"
  | "Botanical & Calm"
  | "Geometric & Studio"
  | "Cosmic & Luxe";

export const WALLPAPER_CATEGORIES: ReadonlyArray<{
  id: WallpaperCategory;
  label: string;
}> = [
  { id: "Photography", label: "Photography" },
  { id: "Aurora & Mesh", label: "Aurora & Mesh" },
  { id: "Botanical & Calm", label: "Botanical & Calm" },
  { id: "Geometric & Studio", label: "Geometric & Studio" },
  { id: "Cosmic & Luxe", label: "Cosmic & Luxe" },
];

export interface AppWallpaperPreset {
  id: string;
  name: string;
  category: WallpaperCategory;
  isDark: boolean;
  tagline: string;
  imageUrl?: string;
  wallGradient: string;
  previewCss: string;
}

export interface AppFontPreset {
  id: string;
  name: string;
  category: "Sans" | "Display" | "Editorial" | "Mono" | "Urdu & Arabic";
  sansStack: string;
  displayStack: string;
  sampleText: string;
}

export interface AppAnimationThemePreset {
  id: string;
  name: string;
  tagline: string;
  badge: string;
}

function makeSvgWallpaperUri(svgBody: string): string {
  const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice">${svgBody}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(full)}`;
}

function makePatternWallpaper(
  id: string,
  name: string,
  category: WallpaperCategory,
  isDark: boolean,
  tagline: string,
  c1: string,
  c2: string,
  accent: string,
  motif: "waves" | "rings" | "grid" | "stars" | "botanical" | "prism" | "hex" | "dots" | "arches" | "silk"
): AppWallpaperPreset {
  let body = `<defs><linearGradient id="g_${id}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="800" height="800" fill="url(#g_${id})"/>`;
  const op = isDark ? "0.22" : "0.24";
  const opSoft = isDark ? "0.12" : "0.14";

  if (motif === "waves") {
    body += `<path d="M0 240 Q200 160 400 240 T800 240 L800 800 L0 800 Z" fill="${accent}" opacity="${opSoft}"/>
    <path d="M0 420 Q220 320 440 420 T800 400 L800 800 L0 800 Z" fill="${accent}" opacity="${op}"/>
    <path d="M0 600 Q260 510 520 600 T800 580" fill="none" stroke="${accent}" stroke-width="3" opacity="0.35"/>`;
  } else if (motif === "rings") {
    body += `<circle cx="640" cy="180" r="240" fill="none" stroke="${accent}" stroke-width="2" opacity="0.3"/>
    <circle cx="640" cy="180" r="160" fill="none" stroke="${accent}" stroke-width="2" opacity="0.22"/>
    <circle cx="160" cy="640" r="280" fill="${accent}" opacity="${opSoft}"/>`;
  } else if (motif === "grid") {
    body += `<g stroke="${accent}" stroke-width="1.2" opacity="${op}">`;
    for (let i = 80; i < 800; i += 80) {
      body += `<line x1="${i}" y1="0" x2="${i}" y2="800"/><line x1="0" y1="${i}" x2="800" y2="${i}"/>`;
    }
    body += `</g><circle cx="400" cy="400" r="190" fill="${accent}" opacity="${opSoft}"/>`;
  } else if (motif === "stars") {
    body += `<circle cx="180" cy="180" r="180" fill="${accent}" opacity="${opSoft}"/>
    <circle cx="620" cy="600" r="220" fill="${accent}" opacity="${opSoft}"/>`;
    const pts = [
      [110, 90, 4], [250, 140, 3], [410, 80, 5], [580, 120, 3], [710, 210, 4],
      [90, 340, 3], [310, 290, 4], [490, 360, 5], [670, 420, 3], [190, 560, 4],
      [440, 620, 3], [610, 710, 5], [730, 590, 3], [280, 720, 4],
    ];
    for (const [x, y, r] of pts) {
      body += `<circle cx="${x}" cy="${y}" r="${r}" fill="${accent}" opacity="0.65"/>`;
    }
  } else if (motif === "botanical") {
    body += `<ellipse cx="140" cy="220" rx="180" ry="70" transform="rotate(-32 140 220)" fill="${accent}" opacity="${opSoft}"/>
    <ellipse cx="660" cy="560" rx="210" ry="85" transform="rotate(-38 660 560)" fill="${accent}" opacity="${op}"/>
    <ellipse cx="520" cy="200" rx="140" ry="50" transform="rotate(28 520 200)" fill="${accent}" opacity="${opSoft}"/>
    <path d="M120 740 C260 520, 420 420, 720 120" fill="none" stroke="${accent}" stroke-width="2.5" opacity="0.32"/>`;
  } else if (motif === "prism") {
    body += `<polygon points="0,0 520,0 240,800 0,800" fill="${accent}" opacity="${opSoft}"/>
    <polygon points="800,0 800,560 320,800 540,0" fill="${accent}" opacity="${op}"/>`;
  } else if (motif === "hex") {
    body += `<g fill="none" stroke="${accent}" stroke-width="2" opacity="0.28">
    <polygon points="220,120 310,170 310,270 220,320 130,270 130,170"/>
    <polygon points="400,220 490,270 490,370 400,420 310,370 310,270"/>
    <polygon points="580,320 670,370 670,470 580,520 490,470 490,370"/>
    <polygon points="400,420 490,470 490,570 400,620 310,570 310,470"/>
    </g>`;
  } else if (motif === "dots") {
    body += `<g fill="${accent}" opacity="${op}">`;
    for (let x = 60; x < 800; x += 90) {
      for (let y = 60; y < 800; y += 90) {
        body += `<circle cx="${x}" cy="${y}" r="5"/>`;
      }
    }
    body += `</g>`;
  } else if (motif === "arches") {
    body += `<path d="M80 800 L80 340 A160 160 0 0 1 400 340 L400 800 Z" fill="${accent}" opacity="${opSoft}"/>
    <path d="M400 800 L400 420 A160 160 0 0 1 720 420 L720 800 Z" fill="${accent}" opacity="${op}"/>`;
  } else {
    body += `<radialGradient id="rg_${id}" cx="30%" cy="25%" r="65%"><stop offset="0%" stop-color="${accent}" stop-opacity="0.38"/><stop offset="100%" stop-color="${c2}" stop-opacity="0"/></radialGradient>
    <rect width="800" height="800" fill="url(#rg_${id})"/>
    <path d="M0 500 C240 420, 520 620, 800 460 L800 800 L0 800 Z" fill="${accent}" opacity="${opSoft}"/>`;
  }

  const uri = makeSvgWallpaperUri(body);
  const grad = `linear-gradient(155deg, ${c1} 0%, ${c2} 100%)`;
  return {
    id,
    name,
    category,
    isDark,
    tagline,
    imageUrl: uri,
    wallGradient: grad,
    previewCss: `url("${uri}") center / cover no-repeat`,
  };
}

export const APP_WALLPAPER_PRESETS: AppWallpaperPreset[] = [
  // 1-10: Photography & Curated Artworks
  {
    id: "wp-cute-cats",
    name: "Cute Cats Studio",
    category: "Photography",
    isDark: false,
    tagline: "Playful illustrated cat portrait pattern",
    imageUrl: wallpaperCatsImg,
    wallGradient: "linear-gradient(160deg, #FFFBEB 0%, #FEF3C7 100%)",
    previewCss: `url("${wallpaperCatsImg}") center / cover no-repeat`,
  },
  {
    id: "wp-cute-dogs",
    name: "Playful Pups",
    category: "Photography",
    isDark: false,
    tagline: "Warm friendly puppy sketch art",
    imageUrl: wallpaperDogsImg,
    wallGradient: "linear-gradient(160deg, #F0F9FF 0%, #E0F2FE 100%)",
    previewCss: `url("${wallpaperDogsImg}") center / cover no-repeat`,
  },
  {
    id: "wp-botanical-sage",
    name: "Botanical Sage",
    category: "Photography",
    isDark: false,
    tagline: "Soft eucalyptus sage photography",
    imageUrl: wallpaperBotanicalImg,
    wallGradient: "linear-gradient(160deg, #F0FDF4 0%, #DCFCE7 100%)",
    previewCss: `url("${wallpaperBotanicalImg}") center / cover no-repeat`,
  },
  {
    id: "wp-cosmic-aurora",
    name: "Cosmic Aurora Photo",
    category: "Photography",
    isDark: true,
    tagline: "Northern lights deep sky horizon",
    imageUrl: wallpaperAuroraImg,
    wallGradient: "linear-gradient(160deg, #090E1C 0%, #1E1B4B 100%)",
    previewCss: `url("${wallpaperAuroraImg}") center / cover no-repeat`,
  },
  {
    id: "wp-minimal-warm",
    name: "Warm Clay Linen",
    category: "Photography",
    isDark: false,
    tagline: "Calm architectural warm earth texture",
    imageUrl: wallpaperMinimalImg,
    wallGradient: "linear-gradient(160deg, #FDF9F5 0%, #F5E6D6 100%)",
    previewCss: `url("${wallpaperMinimalImg}") center / cover no-repeat`,
  },
  {
    id: "wp-urban-cinema",
    name: "Cinematic Skyline",
    category: "Photography",
    isDark: true,
    tagline: "Atmospheric midnight city lights",
    imageUrl: backdropUrbanImg,
    wallGradient: "linear-gradient(160deg, #0F172A 0%, #1E293B 100%)",
    previewCss: `url("${backdropUrbanImg}") center / cover no-repeat`,
  },
  {
    id: "wp-dynamic-abstract",
    name: "Dynamic Prism Silk",
    category: "Photography",
    isDark: true,
    tagline: "Sculpted abstract studio backdrop",
    imageUrl: backdropAbstractImg,
    wallGradient: "linear-gradient(160deg, #1E1B4B 0%, #312E81 100%)",
    previewCss: `url("${backdropAbstractImg}") center / cover no-repeat`,
  },
  {
    id: "wp-luxury-minimal",
    name: "Luxury Marble Stone",
    category: "Photography",
    isDark: false,
    tagline: "Refined gallery ivory stone texture",
    imageUrl: backdropLuxuryImg,
    wallGradient: "linear-gradient(160deg, #FAF8F5 0%, #EAE4DC 100%)",
    previewCss: `url("${backdropLuxuryImg}") center / cover no-repeat`,
  },
  {
    id: "wp-tech-editorial",
    name: "Tech Editorial Glass",
    category: "Photography",
    isDark: true,
    tagline: "Modern studio light & glass geometry",
    imageUrl: backdropTechImg,
    wallGradient: "linear-gradient(160deg, #0B1120 0%, #172554 100%)",
    previewCss: `url("${backdropTechImg}") center / cover no-repeat`,
  },
  makePatternWallpaper("wp-glass-skyline", "Azure Glass Mist", "Photography", false, "Soft translucent horizon silk", "#E0F2FE", "#BAE6FD", "#0284C7", "silk"),

  // 11-20: Aurora & Mesh
  makePatternWallpaper("wp-mesh-cobalt", "Cobalt Drift", "Aurora & Mesh", false, "Clean sky silk gradient", "#EFF6FF", "#DBEAFE", "#2563EB", "waves"),
  makePatternWallpaper("wp-mesh-mint", "Seafoam Pearl", "Aurora & Mesh", false, "Fresh aqua wave mesh", "#ECFDF5", "#CCFBF1", "#0D9488", "silk"),
  makePatternWallpaper("wp-mesh-sunset", "Apricot Horizon", "Aurora & Mesh", false, "Warm peach & coral silk", "#FFF7ED", "#FFEDD5", "#EA580C", "waves"),
  makePatternWallpaper("wp-mesh-lavender", "Iris Cloud", "Aurora & Mesh", false, "Soft violet pastel aura", "#F5F3FF", "#EDE9FE", "#7C3AED", "silk"),
  makePatternWallpaper("wp-mesh-rose", "Blush Satin", "Aurora & Mesh", false, "Delicate rose quartz glow", "#FFF1F2", "#FFE4E6", "#E11D48", "waves"),
  makePatternWallpaper("wp-mesh-arctic", "Glacier Breeze", "Aurora & Mesh", false, "Crisp frosted cyan sheen", "#F0F9FF", "#E0F2FE", "#0369A1", "rings"),
  makePatternWallpaper("wp-mesh-midnight", "Midnight Aurora", "Aurora & Mesh", true, "Deep indigo glowing waves", "#0B1120", "#1E1B4B", "#6366F1", "waves"),
  makePatternWallpaper("wp-mesh-emerald-night", "Boreal Glow", "Aurora & Mesh", true, "Forest green northern lights", "#041612", "#064E3B", "#10B981", "silk"),
  makePatternWallpaper("wp-mesh-velvet", "Velvet Plum", "Aurora & Mesh", true, "Rich royal purple satin", "#14091E", "#3B0764", "#C084FC", "silk"),
  makePatternWallpaper("wp-mesh-obsidian-blue", "Sapphire Abyss", "Aurora & Mesh", true, "Midnight navy & cyan aura", "#020617", "#0F172A", "#38BDF8", "waves"),

  // 21-30: Botanical & Calm
  makePatternWallpaper("wp-bot-olive", "Olive Grove", "Botanical & Calm", false, "Organic sage leaves", "#F7FEE7", "#ECFCCB", "#65A30D", "botanical"),
  makePatternWallpaper("wp-bot-bamboo", "Morning Bamboo", "Botanical & Calm", false, "Calm emerald leaf curves", "#F0FDF4", "#DCFCE7", "#16A34A", "botanical"),
  makePatternWallpaper("wp-bot-lotus", "Lotus Mist", "Botanical & Calm", false, "Serene pink lotus petals", "#FDF2F8", "#FCE7F3", "#DB2777", "botanical"),
  makePatternWallpaper("wp-bot-dune", "Desert Sand", "Botanical & Calm", false, "Warm sandstone dunes", "#FEFCE8", "#FEF9C3", "#CA8A04", "waves"),
  makePatternWallpaper("wp-bot-cedar", "Cedar Rain", "Botanical & Calm", true, "Dark evergreen canopy", "#07130D", "#0F291E", "#34D399", "botanical"),
  makePatternWallpaper("wp-bot-teal-leaf", "Rainforest Dew", "Botanical & Calm", true, "Teal foliage silhouettes", "#042F2E", "#134E4A", "#2DD4BF", "botanical"),
  makePatternWallpaper("wp-bot-cream", "Oatmeal Linen", "Botanical & Calm", false, "Soft warm paper arches", "#FAF7F2", "#F3EDE2", "#B45309", "arches"),
  makePatternWallpaper("wp-bot-sky-pond", "Still Water", "Botanical & Calm", false, "Gentle concentric ripples", "#F0FDFA", "#CCFBF1", "#0F766E", "rings"),
  makePatternWallpaper("wp-bot-night-moss", "Night Moss", "Botanical & Calm", true, "Muted slate moss arches", "#111827", "#1F2937", "#10B981", "arches"),
  makePatternWallpaper("wp-bot-terracotta", "Clay Sunrise", "Botanical & Calm", false, "Warm studio clay arches", "#FFF7ED", "#FFEDD5", "#C2410C", "arches"),

  // 31-40: Geometric & Studio
  makePatternWallpaper("wp-geo-blueprint", "Architect Grid", "Geometric & Studio", false, "Clean drafting studio lines", "#F8FAFC", "#E2E8F0", "#0284C7", "grid"),
  makePatternWallpaper("wp-geo-cyber", "Cyber Blueprint", "Geometric & Studio", true, "Dark precision technical grid", "#090D16", "#0F172A", "#38BDF8", "grid"),
  makePatternWallpaper("wp-geo-prism", "Faceted Ice", "Geometric & Studio", false, "Clean diagonal light facets", "#F1F5F9", "#E0F2FE", "#0369A1", "prism"),
  makePatternWallpaper("wp-geo-ruby-prism", "Crimson Facets", "Geometric & Studio", true, "Bold dark geometric shards", "#18060B", "#3F0A19", "#FB7185", "prism"),
  makePatternWallpaper("wp-geo-hex-light", "Honeycomb Ivory", "Geometric & Studio", false, "Minimalist hex pattern", "#FFFBEB", "#FEF3C7", "#D97706", "hex"),
  makePatternWallpaper("wp-geo-hex-dark", "Carbon Hex", "Geometric & Studio", true, "Stealth carbon hexagon mesh", "#0B0F19", "#1E293B", "#60A5FA", "hex"),
  makePatternWallpaper("wp-geo-dots-slate", "Nordic Dots", "Geometric & Studio", false, "Balanced Scandinavian dot matrix", "#F8FAFC", "#F1F5F9", "#64748B", "dots"),
  makePatternWallpaper("wp-geo-dots-indigo", "Midnight Matrix", "Geometric & Studio", true, "Deep indigo micro dot grid", "#0F172A", "#1E1B4B", "#818CF8", "dots"),
  makePatternWallpaper("wp-geo-rings-gold", "Solar Orbits", "Geometric & Studio", false, "Golden orbital circles", "#FFFBEB", "#FDE68A", "#B45309", "rings"),
  makePatternWallpaper("wp-geo-mono", "Graphite Studio", "Geometric & Studio", true, "Minimal monochrome studio grid", "#111827", "#030712", "#9CA3AF", "grid"),

  // 41-50: Cosmic & Luxe
  makePatternWallpaper("wp-cos-stardust", "Royal Stardust", "Cosmic & Luxe", true, "Night sky constellation shimmer", "#030712", "#1E1B4B", "#A78BFA", "stars"),
  makePatternWallpaper("wp-cos-gold-noir", "Noir & Gold Foil", "Cosmic & Luxe", true, "Luxury obsidian with gold stars", "#09090B", "#18181B", "#FBBF24", "stars"),
  makePatternWallpaper("wp-cos-nebula", "Rose Nebula", "Cosmic & Luxe", true, "Deep cosmic rose & violet mist", "#130718", "#3B0764", "#F472B6", "stars"),
  makePatternWallpaper("wp-cos-eclipse", "Solar Eclipse", "Cosmic & Luxe", true, "Glowing amber ring in obsidian", "#09090B", "#1C1917", "#F59E0B", "rings"),
  makePatternWallpaper("wp-cos-deep-ocean", "Mariana Trench", "Cosmic & Luxe", true, "Abyssal teal oceanic depth", "#041219", "#082F49", "#22D3EE", "stars"),
  makePatternWallpaper("wp-cos-jade-palace", "Jade & Gold", "Cosmic & Luxe", true, "Emerald palace hex geometry", "#041F1A", "#064E3B", "#FCD34D", "hex"),
  makePatternWallpaper("wp-cos-champagne", "Champagne Silk", "Cosmic & Luxe", false, "Warm ivory luxury drape", "#FEFCE8", "#FEF3C7", "#D97706", "silk"),
  makePatternWallpaper("wp-cos-pearl-moon", "Moonlit Pearl", "Cosmic & Luxe", false, "Silver-blue twilight stars", "#F0F9FF", "#E0E7FF", "#4F46E5", "stars"),
  makePatternWallpaper("wp-cos-crimson-velvet", "Royal Crimson", "Cosmic & Luxe", true, "Deep ruby velvet silk", "#19060D", "#4C0519", "#FB7185", "silk"),
  makePatternWallpaper("wp-cos-emerald-horizon", "Emerald Dawn", "Cosmic & Luxe", false, "Crisp mint & gold sunrise", "#ECFDF5", "#D1FAE5", "#059669", "rings"),
];

export const DEFAULT_WALLPAPER_ID = "none";
export const USER_WALLPAPER_STORAGE_KEY = "sm_user_wallpaper_preset_v1";

export const APP_FONT_PRESETS: AppFontPreset[] = [
  { id: "plus-jakarta", name: "Plus Jakarta Sans", category: "Sans", sansStack: '"Plus Jakarta Sans", system-ui, sans-serif', displayStack: '"Plus Jakarta Sans", system-ui, sans-serif', sampleText: "Crisp Studio UI & Clean Typography" },
  { id: "dm-sans", name: "DM Sans", category: "Sans", sansStack: '"DM Sans", system-ui, sans-serif', displayStack: '"Outfit", system-ui, sans-serif', sampleText: "Modern Geometric Interface Clarity" },
  { id: "outfit", name: "Outfit", category: "Display", sansStack: '"Outfit", system-ui, sans-serif', displayStack: '"Outfit", system-ui, sans-serif', sampleText: "Bold Creator Studio Headings" },
  { id: "bricolage", name: "Bricolage Grotesque", category: "Display", sansStack: '"Plus Jakarta Sans", system-ui, sans-serif', displayStack: '"Bricolage Grotesque", system-ui, sans-serif', sampleText: "Expressive Editorial Presence" },
  { id: "manrope", name: "Manrope", category: "Sans", sansStack: '"Manrope", system-ui, sans-serif', displayStack: '"Manrope", system-ui, sans-serif', sampleText: "Precision Crafted Numbers & Text" },
  { id: "urbanist", name: "Urbanist", category: "Sans", sansStack: '"Urbanist", system-ui, sans-serif', displayStack: '"Urbanist", system-ui, sans-serif', sampleText: "Sleek Minimalist Neo-Grotesque" },
  { id: "sora", name: "Sora", category: "Display", sansStack: '"Sora", system-ui, sans-serif', displayStack: '"Sora", system-ui, sans-serif', sampleText: "Futuristic AI Tech Aesthetic" },
  { id: "rubik", name: "Rubik", category: "Sans", sansStack: '"Rubik", system-ui, sans-serif', displayStack: '"Rubik", system-ui, sans-serif', sampleText: "Warm Friendly Rounded Geometry" },
  { id: "nunito-sans", name: "Nunito Sans", category: "Sans", sansStack: '"Nunito Sans", system-ui, sans-serif', displayStack: '"Nunito Sans", system-ui, sans-serif', sampleText: "Effortless Readable Messaging" },
  { id: "barlow-condensed", name: "Barlow Condensed", category: "Display", sansStack: '"DM Sans", system-ui, sans-serif', displayStack: '"Barlow Condensed", system-ui, sans-serif', sampleText: "HIGH-IMPACT CREATOR TITLES" },
  { id: "oswald", name: "Oswald", category: "Display", sansStack: '"Plus Jakarta Sans", system-ui, sans-serif', displayStack: '"Oswald", system-ui, sans-serif', sampleText: "VIRAL THUMBNAIL HEADLINES" },
  { id: "playfair", name: "Playfair Display", category: "Editorial", sansStack: '"DM Sans", system-ui, sans-serif', displayStack: '"Playfair Display", Georgia, serif', sampleText: "Luxury Editorial Elegance" },
  { id: "fraunces", name: "Fraunces", category: "Editorial", sansStack: '"Plus Jakarta Sans", system-ui, sans-serif', displayStack: '"Fraunces", Georgia, serif', sampleText: "Warm Handcrafted Storytelling" },
  { id: "cormorant", name: "Cormorant Garamond", category: "Editorial", sansStack: '"Manrope", system-ui, sans-serif', displayStack: '"Cormorant Garamond", Georgia, serif', sampleText: "Timeless Signature Serif" },
  { id: "cinzel", name: "Cinzel", category: "Editorial", sansStack: '"Plus Jakarta Sans", system-ui, sans-serif', displayStack: '"Cinzel", Georgia, serif', sampleText: "REGAL CINEMATIC MONUMENT" },
  { id: "lora", name: "Lora", category: "Editorial", sansStack: '"Lora", Georgia, serif', displayStack: '"Playfair Display", Georgia, serif', sampleText: "Balanced Literary Reading Flow" },
  { id: "jetbrains-mono", name: "JetBrains Mono", category: "Mono", sansStack: '"JetBrains Mono", monospace', displayStack: '"JetBrains Mono", monospace', sampleText: "Studio Console & Code Clarity" },
  { id: "space-mono", name: "Space Mono", category: "Mono", sansStack: '"Space Mono", monospace', displayStack: '"Space Mono", monospace', sampleText: "Editorial Terminal Typography" },
  { id: "noto-nastaliq-urdu", name: "Noto Nastaliq Urdu", category: "Urdu & Arabic", sansStack: '"Noto Nastaliq Urdu", "Plus Jakarta Sans", serif', displayStack: '"Noto Nastaliq Urdu", "Plus Jakarta Sans", serif', sampleText: "خوبصورت اردو نستعلیق فونٹ" },
  { id: "amiri", name: "Amiri Naskh", category: "Urdu & Arabic", sansStack: '"Amiri", "Plus Jakarta Sans", serif', displayStack: '"Amiri", "Plus Jakarta Sans", serif', sampleText: "خط نسخ کلاسیکی اردو و عربی" },
];

export const DEFAULT_FONT_ID = "plus-jakarta";
export const USER_FONT_STORAGE_KEY = "sm_user_font_choice_v1";

export const APP_ANIMATION_THEMES: AppAnimationThemePreset[] = [
  { id: "silk-fade", name: "Silk Fade", tagline: "Smooth featherweight transitions across panels", badge: "Smooth" },
  { id: "spring-pop", name: "Spring Pop", tagline: "Bouncy tactile card & modal entrance", badge: "Dynamic" },
  { id: "studio-slide", name: "Studio Slide", tagline: "Crisp directional slide-up reveals", badge: "Modern" },
  { id: "aurora-breathe", name: "Aurora Breathe", tagline: "Subtle ambient luminous surface breath", badge: "Ambient" },
  { id: "glass-shimmer", name: "Glass Shimmer", tagline: "Polished soft highlight sheen on interactive cards", badge: "Luxe" },
  { id: "magnetic-lift", name: "Magnetic Lift", tagline: "Responsive micro-elevation on buttons and rows", badge: "Tactile" },
  { id: "card-glide", name: "Card Glide", tagline: "Fluid horizontal stagger across workspace panes", badge: "Fluid" },
  { id: "cinema-zoom", name: "Cinema Zoom", tagline: "Focused subtle scale-in motion for modals", badge: "Cinema" },
  { id: "gentle-float", name: "Gentle Float", tagline: "Weightless tranquil float on featured cards", badge: "Calm" },
  { id: "crisp-instant", name: "Crisp Instant", tagline: "Zero-delay snappy enterprise transitions", badge: "Fast" },
];

export const DEFAULT_ANIMATION_THEME_ID = "silk-fade";
export const USER_ANIMATION_STORAGE_KEY = "sm_user_anim_theme_v1";

export function getUserWallpaperChoice(): string {
  try {
    return window.localStorage.getItem(USER_WALLPAPER_STORAGE_KEY) || "platform";
  } catch {
    return "platform";
  }
}

export function setUserWallpaperChoice(id: string): void {
  try {
    if (!id || id === "platform") window.localStorage.removeItem(USER_WALLPAPER_STORAGE_KEY);
    else window.localStorage.setItem(USER_WALLPAPER_STORAGE_KEY, id);
  } catch {
    // ignore
  }
}

export function getUserFontChoice(): string {
  try {
    return window.localStorage.getItem(USER_FONT_STORAGE_KEY) || "platform";
  } catch {
    return "platform";
  }
}

export function setUserFontChoice(id: string): void {
  try {
    if (!id || id === "platform") window.localStorage.removeItem(USER_FONT_STORAGE_KEY);
    else window.localStorage.setItem(USER_FONT_STORAGE_KEY, id);
  } catch {
    // ignore
  }
}

export function getUserAnimationChoice(): string {
  try {
    return window.localStorage.getItem(USER_ANIMATION_STORAGE_KEY) || "platform";
  } catch {
    return "platform";
  }
}

export function setUserAnimationChoice(id: string): void {
  try {
    if (!id || id === "platform") window.localStorage.removeItem(USER_ANIMATION_STORAGE_KEY);
    else window.localStorage.setItem(USER_ANIMATION_STORAGE_KEY, id);
  } catch {
    // ignore
  }
}

export function getWallpaperById(id?: string): AppWallpaperPreset | null {
  if (!id || id === "none" || id === "platform") return null;
  return APP_WALLPAPER_PRESETS.find((w) => w.id === id) || null;
}

export function getFontById(id?: string): AppFontPreset {
  return APP_FONT_PRESETS.find((f) => f.id === id) || APP_FONT_PRESETS[0];
}

export function getAnimationThemeById(id?: string): AppAnimationThemePreset {
  return APP_ANIMATION_THEMES.find((a) => a.id === id) || APP_ANIMATION_THEMES[0];
}

export function applyFontToDocument(fontId?: string): void {
  if (typeof document === "undefined") return;
  const preset = getFontById(fontId);
  const root = document.documentElement;
  root.style.setProperty("--app-font-sans", preset.sansStack);
  root.style.setProperty("--app-font-display", preset.displayStack);
  root.setAttribute("data-font-id", preset.id);
}

export function applyAnimationThemeToDocument(animId?: string): void {
  if (typeof document === "undefined") return;
  const preset = getAnimationThemeById(animId);
  document.documentElement.setAttribute("data-anim-theme", preset.id);
}
