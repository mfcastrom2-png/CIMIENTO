import { EstadoSolicitud, Solicitud, UsuarioSistema } from '../types';

export const ESTADOS_SOLICITUD_PENDIENTES: ReadonlySet<string> = new Set([
  'Pendiente',
  'Radicada',
  'En Revisión'
]);

/**
 * Indica si una solicitud requiere revisión o aprobación por parte de GH / Administración.
 * Incluye 'Pendiente', 'Radicada' y 'En Revisión' para unificar los conteos entre módulos.
 */
export function esSolicitudPendiente(estado?: EstadoSolicitud | string | null): boolean {
  if (!estado) return false;
  return ESTADOS_SOLICITUD_PENDIENTES.has(estado);
}

/**
 * Indica si una solicitud corresponde a vacaciones, las cuales se gestionan y aprueban
 * exclusivamente en el módulo de Control de Vacaciones.
 */
export function esSolicitudDeVacaciones(solicitud?: Pick<Solicitud, 'tipo'> | null): boolean {
  return (solicitud?.tipo || '').trim().toLowerCase() === 'vacaciones';
}

/**
 * Filtra una lista de solicitudes excluyendo las de tipo Vacaciones para evitar redundancia
 * en la bandeja general de Solicitudes.
 */
export function filtrarSolicitudesSinVacaciones<T extends Pick<Solicitud, 'tipo'>>(lista: T[]): T[] {
  return lista.filter(s => !esSolicitudDeVacaciones(s));
}

/**
 * Normaliza un correo electrónico para comparaciones exactas en Firestore (case-sensitive).
 */
export function normalizarEmailSolicitud(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

/**
 * Genera un identificador único sin riesgo de colisión para nuevas solicitudes de vacaciones.
 */
export function generarIdSolicitudVacaciones(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `vac-sol-${Date.now()}-${randomPart}`;
}

/**
 * Genera un identificador único sin riesgo de colisión para solicitudes generales.
 */
export function generarIdSolicitudGeneral(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `sol-${Date.now()}-${randomPart}`;
}

/**
 * Determina si un usuario tiene permisos administrativos para aprobar/rechazar
 * solicitudes laborales generales (coherente con firestore.rules: isAdmin).
 */
export function puedeAprobarSolicitudesGenerales(
  currentUser?: UsuarioSistema | null,
  isSuperAdmin?: boolean
): boolean {
  if (!currentUser && !isSuperAdmin) return false;
  if (currentUser?.rol === 'asesor_externo') return false;
  return Boolean(
    isSuperAdmin ||
      currentUser?.rol === 'superadmin' ||
      currentUser?.rol === 'admin_gh'
  );
}

/**
 * Ordena solicitudes de la más reciente a la más antigua usando fechaCreacion, inicio e id.
 */
export function ordenarSolicitudesRecientes<
  T extends Pick<Solicitud, 'id' | 'fechaCreacion' | 'inicio'>
>(lista: T[]): T[] {
  return [...lista].sort((a, b) => {
    const fechaA = a.fechaCreacion || a.inicio || '';
    const fechaB = b.fechaCreacion || b.inicio || '';
    if (fechaA !== fechaB) {
      return fechaB.localeCompare(fechaA);
    }
    return (b.id || '').localeCompare(a.id || '');
  });
}

/**
 * Fusiona múltiples listas de solicitudes eliminando duplicados por id
 * y ordenándolas de la más reciente a la más antigua.
 */
export function fusionarSolicitudesUnicas(listas: Solicitud[][]): Solicitud[] {
  const mapa = new Map<string, Solicitud>();
  for (const lista of listas) {
    for (const item of lista) {
      if (!item || !item.id) continue;
      mapa.set(item.id, item);
    }
  }
  return ordenarSolicitudesRecientes(Array.from(mapa.values()));
}
