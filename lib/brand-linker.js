import { escapeHtml } from './sanitize.js';

export const DEFAULT_BRAND_LINK_SETTINGS = {
  enabled: true,
  keywords: [
    'EFAZONE India Private Limited',
    'EFAZONE India Pvt Ltd',
    'EFA ZONE India Pvt Ltd',
    'EFAZONE India',
    'EFAZONE',
    'EFA ZONE',
  ],
};

export function sanitizeBrandKeywords(rawKeywords) {
  if (!Array.isArray(rawKeywords)) return [...DEFAULT_BRAND_LINK_SETTINGS.keywords];
  const seen = new Set();
  const out = [];
  for (const item of rawKeywords) {
    const clean = String(item ?? '').replace(/\s+/g, ' ').trim();
    if (clean.length < 2 || clean.length > 100) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 50) break;
  }
  return out;
}

export function normalizeBrandLinkSettings(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: obj.enabled !== undefined ? Boolean(obj.enabled) : DEFAULT_BRAND_LINK_SETTINGS.enabled,
    keywords: Array.isArray(obj.keywords)
      ? sanitizeBrandKeywords(obj.keywords)
      : [...DEFAULT_BRAND_LINK_SETTINGS.keywords],
  };
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildKeywordMatcher(keywords) {
  const sorted = [...(keywords || [])]
    .map((k) => String(k || '').trim())
    .filter((k) => k.length >= 2)
    .sort((a, b) => b.length - a.length);

  if (sorted.length === 0) return null;

  const alts = sorted.map((kw) => escapeRegex(kw).replace(/\s+/g, '\\s+'));
  // Match keyword boundaries without matching inside another word
  return new RegExp(`(^|[^a-zA-Z0-9])(${alts.join('|')})(?![a-zA-Z0-9])`, 'i');
}

function isHomepageHref(href, homepageUrl) {
  const clean = String(href || '').trim().replace(/\/+$/, '');
  const cleanHome = String(homepageUrl || '').trim().replace(/\/+$/, '');
  return clean === '' || clean === '/' || (cleanHome && clean.toLowerCase() === cleanHome.toLowerCase());
}

/**
 * Dynamically links the first relevant occurrence of any approved brand keyword
 * inside article HTML to the exact active homepage origin (`${origin}/`),
 * without modifying stored article content or hardcoding any domain/TLD.
 *
 * Skips HTML tag attributes, existing links (`<a>`), headings (`<h1>`-`<h6>`),
 * code blocks (`<code>`, `<pre>`), and stops after linking once to prevent duplicates.
 */
export function applyDynamicBrandLinks(html, { origin, enabled = true, keywords = [] } = {}) {
  const input = String(html || '');
  if (!input || !enabled) return input;

  const cleanKeywords = sanitizeBrandKeywords(keywords);
  const matcher = buildKeywordMatcher(cleanKeywords);
  if (!matcher) return input;

  const normalizedOrigin = String(origin || '').trim().replace(/\/+$/, '');
  const targetHref = normalizedOrigin ? `${normalizedOrigin}/` : '/';

  // Tokenize into tags vs text nodes
  const tokens = input.split(/(<[^>]+>)/g);

  // First check whether any existing anchor in the article already points to the homepage
  for (const tok of tokens) {
    if (!tok.startsWith('<')) continue;
    if (/^<a\b/i.test(tok)) {
      const m = tok.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const hrefVal = m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
      if (isHomepageHref(hrefVal, normalizedOrigin)) {
        return input;
      }
    }
  }

  let anchorDepth = 0;
  let headingDepth = 0;
  let codeDepth = 0;
  let linked = false;

  const out = tokens.map((tok) => {
    if (!tok) return tok;
    if (tok.startsWith('<')) {
      const tagMatch = tok.match(/^<\s*(\/?)\s*([a-z0-9:-]+)/i);
      if (tagMatch) {
        const isClosing = Boolean(tagMatch[1]);
        const tag = tagMatch[2].toLowerCase();
        const isSelfClosing = /\/\s*>$/.test(tok);

        if (tag === 'a') {
          if (isClosing) anchorDepth = Math.max(0, anchorDepth - 1);
          else if (!isSelfClosing) anchorDepth += 1;
        } else if (/^h[1-6]$/.test(tag)) {
          if (isClosing) headingDepth = Math.max(0, headingDepth - 1);
          else if (!isSelfClosing) headingDepth += 1;
        } else if (tag === 'code' || tag === 'pre') {
          if (isClosing) codeDepth = Math.max(0, codeDepth - 1);
          else if (!isSelfClosing) codeDepth += 1;
        }
      }
      return tok;
    }

    if (linked || anchorDepth > 0 || headingDepth > 0 || codeDepth > 0) {
      return tok;
    }

    const match = matcher.exec(tok);
    if (!match) return tok;

    const lead = match[1] || '';
    const matchedKeyword = match[2];
    const startIdx = match.index + lead.length;
    const before = tok.slice(0, startIdx);
    const after = tok.slice(startIdx + matchedKeyword.length);

    linked = true;
    return `${before}<a href="${escapeHtml(targetHref)}" data-brand-autolink="true">${matchedKeyword}</a>${after}`;
  });

  return out.join('');
}
