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
/**
 * Elimina solicitudes de vacaciones duplicadas por ID, conservando el registro más completo
 * (p. ej., cobertura/reemplazo o datos de aprobación/rechazo ya cargados).
 */
export const deduplicarSolicitudesVacaciones = (
  lista: SolicitudVacacionDetalle[] = []
): SolicitudVacacionDetalle[] => {
  const mapa = new Map<string, SolicitudVacacionDetalle>();
  const orden: string[] = [];

  const esEstadoAprobado = (estado: SolicitudVacacionDetalle['estado']): boolean =>
    estado === 'Aprobada' || estado === 'Disfrutada';

  for (const item of lista) {
    if (!item || !item.id) continue;
    const existente = mapa.get(item.id);
    if (!existente) {
      mapa.set(item.id, item);
      orden.push(item.id);
    } else {
      const estadoFinal: SolicitudVacacionDetalle['estado'] = item.estado || existente.estado;
      const estaAprobada = esEstadoAprobado(estadoFinal);
      mapa.set(item.id, {
        ...existente,
        ...item,
        estado: estadoFinal,
        reemplazoCargo: existente.reemplazoCargo || item.reemplazoCargo,
        reemplazoEmpleadoId: existente.reemplazoEmpleadoId || item.reemplazoEmpleadoId,
        aprobadoPor: estaAprobada ? (item.aprobadoPor || existente.aprobadoPor) : undefined,
        fechaAprobacion: estaAprobada ? (item.fechaAprobacion || existente.fechaAprobacion) : undefined,
        motivoRechazo: estadoFinal === 'Rechazada' ? (item.motivoRechazo || existente.motivoRechazo) : undefined,
        valorPagadoCOP: existente.valorPagadoCOP ?? item.valorPagadoCOP
      });
    }
  }

  return orden.map(id => mapa.get(id)!);
};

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
  const localesUnicas = deduplicarSolicitudesVacaciones(locales);
  const empMap = new Map(empleados.map(e => [e.id, e.nombre]));
  const vacGenerales = generales.filter(s => s.tipo === 'Vacaciones');
  if (vacGenerales.length === 0) return localesUnicas;

  const generalesMap = new Map<string, (typeof vacGenerales)[number]>();
  for (const gen of vacGenerales) {
    if (gen?.id && !generalesMap.has(gen.id)) {
      generalesMap.set(gen.id, gen);
    }
  }
  const vacGeneralesUnicas = Array.from(generalesMap.values());

  // 1. Actualizar estado en locales según la fuente oficial (/solicitudes) y depurar metadatos incoherentes
  const localesActualizadas = localesUnicas.map(loc => {
    const gen = generalesMap.get(loc.id);
    if (!gen) return loc;
    const estadoGen = mapearEstadoGeneralAVacaciones(gen.estado);
    if (loc.estado === 'Disfrutada') return loc;

    if (estadoGen === 'Pendiente') {
      if (loc.estado === 'Pendiente' && !loc.aprobadoPor && !loc.fechaAprobacion && !loc.motivoRechazo) {
        return loc;
      }
      return {
        ...loc,
        estado: 'Pendiente' as const,
        aprobadoPor: undefined,
        fechaAprobacion: undefined,
        motivoRechazo: undefined
      };
    }

    if (estadoGen === 'Rechazada') {
      const motivoFinal = gen.comentario || loc.motivoRechazo;
      if (loc.estado === 'Rechazada' && !loc.aprobadoPor && !loc.fechaAprobacion && loc.motivoRechazo === motivoFinal) {
        return loc;
      }
      return {
        ...loc,
        estado: 'Rechazada' as const,
        aprobadoPor: undefined,
        fechaAprobacion: undefined,
        motivoRechazo: motivoFinal
      };
    }

    if (loc.estado === estadoGen) return loc;
    return {
      ...loc,
      estado: estadoGen,
      aprobadoPor: loc.aprobadoPor || gen.decisorId || 'Administrador de Nómina / GH',
      fechaAprobacion: gen.fechaDecision || loc.fechaAprobacion,
      motivoRechazo: undefined
    };
  });

  const idsExistentes = new Set(localesActualizadas.map(l => l.id));

  // 2. Incorporar solicitudes de vacaciones creadas en Firestore que no existan localmente
  const nuevasDesdeFirestore: SolicitudVacacionDetalle[] = vacGeneralesUnicas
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

  return deduplicarSolicitudesVacaciones([...nuevasDesdeFirestore, ...localesActualizadas]);
};

export const IDS_SEMILLA_VACACIONES_DEMO: ReadonlySet<string> = new Set([
  'vac-sol-01',
  'vac-sol-02',
  'vac-sol-03'
]);

/**
 * Identifica si una solicitud de vacaciones corresponde a datos semilla de demostración.
 */
export const esSolicitudVacacionMock = (id?: string | null): boolean => {
  if (!id) return false;
  return IDS_SEMILLA_VACACIONES_DEMO.has(id);
};

/**
 * Resguarda localStorage impidiendo que una carga vacía transitoria (p. ej. tras
 * una actualización o recarga antes de recibir datos de la nube) borre el historial real.
 */
export const debePersistirSolicitudesLocal = (
  valorActualRaw: string | null,
  nuevasSolicitudes: SolicitudVacacionDetalle[],
  esBorradoExplicito: boolean = false
): boolean => {
  if (nuevasSolicitudes.length > 0) return true;
  if (esBorradoExplicito) return true;
  if (!valorActualRaw) return false;
  try {
    const parsed = JSON.parse(valorActualRaw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return false;
    }
  } catch {
    return false;
  }
  return false;
};

/**
 * Fusiona los controles de saldo (locales y de Firestore) preservando ajustes
 * manuales de días disfrutados, programados y último periodo sin reiniciarlos a cero.
 */
export const fusionarControlesVacaciones = (
  locales: ControlVacacionesEmpleado[],
  nube: ControlVacacionesEmpleado[]
): ControlVacacionesEmpleado[] => {
  if (!nube || nube.length === 0) return locales;
  const map = new Map<string, ControlVacacionesEmpleado>();
  for (const loc of locales) {
    if (loc?.empleadoId) map.set(loc.empleadoId, loc);
  }
  for (const rem of nube) {
    if (!rem?.empleadoId) continue;
    const existing = map.get(rem.empleadoId);
    if (!existing) {
      map.set(rem.empleadoId, rem);
    } else {
      map.set(rem.empleadoId, {
        ...existing,
        ...rem,
        diasDisfrutadosAcumulados:
          rem.diasDisfrutadosAcumulados > 0 || existing.diasDisfrutadosAcumulados === 0
            ? rem.diasDisfrutadosAcumulados
            : existing.diasDisfrutadosAcumulados,
        diasEnSolicitud:
          rem.diasEnSolicitud !== undefined ? rem.diasEnSolicitud : existing.diasEnSolicitud,
        ultimoPeriodoDisfrutado:
          rem.ultimoPeriodoDisfrutado && rem.ultimoPeriodoDisfrutado !== 'Ninguno'
            ? rem.ultimoPeriodoDisfrutado
            : existing.ultimoPeriodoDisfrutado || rem.ultimoPeriodoDisfrutado
      });
    }
  }
  return Array.from(map.values());
};

/**
 * Fusiona de forma no destructiva el historial de vacaciones desde localStorage,
 * la colección dedicada /vacaciones y la colección general /solicitudes (tipo 'Vacaciones').
 * Ningún registro real se elimina por paginación o vista parcial de empleados.
 */
export const fusionarHistorialVacaciones = (
  locales: SolicitudVacacionDetalle[] = [],
  nubeVacaciones: SolicitudVacacionDetalle[] = [],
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
  // Prioridad de metadatos ricos: locales + nubeVacaciones (la nube gana en campos presentes)
  const combinadasDetalle = deduplicarSolicitudesVacaciones([
    ...locales,
    ...nubeVacaciones
  ]).map(item => {
    const loc = locales.find(l => l.id === item.id);
    const rem = nubeVacaciones.find(n => n.id === item.id);
    if (!loc || !rem) return item;
    // Nunca degradar 'Disfrutada' a un estado anterior por un documento desactualizado
    const estadoFinal: SolicitudVacacionDetalle['estado'] =
      loc.estado === 'Disfrutada' || rem.estado === 'Disfrutada'
        ? 'Disfrutada'
        : rem.estado || loc.estado;
    const estaAprobada = estadoFinal === 'Aprobada' || estadoFinal === 'Disfrutada';
    return {
      ...loc,
      ...rem,
      estado: estadoFinal,
      reemplazoCargo: rem.reemplazoCargo || loc.reemplazoCargo,
      reemplazoEmpleadoId: rem.reemplazoEmpleadoId || loc.reemplazoEmpleadoId,
      aprobadoPor: estaAprobada ? (rem.aprobadoPor || loc.aprobadoPor) : undefined,
      fechaAprobacion: estaAprobada ? (rem.fechaAprobacion || loc.fechaAprobacion) : undefined,
      motivoRechazo: estadoFinal === 'Rechazada' ? (rem.motivoRechazo || loc.motivoRechazo) : undefined,
      liquidadoEnNomina: Boolean(rem.liquidadoEnNomina || loc.liquidadoEnNomina),
      valorPagadoCOP: rem.valorPagadoCOP ?? loc.valorPagadoCOP
    };
  });

  // Incorporar y sincronizar estado con /solicitudes (tipo === 'Vacaciones')
  return sincronizarSolicitudesVacacionesGenerales(combinadasDetalle, generales, empleados);
};

export interface EventoAuditoriaResumenVacaciones {
  id: string;
  timestamp: string;
  accion: string;
  entidad: string;
  entidadId: string;
  detalle: string;
  usuarioNombre: string;
}

/**
 * Filtra eventos de auditoría relacionados con vacaciones (solo lectura para trazabilidad).
 */
export const extraerEventosVacacionesAuditoria = (
  eventos: Array<{
    id?: string;
    timestamp?: string;
    accion?: string;
    entidad?: string;
    entidadId?: string;
    detalle?: string;
    usuario?: { nombre?: string; email?: string };
  }> = []
): EventoAuditoriaResumenVacaciones[] => {
  return eventos
    .filter(ev => {
      const texto = `${ev.entidad || ''} ${ev.entidadId || ''} ${ev.detalle || ''}`.toLowerCase();
      return texto.includes('vacacion') || texto.includes('vac-sol-');
    })
    .map(ev => ({
      id: ev.id || '',
      timestamp: ev.timestamp || '',
      accion: ev.accion || 'EVENTO',
      entidad: ev.entidad || '',
      entidadId: ev.entidadId || '—',
      detalle: ev.detalle || '',
      usuarioNombre: ev.usuario?.nombre || ev.usuario?.email || 'Sistema'
    }))
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
};

/**
 * Reconstruye un control de vacaciones usando un corte de saldos iniciales real
 * (vacacionesDiasPendientes al corte fechaCorteSaldos).
 * Solo aplica si el colaborador tiene un registro en saldos_iniciales.
 */
export const reconstruirControlDesdeSaldoInicial = (
  controlBase: ControlVacacionesEmpleado,
  saldoInicial: {
    vacacionesDiasPendientes: number;
    fechaCorteSaldos?: string;
    vacacionesValorAcumuladoCOP?: number;
  },
  salarioMensual: number,
  calcularDiasLaboradosFn: (fechaIngreso: string, fechaCorte?: string) => number
): {
  control: ControlVacacionesEmpleado;
  diasCausadosAlCorte: number;
  diasDisfrutadosReconstruidos: number;
  pendientesReportados: number;
  fechaCorte: string;
} => {
  const fechaCorte = saldoInicial.fechaCorteSaldos || new Date().toISOString().slice(0, 10);
  const diasLabAlCorte = calcularDiasLaboradosFn(controlBase.fechaIngreso, fechaCorte);
  const diasCausadosAlCorte = redondearDiasVacaciones((diasLabAlCorte * 15) / 360);
  const pendientesReportados = redondearDiasVacaciones(saldoInicial.vacacionesDiasPendientes);
  const diasDisfrutadosReconstruidos = redondearDiasVacaciones(
    Math.max(0, diasCausadosAlCorte - pendientesReportados)
  );

  const ultimoPeriodo =
    controlBase.ultimoPeriodoDisfrutado && controlBase.ultimoPeriodoDisfrutado !== 'Ninguno'
      ? controlBase.ultimoPeriodoDisfrutado
      : `Corte ${fechaCorte}`;

  const control = aplicarEdicionControlVacaciones(controlBase, {
    diasDisfrutadosAcumulados: diasDisfrutadosReconstruidos,
    diasEnSolicitud: controlBase.diasEnSolicitud || 0,
    ultimoPeriodoDisfrutado: ultimoPeriodo,
    salarioMensual
  });

  return {
    control,
    diasCausadosAlCorte,
    diasDisfrutadosReconstruidos,
    pendientesReportados,
    fechaCorte
  };
};

/**
 * Extrae posibles registros de vacaciones desde la bitácora laboral de cada expediente.
 */
export const extraerSolicitudesDesdeHistorialLaboral = (
  empleados: Array<{
    id: string;
    nombre: string;
    historialLaboral?: Array<{
      id?: string;
      fecha?: string;
      accion?: string;
      detalle?: string;
      descripcion?: string;
      usuarioNombre?: string;
      responsable?: string;
    }>;
  }> = []
): SolicitudVacacionDetalle[] => {
  const resultado: SolicitudVacacionDetalle[] = [];
  for (const emp of empleados) {
    const eventos = emp.historialLaboral || [];
    for (const ev of eventos) {
      const texto = `${ev.accion || ''} ${ev.detalle || ''} ${ev.descripcion || ''}`.toLowerCase();
      if (ev.accion !== 'VACACIONES' && !texto.includes('vacacion')) continue;
      const fecha = (ev.fecha || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
      const id = `vac-hl-${emp.id}-${ev.id || fecha.replace(/-/g, '')}`;
      const matchDias = texto.match(/(\d+(?:\.\d+)?)\s*d[ií]as?/i);
      const diasHabiles = matchDias ? Math.max(1, Number(matchDias[1])) : 15;
      const { fechaFin, fechaReintegro, diasCalendario } = calcularFechasRetornoVacaciones(fecha, diasHabiles);
      const anio = Number(fecha.slice(0, 4)) || 2026;
      resultado.push({
        id,
        empleadoId: emp.id,
        empleadoNombre: emp.nombre,
        fechaSolicitud: fecha,
        fechaInicio: fecha,
        fechaFin,
        fechaReintegro,
        diasHabiles,
        diasCalendario,
        periodoCorrespondiente: `${anio - 1} - ${anio}`,
        estado: 'Disfrutada',
        aprobadoPor: ev.usuarioNombre || ev.responsable || 'Bitácora Laboral',
        fechaAprobacion: fecha,
        liquidadoEnNomina: false
      });
    }
  }
  return deduplicarSolicitudesVacaciones(resultado);
};

