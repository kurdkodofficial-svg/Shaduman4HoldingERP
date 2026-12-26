import type { Language } from '../types/erp';

// Characters unique to Central Kurdish (Sorani) in Arabic script
const KURDISH_DISTINCT_REGEX = /[ڵۆێڕەڤگچپژ]/;
// Arabic/Kurdish script characters
const ARABIC_SCRIPT_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g;
// Basic Latin letters
const LATIN_LETTER_REGEX = /[A-Za-z]/g;
// Arabic-only common markers (diacritics, teh marbuta, alif maqsura, hamza forms rare in Sorani)
const ARABIC_DISTINCT_REGEX = /[ةىثذضظطصءؤإأك]/;

// Words that reliably distinguish Sorani Kurdish from Arabic even without unique letters
const KURDISH_STOPWORDS = /(^|\s)(بۆ|لە|بە|کە|ئەم|ئەو|هەموو|نییە|هەیە|دەبێت|نە|تکایە|بەڕێوەبەر|کۆمپانیا|پڕۆژە|هۆڵدینگ|کڕین|دارایی|سیستەم|بەش|ئێستا|سڵاو)(\s|$)/;

/**
 * Detects whether a given piece of text is predominantly English ('en'),
 * Central Kurdish Sorani ('ku'), or Arabic ('ar').
 * Returns null if the text contains no meaningful letters (numbers, URLs, symbols).
 */
export function detectTextLanguage(text: string): Language | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (trimmed.length < 2) return null;

  const arabicMatches = trimmed.match(ARABIC_SCRIPT_REGEX) || [];
  const latinMatches = trimmed.match(LATIN_LETTER_REGEX) || [];

  const arabicCount = arabicMatches.length;
  const latinCount = latinMatches.length;

  if (arabicCount === 0 && latinCount === 0) return null;

  // Predominantly Latin script -> English
  if (latinCount > 0 && arabicCount === 0) return 'en';
  if (latinCount > arabicCount * 1.5) return 'en';

  // Arabic script -> distinguish Kurdish Sorani vs Modern Standard Arabic
  if (KURDISH_DISTINCT_REGEX.test(trimmed) || KURDISH_STOPWORDS.test(trimmed)) {
    return 'ku';
  }
  if (ARABIC_DISTINCT_REGEX.test(trimmed)) {
    return 'ar';
  }

  // Fallback for Arabic script text with no distinguishing glyphs
  return arabicCount > 0 ? 'ar' : 'en';
}

/**
 * Returns true if the text is a meaningful human phrase worth translating
 * (skips numbers, currencies, codes, emails, URLs, paths, emojis).
 */
export function isTranslatableText(raw: string): boolean {
  if (!raw) return false;
  const text = raw.trim();
  if (text.length < 2 || text.length > 1500) return false;

  // Skip pure numbers, currency strings, punctuation, timestamps
  if (/^[\d\s.,:%$€£+\-*/()[\]{}|<>@#!?&=_~`"'\\]+$/.test(text)) return false;

  // Skip emails, URLs, file paths, CSS/token-like identifiers
  if (/^(https?:\/\/|www\.|mailto:|tel:)/i.test(text)) return false;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return false;
  if (/^[A-Z0-9_-]{3,}$/.test(text)) return false; // e.g. PO-2026-001, USD, IQD, Shaduman4Erp
  if (/^\/[a-z0-9/_-]+$/i.test(text)) return false;

  // Skip exact brand/model names
  if (/^(Shaduman4Erp|Shaduman4Erp|ShadCore ERP|Kelegram|Supabase|Cloudflare|PDF|CSV|ZIP|JSON|SQL|AI|ERP|HR|IT|HSE|PO|GM|CEO|VIP)$/i.test(text)) {
    return false;
  }

  // Must contain at least 2 letters (Latin or Arabic/Kurdish)
  const letters = text.match(/[A-Za-z\u0600-\u06FF]/g) || [];
  return letters.length >= 2;
}

/**
 * Checks whether a piece of text likely contains a script/language that does
 * not match the user's selected UI language (worth sending to auto-translation).
 */
export function needsTranslationForLanguage(text: string, targetLang: Language): boolean {
  if (!isTranslatableText(text)) return false;
  const detected = detectTextLanguage(text);
  if (!detected) return false;
  return detected !== targetLang;
}

export function getLanguageDisplayName(lang: Language, uiLang: Language = 'en'): string {
  if (uiLang === 'ku') {
    if (lang === 'en') return 'ئینگلیزی';
    if (lang === 'ku') return 'کوردی (سۆرانی)';
    return 'عەرەبی';
  }
  if (uiLang === 'ar') {
    if (lang === 'en') return 'الإنجليزية';
    if (lang === 'ku') return 'الكردية (سوراني)';
    return 'العربية';
  }
  if (lang === 'en') return 'English';
  if (lang === 'ku') return 'Kurdish (Sorani)';
  return 'Arabic';
}
