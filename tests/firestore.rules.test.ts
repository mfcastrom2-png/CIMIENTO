import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Suite de Pruebas Unitarias de Seguridad para Firestore Security Rules
 * Valida la lógica de negocio, privacidad de datos personales (Habeas Data),
 * modelo de empresa única y reglas de control de acceso RBAC.
 */
describe('Firestore Security Rules - Single-Tenant, PII Protection & RBAC Suite', () => {
  const rulesPath = path.resolve(__dirname, '../firestore.rules');
  const rulesContent = fs.readFileSync(rulesPath, 'utf8');

  // Helper para simular la evaluación de lectura de expedientes de empleados (SEC-A01)
  function evaluarLecturaEmpleado(
    auth: { uid: string; token?: { email?: string; role?: string; superadmin?: boolean; admin_gh?: boolean; asesor_externo?: boolean } } | null,
    userDoc: { rol: string; empleadoId?: string } | null,
    targetEmpleado: { id: string; email?: string; persona?: { emailPersonal?: string } }
  ): boolean {
    if (!auth) return false;
    const isAdmin = auth.token?.superadmin === true || auth.token?.admin_gh === true || auth.token?.role === 'superadmin' || auth.token?.role === 'admin_gh' || ['superadmin', 'admin_gh'].includes(userDoc?.rol || '');
    const isExternalAdvisor = auth.token?.asesor_externo === true || auth.token?.role === 'asesor_externo' || userDoc?.rol === 'asesor_externo';
    if (isAdmin || isExternalAdvisor) return true;

    // Solo el propio empleado puede leer su expediente
    const esMismoEmail = auth.token?.email && (targetEmpleado.email === auth.token.email || targetEmpleado.persona?.emailPersonal === auth.token.email);
    const esMismoEmpleadoId = userDoc?.empleadoId && userDoc.empleadoId === targetEmpleado.id;
    return Boolean(esMismoEmail || esMismoEmpleadoId);
  }

  // Helper para simular la evaluación de lectura de solicitudes privadas (SEC-A02)
  function evaluarLecturaSolicitud(
    auth: { uid: string; token?: { email?: string; role?: string; superadmin?: boolean; admin_gh?: boolean; asesor_externo?: boolean } } | null,
    userDoc: { rol: string; empleadoId?: string } | null,
    targetSolicitud: { empleadoId: string; empleadoEmail?: string }
  ): boolean {
    if (!auth) return false;
    const isAdmin = ['superadmin', 'admin_gh'].includes(userDoc?.rol || '') || auth.token?.superadmin === true || auth.token?.admin_gh === true;
    const isExternalAdvisor = auth.token?.asesor_externo === true || auth.token?.role === 'asesor_externo' || userDoc?.rol === 'asesor_externo';
    if (isAdmin || isExternalAdvisor) return true;

    // Solo el solicitante puede leer su propia solicitud médica o permiso
    const esMismoEmail = auth.token?.email && targetSolicitud.empleadoEmail === auth.token.email;
    const esMismoEmpleadoId = userDoc?.empleadoId && targetSolicitud.empleadoId === userDoc.empleadoId;
    return Boolean(esMismoEmail || esMismoEmpleadoId);
  }

  // Helper para simular la regla de creación de usuarios
  function evaluarCrearUsuario(
    auth: { uid: string; token?: { role?: string; superadmin?: boolean; admin_gh?: boolean } } | null,
    targetUid: string,
    requestedData: { rol?: string }
  ): boolean {
    if (!auth) return false;
    const isAdmin = auth.token?.superadmin === true || auth.token?.admin_gh === true || auth.token?.role === 'superadmin' || auth.token?.role === 'admin_gh';
    if (isAdmin) return true;

    if (auth.uid !== targetUid) return false;
    if (requestedData.rol && requestedData.rol !== 'empleado') return false;
    return true;
  }

  // Helper para simular la regla de actualización de capacitaciones
  function evaluarUpdateCapacitacion(
    auth: { uid: string; token?: { role?: string } } | null,
    userDoc: { rol: string } | null,
    resourceData: { titulo: string; participantes: any[] },
    requestedData: { titulo: string; participantes: any[]; updatedAt?: string }
  ): boolean {
    if (!auth || !userDoc) return false;
    const isSSTorAdmin = ['superadmin', 'admin_gh', 'responsable_sst'].includes(userDoc.rol);
    if (isSSTorAdmin) return true;

    // Empleado solo puede modificar participantes o updatedAt
    const keysModificadas = Object.keys(requestedData).filter(
      k => JSON.stringify((requestedData as any)[k]) !== JSON.stringify((resourceData as any)[k])
    );
    return keysModificadas.every(k => k === 'participantes' || k === 'updatedAt');
  }

  describe('1. Protección de Salarios y Datos Personales en /empleados (SEC-A01)', () => {
    it('Debe denegar que un empleado lea el expediente y salario de otro colaborador', () => {
      const authUser = { uid: 'user-emp-1', token: { email: 'juan@empresa.com' } };
      const userDoc = { rol: 'empleado', empleadoId: 'emp-1' };
      const otroEmpleado = { id: 'emp-2', email: 'pedro@empresa.com' };

      const permitido = evaluarLecturaEmpleado(authUser, userDoc, otroEmpleado);
      expect(permitido).toBe(false);
    });

    it('Debe permitir que un empleado lea su propio expediente', () => {
      const authUser = { uid: 'user-emp-1', token: { email: 'juan@empresa.com' } };
      const userDoc = { rol: 'empleado', empleadoId: 'emp-1' };
      const propioEmpleado = { id: 'emp-1', email: 'juan@empresa.com' };

      const permitido = evaluarLecturaEmpleado(authUser, userDoc, propioEmpleado);
      expect(permitido).toBe(true);
    });

    it('Debe permitir que un administrador lea cualquier expediente de empleado', () => {
      const authAdmin = { uid: 'user-admin', token: { email: 'gh@empresa.com', admin_gh: true } };
      const userDoc = { rol: 'admin_gh' };
      const cualquierEmpleado = { id: 'emp-99', email: 'carlos@empresa.com' };

      const permitido = evaluarLecturaEmpleado(authAdmin, userDoc, cualquierEmpleado);
      expect(permitido).toBe(true);
    });
  });

  describe('2. Privacidad de Solicitudes e Incapacidades Médicas (SEC-A02)', () => {
    it('Debe denegar que un empleado consulte las solicitudes o incapacidades de otro colaborador', () => {
      const authUser = { uid: 'user-emp-1', token: { email: 'juan@empresa.com' } };
      const userDoc = { rol: 'empleado', empleadoId: 'emp-1' };
      const solicitudAjena = { empleadoId: 'emp-2', empleadoEmail: 'pedro@empresa.com' };

      const permitido = evaluarLecturaSolicitud(authUser, userDoc, solicitudAjena);
      expect(permitido).toBe(false);
    });

    it('Debe permitir que un empleado consulte sus propias solicitudes', () => {
      const authUser = { uid: 'user-emp-1', token: { email: 'juan@empresa.com' } };
      const userDoc = { rol: 'empleado', empleadoId: 'emp-1' };
      const solicitudPropia = { empleadoId: 'emp-1', empleadoEmail: 'juan@empresa.com' };

      const permitido = evaluarLecturaSolicitud(authUser, userDoc, solicitudPropia);
      expect(permitido).toBe(true);
    });

    it('Debe permitir que un administrador consulte todas las solicitudes', () => {
      const authAdmin = { uid: 'user-admin', token: { email: 'gh@empresa.com' } };
      const userDoc = { rol: 'admin_gh' };
      const cualquierSolicitud = { empleadoId: 'emp-3', empleadoEmail: 'ana@empresa.com' };

      const permitido = evaluarLecturaSolicitud(authAdmin, userDoc, cualquierSolicitud);
      expect(permitido).toBe(true);
    });
  });

  describe('3. Registro de Usuario y Prevención de Escalación de Privilegios', () => {
    it('Debe denegar que un usuario nuevo se auto-asigne rol: "admin_gh" o "superadmin"', () => {
      const authUser = { uid: 'nuevo-uid' };
      const dataInvalida = { rol: 'admin_gh' };

      const permitido = evaluarCrearUsuario(authUser, 'nuevo-uid', dataInvalida);
      expect(permitido).toBe(false);
    });

    it('Debe permitir que un usuario nuevo se cree con rol: "empleado"', () => {
      const authUser = { uid: 'nuevo-uid' };
      const dataValida = { rol: 'empleado' };

      const permitido = evaluarCrearUsuario(authUser, 'nuevo-uid', dataValida);
      expect(permitido).toBe(true);
    });

    it('Las reglas en firestore.rules deben restringir el auto-create a rol empleado', () => {
      expect(rulesContent).toContain("request.resource.data.rol == 'empleado'");
    });
  });

  describe('4. Capacitaciones - Actualización de Asistencia y Exámenes por Empleados', () => {
    it('Debe permitir que un empleado registre su asistencia/examen sin alterar el título del curso', () => {
      const authUser = { uid: 'emp-1' };
      const userDoc = { rol: 'empleado' };
      const cursoOriginal = {
        titulo: 'Curso de Alturas Res. 4272',
        participantes: []
      };
      const cursoConAsistencia = {
        titulo: 'Curso de Alturas Res. 4272',
        participantes: [{ empleadoId: 'emp-1', asistenciaConfirmada: true }],
        updatedAt: '2026-09-28T12:00:00Z'
      };

      const permitido = evaluarUpdateCapacitacion(authUser, userDoc, cursoOriginal, cursoConAsistencia);
      expect(permitido).toBe(true);
    });

    it('Debe denegar que un empleado modifique el título o contenido del curso de capacitación', () => {
      const authUser = { uid: 'emp-1' };
      const userDoc = { rol: 'empleado' };
      const cursoOriginal = {
        titulo: 'Curso de Alturas Res. 4272',
        participantes: []
      };
      const cursoAlterado = {
        titulo: 'Título Modificado Ilegalmente',
        participantes: [{ empleadoId: 'emp-1', asistenciaConfirmada: true }]
      };

      const permitido = evaluarUpdateCapacitacion(authUser, userDoc, cursoOriginal, cursoAlterado);
      expect(permitido).toBe(false);
    });

    it('Las reglas en firestore.rules deben usar affectedKeys().hasOnly(["participantes", "updatedAt"])', () => {
      expect(rulesContent).toContain("request.resource.data.diff(resource.data).affectedKeys().hasOnly(['participantes', 'updatedAt'])");
    });
  });

  describe('5. Auditoría Inmutable, Parámetros y Catch-All Deny-by-Default', () => {
    it('Las reglas de auditoría en firestore.rules deben ser append-only con inmutabilidad estricta', () => {
      expect(rulesContent).toContain('match /auditoria_sistema/{logId}');
      expect(rulesContent).toContain('allow update, delete: if false;');
      expect(rulesContent).toContain('match /logs_auditoria/{logId}');
      expect(rulesContent).toContain('request.resource.data.usuarioId == request.auth.uid');
    });

    it('Las reglas de firestore.rules deben permitir lectura de parámetros legales para colaboradores', () => {
      expect(rulesContent).toContain('match /configuracion_nomina/{docId}');
      expect(rulesContent).toContain('allow read: if signedIn();');
    });

    it('Debe tener una regla catch-all Deny-by-Default (Zero Trust)', () => {
      expect(rulesContent).toContain('match /{document=**}');
      expect(rulesContent).toContain('allow read, write: if false;');
    });

    it('Las reglas deben proteger la colección certificados_emitidos con lectura pública y escritura SST/Admin', () => {
      expect(rulesContent).toContain('match /certificados_emitidos/{codigoId}');
      expect(rulesContent).toContain('allow read: if true;');
      expect(rulesContent).toContain('allow write: if isSSTorAdmin();');
    });

    it('Las reglas de nómina deben permitir lectura al empleado vinculado por empleadoId aun sin email verificado', () => {
      expect(rulesContent).toContain('match /nominas/{nominaId}');
      expect(rulesContent).toContain('resource.data.empleadoId == currentUser().data.empleadoId');
      expect(rulesContent).toContain("(isEmailVerified() && 'email' in request.auth.token && (");
    });
  });

  describe('6. Perfil Asesor Externo (asesor_externo) — Consulta Global y Bloqueo de Escritura', () => {
    it('Debe definir la función isExternalAdvisor() soportando rol en /usuarios o custom claims', () => {
      expect(rulesContent).toContain('function isExternalAdvisor()');
      expect(rulesContent).toContain("return hasRole(['asesor_externo']);");
      expect(rulesContent).toContain("request.auth.token.asesor_externo == true && 'asesor_externo' in roles");
    });

    it('Debe permitir que un asesor externo consulte expedientes y solicitudes en modo lectura', () => {
      const authAsesor = { uid: 'user-asesor', token: { email: 'asesor@externo.co' } };
      const userDocAsesor = { rol: 'asesor_externo' };
      const cualquierEmpleado = { id: 'emp-99', email: 'carlos@empresa.com' };
      const cualquierSolicitud = { empleadoId: 'emp-99', empleadoEmail: 'carlos@empresa.com' };

      expect(evaluarLecturaEmpleado(authAsesor, userDocAsesor, cualquierEmpleado)).toBe(true);
      expect(evaluarLecturaSolicitud(authAsesor, userDocAsesor, cualquierSolicitud)).toBe(true);
    });

    it('Las reglas en firestore.rules deben habilitar lectura para isExternalAdvisor() en colecciones restringidas', () => {
      const collectionsWithExternalRead = [
        'match /usuarios/{uid}',
        'match /empleados/{empleadoId}',
        'match /solicitudes_epp/{solicitudId}',
        'match /solicitudes/{solicitudId}',
        'match /evaluaciones/{evaluacionId}',
        'match /nominas/{nominaId}',
        'match /periodos_nomina/{periodoId}',
        'match /saldos_iniciales/{docId}',
        'match /auditoria_sistema/{logId}',
        'match /logs_auditoria/{logId}',
        'match /configuracion_sistema/{docId}',
        'match /bitacora_correos/{logId}',
        'match /examenes_medicos_ocupacionales/{examenId}'
      ];

      collectionsWithExternalRead.forEach(coll => {
        expect(rulesContent).toContain(coll);
      });
      const occurrences = rulesContent.match(/isExternalAdvisor\(\)/g) || [];
      expect(occurrences.length).toBeGreaterThanOrEqual(20);
    });

    it('Las reglas en firestore.rules deben bloquear toda escritura de asesor_externo mediante !isExternalAdvisor() y isAdmin()/isSSTorAdmin()', () => {
      expect(rulesContent).toContain("affectedKeys().hasOnly(['votos', 'participantes', 'votantes', 'candidatos', 'updatedAt'])");
      expect(rulesContent).toContain('allow create: if !isExternalAdvisor() && signedIn()');
      expect(rulesContent).toContain('&& !isExternalAdvisor()');
    });

    it('Las reglas deben proteger el índice acceso_colaboradores sin listado público y restringir correos a rol empleado', () => {
      expect(rulesContent).toContain('match /acceso_colaboradores/{docId}');
      expect(rulesContent).toContain('allow get: if isValidAccesoDocId(docId);');
      expect(rulesContent).toContain('allow list: if isAdmin();');
      expect(rulesContent).toContain("(request.resource.data.rol == 'empleado' || request.resource.data.email == '')");
    });

    it('Las reglas deben impedir que no administradores modifiquen o eliminen documentos existentes en /empleados/{empleadoId}', () => {
      expect(rulesContent).toContain('function isOnlyAppendingSignedContractDoc()');
      expect(rulesContent).toContain("!request.resource.data.diff(resource.data).affectedKeys().hasAny(['documentos'])");
      expect(rulesContent).toContain('|| isOnlyAppendingSignedContractDoc()');
      expect(rulesContent).toContain('newDocs.size() == oldDocs.size() + 1');
      expect(rulesContent).toContain('newDocs.hasAll(oldDocs)');
      expect(rulesContent).toContain("newDocs[0].tipoDocumento == 'Contrato Laboral'");
    });
  });

  describe('7. Permiso Delegado Operativo de Entrega de EPPs (epps-entrega)', () => {
    it('Debe definir canManageEpp() validando epps-entrega y bloqueando asesor_externo', () => {
      expect(rulesContent).toContain('function canManageEpp()');
      expect(rulesContent).toContain('return !isExternalAdvisor()');
      expect(rulesContent).toContain("'epps-entrega' in currentUser().data.permisos");
    });

    it('Debe permitir create/update de inventario_epp a canManageEpp() manteniendo delete en isSSTorAdmin()', () => {
      const invStart = rulesContent.indexOf('match /inventario_epp/{eppId}');
      const invEnd = rulesContent.indexOf('match /solicitudes_epp/{solicitudId}', invStart);
      const invBlock = rulesContent.slice(invStart, invEnd);

      expect(invBlock).toContain('allow create, update: if canManageEpp();');
      expect(invBlock).toContain('allow delete: if isSSTorAdmin();');
    });

    it('Debe permitir read/create/update operativo de solicitudes_epp a canManageEpp() manteniendo delete en isAdmin()', () => {
      const solStart = rulesContent.indexOf('match /solicitudes_epp/{solicitudId}');
      const solEnd = rulesContent.indexOf('match /solicitudes/{solicitudId}');
      const solBlock = rulesContent.slice(solStart, solEnd);

      expect(solBlock).toContain('allow read: if canManageEpp()');
      expect(solBlock).toContain('canManageEpp()');
      expect(solBlock).toContain('allow update: if canManageEpp();');
      expect(solBlock).toContain('allow delete: if isAdmin();');
    });

    it('Debe habilitar epps-inventario en canManageEpp() y bloquear autoasignación de permisos EPP al crear usuario', () => {
      expect(rulesContent).toContain("'epps-inventario' in currentUser().data.permisos");
      expect(rulesContent).toContain("!request.resource.data.permisos.hasAny(['epps-entrega', 'epps-inventario', 'usuarios', 'configuracion', 'datos', 'auditoria', 'nomina'])");
    });
  });

  describe('8. Guardas CEL de existencia para tokens sin Custom Claims en /solicitudes', () => {
    it('Debe validar existencia con "in request.auth.token" en hasRole() e isEmailVerified()', () => {
      expect(rulesContent).toContain("'role' in request.auth.token");
      expect(rulesContent).toContain("'superadmin' in request.auth.token");
      expect(rulesContent).toContain("'admin_gh' in request.auth.token");
      expect(rulesContent).toContain("'responsable_sst' in request.auth.token");
      expect(rulesContent).toContain("'asesor_externo' in request.auth.token");
      expect(rulesContent).toContain("'email_verified' in request.auth.token");
      expect(rulesContent).toContain("'firebase' in request.auth.token");
      expect(rulesContent).toContain("'rol' in currentUser().data");
    });

    it('Debe validar existencia de estado y campos de correo/empleadoId en /solicitudes', () => {
      const solStart = rulesContent.indexOf('match /solicitudes/{solicitudId}');
      const solEnd = rulesContent.indexOf('match /vacaciones/{vacacionId}', solStart);
      const solBlock = rulesContent.slice(solStart, solEnd);

      expect(solBlock).toContain("'estado' in request.resource.data");
      expect(solBlock).toContain("'email' in request.auth.token");
      expect(solBlock).toContain("'empleadoEmail' in resource.data");
      expect(solBlock).toContain("'empleadoId' in resource.data");
    });
  });

  describe('9. Módulo de Contratación: plantillas_contratos y otrosi_contratos', () => {
    it('Debe restringir escritura de plantillas_contratos a isAdmin() y permitir solo tipos válidos sin eliminación', () => {
      const start = rulesContent.indexOf('match /plantillas_contratos/{tipoId}');
      const end = rulesContent.indexOf('match /otrosi_contratos/{otrosiId}', start);
      const block = rulesContent.slice(start, end);

      expect(block).toContain('allow read: if signedIn();');
      expect(block).toContain('allow create, update: if isAdmin()');
      expect(block).toContain("tipoId in ['fijo', 'indefinido', 'obra_labor']");
      expect(block).toContain('allow delete: if false;');
    });

    it('Debe aislar otrosi_contratos por titularidad/rol y permitir al trabajador actualizar solo su firma', () => {
      const start = rulesContent.indexOf('match /otrosi_contratos/{otrosiId}');
      const end = rulesContent.indexOf('// Default deny catch-all', start);
      const block = rulesContent.slice(start, end);

      expect(block).toContain('allow read: if isAdmin()');
      expect(block).toContain('isExternalAdvisor()');
      expect(block).toContain('resource.data.empleadoId == currentUser().data.empleadoId');
      expect(block).toContain('allow create, delete: if isAdmin();');
      expect(block).toContain("resource.data.estado == 'Pendiente de Firma'");
      expect(block).toContain("affectedKeys().hasOnly(['firmaTrabajador', 'estado', 'hashSha256', 'updatedAt'])");
      expect(block).toContain("request.resource.data.firmaTrabajador is map");
    });
  });

  describe('10. Endurecimiento contra Escalación, IDOR y Scraping', () => {
    it('Debe bloquear cambio de empleadoId, estado o email en auto-actualización de /usuarios/{uid}', () => {
      const start = rulesContent.indexOf('match /usuarios/{uid}');
      const end = rulesContent.indexOf('function isValidAccesoDocId', start);
      const block = rulesContent.slice(start, end);

      expect(block).toContain('request.resource.data.empleadoId == resource.data.empleadoId');
      expect(block).toContain('request.resource.data.estado == resource.data.estado');
      expect(block).toContain('request.resource.data.email == resource.data.email');
      expect(block).toContain("request.resource.data.estado == 'activo'");
    });

    it('Debe impedir listado masivo anónimo de pre-selección y restringir campos editables en /empleados', () => {
      const start = rulesContent.indexOf('match /empleados/{empleadoId}');
      const end = rulesContent.indexOf('match /cargos/{cargoId}', start);
      const block = rulesContent.slice(start, end);

      expect(block).toContain('allow get:');
      expect(block).toContain('allow list:');
      expect(block).toContain('request.query.limit == 1 && isPreseleccionRecord()');
      expect(block).toContain('affectedKeys().hasOnly([');
    });

    it('Debe exigir titularidad en creación de /solicitudes y restringir /bitacora_correos', () => {
      const solStart = rulesContent.indexOf('match /solicitudes/{solicitudId}');
      const solEnd = rulesContent.indexOf('match /vacaciones/{vacacionId}', solStart);
      const solBlock = rulesContent.slice(solStart, solEnd);
      expect(solBlock).toContain('request.resource.data.empleadoId == currentUser().data.empleadoId');

      const bitStart = rulesContent.indexOf('match /bitacora_correos/{logId}');
      const bitEnd = rulesContent.indexOf('match /indicadores_sst/{indicadorId}', bitStart);
      const bitBlock = rulesContent.slice(bitStart, bitEnd);
      expect(bitBlock).toContain('allow create: if !isExternalAdvisor() && isSSTorAdmin();');
    });

    it('Debe restringir lectura de colecciones comerciales, listado de certificados y borrado en capacitaciones/votaciones', () => {
      const certStart = rulesContent.indexOf('match /certificados_emitidos/{codigoId}');
      const certEnd = rulesContent.indexOf('match /plantillas_contratos/{tipoId}', certStart);
      const certBlock = rulesContent.slice(certStart, certEnd);
      expect(certBlock).toContain('allow get: if true;');
      expect(certBlock).toContain('allow list: if isSSTorAdmin() || isExternalAdvisor();');

      const capStart = rulesContent.indexOf('match /capacitaciones/{capId}');
      const capEnd = rulesContent.indexOf('match /auditoria_sistema/{logId}', capStart);
      const capBlock = rulesContent.slice(capStart, capEnd);
      expect(capBlock).toContain('request.resource.data.participantes.size() >= resource.data.participantes.size()');

      const votStart = rulesContent.indexOf('match /votaciones_sst/{votacionId}');
      const votEnd = rulesContent.indexOf('match /evaluaciones/{evaluacionId}', votStart);
      const votBlock = rulesContent.slice(votStart, votEnd);
      expect(votBlock).toContain("affectedKeys().hasOnly(['votos', 'participantes', 'votantes', 'candidatos', 'updatedAt'])");

      expect(rulesContent).toContain('function isCommercialRole()');
    });
  });
});


