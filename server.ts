import 'dotenv/config';
import express from 'express';
import http from 'http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { escapeHtml, sanitizeEmailHtml, validateSmtpTarget } from './serverSecurity';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Obtener Project ID de Firebase sin secretos hardcodeados
function resolveFirebaseConfig(): { projectId: string; databaseId: string } {
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  const envDbId = (process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '').trim();
  let fileProjectId = '';
  let fileDbId = '';
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      if (parsed?.projectId) fileProjectId = String(parsed.projectId).trim();
      if (parsed?.firestoreDatabaseId) fileDbId = String(parsed.firestoreDatabaseId).trim();
    }
  } catch {
    // Fallback vacío provocará rechazo seguro (fail-closed)
  }
  return {
    projectId: envProjectId || fileProjectId,
    databaseId: envDbId || fileDbId || '(default)'
  };
}

const FIREBASE_RUNTIME = resolveFirebaseConfig();
const FIREBASE_PROJECT_ID = FIREBASE_RUNTIME.projectId;
const FIREBASE_DATABASE_ID = FIREBASE_RUNTIME.databaseId;
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { keys: Record<string, string>; expiresAt: number } = {
  keys: {},
  expiresAt: 0
};

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts.expiresAt > now && Object.keys(cachedCerts.keys).length > 0) {
    return cachedCerts.keys;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('No se pudieron obtener certificados de verificación de sesión.');
  }
  const keys = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSeconds = maxAgeMatch ? Math.min(Math.max(parseInt(maxAgeMatch[1], 10), 60), 21600) : 3600;
  cachedCerts = { keys, expiresAt: now + ttlSeconds * 1000 };
  return keys;
}

function decodeBase64UrlJson<T = Record<string, unknown>>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf-8')) as T;
}

interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  role?: string;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseToken> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Proyecto de autenticación no configurado en el servidor.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Formato de token inválido.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Algoritmo o identificador de clave inválido.');
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Certificado de firma no reconocido.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigNormalized = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigBuffer = Buffer.from(sigNormalized + '='.repeat((4 - (sigNormalized.length % 4)) % 4), 'base64');
  const validSig = verifier.verify(certPem, sigBuffer);
  if (!validSig) {
    throw new Error('Firma de sesión inválida.');
  }

  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    role?: string;
  }>(payloadB64);

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Audiencia de sesión no coincide.');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Emisor de sesión inválido.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('La sesión ha expirado.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Fecha de emisión de sesión inválida.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Identificador de usuario inválido.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    role: typeof payload.role === 'string' ? payload.role : undefined
  };
}

async function requireFirebaseAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Autenticación requerida para usar el servicio de correo corporativo.'
    });
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return res.status(401).json({
      success: false,
      message: 'Token de sesión ausente.'
    });
  }

  try {
    const verified = await verifyFirebaseIdToken(idToken);
    (req as express.Request & { firebaseUser?: VerifiedFirebaseToken; firebaseIdToken?: string }).firebaseUser = verified;
    (req as express.Request & { firebaseUser?: VerifiedFirebaseToken; firebaseIdToken?: string }).firebaseIdToken = idToken;
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Sesión inválida o expirada. Inicie sesión nuevamente.'
    });
  }
}

const ADMIN_ROLES = new Set(['superadmin', 'admin_gh']);

async function requireAdminRole(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const authedReq = req as express.Request & { firebaseUser?: VerifiedFirebaseToken; firebaseIdToken?: string };
  const user = authedReq.firebaseUser;
  const idToken = authedReq.firebaseIdToken;
  if (!user || !idToken) {
    return res.status(401).json({
      success: false,
      message: 'Autenticación requerida.'
    });
  }

  // Verificar primero claims firmados en el token
  if (user.role && ADMIN_ROLES.has(user.role)) {
    return next();
  }

  // Verificar rol real en Firestore utilizando el propio token del usuario (sin credenciales privilegiadas)
  try {
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/usuarios/${encodeURIComponent(user.uid)}`;
    const resp = await fetch(docUrl, {
      headers: {
        Authorization: `Bearer ${idToken}`
      }
    });
    if (!resp.ok) {
      return res.status(403).json({
        success: false,
        message: 'No tiene permisos de administrador para ejecutar operaciones de correo corporativo.'
      });
    }
    const data = (await resp.json()) as { fields?: Record<string, { stringValue?: string }> };
    const rol = (data?.fields?.rol?.stringValue || '').trim();
    const estado = (data?.fields?.estado?.stringValue || 'activo').trim().toLowerCase();
    if (estado !== 'activo' || !ADMIN_ROLES.has(rol)) {
      return res.status(403).json({
        success: false,
        message: 'Acceso denegado: solo administradores activos pueden gestionar el correo corporativo.'
      });
    }
    return next();
  } catch {
    return res.status(403).json({
      success: false,
      message: 'No se pudo verificar el rol de administrador para esta solicitud.'
    });
  }
}

function resolveSmtpConfigFromEnvAndRequest(clientConfig: Record<string, any> | undefined) {
  const envHost = (process.env.SMTP_HOST || '').trim();
  const envPortRaw = (process.env.SMTP_PORT || '').trim();
  const envUser = (process.env.SMTP_USER || '').trim();
  const envPassword = (process.env.SMTP_PASSWORD || '').trim();
  const envFromEmail = (process.env.SMTP_FROM_EMAIL || '').trim();
  const envFromName = (process.env.SMTP_FROM_NAME || '').trim();
  const envSecure = (process.env.SMTP_SECURE || '').trim().toLowerCase() === 'true';

  const servidorSmtp = (envHost || clientConfig?.servidorSmtp || '').trim();
  const puertoSmtp = envPortRaw ? Number(envPortRaw) : Number(clientConfig?.puertoSmtp || 587);
  const seguridadSmtp = envSecure ? 'SSL' : (clientConfig?.seguridadSmtp || (puertoSmtp === 465 ? 'SSL' : 'STARTTLS'));
  const usuarioSmtp = envUser || clientConfig?.usuarioSmtp || '';
  const passwordSmtp = envPassword || clientConfig?.passwordSmtp || '';
  const emailRemitente = envFromEmail || clientConfig?.emailRemitente || '';
  const nombreRemitente = envFromName || clientConfig?.nombreRemitente || 'Gestión Humana';

  return {
    servidorSmtp,
    puertoSmtp,
    seguridadSmtp,
    usuarioSmtp,
    passwordSmtp,
    emailRemitente,
    nombreRemitente,
    emailRespuesta: clientConfig?.emailRespuesta,
    firmalegalHabeasData: clientConfig?.firmalegalHabeasData
  };
}

// Encabezados de endurecimiento de seguridad HTTP para producción (OWASP Secure Headers)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Control de tasa de peticiones en memoria con depuración automática de registros expirados
const emailRateLimiter = new Map<string, { count: number; resetAt: number }>();
const MAX_EMAILS_PER_WINDOW = 20; // máx 20 envíos por minuto por IP/usuario
const WINDOW_MS = 60 * 1000;
const MAX_RATE_LIMIT_ENTRIES = 5000;

function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function pruneRateLimiter(now: number) {
  if (emailRateLimiter.size < MAX_RATE_LIMIT_ENTRIES) return;
  for (const [key, val] of emailRateLimiter.entries()) {
    if (now > val.resetAt) {
      emailRateLimiter.delete(key);
    }
  }
}

function rateLimitCheck(key: string): boolean {
  const now = Date.now();
  pruneRateLimiter(now);
  const record = emailRateLimiter.get(key);
  if (!record || now > record.resetAt) {
    emailRateLimiter.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (record.count >= MAX_EMAILS_PER_WINDOW) {
    return false;
  }
  record.count++;
  return true;
}

// Sanitizador de correos electrónicos y prevención de Inyección CRLF en cabeceras SMTP
const EMAIL_REGEX = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;
function isValidEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  if (trimmed.length > 254 || /[\r\n]/.test(trimmed)) return false;
  return EMAIL_REGEX.test(trimmed);
}

function sanitizeHeaderString(val: unknown, fallback: string = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\r\n"<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

app.use(express.json({ limit: '2mb' }));

/**
 * Helper para construir el transportador nodemailer con validación TLS estricta
 */
function crearTransporterSMTP(config: {
  servidorSmtp: string;
  puertoSmtp: number;
  seguridadSmtp: string;
  usuarioSmtp?: string;
  passwordSmtp?: string;
}) {
  const isSecure = config.puertoSmtp === 465 || config.seguridadSmtp === 'SSL';

  return nodemailer.createTransport({
    host: config.servidorSmtp,
    port: config.puertoSmtp,
    secure: isSecure,
    auth: config.usuarioSmtp && config.passwordSmtp
      ? {
          user: String(config.usuarioSmtp).trim(),
          pass: String(config.passwordSmtp).trim()
        }
      : undefined,
    tls: {
      // Validación estricta de certificados TLS para prevenir ataques Man-In-The-Middle
      rejectUnauthorized: true
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
}

/**
 * ENDPOINT: Probar conexión SMTP en vivo y enviar correo real de prueba (requiere sesión verificada)
 */
app.post('/api/probar-conexion-smtp', requireFirebaseAuth, requireAdminRole, async (req, res) => {
  const user = (req as express.Request & { firebaseUser?: VerifiedFirebaseToken }).firebaseUser;
  const rateKey = `${getClientIp(req)}:${user?.uid || 'anon'}`;
  if (!rateLimitCheck(rateKey)) {
    return res.status(429).json({
      success: false,
      message: 'Demasiadas solicitudes de envío. Por favor espere un momento antes de reintentar.'
    });
  }

  const { config: rawConfig, emailDestino } = req.body || {};
  const config = resolveSmtpConfigFromEnvAndRequest(rawConfig);

  if (!config.servidorSmtp || !isValidEmail(config.emailRemitente)) {
    return res.status(400).json({
      success: false,
      message: 'Faltan parámetros de configuración del servidor SMTP o email remitente inválido.'
    });
  }

  if (!isValidEmail(emailDestino)) {
    return res.status(400).json({
      success: false,
      message: 'Debe especificar un correo destinatario válido con formato estándar.'
    });
  }

  const targetCheck = await validateSmtpTarget(config.servidorSmtp, config.puertoSmtp);
  if (!targetCheck.ok) {
    return res.status(400).json({
      success: false,
      message: targetCheck.reason
    });
  }

  const emailRemitenteSeguro = config.emailRemitente.trim();
  const emailDestinoSeguro = emailDestino.trim();
  const emailRespuestaSeguro = isValidEmail(config.emailRespuesta)
    ? config.emailRespuesta.trim()
    : emailRemitenteSeguro;
  const nombreRemitenteSeguro = sanitizeHeaderString(config.nombreRemitente, 'Gestión Humana');
  const seguridadSmtpSegura = sanitizeHeaderString(config.seguridadSmtp, 'STARTTLS');
  const firmaLegalSegura = typeof config.firmalegalHabeasData === 'string'
    ? config.firmalegalHabeasData.slice(0, 1000)
    : 'Mensaje confidencial de acuerdo con la Ley 1581 de 2012 y el Código Sustantivo del Trabajo.';

  const logTimestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const logs: string[] = [];

  try {
    logs.push(`[${logTimestamp}] Conectando con servidor ${targetCheck.host}:${targetCheck.port}...`);

    const transporter = crearTransporterSMTP({
      servidorSmtp: targetCheck.host,
      puertoSmtp: targetCheck.port,
      seguridadSmtp: seguridadSmtpSegura,
      usuarioSmtp: config.usuarioSmtp,
      passwordSmtp: config.passwordSmtp
    });

    // 1. Verificar credenciales y handshake
    logs.push(`[${logTimestamp}] Verificando credenciales SMTP para "${sanitizeHeaderString(config.usuarioSmtp || emailRemitenteSeguro)}"...`);
    await transporter.verify();
    logs.push(`[${logTimestamp}] Handshake y autenticación SMTP completados con éxito (250 OK).`);

    // 2. Enviar correo real de prueba
    logs.push(`[${logTimestamp}] Despachando mensaje MIME multipart a <${emailDestinoSeguro}>...`);

    const remitenteFinal = `"${nombreRemitenteSeguro}" <${emailRemitenteSeguro}>`;

    const info = await transporter.sendMail({
      from: remitenteFinal,
      to: emailDestinoSeguro,
      replyTo: emailRespuestaSeguro,
      subject: `Prueba de Conexión de Correo Corporativo — ${nombreRemitenteSeguro}`,
      text: `Hola,\n\nEste es un correo oficial de confirmación generado por el Sistema de Gestión Humana y SG-SST.\n\nEl servidor SMTP (${targetCheck.host}:${targetCheck.port}) ha sido configurado y autenticado satisfactoriamente para despachar notificaciones con remitente "${remitenteFinal}".\n\nFecha y hora: ${logTimestamp}\n\nAtentamente,\nDirección de Gestión Humana\n${firmaLegalSegura}`,
      html: `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #8FA7D6; border-radius: 12px; overflow: hidden; background-color: #ffffff;">
          <div style="background-color: #18235C; padding: 24px; text-align: center; color: #ffffff;">
            <h1 style="margin: 0; font-size: 20px; font-weight: bold; color: #ffffff;">Prueba de Conexión Exitosa</h1>
            <p style="margin: 6px 0 0; font-size: 12px; color: #00FF00; font-weight: bold;">Buzón Corporativo Oficial Homologado</p>
          </div>
          <div style="padding: 24px; color: #282829; font-size: 13px; line-height: 1.6;">
            <p style="margin-top: 0;">Estimado(a) Administrador(a),</p>
            <p>Le confirmamos que la integración con su servidor de correo SMTP corporativo ha sido <strong>verificada y validada exitosamente</strong>.</p>
            <div style="background-color: #f8fafc; border-left: 4px solid #18235C; padding: 12px 16px; margin: 16px 0; border-radius: 0 8px 8px 0;">
              <p style="margin: 0; font-size: 12px;"><strong>Servidor Host:</strong> ${escapeHtml(targetCheck.host)}:${escapeHtml(targetCheck.port)}</p>
              <p style="margin: 4px 0 0; font-size: 12px;"><strong>Remitente Autorizado:</strong> ${escapeHtml(remitenteFinal)}</p>
              <p style="margin: 4px 0 0; font-size: 12px;"><strong>Cifrado:</strong> ${escapeHtml(seguridadSmtpSegura)}</p>
              <p style="margin: 4px 0 0; font-size: 12px;"><strong>Destinatario de Prueba:</strong> ${escapeHtml(emailDestinoSeguro)}</p>
            </div>
            <p>A partir de este momento, las notificaciones de activación de cuenta, solicitudes de EPP, constancias y alertas serán despachadas directamente desde este buzón oficial.</p>
            <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
            <p style="font-size: 10px; color: #64748b; margin-bottom: 0; line-height: 1.4;">
              ${escapeHtml(firmaLegalSegura)}
            </p>
          </div>
        </div>
      `
    });

    logs.push(`[${logTimestamp}] Servidor respondió: ${info.response || '250 Message queued'}`);
    logs.push(`[${logTimestamp}] Message ID: ${info.messageId}`);
    logs.push(`[${logTimestamp}] ¡CORREO REAL ENTREGADO SATISFACTORIAMENTE A ${emailDestinoSeguro}!`);

    return res.json({
      success: true,
      message: `¡Correo de prueba enviado exitosamente a ${emailDestinoSeguro}! Revise su bandeja de entrada (y spam).`,
      messageId: info.messageId,
      log: logs.join('\n')
    });
  } catch (error: any) {
    const errorMsg = error?.message || 'Error desconocido al conectar con el servidor SMTP';
    logs.push(`[${logTimestamp}] ERROR: ${errorMsg}`);

    let sugerencia = '';
    if (errorMsg.includes('Invalid login') || errorMsg.includes('BadCredentials') || errorMsg.includes('Username and Password not accepted')) {
      sugerencia = 'Si utiliza Gmail o Google Workspace con verificación en dos pasos (2FA), no use su contraseña habitual. Debe generar una "Contraseña de Aplicación" de 16 caracteres en myaccount.google.com -> Seguridad -> Contraseñas de aplicaciones.';
    } else if (errorMsg.includes('ETIMEDOUT') || errorMsg.includes('ECONNREFUSED')) {
      sugerencia = 'No se pudo establecer conexión con el puerto especificado. Intente con el puerto 587 (STARTTLS) o 465 (SSL).';
    }

    return res.status(500).json({
      success: false,
      message: `Error al enviar correo: ${errorMsg}${sugerencia ? `\n\n💡 Sugerencia: ${sugerencia}` : ''}`,
      log: logs.join('\n')
    });
  }
});

/**
 * ENDPOINT: Enviar cualquier correo institucional real (requiere sesión verificada)
 */
app.post('/api/enviar-correo-institucional', requireFirebaseAuth, requireAdminRole, async (req, res) => {
  const user = (req as express.Request & { firebaseUser?: VerifiedFirebaseToken }).firebaseUser;
  const rateKey = `${getClientIp(req)}:${user?.uid || 'anon'}`;
  if (!rateLimitCheck(rateKey)) {
    return res.status(429).json({
      success: false,
      message: 'Límite de tasa de despacho excedido. Por favor espere antes de enviar más correos.'
    });
  }

  const { config: rawConfig, destinatario, asunto, cuerpoTexto, cuerpoHtml } = req.body || {};
  const config = resolveSmtpConfigFromEnvAndRequest(rawConfig);

  if (!config.servidorSmtp || !isValidEmail(config.emailRemitente)) {
    return res.status(400).json({
      success: false,
      message: 'Faltan parámetros de configuración del buzón corporativo o remitente inválido.'
    });
  }

  if (!isValidEmail(destinatario)) {
    return res.status(400).json({
      success: false,
      message: 'Destinatario inválido con formato de correo estándar.'
    });
  }

  const targetCheck = await validateSmtpTarget(config.servidorSmtp, config.puertoSmtp);
  if (!targetCheck.ok) {
    return res.status(400).json({
      success: false,
      message: targetCheck.reason
    });
  }

  const emailRemitenteSeguro = config.emailRemitente.trim();
  const destinatarioSeguro = destinatario.trim();
  const nombreRemitenteSeguro = sanitizeHeaderString(config.nombreRemitente, 'Gestión Humana');
  const asuntoSeguro = sanitizeHeaderString(asunto, 'Notificación Institucional');
  const seguridadSmtpSegura = sanitizeHeaderString(config.seguridadSmtp, 'STARTTLS');
  const textoSeguro = typeof cuerpoTexto === 'string' ? cuerpoTexto : '';
  const htmlSeguro = cuerpoHtml
    ? sanitizeEmailHtml(cuerpoHtml)
    : `<div style="font-family: Arial, sans-serif; white-space: pre-wrap;">${escapeHtml(textoSeguro)}</div>`;

  try {
    const transporter = crearTransporterSMTP({
      servidorSmtp: targetCheck.host,
      puertoSmtp: targetCheck.port,
      seguridadSmtp: seguridadSmtpSegura,
      usuarioSmtp: config.usuarioSmtp,
      passwordSmtp: config.passwordSmtp
    });
    const remitenteFinal = `"${nombreRemitenteSeguro}" <${emailRemitenteSeguro}>`;

    const info = await transporter.sendMail({
      from: remitenteFinal,
      to: destinatarioSeguro,
      replyTo: isValidEmail(config.emailRespuesta) ? config.emailRespuesta.trim() : emailRemitenteSeguro,
      subject: asuntoSeguro,
      text: textoSeguro,
      html: htmlSeguro
    });

    return res.json({
      success: true,
      messageId: info.messageId,
      message: `Correo despachado correctamente a ${destinatarioSeguro}`
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: error?.message || 'Error al despachar el correo institucional'
    });
  }
});

app.all('/api/*', (_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Ruta de API no encontrada en el servidor.'
  });
});

/**
 * Montaje de Vite en desarrollo o archivos estáticos en producción
 */
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    // Evitar que navegadores con un dev-sw.js previo queden atrapados en caché obsoleta o bucles de recarga
    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.send(`self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
  })());
});`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: ['.run.app', '.usercontent.goog', '.googleusercontent.com', 'localhost', '127.0.0.1']
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist'), {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.webmanifest')) {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        } else if (filePath.endsWith('sw.js')) {
          res.setHeader('Service-Worker-Allowed', '/');
        }
      }
    }));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Servidor ejecutándose en http://0.0.0.0:${PORT} (Modo: ${isProd ? 'Producción' : 'Desarrollo'})`);
  });
}

startServer().catch(err => {
  console.error('Error al iniciar el servidor:', err);
});
