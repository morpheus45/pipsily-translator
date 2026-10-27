import type { LanguageTagType } from "expo-mlkit-translation";

/**
 * Catalogue des langues.
 *
 * Trois systèmes de codes cohabitent et ne se recouvrent pas :
 *  - `mlkit` : ISO 639-1 court, attendu par ML Kit pour la traduction  ("no", "tl", "he")
 *  - `stt`   : locale BCP-47, attendue par le moteur de reconnaissance ("nb-NO", "fil-PH")
 *  - `tts`   : locale BCP-47, attendue par la synthèse vocale
 *
 * Les 59 langues ci-dessous sont exactement celles que ML Kit sait traduire
 * hors ligne. Toutes ne sont pas forcément reconnaissables à la voix sur un
 * appareil donné : `listRecognizableLanguages()` filtre à l'exécution.
 */

export type Language = {
  /** Code ML Kit (traduction). L'union du module garantit la validité. */
  mlkit: LanguageTagType;
  /** Locale de reconnaissance vocale */
  stt: string;
  /** Locale de synthèse vocale */
  tts: string;
  /** Nom en français */
  label: string;
  /** Nom dans la langue elle-même, affiché à l'interlocuteur */
  native: string;
  flag: string;
  /** Épinglée en haut du sélecteur */
  common?: boolean;
  /** Écriture de droite à gauche */
  rtl?: boolean;
};

export const LANGUAGES: Language[] = [
  { mlkit: "fr", stt: "fr-FR", tts: "fr-FR", label: "Français", native: "Français", flag: "🇫🇷", common: true },
  { mlkit: "en", stt: "en-US", tts: "en-US", label: "Anglais", native: "English", flag: "🇬🇧", common: true },
  { mlkit: "es", stt: "es-ES", tts: "es-ES", label: "Espagnol", native: "Español", flag: "🇪🇸", common: true },
  { mlkit: "de", stt: "de-DE", tts: "de-DE", label: "Allemand", native: "Deutsch", flag: "🇩🇪", common: true },
  { mlkit: "it", stt: "it-IT", tts: "it-IT", label: "Italien", native: "Italiano", flag: "🇮🇹", common: true },
  { mlkit: "pt", stt: "pt-BR", tts: "pt-BR", label: "Portugais", native: "Português", flag: "🇵🇹", common: true },
  { mlkit: "ar", stt: "ar-SA", tts: "ar-SA", label: "Arabe", native: "العربية", flag: "🇸🇦", common: true, rtl: true },
  { mlkit: "zh", stt: "zh-CN", tts: "zh-CN", label: "Chinois (mandarin)", native: "中文", flag: "🇨🇳", common: true },
  { mlkit: "ru", stt: "ru-RU", tts: "ru-RU", label: "Russe", native: "Русский", flag: "🇷🇺", common: true },
  { mlkit: "ja", stt: "ja-JP", tts: "ja-JP", label: "Japonais", native: "日本語", flag: "🇯🇵", common: true },

  { mlkit: "af", stt: "af-ZA", tts: "af-ZA", label: "Afrikaans", native: "Afrikaans", flag: "🇿🇦" },
  { mlkit: "sq", stt: "sq-AL", tts: "sq-AL", label: "Albanais", native: "Shqip", flag: "🇦🇱" },
  { mlkit: "be", stt: "be-BY", tts: "be-BY", label: "Biélorusse", native: "Беларуская", flag: "🇧🇾" },
  { mlkit: "bn", stt: "bn-BD", tts: "bn-BD", label: "Bengali", native: "বাংলা", flag: "🇧🇩" },
  { mlkit: "bg", stt: "bg-BG", tts: "bg-BG", label: "Bulgare", native: "Български", flag: "🇧🇬" },
  { mlkit: "ca", stt: "ca-ES", tts: "ca-ES", label: "Catalan", native: "Català", flag: "🏴" },
  { mlkit: "ko", stt: "ko-KR", tts: "ko-KR", label: "Coréen", native: "한국어", flag: "🇰🇷" },
  { mlkit: "ht", stt: "ht-HT", tts: "ht-HT", label: "Créole haïtien", native: "Kreyòl", flag: "🇭🇹" },
  { mlkit: "hr", stt: "hr-HR", tts: "hr-HR", label: "Croate", native: "Hrvatski", flag: "🇭🇷" },
  { mlkit: "da", stt: "da-DK", tts: "da-DK", label: "Danois", native: "Dansk", flag: "🇩🇰" },
  { mlkit: "eo", stt: "eo", tts: "eo", label: "Espéranto", native: "Esperanto", flag: "🏳️" },
  { mlkit: "et", stt: "et-EE", tts: "et-EE", label: "Estonien", native: "Eesti", flag: "🇪🇪" },
  { mlkit: "fi", stt: "fi-FI", tts: "fi-FI", label: "Finnois", native: "Suomi", flag: "🇫🇮" },
  { mlkit: "gl", stt: "gl-ES", tts: "gl-ES", label: "Galicien", native: "Galego", flag: "🏴" },
  { mlkit: "cy", stt: "cy-GB", tts: "cy-GB", label: "Gallois", native: "Cymraeg", flag: "🏴" },
  { mlkit: "ka", stt: "ka-GE", tts: "ka-GE", label: "Géorgien", native: "ქართული", flag: "🇬🇪" },
  { mlkit: "el", stt: "el-GR", tts: "el-GR", label: "Grec", native: "Ελληνικά", flag: "🇬🇷" },
  { mlkit: "gu", stt: "gu-IN", tts: "gu-IN", label: "Gujarati", native: "ગુજરાતી", flag: "🇮🇳" },
  { mlkit: "he", stt: "he-IL", tts: "he-IL", label: "Hébreu", native: "עברית", flag: "🇮🇱", rtl: true },
  { mlkit: "hi", stt: "hi-IN", tts: "hi-IN", label: "Hindi", native: "हिन्दी", flag: "🇮🇳" },
  { mlkit: "hu", stt: "hu-HU", tts: "hu-HU", label: "Hongrois", native: "Magyar", flag: "🇭🇺" },
  { mlkit: "id", stt: "id-ID", tts: "id-ID", label: "Indonésien", native: "Indonesia", flag: "🇮🇩" },
  { mlkit: "ga", stt: "ga-IE", tts: "ga-IE", label: "Irlandais", native: "Gaeilge", flag: "🇮🇪" },
  { mlkit: "is", stt: "is-IS", tts: "is-IS", label: "Islandais", native: "Íslenska", flag: "🇮🇸" },
  { mlkit: "kn", stt: "kn-IN", tts: "kn-IN", label: "Kannada", native: "ಕನ್ನಡ", flag: "🇮🇳" },
  { mlkit: "lv", stt: "lv-LV", tts: "lv-LV", label: "Letton", native: "Latviešu", flag: "🇱🇻" },
  { mlkit: "lt", stt: "lt-LT", tts: "lt-LT", label: "Lituanien", native: "Lietuvių", flag: "🇱🇹" },
  { mlkit: "mk", stt: "mk-MK", tts: "mk-MK", label: "Macédonien", native: "Македонски", flag: "🇲🇰" },
  { mlkit: "ms", stt: "ms-MY", tts: "ms-MY", label: "Malais", native: "Melayu", flag: "🇲🇾" },
  { mlkit: "mt", stt: "mt-MT", tts: "mt-MT", label: "Maltais", native: "Malti", flag: "🇲🇹" },
  { mlkit: "mr", stt: "mr-IN", tts: "mr-IN", label: "Marathi", native: "मराठी", flag: "🇮🇳" },
  { mlkit: "nl", stt: "nl-NL", tts: "nl-NL", label: "Néerlandais", native: "Nederlands", flag: "🇳🇱" },
  // ML Kit attend "no" ; les moteurs voix attendent "nb-NO" (bokmål).
  { mlkit: "no", stt: "nb-NO", tts: "nb-NO", label: "Norvégien", native: "Norsk", flag: "🇳🇴" },
  { mlkit: "fa", stt: "fa-IR", tts: "fa-IR", label: "Persan", native: "فارسی", flag: "🇮🇷", rtl: true },
  { mlkit: "pl", stt: "pl-PL", tts: "pl-PL", label: "Polonais", native: "Polski", flag: "🇵🇱" },
  { mlkit: "ro", stt: "ro-RO", tts: "ro-RO", label: "Roumain", native: "Română", flag: "🇷🇴" },
  { mlkit: "sk", stt: "sk-SK", tts: "sk-SK", label: "Slovaque", native: "Slovenčina", flag: "🇸🇰" },
  { mlkit: "sl", stt: "sl-SI", tts: "sl-SI", label: "Slovène", native: "Slovenščina", flag: "🇸🇮" },
  { mlkit: "sv", stt: "sv-SE", tts: "sv-SE", label: "Suédois", native: "Svenska", flag: "🇸🇪" },
  { mlkit: "sw", stt: "sw-KE", tts: "sw-KE", label: "Swahili", native: "Kiswahili", flag: "🇰🇪" },
  // ML Kit attend "tl" ; les moteurs voix attendent "fil-PH".
  { mlkit: "tl", stt: "fil-PH", tts: "fil-PH", label: "Tagalog", native: "Tagalog", flag: "🇵🇭" },
  { mlkit: "ta", stt: "ta-IN", tts: "ta-IN", label: "Tamoul", native: "தமிழ்", flag: "🇮🇳" },
  { mlkit: "cs", stt: "cs-CZ", tts: "cs-CZ", label: "Tchèque", native: "Čeština", flag: "🇨🇿" },
  { mlkit: "te", stt: "te-IN", tts: "te-IN", label: "Télougou", native: "తెలుగు", flag: "🇮🇳" },
  { mlkit: "th", stt: "th-TH", tts: "th-TH", label: "Thaï", native: "ไทย", flag: "🇹🇭" },
  { mlkit: "tr", stt: "tr-TR", tts: "tr-TR", label: "Turc", native: "Türkçe", flag: "🇹🇷" },
  { mlkit: "uk", stt: "uk-UA", tts: "uk-UA", label: "Ukrainien", native: "Українська", flag: "🇺🇦" },
  { mlkit: "ur", stt: "ur-PK", tts: "ur-PK", label: "Urdu", native: "اردو", flag: "🇵🇰", rtl: true },
  { mlkit: "vi", stt: "vi-VN", tts: "vi-VN", label: "Vietnamien", native: "Tiếng Việt", flag: "🇻🇳" },
];

const BY_MLKIT = new Map(LANGUAGES.map((l) => [l.mlkit, l]));

export function byCode(mlkit: LanguageTagType): Language {
  const found = BY_MLKIT.get(mlkit);
  if (!found) throw new Error(`Langue inconnue : ${mlkit}`);
  return found;
}

/** Langue par défaut de chaque côté de l'écran. */
export const DEFAULT_TOP = byCode("en");
export const DEFAULT_BOTTOM = byCode("fr");

/**
 * Les locales renvoyées par le système sont écrites de façon inconstante
 * ("fr_FR", "fr-FR", "fra"). On compare donc sur le préfixe de langue.
 */
export function matchesLocale(language: Language, systemLocale: string): boolean {
  const normalized = systemLocale.replace(/_/g, "-").toLowerCase();
  const prefix = language.stt.split("-")[0].toLowerCase();
  return normalized === language.stt.toLowerCase() || normalized.startsWith(`${prefix}-`) || normalized === prefix;
}
