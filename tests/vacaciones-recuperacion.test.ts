import { describe, it, expect } from 'vitest';
import {
  extraerEventosVacacionesAuditoria,
  extraerSolicitudesDesdeHistorialLaboral,
  reconstruirControlDesdeSaldoInicial
} from '../src/utils/vacacionesUtils';
import type { ControlVacacionesEmpleado } from '../src/types';

const baseControl = (overrides: Partial<ControlVacacionesEmpleado> = {}): ControlVacacionesEmpleado => ({
  empleadoId: 'emp-1',
  empleadoNombre: 'ELSY CONTRERAS',
  documento: '37336037',
  cargoNombre: 'GESTOR COMERCIAL',
  fechaIngreso: '2024-01-01',
  diasLaboradosTotal: 720,
  diasVacacionesCausados: 30,
  diasDisfrutadosAcumulados: 0,
  diasEnSolicitud: 0,
  diasPendientesDisfrute: 30,
  periodosAcumulados: 2,
  estadoAlerta: 'Crítico (≥ 2 periodos)',
  provisionAcumuladaCOP: 1750905,
  ultimoPeriodoDisfrutado: 'Ninguno',
  ...overrides
});

describe('Recuperación de historial de vacaciones desde fuentes reales', () => {
  it('reconstruye días disfrutados usando el corte real de saldos iniciales', () => {
    const res = reconstruirControlDesdeSaldoInicial(
      baseControl(),
      { vacacionesDiasPendientes: 15, fechaCorteSaldos: '2025-12-31' },
      1750905,
      () => 720 // 30 días causados al corte
    );

    expect(res.diasCausadosAlCorte).toBe(30);
    expect(res.pendientesReportados).toBe(15);
    expect(res.diasDisfrutadosReconstruidos).toBe(15);
    expect(res.control.diasDisfrutadosAcumulados).toBe(15);
    expect(res.control.diasPendientesDisfrute).toBe(15);
    expect(res.control.ultimoPeriodoDisfrutado).toBe('Corte 2025-12-31');
  });

  it('filtra únicamente eventos de auditoría relacionados con vacaciones ordenados del más reciente al más antiguo', () => {
    const eventos = extraerEventosVacacionesAuditoria([
      {
        id: 'aud-1',
        timestamp: '2026-10-01T10:00:00Z',
        accion: 'CREACION',
        entidad: 'empleados',
        entidadId: 'emp-1',
        detalle: 'Actualizado expediente'
      },
      {
        id: 'aud-2',
        timestamp: '2026-11-01T10:00:00Z',
        accion: 'CREACION',
        entidad: 'solicitudes',
        entidadId: 'vac-sol-111',
        detalle: 'Nueva solicitud radicada: Vacaciones para emp-1',
        usuario: { nombre: 'Elsy' }
      },
      {
        id: 'aud-3',
        timestamp: '2026-12-01T10:00:00Z',
        accion: 'ACTUALIZACION',
        entidad: 'vacaciones',
        entidadId: 'vac-sol-222',
        detalle: 'Periodo aprobado',
        usuario: { email: 'admin@empresa.com' }
      }
    ]);

    expect(eventos).toHaveLength(2);
    expect(eventos[0].id).toBe('aud-3');
    expect(eventos[0].usuarioNombre).toBe('admin@empresa.com');
    expect(eventos[1].id).toBe('aud-2');
    expect(eventos[1].usuarioNombre).toBe('Elsy');
  });

  it('extrae solicitudes de vacaciones desde la bitácora laboral del expediente', () => {
    const sols = extraerSolicitudesDesdeHistorialLaboral([
      {
        id: 'emp-1',
        nombre: 'ELSY CONTRERAS',
        historialLaboral: [
          {
            id: 'ev-1',
            fecha: '2026-01-10',
            accion: 'VACACIONES',
            detalle: 'Salida a vacaciones por 12 días hábiles',
            usuarioNombre: 'Admin GH'
          },
          {
            id: 'ev-2',
            fecha: '2026-02-01',
            accion: 'CAMBIO_DATOS',
            detalle: 'Actualización de dirección'
          }
        ]
      }
    ]);

    expect(sols).toHaveLength(1);
    expect(sols[0].diasHabiles).toBe(12);
    expect(sols[0].estado).toBe('Disfrutada');
    expect(sols[0].aprobadoPor).toBe('Admin GH');
  });
});
