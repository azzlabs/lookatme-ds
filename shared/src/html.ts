/**
 * Sanificazione del testo formattato dei livelli testo (vedi specs/08-slide.md#composition).
 *
 * Non si "ripulisce" l'HTML ricevuto: lo si **ricostruisce** da zero. Il testo viene sempre
 * escapato e si riemettono solo i tag ammessi, senza attributi tranne `href` (http, https,
 * mailto) sui link. Qualunque cosa non riconosciuta diventa testo. Funziona senza DOM, quindi
 * identica sul server (al salvataggio) e sul client (prima di disegnare).
 */

const ALLOWED = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'a',
  'br',
  'p',
  'div',
  'ul',
  'ol',
  'li',
]);
const VOID = new Set(['br']);
/** Il contenuto di questi elementi viene scartato del tutto. */
const DROP_CONTENT = new Set([
  'script',
  'style',
  'template',
  'iframe',
  'object',
  'noscript',
  'svg',
  'math',
]);
const MAX_NESTING = 20;

const escapeText = (s: string) =>
  s
    .replace(/&(?!(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);)/gi, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const escapeAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function decodeAttr(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Link ammessi: solo http(s) e mailto, senza caratteri di controllo. */
export function safeHref(raw: string): string | null {
  // eslint-disable-next-line no-control-regex
  const v = decodeAttr(raw).replace(/[\u0000- \u007f-\u009f]/g, '');
  return /^(https?:\/\/|mailto:)/i.test(v) ? v : null;
}

function hrefOf(attrs: string): string | null {
  const m = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(attrs);
  if (!m) return null;
  return safeHref(m[1] ?? m[2] ?? m[3] ?? '');
}

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

export function sanitizeHtml(input: string): string {
  let out = '';
  const stack: string[] = [];
  let dropping: string | null = null;
  let last = 0;
  // Commenti, CDATA e dichiarazioni vengono rimossi prima (non sono mai contenuto utile).
  const src = input.replace(
    /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*>?|<\?[^>]*>?/g,
    '',
  );

  for (const m of src.matchAll(TAG)) {
    const text = src.slice(last, m.index);
    last = m.index + m[0].length;
    if (!dropping) out += escapeText(text);

    const closing = m[1] === '/';
    const name = m[2]!.toLowerCase();
    const attrs = m[3] ?? '';

    if (dropping) {
      if (closing && name === dropping) dropping = null;
      continue;
    }
    if (DROP_CONTENT.has(name)) {
      if (!closing && !/\/\s*$/.test(attrs)) dropping = name;
      continue;
    }
    if (!ALLOWED.has(name)) continue;

    // Le varianti equivalenti si normalizzano.
    const tag = name === 'strong' ? 'b' : name === 'em' ? 'i' : name;
    if (VOID.has(tag)) {
      if (!closing) out += '<br>';
      continue;
    }
    if (closing) {
      const at = stack.lastIndexOf(tag);
      if (at === -1) continue;
      // Chiude anche i tag rimasti aperti dentro questo.
      while (stack.length > at) out += `</${stack.pop()}>`;
      continue;
    }
    if (stack.length >= MAX_NESTING) continue;
    if (tag === 'a') {
      const href = hrefOf(attrs);
      out += href
        ? `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">`
        : '<a>';
    } else {
      out += `<${tag}>`;
    }
    stack.push(tag);
  }
  if (!dropping) out += escapeText(src.slice(last));
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}

/** Testo semplice (per la ricerca e i nomi automatici). */
export function htmlToText(html: string): string {
  return decodeAttr(
    html
      .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/\n{2,}/g, '\n'),
  ).trim();
}
