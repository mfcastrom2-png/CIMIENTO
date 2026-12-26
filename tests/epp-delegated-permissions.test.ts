import { describe, it, expect, afterEach } from 'vitest';
import {
  PERMISO_GESTION_ENTREGA_EPP,
  tienePermisoDelegadoEntregaEpp,
  puedeGestionarEntregaEpp,
  esOperadorDelegadoEpp,
  normalizarPermisosConEpp,
} from '../src/utils/eppAuthUtils';
import { setRolSesionActivo } from '../src/utils/soloLecturaUtils';

describe('Permiso delegado operativo de entrega de EPPs (epps-entrega)', () => {
  afterEach(() => {
    setRolSesionActivo(null);
  });

  it('Permite gestionar entregas a superadmin, admin_gh y responsable_sst sin permiso delegado explícito', () => {
    expect(puedeGestionarEntregaEpp({ rol: 'superadmin', permisos: [] }, 'superadmin', 'admin')).toBe(true);
    expect(puedeGestionarEntregaEpp({ rol: 'admin_gh', permisos: [] }, 'admin_gh', 'admin')).toBe(true);
    expect(puedeGestionarEntregaEpp({ rol: 'responsable_sst', permisos: [] }, 'responsable_sst', 'admin')).toBe(true);
  });

  it('Permite gestionar entregas a cualquier empleado o líder de área que tenga asignado epps-entrega', () => {
    const empleadoDelegado = { rol: 'empleado' as const, permisos: ['dashboard', 'epps', PERMISO_GESTION_ENTREGA_EPP] };
    const liderDelegado = { rol: 'lider_area' as const, permisos: [PERMISO_GESTION_ENTREGA_EPP] };

    expect(tienePermisoDelegadoEntregaEpp(empleadoDelegado)).toBe(true);
    expect(puedeGestionarEntregaEpp(empleadoDelegado, 'empleado', 'empleado')).toBe(true);
    expect(esOperadorDelegadoEpp(empleadoDelegado)).toBe(true);

    expect(tienePermisoDelegadoEntregaEpp(liderDelegado)).toBe(true);
    expect(puedeGestionarEntregaEpp(liderDelegado, 'lider_area', 'admin')).toBe(true);
    expect(esOperadorDelegadoEpp(liderDelegado)).toBe(true);
  });

  it('Bloquea a empleados y líderes de área sin epps-entrega aunque userRole sea admin', () => {
    const empleadoComun = { rol: 'empleado' as const, permisos: ['dashboard', 'epps'] };
    const liderComun = { rol: 'lider_area' as const, permisos: ['dashboard', 'epps'] };

    expect(tienePermisoDelegadoEntregaEpp(empleadoComun)).toBe(false);
    expect(puedeGestionarEntregaEpp(empleadoComun, 'empleado', 'empleado')).toBe(false);
    expect(esOperadorDelegadoEpp(empleadoComun)).toBe(false);

    expect(tienePermisoDelegadoEntregaEpp(liderComun)).toBe(false);
    expect(puedeGestionarEntregaEpp(liderComun, 'lider_area', 'admin')).toBe(false);
    expect(esOperadorDelegadoEpp(liderComun)).toBe(false);
  });

  it('Bloquea siempre a asesor_externo incluso si tuviera epps-entrega o sesión de solo lectura', () => {
    const asesorConPermiso = { rol: 'asesor_externo' as const, permisos: ['epps', PERMISO_GESTION_ENTREGA_EPP] };

    expect(tienePermisoDelegadoEntregaEpp(asesorConPermiso)).toBe(false);
    expect(puedeGestionarEntregaEpp(asesorConPermiso, 'asesor_externo', 'admin')).toBe(false);
    expect(esOperadorDelegadoEpp(asesorConPermiso)).toBe(false);

    setRolSesionActivo('asesor_externo');
    const empleadoDelegado = { rol: 'empleado' as const, permisos: ['epps', PERMISO_GESTION_ENTREGA_EPP] };
    expect(puedeGestionarEntregaEpp(empleadoDelegado, 'empleado', 'empleado')).toBe(false);
  });

  it('Marca esOperadorDelegadoEpp en falso para roles con acceso nativo (admin_gh, superadmin, responsable_sst)', () => {
    expect(esOperadorDelegadoEpp({ rol: 'superadmin', permisos: [PERMISO_GESTION_ENTREGA_EPP] })).toBe(false);
    expect(esOperadorDelegadoEpp({ rol: 'admin_gh', permisos: [PERMISO_GESTION_ENTREGA_EPP] })).toBe(false);
    expect(esOperadorDelegadoEpp({ rol: 'responsable_sst', permisos: [PERMISO_GESTION_ENTREGA_EPP] })).toBe(false);
  });

  it('Agrega automáticamente el módulo epps cuando se normaliza una lista con epps-entrega', () => {
    expect(normalizarPermisosConEpp(['dashboard', PERMISO_GESTION_ENTREGA_EPP])).toEqual([
      'dashboard',
      PERMISO_GESTION_ENTREGA_EPP,
      'epps',
    ]);
    expect(normalizarPermisosConEpp(['dashboard', 'epps', PERMISO_GESTION_ENTREGA_EPP, 'epps'])).toEqual([
      'dashboard',
      'epps',
      PERMISO_GESTION_ENTREGA_EPP,
    ]);
    expect(normalizarPermisosConEpp(['dashboard'])).toEqual(['dashboard']);
  });
});
