import { describe, expect, it } from 'vitest';
import {
  calcularDiasHabilesEntreFechas,
  calcularValorEstimadoVacaciones,
  deduplicarSolicitudesVacaciones,
  extraerMetaVacacionesDesdeMotivo,
  mapearEstadoGeneralAVacaciones,
  sincronizarSolicitudesVacacionesGenerales
} from '../src/utils/vacacionesUtils';
import type { SolicitudVacacionDetalle } from '../src/types';

describe('Bandeja de Aprobación de Vacaciones para Administrador de Nómina', () => {
  it('calcula el valor estimado de vacaciones según Art. 192 CST', () => {
    expect(calcularValorEstimadoVacaciones(3000000, 15)).toBe(1500000);
    expect(calcularValorEstimadoVacaciones(1800000, 10)).toBe(600000);
    expect(calcularValorEstimadoVacaciones(0, 10)).toBe(0);
    expect(calcularValorEstimadoVacaciones(3000000, 0)).toBe(0);
  });

  it('extrae días hábiles y periodo desde el texto de motivo de la solicitud', () => {
    const meta = extraerMetaVacacionesDesdeMotivo(
      'Solicitud de vacaciones (12 días hábiles) - Periodo 2025 - 2026. Viaje familiar.'
    );
    expect(meta.diasHabiles).toBe(12);
    expect(meta.periodo).toBe('2025 - 2026');
    expect(extraerMetaVacacionesDesdeMotivo('Descanso anual')).toEqual({
      diasHabiles: undefined,
      periodo: undefined
    });
  });

  it('calcula días hábiles omitiendo domingos entre dos fechas', () => {
    // Lun 2026-10-05 a Lun 2026-10-12 -> 8 días calendario menos 1 domingo = 7 días
    expect(calcularDiasHabilesEntreFechas('2026-10-05', '2026-10-12')).toBe(7);
  });

  it('mapea correctamente estados generales a estados operativos de vacaciones', () => {
    expect(mapearEstadoGeneralAVacaciones('Pendiente')).toBe('Pendiente');
    expect(mapearEstadoGeneralAVacaciones('Radicada')).toBe('Pendiente');
    expect(mapearEstadoGeneralAVacaciones('En Revisión')).toBe('Pendiente');
    expect(mapearEstadoGeneralAVacaciones('Aprobada')).toBe('Aprobada');
    expect(mapearEstadoGeneralAVacaciones('Rechazada')).toBe('Rechazada');
  });

  it('incorpora solicitudes de tipo Vacaciones provenientes de Firestore y sincroniza cambios de estado', () => {
    const locales: SolicitudVacacionDetalle[] = [
      {
        id: 'vac-loc-1',
        empleadoId: 'emp-1',
        empleadoNombre: 'Laura Gómez',
        fechaSolicitud: '2026-11-01',
        fechaInicio: '2026-12-01',
        fechaFin: '2026-12-12',
        fechaReintegro: '2026-12-12',
        diasHabiles: 10,
        diasCalendario: 11,
        periodoCorrespondiente: '2025 - 2026',
        estado: 'Pendiente',
        liquidadoEnNomina: false
      }
    ];

    const generales = [
      {
        id: 'vac-loc-1',
        empleadoId: 'emp-1',
        empleadoNombre: 'Laura Gómez',
        tipo: 'Vacaciones',
        inicio: '2026-12-01',
        fin: '2026-12-12',
        estado: 'Aprobada',
        fechaDecision: '2026-11-05'
      },
      {
        id: 'vac-fs-2',
        empleadoId: 'emp-2',
        tipo: 'Vacaciones',
        inicio: '2026-12-15',
        fin: '2026-12-26',
        motivo: 'Solicitud de vacaciones (10 días hábiles) - Periodo 2024 - 2025.',
        estado: 'Pendiente',
        fechaCreacion: '2026-11-10'
      },
      {
        id: 'perm-1',
        empleadoId: 'emp-2',
        tipo: 'Permiso',
        inicio: '2026-11-12',
        fin: '2026-11-13',
        estado: 'Pendiente'
      }
    ];

    const merged = sincronizarSolicitudesVacacionesGenerales(locales, generales, [
      { id: 'emp-1', nombre: 'Laura Gómez' },
      { id: 'emp-2', nombre: 'Andrés Torres' }
    ]);

    expect(merged).toHaveLength(2);
    const nueva = merged.find(m => m.id === 'vac-fs-2');
    expect(nueva?.empleadoNombre).toBe('Andrés Torres');
    expect(nueva?.diasHabiles).toBe(10);
    expect(nueva?.periodoCorrespondiente).toBe('2024 - 2025');
    expect(nueva?.estado).toBe('Pendiente');

    const actualizada = merged.find(m => m.id === 'vac-loc-1');
    expect(actualizada?.estado).toBe('Aprobada');
    expect(actualizada?.fechaAprobacion).toBe('2026-11-05');
  });

  it('elimina solicitudes duplicadas con el mismo ID conservando los datos más completos', () => {
    const dupLocal: SolicitudVacacionDetalle = {
      id: 'vac-sol-1798469781035-fnrbzu',
      empleadoId: 'emp-elsy',
      empleadoNombre: 'ELSY CONTRERAS MANOSALVA',
      fechaSolicitud: '2026-12-28',
      fechaInicio: '2027-01-13',
      fechaFin: '2027-01-30',
      fechaReintegro: '2027-01-30',
      diasHabiles: 15,
      diasCalendario: 17,
      periodoCorrespondiente: '2024 - 2025',
      estado: 'Pendiente',
      reemplazoCargo: 'AUXILIAR DE SERVICIO AL CLIENTE.',
      liquidadoEnNomina: false
    };

    const sinReemplazo: SolicitudVacacionDetalle = {
      ...dupLocal,
      reemplazoCargo: ''
    };

    const unicas = deduplicarSolicitudesVacaciones([dupLocal, sinReemplazo]);
    expect(unicas).toHaveLength(1);
    expect(unicas[0].reemplazoCargo).toBe('AUXILIAR DE SERVICIO AL CLIENTE.');

    const synced = sincronizarSolicitudesVacacionesGenerales(
      [sinReemplazo, dupLocal],
      [
        {
          id: 'vac-sol-1798469781035-fnrbzu',
          empleadoId: 'emp-elsy',
          empleadoNombre: 'ELSY CONTRERAS MANOSALVA',
          tipo: 'Vacaciones',
          inicio: '2027-01-13',
          fin: '2027-01-30',
          estado: 'Pendiente'
        },
        {
          id: 'vac-sol-1798469781035-fnrbzu',
          empleadoId: 'emp-elsy',
          empleadoNombre: 'ELSY CONTRERAS MANOSALVA',
          tipo: 'Vacaciones',
          inicio: '2027-01-13',
          fin: '2027-01-30',
          estado: 'Pendiente'
        }
      ],
      [{ id: 'emp-elsy', nombre: 'ELSY CONTRERAS MANOSALVA' }]
    );

    expect(synced).toHaveLength(1);
    expect(synced[0].reemplazoCargo).toBe('AUXILIAR DE SERVICIO AL CLIENTE.');
  });
});
