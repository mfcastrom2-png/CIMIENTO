import { initializeApp, getApps, getApp, deleteApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { generarPasswordTemporalSeguro } from '../utils/accesoColaboradorUtils';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  updateProfile,
  sendPasswordResetEmail,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  User as FirebaseUser
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  getDocFromServer,
  query,
  where,
  orderBy,
  limit,
  startAfter,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  Empleado,
  Cargo,
  AreaOrganizacion,
  ProcesoOrganizacion,
  ParametrosLegalesNomina,
  ItemInventarioEPP,
  SolicitudEntregaEPP,
  Solicitud,
  EvaluacionDesempeno,
  UsuarioSistema,
  RolSistema,
  PeriodoNomina,
  LiquidacionEmpleadoNomina,
  EventoAuditoria,
  AccionAuditoria,
  AnuncioSlide,
  DocumentoMuroPDF,
  Capacitacion,
  RegistroParticipanteCapacitacion,
  ConfiguracionEmpresa,
  SaldoInicialEmpleadoNomina,
  ControlVacacionesEmpleado,
  SolicitudVacacionDetalle,
  PlantillaContratoLaboral,
  TipoPlantillaContrato,
  OtrosiContrato
} from '../types';
import { obtenerPermisosPorDefecto } from '../data/usuariosYVotacionesData';
import { initialAreas, initialProcesos, INITIAL_CARGOS } from '../data/initialData';
import { isModoSoloLecturaActivo, lanzarErrorSoloLectura, MENSAJE_SOLO_LECTURA } from '../utils/soloLecturaUtils';
import {
  normalizarDocumentoLogin,
  esEntradaCorreoElectronico,
  enmascararCorreoParaRecuperacion,
  esCorreoSinteticoColaborador,
  construirRegistroIndiceAcceso,
  evaluarAccesoPorCedula,
  MENSAJE_SOLO_COLABORADORES_CEDULA,
  RegistroIndiceAccesoColaborador
} from '../utils/accesoColaboradorUtils';

// 1. Inicialización de Firebase con soporte de Long Polling para proxies y contenedores
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// 1.1 Configuración de Firebase App Check (reCAPTCHA Enterprise)
const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
if (typeof window !== 'undefined') {
  if (recaptchaSiteKey) {
    try {
      if (import.meta.env.DEV) {
        // @ts-expect-error Firebase App Check debug token setup
        self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
      }
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey),
        isTokenAutoRefreshEnabled: true
      });
      console.info('[Security] Firebase App Check activado con reCAPTCHA Enterprise.');
    } catch (appCheckError) {
      console.warn('[Security] Advertencia al inicializar App Check:', appCheckError);
    }
  } else if (import.meta.env.PROD) {
    console.warn('[Security] ADVERTENCIA: VITE_RECAPTCHA_SITE_KEY no está configurado en producción. Firebase App Check permanece inactivo.');
  }
}

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Inicialización de Firestore según directriz de la habilidad firebase-integration con AutoDetectLongPolling para máxima resiliencia en red
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true
}, firebaseConfig.firestoreDatabaseId);

// Estructuras de Error y Diagnóstico según directriz SKILL.md
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): void {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.warn('Diagnóstico Firestore: ', JSON.stringify(errInfo));
}

// Validación de conectividad con timeout y tolerancia a modo offline/caché
export async function testConnection(): Promise<boolean> {
  try {
    const timeoutPromise = new Promise<boolean>((_, reject) =>
      setTimeout(() => reject(new Error('Connection timeout')), 4000)
    );
    const docPromise = getDocFromServer(doc(db, 'test', 'connection')).then(() => true);
    return await Promise.race([docPromise, timeoutPromise]);
  } catch (error) {
    console.info('[Firestore] Cliente operando en modo offline / caché local.');
    return false;
  }
}

// 2. Servicios de Autenticación
export const traducirErrorAuth = (err: any): string => {
  const code = err?.code || '';
  const msg = err?.message || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Credenciales inválidas. Verifique su correo electrónico y contraseña asignada.';
    case 'auth/user-not-found':
      return 'No existe una cuenta activada con este correo en Firebase Authentication. Solicite a Gestión Humana activar su acceso en Gestión de Usuarios.';
    case 'auth/user-disabled':
      return 'Esta cuenta de acceso se encuentra deshabilitada. Contacte a Gestión Humana.';
    case 'auth/invalid-email':
      return 'El formato del correo electrónico no es válido.';
    case 'auth/email-already-in-use':
      return 'Este correo ya se encuentra registrado en Firebase Authentication.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/operation-not-allowed':
      return 'El inicio de sesión con Correo y Contraseña no está habilitado en Firebase Authentication Console.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos recientes. Por seguridad, espere unos minutos antes de intentar nuevamente.';
    case 'auth/unauthorized-domain':
      return 'El dominio actual no está autorizado en Firebase Authentication.';
    case 'auth/requires-recent-login':
      return 'Por seguridad, vuelva a iniciar sesión antes de actualizar su contraseña.';
    case 'auth/network-request-failed':
      return 'Error de conexión de red al comunicarse con el servidor de autenticación.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de autenticación con Google antes de completar el ingreso.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana emergente de Google. Permita las ventanas emergentes para este sitio.';
    case 'auth/cedula-solo-colaboradores':
      return msg || MENSAJE_SOLO_COLABORADORES_CEDULA;
    default:
      return msg || 'No fue posible completar la operación de autenticación.';
  }
};

export const loginConEmail = async (email: string, pass: string) => {
  return await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), pass);
};

/**
 * Permite iniciar sesión usando el número de cédula como usuario EXCLUSIVAMENTE
 * para cuentas con rol 'empleado' (colaboradores).
 */
export const loginConCedulaColaborador = async (
  cedula: string,
  pass: string
): Promise<{ user: FirebaseUser; profile: UsuarioSistema }> => {
  const cedulaNorm = normalizarDocumentoLogin(cedula);
  if (!cedulaNorm) {
    const err: any = new Error('Por favor ingrese un número de cédula válido o su correo electrónico.');
    err.code = 'auth/invalid-email';
    throw err;
  }

  let registroIndice: RegistroIndiceAccesoColaborador | null = null;
  try {
    const idxSnap = await getDoc(doc(db, 'acceso_colaboradores', cedulaNorm));
    if (idxSnap.exists()) {
      registroIndice = idxSnap.data() as RegistroIndiceAccesoColaborador;
    }
  } catch (errIdx) {
    console.debug('Consulta puntual de índice de acceso por cédula:', errIdx);
  }

  let emailObjetivo = '';
  if (registroIndice) {
    const evaluacion = evaluarAccesoPorCedula(registroIndice);
    if (!evaluacion.permitido || !evaluacion.email) {
      const err: any = new Error(evaluacion.mensaje || MENSAJE_SOLO_COLABORADORES_CEDULA);
      err.code =
        evaluacion.motivo === 'inactive'
          ? 'auth/user-disabled'
          : 'auth/cedula-solo-colaboradores';
      throw err;
    }
    emailObjetivo = evaluacion.email;
  } else {
    // Respaldo para cuentas de colaborador generadas sin correo real antes de sincronizar índice
    emailObjetivo = `${cedulaNorm}@bgroup.com.co`;
  }

  let credential;
  try {
    credential = await signInWithEmailAndPassword(auth, emailObjetivo, pass);
  } catch (authErr: any) {
    if (
      !registroIndice &&
      (authErr?.code === 'auth/user-not-found' || authErr?.code === 'auth/invalid-credential')
    ) {
      const err: any = new Error(
        'No se encontró un acceso habilitado para esa cédula de colaborador o la contraseña no coincide. Verifique su número de documento o solicite a Gestión Humana verificar su perfil.'
      );
      err.code = authErr.code;
      throw err;
    }
    throw authErr;
  }

  const profile = await obtenerPerfilUsuario(credential.user.uid, emailObjetivo);
  const estadoNorm = (profile?.estado || 'activo').trim().toLowerCase();

  if (!profile || estadoNorm !== 'activo') {
    await signOut(auth).catch(() => {});
    throw new Error('La cuenta no tiene un perfil activo autorizado. Contacte al administrador.');
  }

  if (profile.rol !== 'empleado') {
    await signOut(auth).catch(() => {});
    const err: any = new Error(MENSAJE_SOLO_COLABORADORES_CEDULA);
    err.code = 'auth/cedula-solo-colaboradores';
    throw err;
  }

  return { user: credential.user, profile };
};

export const solicitarRestablecimientoClave = async (email: string) => {
  const emailLimpio = email.trim().toLowerCase();
  if (!emailLimpio || !emailLimpio.includes('@')) {
    const err: any = new Error('El formato del correo electrónico no es válido.');
    err.code = 'auth/invalid-email';
    throw err;
  }
  auth.languageCode = 'es';
  const originUrl = typeof window !== 'undefined' && /^https?:\/\//i.test(window.location.origin)
    ? window.location.origin
    : '';
  if (originUrl) {
    try {
      return await sendPasswordResetEmail(auth, emailLimpio, {
        url: originUrl,
        handleCodeInApp: false
      });
    } catch (err: any) {
      if (err?.code === 'auth/unauthorized-continue-uri' || err?.code === 'auth/invalid-continue-uri') {
        return await sendPasswordResetEmail(auth, emailLimpio);
      }
      throw err;
    }
  }
  return await sendPasswordResetEmail(auth, emailLimpio);
};

export const solicitarRestablecimientoPorIdentificador = async (
  identificador: string
): Promise<{ emailDestino: string; esEnmascarado: boolean }> => {
  const limpio = (identificador || '').trim();
  if (esEntradaCorreoElectronico(limpio)) {
    const emailLimpio = limpio.toLowerCase();
    await solicitarRestablecimientoClave(emailLimpio);
    return { emailDestino: emailLimpio, esEnmascarado: false };
  }

  const cedulaNorm = normalizarDocumentoLogin(limpio);
  if (!cedulaNorm) {
    const err: any = new Error('Ingrese su número de cédula (colaboradores) o correo electrónico válido.');
    err.code = 'auth/invalid-email';
    throw err;
  }

  const idxSnap = await getDoc(doc(db, 'acceso_colaboradores', cedulaNorm));
  if (!idxSnap.exists()) {
    throw new Error(
      'No encontramos un correo asociado a esa cédula de colaborador. Ingrese su correo electrónico o solicite ayuda a Gestión Humana.'
    );
  }

  const evaluacion = evaluarAccesoPorCedula(idxSnap.data() as RegistroIndiceAccesoColaborador);
  if (!evaluacion.permitido || !evaluacion.email) {
    throw new Error(evaluacion.mensaje || MENSAJE_SOLO_COLABORADORES_CEDULA);
  }

  if (esCorreoSinteticoColaborador(evaluacion.email, cedulaNorm)) {
    throw new Error(
      'Esta cuenta de colaborador fue configurada sin un correo electrónico personal o corporativo real. Solicite a Gestión Humana restablecer su clave temporal.'
    );
  }

  await solicitarRestablecimientoClave(evaluacion.email);
  return {
    emailDestino: enmascararCorreoParaRecuperacion(evaluacion.email),
    esEnmascarado: true
  };
};

export const cambiarContrasenaUsuarioActual = async (claveActual: string, claveNueva: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No hay una sesión autenticada activa.');
  }
  if (!claveNueva || claveNueva.length < 6) {
    const err: any = new Error('La nueva contraseña debe tener al menos 6 caracteres.');
    err.code = 'auth/weak-password';
    throw err;
  }
  const hasPasswordProvider = user.providerData?.some(p => p.providerId === 'password');
  if (!hasPasswordProvider) {
    throw new Error('Esta cuenta inició sesión únicamente con Google. Gestione su contraseña desde su cuenta de Google o utilice "¿Olvidó su contraseña?" para vincular una clave local.');
  }
  const credential = EmailAuthProvider.credential(user.email, claveActual);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, claveNueva);
  try {
    await updateDoc(doc(db, 'usuarios', user.uid), {
      requiereCambioPassword: false
    });
  } catch {
    // No bloquear el cambio si el documento aún no requiere actualización
  }
};

export const registrarConEmail = async (
  email: string,
  pass: string,
  nombre: string,
  rol: RolSistema | string = 'empleado',
  documento: string = ''
) => {
  const emailLimpio = email.trim().toLowerCase();
  const credential = await createUserWithEmailAndPassword(auth, emailLimpio, pass);
  await updateProfile(credential.user, { displayName: nombre });

  const rolValido = (rol as RolSistema) || 'empleado';
  // Crear perfil inicial seguro en la colección `usuarios` con los permisos correspondientes a su rol
  const userProfile: UsuarioSistema = {
    id: credential.user.uid,
    nombre,
    email: emailLimpio,
    documento: documento || '—',
    rol: rolValido,
    estado: 'activo',
    ultimoAcceso: new Date().toISOString(),
    fechaCreacion: new Date().toISOString(),
    dobleFactorHabilitado: false,
    permisos: obtenerPermisosPorDefecto(rolValido)
  };

  await setDoc(doc(db, 'usuarios', credential.user.uid), userProfile);
  return { user: credential.user, profile: userProfile };
};

export const loginConGoogle = async () => {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;

  // Obtener o inicializar perfil seguro con rol empleado
  const profile = await obtenerPerfilUsuario(user.uid, user.email || '');

  return { user, profile: profile || {
    id: user.uid,
    nombre: user.displayName || 'Usuario Corporativo',
    email: (user.email || '').toLowerCase(),
    documento: '—',
    rol: 'empleado',
    estado: 'activo',
    ultimoAcceso: new Date().toISOString(),
    fechaCreacion: new Date().toISOString(),
    dobleFactorHabilitado: false,
    permisos: obtenerPermisosPorDefecto('empleado')
  }};
};

export const cerrarSesion = async () => {
  return await signOut(auth);
};

const normalizarEstadoUsuario = (estado?: string): 'activo' | 'inactivo' | 'bloqueado' => {
  const clean = (estado || 'activo').trim().toLowerCase();
  if (clean === 'inactivo') return 'inactivo';
  if (clean === 'bloqueado') return 'bloqueado';
  return 'activo';
};

export const obtenerPerfilUsuario = async (uid: string, emailOpcional?: string): Promise<UsuarioSistema | null> => {
  try {
    const userDocRef = doc(db, 'usuarios', uid);
    const userDoc = await getDoc(userDocRef);
    if (userDoc.exists()) {
      const rawData = userDoc.data() as UsuarioSistema;
      const rolNormalizado = (rawData.rol as RolSistema) || 'empleado';
      const permisosRaw = (Array.isArray(rawData.permisos) && rawData.permisos.length > 0)
        ? rawData.permisos
        : obtenerPermisosPorDefecto(rolNormalizado);
      const permisosNormalizados = rolNormalizado === 'empleado'
        ? permisosRaw.filter(p => p !== 'documentos')
        : permisosRaw;
      const data: UsuarioSistema = {
        ...rawData,
        id: rawData.id || uid,
        estado: normalizarEstadoUsuario(rawData.estado),
        rol: rolNormalizado,
        permisos: permisosNormalizados
      };

      // Auto-enlace con expediente de empleado si aún no tiene empleadoId asignado (no aplica para asesores externos)
      if (data.rol !== 'asesor_externo' && !data.empleadoId && data.email) {
        try {
          const emailBuscado = data.email.trim().toLowerCase();
          const empQuery = query(collection(db, 'empleados'), where('email', '==', emailBuscado), limit(1));
          const empSnap = await getDocs(empQuery);
          if (!empSnap.empty) {
            const empDoc = empSnap.docs[0];
            const empData = empDoc.data();
            const cargoNombre = empData?.laboral?.cargoNombre || empData?.cargoId || data.cargoNombre;
            const docNum = empData?.documento || data.documento;
            await updateDoc(userDocRef, {
              empleadoId: empDoc.id,
              cargoNombre,
              documento: docNum
            });
            return {
              ...data,
              empleadoId: empDoc.id,
              cargoNombre,
              documento: docNum
            };
          }
        } catch {}
      }
      return data;
    }

    const currentFbUser = auth.currentUser;
    const userEmail = (emailOpcional || currentFbUser?.email || '').trim().toLowerCase();

    if (userEmail) {
      // 1. Buscar si ya existe un expediente de empleado o un perfil pre-aprovisionado
      let vinculadoEmpleadoId: string | undefined;
      let cargoVinculado = 'Colaborador';
      let docVinculado = '—';
      let nombreVinculado = currentFbUser?.displayName || userEmail.split('@')[0].replace('.', ' ').toUpperCase();

      try {
        const usrQuery = query(collection(db, 'usuarios'), where('email', '==', userEmail), limit(1));
        const usrSnap = await getDocs(usrQuery);
        if (!usrSnap.empty) {
          const preData = usrSnap.docs[0].data() as UsuarioSistema;
          if (preData.empleadoId) vinculadoEmpleadoId = preData.empleadoId;
          if (preData.cargoNombre) cargoVinculado = preData.cargoNombre;
          if (preData.documento && preData.documento !== '—') docVinculado = preData.documento;
          if (preData.nombre) nombreVinculado = preData.nombre;
        }
      } catch {}

      if (!vinculadoEmpleadoId) {
        try {
          const empQuery = query(collection(db, 'empleados'), where('email', '==', userEmail), limit(1));
          const empSnap = await getDocs(empQuery);
          if (!empSnap.empty) {
            const empDoc = empSnap.docs[0];
            const empData = empDoc.data();
            vinculadoEmpleadoId = empDoc.id;
            cargoVinculado = empData?.laboral?.cargoNombre || empData?.cargoId || 'Colaborador';
            docVinculado = empData?.documento || '—';
            if (empData?.nombre) {
              nombreVinculado = empData.nombre;
            }
          }
        } catch {}
      }

      // Usuario nuevo (Google o Email sin documento en /usuarios/{uid}): rol 'empleado' seguro por defecto
      const perfilColaboradorDefault: UsuarioSistema = {
        id: uid,
        nombre: nombreVinculado,
        email: userEmail,
        documento: docVinculado,
        rol: 'empleado',
        cargoNombre: cargoVinculado,
        ...(vinculadoEmpleadoId ? { empleadoId: vinculadoEmpleadoId } : {}),
        estado: 'activo',
        ultimoAcceso: new Date().toISOString(),
        fechaCreacion: new Date().toISOString().split('T')[0],
        dobleFactorHabilitado: false,
        permisos: obtenerPermisosPorDefecto('empleado')
      };
      await setDoc(userDocRef, perfilColaboradorDefault);
      return perfilColaboradorDefault;
    }

    return null;
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn('Error al obtener o aprovisionar perfil de usuario:', err);
    }
    return null;
  }
};

// 3.0 Registro de Auditoría Inmutable del Sistema (Append-only)
export const registrarEventoAuditoria = async (
  accion: AccionAuditoria | string,
  entidad: string,
  detalle: string,
  usuario?: UsuarioSistema | { uid?: string; email?: string; nombre?: string; rol?: string } | null,
  entidadId?: string,
  metadatos?: Record<string, any>
): Promise<void> => {
  if (isModoSoloLecturaActivo() || (usuario as any)?.rol === 'asesor_externo') {
    return;
  }
  try {
    const logId = `AUD-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const userLog = usuario || {
      uid: auth.currentUser?.uid || 'anonimo',
      email: auth.currentUser?.email || 'desconocido',
      nombre: auth.currentUser?.displayName || 'Usuario Sistema',
      rol: 'usuario'
    };

    const evento: EventoAuditoria = {
      id: logId,
      timestamp: new Date().toISOString(),
      accion,
      entidad,
      entidadId: entidadId || '—',
      detalle,
      usuario: {
        uid: (userLog as any).uid || (userLog as any).id || 'anonimo',
        email: userLog.email || 'desconocido@bgroup.com',
        nombre: (userLog as any).nombre || userLog.email || 'Usuario',
        rol: (userLog as any).rol || 'usuario'
      },
      metadatos: metadatos || {}
    };

    await setDoc(doc(db, 'auditoria_sistema', logId), evento);
  } catch (err) {
    console.warn('[Auditoría] Advertencia al registrar evento de auditoría:', err);
  }
};

// 3.1 Consultas Paginadas Bajo Demanda con Cursores
export interface ResultadoPaginado<T> {
  items: T[];
  ultimoDoc: QueryDocumentSnapshot<DocumentData> | null;
  hayMas: boolean;
}

export const obtenerColeccionPaginada = async <T>(
  nombreColeccion: string,
  tamanoPagina: number = 25,
  cursorUltimoDoc: QueryDocumentSnapshot<DocumentData> | null = null,
  campoOrden?: string
): Promise<ResultadoPaginado<T>> => {
  try {
    const colRef = collection(db, nombreColeccion);
    let q;
    if (campoOrden && campoOrden !== 'id' && campoOrden !== '__name__') {
      q = cursorUltimoDoc
        ? query(colRef, orderBy(campoOrden), startAfter(cursorUltimoDoc), limit(tamanoPagina))
        : query(colRef, orderBy(campoOrden), limit(tamanoPagina));
    } else {
      q = cursorUltimoDoc
        ? query(colRef, startAfter(cursorUltimoDoc), limit(tamanoPagina))
        : query(colRef, limit(tamanoPagina));
    }
    const snap = await getDocs(q);
    const items: T[] = [];
    snap.forEach((docSnap) => {
      items.push({ ...(docSnap.data() as T), id: docSnap.id });
    });
    const ultimoDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      items,
      ultimoDoc,
      hayMas: snap.docs.length === tamanoPagina
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, nombreColeccion);
    return { items: [], ultimoDoc: null, hayMas: false };
  }
};

// 3.2 Obtener colección completa bajo demanda (sin listener continuo para optimización de cuota)
export const obtenerColeccionDirecta = async <T>(
  nombreColeccion: string
): Promise<T[]> => {
  try {
    const colRef = collection(db, nombreColeccion);
    const snap = await getDocs(colRef);
    const items: T[] = [];
    snap.forEach((docSnap) => {
      items.push({ ...(docSnap.data() as T), id: docSnap.id });
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, nombreColeccion);
    return [];
  }
};

// 3.2.1 Obtener colección reportando si la lectura fue exitosa (evita borrar estado local ante fallos transitorios)
export const obtenerColeccionDirectaConEstado = async <T>(
  nombreColeccion: string
): Promise<{ items: T[]; ok: boolean }> => {
  try {
    const colRef = collection(db, nombreColeccion);
    const snap = await getDocs(colRef);
    const items: T[] = [];
    snap.forEach((docSnap) => {
      items.push({ ...(docSnap.data() as T), id: docSnap.id });
    });
    return { items, ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, nombreColeccion);
    return { items: [], ok: false };
  }
};

// 3.3 Consulta bajo demanda compatible (Reemplaza definitivamente las lecturas continuas onSnapshot)
export const suscribirColeccion = <T>(
  nombreColeccion: string,
  onData: (data: T[]) => void,
  onError?: (error: Error) => void
) => {
  obtenerColeccionDirecta<T>(nombreColeccion)
    .then(items => {
      onData(items);
    })
    .catch(err => {
      if (onError) onError(err);
    });
  return () => {};
};

// Función utilitaria para sanitizar objetos antes de persistir en Cloud Firestore
// Elimina propiedades undefined recursivamente para evitar excepciones "Unsupported field value: undefined"
export const limpiarParaFirestore = <T>(obj: T): T => {
  if (obj === undefined) return null as any;
  if (obj === null || typeof obj !== 'object') return obj;
  if (obj instanceof Date) return obj.toISOString() as any;
  if (Array.isArray(obj)) {
    return obj
      .filter(item => item !== undefined)
      .map(item => limpiarParaFirestore(item)) as any;
  }
  const limpio: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      limpio[key] = limpiarParaFirestore(value);
    }
  }
  return limpio as T;
};

// 4. Operaciones de Escritura y Actualización
export const guardarEmpleadoFB = async (empleado: Empleado, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('guardar empleado');
  const docRef = doc(db, 'empleados', empleado.id);
  const data = limpiarParaFirestore(empleado);
  await setDoc(docRef, data, { merge: true });
  await registrarEventoAuditoria(
    'ACTUALIZACION',
    'empleados',
    `Guardado expediente del colaborador ${empleado.nombre} (C.C. ${empleado.documento})`,
    autor,
    empleado.id
  );
};

export interface OpcionesConsultaCandidato {
  maxIntentos?: number;
  timeoutMs?: number;
  onProgreso?: (intento: number, maxIntentos: number, etapa: string) => void;
}

export interface ResultadoConsultaCandidato {
  candidato: Empleado | null;
  error?: string;
  esErrorConexion?: boolean;
  intentosRealizados: number;
}

/**
 * Consulta un aspirante en pre-selección o proceso de vinculación por número de documento en Firestore.
 * Incorpora lógica de reintentos automáticos, protección por timeout y manejo de latencia de red en producción.
 */
export const buscarCandidatoPreseleccionFB = async (
  documento: string,
  opciones?: OpcionesConsultaCandidato
): Promise<ResultadoConsultaCandidato> => {
  const docLimpio = documento.trim().replace(/\D/g, '');
  if (!docLimpio) return { candidato: null, intentosRealizados: 0 };

  const maxIntentos = Math.max(1, opciones?.maxIntentos ?? 3);
  const timeoutMs = Math.max(2000, opciones?.timeoutMs ?? 7000);

  let ultimoError: any = null;
  let intentosEjecutados = 0;

  for (let intento = 1; intento <= maxIntentos; intento++) {
    intentosEjecutados = intento;
    try {
      opciones?.onProgreso?.(
        intento,
        maxIntentos,
        intento === 1
          ? 'Conectando con base de datos institucional...'
          : `Reintentando consulta por latencia de red (Intento ${intento} de ${maxIntentos})...`
      );

      // Consulta con timeout controlado para no congelar la interfaz
      const ejecutarQuery = async (): Promise<Empleado | null> => {
        // 1. Buscar en 'empleados' por documento en estado 'Pre-selección'
        const q1 = query(
          collection(db, 'empleados'),
          where('estadoLaboral', '==', 'Pre-selección'),
          where('documento', '==', docLimpio),
          limit(1)
        );
        const snap1 = await getDocs(q1);
        if (!snap1.empty) {
          return snap1.docs[0].data() as Empleado;
        }

        // 2. Buscar por código interno
        const q2 = query(
          collection(db, 'empleados'),
          where('estadoLaboral', '==', 'Pre-selección'),
          where('codigo', '==', docLimpio),
          limit(1)
        );
        const snap2 = await getDocs(q2);
        if (!snap2.empty) {
          return snap2.docs[0].data() as Empleado;
        }

        // 3. Buscar por persona.numeroDocumento
        const q3 = query(
          collection(db, 'empleados'),
          where('estadoLaboral', '==', 'Pre-selección'),
          where('persona.numeroDocumento', '==', docLimpio),
          limit(1)
        );
        const snap3 = await getDocs(q3);
        if (!snap3.empty) {
          return snap3.docs[0].data() as Empleado;
        }

        return null;
      };

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('Tiempo de espera agotado al conectar con el servidor (latencia alta).')),
          timeoutMs
        )
      );

      const resultado = await Promise.race([ejecutarQuery(), timeoutPromise]);
      // Consulta ejecutada con éxito (sea que encontró al candidato o confirmó que no existe)
      return {
        candidato: resultado,
        intentosRealizados: intento
      };
    } catch (err: any) {
      ultimoError = err;
      console.warn(`[Firestore] Intento ${intento}/${maxIntentos} falló para documento ${docLimpio}:`, err?.message || err);

      if (intento < maxIntentos) {
        // Pausa progresiva con backoff antes del siguiente intento (600ms, 1200ms)
        const retardo = intento * 600;
        await new Promise(r => setTimeout(r, retardo));
      }
    }
  }

  // Si se agotaron los intentos debido a fallo de red / timeout
  return {
    candidato: null,
    error: ultimoError?.message || 'Error de conectividad de red con el servidor.',
    esErrorConexion: true,
    intentosRealizados: intentosEjecutados
  };
};

/**
 * Guarda o actualiza la Hoja de Vida diligenciada por un candidato en pre-selección en Firestore.
 * Incluye reintentos automáticos para mitigar pérdidas de paquetes en redes móviles.
 */
export const guardarHojaVidaCandidatoFB = async (
  empleado: Empleado,
  opciones?: { maxIntentos?: number; timeoutMs?: number }
): Promise<void> => {
  const maxIntentos = Math.max(1, opciones?.maxIntentos ?? 3);
  const timeoutMs = Math.max(3000, opciones?.timeoutMs ?? 9000);
  const docRef = doc(db, 'empleados', empleado.id);
  const data = limpiarParaFirestore(empleado);

  let ultimoError: any = null;

  for (let intento = 1; intento <= maxIntentos; intento++) {
    try {
      const operacion = setDoc(docRef, data, { merge: true });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Tiempo de espera agotado al registrar la Hoja de Vida.')), timeoutMs)
      );

      await Promise.race([operacion, timeoutPromise]);

      if (auth.currentUser) {
        try {
          await registrarEventoAuditoria(
            'ACTUALIZACION',
            'empleados',
            `Diligenciamiento de Hoja de Vida del candidato ${empleado.nombre} (C.C. ${empleado.documento})`,
            null,
            empleado.id
          );
        } catch {}
      }
      return;
    } catch (err: any) {
      ultimoError = err;
      console.warn(`[Firestore] Intento ${intento}/${maxIntentos} al guardar falló:`, err?.message || err);
      if (intento < maxIntentos) {
        await new Promise(r => setTimeout(r, intento * 700));
      }
    }
  }

  throw ultimoError || new Error('No fue posible guardar la Hoja de Vida tras varios reintentos por latencia de red.');
};

export const eliminarEmpleadoFB = async (id: string, nombreColaborador?: string, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('eliminar empleado');
  await deleteDoc(doc(db, 'empleados', id));
  await registrarEventoAuditoria(
    'ELIMINACION',
    'empleados',
    `Eliminado expediente del colaborador ${nombreColaborador || id}`,
    autor,
    id
  );
};

export const guardarCargoFB = async (cargo: Cargo, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('guardar cargo');
  const docRef = doc(db, 'cargos', cargo.id);
  const data = limpiarParaFirestore(cargo);
  await setDoc(docRef, data, { merge: true });
  await registrarEventoAuditoria(
    'ACTUALIZACION',
    'cargos',
    `Guardado cargo ${cargo.nombre} (ID: ${cargo.id})`,
    autor,
    cargo.id
  );
};

export const eliminarCargoFB = async (id: string, nombre?: string, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('eliminar cargo');
  await deleteDoc(doc(db, 'cargos', id));
  await registrarEventoAuditoria(
    'ELIMINACION',
    'cargos',
    `Eliminado cargo ${nombre || id}`,
    autor,
    id
  );
};

export const guardarAreaFB = async (area: AreaOrganizacion, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('guardar área');
  const docRef = doc(db, 'areas', area.id);
  const data = limpiarParaFirestore(area);
  await setDoc(docRef, data, { merge: true });
  await registrarEventoAuditoria(
    'ACTUALIZACION',
    'estructura',
    `Guardada área organizacional: ${area.nombre} (${area.codigo || area.id})`,
    autor,
    area.id
  );
};

export const eliminarAreaFB = async (id: string, nombre?: string, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('eliminar área');
  await deleteDoc(doc(db, 'areas', id));
  await registrarEventoAuditoria(
    'ELIMINACION',
    'estructura',
    `Eliminada área organizacional: ${nombre || id}`,
    autor,
    id
  );
};

export const guardarProcesoFB = async (proceso: ProcesoOrganizacion, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('guardar proceso');
  const docRef = doc(db, 'procesos', proceso.id);
  const data = limpiarParaFirestore(proceso);
  await setDoc(docRef, data, { merge: true });
  await registrarEventoAuditoria(
    'ACTUALIZACION',
    'estructura',
    `Guardado proceso organizacional: ${proceso.nombre} (${proceso.codigo || proceso.id})`,
    autor,
    proceso.id
  );
};

export const eliminarProcesoFB = async (id: string, nombre?: string, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('eliminar proceso');
  await deleteDoc(doc(db, 'procesos', id));
  await registrarEventoAuditoria(
    'ELIMINACION',
    'estructura',
    `Eliminado proceso organizacional: ${nombre || id}`,
    autor,
    id
  );
};

export const guardarParametrosNominaFB = async (parametros: ParametrosLegalesNomina, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('guardar parámetros de nómina');
  const docRef = doc(db, 'configuracion_nomina', 'parametros_legales');
  await setDoc(docRef, parametros, { merge: true });
  await registrarEventoAuditoria(
    'ACTUALIZACION',
    'configuracion_nomina',
    `Actualizados parámetros de ley vigentes (${parametros.anoVigencia}): SMMLV $${parametros.smmlv}, Aux. Transporte $${parametros.auxilioTransporte}`,
    autor,
    'parametros_legales'
  );
};

export const obtenerParametrosNominaFB = async (): Promise<ParametrosLegalesNomina | null> => {
  try {
    const docRef = doc(db, 'configuracion_nomina', 'parametros_legales');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data() as ParametrosLegalesNomina;
    }
    return null;
  } catch (err) {
    console.warn('Error al obtener parámetros de nómina desde Firestore:', err);
    return null;
  }
};

export const guardarEmpresaFB = async (empresa: ConfiguracionEmpresa, autor?: UsuarioSistema | null) => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') lanzarErrorSoloLectura('guardar configuración de empresa');
  const docRef = doc(db, 'configuracion_empresa', 'principal');
  const data = limpiarParaFirestore(empresa);
  await setDoc(docRef, data, { merge: true });
  await registrarEventoAuditoria(
    'ACTUALIZACION',
    'configuracion_empresa',
    `Actualizados datos institucionales de la empresa: ${empresa.razonSocial} (NIT: ${empresa.nit}-${empresa.digitoVerificacion})`,
    autor,
    'principal'
  );
};

export const obtenerEmpresaFB = async (): Promise<ConfiguracionEmpresa | null> => {
  try {
    const docRef = doc(db, 'configuracion_empresa', 'principal');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return docSnap.data() as ConfiguracionEmpresa;
    }
    return null;
  } catch (err) {
    console.warn('Error al obtener configuración de empresa desde Firestore:', err);
    return null;
  }
};


export const guardarInventarioEppFB = async (item: ItemInventarioEPP) => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar inventario EPP');
  const docRef = doc(db, 'inventario_epp', item.id);
  const data = limpiarParaFirestore(item);
  await setDoc(docRef, data, { merge: true });
};

/**
 * Persistencia atómica de inventario de EPPs en lote (writeBatch)
 */
export const guardarInventarioEppLoteFB = async (
  items: ItemInventarioEPP[]
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar inventario EPP');
  if (!items || items.length === 0) return;
  const batch = writeBatch(db);
  items.forEach(item => {
    const docRef = doc(db, 'inventario_epp', item.id);
    batch.set(docRef, limpiarParaFirestore(item), { merge: true });
  });
  await batch.commit();
};

export const guardarSolicitudEppFB = async (solicitud: SolicitudEntregaEPP) => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar solicitud EPP');
  const docRef = doc(db, 'solicitudes_epp', solicitud.id);
  const data = limpiarParaFirestore(solicitud);
  await setDoc(docRef, data, { merge: true });
};

/**
 * Persistencia atómica de solicitudes de entrega de EPPs en lote (writeBatch)
 */
export const guardarSolicitudesEppLoteFB = async (
  solicitudes: SolicitudEntregaEPP[]
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar solicitudes EPP');
  if (!solicitudes || solicitudes.length === 0) return;
  const batch = writeBatch(db);
  solicitudes.forEach(sol => {
    const docRef = doc(db, 'solicitudes_epp', sol.id);
    batch.set(docRef, limpiarParaFirestore(sol), { merge: true });
  });
  await batch.commit();
};

/**
 * Persistencia atómica de colaboradores en lote (writeBatch)
 */
export const guardarEmpleadosLoteFB = async (
  empleados: Empleado[]
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar lote de empleados');
  if (!empleados || empleados.length === 0) return;
  const batch = writeBatch(db);
  empleados.forEach(emp => {
    const docRef = doc(db, 'empleados', emp.id);
    batch.set(docRef, limpiarParaFirestore(emp), { merge: true });
  });
  await batch.commit();
};

/**
 * Persistencia 100% ATÓMICA de Nómina mediante writeBatch.
 * Guarda el consolidado del período y todos los desprendibles individuales simultáneamente.
 */
export const guardarPeriodoNominaLoteFB = async (
  periodo: PeriodoNomina,
  liquidaciones: LiquidacionEmpleadoNomina[]
): Promise<{ success: boolean; guardadosCount: number; error?: string }> => {
  if (isModoSoloLecturaActivo()) {
    return { success: false, guardadosCount: 0, error: MENSAJE_SOLO_LECTURA };
  }
  try {
    const batch = writeBatch(db);
    const codigoPeriodo = periodo.codigoPeriodo;

    // 1. Guardar consolidado del período en /periodos_nomina/{codigoPeriodo}
    const periodoRef = doc(db, 'periodos_nomina', codigoPeriodo);
    batch.set(
      periodoRef,
      {
        ...periodo,
        fechaActualizacion: new Date().toISOString(),
        totalesCalculados: {
          totalDevengado: liquidaciones.reduce((acc, l) => acc + l.devengados.totalDevengado, 0),
          totalDeducciones: liquidaciones.reduce((acc, l) => acc + l.deducciones.totalDeducciones, 0),
          netoAPagar: liquidaciones.reduce((acc, l) => acc + l.netoAPagar, 0),
          costoTotalEmpresa: liquidaciones.reduce((acc, l) => acc + l.costoTotalEmpresa, 0),
          empleadosCount: liquidaciones.length
        }
      },
      { merge: true }
    );

    // 2. Guardar cada recibo individual de nómina en /nominas/{codigoPeriodo}_{empleadoId}
    liquidaciones.forEach(liq => {
      const docId = `${codigoPeriodo}_${liq.empleadoId}`;
      const nominaRef = doc(db, 'nominas', docId);
      batch.set(
        nominaRef,
        {
          ...liq,
          id: docId,
          codigoPeriodo,
          fechaLiquidacion: new Date().toISOString()
        },
        { merge: true }
      );
    });

    await batch.commit();
    await registrarEventoAuditoria(
      'CIERRE_PERIODO',
      'nominas',
      `Liquidado y guardado período ${codigoPeriodo} con ${liquidaciones.length} desprendibles individuales (Neto: $${liquidaciones.reduce((acc, l) => acc + l.netoAPagar, 0).toLocaleString('es-CO')})`,
      null,
      codigoPeriodo
    );
    return { success: true, guardadosCount: liquidaciones.length };
  } catch (err: any) {
    console.error('Fallo en transacción atómica de nómina writeBatch:', err);
    return {
      success: false,
      guardadosCount: 0,
      error: err?.message || 'Error al persistir lote atómico en Firestore'
    };
  }
};

export const guardarSolicitudGeneralFB = async (solicitud: Solicitud) => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar solicitud');
  const docRef = doc(db, 'solicitudes', solicitud.id);
  const data = limpiarParaFirestore(solicitud);
  await setDoc(docRef, data, { merge: true });
};

export const guardarEvaluacionFB = async (evaluacion: EvaluacionDesempeno) => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar evaluación');
  const docRef = doc(db, 'evaluaciones', evaluacion.id);
  const data = limpiarParaFirestore(evaluacion);
  await setDoc(docRef, data, { merge: true });
};

export const eliminarEvaluacionFB = async (id: string) => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('eliminar evaluación');
  await deleteDoc(doc(db, 'evaluaciones', id));
};

export const sincronizarIndiceAccesoUsuarioFB = async (
  usuario: Pick<UsuarioSistema, 'documento' | 'email' | 'rol' | 'estado'>
): Promise<void> => {
  if (isModoSoloLecturaActivo()) return;
  const registro = construirRegistroIndiceAcceso(usuario);
  if (!registro) return;
  try {
    await setDoc(doc(db, 'acceso_colaboradores', registro.docId), registro.payload, { merge: true });
  } catch (err) {
    console.debug('Índice de acceso por cédula omitido/pendiente:', err);
  }
};

export const eliminarIndiceAccesoUsuarioFB = async (documento?: string | null): Promise<void> => {
  if (isModoSoloLecturaActivo()) return;
  const docId = normalizarDocumentoLogin(documento);
  if (!docId) return;
  try {
    await deleteDoc(doc(db, 'acceso_colaboradores', docId));
  } catch (err) {
    console.debug('Eliminación de índice de acceso por cédula omitida:', err);
  }
};

export const sincronizarIndiceAccesoColaboradoresLoteFB = async (
  usuarios: UsuarioSistema[],
  empleados: Empleado[] = []
): Promise<void> => {
  if (isModoSoloLecturaActivo() || !usuarios || usuarios.length === 0) return;

  try {
    const empById = new Map<string, Empleado>();
    const empByEmail = new Map<string, Empleado>();
    empleados.forEach(e => {
      if (e.id) empById.set(e.id, e);
      if (e.email) empByEmail.set(e.email.trim().toLowerCase(), e);
    });

    const actualesSnap = await getDocs(collection(db, 'acceso_colaboradores'));
    const actualesMap = new Map<string, RegistroIndiceAccesoColaborador>();
    actualesSnap.forEach(d => {
      actualesMap.set(d.id, d.data() as RegistroIndiceAccesoColaborador);
    });

    const pendientes: Array<{ docId: string; payload: RegistroIndiceAccesoColaborador }> = [];
    const docsVistos = new Set<string>();

    for (const u of usuarios) {
      const emailLower = (u.email || '').trim().toLowerCase();
      const empAsociado =
        (u.empleadoId ? empById.get(u.empleadoId) : undefined) ||
        (emailLower ? empByEmail.get(emailLower) : undefined);
      const documentoEfectivo =
        u.documento && u.documento !== '—' ? u.documento : empAsociado?.documento || '';

      const registro = construirRegistroIndiceAcceso({
        documento: documentoEfectivo,
        email: emailLower,
        rol: u.rol,
        estado: u.estado
      });
      if (!registro || docsVistos.has(registro.docId)) continue;
      docsVistos.add(registro.docId);

      const previo = actualesMap.get(registro.docId);
      if (
        !previo ||
        previo.email !== registro.payload.email ||
        previo.rol !== registro.payload.rol ||
        previo.estado !== registro.payload.estado
      ) {
        pendientes.push(registro);
      }
    }

    if (pendientes.length === 0) return;

    for (let i = 0; i < pendientes.length; i += 400) {
      const batch = writeBatch(db);
      pendientes.slice(i, i + 400).forEach(item => {
        batch.set(doc(db, 'acceso_colaboradores', item.docId), item.payload, { merge: true });
      });
      await batch.commit();
    }
  } catch (err) {
    console.debug('Sincronización en lote de índice acceso_colaboradores omitida:', err);
  }
};

export const guardarUsuarioFB = async (usuario: UsuarioSistema) => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar usuario');
  const docRef = doc(db, 'usuarios', usuario.id);
  // CRÍTICO PARA SEGURIDAD: NUNCA persistir contraseñas en texto plano en la base de datos Firestore
  const { password, ...usuarioSinPassword } = usuario;
  const emailNormalizado = (usuarioSinPassword.email || '').trim().toLowerCase();
  const estadoNormalizado = normalizarEstadoUsuario(usuarioSinPassword.estado);
  const data = limpiarParaFirestore({
    ...usuarioSinPassword,
    email: emailNormalizado,
    estado: estadoNormalizado
  });
  await setDoc(docRef, data, { merge: true });
  await sincronizarIndiceAccesoUsuarioFB({
    documento: usuario.documento,
    email: emailNormalizado,
    rol: usuario.rol,
    estado: estadoNormalizado
  });
};

export const eliminarUsuarioFB = async (usuarioId: string, documentoOpcional?: string) => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('eliminar usuario');
  let docAEliminar = documentoOpcional;
  if (!docAEliminar) {
    try {
      const snap = await getDoc(doc(db, 'usuarios', usuarioId));
      if (snap.exists()) {
        docAEliminar = (snap.data() as UsuarioSistema).documento;
      }
    } catch {}
  }
  await deleteDoc(doc(db, 'usuarios', usuarioId));
  await eliminarIndiceAccesoUsuarioFB(docAEliminar);
};

export interface ResultadoRegistroAuth {
  success: boolean;
  created: boolean;
  verifiedExistingPassword?: boolean;
  uid?: string;
  code?: string;
  message?: string;
}

// Registrar cuenta de usuario en Firebase Authentication de manera aislada (sin cerrar sesión del administrador)
export const registrarUsuarioEnAuth = async (
  email: string,
  pass: string,
  nombre?: string
): Promise<ResultadoRegistroAuth> => {
  if (isModoSoloLecturaActivo()) {
    return {
      success: false,
      created: false,
      code: 'auth/read-only',
      message: MENSAJE_SOLO_LECTURA
    };
  }
  const emailLimpio = (email || '').trim().toLowerCase();
  if (!emailLimpio || !emailLimpio.includes('@')) {
    return {
      success: false,
      created: false,
      code: 'auth/invalid-email',
      message: `El correo "${email}" no tiene un formato válido.`
    };
  }
  if (!pass || pass.length < 6) {
    return {
      success: false,
      created: false,
      code: 'auth/weak-password',
      message: 'La contraseña asignada debe tener al menos 6 caracteres para ser aceptada por el sistema.'
    };
  }

  const tempAppName = `auth-worker-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  let tempApp: ReturnType<typeof initializeApp> | null = null;
  let tempAuth: ReturnType<typeof getAuth> | null = null;

  try {
    tempApp = initializeApp(firebaseConfig, tempAppName);
    tempAuth = getAuth(tempApp);
    const cred = await createUserWithEmailAndPassword(tempAuth, emailLimpio, pass);
    if (nombre && cred.user) {
      await updateProfile(cred.user, { displayName: nombre }).catch(() => {});
    }
    return {
      success: true,
      created: true,
      verifiedExistingPassword: true,
      uid: cred.user.uid,
      message: 'Cuenta creada y activada con éxito en Firebase Authentication.'
    };
  } catch (err: any) {
    if (err?.code === 'auth/email-already-in-use' && tempAuth) {
      // Verificar en el trabajador aislado si la contraseña asignada coincide con la cuenta existente y obtener su UID real
      try {
        const signInCred = await signInWithEmailAndPassword(tempAuth, emailLimpio, pass);
        return {
          success: true,
          created: false,
          verifiedExistingPassword: true,
          uid: signInCred.user.uid,
          code: 'auth/email-already-in-use',
          message: 'La cuenta ya existía en Firebase Auth y la contraseña asignada coincide correctamente.'
        };
      } catch {
        return {
          success: false,
          created: false,
          verifiedExistingPassword: false,
          code: 'auth/email-already-in-use',
          message: 'Este correo ya tiene una cuenta registrada en Firebase Authentication con otra contraseña o acceso Google. El usuario debe ingresar con su clave anterior o restablecerla mediante "¿Olvidó su contraseña?".'
        };
      }
    }

    console.warn('Registro en Firebase Auth secundario:', err?.code, err?.message);
    return {
      success: false,
      created: false,
      code: err?.code,
      message: traducirErrorAuth(err)
    };
  } finally {
    if (tempAuth) {
      await signOut(tempAuth).catch(() => {});
    }
    if (tempApp) {
      await deleteApp(tempApp).catch(() => {});
    }
  }
};

export interface ResultadoNotificacionAuth {
  success: boolean;
  message: string;
  method: 'firebase_auth' | 'firebase_reset' | 'sistema_corporativo' | 'error_auth';
  errorDetalle?: string;
  uid?: string;
  esEnlaceRestablecimiento?: boolean;
}

export const enviarNotificacionCorreoNuevoUsuario = async (
  email: string,
  nombre: string,
  _rol: string,
  passwordTemporal?: string,
  opciones?: { soloRestablecimiento?: boolean }
): Promise<ResultadoNotificacionAuth> => {
  if (isModoSoloLecturaActivo()) {
    return {
      success: false,
      message: MENSAJE_SOLO_LECTURA,
      method: 'error_auth',
      errorDetalle: 'Modo Solo Lectura'
    };
  }
  const emailLimpio = (email || '').trim().toLowerCase();
  if (!emailLimpio || !emailLimpio.includes('@')) {
    return {
      success: false,
      message: `El correo "${email}" no tiene un formato válido.`,
      method: 'error_auth',
      errorDetalle: 'Formato inválido'
    };
  }

  const passAUsar = (passwordTemporal || '').trim() || generarPasswordTemporalSeguro();

  // 1. Si no es exclusivamente enlace de restablecimiento, intentar crear/verificar cuenta en Firebase Authentication
  if (!opciones?.soloRestablecimiento) {
    const resAuth = await registrarUsuarioEnAuth(emailLimpio, passAUsar, nombre);
    if (resAuth.success && resAuth.uid) {
      return {
        success: true,
        uid: resAuth.uid,
        method: 'firebase_auth',
        esEnlaceRestablecimiento: false,
        message: resAuth.created
          ? `Cuenta creada y activada para ${emailLimpio}. El colaborador ya puede iniciar sesión inmediatamente con la contraseña asignada.`
          : `Cuenta verificada para ${emailLimpio}. El colaborador puede iniciar sesión con la contraseña asignada.`
      };
    }

    if (resAuth.code !== 'auth/email-already-in-use') {
      return {
        success: false,
        method: 'error_auth',
        errorDetalle: resAuth.code || resAuth.message,
        message: resAuth.message || 'No fue posible registrar la cuenta en Firebase Authentication.'
      };
    }
  }

  // 2. Si la cuenta ya existía con otra clave (o se solicitó restablecimiento directo), enviar enlace oficial de restablecimiento
  try {
    await solicitarRestablecimientoClave(emailLimpio);
    return {
      success: true,
      method: 'firebase_reset',
      esEnlaceRestablecimiento: true,
      message: `La cuenta ya existía en Firebase Authentication. Se envió un enlace oficial de restablecimiento de contraseña a ${emailLimpio} (verifique bandeja de entrada y Spam).`
    };
  } catch (err: any) {
    console.warn('Error al enviar correo vía Firebase Auth:', err?.code, err?.message);
    return {
      success: false,
      method: 'error_auth',
      errorDetalle: err?.code || err?.message,
      message: `No se pudo enviar el enlace automático de restablecimiento (${traducirErrorAuth(err)}).`
    };
  }
};

// 5. Herramienta de Limpieza y Restablecimiento para Producción Institucional
export const esAmbienteLimpio = (): boolean => {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem('bgroup_datos_limpios') === 'true';
};

export const limpiarDatosDePruebaEnNube = async () => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('limpiar datos de prueba');
  const batch = writeBatch(db);

  // 1. Restablecer solicitudes
  try {
    const solSnapshot = await getDocs(collection(db, 'solicitudes'));
    solSnapshot.forEach(docSnap => batch.delete(docSnap.ref));
  } catch (e) {
    console.warn('Error al vaciar solicitudes:', e);
  }

  // 2. Restablecer solicitudes de EPP
  try {
    const solEppSnapshot = await getDocs(collection(db, 'solicitudes_epp'));
    solEppSnapshot.forEach(docSnap => batch.delete(docSnap.ref));
  } catch (e) {
    console.warn('Error al vaciar solicitudes_epp:', e);
  }

  // 3. Restablecer evaluaciones
  try {
    const evalSnapshot = await getDocs(collection(db, 'evaluaciones'));
    evalSnapshot.forEach(docSnap => batch.delete(docSnap.ref));
  } catch (e) {
    console.warn('Error al vaciar evaluaciones:', e);
  }

  // 4. Restablecer registros de colaboradores
  try {
    const empSnapshot = await getDocs(collection(db, 'empleados'));
    empSnapshot.forEach(docSnap => batch.delete(docSnap.ref));
  } catch (e) {
    console.warn('Error al vaciar empleados:', e);
  }

  // 5. Restablecer usuarios temporales en Firestore
  try {
    const usrSnapshot = await getDocs(collection(db, 'usuarios'));
    usrSnapshot.forEach(docSnap => {
      const data = docSnap.data();
      if (data.email?.endsWith('@empresa.com') || data.email?.endsWith('@consultoria-sst.co') || (data.id?.startsWith('usr-') && data.id !== 'usr-admin-principal')) {
        batch.delete(docSnap.ref);
      }
    });
  } catch (e) {
    console.warn('Error al vaciar usuarios temporales:', e);
  }

  // 6. Limpiar vacaciones si existen en Firestore
  try {
    const vacSnapshot = await getDocs(collection(db, 'vacaciones'));
    vacSnapshot.forEach(docSnap => batch.delete(docSnap.ref));
  } catch (e) {
    // collection might not exist
  }

  // 8. Limpiar registros de capacitaciones si existen en Firestore
  try {
    const capSnapshot = await getDocs(collection(db, 'capacitaciones'));
    capSnapshot.forEach(docSnap => {
      const data = docSnap.data();
      // Resetear participantes y evaluaciones de prueba manteniendo la ficha de capacitación
      batch.update(docSnap.ref, { participantes: [] });
    });
  } catch (e) {
    console.warn('Error al limpiar participantes de capacitaciones:', e);
  }

  // 9. Registrar marca permanente de base de datos de producción limpia
  const configRef = doc(db, 'configuracion_empresa', 'general');
  batch.set(configRef, {
    ambiente: 'PRODUCCIÓN',
    datosLimpios: true,
    fechaLimpieza: new Date().toISOString(),
    empresa: 'B GROUP INGENIERIA S.A.S.',
    nit: '900.995.99-2'
  }, { merge: true });

  await batch.commit();

  // 10. Purgar llaves locales del navegador para sincronización inmediata
  if (typeof window !== 'undefined') {
    localStorage.setItem('bgroup_datos_limpios', 'true');
    localStorage.setItem('bgroup_capacitaciones_limpias', 'true');
    localStorage.setItem('bgroup_estructura_limpia', 'true');
    localStorage.removeItem('bgroup_vacaciones_controles');
    localStorage.removeItem('bgroup_vacaciones_solicitudes');
    localStorage.removeItem('bgroup_votaciones');
    localStorage.removeItem('bgroup_novedades_nomina');
    localStorage.setItem('control_incapacidades_db', JSON.stringify([]));
  }
};

// Limpieza modular y dedicada para la base de datos de EPPs (inventario y actas)
export const limpiarBaseEppFB = async () => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('limpiar base EPP');
  const batch = writeBatch(db);

  // 1. Eliminar todas las solicitudes y actas de entrega de EPP
  try {
    const solEppSnapshot = await getDocs(collection(db, 'solicitudes_epp'));
    solEppSnapshot.forEach(docSnap => batch.delete(docSnap.ref));
  } catch (e) {
    console.warn('Error al vaciar solicitudes_epp:', e);
  }

  // 2. Colocar todas las existencias de inventario en 0
  try {
    const invSnapshot = await getDocs(collection(db, 'inventario_epp'));
    invSnapshot.forEach(docSnap => {
      batch.update(docSnap.ref, { stockActual: 0 });
    });
  } catch (e) {
    console.warn('Error al resetear stockActual de inventario_epp:', e);
  }

  await batch.commit();
  if (typeof window !== 'undefined') {
    localStorage.setItem('bgroup_epp_limpio', 'true');
  }
};

// Limpieza modular y dedicada para la base de datos de Capacitaciones
export const limpiarCapacitacionesFB = async () => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('limpiar capacitaciones');
  const batch = writeBatch(db);
  const ahora = new Date().toISOString();

  const capSnapshot = await getDocs(collection(db, 'capacitaciones'));
  capSnapshot.forEach(docSnap => {
    batch.update(docSnap.ref, { participantes: [], updatedAt: ahora });
  });
  await batch.commit();

  if (typeof window !== 'undefined') {
    localStorage.setItem('bgroup_capacitaciones_limpias', 'true');
  }
};

// Limpieza modular y dedicada para la Estructura Orgánica, Áreas, Procesos y Cargos
export const limpiarEstructuraOrganicaFB = async (cargosBaseIds: string[] = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']) => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('limpiar estructura orgánica');
  const batch = writeBatch(db);

  try {
    // 1. Depuración de Cargos
    const cargosSnapshot = await getDocs(collection(db, 'cargos'));
    cargosSnapshot.forEach(docSnap => {
      if (!cargosBaseIds.includes(docSnap.id)) {
        batch.delete(docSnap.ref);
      }
    });

    // 2. Depuración de Áreas huérfanas o fantasmas
    const baseAreaIds = initialAreas.map(a => a.id);
    const areasSnapshot = await getDocs(collection(db, 'areas'));
    areasSnapshot.forEach(docSnap => {
      const data = docSnap.data();
      // Si el área no tiene nombre válido o es fantasma
      if (!data?.nombre || !baseAreaIds.includes(docSnap.id)) {
        batch.delete(docSnap.ref);
      }
    });

    // Restaurar/sincronizar áreas corporativas estándar
    for (const area of initialAreas) {
      batch.set(doc(db, 'areas', area.id), limpiarParaFirestore(area), { merge: true });
    }

    // 3. Depuración de Procesos huérfanos o fantasmas
    const baseProcIds = initialProcesos.map(p => p.id);
    const procesosSnapshot = await getDocs(collection(db, 'procesos'));
    procesosSnapshot.forEach(docSnap => {
      const data = docSnap.data();
      if (!data?.nombre || !baseProcIds.includes(docSnap.id)) {
        batch.delete(docSnap.ref);
      }
    });

    // Restaurar/sincronizar procesos corporativos estándar
    for (const proc of initialProcesos) {
      batch.set(doc(db, 'procesos', proc.id), limpiarParaFirestore(proc), { merge: true });
    }

    await batch.commit();
  } catch (e) {
    console.warn('Error al depurar estructura orgánica en Firebase:', e);
  }

  if (typeof window !== 'undefined') {
    localStorage.setItem('bgroup_estructura_limpia', 'true');
    localStorage.setItem('bgroup_areas', JSON.stringify(initialAreas));
    localStorage.setItem('bgroup_procesos', JSON.stringify(initialProcesos));
  }
};

// Catálogo base de EPP reglamentario colombiano (con stock en 0 para producción real)
export const cargarCatalogoBaseEppEnNube = async () => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('cargar catálogo base EPP');
  const batch = writeBatch(db);
  const catalogoEppBase: ItemInventarioEPP[] = [
    {
      id: 'epp-casco-01',
      codigo: 'EPP-CAB-01',
      nombre: 'Casco de Seguridad Tipo I Clase E dieléctrico con barbuquejo de 3 puntos',
      categoria: 'Protección Cabeza',
      normaTecnica: 'ANSI/ISEA Z89.1 / NTC 1523',
      stockActual: 0,
      stockMinimo: 5,
      unidad: 'Unidad',
      vidaUtilDias: 720,
      precioUnitarioEstimadoCOP: 38500,
      descripcion: 'Casco de protección contra impactos de objetos en caída y choques eléctricos.',
      ubicacionAlmacen: 'Estante 1 - Bahía A',
      tallasDisponibles: ['Única']
    },
    {
      id: 'epp-gafas-01',
      codigo: 'EPP-VIS-01',
      nombre: 'Gafas de Seguridad Lente Claro con protección UV y antirrayaduras',
      categoria: 'Protección Visual y Facial',
      normaTecnica: 'ANSI Z87.1 / NTC 1825',
      stockActual: 0,
      stockMinimo: 10,
      unidad: 'Unidad',
      vidaUtilDias: 180,
      precioUnitarioEstimadoCOP: 14200,
      descripcion: 'Protección ocular contra partículas de alta velocidad y radiación solar UV.',
      ubicacionAlmacen: 'Estante 2 - Bahía A',
      tallasDisponibles: ['Estándar']
    },
    {
      id: 'epp-guantes-01',
      codigo: 'EPP-MAN-01',
      nombre: 'Guantes de Nitrilo y Poliuretano para manipulación y agarre fino',
      categoria: 'Protección Manos',
      normaTecnica: 'EN 388 / NTC 2190',
      stockActual: 0,
      stockMinimo: 15,
      unidad: 'Par',
      vidaUtilDias: 90,
      precioUnitarioEstimadoCOP: 12500,
      descripcion: 'Guante ergonómico de alta precisión táctil y resistencia a la abrasión.',
      ubicacionAlmacen: 'Estante 3 - Bahía B',
      tallasDisponibles: ['S', 'M', 'L']
    },
    {
      id: 'epp-botas-01',
      codigo: 'EPP-PIE-01',
      nombre: 'Botas de Seguridad en cuero con puntera composite no metálica dieléctrica',
      categoria: 'Protección Pies',
      normaTecnica: 'ASTM F2413 / NTC ISO 20345',
      stockActual: 0,
      stockMinimo: 6,
      unidad: 'Par',
      vidaUtilDias: 240,
      precioUnitarioEstimadoCOP: 145000,
      descripcion: 'Calzado ergonómico de seguridad industrial con suela antideslizante bidensidad.',
      ubicacionAlmacen: 'Estante 4 - Bahía C',
      tallasDisponibles: ['37', '38', '39', '40', '41', '42', '43']
    },
    {
      id: 'epp-auditivo-01',
      codigo: 'EPP-AUD-01',
      nombre: 'Protectores Auditivos de Inserción tipo tapón en silicona lavable NRR 27dB',
      categoria: 'Protección Auditiva',
      normaTecnica: 'ANSI S3.19 / NTC 2272',
      stockActual: 0,
      stockMinimo: 20,
      unidad: 'Par',
      vidaUtilDias: 90,
      precioUnitarioEstimadoCOP: 4800,
      descripcion: 'Protector auditivo reutilizable con cordón y estuche individual.',
      ubicacionAlmacen: 'Estante 2 - Bahía B',
      tallasDisponibles: ['Universal']
    },
    {
      id: 'epp-resp-01',
      codigo: 'EPP-RES-01',
      nombre: 'Respirador N95 para material particulado con válvula de exhalación',
      categoria: 'Protección Respiratoria',
      normaTecnica: 'NIOSH 42 CFR 84 / NTC 2561',
      stockActual: 0,
      stockMinimo: 25,
      unidad: 'Unidad',
      vidaUtilDias: 30,
      precioUnitarioEstimadoCOP: 6500,
      descripcion: 'Mascarilla libre de mantenimiento para filtrado eficiente de polvos y aerosoles.',
      ubicacionAlmacen: 'Estante 1 - Bahía B',
      tallasDisponibles: ['Estándar']
    }
  ];

  for (const item of catalogoEppBase) {
    batch.set(doc(db, 'inventario_epp', item.id), item, { merge: true });
  }

  await batch.commit();
};

export const guardarAnuncioFB = async (anuncio: AnuncioSlide): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar anuncio');
  const path = 'anuncios_slides';
  try {
    const docRef = doc(db, path, anuncio.id);
    await setDoc(docRef, anuncio, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${anuncio.id}`);
  }
};

export const eliminarAnuncioFB = async (anuncioId: string): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('eliminar anuncio');
  const path = 'anuncios_slides';
  try {
    const docRef = doc(db, path, anuncioId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${path}/${anuncioId}`);
  }
};

export const obtenerAnunciosFB = async (): Promise<AnuncioSlide[]> => {
  const path = 'anuncios_slides';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map(d => ({ ...(d.data() as AnuncioSlide), id: d.id }));
  } catch (error) {
    console.warn('Error fetching anuncios from Firestore, using local fallback:', error);
    return [];
  }
};

export const guardarDocumentoMuroFB = async (documento: DocumentoMuroPDF): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar documento en muro');
  const path = 'documentos_muro';
  try {
    const docRef = doc(db, path, documento.id);
    await setDoc(docRef, documento, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${documento.id}`);
  }
};

export const eliminarDocumentoMuroFB = async (documentoId: string): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('eliminar documento del muro');
  const path = 'documentos_muro';
  try {
    const docRef = doc(db, path, documentoId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${path}/${documentoId}`);
  }
};

export const obtenerDocumentosMuroFB = async (): Promise<DocumentoMuroPDF[]> => {
  const path = 'documentos_muro';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map(d => ({ ...(d.data() as DocumentoMuroPDF), id: d.id }));
  } catch (error) {
    console.warn('Error fetching documentos muro from Firestore, using local fallback:', error);
    return [];
  }
};

export const guardarCapacitacionFB = async (capacitacion: Capacitacion): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar capacitación');
  const path = 'capacitaciones';
  try {
    const docRef = doc(db, path, capacitacion.id);
    const payload = limpiarParaFirestore({
      ...capacitacion,
      updatedAt: new Date().toISOString()
    });
    await setDoc(docRef, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${capacitacion.id}`);
  }
};

export const actualizarParticipantesCapacitacionFB = async (
  capId: string,
  participantes: RegistroParticipanteCapacitacion[]
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('actualizar participación en capacitación');
  const path = 'capacitaciones';
  try {
    const docRef = doc(db, path, capId);
    const participantesLimpios = limpiarParaFirestore(participantes);
    await updateDoc(docRef, {
      participantes: participantesLimpios,
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${path}/${capId}`);
  }
};

export const guardarCapacitacionesLoteFB = async (capacitaciones: Capacitacion[]): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar capacitaciones');
  if (!capacitaciones || capacitaciones.length === 0) return;
  const ahora = new Date().toISOString();
  const batch = writeBatch(db);
  capacitaciones.forEach(cap => {
    const docRef = doc(db, 'capacitaciones', cap.id);
    batch.set(docRef, limpiarParaFirestore({ ...cap, updatedAt: ahora }), { merge: true });
  });
  await batch.commit();
};

export const obtenerCapacitacionesConEstadoFB = async (): Promise<{
  ok: boolean;
  items: Capacitacion[];
  error?: string;
}> => {
  const path = 'capacitaciones';
  try {
    const snap = await getDocs(collection(db, path));
    const items = snap.docs.map(d => ({ ...(d.data() as Capacitacion), id: d.id }));
    return { ok: true, items };
  } catch (error: any) {
    console.warn('Error fetching capacitaciones from Firestore:', error);
    return {
      ok: false,
      items: [],
      error: error?.message || 'No se pudo consultar el catálogo de capacitaciones en la nube.'
    };
  }
};

export const obtenerCapacitacionesFB = async (): Promise<Capacitacion[]> => {
  const res = await obtenerCapacitacionesConEstadoFB();
  return res.items;
};

export const eliminarCapacitacionFB = async (capId: string): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('eliminar capacitación');
  const path = 'capacitaciones';
  try {
    const docRef = doc(db, path, capId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${path}/${capId}`);
  }
};

export const obtenerTiposCapacitacionFB = async (): Promise<{
  ok: boolean;
  tipos: string[] | null;
  error?: string;
}> => {
  const docRef = doc(db, 'configuracion_capacitaciones', 'tipos');
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      return { ok: true, tipos: null };
    }
    const data = snap.data();
    const tipos = Array.isArray(data?.tipos)
      ? data.tipos.filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
      : null;
    return { ok: true, tipos };
  } catch (error: any) {
    console.warn('Error fetching tipos de capacitación from Firestore:', error);
    return {
      ok: false,
      tipos: null,
      error: error?.message || 'No se pudo consultar el catálogo de tipos de capacitación.'
    };
  }
};

export const guardarTiposCapacitacionFB = async (
  tipos: string[],
  actualizadoPor?: string
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar tipos de capacitación');
  const path = 'configuracion_capacitaciones/tipos';
  try {
    const docRef = doc(db, 'configuracion_capacitaciones', 'tipos');
    await setDoc(
      docRef,
      limpiarParaFirestore({
        tipos,
        updatedAt: new Date().toISOString(),
        actualizadoPor: actualizadoPor || undefined
      }),
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

/**
 * Operaciones para Saldos Iniciales de Nómina y Empleados (Corte Contable / Migración)
 */
export const guardarSaldosInicialesLoteFB = async (
  saldos: SaldoInicialEmpleadoNomina[]
): Promise<{ success: boolean; count: number; error?: string }> => {
  if (isModoSoloLecturaActivo()) {
    return { success: false, count: 0, error: MENSAJE_SOLO_LECTURA };
  }
  if (!saldos || saldos.length === 0) return { success: true, count: 0 };
  const path = 'saldos_iniciales';
  try {
    const batch = writeBatch(db);
    saldos.forEach(saldo => {
      const docRef = doc(db, path, saldo.id);
      batch.set(docRef, limpiarParaFirestore(saldo), { merge: true });
    });
    await batch.commit();

    // Auditoría inmutable de la carga masiva
    await registrarEventoAuditoria(
      'CARGA_MASIVA_SALDOS',
      'saldos_iniciales',
      `Carga e integración masiva de saldos iniciales para ${saldos.length} colaborador(es).`,
      null,
      `lote-${Date.now()}`,
      { cantidad: saldos.length }
    );

    return { success: true, count: saldos.length };
  } catch (error: any) {
    console.error('Error al guardar saldos iniciales en lote:', error);
    return {
      success: false,
      count: 0,
      error: error?.message || 'Error en transacción atómica de saldos iniciales'
    };
  }
};

export const guardarSaldoInicialFB = async (
  saldo: SaldoInicialEmpleadoNomina
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar saldo inicial');
  const path = 'saldos_iniciales';
  try {
    const docRef = doc(db, path, saldo.id);
    await setDoc(docRef, limpiarParaFirestore(saldo), { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${path}/${saldo.id}`);
  }
};

export const obtenerSaldosInicialesFB = async (): Promise<SaldoInicialEmpleadoNomina[]> => {
  const path = 'saldos_iniciales';
  try {
    const snap = await getDocs(collection(db, path));
    return snap.docs.map(d => ({ ...(d.data() as SaldoInicialEmpleadoNomina), id: d.id }));
  } catch (error) {
    console.warn('Error al consultar saldos_iniciales en Firestore, usando fallback local:', error);
    return [];
  }
};

export const eliminarSaldoInicialFB = async (id: string): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('eliminar saldo inicial');
  const path = 'saldos_iniciales';
  try {
    const docRef = doc(db, path, id);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${path}/${id}`);
  }
};

/**
 * Persistencia en la nube para el módulo de Control de Vacaciones (/vacaciones).
 * Almacena tanto solicitudes detalladas (sol_<id>) como saldos/controles (ctrl_<empleadoId>)
 * para impedir que actualizaciones o limpiezas de navegador borren el historial real.
 */
export interface ResultadoVacacionesFB {
  solicitudes: SolicitudVacacionDetalle[];
  controles: ControlVacacionesEmpleado[];
  ok: boolean;
}

export const obtenerVacacionesFB = async (
  opciones?: { empleadoIdSoloPropio?: string }
): Promise<ResultadoVacacionesFB> => {
  const path = 'vacaciones';
  try {
    const colRef = collection(db, path);
    const q = opciones?.empleadoIdSoloPropio
      ? query(colRef, where('empleadoId', '==', opciones.empleadoIdSoloPropio), limit(200))
      : colRef;
    const snap = await getDocs(q);
    const solicitudes: SolicitudVacacionDetalle[] = [];
    const controles: ControlVacacionesEmpleado[] = [];
    snap.forEach(docSnap => {
      const data = docSnap.data() as any;
      if (data?.tipoRegistro === 'control' || docSnap.id.startsWith('ctrl_')) {
        const { tipoRegistro: _t, updatedAt: _u, ...rest } = data || {};
        if (rest.empleadoId) {
          controles.push(rest as ControlVacacionesEmpleado);
        }
      } else if (data?.tipoRegistro === 'solicitud' || docSnap.id.startsWith('sol_')) {
        const { tipoRegistro: _t, updatedAt: _u, ...rest } = data || {};
        if (rest.id || docSnap.id.startsWith('sol_')) {
          solicitudes.push({
            ...rest,
            id: rest.id || docSnap.id.replace(/^sol_/, '')
          } as SolicitudVacacionDetalle);
        }
      }
    });
    return { solicitudes, controles, ok: true };
  } catch (error) {
    console.warn('No se pudo leer /vacaciones desde Firestore:', error);
    return { solicitudes: [], controles: [], ok: false };
  }
};

export const guardarSolicitudVacacionFB = async (
  solicitud: SolicitudVacacionDetalle
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar solicitud de vacaciones');
  if (!solicitud?.id) return;
  const docId = `sol_${solicitud.id}`;
  const docRef = doc(db, 'vacaciones', docId);
  const payload = limpiarParaFirestore({
    ...solicitud,
    tipoRegistro: 'solicitud',
    updatedAt: new Date().toISOString()
  });
  await setDoc(docRef, payload, { merge: true });
};

export const eliminarSolicitudVacacionFB = async (
  solicitudId: string
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('eliminar periodo de vacaciones');
  if (!solicitudId) return;
  const docRef = doc(db, 'vacaciones', `sol_${solicitudId}`);
  await deleteDoc(docRef);
};

export const guardarControlVacacionFB = async (
  control: ControlVacacionesEmpleado
): Promise<void> => {
  if (isModoSoloLecturaActivo()) lanzarErrorSoloLectura('guardar control de vacaciones');
  if (!control?.empleadoId) return;
  const docId = `ctrl_${control.empleadoId}`;
  const docRef = doc(db, 'vacaciones', docId);
  const payload = limpiarParaFirestore({
    ...control,
    tipoRegistro: 'control',
    updatedAt: new Date().toISOString()
  });
  await setDoc(docRef, payload, { merge: true });
};

export const guardarVacacionesLoteFB = async (
  solicitudes: SolicitudVacacionDetalle[],
  controles: ControlVacacionesEmpleado[]
): Promise<void> => {
  if (isModoSoloLecturaActivo()) return;
  const ops: Array<{ ref: ReturnType<typeof doc>; data: any }> = [];
  const now = new Date().toISOString();

  for (const sol of solicitudes) {
    if (!sol?.id) continue;
    ops.push({
      ref: doc(db, 'vacaciones', `sol_${sol.id}`),
      data: limpiarParaFirestore({ ...sol, tipoRegistro: 'solicitud', updatedAt: now })
    });
  }
  for (const ctrl of controles) {
    if (!ctrl?.empleadoId) continue;
    ops.push({
      ref: doc(db, 'vacaciones', `ctrl_${ctrl.empleadoId}`),
      data: limpiarParaFirestore({ ...ctrl, tipoRegistro: 'control', updatedAt: now })
    });
  }

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    ops.slice(i, i + 400).forEach(op => batch.set(op.ref, op.data, { merge: true }));
    await batch.commit();
  }
};

export interface ResultadoEscaneoVacacionesFB {
  vacacionesSolicitudes: SolicitudVacacionDetalle[];
  vacacionesControles: ControlVacacionesEmpleado[];
  solicitudesGeneralesVac: Solicitud[];
  saldosIniciales: SaldoInicialEmpleadoNomina[];
  eventosAuditoria: Array<{
    id?: string;
    timestamp?: string;
    accion?: string;
    entidad?: string;
    entidadId?: string;
    detalle?: string;
    usuario?: { nombre?: string; email?: string };
  }>;
  erroresPorFuente: string[];
}

/**
 * Escanea (solo lectura) todas las colecciones donde puede existir información
 * histórica de vacaciones para permitir al administrador auditar y restaurar datos reales.
 */
export const escanearFuentesVacacionesFB = async (): Promise<ResultadoEscaneoVacacionesFB> => {
  const erroresPorFuente: string[] = [];

  const [vacRes, solVacRes, saldosRes, audRes] = await Promise.all([
    obtenerVacacionesFB().catch(() => ({ solicitudes: [], controles: [], ok: false })),
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'solicitudes'), where('tipo', '==', 'Vacaciones'), limit(500))
        );
        return {
          items: snap.docs.map(d => ({ ...(d.data() as Solicitud), id: d.id })),
          ok: true
        };
      } catch (err) {
        console.warn('No se pudo consultar /solicitudes (Vacaciones):', err);
        return { items: [] as Solicitud[], ok: false };
      }
    })(),
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'saldos_iniciales'));
        return {
          items: snap.docs.map(d => ({ ...(d.data() as SaldoInicialEmpleadoNomina), id: d.id })),
          ok: true
        };
      } catch (err) {
        console.warn('No se pudo consultar /saldos_iniciales:', err);
        return { items: [] as SaldoInicialEmpleadoNomina[], ok: false };
      }
    })(),
    (async () => {
      try {
        const snap = await getDocs(query(collection(db, 'auditoria_sistema'), limit(300)));
        return {
          items: snap.docs.map(d => ({ ...(d.data() as any), id: d.id })),
          ok: true
        };
      } catch (err) {
        console.warn('No se pudo consultar /auditoria_sistema:', err);
        return { items: [] as any[], ok: false };
      }
    })()
  ]);

  if (!vacRes.ok) erroresPorFuente.push('vacaciones');
  if (!solVacRes.ok) erroresPorFuente.push('solicitudes');
  if (!saldosRes.ok) erroresPorFuente.push('saldos_iniciales');
  if (!audRes.ok) erroresPorFuente.push('auditoria_sistema');

  return {
    vacacionesSolicitudes: vacRes.solicitudes,
    vacacionesControles: vacRes.controles,
    solicitudesGeneralesVac: solVacRes.items,
    saldosIniciales: saldosRes.items,
    eventosAuditoria: audRes.items,
    erroresPorFuente
  };
};

export const obtenerPlantillasContratoFB = async (): Promise<
  Partial<Record<TipoPlantillaContrato, PlantillaContratoLaboral>>
> => {
  try {
    const snap = await getDocs(collection(db, 'plantillas_contratos'));
    const resultado: Partial<Record<TipoPlantillaContrato, PlantillaContratoLaboral>> = {};
    snap.forEach(d => {
      const data = d.data() as PlantillaContratoLaboral;
      const key = (data?.tipo || d.id) as TipoPlantillaContrato;
      if (key === 'fijo' || key === 'indefinido' || key === 'obra_labor') {
        resultado[key] = { ...data, id: key, tipo: key };
      }
    });
    return resultado;
  } catch (err) {
    console.warn('No se pudieron cargar plantillas_contratos desde Firestore:', err);
    return {};
  }
};

export const guardarPlantillaContratoFB = async (
  plantilla: PlantillaContratoLaboral,
  autor?: UsuarioSistema | null
): Promise<void> => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') {
    lanzarErrorSoloLectura('guardar plantilla de contrato');
  }
  const docRef = doc(db, 'plantillas_contratos', plantilla.tipo);
  const payload = limpiarParaFirestore({
    ...plantilla,
    id: plantilla.tipo,
    updatedAt: new Date().toISOString()
  });
  await setDoc(docRef, payload, { merge: true });
  await registrarEventoAuditoria(
    'ACTUALIZACION',
    'plantillas_contratos',
    `Actualizada plantilla de contrato "${plantilla.tipo}" a la versión ${plantilla.version}`,
    autor,
    plantilla.tipo
  );
};

export const obtenerOtrosiContratosFB = async (
  opciones?: { empleadoIdSoloPropio?: string }
): Promise<{ items: OtrosiContrato[]; ok: boolean }> => {
  try {
    const colRef = collection(db, 'otrosi_contratos');
    const q = opciones?.empleadoIdSoloPropio
      ? query(colRef, where('empleadoId', '==', opciones.empleadoIdSoloPropio), limit(100))
      : query(colRef, limit(300));
    const snap = await getDocs(q);
    const items = snap.docs
      .map(d => ({ ...(d.data() as OtrosiContrato), id: d.id }))
      .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
    return { items, ok: true };
  } catch (err) {
    console.warn('No se pudieron cargar otrosi_contratos desde Firestore:', err);
    return { items: [], ok: false };
  }
};

export const guardarOtrosiContratoFB = async (
  otrosi: OtrosiContrato,
  autor?: UsuarioSistema | null,
  opciones?: { omitirAuditoria?: boolean }
): Promise<void> => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') {
    lanzarErrorSoloLectura('guardar Otrosí contractual');
  }
  const docRef = doc(db, 'otrosi_contratos', otrosi.id);
  const payload = limpiarParaFirestore({
    ...otrosi,
    updatedAt: new Date().toISOString()
  });
  await setDoc(docRef, payload, { merge: true });
  if (!opciones?.omitirAuditoria) {
    await registrarEventoAuditoria(
      'ACTUALIZACION',
      'otrosi_contratos',
      `Guardado Otrosí ${otrosi.codigoOtrosi} para ${otrosi.empleadoNombre} (Estado: ${otrosi.estado})`,
      autor,
      otrosi.id
    );
  }
};

export const eliminarOtrosiContratoFB = async (
  otrosiId: string,
  codigoOtrosi?: string,
  autor?: UsuarioSistema | null
): Promise<void> => {
  if (isModoSoloLecturaActivo() || autor?.rol === 'asesor_externo') {
    lanzarErrorSoloLectura('eliminar borrador de Otrosí');
  }
  await deleteDoc(doc(db, 'otrosi_contratos', otrosiId));
  await registrarEventoAuditoria(
    'ELIMINACION',
    'otrosi_contratos',
    `Eliminado borrador de Otrosí ${codigoOtrosi || otrosiId}`,
    autor,
    otrosiId
  );
};

export { migrarDocumentosConEmpresaId } from './migracionEmpresa';

