import { describe, expect, it } from 'vitest';
import {
  aplicarCambioSolicitudEnControl,
  aplicarEdicionControlVacaciones,
  calcularFechasRetornoVacaciones,
  puedeEditarPeriodosVacaciones
} from '../src/utils/vacacionesUtils';
import type { ControlVacacionesEmpleado, UsuarioSistema } from '../src/types';

const makeUser = (rol: UsuarioSistema['rol']): UsuarioSistema => ({
  id: `u-${rol}`,
  nombre: `Usuario ${rol}`,
  email: `${rol}@empresa.com`,
  documento: '10000000',
  rol,
  estado: 'activo',
  permisos: [],
  ultimoAcceso: '2026-12-26T00:00:00Z',
  fechaCreacion: '2026-01-01',
  dobleFactorHabilitado: false
});

const baseControl: ControlVacacionesEmpleado = {
  empleadoId: 'e1',
  empleadoNombre: 'Carlos Pérez',
  documento: '10101010',
  cargoNombre: 'Ingeniero',
  fechaIngreso: '2024-01-01',
  diasLaboradosTotal: 720,
  diasVacacionesCausados: 30,
  diasDisfrutadosAcumulados: 10,
  diasEnSolicitud: 5,
  diasPendientesDisfrute: 20,
  periodosAcumulados: 1.33,
  estadoAlerta: '1 periodo',
  provisionAcumuladaCOP: 2000000,
  ultimoPeriodoDisfrutado: '2024 - 2025'
};

describe('Control de Vacaciones - Permisos y Edición de Periodos', () => {
  it('permite editar únicamente al administrador (superadmin) y gestor de talento humano (admin_gh)', () => {
    expect(puedeEditarPeriodosVacaciones(makeUser('superadmin'), true, false)).toBe(true);
    expect(puedeEditarPeriodosVacaciones(makeUser('admin_gh'), false, false)).toBe(true);
    expect(puedeEditarPeriodosVacaciones(makeUser('admin_gh'), false, true)).toBe(false);
    expect(puedeEditarPeriodosVacaciones(makeUser('asesor_externo'), false, true)).toBe(false);
    expect(puedeEditarPeriodosVacaciones(makeUser('asesor_externo'), false, false)).toBe(false);
    expect(puedeEditarPeriodosVacaciones(makeUser('lider_area'), false, false)).toBe(false);
    expect(puedeEditarPeriodosVacaciones(makeUser('responsable_sst'), false, false)).toBe(false);
    expect(puedeEditarPeriodosVacaciones(makeUser('empleado'), false, false)).toBe(false);
    expect(puedeEditarPeriodosVacaciones(null, false, false)).toBe(false);
  });

  it('recalcula saldo pendiente, periodos, alerta y provisión al editar saldos directamente', () => {
    const actualizado = aplicarEdicionControlVacaciones(baseControl, {
      diasDisfrutadosAcumulados: 18,
      diasEnSolicitud: 0,
      ultimoPeriodoDisfrutado: '2025 - 2026',
      salarioMensual: 3000000
    });

    expect(actualizado.diasDisfrutadosAcumulados).toBe(18);
    expect(actualizado.diasEnSolicitud).toBe(0);
    expect(actualizado.diasPendientesDisfrute).toBe(12);
    expect(actualizado.periodosAcumulados).toBe(0.8);
    expect(actualizado.estadoAlerta).toBe('Al día');
    expect(actualizado.provisionAcumuladaCOP).toBe(1200000);
    expect(actualizado.ultimoPeriodoDisfrutado).toBe('2025 - 2026');
  });

  it('no deja saldo negativo si se registran vacaciones anticipadas mayores a los días causados', () => {
    const actualizado = aplicarEdicionControlVacaciones(baseControl, {
      diasDisfrutadosAcumulados: 35,
      diasEnSolicitud: 0,
      ultimoPeriodoDisfrutado: '2025 - 2026',
      salarioMensual: 3000000
    });

    expect(actualizado.diasDisfrutadosAcumulados).toBe(35);
    expect(actualizado.diasPendientesDisfrute).toBe(0);
    expect(actualizado.provisionAcumuladaCOP).toBe(0);
    expect(actualizado.estadoAlerta).toBe('Al día');
  });

  it('ajusta deltas correctamente al pasar una solicitud Pendiente a Aprobada o Disfrutada con cambio de días', () => {
    const actualizado = aplicarCambioSolicitudEnControl(
      baseControl,
      { estado: 'Pendiente', diasHabiles: 5 },
      { estado: 'Disfrutada', diasHabiles: 8, periodoCorrespondiente: '2025 - 2026' },
      3000000
    );

    expect(actualizado.diasDisfrutadosAcumulados).toBe(18);
    expect(actualizado.diasEnSolicitud).toBe(0);
    expect(actualizado.diasPendientesDisfrute).toBe(12);
    expect(actualizado.ultimoPeriodoDisfrutado).toBe('2025 - 2026');
  });

  it('reintegra los días disfrutados si un periodo Aprobado/Disfrutado pasa a Rechazada o se elimina', () => {
    const rechazado = aplicarCambioSolicitudEnControl(
      baseControl,
      { estado: 'Disfrutada', diasHabiles: 10 },
      { estado: 'Rechazada', diasHabiles: 10, periodoCorrespondiente: '2024 - 2025' },
      3000000
    );
    expect(rechazado.diasDisfrutadosAcumulados).toBe(0);
    expect(rechazado.diasPendientesDisfrute).toBe(30);
    expect(rechazado.estadoAlerta).toBe('Crítico (≥ 2 periodos)');

    const eliminado = aplicarCambioSolicitudEnControl(
      baseControl,
      { estado: 'Aprobada', diasHabiles: 6 },
      null,
      3000000
    );
    expect(eliminado.diasDisfrutadosAcumulados).toBe(4);
    expect(eliminado.diasPendientesDisfrute).toBe(26);
  });

  it('calcula fecha fin y reintegro omitiendo domingos', () => {
    // 2026-10-05 es lunes; 6 días hábiles (omitiendo domingo) -> 2026-10-12
    const calc = calcularFechasRetornoVacaciones('2026-10-05', 6);
    expect(calc.fechaFin).toBe('2026-10-12');
    expect(calc.fechaReintegro).toBe('2026-10-12');
    expect(calc.diasCalendario).toBe(7);
  });
});
