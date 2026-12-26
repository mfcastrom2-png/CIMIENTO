import { Role, RolSistema, UsuarioSistema } from '../types';
import { esPerfilSoloLectura, isModoSoloLecturaActivo } from './soloLecturaUtils';

/**
 * Permiso operativo delegable que habilita a cualquier usuario asignado por el
 * Administrador (sin necesidad de otorgarle rol administrador o acceso a nómina)
 * a ejecutar las gestiones operativas de inventario y entrega de EPPs.
 */
export const PERMISO_GESTION_ENTREGA_EPP = 'epps-entrega';

/**
 * Verifica si el usuario posee el permiso delegado explícito de entrega operativa de EPPs
 * (respetando siempre el bloqueo de perfiles de solo lectura).
 */
export const tienePermisoDelegadoEntregaEpp = (
  user?: Pick<UsuarioSistema, 'rol' | 'permisos'> | null
): boolean => {
  if (!user || esPerfilSoloLectura(user)) return false;
  return Array.isArray(user.permisos) && user.permisos.includes(PERMISO_GESTION_ENTREGA_EPP);
};

/**
 * Determina si el usuario puede ejecutar gestiones operativas de EPPs:
 * - Ingresar stock y nuevas referencias al almacén
 * - Consultar todas las solicitudes de EPP
 * - Registrar entregas oficiales, descontar stock y emitir actas
 *
 * Habilitado para:
 * - Superadministrador (superadmin)
 * - Administrador de Gestión Humana (admin_gh)
 * - Responsable SG-SST (responsable_sst)
 * - Cualquier usuario al que el administrador le haya asignado 'epps-entrega'
 *
 * Bloqueado siempre para:
 * - Asesor Externo (solo lectura)
 */
export const puedeGestionarEntregaEpp = (
  currentUser?: Pick<UsuarioSistema, 'rol' | 'permisos'> | null,
  rolSistema?: RolSistema,
  _userRole?: Role
): boolean => {
  if (isModoSoloLecturaActivo() || esPerfilSoloLectura(currentUser)) {
    return false;
  }

  const rolEfectivo = currentUser?.rol || rolSistema;
  if (rolEfectivo === 'asesor_externo') {
    return false;
  }

  if (
    rolEfectivo === 'superadmin' ||
    rolEfectivo === 'admin_gh' ||
    rolEfectivo === 'responsable_sst'
  ) {
    return true;
  }

  return tienePermisoDelegadoEntregaEpp(currentUser);
};

/**
 * Indica si el usuario accede a la operación de EPP mediante delegación expresa
 * (sin ser superadmin, admin_gh ni responsable_sst).
 */
export const esOperadorDelegadoEpp = (
  currentUser?: Pick<UsuarioSistema, 'rol' | 'permisos'> | null
): boolean => {
  if (!currentUser || esPerfilSoloLectura(currentUser)) return false;
  if (
    currentUser.rol === 'superadmin' ||
    currentUser.rol === 'admin_gh' ||
    currentUser.rol === 'responsable_sst'
  ) {
    return false;
  }
  return tienePermisoDelegadoEntregaEpp(currentUser);
};

/**
 * Garantiza que si se asigna el permiso operativo 'epps-entrega',
 * el usuario también tenga visible el módulo 'epps' en el menú.
 */
export const normalizarPermisosConEpp = (permisos: string[]): string[] => {
  const unicos = Array.from(new Set(permisos));
  if (unicos.includes(PERMISO_GESTION_ENTREGA_EPP) && !unicos.includes('epps')) {
    return [...unicos, 'epps'];
  }
  return unicos;
};
