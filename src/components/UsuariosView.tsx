import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  collection,
  query,
  where,
  getDocs
} from 'firebase/firestore';
import {
  LogAuditoriaUsuario,
  Role,
  RolSistema,
  UsuarioSistema
} from '../types';
import {
  INITIAL_LOGS_AUDITORIA,
  INITIAL_USUARIOS_SISTEMA,
  MODULOS_SISTEMA,
  PERMISOS_POR_DEFECTO_POR_ROL,
  obtenerPermisosPorDefecto
} from '../data/usuariosYVotacionesData';
import {
  db,
  guardarUsuarioFB,
  eliminarUsuarioFB,
  eliminarIndiceAccesoUsuarioFB,
  registrarUsuarioEnAuth,
  enviarNotificacionCorreoNuevoUsuario,
  registrarEventoAuditoria
} from '../lib/firebase';
import {
  ComprobanteNotificacionModal,
  ComprobanteNotificacionData
} from './ComprobanteNotificacionModal';
import {
  generarCartaBienvenida,
  generarAsuntoBienvenida
} from '../utils/notificacionesCorreo';
import { obtenerFechaInicioLabores } from '../utils/fechaLaboralUtils';
import {
  validarCedulaDocumentoDian,
  validarCorreoElectronicoDian
} from '../utils/validadorDianEmpleado';
import { normalizarDocumentoLogin, generarPasswordTemporalSeguro } from '../utils/accesoColaboradorUtils';
import { esPerfilSoloLectura, MENSAJE_SOLO_LECTURA } from '../utils/soloLecturaUtils';
import {
  PERMISO_GESTION_ENTREGA_EPP,
  PERMISO_GESTION_INVENTARIO_EPP,
  normalizarPermisosConEpp,
  puedeDesignarGestoresEpp
} from '../utils/eppAuthUtils';
import {
  AlertCircle,
  HardHat,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  Eye,
  Filter,
  Key,
  Lock,
  LogOut,
  Mail,
  Plus,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle
} from 'lucide-react';

interface UsuariosViewProps {
  currentRole?: Role;
  userRole?: Role;
  onRoleChange?: (newRole: Role) => void;
  empleados?: any[];
  cargos?: any[];
  isSuperAdmin?: boolean;
  usuarios?: UsuarioSistema[];
  onActualizarUsuarios?: (nuevos: UsuarioSistema[]) => void;
  currentUser?: UsuarioSistema | null;
}

export function UsuariosView({
  currentRole,
  userRole,
  onRoleChange,
  empleados = [],
  cargos = [],
  isSuperAdmin = false,
  usuarios: propsUsuarios,
  onActualizarUsuarios,
  currentUser
}: UsuariosViewProps) {
  const activeUserRole = userRole || currentRole || 'admin';
  const rolReal = currentUser?.rol || (activeUserRole === 'admin' ? 'admin_gh' : 'empleado');
  const esSoloLectura = esPerfilSoloLectura(currentUser);
  const puedeDesignarEpp = puedeDesignarGestoresEpp(currentUser, rolReal);
  const puedeGestionarUsuarios =
    isSuperAdmin ||
    rolReal === 'superadmin' ||
    rolReal === 'admin_gh' ||
    rolReal === 'asesor_externo' ||
    currentUser?.permisos?.includes('usuarios');

  if (!puedeGestionarUsuarios) {
    return (
      <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-xl shadow-xs border border-rose-200 text-center">
        <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-800">Acceso No Autorizado</h2>
        <p className="text-sm text-slate-600 mt-2">
          El módulo de Administración de Usuarios, Roles y Credenciales está restringido exclusivamente a perfiles de Dirección de Gestión Humana y Superadministradores.
        </p>
      </div>
    );
  }

  // Helper para verificar usuarios eliminados definitivamente
  const getEliminadosSet = (): Set<string> => {
    try {
      const raw = localStorage.getItem('bgroup_usuarios_eliminados');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.map(x => String(x).toLowerCase()));
      }
    } catch {}
    return new Set<string>();
  };

  const [usuarios, setUsuarios] = useState<UsuarioSistema[]>(() => {
    const mapa = new Map<string, UsuarioSistema>();
    const eliminadosSet = getEliminadosSet();
    
    // 1. Cargar usuarios iniciales del sistema si no han sido eliminados
    INITIAL_USUARIOS_SISTEMA.forEach(u => {
      const emailKey = (u.email || '').trim().toLowerCase();
      if (!eliminadosSet.has(u.id.toLowerCase()) && (!emailKey || !eliminadosSet.has(emailKey))) {
        mapa.set(emailKey || u.id, u);
      }
    });

    // 2. Si vienen usuarios por props, fusionarlos
    if (propsUsuarios && propsUsuarios.length > 0) {
      propsUsuarios.forEach(u => {
        const emailKey = (u.email || '').trim().toLowerCase();
        if (!eliminadosSet.has(u.id.toLowerCase()) && (!emailKey || !eliminadosSet.has(emailKey))) {
          mapa.set(emailKey || u.id, u);
        }
      });
    }

    // 3. Asegurar que los empleados con correo corporativo tengan representación en el directorio de usuarios
    (empleados || []).forEach(emp => {
      if (emp.email) {
        const emailKey = emp.email.trim().toLowerCase();
        if (!eliminadosSet.has(emailKey) && !eliminadosSet.has(`usr-${emp.id}`.toLowerCase()) && !mapa.has(emailKey)) {
          const cargoObj = cargos.find(c => c.id === emp.cargoId);
          mapa.set(emailKey, {
            id: `usr-${emp.id}`,
            nombre: emp.nombre,
            documento: emp.documento || '—',
            email: emp.email,
            rol: 'empleado',
            cargoNombre: emp.laboral?.cargoNombre || cargoObj?.nombre || 'Colaborador',
            estado: emp.activo ? 'activo' : 'inactivo',
            ultimoAcceso: 'Nunca',
            fechaCreacion: obtenerFechaInicioLabores(emp, new Date().toISOString().split('T')[0]),
            dobleFactorHabilitado: false,
            empleadoId: emp.id,
            permisos: obtenerPermisosPorDefecto('empleado')
          });
        }
      }
    });

    // 4. Asegurar el usuario actualmente autenticado
    if (currentUser?.email) {
      const emailKey = currentUser.email.trim().toLowerCase();
      if (!eliminadosSet.has(emailKey) && !mapa.has(emailKey)) {
        mapa.set(emailKey, currentUser);
      }
    }

    return Array.from(mapa.values());
  });

  const [logs, setLogs] = useState<LogAuditoriaUsuario[]>(INITIAL_LOGS_AUDITORIA);
  const [activeTab, setActiveTab] = useState<'usuarios' | 'rolesMatriz' | 'auditoria'>('usuarios');

  useEffect(() => {
    const mapa = new Map<string, UsuarioSistema>();
    const eliminadosSet = getEliminadosSet();

    // Cargar usuarios existentes
    INITIAL_USUARIOS_SISTEMA.forEach(u => {
      const emailKey = (u.email || '').trim().toLowerCase();
      if (!eliminadosSet.has(u.id.toLowerCase()) && (!emailKey || !eliminadosSet.has(emailKey))) {
        mapa.set(emailKey || u.id, u);
      }
    });

    if (propsUsuarios && propsUsuarios.length > 0) {
      propsUsuarios.forEach(u => {
        const emailKey = (u.email || '').trim().toLowerCase();
        const key = emailKey || u.id;
        if (!eliminadosSet.has(u.id.toLowerCase()) && (!emailKey || !eliminadosSet.has(emailKey))) {
          if (!mapa.has(key)) {
            mapa.set(key, u);
          } else {
            const actual = mapa.get(key)!;
            if (actual.id.startsWith('usr-') && !u.id.startsWith('usr-')) {
              mapa.set(key, u);
            }
          }
        }
      });
    }

    // Integrar colaboradores con correo
    (empleados || []).forEach(emp => {
      if (emp.email) {
        const emailKey = emp.email.trim().toLowerCase();
        if (!eliminadosSet.has(emailKey) && !eliminadosSet.has(`usr-${emp.id}`.toLowerCase()) && !mapa.has(emailKey)) {
          const cargoObj = cargos.find(c => c.id === emp.cargoId);
          mapa.set(emailKey, {
            id: `usr-${emp.id}`,
            nombre: emp.nombre,
            documento: emp.documento || '—',
            email: emp.email,
            rol: 'empleado',
            cargoNombre: emp.laboral?.cargoNombre || cargoObj?.nombre || 'Colaborador',
            estado: emp.activo ? 'activo' : 'inactivo',
            ultimoAcceso: 'Nunca',
            fechaCreacion: obtenerFechaInicioLabores(emp, new Date().toISOString().split('T')[0]),
            dobleFactorHabilitado: false,
            empleadoId: emp.id,
            permisos: obtenerPermisosPorDefecto('empleado')
          });
        }
      }
    });

    if (currentUser?.email) {
      const emailKey = currentUser.email.trim().toLowerCase();
      if (!eliminadosSet.has(emailKey) && !mapa.has(emailKey)) {
        mapa.set(emailKey, currentUser);
      }
    }

    setUsuarios(Array.from(mapa.values()));
  }, [propsUsuarios, empleados, cargos, currentUser]);

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRol, setFilterRol] = useState<string>('TODOS');
  const [filterEstado, setFilterEstado] = useState<string>('TODOS');

  // Modales
  const [modalCrearOpen, setModalCrearOpen] = useState(false);
  const [modalEditarOpen, setModalEditarOpen] = useState(false);
  const [usuarioEditando, setUsuarioEditando] = useState<UsuarioSistema | null>(null);
  const [usuarioAEliminar, setUsuarioAEliminar] = useState<UsuarioSistema | null>(null);
  const [eliminandoUsuario, setEliminandoUsuario] = useState(false);

  // Estados de control para evitar envíos redundantes
  const [guardandoUsuario, setGuardandoUsuario] = useState(false);
  const guardandoRef = useRef(false);
  const [errorFormulario, setErrorFormulario] = useState<string | null>(null);
  const [depurandoAccesos, setDepurandoAccesos] = useState(false);

  // Formulario nuevo usuario
  const [nuevoUsuario, setNuevoUsuario] = useState<Partial<UsuarioSistema>>({
    nombre: '',
    documento: '',
    email: '',
    rol: 'empleado',
    cargoNombre: '',
    estado: 'activo',
    dobleFactorHabilitado: false,
    permisos: obtenerPermisosPorDefecto('empleado')
  });
  const [passwordTemporal, setPasswordTemporal] = useState<string>(() => generarPasswordTemporalSeguro());
  const [enviarNotificacionEmail, setEnviarNotificacionEmail] = useState<boolean>(true);
  const [copiadoFeedback, setCopiadoFeedback] = useState<boolean>(false);
  const [notificacionReenviando, setNotificacionReenviando] = useState<boolean>(false);

  // Modal comprobante de notificación por correo
  const [notificacionModalData, setNotificacionModalData] = useState<ComprobanteNotificacionData | null>(null);

  const [notificacion, setNotificacion] = useState<string | null>(null);

  const mostrarNotificacion = (msg: string) => {
    setNotificacion(msg);
    setTimeout(() => setNotificacion(null), 3500);
  };

  const handleGenerarClaveAleatoria = () => {
    setPasswordTemporal(generarPasswordTemporalSeguro(12));
  };

  // Filtrado de usuarios
  const filteredUsuarios = useMemo(() => {
    return usuarios.filter(u => {
      const matchSearch =
        u.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.documento.includes(searchTerm) ||
        (u.cargoNombre && u.cargoNombre.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchRol = filterRol === 'TODOS' || u.rol === filterRol;
      const matchEstado = filterEstado === 'TODOS' || u.estado === filterEstado;

      return matchSearch && matchRol && matchEstado;
    });
  }, [usuarios, searchTerm, filterRol, filterEstado]);

  // Contadores
  const metrics = useMemo(() => {
    const total = usuarios.length;
    const activos = usuarios.filter(u => u.estado === 'activo').length;
    const adminCount = usuarios.filter(u => u.rol === 'superadmin' || u.rol === 'admin_gh').length;
    const con2FA = usuarios.filter(u => u.dobleFactorHabilitado).length;
    return { total, activos, adminCount, con2FA };
  }, [usuarios]);

  // Guardar nuevo usuario con prevención estricta de redundancia
  const handleGuardarNuevo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    setErrorFormulario(null);

    // 1. Bloqueo inmediato síncrono para evitar múltiples ejecuciones por doble clic o pulsaciones rápidas
    if (guardandoRef.current) return;

    if (!nuevoUsuario.nombre || !nuevoUsuario.email || !nuevoUsuario.documento) {
      setErrorFormulario('Por favor complete todos los campos obligatorios marcados con (*).');
      return;
    }

    const emailLimpio = (nuevoUsuario.email || '').trim().toLowerCase();
    const docLimpio = (nuevoUsuario.documento || '').trim();

    const valEmail = validarCorreoElectronicoDian(emailLimpio, 'correo del usuario', true);
    if (!valEmail.esValido) {
      setErrorFormulario(`Validación DIAN / Email: ${valEmail.mensaje}`);
      return;
    }

    if ((nuevoUsuario.rol || 'empleado') === 'empleado' && (!docLimpio || docLimpio === '—')) {
      setErrorFormulario('Para los usuarios con rol Colaborador / Empleado es obligatorio indicar su número de cédula válido, ya que será su usuario de ingreso.');
      return;
    }

    if (docLimpio && docLimpio !== '—') {
      const valDoc = validarCedulaDocumentoDian(docLimpio, 'CC');
      if (!valDoc.esValido) {
        setErrorFormulario(`Validación DIAN / Cédula: ${valDoc.mensaje}`);
        return;
      }
    }

    // 2. Verificación de duplicados en el estado local actual
    const yaExisteEmail = usuarios.some(u => (u.email || '').trim().toLowerCase() === emailLimpio);
    if (yaExisteEmail) {
      setErrorFormulario(`Ya existe un usuario registrado con el correo "${emailLimpio}". Para editar sus roles o permisos, búsquelo en el directorio.`);
      return;
    }

    if (docLimpio && docLimpio !== '—') {
      const yaExisteDoc = usuarios.some(u => (u.documento || '').trim() === docLimpio);
      if (yaExisteDoc) {
        setErrorFormulario(`Ya existe un usuario registrado con el documento de identidad "${docLimpio}".`);
        return;
      }
    }

    guardandoRef.current = true;
    setGuardandoUsuario(true);

    try {
      // 3. Verificación de seguridad directa en Firestore contra escrituras duplicadas
      try {
        const qExist = query(collection(db, 'usuarios'), where('email', '==', emailLimpio));
        const snapExist = await getDocs(qExist);
        if (!snapExist.empty) {
          setErrorFormulario(`Ya existe una cuenta con el correo "${emailLimpio}" en la base de datos de usuarios. Creación redundante prevenida.`);
          return;
        }
      } catch (errQ) {
        console.debug('Verificación de duplicado en Firestore completada:', errQ);
      }

      const claveAsignada = passwordTemporal.trim() || generarPasswordTemporalSeguro();
      if (claveAsignada.length < 6) {
        setErrorFormulario('La contraseña provisoria debe tener al menos 6 caracteres para ser válida en Firebase Authentication.');
        return;
      }

      const empleadoCoincidente = empleados.find(
        emp =>
          (emp.id && nuevoUsuario.empleadoId && emp.id === nuevoUsuario.empleadoId) ||
          (emp.email && emp.email.trim().toLowerCase() === emailLimpio) ||
          (docLimpio && docLimpio !== '—' && emp.documento === docLimpio)
      );

      // 4. Crear cuenta en Firebase Authentication
      let authUid = '';
      let resAuth: Awaited<ReturnType<typeof registrarUsuarioEnAuth>> | null = null;
      try {
        resAuth = await registrarUsuarioEnAuth(
          emailLimpio,
          claveAsignada,
          (nuevoUsuario.nombre || '').trim()
        );
        if (resAuth.success && resAuth.uid) {
          authUid = resAuth.uid;
        }
      } catch (errAuth) {
        console.warn('Registro en Firebase Auth:', errAuth);
      }

      // ID determinista: si hay UID real de Firebase Auth se usa directamente; de lo contrario queda marcado usr- pendiente
      const finalId = authUid || `usr-${emailLimpio.replace(/[^a-z0-9]/g, '_')}`;

      const nuevo: UsuarioSistema = {
        id: finalId,
        nombre: (nuevoUsuario.nombre || '').trim(),
        documento: docLimpio,
        email: emailLimpio,
        rol: (nuevoUsuario.rol as RolSistema) || 'empleado',
        cargoNombre: (nuevoUsuario.cargoNombre || empleadoCoincidente?.laboral?.cargoNombre || 'Colaborador').trim(),
        estado: (nuevoUsuario.estado as any) || 'activo',
        ultimoAcceso: 'Nunca',
        fechaCreacion: new Date().toISOString().split('T')[0],
        dobleFactorHabilitado: Boolean(nuevoUsuario.dobleFactorHabilitado),
        empleadoId: nuevoUsuario.empleadoId || empleadoCoincidente?.id,
        requiereCambioPassword: true,
        permisos: normalizarPermisosConEpp(
          (nuevoUsuario.permisos && nuevoUsuario.permisos.length > 0)
            ? nuevoUsuario.permisos
            : obtenerPermisosPorDefecto((nuevoUsuario.rol as RolSistema) || 'empleado')
        )
      };

      // 5. Guardar en Firestore de forma atómica
      await guardarUsuarioFB(nuevo);

      // 6. Actualizar estado local deduplicado y sincronizar con App.tsx
      const sinDuplicados = usuarios.filter(u => u.id !== finalId && (u.email || '').trim().toLowerCase() !== emailLimpio);
      const actualizados = [nuevo, ...sinDuplicados];
      setUsuarios(actualizados);
      onActualizarUsuarios?.(actualizados);

      // 7. Resultado y notificación por correo
      let resultadoEnvio: {
        success: boolean;
        message: string;
        method?: string;
        errorDetalle?: string;
        esEnlaceRestablecimiento?: boolean;
      };
      let claveParaComprobante = claveAsignada;

      if (authUid) {
        resultadoEnvio = {
          success: true,
          method: 'firebase_auth',
          esEnlaceRestablecimiento: false,
          message: resAuth?.created
            ? `Cuenta creada y activada para ${emailLimpio}. Ya puede iniciar sesión con la contraseña asignada.`
            : `Cuenta verificada en Firebase Auth para ${emailLimpio}. Puede iniciar sesión con la contraseña asignada.`
        };
      } else if (resAuth?.code === 'auth/email-already-in-use') {
        claveParaComprobante = '';
        if (enviarNotificacionEmail) {
          resultadoEnvio = await enviarNotificacionCorreoNuevoUsuario(
            nuevo.email,
            nuevo.nombre,
            nuevo.rol,
            '',
            { soloRestablecimiento: true }
          );
        } else {
          resultadoEnvio = {
            success: false,
            method: 'error_auth',
            errorDetalle: 'auth/email-already-in-use',
            esEnlaceRestablecimiento: true,
            message: resAuth.message || 'El correo ya tenía otra cuenta en Authentication. Envíe un enlace de restablecimiento.'
          };
        }
      } else {
        resultadoEnvio = {
          success: false,
          method: 'error_auth',
          errorDetalle: resAuth?.code || 'auth-error',
          message: resAuth?.message || 'No fue posible registrar la cuenta en Firebase Authentication.'
        };
      }

      // 8. Registro de Auditoría
      const nuevoLog: LogAuditoriaUsuario = {
        id: `log-${Date.now()}`,
        usuarioId: currentUser?.id || 'usr-admin',
        usuarioNombre: currentUser?.nombre || 'Administrador GH',
        accion: `Creación de usuario: ${nuevo.nombre} (${nuevo.email}) con rol ${nuevo.rol}. ID asignado: ${finalId}. Estado Auth: ${resultadoEnvio.message}`,
        modulo: 'Gestión de Usuarios',
        ip: '190.158.42.12',
        fechaHora: new Date().toLocaleString('es-CO'),
        tipo: 'MODIFICACION'
      };
      setLogs(prev => [nuevoLog, ...prev]);

      setModalCrearOpen(false);

      if (enviarNotificacionEmail || !resultadoEnvio.success) {
        setNotificacionModalData({
          usuario: nuevo,
          passwordTemporal: claveParaComprobante,
          asunto: generarAsuntoBienvenida(nuevo),
          cuerpo: generarCartaBienvenida(nuevo, claveParaComprobante || undefined),
          fechaEnvio: new Date().toLocaleString('es-CO'),
          resultadoFirebase: resultadoEnvio
        });
      }

      setNuevoUsuario({
        nombre: '',
        documento: '',
        email: '',
        rol: 'empleado',
        cargoNombre: '',
        estado: 'activo',
        dobleFactorHabilitado: false,
        permisos: obtenerPermisosPorDefecto('empleado')
      });

      mostrarNotificacion(
        authUid
          ? `Usuario ${nuevo.nombre} creado y activado con éxito.`
          : `Perfil guardado para ${nuevo.nombre}. Revise el estado de activación Auth.`
      );
    } catch (err: any) {
      setErrorFormulario(`Error al registrar el usuario: ${err?.message || err}`);
    } finally {
      guardandoRef.current = false;
      setGuardandoUsuario(false);
    }
  };

  // Guardar cambios usuario existente
  const handleGuardarEdicion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    if (!usuarioEditando) return;

    const previoUsuario = usuarios.find(u => u.id === usuarioEditando.id);
    const rolNormalizado = (usuarioEditando.rol as RolSistema) || 'empleado';
    const docEditado = (usuarioEditando.documento || '').trim();
    if (rolNormalizado === 'empleado' && (!docEditado || docEditado === '—')) {
      mostrarNotificacion('Para el rol Colaborador / Empleado debe indicar un número de cédula válido.');
      return;
    }

    const permisosFinales = normalizarPermisosConEpp(
      (Array.isArray(usuarioEditando.permisos) && usuarioEditando.permisos.length > 0)
        ? usuarioEditando.permisos
        : obtenerPermisosPorDefecto(rolNormalizado)
    );

    const usuarioParaGuardar: UsuarioSistema = {
      ...usuarioEditando,
      documento: docEditado || '—',
      rol: rolNormalizado,
      permisos: permisosFinales
    };

    try {
      const docAnteriorNorm = normalizarDocumentoLogin(previoUsuario?.documento);
      const docNuevoNorm = normalizarDocumentoLogin(usuarioParaGuardar.documento);
      if (docAnteriorNorm && docAnteriorNorm !== docNuevoNorm) {
        await eliminarIndiceAccesoUsuarioFB(previoUsuario?.documento);
      }
      await guardarUsuarioFB(usuarioParaGuardar);
    } catch (err) {
      console.warn('Error al actualizar usuario en Firestore:', err);
    }

    const actualizadosEdit = usuarios.map(u => (u.id === usuarioParaGuardar.id ? usuarioParaGuardar : u));
    setUsuarios(actualizadosEdit);
    onActualizarUsuarios?.(actualizadosEdit);

    const nuevoLog: LogAuditoriaUsuario = {
      id: `log-${Date.now()}`,
      usuarioId: currentUser?.id || 'usr-admin',
      usuarioNombre: currentUser?.nombre || 'Administrador GH',
      accion: `Actualización de perfil (rol ${usuarioParaGuardar.rol}) y ${permisosFinales.length} permisos para ${usuarioParaGuardar.nombre}`,
      modulo: 'Gestión de Usuarios',
      ip: '190.158.42.12',
      fechaHora: new Date().toLocaleString('es-CO'),
      tipo: 'MODIFICACION'
    };
    setLogs(prev => [nuevoLog, ...prev]);

    setModalEditarOpen(false);
    setUsuarioEditando(null);
    mostrarNotificacion(`Cambios guardados con éxito para ${usuarioParaGuardar.nombre}.`);
  };

  // Alternar estado activo/inactivo/bloqueado
  const handleToggleEstado = async (usuarioId: string) => {
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    let usuarioActualizado: UsuarioSistema | null = null;
    const actualizadosEstado = usuarios.map(u => {
      if (u.id === usuarioId) {
        const nuevoEstado = u.estado === 'activo' ? 'inactivo' : 'activo';
        usuarioActualizado = { ...u, estado: nuevoEstado };
        return usuarioActualizado;
      }
      return u;
    });
    setUsuarios(actualizadosEstado);
    onActualizarUsuarios?.(actualizadosEstado);

    if (usuarioActualizado) {
      try {
        await guardarUsuarioFB(usuarioActualizado);
      } catch (err) {
        console.warn('Error al actualizar estado en Firestore:', err);
      }
    }
    mostrarNotificacion('Estado de usuario actualizado.');
  };

  // Activar cuenta pendiente o restablecer contraseña en Firebase Auth
  const handleResetPassword = async (nombre: string, email: string) => {
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    const emailLimpio = email.trim().toLowerCase();
    const usr = usuarios.find(u => (u.email || '').trim().toLowerCase() === emailLimpio);
    const empAsociado = empleados.find(
      e =>
        (usr?.empleadoId && e.id === usr.empleadoId) ||
        (e.email && e.email.trim().toLowerCase() === emailLimpio)
    );
    const tempPass = 'BGroup' + Math.floor(1000 + Math.random() * 9000) + '*';

    const esPerfilPendienteAuth = !usr || usr.id.startsWith('usr-');
    let resultado: Awaited<ReturnType<typeof enviarNotificacionCorreoNuevoUsuario>>;
    let usuarioParaModal: UsuarioSistema = usr || {
      id: empAsociado ? `usr-${empAsociado.id}` : 'usr-temp',
      nombre,
      email: emailLimpio,
      documento: empAsociado?.documento || '—',
      rol: 'empleado',
      cargoNombre: empAsociado?.laboral?.cargoNombre || 'Colaborador',
      empleadoId: empAsociado?.id,
      estado: 'activo',
      ultimoAcceso: '—',
      fechaCreacion: new Date().toISOString().split('T')[0],
      dobleFactorHabilitado: false,
      permisos: obtenerPermisosPorDefecto('empleado')
    };
    let claveMostrada = '';

    if (esPerfilPendienteAuth) {
      // Si el usuario nunca fue registrado en Firebase Auth (perfil usr-...), crear la cuenta con tempPass y migrar al UID real
      const resAuth = await registrarUsuarioEnAuth(emailLimpio, tempPass, nombre);
      if (resAuth.success && resAuth.uid) {
        const legacyId = usr?.id;
        const perfilMigrado: UsuarioSistema = {
          ...usuarioParaModal,
          id: resAuth.uid,
          email: emailLimpio,
          empleadoId: usuarioParaModal.empleadoId || empAsociado?.id,
          requiereCambioPassword: true
        };
        try {
          await guardarUsuarioFB(perfilMigrado);
          if (legacyId && legacyId !== resAuth.uid) {
            await eliminarUsuarioFB(legacyId).catch(() => {});
          }
          const actualizados = [
            perfilMigrado,
            ...usuarios.filter(u => u.id !== legacyId && (u.email || '').trim().toLowerCase() !== emailLimpio)
          ];
          setUsuarios(actualizados);
          onActualizarUsuarios?.(actualizados);
          usuarioParaModal = perfilMigrado;
        } catch (errSave: any) {
          console.warn('Error al migrar usuario a UID real:', errSave);
        }
        claveMostrada = tempPass;
        resultado = {
          success: true,
          uid: resAuth.uid,
          method: 'firebase_auth',
          esEnlaceRestablecimiento: false,
          message: `Cuenta activada en Firebase Auth para ${emailLimpio}. El usuario ya puede ingresar con la contraseña temporal asignada.`
        };
      } else if (resAuth.code === 'auth/email-already-in-use') {
        resultado = await enviarNotificacionCorreoNuevoUsuario(
          emailLimpio,
          nombre,
          usuarioParaModal.rol,
          '',
          { soloRestablecimiento: true }
        );
      } else {
        resultado = {
          success: false,
          method: 'error_auth',
          errorDetalle: resAuth.code || 'auth-error',
          message: resAuth.message || 'No fue posible activar la cuenta en Firebase Authentication.'
        };
      }
    } else {
      // Usuario ya tiene UID en Auth: enviar enlace oficial de restablecimiento de Firebase
      resultado = await enviarNotificacionCorreoNuevoUsuario(
        emailLimpio,
        nombre,
        usuarioParaModal.rol,
        '',
        { soloRestablecimiento: true }
      );
    }

    const nuevoLog: LogAuditoriaUsuario = {
      id: `log-${Date.now()}`,
      usuarioId: currentUser?.id || 'usr-admin-principal',
      usuarioNombre: currentUser?.nombre || 'Super Administrador',
      accion: `Gestión de credenciales / restablecimiento para ${emailLimpio} (${resultado.message})`,
      modulo: 'Seguridad / Usuarios',
      ip: '190.158.42.12',
      fechaHora: new Date().toLocaleString('es-CO'),
      tipo: 'SEGURIDAD'
    };
    setLogs(prev => [nuevoLog, ...prev]);

    setNotificacionModalData({
      usuario: usuarioParaModal,
      passwordTemporal: claveMostrada,
      asunto: claveMostrada
        ? `Credenciales de Acceso Activadas — B GROUP INGENIERIA S.A.S.`
        : `Restablecimiento de Contraseña — B GROUP INGENIERIA S.A.S.`,
      cuerpo: generarCartaBienvenida(usuarioParaModal, claveMostrada || undefined),
      fechaEnvio: new Date().toLocaleString('es-CO'),
      resultadoFirebase: resultado
    });

    mostrarNotificacion(
      resultado.success
        ? (claveMostrada
          ? `Cuenta activada con contraseña temporal para ${emailLimpio}.`
          : `Enlace de restablecimiento enviado a ${emailLimpio}.`)
        : `Revise el detalle del envío para ${emailLimpio}.`
    );
  };

  // Reenviar notificación de correo desde el modal
  const handleReenviarNotificacion = async () => {
    if (!notificacionModalData) return;
    setNotificacionReenviando(true);
    const res = await enviarNotificacionCorreoNuevoUsuario(
      notificacionModalData.usuario.email,
      notificacionModalData.usuario.nombre,
      notificacionModalData.usuario.rol,
      notificacionModalData.passwordTemporal,
      { soloRestablecimiento: !notificacionModalData.passwordTemporal }
    );
    setNotificacionModalData(prev => (prev ? { ...prev, resultadoFirebase: res } : prev));
    setNotificacionReenviando(false);
    mostrarNotificacion(res.message);
  };

  const handleCopiarCredenciales = () => {
    if (!notificacionModalData) return;
    navigator.clipboard.writeText(notificacionModalData.cuerpo);
    setCopiadoFeedback(true);
    setTimeout(() => setCopiadoFeedback(false), 3000);
  };

  // Abrir modal de confirmación de eliminación
  const handleSolicitarEliminarUsuario = (usuario: UsuarioSistema) => {
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    setUsuarioAEliminar(usuario);
  };

  // Confirmar y ejecutar eliminación permanente sin dialogs nativos
  const handleConfirmarEliminacionUsuario = async () => {
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    if (!usuarioAEliminar || eliminandoUsuario) return;
    const victima = usuarioAEliminar;
    const usuarioId = victima.id;
    const emailLower = (victima.email || '').trim().toLowerCase();

    setEliminandoUsuario(true);

    try {
      // 1. Guardar en lista de exclusión definitiva para evitar resurrección por mocks/empleados
      try {
        const raw = localStorage.getItem('bgroup_usuarios_eliminados');
        const arr: string[] = raw ? JSON.parse(raw) : [];
        if (!arr.includes(usuarioId)) arr.push(usuarioId);
        if (emailLower && !arr.includes(emailLower)) arr.push(emailLower);
        localStorage.setItem('bgroup_usuarios_eliminados', JSON.stringify(arr));
      } catch (errStorage) {
        console.warn('Error al guardar exclusión de usuario:', errStorage);
      }

      // 2. Eliminar en Firestore
      try {
        await eliminarUsuarioFB(usuarioId, victima.documento);
      } catch (err) {
        console.warn('Error al eliminar usuario en Firestore:', err);
      }

      // 3. Actualizar estado local y sincronizar con SyncContext
      const filtrados = usuarios.filter(u => u.id !== usuarioId && (u.email || '').trim().toLowerCase() !== emailLower);
      setUsuarios(filtrados);
      onActualizarUsuarios?.(filtrados);
      try {
        localStorage.setItem('bgroup_usuarios_cache', JSON.stringify(filtrados));
      } catch {}

      // 4. Registro de Auditoría
      const nuevoLog: LogAuditoriaUsuario = {
        id: `log-${Date.now()}`,
        usuarioId: currentUser?.id || 'usr-admin-principal',
        usuarioNombre: currentUser?.nombre || 'Super Administrador',
        accion: `Eliminación definitiva de la cuenta de usuario ${victima.nombre} (${victima.email}) - ID: ${usuarioId}`,
        modulo: 'Gestión de Usuarios',
        ip: '190.158.42.10',
        fechaHora: new Date().toLocaleString('es-CO'),
        tipo: 'SEGURIDAD'
      };
      setLogs(prev => [nuevoLog, ...prev]);

      mostrarNotificacion(`Usuario "${victima.nombre}" eliminado definitivamente.`);
      setUsuarioAEliminar(null);
    } catch (errorGeneral: any) {
      mostrarNotificacion(`Error al eliminar usuario: ${errorGeneral?.message || errorGeneral}`);
    } finally {
      setEliminandoUsuario(false);
    }
  };

  // Depuración y normalización de accesos y eliminación de duplicados
  const handleDepurarDuplicadosYAccesos = async () => {
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    if (depurandoAccesos) return;
    setDepurandoAccesos(true);
    try {
      // 1. Obtener todos los documentos directamente de Firestore
      const snap = await getDocs(collection(db, 'usuarios'));
      const todosDocs: UsuarioSistema[] = snap.docs.map(d => ({ id: d.id, ...d.data() } as UsuarioSistema));

      let eliminadosCount = 0;
      let normalizadosCount = 0;
      const correosVistos = new Map<string, string>();
      const docsAEliminar: string[] = [];

      for (const u of todosDocs) {
        const emailLower = (u.email || '').trim().toLowerCase();
        const nombreLower = (u.nombre || '').trim().toLowerCase();

        // Purgar duplicados redundantes por email
        if (emailLower) {
          if (correosVistos.has(emailLower)) {
            docsAEliminar.push(u.id);
            eliminadosCount++;
            continue;
          } else {
            correosVistos.set(emailLower, u.id);
          }
        }

        // Normalizar accesos y permisos modulares según rol institucional
        const rol = (u.rol as RolSistema) || 'empleado';
        const permisosRequeridos = obtenerPermisosPorDefecto(rol);

        const actualStr = (u.permisos || []).slice().sort().join(',');
        const nuevoStr = permisosRequeridos.slice().sort().join(',');

        if (actualStr !== nuevoStr) {
          const uActualizado = { ...u, permisos: permisosRequeridos };
          await guardarUsuarioFB(uActualizado);
          normalizadosCount++;
        }
      }

      // Ejecutar borrado físico en Firestore
      for (const uid of docsAEliminar) {
        try {
          await eliminarUsuarioFB(uid);
        } catch (errDel) {
          console.warn('Error eliminando doc redundante:', uid, errDel);
        }
      }

      // Actualizar estado en memoria
      const limpios = todosDocs.filter(u => !docsAEliminar.includes(u.id));
      setUsuarios(limpios);
      onActualizarUsuarios?.(limpios);

      const logAuditoria: LogAuditoriaUsuario = {
        id: `log-${Date.now()}`,
        usuarioId: currentUser?.id || 'usr-admin-principal',
        usuarioNombre: currentUser?.nombre || 'Super Administrador',
        accion: `Depuración y auditoría de accesos completada: ${eliminadosCount} cuentas redundantes/prueba eliminadas, ${normalizadosCount} perfiles de acceso normalizados.`,
        modulo: 'Gestión de Usuarios',
        ip: '190.158.42.10',
        fechaHora: new Date().toLocaleString('es-CO'),
        tipo: 'SEGURIDAD'
      };
      setLogs(prev => [logAuditoria, ...prev]);

      mostrarNotificacion(`Depuración completada: ${eliminadosCount} cuentas redundantes eliminadas, ${normalizadosCount} accesos normalizados.`);
    } catch (err: any) {
      console.warn('Error durante la depuración de accesos:', err);
      mostrarNotificacion(`Error en depuración: ${err?.message || err}`);
    } finally {
      setDepurandoAccesos(false);
    }
  };

  // Sincronizar permisos específicos de un usuario con los recomendados para su rol institucional
  const handleSincronizarPermisosUsuario = async (usuario: UsuarioSistema) => {
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    const permisosSugeridos = obtenerPermisosPorDefecto(usuario.rol);
    const usuarioActualizado: UsuarioSistema = { ...usuario, permisos: permisosSugeridos };

    const actualizados = usuarios.map(u => (u.id === usuario.id ? usuarioActualizado : u));
    setUsuarios(actualizados);
    onActualizarUsuarios?.(actualizados);

    try {
      await guardarUsuarioFB(usuarioActualizado);
    } catch (err) {
      console.warn('Error al guardar permisos sincronizados en Firestore:', err);
    }

    const nuevoLog: LogAuditoriaUsuario = {
      id: `log-${Date.now()}`,
      usuarioId: currentUser?.id || 'usr-admin',
      usuarioNombre: currentUser?.nombre || 'Administrador GH',
      accion: `Sincronización de permisos según rol (${usuario.rol}) para el usuario ${usuario.nombre}`,
      modulo: 'Gestión de Usuarios / RBAC',
      ip: '190.158.42.12',
      fechaHora: new Date().toLocaleString('es-CO'),
      tipo: 'MODIFICACION'
    };
    setLogs(prev => [nuevoLog, ...prev]);
    mostrarNotificacion(`Permisos de ${usuario.nombre} sincronizados con su rol (${usuario.rol}).`);
  };

  // Sincronizar permisos de TODOS los usuarios con la matriz oficial RBAC
  const handleSincronizarTodosLosPermisos = async () => {
    if (esSoloLectura) {
      mostrarNotificacion(MENSAJE_SOLO_LECTURA);
      return;
    }
    let modificados = 0;
    const actualizados = usuarios.map(u => {
      const sugeridos = obtenerPermisosPorDefecto(u.rol);
      const actualSorted = (u.permisos || []).slice().sort().join(',');
      const nuevoSorted = sugeridos.slice().sort().join(',');
      if (actualSorted !== nuevoSorted) {
        modificados++;
        const uNuevo = { ...u, permisos: sugeridos };
        guardarUsuarioFB(uNuevo).catch(() => {});
        return uNuevo;
      }
      return u;
    });

    if (modificados > 0) {
      setUsuarios(actualizados);
      onActualizarUsuarios?.(actualizados);
      const nuevoLog: LogAuditoriaUsuario = {
        id: `log-${Date.now()}`,
        usuarioId: currentUser?.id || 'usr-admin',
        usuarioNombre: currentUser?.nombre || 'Administrador GH',
        accion: `Sincronización masiva de permisos según matriz RBAC para ${modificados} usuarios`,
        modulo: 'Gestión de Usuarios / RBAC',
        ip: '190.158.42.12',
        fechaHora: new Date().toLocaleString('es-CO'),
        tipo: 'MODIFICACION'
      };
      setLogs(prev => [nuevoLog, ...prev]);
      mostrarNotificacion(`Se sincronizaron los permisos de ${modificados} usuario(s) según la matriz oficial.`);
    } else {
      mostrarNotificacion('Todos los usuarios ya tienen sus permisos perfectamente alineados con la matriz.');
    }
  };

  // Vincular con empleado existente en el formulario
  const handleSelectEmpleadoExistente = (empleadoId: string) => {
    const emp = empleados.find(e => e.id === empleadoId);
    if (emp) {
      setNuevoUsuario(prev => ({
        ...prev,
        empleadoId: emp.id,
        nombre: emp.nombre,
        documento: emp.documento,
        email: emp.email
      }));
    }
  };

  // Helper para nombre legible del rol
  const getRolBadge = (rol: RolSistema) => {
    switch (rol) {
      case 'superadmin':
        return (
          <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#18235C] text-white flex items-center gap-1.5 w-fit shadow-xs">
            <Key className="w-3 h-3 text-[#00FF00]" />
            Superadmin
          </span>
        );
      case 'admin_gh':
        return (
          <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#8FA7D6]/25 text-[#18235C] border border-[#8FA7D6] flex items-center gap-1.5 w-fit">
            <ShieldCheck className="w-3 h-3 text-[#18235C]" />
            Administrador GH
          </span>
        );
      case 'lider_area':
        return (
          <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#8FA7D6]/15 text-[#18235C] border border-[#8FA7D6]/70 flex items-center gap-1.5 w-fit">
            <Sliders className="w-3 h-3 text-[#18235C]" />
            Líder de Área / Evaluador
          </span>
        );
      case 'responsable_sst':
        return (
          <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1.5 w-fit">
            <Shield className="w-3 h-3 text-emerald-700" />
            Responsable SG-SST
          </span>
        );
      case 'asesor_externo':
        return (
          <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-300 flex items-center gap-1.5 w-fit">
            <Eye className="w-3 h-3 text-sky-700" />
            Asesor Externo (Solo Lectura)
          </span>
        );
      case 'empleado':
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-white text-[#282829] border border-[#8FA7D6] flex items-center gap-1.5 w-fit">
            <User className="w-3 h-3 text-[#18235C]" />
            Colaborador / Empleado
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Notificación flotante */}
      {notificacion && (
        <div className="fixed top-4 right-4 z-50 bg-[#18235C] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-xl border border-[#8FA7D6] flex items-center gap-2 animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-[#00FF00]" />
          <span>{notificacion}</span>
        </div>
      )}

      {/* Header Principal */}
      <div className="bg-[#FFFFFF] rounded-2xl border border-[#8FA7D6] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#18235C]/10 text-[#18235C] border border-[#18235C]/20 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#18235C]" />
                Seguridad & Control de Accesos
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#8FA7D6]/20 text-[#18235C] border border-[#8FA7D6]">
                RBAC Granular & Auditoría
              </span>
            </div>
            <h1 className="text-2xl font-black text-[#18235C] tracking-tight">
              Gestión de Usuarios y Perfiles del Sistema
            </h1>
            <p className="text-xs sm:text-sm text-[#282829] mt-1 max-w-2xl">
              Administración centralizada de cuentas de usuario, asignación de roles corporativos, configuración de permisos modulares y registro de auditoría de actividad en cumplimiento de la Ley 1581 de Protección de Datos.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
            {esSoloLectura ? (
              <span className="px-3.5 py-2 text-xs font-bold rounded-lg bg-sky-50 text-sky-800 border border-sky-300 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-sky-700" />
                Modo Consulta (Solo Lectura)
              </span>
            ) : (
              <>
                <button
                  onClick={handleDepurarDuplicadosYAccesos}
                  disabled={depurandoAccesos}
                  className={`px-3 py-2 text-xs font-bold rounded-lg flex items-center gap-1.5 transition-colors shadow-2xs border ${
                    depurandoAccesos
                      ? 'bg-slate-100 text-slate-400 border-slate-300 cursor-not-allowed'
                      : 'bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-300 hover:border-emerald-400'
                  }`}
                  title="Auditar y depurar cuentas duplicadas y normalizar matriz de accesos en Firestore"
                >
                  <ShieldCheck className={`w-3.5 h-3.5 text-emerald-600 ${depurandoAccesos ? 'animate-spin' : ''}`} />
                  <span>{depurandoAccesos ? 'Depurando Accesos...' : 'Depurar Accesos y Duplicados'}</span>
                </button>
                <button
                  onClick={() => {
                    setErrorFormulario(null);
                    setModalCrearOpen(true);
                  }}
                  className="px-4 py-2 text-xs font-bold bg-[#18235C] hover:bg-[#101740] text-white rounded-lg flex items-center gap-1.5 transition-colors shadow-sm"
                >
                  <UserPlus className="w-4 h-4 text-[#00FF00]" />
                  <span>Nuevo Usuario</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Métricas clave */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-6 pt-5 border-t border-[#8FA7D6]/40">
          <div className="p-4 bg-[#FFFFFF] rounded-xl border border-[#8FA7D6] shadow-2xs">
            <div className="text-[11px] font-bold text-[#282829] uppercase tracking-wider mb-1 flex items-center justify-between">
              Total Cuentas
              <Users className="w-3.5 h-3.5 text-[#18235C]" />
            </div>
            <div className="text-2xl font-black text-[#18235C]">{metrics.total}</div>
            <div className="text-[10px] text-[#282829]/70 mt-0.5">Usuarios en plataforma</div>
          </div>

          <div className="p-4 bg-[#FFFFFF] rounded-xl border border-[#8FA7D6] shadow-2xs">
            <div className="text-[11px] font-bold text-[#282829] uppercase tracking-wider mb-1 flex items-center justify-between">
              Usuarios Activos
              <UserCheck className="w-3.5 h-3.5 text-[#18235C]" />
            </div>
            <div className="text-2xl font-black text-[#18235C] flex items-center gap-1.5">
              <span>{metrics.activos}</span>
              <span className="w-2 h-2 rounded-full bg-[#00FF00] shadow-xs"></span>
            </div>
            <div className="text-[10px] text-[#282829]/70 mt-0.5">Con credenciales válidas</div>
          </div>

          <div className="p-4 bg-[#FFFFFF] rounded-xl border border-[#8FA7D6] shadow-2xs">
            <div className="text-[11px] font-bold text-[#282829] uppercase tracking-wider mb-1 flex items-center justify-between">
              Administradores
              <Key className="w-3.5 h-3.5 text-[#18235C]" />
            </div>
            <div className="text-2xl font-black text-[#18235C]">{metrics.adminCount}</div>
            <div className="text-[10px] text-[#282829]/70 mt-0.5">Superadmin y Gestión Humana</div>
          </div>

          <div className="p-4 bg-[#FFFFFF] rounded-xl border border-[#8FA7D6] shadow-2xs">
            <div className="text-[11px] font-bold text-[#282829] uppercase tracking-wider mb-1 flex items-center justify-between">
              2FA Habilitado
              <Lock className="w-3.5 h-3.5 text-[#18235C]" />
            </div>
            <div className="text-2xl font-black text-[#18235C]">{metrics.con2FA}</div>
            <div className="text-[10px] text-[#282829]/70 mt-0.5">Doble factor de autenticación</div>
          </div>
        </div>

        {/* Pestañas de Navegación Interna */}
        <div className="flex border-b border-[#8FA7D6]/40 mt-6 gap-6 text-xs font-bold">
          <button
            onClick={() => setActiveTab('usuarios')}
            className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 ${
              activeTab === 'usuarios'
                ? 'border-[#18235C] text-[#18235C]'
                : 'border-transparent text-[#282829]/70 hover:text-[#18235C]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Directorio de Usuarios ({filteredUsuarios.length})
          </button>
          <button
            onClick={() => setActiveTab('rolesMatriz')}
            className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 ${
              activeTab === 'rolesMatriz'
                ? 'border-[#18235C] text-[#18235C]'
                : 'border-transparent text-[#282829]/70 hover:text-[#18235C]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            Matriz de Roles y Permisos Modulares
          </button>
          <button
            onClick={() => setActiveTab('auditoria')}
            className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 ${
              activeTab === 'auditoria'
                ? 'border-[#18235C] text-[#18235C]'
                : 'border-transparent text-[#282829]/70 hover:text-[#18235C]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Auditoría de Accesos & Eventos ({logs.length})
          </button>
        </div>
      </div>

      {/* TAB 1: DIRECTORIO DE USUARIOS */}
      {activeTab === 'usuarios' && (
        <div className="space-y-4">
          {/* Controles de búsqueda y filtros */}
          <div className="bg-[#FFFFFF] p-4 rounded-xl border border-[#8FA7D6] flex flex-col md:flex-row gap-3 items-center justify-between shadow-xs">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-[#8FA7D6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por nombre, correo, cédula o cargo..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg text-[#282829] placeholder:text-[#282829]/50 focus:outline-none focus:ring-1 focus:ring-[#18235C]"
              />
            </div>

            <div className="flex items-center gap-2.5 w-full md:w-auto flex-wrap">
              <div className="flex items-center gap-1.5 text-xs text-[#282829]">
                <Filter className="w-3.5 h-3.5 text-[#18235C]" />
                <span className="text-[11px] font-bold">Rol:</span>
                <select
                  value={filterRol}
                  onChange={e => setFilterRol(e.target.value)}
                  className="bg-[#FFFFFF] border border-[#8FA7D6] rounded-md px-2 py-1 text-xs text-[#282829] font-medium focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                >
                  <option value="TODOS">Todos los roles</option>
                  <option value="superadmin">Superadministrador</option>
                  <option value="admin_gh">Administrador GH</option>
                  <option value="lider_area">Líder de Área</option>
                  <option value="responsable_sst">Responsable SST</option>
                  <option value="asesor_externo">Asesor Externo (Solo Lectura)</option>
                  <option value="empleado">Colaborador / Empleado</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-[#282829]">
                <span className="text-[11px] font-bold">Estado:</span>
                <select
                  value={filterEstado}
                  onChange={e => setFilterEstado(e.target.value)}
                  className="bg-[#FFFFFF] border border-[#8FA7D6] rounded-md px-2 py-1 text-xs text-[#282829] font-medium focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                >
                  <option value="TODOS">Todos los estados</option>
                  <option value="activo">Activo</option>
                  <option value="inactivo">Inactivo</option>
                  <option value="bloqueado">Bloqueado</option>
                </select>
              </div>
            </div>
          </div>

          {/* Tabla de usuarios */}
          <div className="bg-[#FFFFFF] rounded-2xl border border-[#8FA7D6] overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#18235C] text-white font-bold uppercase tracking-wider text-[11px]">
                    <th className="p-3.5">Usuario & Datos</th>
                    <th className="p-3.5">Cargo / Función</th>
                    <th className="p-3.5">Rol en Plataforma</th>
                    <th className="p-3.5">Permisos Módulos</th>
                    <th className="p-3.5">Seguridad 2FA</th>
                    <th className="p-3.5">Último Acceso</th>
                    <th className="p-3.5">Estado</th>
                    <th className="p-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#8FA7D6]/30">
                  {filteredUsuarios.map(u => (
                    <tr key={u.id} className="hover:bg-[#8FA7D6]/10 transition-colors">
                      <td className="p-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-[#18235C] text-[#00FF00] font-bold flex items-center justify-center text-xs shadow-xs">
                            {u.nombre.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-[#18235C] flex items-center gap-1.5 flex-wrap">
                              <span>{u.nombre}</span>
                              {u.id.startsWith('usr-') ? (
                                <span
                                  className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-100 text-amber-800 border border-amber-300"
                                  title="Perfil local o pendiente de activar en Firebase Authentication. Use el botón de restablecer clave para activarlo."
                                >
                                  Pendiente Auth
                                </span>
                              ) : (
                                <span
                                  className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  title="Cuenta vinculada a Firebase Authentication"
                                >
                                  Auth Activo
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#282829] flex items-center gap-1">
                              <Mail className="w-3 h-3 text-[#8FA7D6]" />
                              {u.email}
                            </div>
                            <div className="text-[10px] text-[#282829]/70">CC: {u.documento}</div>
                          </div>
                        </div>
                      </td>

                      <td className="p-3.5 text-[#282829]">
                        <span className="font-semibold text-xs">{u.cargoNombre || '—'}</span>
                      </td>

                      <td className="p-3.5">
                        {getRolBadge(u.rol)}
                      </td>

                      <td className="p-3.5">
                        <div className="flex items-center gap-1 flex-wrap max-w-xs">
                          {(u.permisos || []).includes(PERMISO_GESTION_INVENTARIO_EPP) && (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] bg-emerald-50 border border-emerald-300 px-1.5 py-0.5 rounded text-emerald-900 font-bold"
                              title="Usuario designado para gestionar entradas y salidas del inventario de EPPs"
                            >
                              <HardHat className="w-2.5 h-2.5 text-emerald-700" />
                              Inventario EPP
                            </span>
                          )}
                          {(u.permisos || []).includes(PERMISO_GESTION_ENTREGA_EPP) && (
                            <span
                              className="inline-flex items-center gap-1 text-[10px] bg-amber-50 border border-amber-300 px-1.5 py-0.5 rounded text-amber-900 font-bold"
                              title="Usuario autorizado para realizar gestiones operativas y entrega de EPPs"
                            >
                              <HardHat className="w-2.5 h-2.5 text-amber-700" />
                              Entrega EPP
                            </span>
                          )}
                          {(u.permisos || [])
                            .filter(p => p !== PERMISO_GESTION_ENTREGA_EPP && p !== PERMISO_GESTION_INVENTARIO_EPP)
                            .slice(0, 4)
                            .map(p => (
                              <span key={p} className="text-[10px] bg-white border border-[#8FA7D6] px-1.5 py-0.5 rounded text-[#282829] font-medium">
                                {p}
                              </span>
                            ))}
                          {(u.permisos || []).filter(p => p !== PERMISO_GESTION_ENTREGA_EPP && p !== PERMISO_GESTION_INVENTARIO_EPP).length > 4 && (
                            <span className="text-[10px] bg-[#18235C] text-white px-1.5 py-0.5 rounded font-bold">
                              +{(u.permisos || []).filter(p => p !== PERMISO_GESTION_ENTREGA_EPP && p !== PERMISO_GESTION_INVENTARIO_EPP).length - 4} más
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3.5">
                        {u.dobleFactorHabilitado ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300">
                            <ShieldCheck className="w-3 h-3 text-[#00FF00]" />
                            Activo
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#282829]/60">
                            No configurado
                          </span>
                        )}
                      </td>

                      <td className="p-3.5 text-[#282829] text-[11px] font-medium">
                        {u.ultimoAcceso}
                      </td>

                      <td className="p-3.5">
                        {u.estado === 'activo' ? (
                          <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1 w-fit">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#00FF00]"></span>
                            Activo
                          </span>
                        ) : u.estado === 'inactivo' ? (
                          <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-amber-50 text-amber-800 border border-amber-300">
                            Inactivo
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-[11px] font-bold rounded bg-rose-50 text-rose-800 border border-rose-300">
                            Bloqueado
                          </span>
                        )}
                      </td>

                      <td className="p-3.5 text-right">
                        {esSoloLectura ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                            <Lock className="w-3 h-3" />
                            Solo lectura
                          </span>
                        ) : (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                const rolNormalizado = (u.rol as RolSistema) || 'empleado';
                                const permisosNormalizados = (Array.isArray(u.permisos) && u.permisos.length > 0)
                                  ? u.permisos
                                  : obtenerPermisosPorDefecto(rolNormalizado);
                                setUsuarioEditando({
                                  ...u,
                                  rol: rolNormalizado,
                                  permisos: permisosNormalizados
                                });
                                setModalEditarOpen(true);
                              }}
                              className="p-1.5 text-[#18235C] hover:bg-[#8FA7D6]/20 rounded-md border border-transparent hover:border-[#8FA7D6] transition-colors"
                              title="Editar usuario y permisos"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => handleResetPassword(u.nombre, u.email)}
                              className="p-1.5 text-blue-700 hover:bg-blue-50 rounded-md border border-transparent hover:border-blue-300 transition-colors"
                              title="Ver y despachar notificación formal de credenciales al correo"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => handleResetPassword(u.nombre, u.email)}
                              className="p-1.5 text-[#18235C] hover:bg-[#8FA7D6]/20 rounded-md border border-transparent hover:border-[#8FA7D6] transition-colors"
                              title="Restablecer clave temporal"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => handleToggleEstado(u.id)}
                              className={`p-1.5 rounded-md border border-transparent hover:border-[#8FA7D6] transition-colors ${
                                u.estado === 'activo'
                                  ? 'text-amber-700 hover:bg-amber-50'
                                  : 'text-emerald-700 hover:bg-emerald-50'
                              }`}
                              title={u.estado === 'activo' ? 'Inactivar acceso' : 'Reactivar acceso'}
                            >
                              {u.estado === 'activo' ? (
                                <XCircle className="w-3.5 h-3.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <button
                              onClick={() => handleSolicitarEliminarUsuario(u)}
                              className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-md border border-transparent hover:border-rose-300 transition-colors cursor-pointer"
                              title="Eliminar usuario permanentemente"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: MATRIZ DE ROLES Y PERMISOS */}
      {activeTab === 'rolesMatriz' && (
        <div className="space-y-4">
          <div className="bg-[#FFFFFF] p-5 rounded-2xl border border-[#8FA7D6] shadow-sm">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="text-base font-black text-[#18235C]">
                  Matriz Oficial de Control de Acceso Basado en Roles (RBAC)
                </h3>
                <p className="text-xs text-[#282829] mt-0.5">
                  Visualice y audite la distribución oficial de privilegios por módulo para garantizar la segregación de funciones, la reserva salarial y el principio de menor privilegio.
                </p>
              </div>
              {!esSoloLectura && (
                <button
                  type="button"
                  onClick={handleSincronizarTodosLosPermisos}
                  className="px-3.5 py-2 bg-[#18235C] text-white hover:bg-[#101740] rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-2 shrink-0 cursor-pointer"
                  title="Alinear los permisos de todos los usuarios registrados según su rol oficial"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#00FF00]" />
                  <span>Sincronizar Permisos de Todos los Usuarios</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#8FA7D6] shadow-2xs">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-[#18235C] text-white text-[11px] font-bold">
                    <th className="p-3">Módulo del Sistema</th>
                    <th className="p-3">Categoría</th>
                    <th className="p-3 text-center">Superadmin</th>
                    <th className="p-3 text-center">Admin GH</th>
                    <th className="p-3 text-center">Líder Área</th>
                    <th className="p-3 text-center">Responsable SST</th>
                    <th className="p-3 text-center">Asesor Externo (Lectura)</th>
                    <th className="p-3 text-center">Empleado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#8FA7D6]/30">
                  {MODULOS_SISTEMA.map(m => (
                    <tr key={m.id} className="hover:bg-[#8FA7D6]/10">
                      <td className="p-3">
                        <div className="font-bold text-[#18235C]">{m.nombre}</div>
                        <div className="text-[10px] text-[#282829]/80">{m.descripcion}</div>
                      </td>

                      <td className="p-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#8FA7D6]/20 text-[#18235C] border border-[#8FA7D6]/40">
                          {m.categoria}
                        </span>
                      </td>

                      {/* Superadmin */}
                      <td className="p-3 text-center">
                        {PERMISOS_POR_DEFECTO_POR_ROL.superadmin.includes(m.id) ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-800" title="Acceso Total">
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-50 text-rose-400">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>

                      {/* Admin GH */}
                      <td className="p-3 text-center">
                        {PERMISOS_POR_DEFECTO_POR_ROL.admin_gh.includes(m.id) ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-800" title="Gestión Total GH">
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-50 text-rose-400">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>

                      {/* Líder de Área */}
                      <td className="p-3 text-center">
                        {PERMISOS_POR_DEFECTO_POR_ROL.lider_area.includes(m.id) ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-100 text-blue-800" title="Gestión de Equipo">
                            <Check className="w-3.5 h-3.5 text-blue-700" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-50 text-rose-400">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>

                      {/* Responsable SST */}
                      <td className="p-3 text-center">
                        {PERMISOS_POR_DEFECTO_POR_ROL.responsable_sst.includes(m.id) ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 text-amber-800" title="Gestión SG-SST">
                            <Check className="w-3.5 h-3.5 text-amber-700" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-50 text-rose-400">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>

                      {/* Asesor Externo (Solo Lectura) */}
                      <td className="p-3 text-center">
                        {PERMISOS_POR_DEFECTO_POR_ROL.asesor_externo.includes(m.id) ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-sky-100 text-sky-800" title="Consulta Total (Solo Lectura)">
                            <Eye className="w-3.5 h-3.5 text-sky-700" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-50 text-rose-400">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>

                      {/* Empleado */}
                      <td className="p-3 text-center">
                        {PERMISOS_POR_DEFECTO_POR_ROL.empleado.includes(m.id) ? (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#8FA7D6]/20 text-[#18235C]" title="Autoservicio del Colaborador">
                            <Check className="w-3.5 h-3.5 text-[#18235C]" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-50 text-rose-400">
                            <X className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 p-3 bg-[#FFFFFF] rounded-xl border border-[#8FA7D6] text-[11px] text-[#282829] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#18235C] shrink-0" />
              <span>
                <strong>Principio de Privilegio Mínimo:</strong> El módulo de Nómina y Prestaciones está restringido exclusivamente a los roles Superadministrador y Administrador GH para proteger la privacidad salarial según la Ley 1581 de 2012.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AUDITORÍA DE ACCESOS Y EVENTOS */}
      {activeTab === 'auditoria' && (
        <div className="space-y-4">
          <div className="bg-[#FFFFFF] p-5 rounded-2xl border border-[#8FA7D6] shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-black text-[#18235C]">
                  Registro de Auditoría y Trazabilidad de Seguridad
                </h3>
                <p className="text-xs text-[#282829] mt-0.5">
                  Trazabilidad inmutable de eventos sensibles: inicios de sesión, votos emitidos, modificaciones de nómina y cambios de privilegios.
                </p>
              </div>

              <span className="px-3 py-1 rounded-full bg-[#8FA7D6]/20 text-[11px] font-bold text-[#18235C] border border-[#8FA7D6]">
                {logs.length} Eventos registrados
              </span>
            </div>

            <div className="divide-y divide-[#8FA7D6]/30">
              {logs.map(log => (
                <div key={log.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          log.tipo === 'SEGURIDAD'
                            ? 'bg-rose-50 text-rose-700 border border-rose-300'
                            : log.tipo === 'MODIFICACION'
                            ? 'bg-amber-50 text-amber-800 border border-amber-300'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                        }`}
                      >
                        {log.tipo}
                      </span>
                      <span className="font-bold text-[#18235C]">{log.accion}</span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-[#282829]">
                      <span className="flex items-center gap-1 font-medium">
                        <User className="w-3 h-3 text-[#18235C]" />
                        {log.usuarioNombre}
                      </span>
                      <span>•</span>
                      <span>Módulo: <strong className="text-[#18235C]">{log.modulo}</strong></span>
                      <span>•</span>
                      <span className="text-[#282829]/70">IP: {log.ip}</span>
                    </div>
                  </div>

                  <div className="text-[11px] text-[#282829]/70 shrink-0 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#8FA7D6]" />
                    {log.fechaHora}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}



      {/* MODAL CREAR NUEVO USUARIO */}
      {modalCrearOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18235C]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-[#FFFFFF] rounded-2xl border border-[#8FA7D6] max-w-lg w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            {/* Header del modal */}
            <div className="bg-[#18235C] px-6 py-4 flex items-center justify-between border-b border-[#101740]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#8FA7D6] text-[#18235C] flex items-center justify-center font-bold">
                  <UserPlus className="w-4 h-4 text-[#18235C]" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">Crear Nuevo Usuario</h3>
                  <p className="text-[11px] text-[#8FA7D6]">Asignación de credenciales y permisos corporativos</p>
                </div>
              </div>
              <button
                onClick={() => setModalCrearOpen(false)}
                className="p-1 rounded-lg text-[#8FA7D6] hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGuardarNuevo} className="p-6 space-y-4 text-xs overflow-y-auto flex-1 bg-[#FFFFFF]">
              {/* Alerta de validación o prevención de duplicidad */}
              {errorFormulario && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl flex items-start gap-2 shadow-2xs">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed font-semibold">
                    {errorFormulario}
                  </div>
                </div>
              )}

              {/* Opción rápida: vincular con colaborador existente */}
              {empleados.length > 0 && (
                <div className="p-3 bg-white rounded-xl border border-[#8FA7D6]">
                  <label className="block text-[11px] font-bold text-[#18235C] mb-1">
                    Vincular con Colaborador del Censo (Opcional):
                  </label>
                  <select
                    disabled={guardandoUsuario}
                    onChange={e => handleSelectEmpleadoExistente(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-xs text-[#282829] font-medium focus:ring-1 focus:ring-[#18235C]"
                  >
                    <option value="">-- Seleccionar colaborador existente --</option>
                    {empleados.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nombre} — Cód/CC: {emp.documento || emp.codigo}
                      </option>
                    ))}
                  </select>

                  {/* Advertencia si el colaborador seleccionado ya tiene cuenta */}
                  {Boolean(
                    nuevoUsuario.email &&
                    usuarios.some(u => (u.email || '').trim().toLowerCase() === (nuevoUsuario.email || '').trim().toLowerCase())
                  ) && (
                    <div className="mt-2 p-2 bg-amber-50 border border-amber-300 text-amber-800 rounded-lg text-[11px] flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>Este colaborador ya cuenta con una credencial registrada. Edite el usuario existente desde la tabla para evitar duplicados.</span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">
                    Nombre Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={nuevoUsuario.nombre || ''}
                    onChange={e => setNuevoUsuario({ ...nuevoUsuario, nombre: e.target.value })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-[#282829] focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                    placeholder="Ej. Andrés Morales"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">
                    Cédula / Documento *
                  </label>
                  <input
                    type="text"
                    required
                    value={nuevoUsuario.documento || ''}
                    onChange={e => setNuevoUsuario({ ...nuevoUsuario, documento: e.target.value })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-[#282829] focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                    placeholder="Ej. 1.020.345.678"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">
                    Correo Electrónico Institucional *
                  </label>
                  <input
                    type="email"
                    required
                    value={nuevoUsuario.email || ''}
                    onChange={e => setNuevoUsuario({ ...nuevoUsuario, email: e.target.value })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-[#282829] focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                    placeholder="usuario@empresa.com"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">
                    Cargo / Posición
                  </label>
                  <input
                    type="text"
                    value={nuevoUsuario.cargoNombre || ''}
                    onChange={e => setNuevoUsuario({ ...nuevoUsuario, cargoNombre: e.target.value })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-[#282829] focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                    placeholder="Ej. Técnico de Redes"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">
                    Rol en la Plataforma *
                  </label>
                  <select
                    value={nuevoUsuario.rol || 'empleado'}
                    onChange={e => {
                      const rol = e.target.value as RolSistema;
                      const perms = obtenerPermisosPorDefecto(rol);
                      setNuevoUsuario(prev => ({ ...prev, rol, permisos: perms }));
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-xs text-[#282829] font-medium"
                  >
                    <option value="empleado">Colaborador / Empleado</option>
                    <option value="lider_area">Líder de Área / Evaluador</option>
                    <option value="responsable_sst">Responsable SG-SST</option>
                    <option value="asesor_externo">Asesor Externo (Solo Lectura)</option>
                    <option value="admin_gh">Administrador de Gestión Humana</option>
                    <option value="superadmin">Superadministrador</option>
                  </select>
                  {(nuevoUsuario.rol || 'empleado') === 'empleado' && (
                    <p className="text-[10px] text-emerald-700 font-semibold mt-1">
                      Los colaboradores ingresan al portal con su número de cédula como usuario.
                    </p>
                  )}
                </div>



                <div>
                  <label className="block font-bold text-[#18235C] mb-1">
                    Estado Inicial
                  </label>
                  <select
                    value={nuevoUsuario.estado || 'activo'}
                    onChange={e => setNuevoUsuario({ ...nuevoUsuario, estado: e.target.value as any })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-xs text-[#282829] font-medium"
                  >
                    <option value="activo">Activo</option>
                    <option value="inactivo">Inactivo</option>
                    <option value="bloqueado">Bloqueado</option>
                  </select>
                </div>
              </div>

              {/* Selección modular de permisos */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2">
                  <label className="block font-bold text-[#18235C]">
                    Permisos de Acceso a Módulos ({(nuevoUsuario.permisos || []).length} de {MODULOS_SISTEMA.length} asignados):
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const rolActual = (nuevoUsuario.rol as RolSistema) || 'empleado';
                        const permsRol = obtenerPermisosPorDefecto(rolActual);
                        setNuevoUsuario(prev => ({ ...prev, permisos: permsRol }));
                      }}
                      className="text-[10px] font-bold text-[#18235C] bg-[#8FA7D6]/20 hover:bg-[#8FA7D6]/40 px-2 py-0.5 rounded border border-[#8FA7D6]/50 transition-colors"
                      title="Restablece los permisos según la matriz oficial para este rol"
                    >
                      Matriz recomendada ({(nuevoUsuario.rol as string) || 'empleado'})
                    </button>
                    <button
                      type="button"
                      onClick={() => setNuevoUsuario(prev => ({ ...prev, permisos: MODULOS_SISTEMA.map(m => m.id) }))}
                      className="text-[10px] text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-200"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setNuevoUsuario(prev => ({ ...prev, permisos: ['dashboard'] }))}
                      className="text-[10px] text-rose-700 bg-rose-50 hover:bg-rose-100 px-1.5 py-0.5 rounded border border-rose-200"
                    >
                      Solo Dashboard
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 bg-[#FFFFFF] p-3 rounded-xl border border-[#8FA7D6] max-h-40 overflow-y-auto">
                  {MODULOS_SISTEMA.map(m => {
                    const checked = (nuevoUsuario.permisos || []).includes(m.id);
                    return (
                      <label key={m.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const actual = nuevoUsuario.permisos || [];
                            const updated = checked
                              ? actual.filter(p => p !== m.id)
                              : [...actual, m.id];
                            setNuevoUsuario({ ...nuevoUsuario, permisos: updated });
                          }}
                          className="rounded text-[#18235C] focus:ring-0"
                        />
                        <span className={checked ? 'text-[#18235C] font-bold' : 'text-[#282829]/70'}>
                          {m.nombre}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Permisos operativos delegables de EPPs (exclusivo de administradores) */}
              {puedeDesignarEpp && nuevoUsuario.rol !== 'asesor_externo' && (
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50/70 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(nuevoUsuario.permisos || []).includes(PERMISO_GESTION_INVENTARIO_EPP)}
                      onChange={e => {
                        const actual = nuevoUsuario.permisos || [];
                        const updated = e.target.checked
                          ? normalizarPermisosConEpp([...actual, PERMISO_GESTION_INVENTARIO_EPP])
                          : actual.filter(p => p !== PERMISO_GESTION_INVENTARIO_EPP);
                        setNuevoUsuario({ ...nuevoUsuario, permisos: updated });
                      }}
                      className="rounded text-emerald-700 focus:ring-0 mt-0.5"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5 font-bold text-[#18235C] text-xs">
                        <HardHat className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Gestión de Inventario EPP (Entradas y Salidas)</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-emerald-300 text-emerald-800">
                          Solo Admin asigna
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900/80 mt-0.5 leading-snug">
                        Autoriza a registrar ingresos, entradas y salidas de unidades en el almacén de EPPs, sin acceso a nómina ni expedientes privados.
                      </p>
                    </div>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer pt-2 border-t border-amber-200/70">
                    <input
                      type="checkbox"
                      checked={(nuevoUsuario.permisos || []).includes(PERMISO_GESTION_ENTREGA_EPP)}
                      onChange={e => {
                        const actual = nuevoUsuario.permisos || [];
                        const updated = e.target.checked
                          ? normalizarPermisosConEpp([...actual, PERMISO_GESTION_ENTREGA_EPP])
                          : actual.filter(p => p !== PERMISO_GESTION_ENTREGA_EPP);
                        setNuevoUsuario({ ...nuevoUsuario, permisos: updated });
                      }}
                      className="rounded text-[#18235C] focus:ring-0 mt-0.5"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5 font-bold text-[#18235C] text-xs">
                        <HardHat className="w-3.5 h-3.5 text-amber-700" />
                        <span>Gestor Operativo de Entrega de EPPs</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-amber-300 text-amber-800">
                          Delegable
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900/80 mt-0.5 leading-snug">
                        Autoriza a gestionar inventario, consultar solicitudes de cualquier colaborador, confirmar entregas oficiales y emitir actas de EPP, sin darle acceso a nómina ni expedientes privados.
                      </p>
                    </div>
                  </label>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="2fa_check"
                  checked={Boolean(nuevoUsuario.dobleFactorHabilitado)}
                  onChange={e => setNuevoUsuario({ ...nuevoUsuario, dobleFactorHabilitado: e.target.checked })}
                  className="rounded text-[#18235C]"
                />
                <label htmlFor="2fa_check" className="text-[11px] text-[#282829] cursor-pointer font-medium">
                  Exigir autenticación de doble factor (2FA vía correo o app autenticadora)
                </label>
              </div>

              {/* SECCIÓN DE CREDENCIALES & NOTIFICACIÓN POR CORREO */}
              <div className="p-3.5 bg-[#F8FAFC] rounded-xl border border-[#8FA7D6] space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Key className="w-4 h-4 text-[#18235C]" />
                    <span className="text-xs font-bold text-[#18235C]">
                      Credenciales & Notificación por Correo
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleGenerarClaveAleatoria}
                    className="text-[11px] font-bold text-[#18235C] hover:underline flex items-center gap-1"
                  >
                    Generar clave aleatoria
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#18235C] mb-1">
                    Contraseña Provisoria de Acceso:
                  </label>
                  <input
                    type="text"
                    required
                    value={passwordTemporal}
                    onChange={e => setPasswordTemporal(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-xs text-[#282829] font-mono focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                    placeholder="Ej. Clave segura temporal (mín. 8 caracteres)"
                  />
                  <p className="text-[10px] text-[#282829]/70 mt-1">
                    Esta clave será provisoria; el colaborador deberá actualizarla obligatoriamente al primer inicio de sesión.
                  </p>
                </div>

                <div className="flex items-start gap-2 pt-1 border-t border-[#8FA7D6]/30">
                  <input
                    type="checkbox"
                    id="enviar_notificacion_check"
                    checked={enviarNotificacionEmail}
                    onChange={e => setEnviarNotificacionEmail(e.target.checked)}
                    className="rounded text-[#18235C] mt-0.5"
                  />
                  <div>
                    <label
                      htmlFor="enviar_notificacion_check"
                      className="text-xs font-bold text-[#18235C] cursor-pointer flex items-center gap-1.5"
                    >
                      <Mail className="w-3.5 h-3.5 text-blue-600" />
                      Enviar notificación automática de bienvenida y credenciales al correo creado
                    </label>
                    <p className="text-[10px] text-[#282829]/70 mt-0.5">
                      Despacha un correo formal a{' '}
                      <strong className="text-[#18235C]">
                        {nuevoUsuario.email?.trim() || '(correo que indique)'}
                      </strong>{' '}
                      con el enlace del sistema, usuario, clave temporal y directrices del CST Art. 58.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#8FA7D6]/30">
                <button
                  type="button"
                  disabled={guardandoUsuario}
                  onClick={() => setModalCrearOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#8FA7D6] text-[#18235C] font-bold hover:bg-[#8FA7D6]/15 transition-colors disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoUsuario}
                  className={`px-4 py-1.5 rounded-lg text-white font-bold shadow-sm transition-colors flex items-center gap-1.5 ${
                    guardandoUsuario
                      ? 'bg-slate-400 cursor-not-allowed opacity-80'
                      : 'bg-[#18235C] hover:bg-[#101740]'
                  }`}
                >
                  {guardandoUsuario ? (
                    <>
                      <RotateCcw className="w-4 h-4 text-[#00FF00] animate-spin" />
                      <span>Validando y Creando...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 text-[#00FF00]" />
                      <span>Crear Usuario & Despachar</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR USUARIO Y PERMISOS */}
      {modalEditarOpen && usuarioEditando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#18235C]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-[#FFFFFF] rounded-2xl border border-[#8FA7D6] max-w-lg w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            {/* Header del modal */}
            <div className="bg-[#18235C] px-6 py-4 flex items-center justify-between border-b border-[#101740]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#8FA7D6] text-[#18235C] flex items-center justify-center font-bold">
                  <Edit2 className="w-4 h-4 text-[#18235C]" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">
                    Editar Usuario: {usuarioEditando.nombre}
                  </h3>
                  <p className="text-[11px] text-[#8FA7D6]">Modificación de rol, estado y permisos de acceso</p>
                </div>
              </div>
              <button
                onClick={() => setModalEditarOpen(false)}
                className="p-1 rounded-lg text-[#8FA7D6] hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGuardarEdicion} className="p-6 space-y-4 text-xs overflow-y-auto flex-1 bg-[#FFFFFF]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Nombre Completo</label>
                  <input
                    type="text"
                    value={usuarioEditando.nombre}
                    onChange={e => setUsuarioEditando({ ...usuarioEditando, nombre: e.target.value })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-[#282829]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Cédula / Documento</label>
                  <input
                    type="text"
                    value={usuarioEditando.documento || ''}
                    onChange={e => setUsuarioEditando({ ...usuarioEditando, documento: e.target.value })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-[#282829]"
                    placeholder="Ej. 1020345678"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Correo Electrónico</label>
                  <input
                    type="email"
                    value={usuarioEditando.email}
                    onChange={e => setUsuarioEditando({ ...usuarioEditando, email: e.target.value })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-[#282829]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Rol en Plataforma</label>
                  <select
                    value={usuarioEditando.rol}
                    onChange={e => {
                      const nuevoRol = e.target.value as RolSistema;
                      const nuevosPermisos = obtenerPermisosPorDefecto(nuevoRol);
                      setUsuarioEditando({
                        ...usuarioEditando,
                        rol: nuevoRol,
                        permisos: nuevosPermisos
                      });
                    }}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-xs text-[#282829] font-medium"
                  >
                    <option value="empleado">Colaborador / Empleado</option>
                    <option value="lider_area">Líder de Área / Evaluador</option>
                    <option value="responsable_sst">Responsable SG-SST</option>
                    <option value="asesor_externo">Asesor Externo (Solo Lectura)</option>
                    <option value="admin_gh">Administrador de Gestión Humana</option>
                    <option value="superadmin">Superadministrador</option>
                  </select>
                </div>



                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Estado de la Cuenta</label>
                  <select
                    value={usuarioEditando.estado}
                    onChange={e => setUsuarioEditando({ ...usuarioEditando, estado: e.target.value as any })}
                    className="w-full bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg px-2.5 py-1.5 text-xs text-[#282829] font-medium"
                  >
                    <option value="activo">Activo</option>
                    <option value="inactivo">Inactivo</option>
                    <option value="bloqueado">Bloqueado</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2">
                  <label className="block font-bold text-[#18235C]">
                    Permisos de Acceso Modulares ({(usuarioEditando.permisos || []).length} de {MODULOS_SISTEMA.length} asignados):
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const permsRol = obtenerPermisosPorDefecto(usuarioEditando.rol);
                        setUsuarioEditando(prev => prev ? ({ ...prev, permisos: permsRol }) : null);
                      }}
                      className="text-[10px] font-bold text-[#18235C] bg-[#8FA7D6]/20 hover:bg-[#8FA7D6]/40 px-2 py-0.5 rounded border border-[#8FA7D6]/50 transition-colors"
                      title="Restablece los permisos según la matriz oficial para este rol"
                    >
                      Matriz recomendada ({usuarioEditando.rol})
                    </button>
                    <button
                      type="button"
                      onClick={() => setUsuarioEditando(prev => prev ? ({ ...prev, permisos: MODULOS_SISTEMA.map(m => m.id) }) : null)}
                      className="text-[10px] text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-200"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setUsuarioEditando(prev => prev ? ({ ...prev, permisos: ['dashboard'] }) : null)}
                      className="text-[10px] text-rose-700 bg-rose-50 hover:bg-rose-100 px-1.5 py-0.5 rounded border border-rose-200"
                    >
                      Solo Dashboard
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 bg-[#FFFFFF] p-3 rounded-xl border border-[#8FA7D6] max-h-40 overflow-y-auto">
                  {MODULOS_SISTEMA.map(m => {
                    const checked = (usuarioEditando.permisos || []).includes(m.id);
                    return (
                      <label key={m.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const actual = usuarioEditando.permisos || [];
                            const updated = checked
                              ? actual.filter(p => p !== m.id)
                              : [...actual, m.id];
                            setUsuarioEditando({ ...usuarioEditando, permisos: updated });
                          }}
                          className="rounded text-[#18235C] focus:ring-0"
                        />
                        <span className={checked ? 'text-[#18235C] font-bold' : 'text-[#282829]/70'}>
                          {m.nombre}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Permisos operativos delegables de EPPs (exclusivo de administradores) */}
              {puedeDesignarEpp && usuarioEditando.rol !== 'asesor_externo' && (
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50/70 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(usuarioEditando.permisos || []).includes(PERMISO_GESTION_INVENTARIO_EPP)}
                      onChange={e => {
                        const actual = usuarioEditando.permisos || [];
                        const updated = e.target.checked
                          ? normalizarPermisosConEpp([...actual, PERMISO_GESTION_INVENTARIO_EPP])
                          : actual.filter(p => p !== PERMISO_GESTION_INVENTARIO_EPP);
                        setUsuarioEditando({ ...usuarioEditando, permisos: updated });
                      }}
                      className="rounded text-emerald-700 focus:ring-0 mt-0.5"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5 font-bold text-[#18235C] text-xs">
                        <HardHat className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Gestión de Inventario EPP (Entradas y Salidas)</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-emerald-300 text-emerald-800">
                          {(usuarioEditando.permisos || []).includes(PERMISO_GESTION_INVENTARIO_EPP)
                            ? 'Asignado'
                            : 'No asignado'}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900/80 mt-0.5 leading-snug">
                        Autoriza a registrar ingresos, entradas y salidas de unidades en el almacén de EPPs, sin acceso a nómina ni expedientes privados.
                      </p>
                    </div>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer pt-2 border-t border-amber-200/70">
                    <input
                      type="checkbox"
                      checked={(usuarioEditando.permisos || []).includes(PERMISO_GESTION_ENTREGA_EPP)}
                      onChange={e => {
                        const actual = usuarioEditando.permisos || [];
                        const updated = e.target.checked
                          ? normalizarPermisosConEpp([...actual, PERMISO_GESTION_ENTREGA_EPP])
                          : actual.filter(p => p !== PERMISO_GESTION_ENTREGA_EPP);
                        setUsuarioEditando({ ...usuarioEditando, permisos: updated });
                      }}
                      className="rounded text-[#18235C] focus:ring-0 mt-0.5"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5 font-bold text-[#18235C] text-xs">
                        <HardHat className="w-3.5 h-3.5 text-amber-700" />
                        <span>Gestor Operativo de Entrega de EPPs</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-amber-300 text-amber-800">
                          {(usuarioEditando.permisos || []).includes(PERMISO_GESTION_ENTREGA_EPP)
                            ? 'Asignado'
                            : 'No asignado'}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900/80 mt-0.5 leading-snug">
                        Autoriza a gestionar inventario, consultar solicitudes de cualquier colaborador, confirmar entregas oficiales y emitir actas de EPP, sin darle acceso a nómina ni expedientes privados.
                      </p>
                    </div>
                  </label>
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="edit_2fa"
                  checked={usuarioEditando.dobleFactorHabilitado}
                  onChange={e => setUsuarioEditando({ ...usuarioEditando, dobleFactorHabilitado: e.target.checked })}
                  className="rounded text-[#18235C]"
                />
                <label htmlFor="edit_2fa" className="text-[11px] text-[#282829] cursor-pointer font-medium">
                  Autenticación de doble factor obligatoria (2FA)
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#8FA7D6]/30">
                <button
                  type="button"
                  onClick={() => setModalEditarOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[#8FA7D6] text-[#18235C] font-bold hover:bg-[#8FA7D6]/15 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#18235C] text-white font-bold hover:bg-[#101740] shadow-sm transition-colors"
                >
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CONFIRMACIÓN DE ELIMINACIÓN DE USUARIO */}
      {usuarioAEliminar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="bg-[#FFFFFF] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-rose-200">
            <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mb-4 mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[#18235C] text-center">
              ¿Eliminar Usuario Definitivamente?
            </h3>
            <p className="text-xs text-[#282829] text-center mt-2">
              Está a punto de eliminar permanentemente la cuenta de <strong className="text-[#18235C]">{usuarioAEliminar.nombre}</strong> (<span className="text-[#282829] font-mono">{usuarioAEliminar.email}</span>).
            </p>
            <div className="mt-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900">
              <p className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                Acción Irreversible
              </p>
              <p className="mt-1 text-[11px] text-rose-800">
                Se revocarán inmediatamente sus credenciales, perfil institucional y permisos de acceso en Firestore y en el aplicativo.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setUsuarioAEliminar(null)}
                disabled={eliminandoUsuario}
                className="px-4 py-2 text-xs font-bold text-[#18235C] bg-[#FFFFFF] border border-[#8FA7D6] hover:bg-[#8FA7D6]/15 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarEliminacionUsuario}
                disabled={eliminandoUsuario}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
              >
                {eliminandoUsuario ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                    Eliminando...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    Sí, Eliminar Permanentemente
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL COMPROBANTE DE NOTIFICACIÓN POR CORREO */}
      {notificacionModalData && (
        <ComprobanteNotificacionModal
          data={notificacionModalData}
          onClose={() => setNotificacionModalData(null)}
        />
      )}
    </div>
  );
}
