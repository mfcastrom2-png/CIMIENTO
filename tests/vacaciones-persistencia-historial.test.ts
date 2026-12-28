import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  debePersistirSolicitudesLocal,
  esSolicitudVacacionMock,
  fusionarControlesVacaciones,
  fusionarHistorialVacaciones
} from '../src/utils/vacacionesUtils';
import type { ControlVacacionesEmpleado, SolicitudVacacionDetalle } from '../src/types';

const baseSol = (overrides: Partial<SolicitudVacacionDetalle> = {}): SolicitudVacacionDetalle => ({
  id: 'vac-sol-real-1',
  empleadoId: 'emp-1',
  empleadoNombre: 'ELSY CONTRERAS MANOSALVA',
  fechaSolicitud: '2026-12-20',
  fechaInicio: '2027-01-13',
  fechaFin: '2027-01-30',
  fechaReintegro: '2027-01-30',
  diasHabiles: 15,
  diasCalendario: 17,
  periodoCorrespondiente: '2024 - 2025',
  estado: 'Pendiente',
  reemplazoCargo: 'AUXILIAR DE SERVICIO AL CLIENTE',
  liquidadoEnNomina: false,
  ...overrides
});

describe('Persistencia y resguardo del historial de vacaciones', () => {
  it('impide sobrescribir historial no vacío en localStorage con arreglo vacío salvo borrado explícito', () => {
    const rawConDatos = JSON.stringify([baseSol()]);
    expect(debePersistirSolicitudesLocal(rawConDatos, [], false)).toBe(false);
    expect(debePersistirSolicitudesLocal(rawConDatos, [], true)).toBe(true);
    expect(debePersistirSolicitudesLocal(null, [], false)).toBe(false);
    expect(debePersistirSolicitudesLocal(rawConDatos, [baseSol()], false)).toBe(true);
  });

  it('distingue correctamente IDs semilla de demostración frente a solicitudes reales', () => {
    expect(esSolicitudVacacionMock('vac-sol-01')).toBe(true);
    expect(esSolicitudVacacionMock('vac-sol-02')).toBe(true);
    expect(esSolicitudVacacionMock('vac-sol-03')).toBe(true);
    expect(esSolicitudVacacionMock('vac-sol-1798469781035-fnrbzu')).toBe(false);
  });

  it('fusiona historial local, colección /vacaciones y /solicitudes sin perder metadatos ni degradar Disfrutada', () => {
    const locales = [
      baseSol({ id: 'vac-real-1', estado: 'Disfrutada', reemplazoCargo: 'COBERTURA LOCAL', liquidadoEnNomina: true }),
      baseSol({ id: 'vac-solo-local', empleadoNombre: 'COLABORADOR PAGINA 2', empleadoId: 'emp-99' })
    ];
    const nubeVacaciones = [
      baseSol({ id: 'vac-real-1', estado: 'Aprobada', reemplazoCargo: '', valorPagadoCOP: 875453 }),
      baseSol({ id: 'vac-solo-nube', empleadoId: 'emp-2', empleadoNombre: 'JUAN PEREZ' })
    ];
    const generales = [
      {
        id: 'vac-real-1',
        empleadoId: 'emp-1',
        tipo: 'Vacaciones',
        inicio: '2027-01-13',
        fin: '2027-01-30',
        estado: 'Aprobada'
      },
      {
        id: 'vac-nueva-general',
        empleadoId: 'emp-3',
        empleadoNombre: 'ANA LOPEZ',
        tipo: 'Vacaciones',
        inicio: '2027-02-01',
        fin: '2027-02-10',
        motivo: 'Solicitud de vacaciones (8 días hábiles) - Periodo 2025 - 2026.',
        estado: 'Pendiente',
        fechaCreacion: '2026-12-28'
      }
    ];

    const res = fusionarHistorialVacaciones(locales, nubeVacaciones, generales, []);
    const ids = res.map(r => r.id);

    expect(ids).toContain('vac-real-1');
    expect(ids).toContain('vac-solo-local');
    expect(ids).toContain('vac-solo-nube');
    expect(ids).toContain('vac-nueva-general');
    expect(new Set(ids).size).toBe(ids.length);

    const real1 = res.find(r => r.id === 'vac-real-1')!;
    expect(real1.estado).toBe('Disfrutada');
    expect(real1.reemplazoCargo).toBe('COBERTURA LOCAL');
    expect(real1.liquidadoEnNomina).toBe(true);
    expect(real1.valorPagadoCOP).toBe(875453);
  });

  it('fusiona controles de saldo preservando días disfrutados y último periodo editados', () => {
    const baseCtrl: ControlVacacionesEmpleado = {
      empleadoId: 'emp-1',
      empleadoNombre: 'ELSY',
      documento: '37336037',
      cargoNombre: 'GESTOR COMERCIAL',
      fechaIngreso: '2024-01-01',
      diasLaboradosTotal: 720,
      diasVacacionesCausados: 30,
      diasDisfrutadosAcumulados: 15,
      diasEnSolicitud: 0,
      diasPendientesDisfrute: 15,
      periodosAcumulados: 1,
      estadoAlerta: '1 periodo',
      provisionAcumuladaCOP: 875453,
      ultimoPeriodoDisfrutado: '2023 - 2024'
    };

    const res = fusionarControlesVacaciones(
      [baseCtrl],
      [{ ...baseCtrl, diasDisfrutadosAcumulados: 0, ultimoPeriodoDisfrutado: 'Ninguno', diasEnSolicitud: 5 }]
    );

    expect(res).toHaveLength(1);
    expect(res[0].diasDisfrutadosAcumulados).toBe(15);
    expect(res[0].ultimoPeriodoDisfrutado).toBe('2023 - 2024');
    expect(res[0].diasEnSolicitud).toBe(5);
  });

  it('ControlVacacionesView no contiene borrado automático por lista vacía o paginada de empleados', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/ControlVacacionesView.tsx'), 'utf8');
    expect(source).not.toContain('setSolicitudes([])');
    expect(source).not.toContain('prev.filter(s => empIds.has(s.empleadoId) || idsGenerales.has(s.id))');
  });

  it('firestore.rules protege lectura de /vacaciones por rol o titularidad de empleadoId', () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const start = rules.indexOf('match /vacaciones/{vacacionId}');
    const end = rules.indexOf('match /votaciones_sst/{votacionId}', start);
    const block = rules.slice(start, end);
    expect(block).toContain('isAdmin()');
    expect(block).toContain('isExternalAdvisor()');
    expect(block).toContain('resource.data.empleadoId == currentUser().data.empleadoId');
    expect(block).toContain('allow write: if isAdmin();');
  });
});
