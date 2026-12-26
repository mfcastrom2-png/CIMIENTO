import { ControlVacacionesEmpleado, SolicitudVacacionDetalle, UsuarioSistema } from '../types';
import { esPerfilSoloLectura, isModoSoloLecturaActivo } from './soloLecturaUtils';

export const PERIODOS_VACACIONES_SUGERIDOS = [
  '2022 - 2023',
  '2023 - 2024',
  '2024 - 2025',
  '2025 - 2026',
  '2026 - 2027'
];

export const ESTADOS_PERIODO_VACACIONES: Array<{
  value: SolicitudVacacionDetalle['estado'];
  label: string;
}> = [
  { value: 'Pendiente', label: 'Pendiente de Aprobación' },
  { value: 'Aprobada', label: 'Programada / Aprobada' },
  { value: 'Disfrutada', label: 'Disfrutada' },
  { value: 'Rechazada', label: 'Rechazada / Aplazada' }
];

/**
 * Determina si el usuario autenticado puede editar periodos disfrutados,
 * programados o saldos de vacaciones (exclusivo Administrador y Gestor de Talento Humano).
 */
export const puedeEditarPeriodosVacaciones = (
  currentUser?: UsuarioSistema | null,
  isSuperAdmin?: boolean,
  esSoloLecturaExterno?: boolean
): boolean => {
  const soloLectura =
    esSoloLecturaExterno !== undefined
      ? esSoloLecturaExterno
      : esPerfilSoloLectura(currentUser) || isModoSoloLecturaActivo();

  if (soloLectura) return false;

  return Boolean(
    isSuperAdmin ||
      currentUser?.rol === 'superadmin' ||
      currentUser?.rol === 'admin_gh'
  );
};

/**
 * Clasifica el semáforo legal según días pendientes acumulados (Art. 190 CST).
 */
export const calcularEstadoAlertaVacaciones = (
  diasPendientes: number
): ControlVacacionesEmpleado['estadoAlerta'] => {
  if (diasPendientes >= 30) return 'Crítico (≥ 2 periodos)';
  if (diasPendientes >= 15) return '1 periodo';
  return 'Al día';
};

/**
 * Redondea valores numéricos de días de vacaciones a 2 decimales.
 */
export const redondearDiasVacaciones = (valor: number): number => {
  if (!Number.isFinite(valor)) return 0;
  return Math.round(Math.max(0, valor) * 100) / 100;
};

/**
 * Calcula fecha de finalización / reintegro sumando días hábiles (omitiendo domingos)
 * a partir de la fecha de inicio en formato YYYY-MM-DD.
 */
export const calcularFechasRetornoVacaciones = (
  fechaInicioStr: string,
  diasHabiles: number
): { fechaFin: string; fechaReintegro: string; diasCalendario: number } => {
  const partes = (fechaInicioStr || '').split('-');
  if (partes.length !== 3 || !Number.isFinite(diasHabiles) || diasHabiles <= 0) {
    return {
      fechaFin: fechaInicioStr,
      fechaReintegro: fechaInicioStr,
      diasCalendario: Math.max(0, Math.round(diasHabiles || 0))
    };
  }

  const y = parseInt(partes[0], 10);
  const m = parseInt(partes[1], 10) - 1;
  const d = parseInt(partes[2], 10);
  const inicio = new Date(y, m, d);
  const retorno = new Date(y, m, d);

  const diasEnteros = Math.ceil(diasHabiles);
  let contados = 0;
  let guard = 0;
  while (contados < diasEnteros && guard < 365) {
    retorno.setDate(retorno.getDate() + 1);
    if (retorno.getDay() !== 0) {
      contados++;
    }
    guard++;
  }

  const toYMD = (dt: Date) => {
    const yy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
  };

  const fechaFin = toYMD(retorno);
  const diasCalendario = Math.max(
    diasEnteros,
    Math.round((retorno.getTime() - inicio.getTime()) / (1000 * 60 * 60 * 24))
  );

  return { fechaFin, fechaReintegro: fechaFin, diasCalendario };
};

const esEstadoDescontado = (estado: SolicitudVacacionDetalle['estado']): boolean =>
  estado === 'Aprobada' || estado === 'Disfrutada';

const esEstadoEnSolicitud = (estado: SolicitudVacacionDetalle['estado']): boolean =>
  estado === 'Pendiente';

/**
 * Recalcula el control de vacaciones de un colaborador al editar manualmente
 * los días disfrutados, en solicitud o el último periodo disfrutado.
 */
export const aplicarEdicionControlVacaciones = (
  control: ControlVacacionesEmpleado,
  params: {
    diasDisfrutadosAcumulados: number;
    diasEnSolicitud: number;
    ultimoPeriodoDisfrutado?: string;
    salarioMensual: number;
  }
): ControlVacacionesEmpleado => {
  const diasDisfrutados = redondearDiasVacaciones(params.diasDisfrutadosAcumulados);
  const diasEnSolicitud = redondearDiasVacaciones(params.diasEnSolicitud);
  const diasPendientes = redondearDiasVacaciones(control.diasVacacionesCausados - diasDisfrutados);
  const periodosAcumulados = redondearDiasVacaciones(diasPendientes / 15);
  const provisionAcumuladaCOP = Math.round((params.salarioMensual / 30) * diasPendientes);

  const ultimoPeriodoLimpio = (params.ultimoPeriodoDisfrutado ?? '').trim();

  return {
    ...control,
    diasDisfrutadosAcumulados: diasDisfrutados,
    diasEnSolicitud,
    diasPendientesDisfrute: diasPendientes,
    periodosAcumulados,
    estadoAlerta: calcularEstadoAlertaVacaciones(diasPendientes),
    provisionAcumuladaCOP,
    ultimoPeriodoDisfrutado:
      ultimoPeriodoLimpio ||
      (diasDisfrutados > 0 ? `${Math.floor(diasDisfrutados / 15)} periodo(s)` : 'Ninguno')
  };
};

/**
 * Aplica el diferencial contable sobre el control de un colaborador cuando se edita
 * o elimina una solicitud / periodo de vacaciones existente (disfrutado, programado o pendiente).
 */
export const aplicarCambioSolicitudEnControl = (
  control: ControlVacacionesEmpleado,
  anterior: Pick<SolicitudVacacionDetalle, 'estado' | 'diasHabiles'>,
  nueva: Pick<SolicitudVacacionDetalle, 'estado' | 'diasHabiles' | 'periodoCorrespondiente'> | null,
  salarioMensual: number
): ControlVacacionesEmpleado => {
  const viejoDisfrutado = esEstadoDescontado(anterior.estado) ? anterior.diasHabiles : 0;
  const nuevoDisfrutado = nueva && esEstadoDescontado(nueva.estado) ? nueva.diasHabiles : 0;

  const viejoEnSolicitud = esEstadoEnSolicitud(anterior.estado) ? anterior.diasHabiles : 0;
  const nuevoEnSolicitud = nueva && esEstadoEnSolicitud(nueva.estado) ? nueva.diasHabiles : 0;

  const diasDisfrutados = redondearDiasVacaciones(
    control.diasDisfrutadosAcumulados + (nuevoDisfrutado - viejoDisfrutado)
  );
  const diasEnSolicitud = redondearDiasVacaciones(
    (control.diasEnSolicitud || 0) + (nuevoEnSolicitud - viejoEnSolicitud)
  );

  const ultimoPeriodo =
    nueva && esEstadoDescontado(nueva.estado) && nueva.periodoCorrespondiente?.trim()
      ? nueva.periodoCorrespondiente.trim()
      : control.ultimoPeriodoDisfrutado;

  return aplicarEdicionControlVacaciones(control, {
    diasDisfrutadosAcumulados: diasDisfrutados,
    diasEnSolicitud,
    ultimoPeriodoDisfrutado: ultimoPeriodo,
    salarioMensual
  });
};

/**
 * Calcula el valor estimado de remuneración de vacaciones según Art. 192 CST
 * (último salario ordinario mensual / 30 * días hábiles solicitados).
 */
export const calcularValorEstimadoVacaciones = (
  salarioMensual: number,
  diasHabiles: number
): number => {
  if (!Number.isFinite(salarioMensual) || salarioMensual <= 0) return 0;
  if (!Number.isFinite(diasHabiles) || diasHabiles <= 0) return 0;
  return Math.round((salarioMensual / 30) * diasHabiles);
};

/**
 * Estima días hábiles (omitiendo domingos) entre dos fechas YYYY-MM-DD.
 */
export const calcularDiasHabilesEntreFechas = (
  inicioStr: string,
  finStr: string
): number => {
  if (!inicioStr || !finStr) return 1;
  const pIni = inicioStr.split('-');
  const pFin = finStr.split('-');
  if (pIni.length !== 3 || pFin.length !== 3) return 1;
  const inicio = new Date(Number(pIni[0]), Number(pIni[1]) - 1, Number(pIni[2]));
  const fin = new Date(Number(pFin[0]), Number(pFin[1]) - 1, Number(pFin[2]));
  if (isNaN(inicio.getTime()) || isNaN(fin.getTime()) || fin < inicio) return 1;

  let count = 0;
  const cursor = new Date(inicio);
  let guard = 0;
  while (cursor <= fin && guard < 365) {
    if (cursor.getDay() !== 0) count++;
    cursor.setDate(cursor.getDate() + 1);
    guard++;
  }
  return Math.max(1, count);
};

/**
 * Extrae metadatos (días hábiles y periodo) del texto de motivo generado al radicar vacaciones.
 */
export const extraerMetaVacacionesDesdeMotivo = (
  motivo?: string
): { diasHabiles?: number; periodo?: string } => {
  if (!motivo) return {};
  const matchDias = motivo.match(/\((\d+(?:\.\d+)?)\s*d[ií]as?\s*h[aá]biles?\)/i);
  const matchPeriodo = motivo.match(/Periodo\s+(\d{4}\s*-\s*\d{4})/i);
  return {
    diasHabiles: matchDias ? Number(matchDias[1]) : undefined,
    periodo: matchPeriodo ? matchPeriodo[1].replace(/\s*-\s*/, ' - ') : undefined
  };
};

/**
 * Mapea el estado de una solicitud general (Firestore) al estado operativo de vacaciones.
 */
export const mapearEstadoGeneralAVacaciones = (
  estado: string
): SolicitudVacacionDetalle['estado'] => {
  if (estado === 'Aprobada') return 'Aprobada';
  if (estado === 'Rechazada') return 'Rechazada';
  if (estado === 'Disfrutada') return 'Disfrutada';
  return 'Pendiente';
};

/**
 * Combina solicitudes locales de vacaciones con solicitudes de tipo "Vacaciones"
 * provenientes de Firestore (otros dispositivos o módulo Solicitudes & Permisos).
 */
export const sincronizarSolicitudesVacacionesGenerales = (
  locales: SolicitudVacacionDetalle[],
  generales: Array<{
    id: string;
    empleadoId: string;
    empleadoNombre?: string;
    tipo: string;
    inicio: string;
    fin: string;
    motivo?: string;
    estado: string;
    fechaCreacion?: string;
    fechaDecision?: string | null;
    comentario?: string;
    decisorId?: string | null;
  }> = [],
  empleados: Array<{ id: string; nombre: string }> = []
): SolicitudVacacionDetalle[] => {
  const empMap = new Map(empleados.map(e => [e.id, e.nombre]));
  const vacGenerales = generales.filter(s => s.tipo === 'Vacaciones');
  if (vacGenerales.length === 0) return locales;

  const generalesMap = new Map(vacGenerales.map(s => [s.id, s]));

  // 1. Actualizar estado en locales si la solicitud general fue aprobada/rechazada desde otro módulo
  const localesActualizadas = locales.map(loc => {
    const gen = generalesMap.get(loc.id);
    if (!gen) return loc;
    const estadoGen = mapearEstadoGeneralAVacaciones(gen.estado);
    if (loc.estado === 'Disfrutada') return loc;
    if (loc.estado === estadoGen) return loc;
    return {
      ...loc,
      estado: estadoGen,
      fechaAprobacion: gen.fechaDecision || loc.fechaAprobacion,
      motivoRechazo: estadoGen === 'Rechazada' ? (gen.comentario || loc.motivoRechazo) : loc.motivoRechazo
    };
  });

  const idsExistentes = new Set(localesActualizadas.map(l => l.id));

  // 2. Incorporar solicitudes de vacaciones creadas en Firestore que no existan localmente
  const nuevasDesdeFirestore: SolicitudVacacionDetalle[] = vacGenerales
    .filter(gen => !idsExistentes.has(gen.id))
    .map(gen => {
      const meta = extraerMetaVacacionesDesdeMotivo(gen.motivo);
      const diasHabiles = meta.diasHabiles || calcularDiasHabilesEntreFechas(gen.inicio, gen.fin);
      const pIni = (gen.inicio || '').split('-');
      const pFin = (gen.fin || '').split('-');
      let diasCalendario = diasHabiles;
      if (pIni.length === 3 && pFin.length === 3) {
        const dtIni = new Date(Number(pIni[0]), Number(pIni[1]) - 1, Number(pIni[2]));
        const dtFin = new Date(Number(pFin[0]), Number(pFin[1]) - 1, Number(pFin[2]));
        if (!isNaN(dtIni.getTime()) && !isNaN(dtFin.getTime()) && dtFin >= dtIni) {
          diasCalendario = Math.max(1, Math.round((dtFin.getTime() - dtIni.getTime()) / (1000 * 60 * 60 * 24)));
        }
      }
      const estado = mapearEstadoGeneralAVacaciones(gen.estado);
      const anioIni = pIni[0] ? Number(pIni[0]) : 2026;
      return {
        id: gen.id,
        empleadoId: gen.empleadoId,
        empleadoNombre: gen.empleadoNombre || empMap.get(gen.empleadoId) || 'Colaborador',
        fechaSolicitud: gen.fechaCreacion || gen.inicio || new Date().toISOString().split('T')[0],
        fechaInicio: gen.inicio,
        fechaFin: gen.fin,
        fechaReintegro: gen.fin,
        diasHabiles,
        diasCalendario,
        periodoCorrespondiente: meta.periodo || `${anioIni - 1} - ${anioIni}`,
        estado,
        reemplazoCargo: '',
        aprobadoPor: estado === 'Aprobada' ? (gen.decisorId || 'Administrador de Nómina / GH') : undefined,
        fechaAprobacion: estado === 'Aprobada' ? (gen.fechaDecision || undefined) : undefined,
        liquidadoEnNomina: false,
        motivoRechazo: estado === 'Rechazada' ? gen.comentario : undefined
      };
    });

  return [...nuevasDesdeFirestore, ...localesActualizadas];
};

