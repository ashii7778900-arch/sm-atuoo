import React, { createContext, useContext, useEffect, useState } from "react";

export type AppLanguageCode =
  | "en"
  | "ur"
  | "roman_ur"
  | "hi"
  | "ar"
  | "tr"
  | "es"
  | "fr";

export interface AppLanguageOption {
  code: AppLanguageCode;
  name: string;
  nativeName: string;
  rtl?: boolean;
}

export const APP_LANGUAGES: AppLanguageOption[] = [
  { code: "en", name: "English", nativeName: "English" },
  { code: "ur", name: "Urdu", nativeName: "اردو", rtl: true },
  { code: "roman_ur", name: "Roman Urdu", nativeName: "Roman Urdu" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी" },
  { code: "ar", name: "Arabic", nativeName: "العربية", rtl: true },
  { code: "tr", name: "Turkish", nativeName: "Türkçe" },
  { code: "es", name: "Spanish", nativeName: "Español" },
  { code: "fr", name: "French", nativeName: "Français" },
];

const STORAGE_KEY = "sm_app_language_v1";

const TRANSLATIONS: Record<AppLanguageCode, Record<string, string>> = {
  en: {
    nav_chats: "Chats",
    nav_status: "Updates",
    nav_niches: "Niches",
    nav_media: "Studio",
    nav_contacts: "Explore",
    nav_admin: "Admin",
    nav_settings: "Settings",
    support: "Support",
    shareApp: "Share App",
    adminAi: "Admin AI",
    asadAi: "Asad AI",
    featuresQuickControls: "Features & Quick Controls",
    appLanguage: "App Language",
    appearanceMode: "Appearance / Theme Mode",
    light: "Light",
    dark: "Dark",
    theme: "Theme",
    chatThemePhoto: "Chat Theme Photo (Gallery)",
    dramaRingtones: "Pakistani Drama Call Ringtones",
    allFeatures: "All Features & Modules",
    lockApp: "Lock App",
    signOut: "Sign Out",
    updateReady: "New update ready",
    updateAndRestart: "Update & Restart App",
    settingsTitle: "Settings & Appearance",
    studioHeaderTitle: "One-Click Ready Videos, Characters & Gallery Photo Editor",
    autoVideoMaker: "Auto Video Maker",
    galleryPhotoEditor: "Gallery Photo Editor",
    posterMaker: "Poster & Photo Maker",
  },
  ur: {
    nav_chats: "چیٹس",
    nav_status: "اپ ڈیٹس",
    nav_niches: "نیشز",
    nav_media: "اسٹوڈیو",
    nav_contacts: "تلاش",
    nav_admin: "ایڈمن",
    nav_settings: "سیٹنگز",
    support: "مدد",
    shareApp: "شیئر ایپ",
    adminAi: "ایڈمن AI",
    asadAi: "اسد AI",
    featuresQuickControls: "فیچرز اور کوئیک کنٹرولز",
    appLanguage: "ایپ کی زبان",
    appearanceMode: "تھیم اور موڈ",
    light: "لائٹ",
    dark: "ڈارک",
    theme: "تھیم",
    chatThemePhoto: "چیٹ وال پیپر (گیلری)",
    dramaRingtones: "پاکستانی ڈرامہ کال رنگ ٹونز",
    allFeatures: "تمام فیچرز اور سیکشنز",
    lockApp: "ایپ لاک کریں",
    signOut: "لاگ آؤٹ",
    updateReady: "نئی اپ ڈیٹ تیار ہے",
    updateAndRestart: "اپ ڈیٹ اور ری اسٹارٹ",
    settingsTitle: "سیٹنگز اور تھیمز",
    studioHeaderTitle: "آٹو ویڈیو میکر، کہانی کے کریکٹرز اور گیلری فوٹو ایڈیٹر",
    autoVideoMaker: "آٹو ویڈیو میکر",
    galleryPhotoEditor: "گیلری فوٹو ایڈیٹر",
    posterMaker: "پوسٹر اور فوٹو میکر",
  },
  roman_ur: {
    nav_chats: "Chats",
    nav_status: "Updates",
    nav_niches: "Niches",
    nav_media: "Studio",
    nav_contacts: "Explore",
    nav_admin: "Admin",
    nav_settings: "Settings",
    support: "Madad",
    shareApp: "Share Karein",
    adminAi: "Admin AI",
    asadAi: "Asad AI",
    featuresQuickControls: "Features aur Quick Controls",
    appLanguage: "App Ki Zaban (Language)",
    appearanceMode: "Light / Dark Theme Mode",
    light: "Light",
    dark: "Dark",
    theme: "Theme",
    chatThemePhoto: "Chat Wallpaper (Gallery)",
    dramaRingtones: "Pakistani Drama Call Ringtones",
    allFeatures: "Tamam Features aur Modules",
    lockApp: "App Lock Karein",
    signOut: "Sign Out",
    updateReady: "Naya update tayyar hai",
    updateAndRestart: "Update & Restart Karein",
    settingsTitle: "Settings aur Appearance",
    studioHeaderTitle: "Auto Ready Videos, Story Characters aur Gallery Photo Editor",
    autoVideoMaker: "Auto Video Maker",
    galleryPhotoEditor: "Gallery Photo Editor",
    posterMaker: "Poster & Photo Maker",
  },
  hi: {
    nav_chats: "चैट्स",
    nav_status: "अपडेट्स",
    nav_niches: "निशेज़",
    nav_media: "स्टूडियो",
    nav_contacts: "खोजें",
    nav_admin: "एडमिन",
    nav_settings: "सेटिंग्स",
    support: "सहायता",
    shareApp: "शेयर ऐप",
    adminAi: "एडमिन AI",
    asadAi: "असद AI",
    featuresQuickControls: "फीचर्स और त्वरित नियंत्रण",
    appLanguage: "ऐप की भाषा",
    appearanceMode: "थीम और मोड",
    light: "लाइट",
    dark: "डार्क",
    theme: "थीम",
    chatThemePhoto: "चैट वॉलपेपर (गैलरी)",
    dramaRingtones: "कॉल रिंगटोन",
    allFeatures: "सभी फीचर्स और मॉड्यूल",
    lockApp: "ऐप लॉक करें",
    signOut: "साइन आउट",
    updateReady: "नया अपडेट तैयार है",
    updateAndRestart: "अपडेट और रीस्टार्ट",
    settingsTitle: "सेटिंग्स और थीम्स",
    studioHeaderTitle: "ऑटो रेडी वीडियो, स्टोरी कैरेक्टर्स और गैलरी फोटो एडिटर",
    autoVideoMaker: "ऑटो वीडियो मेकर",
    galleryPhotoEditor: "गैलरी फोटो एडिटर",
    posterMaker: "पोस्टर और फोटो मेकर",
  },
  ar: {
    nav_chats: "المحادثات",
    nav_status: "التحديثات",
    nav_niches: "المجالات",
    nav_media: "الاستوديو",
    nav_contacts: "استكشاف",
    nav_admin: "المسؤول",
    nav_settings: "الإعدادات",
    support: "الدعم",
    shareApp: "مشاركة التطبيق",
    adminAi: "ذكاء المسؤول",
    asadAi: "أسد AI",
    featuresQuickControls: "الميزات والتحكم السريع",
    appLanguage: "لغة التطبيق",
    appearanceMode: "المظهر والوضع",
    light: "فاتح",
    dark: "داكن",
    theme: "سمة",
    chatThemePhoto: "خلفية المحادثة",
    dramaRingtones: "نغمات المكالمات",
    allFeatures: "جميع الميزات",
    lockApp: "قفل التطبيق",
    signOut: "تسجيل الخروج",
    updateReady: "تحديث جديد جاهز",
    updateAndRestart: "تحديث وإعادة تشغيل",
    settingsTitle: "الإعدادات والمظهر",
    studioHeaderTitle: "صانع الفيديو التلقائي ومحرر الصور",
    autoVideoMaker: "صانع الفيديو التلقائي",
    galleryPhotoEditor: "محرر صور المعرض",
    posterMaker: "صانع الصور والملصقات",
  },
  tr: {
    nav_chats: "Sohbetler",
    nav_status: "Güncellemeler",
    nav_niches: "Nişler",
    nav_media: "Stüdyo",
    nav_contacts: "Keşfet",
    nav_admin: "Yönetici",
    nav_settings: "Ayarlar",
    support: "Destek",
    shareApp: "Paylaş",
    adminAi: "Yönetici AI",
    asadAi: "Asad AI",
    featuresQuickControls: "Özellikler ve Hızlı Kontrol",
    appLanguage: "Uygulama Dili",
    appearanceMode: "Görünüm Modu",
    light: "Açık",
    dark: "Koyu",
    theme: "Tema",
    chatThemePhoto: "Sohbet Duvar Kağıdı",
    dramaRingtones: "Arama Zil Sesleri",
    allFeatures: "Tüm Özellikler",
    lockApp: "Uygulamayı Kilitle",
    signOut: "Çıkış Yap",
    updateReady: "Yeni güncelleme hazır",
    updateAndRestart: "Güncelle ve Yeniden Başlat",
    settingsTitle: "Ayarlar ve Görünüm",
    studioHeaderTitle: "Otomatik Video Oluşturucu ve Fotoğraf Düzenleyici",
    autoVideoMaker: "Otomatik Video",
    galleryPhotoEditor: "Galeri Fotoğraf Düzenleyici",
    posterMaker: "Poster ve Fotoğraf",
  },
  es: {
    nav_chats: "Chats",
    nav_status: "Novedades",
    nav_niches: "Nichos",
    nav_media: "Estudio",
    nav_contacts: "Explorar",
    nav_admin: "Admin",
    nav_settings: "Ajustes",
    support: "Soporte",
    shareApp: "Compartir",
    adminAi: "Admin IA",
    asadAi: "Asad IA",
    featuresQuickControls: "Funciones y Controles",
    appLanguage: "Idioma de la App",
    appearanceMode: "Apariencia",
    light: "Claro",
    dark: "Oscuro",
    theme: "Tema",
    chatThemePhoto: "Fondo de Chat",
    dramaRingtones: "Tonos de Llamada",
    allFeatures: "Todas las Funciones",
    lockApp: "Bloquear App",
    signOut: "Cerrar Sesión",
    updateReady: "Nueva actualización lista",
    updateAndRestart: "Actualizar y Reiniciar",
    settingsTitle: "Ajustes y Apariencia",
    studioHeaderTitle: "Creador de Video Automático y Editor de Fotos",
    autoVideoMaker: "Creador de Video",
    galleryPhotoEditor: "Editor de Fotos",
    posterMaker: "Creador de Pósters",
  },
  fr: {
    nav_chats: "Chats",
    nav_status: "Mises à jour",
    nav_niches: "Niches",
    nav_media: "Studio",
    nav_contacts: "Explorer",
    nav_admin: "Admin",
    nav_settings: "Paramètres",
    support: "Support",
    shareApp: "Partager",
    adminAi: "Admin IA",
    asadAi: "Asad IA",
    featuresQuickControls: "Fonctions et Contrôles",
    appLanguage: "Langue de l'App",
    appearanceMode: "Thème et Mode",
    light: "Clair",
    dark: "Sombre",
    theme: "Thème",
    chatThemePhoto: "Fond de Discussion",
    dramaRingtones: "Sonneries d'Appel",
    allFeatures: "Toutes les Fonctions",
    lockApp: "Verrouiller",
    signOut: "Déconnexion",
    updateReady: "Nouvelle mise à jour prête",
    updateAndRestart: "Mettre à jour",
    settingsTitle: "Paramètres et Apparence",
    studioHeaderTitle: "Créateur Vidéo Auto et Éditeur Photo",
    autoVideoMaker: "Créateur Vidéo",
    galleryPhotoEditor: "Éditeur Photo",
    posterMaker: "Créateur d'Affiches",
  },
};

interface LanguageContextValue {
  language: AppLanguageCode;
  setLanguage: (lang: AppLanguageCode) => void;
  isRtl: boolean;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "en",
  setLanguage: () => {},
  isRtl: false,
  t: (key: string) => TRANSLATIONS.en[key] || key,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [language, setLanguageState] = useState<AppLanguageCode>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as AppLanguageCode | null;
      if (saved && Object.prototype.hasOwnProperty.call(TRANSLATIONS, saved)) {
        return saved;
      }
    } catch {
      // ignore
    }
    return "en";
  });

  const setLanguage = (lang: AppLanguageCode) => {
    setLanguageState(lang);
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  };

  const currentOpt = APP_LANGUAGES.find((l) => l.code === language);
  const isRtl = Boolean(currentOpt?.rtl);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = language === "roman_ur" ? "ur-Latn" : language;
    }
  }, [language]);

  const t = (key: string): string => {
    return TRANSLATIONS[language]?.[key] || TRANSLATIONS.en[key] || key;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, isRtl, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useAppLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
