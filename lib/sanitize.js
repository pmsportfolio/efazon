export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(str) {
  return escapeHtml(str);
}

export function slugify(input, fallback = 'article') {
  const cleaned = String(input || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 120);
  return cleaned || fallback;
}

export function isValidSlug(slug) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(slug || ''));
}

export function sanitizeUrl(url, { allowDataImage = false } = {}) {
  const raw = String(url ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('/')) {
    return raw.startsWith('//') ? '' : raw;
  }
  if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(raw)) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:' || parsed.protocol === 'tel:') {
      return parsed.toString();
    }
  } catch (_) {
    return '';
  }
  return '';
}

export function stripHtml(html) {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function calculateReadingTime(html) {
  const words = stripHtml(html).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 210));
}

const ALLOWED_TAGS = new Set([
  'h2', 'h3', 'h4', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del',
  'a', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'img', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'hr', 'div', 'span',
]);

const VOID_TAGS = new Set(['br', 'img', 'hr']);

const ALLOWED_ATTRS = {
  '*': new Set(['id']),
  a: new Set(['href', 'title', 'target', 'rel']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'loading']),
  th: new Set(['colspan', 'rowspan', 'scope']),
  td: new Set(['colspan', 'rowspan']),
};

function parseTagAttrs(attrStr, tagName) {
  const out = [];
  const allowedGlobal = ALLOWED_ATTRS['*'];
  const allowedTag = ALLOWED_ATTRS[tagName] || new Set();
  const attrRegex = /([a-z0-9:-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
  let hasTargetBlank = false;
  let hasRel = false;
  let hasLoading = false;

  let m;
  while ((m = attrRegex.exec(attrStr)) !== null) {
    const name = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    if (name.startsWith('on') || name === 'style' || name === 'srcdoc') continue;
    if (!allowedGlobal.has(name) && !allowedTag.has(name)) continue;

    if (name === 'href') {
      const safe = sanitizeUrl(val, { allowDataImage: false });
      if (!safe) continue;
      out.push(`href="${escapeHtml(safe)}"`);
    } else if (name === 'src') {
      const safe = sanitizeUrl(val, { allowDataImage: true });
      if (!safe) continue;
      out.push(`src="${escapeHtml(safe)}"`);
    } else if (name === 'target') {
      const cleanTarget = val === '_blank' ? '_blank' : '_self';
      if (cleanTarget === '_blank') hasTargetBlank = true;
      out.push(`target="${cleanTarget}"`);
    } else if (name === 'rel') {
      hasRel = true;
      out.push(`rel="${escapeHtml(val)}"`);
    } else if (name === 'loading') {
      hasLoading = true;
      out.push(`loading="${val === 'eager' ? 'eager' : 'lazy'}"`);
    } else if (name === 'colspan' || name === 'rowspan' || name === 'width' || name === 'height') {
      const num = parseInt(val, 10);
      if (Number.isFinite(num) && num > 0 && num < 5000) {
        out.push(`${name}="${num}"`);
      }
    } else {
      out.push(`${name}="${escapeHtml(val)}"`);
    }
  }

  if (tagName === 'a' && hasTargetBlank && !hasRel) {
    out.push('rel="noopener noreferrer"');
  }
  if (tagName === 'img' && !hasLoading) {
    out.push('loading="lazy"');
  }

  return out.length ? ' ' + out.join(' ') : '';
}

export function sanitizeArticleHtml(rawHtml) {
  let html = String(rawHtml || '');

  // Completely drop dangerous block tags & contents
  html = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*>[\s\S]*?<\/embed>/gi, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/<form\b[^>]*>[\s\S]*?<\/form>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  // Demote H1 inside article content to H2 so article page strictly keeps a single H1
  html = html.replace(/<\s*(\/?)\s*h1\b([^>]*)>/gi, '<$1h2$2>');

  // Strip disallowed tags while keeping safe inner text
  html = html.replace(/<\s*(\/?)\s*([a-z0-9:-]+)([^>]*)>/gi, (full, slash, rawTag, attrStr) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (slash) {
      return VOID_TAGS.has(tag) ? '' : `</${tag}>`;
    }
    const cleanAttrs = parseTagAttrs(attrStr || '', tag);
    return VOID_TAGS.has(tag) ? `<${tag}${cleanAttrs} />` : `<${tag}${cleanAttrs}>`;
  });

  return html.trim();
}

export function extractTocAndPrepareHeadings(sanitizedHtml) {
  const toc = [];
  const usedIds = new Map();

  const html = String(sanitizedHtml || '').replace(
    /<(h2|h3)([^>]*)>([\s\S]*?)<\/\1>/gi,
    (full, tagName, attrs, innerHtml) => {
      const level = tagName.toLowerCase() === 'h2' ? 2 : 3;
      const text = stripHtml(innerHtml);
      if (!text) return full;

      let baseId = slugify(text, 'section');
      const count = usedIds.get(baseId) || 0;
      usedIds.set(baseId, count + 1);
      const id = count > 0 ? `${baseId}-${count + 1}` : baseId;

      toc.push({ level, id, text });
      const attrsWithoutId = attrs.replace(/\s+id\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
      return `<${tagName.toLowerCase()}${attrsWithoutId} id="${escapeHtml(id)}">${innerHtml}</${tagName.toLowerCase()}>`;
    }
  );

  return { html, toc };
}

export function formatUtcIso(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
