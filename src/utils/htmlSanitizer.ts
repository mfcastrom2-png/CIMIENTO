/**
 * Utilidades de sanitización HTML y validación segura de URLs para prevenir XSS
 * y esquemas ejecutables (javascript:, vbscript:, data:text/html).
 */

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/i;
const SAFE_HTTP_RELATIVE_REGEX = /^(https?:\/\/|\/(?!\/)|#)/i;
const DANGEROUS_ELEMENTS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'meta',
  'link',
  'base',
  'form',
  'frame',
  'frameset',
  'foreignobject',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'math',
  'template',
  'noscript',
  'style'
]);
const URL_ATTRIBUTES = new Set(['href', 'xlink:href', 'src', 'action', 'formaction', 'poster', 'background']);

/**
 * Valida y limpia una URL antes de asignarla a atributos href, src o iframe.
 * Permite únicamente http:, https:, rutas relativas simples, fragmentos (#)
 * y opcionalmente imágenes base64 seguras (data:image/png|jpeg|webp|gif).
 */
export function sanitizeSafeUrl(
  rawUrl: string | undefined | null,
  options?: { allowDataImage?: boolean; allowMailtoTel?: boolean }
): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  // Remover caracteres de control que pueden evadir validación de esquema
  const normalized = trimmed.replace(/[\u0000-\u001F\u007F\s]+/g, '');
  if (!normalized) return '';

  if (options?.allowDataImage && SAFE_DATA_IMAGE_REGEX.test(trimmed)) {
    return trimmed;
  }

  if (options?.allowMailtoTel && /^(mailto:|tel:)/i.test(normalized)) {
    return trimmed;
  }

  if (SAFE_HTTP_RELATIVE_REGEX.test(normalized)) {
    return trimmed;
  }

  // Permitir rutas relativas sin protocolo ni barra inicial (evitando "algo:payload")
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized) && !normalized.startsWith('//')) {
    return trimmed;
  }

  return '';
}

/**
 * Sanitiza un fragmento HTML de vista previa de impresión usando DOMParser.
 * Conserva estructura visual, tablas, clases e íconos SVG seguros,
 * eliminando scripts, manejadores de eventos inline y URLs peligrosas.
 */
export function sanitizePreviewHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  if (typeof DOMParser === 'undefined') {
    const blockedPairTags =
      'script|style|math|template|noscript|iframe|object|embed|applet|meta|link|base|form|frame|frameset|foreignobject|animate|animatemotion|animatetransform|set';
    const pairRegex = new RegExp(`<(${blockedPairTags})\\b[^>]*>[\\s\\S]*?<\\/\\1>`, 'gi');
    const singleRegex = new RegExp(`<(${blockedPairTags})\\b[^>]*\\/?>`, 'gi');
    return rawHtml
      .replace(pairRegex, '')
      .replace(singleRegex, '')
      .replace(/\s+(on[a-z]+|srcdoc)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(
        /\s+style\s*=\s*(["'])(?:[^"']*(?:expression\s*\(|behavior\s*:|@import|javascript\s*:|vbscript\s*:|url\s*\()[^"']*)\1/gi,
        ''
      )
      .replace(
        /(href|src|xlink:href|action|formaction|poster|background)\s*=\s*(["'])\s*(javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi,
        '$1=$2$2'
      );
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<body>${rawHtml}</body>`, 'text/html');
  const root = doc.body;

  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  const toRemove: Element[] = [];

  let node = walker.nextNode();
  while (node) {
    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (DANGEROUS_ELEMENTS.has(tag)) {
      toRemove.push(el);
    } else {
      const attrs = Array.from(el.attributes);
      for (const attr of attrs) {
        const name = attr.name.toLowerCase();
        const value = attr.value || '';

        if (name.startsWith('on') || name === 'srcdoc') {
          el.removeAttribute(attr.name);
          continue;
        }

        if (URL_ATTRIBUTES.has(name)) {
          const isImgSrc = tag === 'img' && name === 'src';
          const safe = sanitizeSafeUrl(value, {
            allowDataImage: isImgSrc,
            allowMailtoTel: name === 'href'
          });
          if (!safe) {
            el.removeAttribute(attr.name);
          } else {
            el.setAttribute(attr.name, safe);
          }
          continue;
        }

        if (
          name === 'style' &&
          /(expression\s*\(|behavior\s*:|@import|javascript\s*:|vbscript\s*:|url\s*\()/i.test(value)
        ) {
          el.removeAttribute(attr.name);
        }
      }
    }

    node = walker.nextNode();
  }

  for (const el of toRemove) {
    el.remove();
  }

  return root.innerHTML;
}
