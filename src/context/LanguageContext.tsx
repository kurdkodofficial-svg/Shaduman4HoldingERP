import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Language } from '../types/erp';
import { getTranslation } from '../i18n/translations';
import { getApiUrl } from '../utils/apiConfig';
import { detectTextLanguage, isTranslatableText } from '../utils/languageDetect';

export interface TrilingualResult {
  en: string;
  ku: string;
  ar: string;
  detectedLanguage: Language;
  failed?: boolean;
  error?: string;
}

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  userNativeLanguage: Language;
  setUserNativeLanguage: (lang: Language) => void;
  t: (key: string) => string;
  isRtl: boolean;
  autoTranslateEnabled: boolean;
  setAutoTranslateEnabled: (enabled: boolean) => void;
  isTranslating: boolean;
  translationError: string | null;
  clearTranslationError: () => void;
  isTranslationStudioOpen: boolean;
  setIsTranslationStudioOpen: (open: boolean) => void;
  translateText: (text: string, targetLang?: Language, sourceLang?: Language, context?: string) => Promise<string>;
  translateToAllLanguages: (text: string, sourceLang?: Language, context?: string) => Promise<TrilingualResult>;
  translateBatch: (texts: string[], targetLang?: Language, sourceLang?: Language, context?: string) => Promise<string[]>;
  isTranslationCached: (text: string, targetLang?: Language, sourceLang?: Language) => boolean;
  getTranslationCooldownRemainingMs: () => number;
  translateCache: Record<string, string>;
  cacheCount: number;
  clearTranslationCache: () => void;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const SUPPORTED_LANGUAGES = new Set<Language>(['en', 'ku', 'ar']);

const LOCALIZED_SEO_META: Record<Language, { title: string; description: string; htmlLang: string; ogLocale: string }> = {
  en: {
    title: 'Shaduman4HoldingERP – Multi-Company Holding ERP Platform',
    description:
      'Manage multiple companies, projects, finance, procurement, HR, and real-time operations in English, Kurdish, and Arabic with Shaduman4HoldingERP.',
    htmlLang: 'en',
    ogLocale: 'en_US',
  },
  ku: {
    title: 'Shaduman4HoldingERP – سیستەمی ERP بۆ کۆمپانیا و هۆڵدینگ',
    description:
      'بەڕێوەبردنی چەندین کۆمپانیا، پڕۆژە، دارایی، کڕین، سەرچاوەی مرۆیی و نامەبەری ڕاستەوخۆ بە زمانەکانی کوردی، عەرەبی و ئینگلیزی.',
    htmlLang: 'ckb',
    ogLocale: 'ckb_IQ',
  },
  ar: {
    title: 'Shaduman4HoldingERP – نظام ERP متكامل للمجموعات القابضة',
    description:
      'إدارة عدة شركات ومشاريع ومالية ومشتريات وموارد بشرية ومراسلة فورية باللغات العربية والكردية والإنجليزية عبر منصة Shaduman4HoldingERP.',
    htmlLang: 'ar',
    ogLocale: 'ar_IQ',
  },
};

function normalizeBrowserLangTag(tag?: string | null): Language | null {
  if (!tag) return null;
  const normalized = tag.trim().toLowerCase();
  if (
    normalized === 'ku' ||
    normalized.startsWith('ku-') ||
    normalized === 'ckb' ||
    normalized.startsWith('ckb-') ||
    normalized === 'kmr' ||
    normalized.startsWith('kmr-') ||
    normalized === 'sdh' ||
    normalized.startsWith('sdh-')
  ) {
    return 'ku';
  }
  if (normalized === 'ar' || normalized.startsWith('ar-')) {
    return 'ar';
  }
  if (normalized === 'en' || normalized.startsWith('en-')) {
    return 'en';
  }
  return null;
}

function detectInitialLanguage(): Language {
  if (typeof window === 'undefined') return 'en';

  // 1. Explicit URL parameter (?lang=en|ku|ar) — ideal for shared & hreflang links
  try {
    const paramLang = new URLSearchParams(window.location.search).get('lang')?.toLowerCase() as Language | undefined;
    if (paramLang && SUPPORTED_LANGUAGES.has(paramLang)) {
      return paramLang;
    }
  } catch {}

  // 2. Saved manual user preference
  try {
    const saved = localStorage.getItem('sas4erp_lang') as Language | null;
    if (saved && SUPPORTED_LANGUAGES.has(saved)) {
      return saved;
    }
  } catch {}

  // 3. Browser preferred language list
  try {
    const browserTags = Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
    for (const tag of browserTags) {
      const matched = normalizeBrowserLangTag(tag);
      if (matched) return matched;
    }
  } catch {}

  // 4. Universal international fallback
  return 'en';
}

const TRANSLATION_CACHE_KEY = 'sas4erp_tr_cache_v1';
const AUTO_TRANSLATE_PREF_KEY = 'sas4erp_auto_translate_enabled';
const MAX_CACHE_ENTRIES = 600;

function readSavedCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(TRANSLATION_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
  } catch {}
  return {};
}

function persistCache(cache: Record<string, string>) {
  try {
    const entries = Object.entries(cache);
    const trimmed = entries.length > MAX_CACHE_ENTRIES
      ? Object.fromEntries(entries.slice(entries.length - MAX_CACHE_ENTRIES))
      : cache;
    localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(trimmed));
  } catch {}
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>(() => detectInitialLanguage());

  const [userNativeLanguage, setUserNativeLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('sas4erp_native_lang') as Language | null;
      if (saved && SUPPORTED_LANGUAGES.has(saved)) return saved;
    } catch {}
    return detectInitialLanguage();
  });

  const [autoTranslateEnabled, setAutoTranslateEnabledState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_TRANSLATE_PREF_KEY);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {}
    return true;
  });

  const [isTranslationStudioOpen, setIsTranslationStudioOpen] = useState<boolean>(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState<number>(0);

  const [translateCache, setTranslateCache] = useState<Record<string, string>>(() => readSavedCache());
  const cacheRef = useRef<Record<string, string>>(translateCache);
  const inflightRef = useRef<Map<string, Promise<string>>>(new Map());
  const rateLimitUntilRef = useRef<number>(0);

  useEffect(() => {
    cacheRef.current = translateCache;
  }, [translateCache]);

  const applyCooldown = useCallback((retryAfterMs?: unknown, fallbackMs = 60_000) => {
    const parsed =
      typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs)
        ? Math.min(Math.max(retryAfterMs, 5_000), 180_000)
        : fallbackMs;
    rateLimitUntilRef.current = Math.max(rateLimitUntilRef.current, Date.now() + parsed);
  }, []);

  const getTranslationCooldownRemainingMs = useCallback(() => {
    return Math.max(0, rateLimitUntilRef.current - Date.now());
  }, []);

  const isTranslationCached = useCallback(
    (text: string, targetLang: Language = language, sourceLang?: Language): boolean => {
      const trimmed = (text || '').trim();
      if (!trimmed || !isTranslatableText(trimmed)) return true;
      const detected = sourceLang || detectTextLanguage(trimmed);
      if (detected === targetLang) return true;
      const cacheKey = `${detected || 'auto'}|${targetLang}|${trimmed}`;
      const fallbackKey = `auto|${targetLang}|${trimmed}`;
      return Boolean(cacheRef.current[cacheKey] || cacheRef.current[fallbackKey]);
    },
    [language]
  );

  const commitCacheEntries = useCallback((updates: Record<string, string>) => {
    const keys = Object.keys(updates);
    if (keys.length === 0) return;
    setTranslateCache((prev) => {
      const next = { ...prev, ...updates };
      const entries = Object.entries(next);
      const bounded = entries.length > MAX_CACHE_ENTRIES
        ? Object.fromEntries(entries.slice(entries.length - MAX_CACHE_ENTRIES))
        : next;
      cacheRef.current = bounded;
      persistCache(bounded);
      return bounded;
    });
  }, []);

  const clearTranslationCache = useCallback(() => {
    cacheRef.current = {};
    setTranslateCache({});
    try {
      localStorage.removeItem(TRANSLATION_CACHE_KEY);
    } catch {}
  }, []);

  const clearTranslationError = useCallback(() => {
    setTranslationError(null);
  }, []);

  const setAutoTranslateEnabled = useCallback((enabled: boolean) => {
    setAutoTranslateEnabledState(enabled);
    try {
      localStorage.setItem(AUTO_TRANSLATE_PREF_KEY, String(enabled));
    } catch {}
  }, []);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('sas4erp_lang', lang);
    } catch {}
  };

  const setUserNativeLanguage = (lang: Language) => {
    setUserNativeLanguageState(lang);
    try {
      localStorage.setItem('sas4erp_native_lang', lang);
    } catch {}
  };

  const isRtl = language === 'ku' || language === 'ar';

  useEffect(() => {
    const meta = LOCALIZED_SEO_META[language] || LOCALIZED_SEO_META.en;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    document.documentElement.lang = meta.htmlLang;
    document.title = meta.title;

    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute('content', meta.description);

    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', meta.title);

    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', meta.description);

    const ogLocale = document.querySelector('meta[property="og:locale"]');
    if (ogLocale) ogLocale.setAttribute('content', meta.ogLocale);

    const twTitle = document.querySelector('meta[name="twitter:title"]');
    if (twTitle) twTitle.setAttribute('content', meta.title);

    const twDesc = document.querySelector('meta[name="twitter:description"]');
    if (twDesc) twDesc.setAttribute('content', meta.description);
  }, [language, isRtl]);

  const t = (key: string): string => {
    return getTranslation(key, language);
  };

  const translateText = useCallback(
    async (
      text: string,
      targetLang: Language = language,
      sourceLang?: Language,
      context?: string
    ): Promise<string> => {
      const trimmed = (text || '').trim();
      if (!trimmed || !isTranslatableText(trimmed)) return text;

      const effectiveSource = sourceLang || detectTextLanguage(trimmed) || undefined;
      if (effectiveSource === targetLang) return text;

      const cacheKey = `${effectiveSource || 'auto'}|${targetLang}|${trimmed}`;
      const fallbackKey = `auto|${targetLang}|${trimmed}`;
      const cached = cacheRef.current[cacheKey] || cacheRef.current[fallbackKey];
      if (cached) return cached;

      const inflight = inflightRef.current.get(cacheKey);
      if (inflight) return inflight;

      if (Date.now() < rateLimitUntilRef.current) {
        return text;
      }

      const promise = (async () => {
        setPendingCount((c) => c + 1);
        try {
          const response = await fetch(getApiUrl('/api/gemini/translate'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: trimmed,
              fromLang: effectiveSource,
              toLang: targetLang,
              context,
            }),
          });

          const contentType = response.headers.get('content-type') || '';
          const data = contentType.includes('application/json') ? await response.json() : {};

          if (!response.ok) {
            if (response.status === 429 || data?.code === 'RATE_LIMITED') {
              applyCooldown(data?.retryAfterMs, 60_000);
            }
            const msg = typeof data?.error === 'string' ? data.error : `Translation failed (${response.status})`;
            setTranslationError(msg);
            return text;
          }

          const translated = typeof data?.translatedText === 'string' ? data.translatedText.trim() : '';
          if (translated) {
            setTranslationError(null);
            commitCacheEntries({
              [cacheKey]: translated,
              [fallbackKey]: translated,
            });
            return translated;
          }
          return text;
        } catch (err) {
          setTranslationError(err instanceof Error ? err.message : 'Network error during translation.');
          return text;
        } finally {
          setPendingCount((c) => Math.max(0, c - 1));
          inflightRef.current.delete(cacheKey);
        }
      })();

      inflightRef.current.set(cacheKey, promise);
      return promise;
    },
    [language, commitCacheEntries, applyCooldown]
  );

  const translateToAllLanguages = useCallback(
    async (text: string, sourceLang?: Language, context?: string): Promise<TrilingualResult> => {
      const trimmed = (text || '').trim();
      const detected = sourceLang || detectTextLanguage(trimmed) || 'en';
      if (!trimmed || !isTranslatableText(trimmed)) {
        return { en: text, ku: text, ar: text, detectedLanguage: detected };
      }

      const cachedEn = detected === 'en' ? trimmed : cacheRef.current[`${detected}|en|${trimmed}`] || cacheRef.current[`auto|en|${trimmed}`];
      const cachedKu = detected === 'ku' ? trimmed : cacheRef.current[`${detected}|ku|${trimmed}`] || cacheRef.current[`auto|ku|${trimmed}`];
      const cachedAr = detected === 'ar' ? trimmed : cacheRef.current[`${detected}|ar|${trimmed}`] || cacheRef.current[`auto|ar|${trimmed}`];

      if (cachedEn && cachedKu && cachedAr) {
        return { en: cachedEn, ku: cachedKu, ar: cachedAr, detectedLanguage: detected };
      }

      if (Date.now() < rateLimitUntilRef.current) {
        const msg = 'Translation rate limit reached. Automatically resuming shortly.';
        setTranslationError(msg);
        return { en: text, ku: text, ar: text, detectedLanguage: detected, failed: true, error: msg };
      }

      setPendingCount((c) => c + 1);
      try {
        const response = await fetch(getApiUrl('/api/gemini/translate'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: trimmed,
            fromLang: detected,
            toLang: language,
            includeAll: true,
            context,
          }),
        });
        const contentType = response.headers.get('content-type') || '';
        const data = contentType.includes('application/json') ? await response.json() : {};

        if (!response.ok) {
          if (response.status === 429 || data?.code === 'RATE_LIMITED') {
            applyCooldown(data?.retryAfterMs, 60_000);
          }
          const msg = typeof data?.error === 'string' ? data.error : `Translation failed (${response.status})`;
          setTranslationError(msg);
          return { en: text, ku: text, ar: text, detectedLanguage: detected, failed: true, error: msg };
        }

        const detLang: Language =
          data?.detectedLanguage === 'ku' || data?.detectedLanguage === 'ar' || data?.detectedLanguage === 'en'
            ? data.detectedLanguage
            : detected;
        const tr = data?.translations || {};
        const result: TrilingualResult = {
          en: (typeof tr.en === 'string' && tr.en.trim()) ? tr.en.trim() : text,
          ku: (typeof tr.ku === 'string' && tr.ku.trim()) ? tr.ku.trim() : text,
          ar: (typeof tr.ar === 'string' && tr.ar.trim()) ? tr.ar.trim() : text,
          detectedLanguage: detLang,
        };

        setTranslationError(null);
        commitCacheEntries({
          [`${detLang}|en|${trimmed}`]: result.en,
          [`${detLang}|ku|${trimmed}`]: result.ku,
          [`${detLang}|ar|${trimmed}`]: result.ar,
          [`auto|en|${trimmed}`]: result.en,
          [`auto|ku|${trimmed}`]: result.ku,
          [`auto|ar|${trimmed}`]: result.ar,
        });
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error during translation.';
        setTranslationError(msg);
        return { en: text, ku: text, ar: text, detectedLanguage: detected, failed: true, error: msg };
      } finally {
        setPendingCount((c) => Math.max(0, c - 1));
      }
    },
    [language, commitCacheEntries, applyCooldown]
  );

  const translateBatch = useCallback(
    async (
      texts: string[],
      targetLang: Language = language,
      sourceLang?: Language,
      context?: string
    ): Promise<string[]> => {
      if (!Array.isArray(texts) || texts.length === 0) return [];

      const results = new Array<string>(texts.length);
      const uniqueMissingTexts: string[] = [];
      const missingTextIndices = new Map<string, number[]>();

      for (let i = 0; i < texts.length; i++) {
        const raw = texts[i] || '';
        const trimmed = raw.trim();
        if (!trimmed || !isTranslatableText(trimmed)) {
          results[i] = raw;
          continue;
        }
        const detected = sourceLang || detectTextLanguage(trimmed);
        if (detected === targetLang) {
          results[i] = raw;
          continue;
        }
        const cacheKey = `${detected || 'auto'}|${targetLang}|${trimmed}`;
        const fallbackKey = `auto|${targetLang}|${trimmed}`;
        const cached = cacheRef.current[cacheKey] || cacheRef.current[fallbackKey];
        if (cached) {
          results[i] = cached;
        } else {
          results[i] = raw;
          const existingIndices = missingTextIndices.get(trimmed);
          if (existingIndices) {
            existingIndices.push(i);
          } else {
            missingTextIndices.set(trimmed, [i]);
            uniqueMissingTexts.push(trimmed);
          }
        }
      }

      if (uniqueMissingTexts.length === 0) return results;

      if (Date.now() < rateLimitUntilRef.current) {
        return results;
      }

      setPendingCount((c) => c + 1);
      try {
        const response = await fetch(getApiUrl('/api/gemini/translate-batch'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            texts: uniqueMissingTexts,
            fromLang: sourceLang,
            toLang: targetLang,
            context,
          }),
        });
        const contentType = response.headers.get('content-type') || '';
        const data = contentType.includes('application/json') ? await response.json() : {};

        if (!response.ok) {
          if (response.status === 429 || data?.code === 'RATE_LIMITED') {
            applyCooldown(data?.retryAfterMs, 60_000);
          }
          const msg = typeof data?.error === 'string' ? data.error : `Batch translation failed (${response.status})`;
          setTranslationError(msg);
          return results;
        }

        const translatedArr: string[] = Array.isArray(data?.translations) ? data.translations : [];
        const updates: Record<string, string> = {};

        for (let k = 0; k < uniqueMissingTexts.length; k++) {
          const src = uniqueMissingTexts[k];
          const out = typeof translatedArr[k] === 'string' && translatedArr[k].trim()
            ? translatedArr[k].trim()
            : src;
          const indices = missingTextIndices.get(src) || [];
          for (const origIdx of indices) {
            results[origIdx] = out;
          }
          const detected = sourceLang || detectTextLanguage(src);
          updates[`${detected || 'auto'}|${targetLang}|${src}`] = out;
          updates[`auto|${targetLang}|${src}`] = out;
        }

        setTranslationError(null);
        commitCacheEntries(updates);
        return results;
      } catch (err) {
        setTranslationError(err instanceof Error ? err.message : 'Network error during batch translation.');
        return results;
      } finally {
        setPendingCount((c) => Math.max(0, c - 1));
      }
    },
    [language, commitCacheEntries, applyCooldown]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        userNativeLanguage,
        setUserNativeLanguage,
        t,
        isRtl,
        autoTranslateEnabled,
        setAutoTranslateEnabled,
        isTranslating: pendingCount > 0,
        translationError,
        clearTranslationError,
        isTranslationStudioOpen,
        setIsTranslationStudioOpen,
        translateText,
        translateToAllLanguages,
        translateBatch,
        isTranslationCached,
        getTranslationCooldownRemainingMs,
        translateCache,
        cacheCount: Object.keys(translateCache).length,
        clearTranslationCache,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
