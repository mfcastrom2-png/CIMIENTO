import { RolSistema, UsuarioSistema } from '../types';

export interface RegistroIndiceAccesoColaborador {
  documento: string;
  email: string;
  rol: RolSistema;
  estado: 'activo' | 'inactivo' | 'bloqueado';
  updatedAt: string;
}

export interface ResultadoEvaluacionAccesoCedula {
  encontrado: boolean;
  permitido: boolean;
  email?: string;
  motivo?: 'not_found' | 'role_not_allowed' | 'inactive' | 'missing_email';
  mensaje?: string;
}

export const MENSAJE_SOLO_COLABORADORES_CEDULA =
  'El ingreso con número de cédula como usuario está habilitado únicamente para usuarios de colaboradores. Por favor ingrese con su correo electrónico.';

/**
 * Normaliza un número de documento/cédula para usarlo como identificador de acceso.
 * Elimina prefijos comunes (CC, C.C., TI, CE, etc.), puntos, guiones y espacios.
 */
export function normalizarDocumentoLogin(documento?: string | null): string {
  if (!documento) return '';
  const raw = String(documento).trim();
  if (!raw || raw === '—' || raw === '-') return '';

  const sinPrefijo = raw.replace(/^(c\.?c\.?|t\.?i\.?|c\.?e\.?|n\.?i\.?t\.?|p\.?p\.?t\.?|p\.?e\.?p\.?|p\.?a\.?s\.?)\s*[:.-]?\s*/i, '');
  const limpio = sinPrefijo.replace(/[^0-9a-zA-Z]/g, '').toLowerCase();

  if (limpio.length < 3 || limpio.length > 64) {
    return '';
  }
  return limpio;
}

/**
 * Determina si la entrada escrita en el campo de usuario corresponde a un correo electrónico.
 */
export function esEntradaCorreoElectronico(entrada?: string | null): boolean {
  return Boolean(entrada && entrada.trim().includes('@'));
}

/**
 * Enmascara parcialmente un correo electrónico para mostrar mensajes de restablecimiento seguros.
 */
export function enmascararCorreoParaRecuperacion(email: string): string {
  const clean = (email || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

/**
 * Verifica si un correo corresponde al correo sintético generado automáticamente sin email real.
 */
export function esCorreoSinteticoColaborador(email: string, cedulaNorm: string): boolean {
  const clean = (email || '').trim().toLowerCase();
  return Boolean(cedulaNorm && clean === `${cedulaNorm}@bgroup.com.co`);
}

/**
 * Construye el registro del índice de acceso `/acceso_colaboradores/{docId}`.
 * Por seguridad y privacidad (PII Isolation), los perfiles que NO son colaboradores
 * almacenan `email: ''` para no exponer correos administrativos o de asesores.
 */
export function construirRegistroIndiceAcceso(
  usuario: Pick<UsuarioSistema, 'documento' | 'email' | 'rol' | 'estado'>
): { docId: string; payload: RegistroIndiceAccesoColaborador } | null {
  const docId = normalizarDocumentoLogin(usuario.documento);
  if (!docId) return null;

  const rol: RolSistema = (usuario.rol as RolSistema) || 'empleado';
  const emailLimpio = (usuario.email || '').trim().toLowerCase();
  const estadoRaw = (usuario.estado || 'activo').trim().toLowerCase();
  const estado: 'activo' | 'inactivo' | 'bloqueado' =
    estadoRaw === 'inactivo'
      ? 'inactivo'
      : estadoRaw === 'bloqueado'
      ? 'bloqueado'
      : 'activo';

  return {
    docId,
    payload: {
      documento: docId,
      email: rol === 'empleado' ? emailLimpio : '',
      rol,
      estado,
      updatedAt: new Date().toISOString()
    }
  };
}

/**
 * Evalúa si un registro del índice permite el inicio de sesión usando la cédula como usuario.
 * Únicamente se autoriza cuando el perfil tiene rol `empleado` (colaborador) y estado `activo`.
 */
export function evaluarAccesoPorCedula(
  registro: Partial<RegistroIndiceAccesoColaborador> | null | undefined
): ResultadoEvaluacionAccesoCedula {
  if (!registro) {
    return {
      encontrado: false,
      permitido: false,
      motivo: 'not_found'
    };
  }

  if (registro.rol !== 'empleado') {
    return {
      encontrado: true,
      permitido: false,
      motivo: 'role_not_allowed',
      mensaje: MENSAJE_SOLO_COLABORADORES_CEDULA
    };
  }

  const estado = (registro.estado || 'activo').trim().toLowerCase();
  if (estado !== 'activo') {
    return {
      encontrado: true,
      permitido: false,
      motivo: 'inactive',
      mensaje: 'La cuenta no tiene un perfil activo autorizado. Contacte a Gestión Humana.'
    };
  }

  const email = (registro.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return {
      encontrado: true,
      permitido: false,
      motivo: 'missing_email',
      mensaje: 'La cuenta de colaborador no tiene un correo asociado válido para autenticación. Contacte a Gestión Humana.'
    };
  }

  return {
    encontrado: true,
    permitido: true,
    email
  };
}

/**
 * Genera una contraseña temporal robusta de 12 caracteres usando CSPRNG
 * (sin credenciales fijas o predecibles en el código fuente).
 */
export function generarPasswordTemporalSeguro(longitud: number = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%*-_';
  const all = upper + lower + digits + symbols;
  const targetLen = Math.max(10, Math.min(32, longitud));

  const randomIndex = (max: number): number => {
    const arr = new Uint32Array(1);
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const chars = [
    upper[randomIndex(upper.length)],
    lower[randomIndex(lower.length)],
    digits[randomIndex(digits.length)],
    symbols[randomIndex(symbols.length)]
  ];

  while (chars.length < targetLen) {
    chars.push(all[randomIndex(all.length)]);
  }

  // Mezcla Fisher-Yates con CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join('');
}

