export interface NotificationSoundPreset {
  id: string;
  name: string;
  description: string;
}

export const NOTIFICATION_SOUND_STORAGE_KEY = "sm_notify_sound_id_v1";
export const DEFAULT_NOTIFICATION_SOUND_ID = "chime-classic";

export const NOTIFICATION_SOUND_PRESETS: NotificationSoundPreset[] = [
  { id: "chime-classic", name: "Classic Studio Chime", description: "Clean 2-tone crystal chime" },
  { id: "crystal-drop", name: "Crystal Water Drop", description: "Soft glass droplet ping" },
  { id: "soft-bell", name: "Soft Bell", description: "Warm gentle bell resonance" },
  { id: "marimba-pop", name: "Marimba Pop", description: "Upbeat wooden marimba notes" },
  { id: "warm-chord", name: "Warm Studio Chord", description: "Smooth triad chord swell" },
  { id: "digital-pulse", name: "Digital Pulse", description: "Crisp modern tech alert" },
  { id: "zen-gong", name: "Zen Chime", description: "Calm meditative harmonic tone" },
  { id: "bird-chirp", name: "Morning Bird", description: "Playful rising chirp" },
  { id: "aurora-ping", name: "Aurora Ping", description: "Shimmering high-octave sparkle" },
  { id: "retro-blip", name: "Retro Arcade", description: "Bright 2-step synth blip" },
  { id: "velvet-note", name: "Velvet Note", description: "Deep smooth mellow alert" },
  { id: "double-sparkle", name: "Double Sparkle", description: "Priority 3-note celebration chime" },
  { id: "silent", name: "Silent (Visual Only)", description: "Mute notification sound" },
];

export function getSavedNotificationSoundId(): string {
  try {
    const val = window.localStorage.getItem(NOTIFICATION_SOUND_STORAGE_KEY);
    if (val && NOTIFICATION_SOUND_PRESETS.some((s) => s.id === val)) {
      return val;
    }
  } catch {
    // ignore
  }
  return DEFAULT_NOTIFICATION_SOUND_ID;
}

export function setSavedNotificationSoundId(soundId: string): void {
  try {
    window.localStorage.setItem(NOTIFICATION_SOUND_STORAGE_KEY, soundId);
  } catch {
    // ignore
  }
}

let sharedAudioCtx: AudioContext | null = null;
let activeCustomAudioEl: HTMLAudioElement | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType = "sine",
  peakGain = 0.08,
  endFreq?: number,
  useSoftEcho = false
) {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, start + durationSec);
  }
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.linearRampToValueAtTime(peakGain, start + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0008, start + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (useSoftEcho) {
    try {
      const delay = ctx.createDelay(0.6);
      const echoGain = ctx.createGain();
      delay.delayTime.setValueAtTime(0.24, start);
      echoGain.gain.setValueAtTime(0.32, start);
      gain.connect(delay);
      delay.connect(echoGain);
      echoGain.connect(ctx.destination);
    } catch {
      // ignore if DelayNode unavailable
    }
  }

  osc.start(start);
  osc.stop(start + durationSec + 0.03);
}

export function playNotificationSoundById(soundId?: string): void {
  const chosen = soundId || getSavedNotificationSoundId();
  if (chosen === "silent") return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (chosen) {
      case "crystal-drop":
        scheduleTone(ctx, 740, 0, 0.16, "sine", 0.08, 1280);
        break;
      case "soft-bell":
        scheduleTone(ctx, 659.25, 0, 0.38, "triangle", 0.08);
        scheduleTone(ctx, 1318.5, 0, 0.25, "sine", 0.03);
        break;
      case "marimba-pop":
        scheduleTone(ctx, 523.25, 0, 0.11, "triangle", 0.09);
        scheduleTone(ctx, 783.99, 0.09, 0.16, "triangle", 0.09);
        break;
      case "warm-chord":
        scheduleTone(ctx, 440, 0, 0.34, "sine", 0.05);
        scheduleTone(ctx, 554.37, 0.02, 0.34, "sine", 0.045);
        scheduleTone(ctx, 659.25, 0.04, 0.36, "sine", 0.045);
        break;
      case "digital-pulse":
        scheduleTone(ctx, 880, 0, 0.07, "square", 0.035);
        scheduleTone(ctx, 1174.66, 0.08, 0.11, "square", 0.035);
        break;
      case "zen-gong":
        scheduleTone(ctx, 392, 0, 0.52, "sine", 0.075);
        scheduleTone(ctx, 588, 0.02, 0.42, "sine", 0.03);
        break;
      case "bird-chirp":
        scheduleTone(ctx, 987.77, 0, 0.08, "sine", 0.07, 1480);
        scheduleTone(ctx, 1174.66, 0.09, 0.1, "sine", 0.07, 1760);
        break;
      case "aurora-ping":
        scheduleTone(ctx, 1046.5, 0, 0.22, "sine", 0.06);
        scheduleTone(ctx, 1567.98, 0.08, 0.28, "sine", 0.05);
        break;
      case "retro-blip":
        scheduleTone(ctx, 587.33, 0, 0.06, "triangle", 0.08);
        scheduleTone(ctx, 880, 0.065, 0.08, "triangle", 0.08);
        scheduleTone(ctx, 1174.66, 0.14, 0.12, "triangle", 0.07);
        break;
      case "velvet-note":
        scheduleTone(ctx, 329.63, 0, 0.28, "sine", 0.08);
        scheduleTone(ctx, 493.88, 0.07, 0.28, "sine", 0.06);
        break;
      case "double-sparkle":
        scheduleTone(ctx, 783.99, 0, 0.11, "sine", 0.075);
        scheduleTone(ctx, 987.77, 0.09, 0.11, "sine", 0.075);
        scheduleTone(ctx, 1318.51, 0.18, 0.22, "sine", 0.08);
        break;
      case "chime-classic":
      default:
        scheduleTone(ctx, 880, 0, 0.15, "sine", 0.07);
        scheduleTone(ctx, 1174.66, 0.08, 0.22, "sine", 0.07);
        break;
    }
  } catch {
    // ignore WebAudio failures
  }
}

// ---------- Call Ringtones (Lofi, Drama OST & Viral Tracks) ----------
export interface CallRingtonePreset {
  id: string;
  name: string;
  drama: string;
  description: string;
  sourceUrl?: string;
}

export const CALL_RINGTONE_STORAGE_KEY = "sm_call_ringtone_id_v2";
export const CUSTOM_RINGTONE_DATA_KEY = "sm_custom_ringtone_audio_v1";
export const CUSTOM_RINGTONE_NAME_KEY = "sm_custom_ringtone_name_v1";
export const DEFAULT_CALL_RINGTONE_ID = "meri-zindagi-lofi";

export const CALL_RINGTONE_PRESETS: CallRingtonePreset[] = [
  {
    id: "meri-zindagi-lofi",
    name: "Meri Zindagi Hai Tu (Lofi)",
    drama: "Mobcup Lofi Mix",
    description: "Warm slowed lofi electric-piano & soft reverb ringtone",
    sourceUrl:
      "https://mobcup.fm/ringtone/meri-zindagi-hai-tu-20-lofi-m38AOsXE?utm_source=share&utm_medium=web&utm_name=list",
  },
  {
    id: "aisi-dillagi-lofi",
    name: "Aisi Dillagi Hai Tu (Slowed + Reverb)",
    drama: "Mobcup Lofi Reverb",
    description: "Deep atmospheric slowed+reverb dreamy chords & melody",
    sourceUrl:
      "https://mobcup.fm/ringtone/aisi-dillagi-hai-tu-lofi-slowed-reverb-3l96m61x?utm_source=share&utm_medium=web&utm_name=list",
  },
  {
    id: "kaisi-teri-khudgarzi",
    name: "Kaisi Teri Khudgarzi (OST Ringtone)",
    drama: "Kaisi Teri Khudgarzi",
    description: "Soulful Pakistani drama OST ringtone (YouTube Featured)",
    sourceUrl:
      "https://www.youtube.com/watch?v=kO_2W0jFCyM&pp=ygUda2Fpc2kgdGVyaSBraHVkZ2FyemkgcmluZ3RvbmU%3D",
  },
  {
    id: "viral-shorts-ringtone",
    name: "Viral Shorts Beat (Shorts Ringtone)",
    drama: "YouTube Shorts Track",
    description: "Crisp rhythmic viral synth & pluck ringtone",
    sourceUrl: "https://www.youtube.com/shorts/ibbl9YvXlcM",
  },
  {
    id: "tere-bin",
    name: "Tere Bin (Murtasim & Meerab OST)",
    drama: "Tere Bin",
    description: "Romantic dramatic flute & violin OST tune",
  },
  {
    id: "mere-paas-tum-ho",
    name: "Mere Paas Tum Ho (OST)",
    drama: "Mere Paas Tum Ho",
    description: "Classic emotional piano melody sequence",
  },
  {
    id: "parizaad",
    name: "Parizaad (Waqar Ehsin OST)",
    drama: "Parizaad",
    description: "Deep poetic soulful melody with warm chord resonance",
  },
  {
    id: "humsafar",
    name: "Humsafar (Quratulain Balouch OST)",
    drama: "Humsafar",
    description: "Timeless signature Pakistani romance OST tone",
  },
  {
    id: "classic-ring",
    name: "Modern Pulse Tone",
    drama: "Standard",
    description: "Crisp modern telephone ringing chime",
  },
];

export function getSavedCallRingtoneId(): string {
  try {
    const val = window.localStorage.getItem(CALL_RINGTONE_STORAGE_KEY);
    if (
      val &&
      (val === "custom-ringtone" || CALL_RINGTONE_PRESETS.some((s) => s.id === val))
    ) {
      return val;
    }
  } catch {
    // ignore
  }
  return DEFAULT_CALL_RINGTONE_ID;
}

export function setSavedCallRingtoneId(ringtoneId: string): void {
  try {
    window.localStorage.setItem(CALL_RINGTONE_STORAGE_KEY, ringtoneId);
  } catch {
    // ignore
  }
}

export function getSavedCustomRingtone(): { dataUrl: string | null; name: string | null } {
  try {
    return {
      dataUrl: window.localStorage.getItem(CUSTOM_RINGTONE_DATA_KEY),
      name: window.localStorage.getItem(CUSTOM_RINGTONE_NAME_KEY),
    };
  } catch {
    return { dataUrl: null, name: null };
  }
}

export function setSavedCustomRingtone(dataUrl: string | null, name: string | null): void {
  try {
    if (!dataUrl) {
      window.localStorage.removeItem(CUSTOM_RINGTONE_DATA_KEY);
      window.localStorage.removeItem(CUSTOM_RINGTONE_NAME_KEY);
    } else {
      window.localStorage.setItem(CUSTOM_RINGTONE_DATA_KEY, dataUrl);
      if (name) window.localStorage.setItem(CUSTOM_RINGTONE_NAME_KEY, name);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function stopActiveCustomRingtoneAudio(): void {
  if (activeCustomAudioEl) {
    try {
      activeCustomAudioEl.pause();
      activeCustomAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeCustomAudioEl = null;
  }
}

export function playCallRingtoneMelody(ringtoneId?: string): void {
  const chosen = ringtoneId || getSavedCallRingtoneId();
  stopActiveCustomRingtoneAudio();

  if (chosen === "custom-ringtone") {
    const custom = getSavedCustomRingtone();
    if (custom.dataUrl) {
      try {
        const audio = new Audio(custom.dataUrl);
        audio.volume = 0.85;
        activeCustomAudioEl = audio;
        void audio.play().catch(() => {
          // fallback to default lofi tone if autoplay blocked
          playCallRingtoneMelody(DEFAULT_CALL_RINGTONE_ID);
        });
        return;
      } catch {
        // fallback below
      }
    }
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (chosen) {
      case "meri-zindagi-lofi": {
        // Warm Lofi Rhodes + soft sub pad + echo tail
        scheduleTone(ctx, 220.0, 0.0, 1.35, "sine", 0.04, undefined, true); // A3 warm pad
        scheduleTone(ctx, 174.61, 1.4, 1.4, "sine", 0.04, undefined, true); // F3 pad
        const notes = [
          { f: 440.0, t: 0.0, d: 0.38 }, // A4
          { f: 493.88, t: 0.4, d: 0.34 }, // B4
          { f: 523.25, t: 0.76, d: 0.52 }, // C5
          { f: 493.88, t: 1.3, d: 0.34 }, // B4
          { f: 440.0, t: 1.66, d: 0.42 }, // A4
          { f: 392.0, t: 2.1, d: 0.65 }, // G4
        ];
        for (const n of notes) {
          scheduleTone(ctx, n.f, n.t, n.d, "triangle", 0.085, undefined, true);
          scheduleTone(ctx, n.f * 0.5, n.t + 0.01, n.d * 0.85, "sine", 0.04, undefined, false);
        }
        break;
      }
      case "aisi-dillagi-lofi": {
        // Slowed + Reverb lush emotional progression
        scheduleTone(ctx, 196.0, 0.0, 1.5, "sine", 0.045, undefined, true); // G3 pad
        scheduleTone(ctx, 146.83, 1.5, 1.4, "sine", 0.045, undefined, true); // D3 pad
        const notes = [
          { f: 392.0, t: 0.0, d: 0.48 }, // G4
          { f: 349.23, t: 0.5, d: 0.44 }, // F4
          { f: 329.63, t: 0.96, d: 0.48 }, // E4
          { f: 293.66, t: 1.46, d: 0.55 }, // D4
          { f: 329.63, t: 2.04, d: 0.42 }, // E4
          { f: 261.63, t: 2.48, d: 0.65 }, // C4
        ];
        for (const n of notes) {
          scheduleTone(ctx, n.f, n.t, n.d, "sine", 0.09, undefined, true);
          scheduleTone(ctx, n.f * 2.0, n.t + 0.03, n.d * 0.6, "triangle", 0.025, undefined, true);
        }
        break;
      }
      case "viral-shorts-ringtone": {
        // Punchy viral shorts rhythmic synth pluck
        const notes = [
          { f: 523.25, t: 0.0, d: 0.16 }, // C5
          { f: 659.25, t: 0.18, d: 0.16 }, // E5
          { f: 783.99, t: 0.36, d: 0.24 }, // G5
          { f: 659.25, t: 0.64, d: 0.16 }, // E5
          { f: 880.0, t: 0.84, d: 0.28 }, // A5
          { f: 783.99, t: 1.16, d: 0.32 }, // G5
          { f: 587.33, t: 1.54, d: 0.22 }, // D5
          { f: 659.25, t: 1.8, d: 0.36 }, // E5
        ];
        for (const n of notes) {
          scheduleTone(ctx, n.f, n.t, n.d, "triangle", 0.085, undefined, true);
          scheduleTone(ctx, n.f * 0.5, n.t, n.d * 0.9, "sine", 0.045);
        }
        break;
      }
      case "kaisi-teri-khudgarzi": {
        // "Kaisi Teri Khudgarzi" soulful melody phrase: D4, F4, G4, A4, G4, F4, E4, D4
        const notes = [
          { f: 293.66, t: 0.0, d: 0.28 },
          { f: 349.23, t: 0.3, d: 0.28 },
          { f: 392.0, t: 0.6, d: 0.34 },
          { f: 440.0, t: 0.96, d: 0.42 },
          { f: 392.0, t: 1.4, d: 0.28 },
          { f: 349.23, t: 1.7, d: 0.28 },
          { f: 329.63, t: 2.0, d: 0.3 },
          { f: 293.66, t: 2.32, d: 0.5 },
        ];
        for (const n of notes) {
          scheduleTone(ctx, n.f, n.t, n.d, "triangle", 0.09, undefined, true);
          scheduleTone(ctx, n.f * 2, n.t + 0.01, n.d * 0.7, "sine", 0.035);
        }
        break;
      }
      case "tere-bin": {
        const notes = [
          { f: 329.63, t: 0.0, d: 0.25 },
          { f: 392.0, t: 0.26, d: 0.25 },
          { f: 493.88, t: 0.52, d: 0.36 },
          { f: 440.0, t: 0.9, d: 0.36 },
          { f: 392.0, t: 1.28, d: 0.28 },
          { f: 329.63, t: 1.58, d: 0.45 },
          { f: 293.66, t: 2.05, d: 0.45 },
        ];
        for (const n of notes) {
          scheduleTone(ctx, n.f, n.t, n.d, "sine", 0.08);
          scheduleTone(ctx, n.f * 1.5, n.t + 0.02, n.d * 0.6, "sine", 0.03);
        }
        break;
      }
      case "mere-paas-tum-ho": {
        const notes = [
          { f: 440.0, t: 0.0, d: 0.32 },
          { f: 523.25, t: 0.34, d: 0.32 },
          { f: 587.33, t: 0.68, d: 0.45 },
          { f: 523.25, t: 1.15, d: 0.28 },
          { f: 440.0, t: 1.45, d: 0.32 },
          { f: 392.0, t: 1.8, d: 0.48 },
        ];
        for (const n of notes) {
          scheduleTone(ctx, n.f, n.t, n.d, "sine", 0.09);
          scheduleTone(ctx, n.f * 2, n.t, n.d * 0.5, "triangle", 0.03);
        }
        break;
      }
      case "parizaad": {
        const notes = [
          { f: 261.63, t: 0.0, d: 0.35 },
          { f: 329.63, t: 0.36, d: 0.32 },
          { f: 392.0, t: 0.7, d: 0.38 },
          { f: 349.23, t: 1.1, d: 0.32 },
          { f: 329.63, t: 1.44, d: 0.32 },
          { f: 293.66, t: 1.78, d: 0.5 },
        ];
        for (const n of notes) {
          scheduleTone(ctx, n.f, n.t, n.d, "triangle", 0.08);
          scheduleTone(ctx, n.f * 2, n.t + 0.01, n.d * 0.5, "sine", 0.03);
        }
        break;
      }
      case "humsafar": {
        const notes = [
          { f: 392.0, t: 0.0, d: 0.28 },
          { f: 440.0, t: 0.3, d: 0.28 },
          { f: 523.25, t: 0.6, d: 0.42 },
          { f: 493.88, t: 1.04, d: 0.32 },
          { f: 440.0, t: 1.38, d: 0.32 },
          { f: 392.0, t: 1.72, d: 0.48 },
        ];
        for (const n of notes) {
          scheduleTone(ctx, n.f, n.t, n.d, "sine", 0.08);
          scheduleTone(ctx, n.f * 1.5, n.t + 0.01, n.d * 0.5, "triangle", 0.035);
        }
        break;
      }
      case "classic-ring":
      default: {
        scheduleTone(ctx, 440, 0.0, 0.4, "sine", 0.08);
        scheduleTone(ctx, 480, 0.0, 0.4, "sine", 0.08);
        scheduleTone(ctx, 440, 0.6, 0.4, "sine", 0.08);
        scheduleTone(ctx, 480, 0.6, 0.4, "sine", 0.08);
        break;
      }
    }
  } catch {
    // ignore
  }
}

export function startCallRingtoneLoop(ringtoneId?: string): () => void {
  const chosen = ringtoneId || getSavedCallRingtoneId();
  let stopped = false;
  let timer: number | null = null;

  playCallRingtoneMelody(chosen);

  timer = window.setInterval(() => {
    if (stopped) return;
    playCallRingtoneMelody(chosen);
  }, 3300);

  return () => {
    stopped = true;
    stopActiveCustomRingtoneAudio();
    if (timer) window.clearInterval(timer);
  };
}
