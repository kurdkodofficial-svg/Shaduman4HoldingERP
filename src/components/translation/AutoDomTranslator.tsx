import React, { useEffect, useRef } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Language } from '../../types/erp';
import { needsTranslationForLanguage } from '../../utils/languageDetect';

interface NodeRecord {
  original: string;
  applied: string;
  lang: Language;
}

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'CODE',
  'PRE',
  'SVG',
  'PATH',
  'KBD',
]);

function shouldSkipElement(el: Element | null): boolean {
  let curr: Element | null = el;
  while (curr) {
    if (SKIP_TAGS.has(curr.tagName)) return true;
    if (curr.hasAttribute('data-no-translate') || curr.getAttribute('translate') === 'no') return true;
    if (curr instanceof HTMLElement && curr.isContentEditable) return true;
    curr = curr.parentElement;
  }
  return false;
}

/**
 * Real-time UI Auto-Translator bridge.
 * Safely batches any visible leaf text nodes whose language does not match
 * the viewer's active language (EN/KU/AR) and translates them via Gemini.
 * Tracks original strings per node so switching languages always restores cleanly.
 */
const MAX_UNIQUE_PER_NETWORK_BATCH = 75;
const FLUSH_DEBOUNCE_MS = 1_200;
const MIN_NETWORK_INTERVAL_MS = 13_000;
const RATE_LIMIT_FALLBACK_DELAY_MS = 60_000;

export const AutoDomTranslator: React.FC = () => {
  const {
    language,
    autoTranslateEnabled,
    translateBatch,
    isTranslationCached,
    getTranslationCooldownRemainingMs,
  } = useLanguage();
  const nodeMetaRef = useRef<WeakMap<Text, NodeRecord>>(new WeakMap());
  const pendingNodesRef = useRef<Set<Text>>(new Set());
  const flushTimerRef = useRef<number | null>(null);
  const activeLangRef = useRef<Language>(language);
  const failedStringsRef = useRef<Set<string>>(new Set());
  const isMutatingRef = useRef<boolean>(false);
  const isFlushingRef = useRef<boolean>(false);
  const lastNetworkBatchAtRef = useRef<number>(0);

  useEffect(() => {
    activeLangRef.current = language;
    failedStringsRef.current.clear();
  }, [language]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const restoreAllNodes = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let current = walker.nextNode();
      isMutatingRef.current = true;
      try {
        while (current) {
          const textNode = current as Text;
          const rec = nodeMetaRef.current.get(textNode);
          if (rec && textNode.nodeValue === rec.applied && rec.original !== rec.applied) {
            textNode.nodeValue = rec.original;
            nodeMetaRef.current.set(textNode, {
              original: rec.original,
              applied: rec.original,
              lang: language,
            });
          }
          current = walker.nextNode();
        }
      } finally {
        isMutatingRef.current = false;
      }
    };

    if (!autoTranslateEnabled) {
      restoreAllNodes();
      return;
    }

    const scheduleFlush = (delayMs = FLUSH_DEBOUNCE_MS) => {
      const safeDelay = Math.max(250, Math.round(delayMs));
      if (flushTimerRef.current) return;
      flushTimerRef.current = window.setTimeout(flushPending, safeDelay);
    };

    const applyTranslationsToNodes = (
      uniqueTexts: string[],
      nodeGroups: Map<string, Text[]>,
      translatedList: string[],
      targetLang: Language,
      allowMarkFailed: boolean
    ) => {
      isMutatingRef.current = true;
      try {
        for (let i = 0; i < uniqueTexts.length; i++) {
          const originalTrimmed = uniqueTexts[i];
          const translated = (translatedList[i] || '').trim();
          const group = nodeGroups.get(originalTrimmed) || [];
          if (!translated || translated === originalTrimmed) {
            if (allowMarkFailed) {
              failedStringsRef.current.add(`${targetLang}|${originalTrimmed}`);
            }
            continue;
          }

          for (const node of group) {
            if (!node.isConnected) continue;
            const currentRaw = node.nodeValue || '';
            const rec = nodeMetaRef.current.get(node);
            const baseOriginal = rec && currentRaw === rec.applied ? rec.original : currentRaw;

            const leading = baseOriginal.match(/^\s*/)?.[0] || '';
            const trailing = baseOriginal.match(/\s*$/)?.[0] || '';
            const nextValue = `${leading}${translated}${trailing}`;

            node.nodeValue = nextValue;
            nodeMetaRef.current.set(node, {
              original: baseOriginal,
              applied: nextValue,
              lang: targetLang,
            });
          }
        }
      } finally {
        isMutatingRef.current = false;
      }
    };

    const flushPending = async () => {
      flushTimerRef.current = null;
      if (isFlushingRef.current) {
        scheduleFlush(FLUSH_DEBOUNCE_MS);
        return;
      }

      const targetLang = activeLangRef.current;
      const nodes: Text[] = Array.from(pendingNodesRef.current as Set<Text>);
      pendingNodesRef.current.clear();
      if (nodes.length === 0) return;

      const cachedGroups = new Map<string, Text[]>();
      const cachedTexts: string[] = [];
      const uncachedGroups = new Map<string, Text[]>();
      const uncachedTexts: string[] = [];

      for (const node of nodes) {
        if (!node.isConnected) continue;
        if (shouldSkipElement(node.parentElement)) continue;

        const existing = nodeMetaRef.current.get(node);
        const raw = node.nodeValue || '';
        const sourceText =
          existing && raw === existing.applied ? existing.original : raw;
        const trimmed = sourceText.trim();

        if (!trimmed || failedStringsRef.current.has(`${targetLang}|${trimmed}`)) continue;
        if (!needsTranslationForLanguage(trimmed, targetLang)) {
          if (existing && raw === existing.applied && existing.original !== existing.applied) {
            isMutatingRef.current = true;
            try {
              node.nodeValue = existing.original;
              nodeMetaRef.current.set(node, {
                original: existing.original,
                applied: existing.original,
                lang: targetLang,
              });
            } finally {
              isMutatingRef.current = false;
            }
          }
          continue;
        }

        if (isTranslationCached(trimmed, targetLang)) {
          const group = cachedGroups.get(trimmed);
          if (group) {
            group.push(node);
          } else {
            cachedGroups.set(trimmed, [node]);
            cachedTexts.push(trimmed);
          }
          continue;
        }

        const existingUncachedGroup = uncachedGroups.get(trimmed);
        if (existingUncachedGroup) {
          existingUncachedGroup.push(node);
        } else if (uncachedTexts.length < MAX_UNIQUE_PER_NETWORK_BATCH) {
          uncachedGroups.set(trimmed, [node]);
          uncachedTexts.push(trimmed);
        } else {
          pendingNodesRef.current.add(node);
        }
      }

      if (cachedTexts.length === 0 && uncachedTexts.length === 0) return;

      isFlushingRef.current = true;
      try {
        // 1. Apply locally cached entries instantaneously without consuming API quota
        if (cachedTexts.length > 0) {
          const cachedTranslations = await translateBatch(
            cachedTexts,
            targetLang,
            undefined,
            'Shaduman4Erp enterprise holding ERP interface labels, navigation, tables, and user notes'
          );
          if (activeLangRef.current !== targetLang) return;
          applyTranslationsToNodes(cachedTexts, cachedGroups, cachedTranslations, targetLang, false);
        }

        if (uncachedTexts.length === 0) {
          if (pendingNodesRef.current.size > 0) {
            scheduleFlush(FLUSH_DEBOUNCE_MS);
          }
          return;
        }

        // 2. Respect server/client rate-limit cooldown before sending uncached batches
        const cooldownRemaining = getTranslationCooldownRemainingMs();
        if (cooldownRemaining > 0) {
          uncachedGroups.forEach((group) => {
            for (const n of group) pendingNodesRef.current.add(n);
          });
          scheduleFlush(cooldownRemaining + 500);
          return;
        }

        // 3. Pace background uncached batches safely below Free Tier RPM limits
        const elapsedSinceLast = Date.now() - lastNetworkBatchAtRef.current;
        if (lastNetworkBatchAtRef.current > 0 && elapsedSinceLast < MIN_NETWORK_INTERVAL_MS) {
          uncachedGroups.forEach((group) => {
            for (const n of group) pendingNodesRef.current.add(n);
          });
          scheduleFlush(MIN_NETWORK_INTERVAL_MS - elapsedSinceLast + 250);
          return;
        }

        lastNetworkBatchAtRef.current = Date.now();
        const translatedList = await translateBatch(
          uncachedTexts,
          targetLang,
          undefined,
          'Shaduman4Erp enterprise holding ERP interface labels, navigation, tables, and user notes'
        );

        if (activeLangRef.current !== targetLang) return;

        const postCooldown = getTranslationCooldownRemainingMs();
        if (postCooldown > 0) {
          // Re-queue untouched nodes to retry automatically after cooldown expires
          uncachedGroups.forEach((group) => {
            for (const n of group) pendingNodesRef.current.add(n);
          });
          scheduleFlush(Math.max(postCooldown + 500, RATE_LIMIT_FALLBACK_DELAY_MS / 2));
          return;
        }

        applyTranslationsToNodes(uncachedTexts, uncachedGroups, translatedList, targetLang, true);

        if (pendingNodesRef.current.size > 0) {
          scheduleFlush(MIN_NETWORK_INTERVAL_MS);
        }
      } finally {
        isFlushingRef.current = false;
      }
    };

    const scanSubtree = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) {
        const textNode = root as Text;
        if (!shouldSkipElement(textNode.parentElement)) {
          pendingNodesRef.current.add(textNode);
        }
        return;
      }
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const el = root as Element;
      if (shouldSkipElement(el)) return;

      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const textNode = node as Text;
        if (!shouldSkipElement(textNode.parentElement)) {
          pendingNodesRef.current.add(textNode);
        }
        node = walker.nextNode();
      }
    };

    // Initial pass when language switches or auto-translate turns on
    restoreAllNodes();
    scanSubtree(document.body);
    scheduleFlush(FLUSH_DEBOUNCE_MS);

    const observer = new MutationObserver((mutations) => {
      if (isMutatingRef.current) return;
      let added = false;
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((n) => {
            scanSubtree(n);
            added = true;
          });
        } else if (mutation.type === 'characterData' && mutation.target.nodeType === Node.TEXT_NODE) {
          const textNode = mutation.target as Text;
          if (!shouldSkipElement(textNode.parentElement)) {
            const rec = nodeMetaRef.current.get(textNode);
            if (!rec || textNode.nodeValue !== rec.applied) {
              nodeMetaRef.current.delete(textNode);
              pendingNodesRef.current.add(textNode);
              added = true;
            }
          }
        }
      }
      if (added) scheduleFlush(FLUSH_DEBOUNCE_MS);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      observer.disconnect();
      if (flushTimerRef.current) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  }, [language, autoTranslateEnabled, translateBatch, isTranslationCached, getTranslationCooldownRemainingMs]);

  return null;
};
