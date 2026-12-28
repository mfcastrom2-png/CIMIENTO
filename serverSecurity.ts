import net from 'node:net';
import dns from 'node:dns/promises';

export const ALLOWED_SMTP_PORTS = new Set([25, 465, 587, 2525]);

/**
 * Escapa caracteres especiales HTML para evitar inyección en plantillas de correo.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitiza HTML de cuerpo de correo eliminando scripts, iframes, objetos embebidos,
 * manejadores de eventos inline y URLs ejecutables.
 */
export function sanitizeEmailHtml(rawHtml: unknown): string {
  if (typeof rawHtml !== 'string' || !rawHtml.trim()) return '';
  return rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed|applet|meta|link|base|form)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|applet|meta|link|base)\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(href|src|action|formaction)\s*=\s*(["'])\s*(javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi,
      '$1=$2#$2'
    );
}

/**
 * Determina si una dirección IP (v4 o v6) pertenece a rangos internos, loopback,
 * link-local, metadatos de nube o multicast no permitidos para conexiones SMTP salientes.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = (ip || '').trim().toLowerCase();
  if (!clean) return true;

  const ipVersion = net.isIP(clean);
  if (ipVersion === 4) {
    const parts = clean.split('.').map(p => Number(p));
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // Loopback 127.0.0.0/8
    if (a === 169 && b === 254) return true; // Link-local / Metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
    if (a >= 224) return true; // Multicast & Reserved
    return false;
  }

  if (ipVersion === 6) {
    // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
    if (clean.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(clean.slice('::ffff:'.length));
    }
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA fc00::/7
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (clean.startsWith('ff')) return true; // Multicast ff00::/8
    return false;
  }

  return true;
}

const HOSTNAME_REGEX = /^(?=.{1,253}$)(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.(?!-)[a-zA-Z0-9-]{1,63}(?<!-))+$/;

/**
 * Valida formato de host y puerto SMTP y bloquea destinos locales/internos (SSRF).
 */
export async function validateSmtpTarget(
  hostRaw: unknown,
  portRaw: unknown
): Promise<{ ok: true; host: string; port: number; reason?: undefined } | { ok: false; reason: string }> {
  if (typeof hostRaw !== 'string') {
    return { ok: false, reason: 'El servidor SMTP debe ser un nombre de dominio válido.' };
  }
  const host = hostRaw.trim().toLowerCase();
  if (!host || /[\r\n\s/\\@]/.test(host)) {
    return { ok: false, reason: 'El servidor SMTP contiene caracteres inválidos.' };
  }

  const port = Number(portRaw ?? 587);
  if (!Number.isInteger(port) || !ALLOWED_SMTP_PORTS.has(port)) {
    return { ok: false, reason: 'Puerto SMTP no permitido. Use 587 (STARTTLS), 465 (SSL), 25 o 2525.' };
  }

  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'No se permite conectar a hosts locales o internos.' };
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      return { ok: false, reason: 'No se permite conectar a direcciones IP privadas o reservadas.' };
    }
    return { ok: true, host, port };
  }

  if (!HOSTNAME_REGEX.test(host)) {
    return { ok: false, reason: 'Formato de host SMTP inválido. Indique un FQDN válido (ej. smtp.gmail.com).' };
  }

  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records.length) {
      return { ok: false, reason: 'No se pudo resolver la dirección del servidor SMTP.' };
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return { ok: false, reason: 'El host SMTP resuelve a una dirección interna no permitida.' };
      }
    }
  } catch {
    return { ok: false, reason: 'No se pudo resolver el dominio del servidor SMTP especificado.' };
  }

  return { ok: true, host, port };
}
