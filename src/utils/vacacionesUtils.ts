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
