import { useLayoutEffect, useRef } from 'react';
import { useLanguage } from '../../contexts/LanguageContext.jsx';
import { translateDashboardText } from '../../lib/dashboardI18n.js';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'NOSCRIPT', 'SVG']);
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'];

const originalTextMap = new WeakMap();
const lastWrittenTextMap = new WeakMap();
const originalAttrMap = new WeakMap();
const lastWrittenAttrMap = new WeakMap();

function shouldSkipElement(el) {
  if (!el || el.nodeType !== 1) return false;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.closest?.('[data-no-translate="true"]')) return true;
  return false;
}

function processTextNode(node, lang) {
  const parent = node.parentElement;
  if (!parent || shouldSkipElement(parent)) return;

  const current = node.nodeValue ?? '';
  if (!originalTextMap.has(node)) {
    originalTextMap.set(node, current);
  } else if (lastWrittenTextMap.get(node) !== current) {
    // React updated this text node with fresh content; treat it as the new source string
    originalTextMap.set(node, current);
  }

  const source = originalTextMap.get(node) ?? '';
  const next = lang === 'zh' ? source : translateDashboardText(source, lang);
  if (next !== current) {
    lastWrittenTextMap.set(node, next);
    node.nodeValue = next;
  } else {
    lastWrittenTextMap.set(node, current);
  }
}

function processElementAttrs(el, lang) {
  if (!el || el.nodeType !== 1 || shouldSkipElement(el)) return;

  let origMap = originalAttrMap.get(el);
  let writtenMap = lastWrittenAttrMap.get(el);

  for (const attr of TRANSLATABLE_ATTRS) {
    if (!el.hasAttribute(attr)) continue;
    const current = el.getAttribute(attr) ?? '';
    if (!origMap) {
      origMap = {};
      originalAttrMap.set(el, origMap);
    }
    if (!writtenMap) {
      writtenMap = {};
      lastWrittenAttrMap.set(el, writtenMap);
    }

    if (!(attr in origMap) || writtenMap[attr] !== current) {
      origMap[attr] = current;
    }

    const source = origMap[attr];
    const next = lang === 'zh' ? source : translateDashboardText(source, lang);
    if (next !== current) {
      writtenMap[attr] = next;
      el.setAttribute(attr, next);
    } else {
      writtenMap[attr] = current;
    }
  }
}

function walkAndTranslate(root, lang) {
  if (!root) return;
  if (root.nodeType === 3) {
    processTextNode(root, lang);
    return;
  }
  if (root.nodeType !== 1 || shouldSkipElement(root)) return;

  processElementAttrs(root, lang);

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === 3) {
      processTextNode(node, lang);
    } else if (node.nodeType === 1) {
      processElementAttrs(node, lang);
    }
    node = walker.nextNode();
  }
}

export default function AutoTranslateScope({ children, className = '' }) {
  const { lang } = useLanguage();
  const rootRef = useRef(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;

    walkAndTranslate(el, lang);

    if (lang === 'zh') return undefined;

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target) {
          processTextNode(m.target, lang);
        } else if (m.type === 'attributes' && m.target) {
          processElementAttrs(m.target, lang);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((added) => walkAndTranslate(added, lang));
        }
      }
    });

    observer.observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: TRANSLATABLE_ATTRS,
    });

    return () => observer.disconnect();
  }, [lang]);

  return (
    <div ref={rootRef} className={className}>
      {children}
    </div>
  );
}
