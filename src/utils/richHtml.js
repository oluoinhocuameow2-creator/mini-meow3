const ALLOWED_TAGS = new Set([
  'p',
  'div',
  'br',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'span',
  'font',
  'h1',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'img',
]);

const SAFE_ALIGN = new Set(['left', 'center', 'right', 'justify']);

export function hasHtmlMarkup(str) {
  return /<[a-z][\s\S]*>/i.test(String(str || ''));
}

export function stripHtmlToWordCount(html) {
  const raw = String(html || '')
    .replace(/<\s*br\s*\/?>/gi, ' ')
    .replace(/<\/\s*(p|div|li|h[1-6]|blockquote)\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  if (!raw) return 0;
  return raw.split(/\s+/).filter(Boolean).length;
}

export function isRichHtmlEmpty(html) {
  const raw = String(html || '').trim();
  if (!raw) return true;
  if (/<img\b/i.test(raw) || /<hr\b/i.test(raw)) return false;
  return stripHtmlToWordCount(raw) === 0;
}

function isSafeImgSrc(src) {
  const s = String(src || '').trim();
  if (!s) return false;
  return (
    s.startsWith('https://') ||
    s.startsWith('http://') ||
    s.startsWith('/') ||
    s.startsWith('data:image/')
  );
}

export function sanitizeRichHtml(rawHtml) {
  const raw = String(rawHtml || '');
  if (!raw.trim()) return '';
  if (typeof DOMParser === 'undefined') {
    return raw.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
  }

  const doc = new DOMParser().parseFromString(`<div>${raw}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walkClean = (node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === 3) continue;
      if (child.nodeType !== 1) {
        node.removeChild(child);
        continue;
      }
      const tag = child.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') {
        node.removeChild(child);
        continue;
      }
      walkClean(child);
      if (!ALLOWED_TAGS.has(tag)) {
        while (child.firstChild) node.insertBefore(child.firstChild, child);
        node.removeChild(child);
        continue;
      }

      const attrs = Array.from(child.attributes);
      for (const attr of attrs) {
        const name = attr.name.toLowerCase();
        const val = attr.value;
        if (name === 'style') {
          const kept = [];
          if (child.style.color) kept.push(`color: ${child.style.color}`);
          if (child.style.backgroundColor) kept.push(`background-color: ${child.style.backgroundColor}`);
          if (SAFE_ALIGN.has(child.style.textAlign)) kept.push(`text-align: ${child.style.textAlign}`);
          if (child.style.fontSize) kept.push(`font-size: ${child.style.fontSize}`);
          if (kept.length > 0) child.setAttribute('style', kept.join('; '));
          else child.removeAttribute('style');
          continue;
        }
        if (tag === 'img' && name === 'src') {
          if (!isSafeImgSrc(val)) child.removeAttribute('src');
          continue;
        }
        if (tag === 'img' && name === 'alt') continue;
        if (tag === 'font' && (name === 'color' || name === 'size')) continue;
        child.removeAttribute(attr.name);
      }
      if (tag === 'img' && !child.getAttribute('src')) {
        node.removeChild(child);
      }
    }
  };

  walkClean(root);
  return root.innerHTML;
}
