import { RolSistema, UsuarioSistema } from '../types';

let rolSesionActual: RolSistema | null = null;

export const MENSAJE_SOLO_LECTURA =
  'Modo Solo Lectura: el perfil Asesor Externo puede consultar todos los módulos, pero no tiene permiso para crear, editar ni eliminar información.';

export function setRolSesionActivo(rol?: RolSistema | null): void {
  rolSesionActual = rol || null;
}

export function getRolSesionActivo(): RolSistema | null {
  return rolSesionActual;
}

export function esPerfilSoloLectura(user?: UsuarioSistema | { rol?: RolSistema } | null): boolean {
  if (user && 'rol' in user && user.rol) {
    return user.rol === 'asesor_externo';
  }
  return rolSesionActual === 'asesor_externo';
}

export function isModoSoloLecturaActivo(): boolean {
  return rolSesionActual === 'asesor_externo';
}

export function lanzarErrorSoloLectura(accion?: string): never {
  const detalle = accion ? ` (${accion})` : '';
  throw new Error(`${MENSAJE_SOLO_LECTURA}${detalle}`);
}
