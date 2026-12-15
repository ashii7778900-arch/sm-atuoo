import wallpaperCatsImg from "../assets/images/wallpaper_cute_cats_1797322222531.jpg";
import wallpaperDogsImg from "../assets/images/wallpaper_cute_dogs_1797322222434.jpg";
import wallpaperBotanicalImg from "../assets/images/wallpaper_botanical_sage_1797322222226.jpg";
import wallpaperAuroraImg from "../assets/images/wallpaper_cosmic_aurora_1797322221790.jpg";
import wallpaperMinimalImg from "../assets/images/wallpaper_minimal_warm_1797322223592.jpg";
import {
  getUserWallpaperChoice,
  getWallpaperById,
} from "./wallpaperCatalog";

export * from "./wallpaperCatalog";

export interface AppThemePreset {
  id: string;
  name: string;
  tagline: string;
  isDark: boolean;
  wallpaperUrl?: string;
  primary: string;
  deep: string;
  soft: string;
  softText: string;
  bubbleOut: string;
  bubbleOutText: string;
  canvas: string;
  chatWall: string;
  surface: string;
  border: string;
  text: string;
  muted: string;
  gradient: string;
  headerGradient: string;
  bubbleOutGradient: string;
  wallGradient: string;
}

export const DEFAULT_THEME_ID = "ocean-cobalt";
export const USER_THEME_STORAGE_KEY = "sm_user_theme_choice";

export const APP_COLOR_THEMES: AppThemePreset[] = [
  {
    id: "ocean-cobalt",
    name: "Ocean Cobalt",
    tagline: "Crisp Sky & Deep Navy Studio",
    isDark: false,
    primary: "#0369A1",
    deep: "#0C4A6E",
    soft: "#E0F2FE",
    softText: "#075985",
    bubbleOut: "#DBEAFE",
    bubbleOutText: "#0F172A",
    canvas: "#F0F6FA",
    chatWall: "#E6EFF6",
    surface: "#FFFFFF",
    border: "#DCE7F0",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #0284C7 0%, #0369A1 50%, #1E3A8A 100%)",
    headerGradient: "linear-gradient(120deg, #075985 0%, #0369A1 55%, #0284C7 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #E0F2FE 0%, #DBEAFE 100%)",
    wallGradient: "linear-gradient(160deg, #EAF3FA 0%, #DFECF7 52%, #E8F4F8 100%)",
  },
  {
    id: "frost-mint",
    name: "Frost Mint",
    tagline: "Airy Aqua & Pearl Color-Grade",
    isDark: false,
    primary: "#0D9488",
    deep: "#115E59",
    soft: "#CCFBF1",
    softText: "#0F766E",
    bubbleOut: "#D1FAE5",
    bubbleOutText: "#064E3B",
    canvas: "#F0FDFA",
    chatWall: "#E4F7F4",
    surface: "#FFFFFF",
    border: "#CBECE7",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #14B8A6 0%, #0D9488 55%, #0284C7 100%)",
    headerGradient: "linear-gradient(120deg, #0F766E 0%, #0D9488 55%, #14B8A6 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #CCFBF1 0%, #D1FAE5 100%)",
    wallGradient: "linear-gradient(160deg, #ECFEFF 0%, #E0F7F4 55%, #F0FDF4 100%)",
  },
  {
    id: "sunset-coral",
    name: "Sunset Coral",
    tagline: "Peach Amber & Warm Terracotta",
    isDark: false,
    primary: "#EA580C",
    deep: "#9A3412",
    soft: "#FFEDD5",
    softText: "#C2410C",
    bubbleOut: "#FED7AA",
    bubbleOutText: "#431407",
    canvas: "#FFF7ED",
    chatWall: "#FCECE0",
    surface: "#FFFFFF",
    border: "#F5D9C4",
    text: "#1C1917",
    muted: "#57534E",
    gradient: "linear-gradient(135deg, #F97316 0%, #EA580C 52%, #E11D48 100%)",
    headerGradient: "linear-gradient(120deg, #C2410C 0%, #EA580C 55%, #F97316 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #FFEDD5 0%, #FED7AA 100%)",
    wallGradient: "linear-gradient(160deg, #FFF7ED 0%, #FDE8D8 55%, #FFF1F2 100%)",
  },
  {
    id: "royal-sapphire",
    name: "Royal Sapphire",
    tagline: "Electric Indigo & Clean Ice",
    isDark: false,
    primary: "#4338CA",
    deep: "#312E81",
    soft: "#E0E7FF",
    softText: "#3730A3",
    bubbleOut: "#E0E7FF",
    bubbleOutText: "#1E1B4B",
    canvas: "#F3F4FA",
    chatWall: "#E9ECF7",
    surface: "#FFFFFF",
    border: "#DDE1F2",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #6366F1 0%, #4338CA 52%, #7C3AED 100%)",
    headerGradient: "linear-gradient(120deg, #312E81 0%, #4338CA 55%, #6366F1 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #E0E7FF 0%, #EDE9FE 100%)",
    wallGradient: "linear-gradient(160deg, #EEF2FF 0%, #E8EAFA 55%, #F3E8FF 100%)",
  },
  {
    id: "crimson-ruby",
    name: "Crimson Ruby",
    tagline: "Bold Creator Scarlet",
    isDark: false,
    primary: "#BE123C",
    deep: "#881337",
    soft: "#FFE4E6",
    softText: "#9F1239",
    bubbleOut: "#FFE4E6",
    bubbleOutText: "#1F2937",
    canvas: "#FAF3F5",
    chatWall: "#F5E9EC",
    surface: "#FFFFFF",
    border: "#F0DCE1",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #F43F5E 0%, #BE123C 55%, #881337 100%)",
    headerGradient: "linear-gradient(120deg, #881337 0%, #BE123C 58%, #E11D48 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #FFE4E6 0%, #FECDD3 100%)",
    wallGradient: "linear-gradient(160deg, #FFF1F2 0%, #F9E5E9 55%, #FDF2F8 100%)",
  },
  {
    id: "amber-bronze",
    name: "Amber Bronze",
    tagline: "Warm Gold & Espresso",
    isDark: false,
    primary: "#B45309",
    deep: "#78350F",
    soft: "#FEF3C7",
    softText: "#92400E",
    bubbleOut: "#FEF3C7",
    bubbleOutText: "#1F2937",
    canvas: "#FAF6F0",
    chatWall: "#F4EDE2",
    surface: "#FFFFFF",
    border: "#ECE1D1",
    text: "#1C1917",
    muted: "#57534E",
    gradient: "linear-gradient(135deg, #F59E0B 0%, #B45309 55%, #78350F 100%)",
    headerGradient: "linear-gradient(120deg, #78350F 0%, #B45309 55%, #D97706 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)",
    wallGradient: "linear-gradient(160deg, #FFFBEB 0%, #F5ECE0 55%, #FEF3C7 100%)",
  },
  {
    id: "plum-violet",
    name: "Plum Violet",
    tagline: "Rich Velvet Purple",
    isDark: false,
    primary: "#7E22CE",
    deep: "#581C87",
    soft: "#F3E8FF",
    softText: "#6B21A8",
    bubbleOut: "#F3E8FF",
    bubbleOutText: "#1E1B4B",
    canvas: "#F7F3FA",
    chatWall: "#EFE8F6",
    surface: "#FFFFFF",
    border: "#E6DCF0",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #A855F7 0%, #7E22CE 55%, #4C1D95 100%)",
    headerGradient: "linear-gradient(120deg, #581C87 0%, #7E22CE 55%, #9333EA 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #F3E8FF 0%, #E9D5FF 100%)",
    wallGradient: "linear-gradient(160deg, #FAF5FF 0%, #EFE6FA 55%, #F5F3FF 100%)",
  },
  {
    id: "emerald-studio",
    name: "Emerald Studio",
    tagline: "Classic Messaging Green",
    isDark: false,
    primary: "#0F766E",
    deep: "#064E3B",
    soft: "#CCFBF1",
    softText: "#115E59",
    bubbleOut: "#D9FDD3",
    bubbleOutText: "#0F172A",
    canvas: "#F4F6F8",
    chatWall: "#EFEAE2",
    surface: "#FFFFFF",
    border: "#E2E8F0",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #10B981 0%, #0F766E 55%, #064E3B 100%)",
    headerGradient: "linear-gradient(120deg, #064E3B 0%, #0F766E 58%, #059669 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #DCFCE7 0%, #CCFBF1 100%)",
    wallGradient: "linear-gradient(160deg, #F2EFE9 0%, #E9E4DA 55%, #ECFDF5 100%)",
  },
  {
    id: "rose-quartz",
    name: "Rose Quartz",
    tagline: "Modern Berry & Blush",
    isDark: false,
    primary: "#BE185D",
    deep: "#831843",
    soft: "#FCE7F3",
    softText: "#9D174D",
    bubbleOut: "#FCE7F3",
    bubbleOutText: "#1F2937",
    canvas: "#FAF3F7",
    chatWall: "#F5E9F0",
    surface: "#FFFFFF",
    border: "#F0DCE8",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #EC4899 0%, #BE185D 55%, #831843 100%)",
    headerGradient: "linear-gradient(120deg, #831843 0%, #BE185D 55%, #DB2777 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #FCE7F3 0%, #FBCFE8 100%)",
    wallGradient: "linear-gradient(160deg, #FDF2F8 0%, #F7E5EE 55%, #FFF1F2 100%)",
  },
  {
    id: "graphite-steel",
    name: "Graphite Steel",
    tagline: "Executive Monochrome Slate",
    isDark: false,
    primary: "#334155",
    deep: "#0F172A",
    soft: "#E2E8F0",
    softText: "#1E293B",
    bubbleOut: "#E2E8F0",
    bubbleOutText: "#0F172A",
    canvas: "#F1F5F9",
    chatWall: "#E8EEF4",
    surface: "#FFFFFF",
    border: "#CBD5E1",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #475569 0%, #334155 55%, #0F172A 100%)",
    headerGradient: "linear-gradient(120deg, #0F172A 0%, #1E293B 55%, #334155 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #E2E8F0 0%, #CBD5E1 100%)",
    wallGradient: "linear-gradient(160deg, #F1F5F9 0%, #E5ECF3 55%, #E2E8F0 100%)",
  },
  {
    id: "obsidian-dark",
    name: "Obsidian Cyan",
    tagline: "Dark Night & Ice Cyan Gradient",
    isDark: true,
    primary: "#0284C7",
    deep: "#075985",
    soft: "#0C2D42",
    softText: "#7DD3FC",
    bubbleOut: "#075985",
    bubbleOutText: "#F8FAFC",
    canvas: "#0B111A",
    chatWall: "#0E1621",
    surface: "#111926",
    border: "#1F2B3D",
    text: "#F1F5F9",
    muted: "#94A3B8",
    gradient: "linear-gradient(135deg, #0EA5E9 0%, #0284C7 52%, #1D4ED8 100%)",
    headerGradient: "linear-gradient(120deg, #0B192C 0%, #0E2944 55%, #075985 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #0369A1 0%, #075985 100%)",
    wallGradient: "linear-gradient(160deg, #091019 0%, #0E1726 55%, #0A1B2E 100%)",
  },
  {
    id: "midnight-indigo",
    name: "Midnight Aurora",
    tagline: "Deep Indigo & Violet Color-Grade",
    isDark: true,
    primary: "#6366F1",
    deep: "#3730A3",
    soft: "#1E1B4B",
    softText: "#A5B4FC",
    bubbleOut: "#3730A3",
    bubbleOutText: "#EEF2FF",
    canvas: "#090B16",
    chatWall: "#0D1020",
    surface: "#13172B",
    border: "#252B4D",
    text: "#F8FAFC",
    muted: "#94A3B8",
    gradient: "linear-gradient(135deg, #818CF8 0%, #6366F1 50%, #A855F7 100%)",
    headerGradient: "linear-gradient(120deg, #13162D 0%, #1E1B4B 55%, #3730A3 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)",
    wallGradient: "linear-gradient(160deg, #080A14 0%, #0E1226 55%, #171230 100%)",
  },
  {
    id: "emerald-obsidian",
    name: "Neon Emerald Dark",
    tagline: "Carbon Slate & Cyber Mint Glow",
    isDark: true,
    primary: "#10B981",
    deep: "#047857",
    soft: "#062E24",
    softText: "#6EE7B7",
    bubbleOut: "#065F46",
    bubbleOutText: "#ECFDF5",
    canvas: "#070F0D",
    chatWall: "#0A1512",
    surface: "#0F1D19",
    border: "#1C352E",
    text: "#F0FDF4",
    muted: "#94A3B8",
    gradient: "linear-gradient(135deg, #34D399 0%, #10B981 52%, #0D9488 100%)",
    headerGradient: "linear-gradient(120deg, #091714 0%, #0B2821 55%, #065F46 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #059669 0%, #065F46 100%)",
    wallGradient: "linear-gradient(160deg, #060D0B 0%, #0A1915 55%, #091F1E 100%)",
  },
  {
    id: "midnight-gold",
    name: "Midnight Gold",
    tagline: "Dark Carbon & Warm Gold",
    isDark: true,
    primary: "#D97706",
    deep: "#92400E",
    soft: "#33220B",
    softText: "#FCD34D",
    bubbleOut: "#78350F",
    bubbleOutText: "#FEF3C7",
    canvas: "#0E0D0B",
    chatWall: "#14120F",
    surface: "#191612",
    border: "#2E271E",
    text: "#FAFAF9",
    muted: "#A8A29E",
    gradient: "linear-gradient(135deg, #F59E0B 0%, #D97706 55%, #B45309 100%)",
    headerGradient: "linear-gradient(120deg, #17130D 0%, #2B2012 55%, #78350F 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #B45309 0%, #78350F 100%)",
    wallGradient: "linear-gradient(160deg, #0D0B08 0%, #15120D 55%, #1E170E 100%)",
  },
  {
    id: "carbon-crimson",
    name: "Carbon Crimson",
    tagline: "Dark Graphite & Scarlet",
    isDark: true,
    primary: "#E11D48",
    deep: "#9F1239",
    soft: "#3B0E1D",
    softText: "#FDA4AF",
    bubbleOut: "#881337",
    bubbleOutText: "#FFE4E6",
    canvas: "#0F0B0E",
    chatWall: "#161014",
    surface: "#1B1318",
    border: "#321E28",
    text: "#F8FAFC",
    muted: "#A1A1AA",
    gradient: "linear-gradient(135deg, #FB7185 0%, #E11D48 52%, #9F1239 100%)",
    headerGradient: "linear-gradient(120deg, #190F15 0%, #331420 55%, #881337 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #BE123C 0%, #881337 100%)",
    wallGradient: "linear-gradient(160deg, #0D090C 0%, #170F15 55%, #231018 100%)",
  },
  {
    id: "forest-night",
    name: "Forest Night",
    tagline: "Deep Emerald Dark Mode",
    isDark: true,
    primary: "#059669",
    deep: "#065F46",
    soft: "#0A2E24",
    softText: "#6EE7B7",
    bubbleOut: "#064E3B",
    bubbleOutText: "#ECFDF5",
    canvas: "#091210",
    chatWall: "#0C1815",
    surface: "#11201C",
    border: "#1D332D",
    text: "#F0FDF4",
    muted: "#94A3B8",
    gradient: "linear-gradient(135deg, #10B981 0%, #059669 55%, #065F46 100%)",
    headerGradient: "linear-gradient(120deg, #091412 0%, #0D2922 55%, #064E3B 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #047857 0%, #064E3B 100%)",
    wallGradient: "linear-gradient(160deg, #08100E 0%, #0C1B17 55%, #0E231D 100%)",
  },
  {
    id: "indigo-slate",
    name: "Indigo Slate",
    tagline: "Crisp Nord Slate & Cobalt Blue",
    isDark: false,
    primary: "#2563EB",
    deep: "#1E3A8A",
    soft: "#DBEAFE",
    softText: "#1D4ED8",
    bubbleOut: "#E0E7FF",
    bubbleOutText: "#0F172A",
    canvas: "#F3F6FB",
    chatWall: "#E8EFF9",
    surface: "#FFFFFF",
    border: "#D4E0F2",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #3B82F6 0%, #2563EB 55%, #1E40AF 100%)",
    headerGradient: "linear-gradient(120deg, #1E3A8A 0%, #2563EB 58%, #3B82F6 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #DBEAFE 0%, #E0E7FF 100%)",
    wallGradient: "linear-gradient(160deg, #EFF6FF 0%, #E4ECFB 55%, #EEF2FF 100%)",
  },
  {
    id: "jade-marble",
    name: "Jade Marble",
    tagline: "Celadon Mint & Ivory Stone",
    isDark: false,
    primary: "#047857",
    deep: "#064E3B",
    soft: "#D1FAE5",
    softText: "#065F46",
    bubbleOut: "#CCFBF1",
    bubbleOutText: "#064E3B",
    canvas: "#F2FAF7",
    chatWall: "#E6F4EE",
    surface: "#FFFFFF",
    border: "#CBE5DA",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #10B981 0%, #047857 55%, #065F46 100%)",
    headerGradient: "linear-gradient(120deg, #064E3B 0%, #047857 58%, #059669 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #D1FAE5 0%, #CCFBF1 100%)",
    wallGradient: "linear-gradient(160deg, #ECFDF5 0%, #E2F5EC 55%, #F0FDF4 100%)",
  },
  {
    id: "velvet-plum",
    name: "Velvet Plum",
    tagline: "Deep Aubergine & Magenta Glow",
    isDark: true,
    primary: "#A855F7",
    deep: "#6B21A8",
    soft: "#2E1065",
    softText: "#E9D5FF",
    bubbleOut: "#581C87",
    bubbleOutText: "#FAF5FF",
    canvas: "#0E0717",
    chatWall: "#150B24",
    surface: "#1B102E",
    border: "#342054",
    text: "#FAF5FF",
    muted: "#A78BFA",
    gradient: "linear-gradient(135deg, #C084FC 0%, #9333EA 52%, #6B21A8 100%)",
    headerGradient: "linear-gradient(120deg, #190B2E 0%, #3B0764 55%, #6B21A8 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #7E22CE 0%, #581C87 100%)",
    wallGradient: "linear-gradient(160deg, #0C0615 0%, #170B2B 55%, #240E42 100%)",
  },
  {
    id: "solar-amber",
    name: "Solar Amber",
    tagline: "Warm Honey & Sunlit Terracotta",
    isDark: false,
    primary: "#D97706",
    deep: "#92400E",
    soft: "#FEF3C7",
    softText: "#92400E",
    bubbleOut: "#FDE68A",
    bubbleOutText: "#451A03",
    canvas: "#FFFBEB",
    chatWall: "#FDF3D7",
    surface: "#FFFFFF",
    border: "#F3E1B2",
    text: "#1C1917",
    muted: "#57534E",
    gradient: "linear-gradient(135deg, #FBBF24 0%, #D97706 55%, #B45309 100%)",
    headerGradient: "linear-gradient(120deg, #92400E 0%, #D97706 55%, #F59E0B 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)",
    wallGradient: "linear-gradient(160deg, #FFFDF5 0%, #FEF3C7 55%, #FFEDD5 100%)",
  },
  {
    id: "wallpaper-cats",
    name: "Kittens Studio",
    tagline: "Cute Kittens Illustrated Wallpaper",
    isDark: false,
    wallpaperUrl: wallpaperCatsImg,
    primary: "#D97706",
    deep: "#92400E",
    soft: "#FEF3C7",
    softText: "#92400E",
    bubbleOut: "#FDE68A",
    bubbleOutText: "#1C1917",
    canvas: "#FFFBEB",
    chatWall: "#FEF5DF",
    surface: "#FFFFFF",
    border: "#F3DFC1",
    text: "#1C1917",
    muted: "#57534E",
    gradient: "linear-gradient(135deg, #F59E0B 0%, #D97706 55%, #B45309 100%)",
    headerGradient: "linear-gradient(120deg, #92400E 0%, #D97706 55%, #F59E0B 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #FEF3C7 0%, #FDE68A 100%)",
    wallGradient: "linear-gradient(160deg, #FFFDF7 0%, #FEF5DF 55%, #FDF0D5 100%)",
  },
  {
    id: "wallpaper-dogs",
    name: "Puppies Linen",
    tagline: "Cute Puppies Illustrated Wallpaper",
    isDark: false,
    wallpaperUrl: wallpaperDogsImg,
    primary: "#0369A1",
    deep: "#075985",
    soft: "#E0F2FE",
    softText: "#075985",
    bubbleOut: "#DBEAFE",
    bubbleOutText: "#0F172A",
    canvas: "#F6FAFD",
    chatWall: "#EAF2F8",
    surface: "#FFFFFF",
    border: "#D5E4F0",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #38BDF8 0%, #0369A1 55%, #1E3A8A 100%)",
    headerGradient: "linear-gradient(120deg, #075985 0%, #0369A1 55%, #0284C7 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #E0F2FE 0%, #DBEAFE 100%)",
    wallGradient: "linear-gradient(160deg, #F4F9FD 0%, #EAF2F8 55%, #E3EEF7 100%)",
  },
  {
    id: "wallpaper-botanical",
    name: "Botanical Sage",
    tagline: "Luxury Botanical Leaf Wallpaper",
    isDark: false,
    wallpaperUrl: wallpaperBotanicalImg,
    primary: "#0D9488",
    deep: "#115E59",
    soft: "#CCFBF1",
    softText: "#0F766E",
    bubbleOut: "#D1FAE5",
    bubbleOutText: "#064E3B",
    canvas: "#F3FAF8",
    chatWall: "#E6F4F0",
    surface: "#FFFFFF",
    border: "#CBE5DE",
    text: "#0F172A",
    muted: "#475569",
    gradient: "linear-gradient(135deg, #14B8A6 0%, #0D9488 55%, #065F46 100%)",
    headerGradient: "linear-gradient(120deg, #115E59 0%, #0D9488 55%, #10B981 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #CCFBF1 0%, #D1FAE5 100%)",
    wallGradient: "linear-gradient(160deg, #F2FBF8 0%, #E6F4F0 55%, #DCFCE7 100%)",
  },
  {
    id: "wallpaper-aurora",
    name: "Cosmic Aurora",
    tagline: "Starry Nebula Dark Wallpaper",
    isDark: true,
    wallpaperUrl: wallpaperAuroraImg,
    primary: "#6366F1",
    deep: "#312E81",
    soft: "#1E1B4B",
    softText: "#C7D2FE",
    bubbleOut: "#3730A3",
    bubbleOutText: "#EEF2FF",
    canvas: "#080B18",
    chatWall: "#0D1126",
    surface: "#121731",
    border: "#282F59",
    text: "#F8FAFC",
    muted: "#94A3B8",
    gradient: "linear-gradient(135deg, #818CF8 0%, #6366F1 50%, #A855F7 100%)",
    headerGradient: "linear-gradient(120deg, #131632 0%, #1E1B4B 55%, #3730A3 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)",
    wallGradient: "linear-gradient(160deg, #070A16 0%, #0E132B 55%, #1B133A 100%)",
  },
  {
    id: "wallpaper-minimal",
    name: "Warm Arch",
    tagline: "Soft Minimalist Studio Wallpaper",
    isDark: false,
    wallpaperUrl: wallpaperMinimalImg,
    primary: "#C2410C",
    deep: "#7C2D12",
    soft: "#FFEDD5",
    softText: "#9A3412",
    bubbleOut: "#FED7AA",
    bubbleOutText: "#431407",
    canvas: "#FDF9F5",
    chatWall: "#F9EFE5",
    surface: "#FFFFFF",
    border: "#EEDBC8",
    text: "#1C1917",
    muted: "#57534E",
    gradient: "linear-gradient(135deg, #F97316 0%, #C2410C 55%, #7C2D12 100%)",
    headerGradient: "linear-gradient(120deg, #7C2D12 0%, #C2410C 55%, #EA580C 100%)",
    bubbleOutGradient: "linear-gradient(135deg, #FFEDD5 0%, #FED7AA 100%)",
    wallGradient: "linear-gradient(160deg, #FDF9F5 0%, #F9EFE5 55%, #F5E6D6 100%)",
  },
];

function darkenHex(hex: string, amount = 0.35): string {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#0C4A6E";
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b
    .toString(16)
    .padStart(2, "0")}`.toUpperCase();
}

export function getThemeById(themeId?: string): AppThemePreset {
  const found = APP_COLOR_THEMES.find((t) => t.id === themeId);
  return found || APP_COLOR_THEMES[0];
}

export function resolveActiveTheme(
  themeId?: string,
  customAccentHex?: string
): AppThemePreset {
  const base = getThemeById(themeId || DEFAULT_THEME_ID);
  if (
    customAccentHex &&
    /^#[0-9a-fA-F]{6}$/.test(customAccentHex) &&
    customAccentHex.toUpperCase() !== base.primary.toUpperCase()
  ) {
    const deep = darkenHex(customAccentHex, 0.32);
    return {
      ...base,
      primary: customAccentHex,
      deep,
      gradient: `linear-gradient(135deg, ${customAccentHex} 0%, ${deep} 100%)`,
      headerGradient: `linear-gradient(120deg, ${deep} 0%, ${customAccentHex} 100%)`,
    };
  }
  return base;
}

export function getUserThemeChoice(): string {
  try {
    return window.localStorage.getItem(USER_THEME_STORAGE_KEY) || "platform";
  } catch {
    return "platform";
  }
}

export function setUserThemeChoice(choice: string): void {
  try {
    if (!choice || choice === "platform") {
      window.localStorage.removeItem(USER_THEME_STORAGE_KEY);
    } else {
      window.localStorage.setItem(USER_THEME_STORAGE_KEY, choice);
    }
  } catch {
    // ignore storage errors
  }
}

export const CUSTOM_WALLPAPER_STORAGE_KEY = "sm_custom_chat_wallpaper_v1";
export const COLOR_MODE_STORAGE_KEY = "sm_color_mode_v1";

export function getCustomGalleryWallpaper(): string | null {
  try {
    return window.localStorage.getItem(CUSTOM_WALLPAPER_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function setCustomGalleryWallpaper(dataUrl: string | null): void {
  try {
    if (!dataUrl) {
      window.localStorage.removeItem(CUSTOM_WALLPAPER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CUSTOM_WALLPAPER_STORAGE_KEY, dataUrl);
    }
  } catch {
    // ignore storage error
  }
}

export function getAppColorMode(): "light" | "dark" | "auto" {
  try {
    const val = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY);
    if (val === "light" || val === "dark") return val;
  } catch {
    // ignore
  }
  return "auto";
}

export function setAppColorMode(mode: "light" | "dark" | "auto"): void {
  try {
    if (mode === "auto") {
      window.localStorage.removeItem(COLOR_MODE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, mode);
    }
  } catch {
    // ignore
  }
}

export function applyThemeToDocument(
  theme: AppThemePreset,
  platformWallpaperId?: string
): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const colorMode = getAppColorMode();
  const isDarkEffective =
    colorMode === "dark" ? true : colorMode === "light" ? false : theme.isDark;

  const userWallChoice = getUserWallpaperChoice();
  const resolvedWallId =
    userWallChoice && userWallChoice !== "platform"
      ? userWallChoice
      : platformWallpaperId && platformWallpaperId !== "none"
      ? platformWallpaperId
      : "none";
  const selectedWallPreset = getWallpaperById(resolvedWallId);

  root.style.setProperty("--brand-primary", theme.primary);
  root.style.setProperty("--brand-deep", theme.deep);
  root.style.setProperty("--brand-soft", theme.soft);
  root.style.setProperty("--brand-soft-text", theme.softText);
  root.style.setProperty("--brand-bubble-out", theme.bubbleOut);
  root.style.setProperty("--brand-bubble-out-text", theme.bubbleOutText);
  root.style.setProperty(
    "--brand-canvas",
    isDarkEffective && !theme.isDark ? "#0b0f17" : theme.canvas
  );
  root.style.setProperty(
    "--brand-chat-wall",
    isDarkEffective && !theme.isDark ? "#0f172a" : theme.chatWall
  );
  root.style.setProperty(
    "--brand-surface",
    isDarkEffective && !theme.isDark ? "#111827" : theme.surface
  );
  root.style.setProperty(
    "--brand-border",
    isDarkEffective && !theme.isDark ? "#1f2937" : theme.border
  );
  root.style.setProperty(
    "--brand-text",
    isDarkEffective && !theme.isDark ? "#f8fafc" : theme.text
  );
  root.style.setProperty(
    "--brand-muted",
    isDarkEffective && !theme.isDark ? "#94a3b8" : theme.muted
  );
  root.style.setProperty("--brand-gradient", theme.gradient);
  root.style.setProperty("--brand-header-gradient", theme.headerGradient);
  root.style.setProperty("--brand-bubble-out-gradient", theme.bubbleOutGradient);
  root.style.setProperty(
    "--brand-wall-gradient",
    selectedWallPreset ? selectedWallPreset.wallGradient : theme.wallGradient
  );

  const customWall = getCustomGalleryWallpaper();
  const wallImageUrl = customWall
    ? `url("${customWall}")`
    : selectedWallPreset?.imageUrl
    ? `url("${selectedWallPreset.imageUrl}")`
    : theme.wallpaperUrl
    ? `url("${theme.wallpaperUrl}")`
    : "none";
  root.style.setProperty("--brand-wall-image", wallImageUrl);

  root.classList.toggle("dark", isDarkEffective);
  root.style.colorScheme = isDarkEffective ? "dark" : "light";

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", theme.primary);
  }
}
