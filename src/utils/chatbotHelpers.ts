export interface ChatbotVideoIntent {
  isVideoRequest: boolean;
  topic: string;
  youtubeUrl: string;
  videoFormat: "short" | "long";
  language: string;
  aspectRatio: "9:16" | "16:9" | "1:1";
}

const SALAM_USER_REGEX =
  /^(?:\s)*(?:ass?alam[\s-]*o[\s-]*alaikum|as[\s-]*salamu?\s*alaykum|salam|salaam|السلام\s*علیکم|سلام)\b/i;

const LEADING_AI_SALAM_REGEX =
  /^(?:[\s*✨👋🤖]*)(?:wa[\s-]*alaikum[\s-]*(?:[au]s[\s-]*)?s+al+a+m|ass?alam[\s-]*o[\s-]*alaikum|as[\s-]*salamu?\s*alaykum|وعلیکم\s*السلام|السلام\s*علیکم)(?:\s*(?:wa\s*rahmatullah(?:i\s*wa\s*barakatuh)?|رحمۃ\s*اللہ\s*وبرکاتہ|جی|sir|admin|dost|bhai|friend))?[\s!.,،:؟\-—]*/i;

/**
 * Prevents chatbots from repeating "Assalam-o-Alaikum" / "Wa-Alaikum-Assalam" on every message.
 * Preserves it ONLY if the user's current message itself opened with Salam.
 */
export function stripUnwantedSalamGreeting(reply: string, userMessage: string): string {
  const raw = String(reply || "").trim();
  if (!raw) return "";
  if (SALAM_USER_REGEX.test(String(userMessage || ""))) {
    return raw;
  }
  const stripped = raw.replace(LEADING_AI_SALAM_REGEX, "").trim();
  if (!stripped) return raw;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

export function extractFirstHttpUrl(text: string): string {
  const match = String(text || "").match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  return match ? match[0].trim() : "";
}

export function isYouTubeLikeUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be)/i.test(url);
}

/**
 * Detects whether a user or Admin is asking the chatbot to create/make a video directly.
 */
export function detectChatbotVideoIntent(message: string): ChatbotVideoIntent {
  const raw = String(message || "").trim();
  const lower = raw.toLowerCase();
  const detectedUrl = extractFirstHttpUrl(raw);
  const youtubeUrl = detectedUrl && isYouTubeLikeUrl(detectedUrl) ? detectedUrl : "";

  const isSlashVideo = /^\/video\b/i.test(raw);
  const asksToMakeVideo =
    /\b(make|create|generate|build|render|produce|banao|bnado|bana\s*do|bana\s*de|bana\s*ke\s*do|taiyar\s*karo)\b/i.test(
      lower
    ) && /\b(video|short|shorts|reel|reels|documentary|vlog|story\s*video)\b/i.test(lower);

  const urduVideoPhrase =
    /(ویڈیو\s*(?:بنا|بناؤ|بنا\s*دو|بنا\s*دیں|بنا\s*کے\s*دو|تیار\s*کرو|جنریٹ)|شارٹ\s*ویڈیو|لانگ\s*ویڈیو)/i.test(
      raw
    );

  const wantsVideoPhrase =
    /\b(video\s*bana\s*ke\s*do|video\s*banao|video\s*bana\s*do|video\s*chahiye|generate\s*video|make\s*me\s*a\s*video|create\s*a\s*video|create\s*video|make\s*video)\b/i.test(
      lower
    );

  // Exclude questions asking *about* video editing/studio features vs actually requesting creation
  const isPureQuestionAbout =
    /\b(how\s+does|what\s+is|why\s+is|kaise\s+kaam\s+karta|kya\s+hai)\b/i.test(lower) &&
    !isSlashVideo &&
    !wantsVideoPhrase &&
    !urduVideoPhrase;

  const isVideoRequest =
    !isPureQuestionAbout && (isSlashVideo || asksToMakeVideo || urduVideoPhrase || wantsVideoPhrase);

  const isLong =
    /\b(long|long-form|documentary|youtube\s*video|16:9|2\s*min|3\s*min|5\s*min|tafseeli)\b/i.test(
      lower
    ) || /لانگ/i.test(raw);
  const videoFormat: "short" | "long" = isLong ? "long" : "short";
  const aspectRatio: "9:16" | "16:9" | "1:1" = isLong ? "16:9" : "9:16";

  let language = "Urdu";
  if (/\benglish\b|انگریزی/i.test(raw)) language = "English";
  else if (/\bhindi\b|ہندی/i.test(raw)) language = "Hindi";
  else if (/\broman\s*urdu\b/i.test(raw)) language = "Roman Urdu";
  else if (/\barabic\b|عربی/i.test(raw)) language = "Arabic";
  else if (/\bturkish\b/i.test(raw)) language = "Turkish";
  else if (/\bspanish\b/i.test(raw)) language = "Spanish";
  else if (/\bfrench\b/i.test(raw)) language = "French";

  let topic = raw
    .replace(/^\/video\s*/i, "")
    .replace(detectedUrl, "")
    .replace(
      /\b(please|mujhe|mjhe|khud|ek|aik|a|the|for\s*me|par|pe|ke\s*liye|about|on|topic)\b/gi,
      " "
    )
    .replace(
      /\b(make|create|generate|build|produce|banao|bnado|bana\s*do|bana\s*de|bana\s*ke\s*do|taiyar\s*karo|video|short|shorts|reel|long)\b/gi,
      " "
    )
    .replace(/(ویڈیو|بناؤ|بنا دو|بنا دیں|بنا کے دو|شارٹ|لانگ|پر|کے لیے|مجھے|خود|ایک)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!topic) {
    topic = youtubeUrl ? "YouTube Video Summary Story" : raw.slice(0, 120) || "Viral AI Story Video";
  }

  return {
    isVideoRequest,
    topic: topic.slice(0, 260),
    youtubeUrl,
    videoFormat,
    language,
    aspectRatio,
  };
}
