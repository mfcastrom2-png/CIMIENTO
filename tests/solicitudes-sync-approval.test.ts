import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  esSolicitudDeVacaciones,
  esSolicitudPendiente,
  filtrarSolicitudesSinVacaciones,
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

  it('esSolicitudDeVacaciones y filtrarSolicitudesSinVacaciones excluyen vacaciones del módulo general de Solicitudes', () => {
    const lista = [
      crearSolicitud({ id: 'sol-p', tipo: 'Permiso', estado: 'Radicada' }),
      crearSolicitud({ id: 'vac-1', tipo: 'Vacaciones', estado: 'Pendiente' }),
      crearSolicitud({ id: 'sol-c', tipo: 'Certificado', estado: 'Pendiente' }),
      crearSolicitud({ id: 'vac-2', tipo: 'vacaciones' as any, estado: 'Aprobada' })
    ];

    expect(esSolicitudDeVacaciones(lista[1])).toBe(true);
    expect(esSolicitudDeVacaciones(lista[3])).toBe(true);
    expect(esSolicitudDeVacaciones(lista[0])).toBe(false);
    expect(esSolicitudDeVacaciones(null)).toBe(false);

    const filtradas = filtrarSolicitudesSinVacaciones(lista);
    expect(filtradas.map(s => s.id)).toEqual(['sol-p', 'sol-c']);
  });

  it('SolicitudesView, App y DashboardView separan la aprobación de vacaciones hacia Control de Vacaciones', () => {
    const solicitudesView = readFileSync(resolve(process.cwd(), 'src/components/SolicitudesView.tsx'), 'utf8');
    const appSource = readFileSync(resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const dashboardSource = readFileSync(resolve(process.cwd(), 'src/components/DashboardView.tsx'), 'utf8');

    expect(solicitudesView).toContain('filtrarSolicitudesSinVacaciones(solicitudes)');
    expect(solicitudesView).toContain('if (esSolicitudDeVacaciones(decisionModal.solicitudObj))');
    expect(solicitudesView).toContain('canApprove && !esSolicitudDeVacaciones(s)');
    expect(solicitudesView).not.toContain('<option value="Vacaciones">Vacaciones</option>');

    expect(appSource).toContain('!esSolicitudDeVacaciones(s) && esSolicitudPendiente(s.estado)');
    expect(dashboardSource).toContain("esSolicitudDeVacaciones(s) ? 'vacaciones' : 'solicitudes'");
  });
});
