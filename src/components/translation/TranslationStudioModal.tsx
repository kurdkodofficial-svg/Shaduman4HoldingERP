import React, { useState } from 'react';
import {
  Languages,
  X,
  ArrowLeftRight,
  Copy,
  Check,
  Loader2,
  Trash2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import { useLanguage, TrilingualResult } from '../../context/LanguageContext';
import { Language } from '../../types/erp';
import { getUIText } from '../../utils/langHelper';
import { getLanguageDisplayName } from '../../utils/languageDetect';

export const TranslationStudioModal: React.FC = () => {
  const {
    language,
    isRtl,
    autoTranslateEnabled,
    setAutoTranslateEnabled,
    isTranslationStudioOpen,
    setIsTranslationStudioOpen,
    translateToAllLanguages,
    translationError,
    clearTranslationError,
    cacheCount,
    clearTranslationCache,
  } = useLanguage();

  const [sourceText, setSourceText] = useState('');
  const [sourceHint, setSourceHint] = useState<'auto' | Language>('auto');
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<TrilingualResult | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<Language | null>(null);

  if (!isTranslationStudioOpen) return null;

  const handleTranslate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = sourceText.trim();
    if (!trimmed) return;
    setIsRunning(true);
    setLocalError(null);
    clearTranslationError();

    const res = await translateToAllLanguages(
      trimmed,
      sourceHint === 'auto' ? undefined : sourceHint,
      'Executive holding ERP collaboration, procurement, finance, HR, and operational messages'
    );
    setIsRunning(false);
    if (res.failed) {
      setLocalError(res.error || 'Translation request failed.');
      return;
    }
    setResult(res);
  };

  const handleCopy = (lang: Language, text: string) => {
    try {
      navigator.clipboard?.writeText(text);
      setCopiedKey(lang);
      setTimeout(() => setCopiedKey((prev) => (prev === lang ? null : prev)), 1800);
    } catch {}
  };

  const cards: { code: Language; label: string; dir: 'ltr' | 'rtl'; badge: string }[] = [
    {
      code: 'en',
      label: getUIText(language, { en: 'English (Primary)', ku: 'ئینگلیزی (سەرەکی)', ar: 'الإنجليزية (الأساسية)' }),
      dir: 'ltr',
      badge: 'EN',
    },
    {
      code: 'ku',
      label: getUIText(language, { en: 'Kurdish (Sorani)', ku: 'کوردی (سۆرانی)', ar: 'الكردية (سوراني)' }),
      dir: 'rtl',
      badge: 'KU',
    },
    {
      code: 'ar',
      label: getUIText(language, { en: 'Arabic (MSA)', ku: 'عەرەبی', ar: 'العربية' }),
      dir: 'rtl',
      badge: 'AR',
    },
  ];

  const activeError = localError || translationError;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      onClick={() => setIsTranslationStudioOpen(false)}
      data-no-translate="true"
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Languages className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                {getUIText(language, {
                  en: 'Smart Multi-Language Translation Engine',
                  ku: 'مۆتۆڕی زیرەکی وەرگێڕانی فرەزمان',
                  ar: 'محرك الترجمة الذكي متعدد اللغات',
                })}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {getUIText(language, {
                  en: 'Real-time collaboration across English (primary), Kurdish, and Arabic',
                  ku: 'هاوکاری ڕاستەوخۆ بە زمانەکانی ئینگلیزی (سەرەکی)، کوردی و عەرەبی',
                  ar: 'تعاون فوري عبر الإنجليزية (الأساسية) والكردية والعربية',
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsTranslationStudioOpen(false)}
            className="w-8 h-8 rounded-lg hover:bg-slate-200/70 text-slate-500 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Live Auto-Translate Switch */}
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {getUIText(language, {
                    en: 'Automatic Real-Time Interface & Message Translation',
                    ku: 'وەرگێڕانی ئۆتۆماتیکی ڕووکار و پەیامەکان',
                    ar: 'الترجمة التلقائية الفورية للواجهة والرسائل',
                  })}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {getUIText(language, {
                  en: 'Automatically translates mismatched UI text, Kelegram messages, and team inputs into your active language.',
                  ku: 'هەموو نووسینی جیاواز لە ڕووکار، نامەکانی کەڵەگرام و زانیارییەکان ڕاستەوخۆ وەردەگێڕێتە سەر زمانەکەت.',
                  ar: 'يترجم تلقائياً النصوص والرسائل ومدخلات الفريق إلى لغتك النشطة في الوقت الفعلي.',
                })}
              </p>
            </div>
            <button
              type="button"
              id="toggle-auto-translate-btn"
              onClick={() => setAutoTranslateEnabled(!autoTranslateEnabled)}
              className={`relative w-12 h-6 rounded-full transition cursor-pointer shrink-0 ${
                autoTranslateEnabled ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
              aria-pressed={autoTranslateEnabled}
            >
              <span
                className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
                  autoTranslateEnabled ? 'start-6' : 'start-0.5'
                }`}
              />
            </button>
          </div>

          {activeError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1">{activeError}</span>
            </div>
          )}

          {/* 3-Way Instant Translator */}
          <form onSubmit={handleTranslate} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                {getUIText(language, {
                  en: 'Instant 3-Way Translator (Type in any language)',
                  ku: 'وەرگێڕی خێرای سێ زمان (بە هەر زمانێک بنووسە)',
                  ar: 'المترجم الفوري الثلاثي (اكتب بأي لغة)',
                })}
              </label>
              <div className="flex items-center gap-1.5 text-[11px]">
                <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400" />
                {(['auto', 'en', 'ku', 'ar'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSourceHint(opt)}
                    className={`px-2 py-1 rounded-lg font-semibold transition cursor-pointer ${
                      sourceHint === opt
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {opt === 'auto'
                      ? getUIText(language, { en: 'Auto', ku: 'ئۆتۆ', ar: 'تلقائي' })
                      : opt.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={3}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder={getUIText(language, {
                en: 'Type a message, approval note, purchase request, or project update...',
                ku: 'پەیام، تێبینی پەسەندکردن، داواکاری کڕین یان نوێکاری پڕۆژە بنووسە...',
                ar: 'اكتب رسالة أو ملاحظة اعتماد أو طلب شراء أو تحديث مشروع...',
              })}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 resize-none"
            />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span>
                  {getUIText(language, {
                    en: `${cacheCount} cached phrases`,
                    ku: `${cacheCount} ڕستەی پاشەکەوتکراو`,
                    ar: `${cacheCount} عبارة مخزنة مؤقتاً`,
                  })}
                </span>
                {cacheCount > 0 && (
                  <button
                    type="button"
                    onClick={clearTranslationCache}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>
                      {getUIText(language, { en: 'Clear cache', ku: 'پاککردنەوە', ar: 'مسح الذاكرة' })}
                    </span>
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={isRunning || !sourceText.trim()}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer"
              >
                {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
                <span>
                  {getUIText(language, {
                    en: 'Translate to All 3 Languages',
                    ku: 'وەرگێڕان بۆ هەر ٣ زمانەکە',
                    ar: 'الترجمة إلى اللغات الثلاث',
                  })}
                </span>
              </button>
            </div>
          </form>

          {/* Trilingual Output Cards */}
          {result && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-medium text-slate-500">
                {getUIText(language, {
                  en: `Detected source: ${getLanguageDisplayName(result.detectedLanguage, language)}`,
                  ku: `زمانی دۆزراوە: ${getLanguageDisplayName(result.detectedLanguage, language)}`,
                  ar: `اللغة المكتشفة: ${getLanguageDisplayName(result.detectedLanguage, language)}`,
                })}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {cards.map((card) => (
                  <div
                    key={card.code}
                    dir={card.dir}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700">{card.label}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500">
                          {card.badge}
                        </span>
                      </div>
                      <p className="text-xs text-slate-900 leading-relaxed whitespace-pre-wrap break-words">
                        {result[card.code]}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(card.code, result[card.code])}
                      className="self-end inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700 cursor-pointer"
                    >
                      {copiedKey === card.code ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>{getUIText(language, { en: 'Copied', ku: 'کۆپیکرا', ar: 'تم النسخ' })}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{getUIText(language, { en: 'Copy', ku: 'کۆپی', ar: 'نسخ' })}</span>
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
