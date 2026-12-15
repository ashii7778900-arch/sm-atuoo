import type { MediaStudioScene } from "../types";

export type VideoFormatMode = "short" | "long";

export type VideoImageSourceMode =
  | "backend_scene_art"
  | "custom_tool_link"
  | "custom_upload";

export interface VoiceCharacterOption {
  id: string;
  name: string;
  roleTitle: string;
  gender: "male" | "female";
  geminiVoice: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  stylePrompt: string;
  recommendedLanguages: string[];
  recommendedCategory: string;
  sampleLineByLang: Record<string, string>;
}

export const VOICEOVER_CHARACTERS: VoiceCharacterOption[] = [
  {
    id: "zoya_storyteller",
    name: "Zoya / Zara",
    roleTitle: "Warm Storyteller (Female)",
    gender: "female",
    geminiVoice: "Kore",
    stylePrompt:
      "Warm, expressive, clear female storyteller with natural pacing and emotional depth",
    recommendedLanguages: ["Urdu", "Urdu + English Mix", "Roman Urdu", "Hindi", "English"],
    recommendedCategory: "Stories & Reels",
    sampleLineByLang: {
      Urdu: "آج کی کہانی آپ کی سوچ بدل دے گی، آخر تک ضرور دیکھیں۔",
      "Roman Urdu": "Aaj ki kahani aap ki soch badal de gi, aakhir tak zaroor dekhein.",
      "Urdu + English Mix": "Aaj ki amazing story aap ki soch badal de gi, watch till the end!",
      Hindi: "आज की यह कहानी आपकी सोच बदल देगी, अंत तक ज़रूर देखें।",
      English: "Today's story will completely change how you see the world. Watch till the end.",
    },
  },
  {
    id: "umar_cinematic",
    name: "Umar / Marcus",
    roleTitle: "Deep Documentary Narrator (Male)",
    gender: "male",
    geminiVoice: "Charon",
    stylePrompt:
      "Deep, authoritative, cinematic baritone documentary narrator with dramatic pauses",
    recommendedLanguages: ["English", "Urdu", "Urdu + English Mix", "Arabic", "Hindi"],
    recommendedCategory: "Documentary & History",
    sampleLineByLang: {
      Urdu: "تاریخ کے اس راز نے پوری دنیا کو حیران کر دیا تھا۔",
      "Roman Urdu": "Tareekh ke is raaz ne poori duniya ko hairan kar diya tha.",
      "Urdu + English Mix": "History ke is hidden secret ne poori duniya ko shock kar diya.",
      Hindi: "इतिहास के इस रहस्य ने पूरी दुनिया को हैरान कर दिया था।",
      English: "Deep beneath the surface lies a secret that history almost forgot.",
    },
  },
  {
    id: "bilal_viral",
    name: "Bilal / Leo",
    roleTitle: "Energetic Viral Creator (Male)",
    gender: "male",
    geminiVoice: "Puck",
    stylePrompt:
      "Energetic, punchy, youthful YouTube Shorts and TikTok creator with high-retention hook energy",
    recommendedLanguages: ["Urdu + English Mix", "English", "Roman Urdu", "Urdu", "Spanish"],
    recommendedCategory: "Shorts & TikTok",
    sampleLineByLang: {
      Urdu: "رکیں! کیا آپ جانتے ہیں یہ ٹرک صرف ایک فیصد لوگ استعمال کرتے ہیں؟",
      "Roman Urdu": "Rukein! Kya aap jante hain yeh trick sirf ek percent log use karte hain?",
      "Urdu + English Mix": "Wait! Kya aap jante hain yeh AI secret sirf 1% creators use karte hain?",
      Hindi: "रुकिए! क्या आप जानते हैं यह सीक्रेट सिर्फ एक प्रतिशत लोग इस्तेमाल करते हैं?",
      English: "Stop scrolling! Only one percent of creators know this powerful secret.",
    },
  },
  {
    id: "aisha_host",
    name: "Aisha / Sophia",
    roleTitle: "Calm AI & Explainer Host (Female)",
    gender: "female",
    geminiVoice: "Zephyr",
    stylePrompt:
      "Calm, articulate, intelligent studio host with crisp pronunciation and friendly warmth",
    recommendedLanguages: ["English", "Urdu", "French", "Turkish", "Arabic"],
    recommendedCategory: "Explainer & Education",
    sampleLineByLang: {
      Urdu: "آئیے آسان الفاظ میں سمجھتے ہیں کہ یہ نظام کیسے کام کرتا ہے۔",
      "Roman Urdu": "Aaiye aasan alfaaz mein samajhte hain ke yeh system kaise kaam karta hai.",
      "Urdu + English Mix": "Chalein easy steps mein samajhte hain ke yeh smart system kaise work karta hai.",
      Hindi: "आइए आसान शब्दों में समझते हैं कि यह सिस्टम कैसे काम करता है।",
      English: "Let's break down how this breakthrough works in three simple steps.",
    },
  },
  {
    id: "hamza_hero",
    name: "Hamza / Titan",
    roleTitle: "Epic Warrior & Action Hero (Male)",
    gender: "male",
    geminiVoice: "Fenrir",
    stylePrompt:
      "Bold, intense, heroic warrior voice with epic trailer energy and powerful emphasis",
    recommendedLanguages: ["Urdu", "Arabic", "Turkish", "English", "Hindi"],
    recommendedCategory: "Epic & Islamic History",
    sampleLineByLang: {
      Urdu: "جب طوفان سامنے تھا تو بہادروں نے پیچھے ہٹنے سے انکار کر دیا۔",
      "Roman Urdu": "Jab toofan samne tha to bahaduron ne peeche hatne se inkar kar diya.",
      "Urdu + English Mix": "Jab storm samne tha, true heroes ne haar manne se inkar kar diya.",
      Hindi: "जब तूफ़ान सामने था तो वीरों ने पीछे हटने से इनकार कर दिया।",
      English: "When the storm rose against them, true legends refused to step back.",
    },
  },
  {
    id: "sana_news",
    name: "Sana / Claire",
    roleTitle: "Broadcast News Anchor (Female)",
    gender: "female",
    geminiVoice: "Kore",
    stylePrompt:
      "Crisp, fast, professional broadcast news anchor delivering breaking updates with authority",
    recommendedLanguages: ["Urdu", "English", "Hindi", "Arabic", "Spanish"],
    recommendedCategory: "News & Finance",
    sampleLineByLang: {
      Urdu: "اس وقت کی اہم ترین خبر: ٹیکنالوجی کی دنیا میں نیا انقلاب آ چکا ہے۔",
      "Roman Urdu": "Is waqt ki ahem tareen khabar: technology ki duniya mein naya inqilab aa chuka hai.",
      "Urdu + English Mix": "Breaking update: Tech world mein ek massive change aa chuka hai.",
      Hindi: "इस समय की सबसे बड़ी खबर: टेक्नोलॉजी की दुनिया में बड़ा बदलाव आ चुका है।",
      English: "Breaking update: a major shift is transforming the global tech industry today.",
    },
  },
  {
    id: "tariq_mystery",
    name: "Tariq / Shadow",
    roleTitle: "Mystery & Suspense Narrator (Male)",
    gender: "male",
    geminiVoice: "Charon",
    stylePrompt:
      "Low, intriguing, suspenseful mystery storyteller with measured tension and intrigue",
    recommendedLanguages: ["English", "Urdu", "Roman Urdu", "Hindi"],
    recommendedCategory: "Mystery & Horror",
    sampleLineByLang: {
      Urdu: "رات کے اندھیرے میں اس دروازے کے پیچھے کوئی موجود تھا۔",
      "Roman Urdu": "Raat ke andhere mein is darwaze ke peeche koi maujood tha.",
      "Urdu + English Mix": "Raat ke silence mein is locked door ke peeche kuch ajeeb tha.",
      Hindi: "रात के अंधेरे में उस दरवाज़े के पीछे कोई मौजूद था।",
      English: "In the dead of night, something behind that locked door finally moved.",
    },
  },
  {
    id: "zain_tech",
    name: "Zain / Nova",
    roleTitle: "AI & Tech Futurist (Male)",
    gender: "male",
    geminiVoice: "Puck",
    stylePrompt:
      "Sharp, modern, enthusiastic tech reviewer and futurist explaining innovation clearly",
    recommendedLanguages: ["English", "Urdu + English Mix", "Roman Urdu", "Turkish"],
    recommendedCategory: "Tech & AI",
    sampleLineByLang: {
      Urdu: "مصنوعی ذہانت کا یہ نیا ٹول آپ کا گھنٹوں کا کام سیکنڈوں میں کر دیتا ہے۔",
      "Roman Urdu": "AI ka yeh naya tool aap ka ghanton ka kaam seconds mein kar deta hai.",
      "Urdu + English Mix": "Yeh naya AI tool aap ka hours ka work seconds mein complete karta hai.",
      Hindi: "AI का यह नया टूल आपका घंटों का काम सेकंडों में पूरा कर देता है।",
      English: "This next-generation AI workflow turns hours of editing into seconds.",
    },
  },
  {
    id: "hira_coach",
    name: "Hira / Elena",
    roleTitle: "Motivational & Mindset Mentor (Female)",
    gender: "female",
    geminiVoice: "Zephyr",
    stylePrompt:
      "Inspiring, uplifting, confident life and business mentor speaking with genuine encouragement",
    recommendedLanguages: ["Urdu", "English", "Hindi", "Roman Urdu", "French"],
    recommendedCategory: "Motivation & Business",
    sampleLineByLang: {
      Urdu: "کامیابی ہمیشہ ان لوگوں کو ملتی ہے جو ہر روز نیا قدم اٹھاتے ہیں۔",
      "Roman Urdu": "Kamyabi hamesha un logon ko milti hai jo har roz naya qadam uthate hain.",
      "Urdu + English Mix": "Real success unhi ko milti hai jo daily consistent rehte hain.",
      Hindi: "सफलता हमेशा उन्हीं को मिलती है जो हर दिन आगे कदम बढ़ाते हैं।",
      English: "Consistency beats talent every single time when you refuse to quit.",
    },
  },
  {
    id: "sage_scholar",
    name: "Alim / Sage",
    roleTitle: "Wisdom & Islamic Scholar (Male)",
    gender: "male",
    geminiVoice: "Fenrir",
    stylePrompt:
      "Respectful, serene, wise scholar voice with thoughtful cadence and heartfelt clarity",
    recommendedLanguages: ["Urdu", "Arabic", "English", "Turkish", "Urdu + English Mix"],
    recommendedCategory: "Islamic & Wisdom",
    sampleLineByLang: {
      Urdu: "صبر اور شکر وہ دو طاقتیں ہیں جو انسان کی زندگی روشن کر دیتی ہیں۔",
      "Roman Urdu": "Sabr aur shukar woh do taqatein hain jo insaan ki zindagi roshan kar deti hain.",
      "Urdu + English Mix": "Sabr aur gratitude woh power hain jo poori life ko peaceful bana deti hain.",
      Arabic: "الصبر والشكر هما القوتان اللتان تضيئان حياة الإنسان بالسكينة.",
      English: "Patience and gratitude bring quiet strength to every chapter of life.",
    },
  },
  {
    id: "pip_cartoon",
    name: "Chotu / Pip",
    roleTitle: "Playful Animated Character (Cheerful)",
    gender: "male",
    geminiVoice: "Puck",
    stylePrompt:
      "Playful, bright, animated cartoon character voice full of wonder and joyful curiosity",
    recommendedLanguages: ["English", "Hindi", "Urdu", "Roman Urdu", "Spanish"],
    recommendedCategory: "Kids & Animation",
    sampleLineByLang: {
      Urdu: "ارے واہ! چلو آج ایک نئی جادوئی دنیا کی سیر پر چلتے ہیں۔",
      "Roman Urdu": "Arrey wah! Chalo aaj ek nayi jadooee duniya ki sair par chalte hain.",
      "Urdu + English Mix": "Whoa! Chalo aaj ek amazing animated adventure par chalte hain!",
      Hindi: "अरे वाह! चलो आज एक नई जादुई दुनिया की सैर पर चलते हैं।",
      English: "Whoa! Come along on a wild animated adventure across the clouds!",
    },
  },
  {
    id: "armaan_luxury",
    name: "Armaan / Sterling",
    roleTitle: "Luxury & Finance Executive (Male)",
    gender: "male",
    geminiVoice: "Charon",
    stylePrompt:
      "Smooth, refined, persuasive luxury brand and finance narrator with confident poise",
    recommendedLanguages: ["English", "Urdu + English Mix", "Urdu", "Arabic", "French"],
    recommendedCategory: "Luxury & Real Estate",
    sampleLineByLang: {
      Urdu: "دنیا کے مہنگے ترین گھروں کا راز ان کے شاہکار ڈیزائن میں چھپا ہے۔",
      "Roman Urdu": "Duniya ke mehange tareen gharon ka raaz un ke shahkar design mein chhupa hai.",
      "Urdu + English Mix": "World ki luxury mansions ka secret un ke timeless architecture mein hai.",
      Hindi: "दुनिया के सबसे आलीशान घरों का राज़ उनके अनोखे डिज़ाइन में छिपा है।",
      English: "Inside the world's rarest estates, every detail whispers timeless luxury.",
    },
  },
];

export const VIDEO_LANGUAGE_CATALOG = [
  { value: "Urdu", label: "اردو (Urdu)", speechLang: "ur-PK" },
  { value: "English", label: "English", speechLang: "en-US" },
  { value: "Urdu + English Mix", label: "Urdu + English Mix", speechLang: "ur-PK" },
  { value: "Roman Urdu", label: "Roman Urdu", speechLang: "ur-PK" },
  { value: "Hindi", label: "हिन्दी (Hindi)", speechLang: "hi-IN" },
  { value: "Arabic", label: "العربية (Arabic)", speechLang: "ar-XA" },
  { value: "Turkish", label: "Türkçe (Turkish)", speechLang: "tr-TR" },
  { value: "Spanish", label: "Español (Spanish)", speechLang: "es-ES" },
  { value: "French", label: "Français (French)", speechLang: "fr-FR" },
] as const;

export const SHORT_DURATION_OPTIONS = [
  { value: 0.5, label: "30 Sec" },
  { value: 0.75, label: "45 Sec" },
  { value: 1, label: "60 Sec (1 Min)" },
  { value: 1.5, label: "90 Sec" },
] as const;

export const LONG_DURATION_OPTIONS = [
  { value: 2, label: "2 Minutes" },
  { value: 3, label: "3 Minutes" },
  { value: 5, label: "5 Minutes" },
  { value: 8, label: "8 Minutes" },
] as const;

export const VOICE_SPEED_OPTIONS = [0.75, 0.85, 1.0, 1.15, 1.25, 1.4] as const;

export function getSpeechLanguageCode(language: string): string {
  const found = VIDEO_LANGUAGE_CATALOG.find(
    (item) => item.value.toLowerCase() === String(language || "").trim().toLowerCase()
  );
  return found?.speechLang || "en-US";
}

export function getVoiceCharactersForLanguage(language: string): VoiceCharacterOption[] {
  const cleanLang = String(language || "English").trim();
  const matched = VOICEOVER_CHARACTERS.filter((c) =>
    c.recommendedLanguages.some((l) => l.toLowerCase() === cleanLang.toLowerCase())
  );
  const others = VOICEOVER_CHARACTERS.filter(
    (c) => !matched.some((m) => m.id === c.id)
  );
  return [...matched, ...others];
}

export function resolveVoiceCharacter(characterId?: string): VoiceCharacterOption {
  const found = VOICEOVER_CHARACTERS.find((c) => c.id === characterId);
  return found || VOICEOVER_CHARACTERS[0];
}

export function getTargetSceneCountForFormat(
  format: VideoFormatMode,
  durationMinutes: number
): number {
  const mins = Math.max(0.5, Number(durationMinutes) || (format === "short" ? 0.5 : 2));
  if (format === "short") {
    if (mins <= 0.5) return 5;
    if (mins <= 1) return 6;
    return 7;
  }
  if (mins <= 2) return 8;
  if (mins <= 3) return 10;
  if (mins <= 5) return 12;
  return 14;
}

export function clampVoiceSpeed(speed: unknown): number {
  const n = Number(speed);
  if (!Number.isFinite(n)) return 1.0;
  return Math.min(1.5, Math.max(0.7, Math.round(n * 100) / 100));
}

export interface SceneTimelineSlot {
  scene: MediaStudioScene;
  startSec: number;
  endSec: number;
}

export function buildSyncedSceneTimeline(
  scenes: MediaStudioScene[],
  totalDurationSec: number,
  voiceSpeed = 1.0
): SceneTimelineSlot[] {
  if (!scenes.length) return [];
  const safeTotal = Math.max(4, totalDurationSec);
  const safeSpeed = clampVoiceSpeed(voiceSpeed);

  const weights = scenes.map((sc) => {
    if (typeof sc.audioDurationSec === "number" && sc.audioDurationSec > 0.2) {
      return sc.audioDurationSec / safeSpeed;
    }
    if (typeof sc.durationSec === "number" && sc.durationSec > 0.5) {
      return sc.durationSec / safeSpeed;
    }
    const words = String(sc.narration || sc.caption || "").trim().split(/\s+/).filter(Boolean).length;
    return Math.max(2.5, words / 2.4);
  });

  const sumWeights = weights.reduce((acc, w) => acc + w, 0) || scenes.length;
  let cursor = 0;

  return scenes.map((scene, idx) => {
    const share = (weights[idx] / sumWeights) * safeTotal;
    const startSec = cursor;
    const endSec = idx === scenes.length - 1 ? safeTotal : cursor + share;
    cursor = endSec;
    return { scene, startSec, endSec };
  });
}

export function isSafeExternalToolUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return false;
  }
  // Block private IPv4 ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return false;
    }
  }
  return true;
}

export function extractImageFromToolPayload(payload: unknown): {
  base64?: string;
  mimeType?: string;
  remoteUrl?: string;
} | null {
  if (!payload || typeof payload !== "object") return null;
  const obj = payload as Record<string, unknown>;

  const directStringCandidates = [
    obj.dataUrl,
    obj.imageBase64,
    obj.base64,
    obj.image,
    obj.imageUrl,
    obj.url,
    Array.isArray(obj.images) ? obj.images[0] : undefined,
    Array.isArray(obj.output) ? obj.output[0] : undefined,
    obj.data && typeof obj.data === "object"
      ? (obj.data as Record<string, unknown>).url ||
        (obj.data as Record<string, unknown>).base64 ||
        (obj.data as Record<string, unknown>).imageBase64
      : typeof obj.data === "string"
      ? obj.data
      : undefined,
  ];

  for (const cand of directStringCandidates) {
    if (typeof cand !== "string") continue;
    const s = cand.trim();
    if (!s) continue;
    const dataMatch = s.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (dataMatch) {
      return { mimeType: dataMatch[1].toLowerCase(), base64: dataMatch[2] };
    }
    if (s.startsWith("http://") || s.startsWith("https://")) {
      return { remoteUrl: s };
    }
    if (s.length > 128 && /^[A-Za-z0-9+/=\r\n]+$/.test(s.slice(0, 128))) {
      return {
        mimeType:
          typeof obj.mimeType === "string" && obj.mimeType.startsWith("image/")
            ? obj.mimeType
            : "image/png",
        base64: s.replace(/\s+/g, ""),
      };
    }
  }

  return null;
}

export function detectRtlScript(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0590-\u05FF]/.test(text);
}
