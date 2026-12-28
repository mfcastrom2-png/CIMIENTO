import { describe, it, expect } from 'vitest';
import {
  esSolicitudPendiente,
  fusionarSolicitudesUnicas,
  generarIdSolicitudGeneral,
  generarIdSolicitudVacaciones,
  normalizarEmailSolicitud,
  ordenarSolicitudesRecientes,
  puedeAprobarSolicitudesGenerales
} from '../src/utils/solicitudesUtils';
import { Solicitud, UsuarioSistema } from '../src/types';
import { obtenerPermisosPorDefecto } from '../src/data/usuariosYVotacionesData';

const crearSolicitud = (overrides: Partial<Solicitud>): Solicitud => ({
  id: 'sol-1',
  empleadoId: 'emp-1',
  empleadoNombre: 'Ana Pérez',
  empleadoEmail: 'ana@empresa.co',
  tipo: 'Permiso',
  inicio: '2026-05-01',
  fin: '2026-05-02',
  motivo: 'Cita médica',
  estado: 'Radicada',
  decisorId: null,
  fechaDecision: null,
  comentario: '',
  fechaCreacion: '2026-05-01',
  ...overrides
});

describe('Solicitudes Sync & Approval Utilities', () => {
  it('esSolicitudPendiente debe reconocer Pendiente, Radicada y En Revisión', () => {
    expect(esSolicitudPendiente('Pendiente')).toBe(true);
    expect(esSolicitudPendiente('Radicada')).toBe(true);
    expect(esSolicitudPendiente('En Revisión')).toBe(true);
    expect(esSolicitudPendiente('Aprobada')).toBe(false);
    expect(esSolicitudPendiente('Rechazada')).toBe(false);
    expect(esSolicitudPendiente('Autogenerada')).toBe(false);
    expect(esSolicitudPendiente('Requiere Corrección')).toBe(false);
    expect(esSolicitudPendiente(null)).toBe(false);
  });

  it('normalizarEmailSolicitud recorta espacios y convierte a minúsculas', () => {
    expect(normalizarEmailSolicitud('  Juan.Perez@Empresa.CO ')).toBe('juan.perez@empresa.co');
    expect(normalizarEmailSolicitud(undefined)).toBe('');
  });

  it('generarIdSolicitudVacaciones y generarIdSolicitudGeneral producen IDs únicos', () => {
    const vacIds = new Set<string>();
    const solIds = new Set<string>();
    for (let i = 0; i < 100; i++) {
      vacIds.add(generarIdSolicitudVacaciones());
      solIds.add(generarIdSolicitudGeneral());
    }
    expect(vacIds.size).toBe(100);
    expect(solIds.size).toBe(100);
    expect([...solIds][0].startsWith('sol-')).toBe(true);
  });

  it('puedeAprobarSolicitudesGenerales bloquea empleados y asesores externos aunque tengan el permiso solicitudes', () => {
    const empleado: UsuarioSistema = {
      id: 'u-emp',
      nombre: 'Empleado',
      documento: '123',
      email: 'emp@empresa.co',
      rol: 'empleado',
      estado: 'activo',
      ultimoAcceso: 'Hoy',
      fechaCreacion: '2026-01-01',
      dobleFactorHabilitado: false,
      permisos: obtenerPermisosPorDefecto('empleado')
    };
    const asesor: UsuarioSistema = {
      ...empleado,
      id: 'u-ase',
      rol: 'asesor_externo',
      permisos: obtenerPermisosPorDefecto('asesor_externo')
    };
    const adminGh: UsuarioSistema = {
      ...empleado,
      id: 'u-gh',
      rol: 'admin_gh',
      permisos: obtenerPermisosPorDefecto('admin_gh')
    };
    const superAdmin: UsuarioSistema = {
      ...empleado,
      id: 'u-sa',
      rol: 'superadmin',
      permisos: obtenerPermisosPorDefecto('superadmin')
    };

    expect(empleado.permisos).toContain('solicitudes');
    expect(puedeAprobarSolicitudesGenerales(empleado)).toBe(false);
    expect(puedeAprobarSolicitudesGenerales(asesor)).toBe(false);
    expect(puedeAprobarSolicitudesGenerales(adminGh)).toBe(true);
    expect(puedeAprobarSolicitudesGenerales(superAdmin)).toBe(true);
  });

  it('fusionarSolicitudesUnicas deduplica por id y ordena de la más reciente a la más antigua', () => {
    const listaA = [
      crearSolicitud({ id: 'sol-1', fechaCreacion: '2026-04-01', estado: 'Radicada' }),
      crearSolicitud({ id: 'sol-2', fechaCreacion: '2026-05-10', estado: 'Pendiente' })
    ];
    const listaB = [
      crearSolicitud({ id: 'sol-1', fechaCreacion: '2026-04-01', estado: 'Aprobada' }),
      crearSolicitud({ id: 'sol-3', fechaCreacion: '2026-06-01', estado: 'Radicada' })
    ];

    const fusionadas = fusionarSolicitudesUnicas([listaA, listaB]);
    expect(fusionadas.map(s => s.id)).toEqual(['sol-3', 'sol-2', 'sol-1']);
    expect(fusionadas.find(s => s.id === 'sol-1')?.estado).toBe('Aprobada');

    const ordenadas = ordenarSolicitudesRecientes(listaA);
    expect(ordenadas[0].id).toBe('sol-2');
  });
});
