import React, { useState, useEffect } from 'react';
import { Languages } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { Language } from '../../types/erp';
import { detectTextLanguage, needsTranslationForLanguage } from '../../utils/languageDetect';

interface SmartTextProps {
  text?: string | null;
  context?: string;
  precomputedTranslations?: Partial<Record<Language, string>>;
  className?: string;
  showToggleBadge?: boolean;
  onTranslated?: (targetLang: Language, translated: string) => void;
}

/**
 * Renders user-authored text automatically translated into the active UI language
 * with a clean toggle to switch between translated text and original source text.
 */
export const SmartText: React.FC<SmartTextProps> = ({
  text,
  context,
  precomputedTranslations,
  className = '',
  showToggleBadge = true,
  onTranslated,
}) => {
  const { language, autoTranslateEnabled, translateText } = useLanguage();
  const [translated, setTranslated] = useState<string | null>(
    precomputedTranslations?.[language] || null
  );
  const [showOriginal, setShowOriginal] = useState(false);

  const safeText = text || '';
  const detectedSource = detectTextLanguage(safeText);
  const needsTranslation =
    autoTranslateEnabled && Boolean(safeText.trim()) && needsTranslationForLanguage(safeText, language);

  useEffect(() => {
    setShowOriginal(false);
    if (!safeText.trim() || !needsTranslation) {
      setTranslated(null);
      return;
    }

    const existing = precomputedTranslations?.[language];
    if (existing && existing.trim() && existing.trim() !== safeText.trim()) {
      setTranslated(existing);
      return;
    }

    let cancelled = false;
    translateText(safeText, language, detectedSource || undefined, context).then((result) => {
      if (cancelled) return;
      if (result && result.trim() && result.trim() !== safeText.trim()) {
        setTranslated(result);
        onTranslated?.(language, result);
      } else {
        setTranslated(null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [safeText, language, needsTranslation, precomputedTranslations, detectedSource, context, translateText, onTranslated]);

  if (!safeText) return null;

  const hasVisibleTranslation =
    needsTranslation && Boolean(translated) && translated !== safeText;
  const displayedText = hasVisibleTranslation && !showOriginal ? translated : safeText;

  return (
    <span className="inline-block w-full" data-no-translate="true">
      <span className={className}>{displayedText}</span>
      {showToggleBadge && hasVisibleTranslation && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowOriginal((prev) => !prev);
          }}
          className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium opacity-75 hover:opacity-100 underline underline-offset-2 cursor-pointer"
        >
          <Languages className="w-2.5 h-2.5 shrink-0" />
          <span>
            {showOriginal
              ? language === 'ku'
                ? 'پیشاندانی وەرگێڕدراو'
                : language === 'ar'
                  ? 'عرض الترجمة'
                  : 'Show translation'
              : language === 'ku'
                ? `وەرگێڕدرا لە ${(detectedSource || 'en').toUpperCase()} • ئەسڵی`
                : language === 'ar'
                  ? `مترجم من ${(detectedSource || 'en').toUpperCase()} • الأصل`
                  : `Translated from ${(detectedSource || 'en').toUpperCase()} • Original`}
          </span>
        </button>
      )}
    </span>
  );
};
