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
export const AutoDomTranslator: React.FC = () => {
  const { language, autoTranslateEnabled, translateBatch } = useLanguage();
  const nodeMetaRef = useRef<WeakMap<Text, NodeRecord>>(new WeakMap());
  const pendingNodesRef = useRef<Set<Text>>(new Set());
  const flushTimerRef = useRef<number | null>(null);
  const activeLangRef = useRef<Language>(language);
  const failedStringsRef = useRef<Set<string>>(new Set());
  const isMutatingRef = useRef<boolean>(false);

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

    const flushPending = async () => {
      flushTimerRef.current = null;
      const targetLang = activeLangRef.current;
      const nodes: Text[] = Array.from(pendingNodesRef.current as Set<Text>);
      pendingNodesRef.current.clear();
      if (nodes.length === 0) return;

      const batchNodes: Text[] = [];
      const batchTexts: string[] = [];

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

        batchNodes.push(node);
        batchTexts.push(trimmed);
        if (batchTexts.length >= 35) {
          // Put remaining nodes back for the next tick
          const idx = nodes.indexOf(node);
          for (let r = idx + 1; r < nodes.length; r++) {
            pendingNodesRef.current.add(nodes[r]);
          }
          break;
        }
      }

      if (batchTexts.length === 0) return;

      const translatedList = await translateBatch(
        batchTexts,
        targetLang,
        undefined,
        'Shaduman4Erp enterprise holding ERP interface labels, navigation, tables, and user notes'
      );

      // Guard if user switched language while request was in flight
      if (activeLangRef.current !== targetLang) return;

      isMutatingRef.current = true;
      try {
        for (let i = 0; i < batchNodes.length; i++) {
          const node = batchNodes[i];
          if (!node.isConnected) continue;
          const originalTrimmed = batchTexts[i];
          const translated = (translatedList[i] || '').trim();
          if (!translated || translated === originalTrimmed) {
            failedStringsRef.current.add(`${targetLang}|${originalTrimmed}`);
            continue;
          }

          const currentRaw = node.nodeValue || '';
          const rec = nodeMetaRef.current.get(node);
          const baseOriginal = rec && currentRaw === rec.applied ? rec.original : currentRaw;

          // Preserve surrounding whitespace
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
      } finally {
        isMutatingRef.current = false;
      }

      if (pendingNodesRef.current.size > 0 && !flushTimerRef.current) {
        flushTimerRef.current = window.setTimeout(flushPending, 280);
      }
    };

    const scheduleFlush = () => {
      if (flushTimerRef.current) return;
      flushTimerRef.current = window.setTimeout(flushPending, 320);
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
    scheduleFlush();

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
      if (added) scheduleFlush();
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
  }, [language, autoTranslateEnabled, translateBatch]);

  return null;
};
