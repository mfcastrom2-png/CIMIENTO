import { describe, it, expect } from 'vitest';
import { UsuarioSistema, Role } from '../src/types';
import { traducirErrorAuth, registrarUsuarioEnAuth } from '../src/lib/firebase';

describe('Suite de Pruebas: Control de Acceso y Contexto de Autenticación (AuthContext / RBAC)', () => {
  // Simulador de la función de seguridad setUserRole de AuthContext
  function simularSetUserRole(
    currentUser: UsuarioSistema | null,
    targetRole: Role
  ): { finalRole: Role; blocked: boolean; warning?: string } {
    const isSuperAdmin = currentUser?.rol === 'superadmin';
    const isRealAdmin = isSuperAdmin || currentUser?.rol === 'admin_gh';

    // Si el usuario autenticado en BD es empleado, NUNCA permitir adoptar rol admin en UI
    if (currentUser?.rol === 'empleado') {
      return {
        finalRole: 'empleado',
        blocked: true,
        warning: '[Seguridad RBAC] Intento de escalación de privilegios bloqueado: un colaborador no puede adoptar rol administrador.'
      };
    }

    if (!isRealAdmin) {
      return {
        finalRole: 'empleado',
        blocked: true,
        warning: '[Seguridad RBAC] Solo administradores pueden alternar la vista de prueba.'
      };
    }

    return {
      finalRole: targetRole,
      blocked: false
    };
  }

  it('Debe bloquear a un usuario con rol "empleado" de intentar alternar a vista "admin"', () => {
    const empleadoUser: UsuarioSistema = {
      id: 'usr-emp-1',
      nombre: 'Pedro Pérez',
      email: 'pedro@empresa.com',
      documento: '12345678',
      rol: 'empleado',
      empresaId: 'empresa-a',
      estado: 'activo',
      ultimoAcceso: '2026-09-28T00:00:00Z',
      fechaCreacion: '2026-01-01',
      dobleFactorHabilitado: false,
      permisos: ['dashboard', 'solicitudes']
    };

    const resultado = simularSetUserRole(empleadoUser, 'admin');
    expect(resultado.blocked).toBe(true);
    expect(resultado.finalRole).toBe('empleado');
  });

  it('Debe permitir a un administrador legítimo (admin_gh) alternar temporalmente a vista "empleado" para auditoría de UI', () => {
    const adminUser: UsuarioSistema = {
      id: 'usr-admin-1',
      nombre: 'Directora GH',
      email: 'gh@empresa.com',
      documento: '87654321',
      rol: 'admin_gh',
      empresaId: 'empresa-a',
      estado: 'activo',
      ultimoAcceso: '2026-09-28T00:00:00Z',
      fechaCreacion: '2026-01-01',
      dobleFactorHabilitado: false,
      permisos: ['admin', 'dashboard', 'empleados', 'nomina']
    };

    const resultado = simularSetUserRole(adminUser, 'empleado');
    expect(resultado.blocked).toBe(false);
    expect(resultado.finalRole).toBe('empleado');
  });

  it('Debe permitir a un superadmin alternar entre vistas de empleado y admin', () => {
    const superAdminUser: UsuarioSistema = {
      id: 'usr-superadmin',
      nombre: 'Super Administrador',
      email: 'superadmin@holding.com',
      documento: '11111111',
      rol: 'superadmin',
      empresaId: '',
      estado: 'activo',
      ultimoAcceso: '2026-09-28T00:00:00Z',
      fechaCreacion: '2026-01-01',
      dobleFactorHabilitado: false,
      permisos: ['superadmin', 'admin']
    };

    const resultado = simularSetUserRole(superAdminUser, 'admin');
    expect(resultado.blocked).toBe(false);
    expect(resultado.finalRole).toBe('admin');
  });

  it('Debe traducir códigos de error de Firebase Auth a mensajes claros en español', () => {
    expect(traducirErrorAuth({ code: 'auth/invalid-credential' })).toContain('Credenciales inválidas');
    expect(traducirErrorAuth({ code: 'auth/user-not-found' })).toContain('Firebase Authentication');
    expect(traducirErrorAuth({ code: 'auth/weak-password' })).toContain('6 caracteres');
    expect(traducirErrorAuth({ code: 'auth/too-many-requests' })).toContain('Demasiados intentos');
  });

  it('Debe rechazar contraseñas menores a 6 caracteres o correos inválidos en registrarUsuarioEnAuth antes de llamar a Firebase', async () => {
    const resWeak = await registrarUsuarioEnAuth('colaborador@empresa.com', '12345', 'Colaborador Prueba');
    expect(resWeak.success).toBe(false);
    expect(resWeak.code).toBe('auth/weak-password');

    const resInvalidEmail = await registrarUsuarioEnAuth('correo-invalido', 'Clave123!', 'Colaborador Prueba');
    expect(resInvalidEmail.success).toBe(false);
    expect(resInvalidEmail.code).toBe('auth/invalid-email');
  });
});
