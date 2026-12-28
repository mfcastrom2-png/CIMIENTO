import { describe, it, expect, afterEach } from 'vitest';
import {
  PERMISO_GESTION_ENTREGA_EPP,
  PERMISO_GESTION_INVENTARIO_EPP,
  tienePermisoDelegadoEntregaEpp,
  tienePermisoDelegadoInventarioEpp,
  puedeGestionarEntregaEpp,
  puedeGestionarInventarioEpp,
  puedeDesignarGestoresEpp,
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

  it('Agrega automáticamente el módulo epps cuando se normaliza una lista con epps-entrega o epps-inventario', () => {
    expect(normalizarPermisosConEpp(['dashboard', PERMISO_GESTION_ENTREGA_EPP])).toEqual([
      'dashboard',
      PERMISO_GESTION_ENTREGA_EPP,
      'epps',
    ]);
    expect(normalizarPermisosConEpp(['dashboard', PERMISO_GESTION_INVENTARIO_EPP])).toEqual([
      'dashboard',
      PERMISO_GESTION_INVENTARIO_EPP,
      'epps',
    ]);
    expect(normalizarPermisosConEpp(['dashboard', 'epps', PERMISO_GESTION_ENTREGA_EPP, 'epps'])).toEqual([
      'dashboard',
      'epps',
      PERMISO_GESTION_ENTREGA_EPP,
    ]);
    expect(normalizarPermisosConEpp(['dashboard'])).toEqual(['dashboard']);
  });

  it('Permite delegar gestión de inventario EPP (entradas y salidas) sin otorgar facultad de designar a otros', () => {
    const gestorInventario = { rol: 'empleado' as const, permisos: [PERMISO_GESTION_INVENTARIO_EPP] };

    expect(tienePermisoDelegadoInventarioEpp(gestorInventario)).toBe(true);
    expect(puedeGestionarInventarioEpp(gestorInventario, 'empleado', 'empleado')).toBe(true);
    expect(esOperadorDelegadoEpp(gestorInventario)).toBe(true);
    expect(puedeDesignarGestoresEpp(gestorInventario, 'empleado')).toBe(false);
  });

  it('Restringe la designación de gestores EPP exclusivamente a superadmin y admin_gh', () => {
    expect(puedeDesignarGestoresEpp({ rol: 'superadmin', permisos: [] }, 'superadmin')).toBe(true);
    expect(puedeDesignarGestoresEpp({ rol: 'admin_gh', permisos: [] }, 'admin_gh')).toBe(true);
    expect(puedeDesignarGestoresEpp({ rol: 'responsable_sst', permisos: ['usuarios'] }, 'responsable_sst')).toBe(false);
    expect(puedeDesignarGestoresEpp({ rol: 'lider_area', permisos: ['usuarios', PERMISO_GESTION_INVENTARIO_EPP] }, 'lider_area')).toBe(false);
    expect(puedeDesignarGestoresEpp({ rol: 'empleado', permisos: [PERMISO_GESTION_ENTREGA_EPP] }, 'empleado')).toBe(false);
    expect(puedeDesignarGestoresEpp({ rol: 'asesor_externo', permisos: [] }, 'asesor_externo')).toBe(false);
  });
});
