import React, { useState, useEffect, useMemo } from 'react';
import {
  HashRouter as Router,
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation
} from 'react-router-dom';

import { AuthProvider, useAuth } from './context/AuthContext';
import { SyncProvider, useCompanySync } from './context/SyncContext';

import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { EstructuraView } from './components/EstructuraView';
import { ManualCargosView } from './components/ManualCargosView';
import { EmpleadosView } from './components/EmpleadosView';
import { EvaluacionesAdminView } from './components/EvaluacionesAdminView';
import { SolicitudesView } from './components/SolicitudesView';
import { DocumentosView } from './components/DocumentosView';
import { NominaView } from './components/NominaView';
import { ParametrosNominaView } from './components/ParametrosNominaView';
import { SstView } from './components/SstView';
import { MatrizRiesgosGTC45View } from './components/MatrizRiesgosGTC45View';
import { IndicadoresSstView } from './components/IndicadoresSstView';
import { ExamenesMedicosOcupacionalesView } from './components/ExamenesMedicosOcupacionalesView';
import { CapacitacionesView } from './components/CapacitacionesView';
import { UsuariosView } from './components/UsuariosView';
import { ControlVacacionesView } from './components/ControlVacacionesView';
import { VotacionesSstView } from './components/VotacionesSstView';
import { EppInventarioView } from './components/EppInventarioView';
import { AuditoriaView } from './components/AuditoriaView';
import { EvaluacionDetalleModal } from './components/EvaluacionDetalleModal';
import { LoginView } from './components/LoginView';
import { GestionDatosModal } from './components/GestionDatosModal';
import { EmpresaConfigView } from './components/EmpresaConfigView';
import { ConfiguracionBuzonCorreoView } from './components/ConfiguracionBuzonCorreoView';
import { SaldosInicialesView } from './components/SaldosInicialesView';
import { FirmaDigitalStudioView } from './components/FirmaDigitalStudioView';
import { VerificadorCertificadosView } from './components/VerificadorCertificadosView';
import { EscanerQrContratosView } from './components/admin/EscanerQrContratosView';
import { PortalCandidatoPublicoView } from './components/vinculacion/PortalCandidatoPublicoView';
import { ModuloSelectorView } from './components/ModuloSelectorView';
import { CimientoComercialDashboard } from './components/comercial/CimientoComercialDashboard';
import { LogoCimientoComercial } from './components/logos/LogosModulos';
import { ModuloSistema } from './types';
import { ModulosPortalView } from './components/navigation/ModulosPortalView';
import { IncapacidadesView } from './components/IncapacidadesView';
import { PWAInstallButton } from './components/pwa/PWAInstallButton';
import { PWANotificationCenterModal } from './components/pwa/PWANotificationCenterModal';
import { pwaNotificationService } from './services/pwaNotificationService';
import { cambiarContrasenaUsuarioActual, traducirErrorAuth } from './lib/firebase';
import { esPerfilSoloLectura } from './utils/soloLecturaUtils';
import { esSolicitudPendiente } from './utils/solicitudesUtils';

import {
  Bell,
  Cloud,
  Database,
  LogOut,
  User,
  ShieldAlert,
  ShieldCheck,
  Lock,
  RefreshCw,
  AlertTriangle,
  Building2,
  QrCode,
  PenTool,
  Layers,
  Briefcase,
  Key,
  CheckCircle2,
  Eye,
  Menu,
  Palmtree,
  Receipt,
  ClipboardList,
  Home
} from 'lucide-react';

function AppLayout() {
  const { currentUser, userRole, setUserRole, logout, isSuperAdmin, loginSuccess } = useAuth();
  const {
    areas,
    procesos,
    cargos,
    empleados,
    solicitudes,
    evaluaciones,
    inventarioEpp,
    solicitudesEpp,
    usuariosList,
    cloudSynced,
    cloudError,
    cargandoNube,
    hayMasEmpleadosNube,
    cargandoMasEmpleados,
    cargarMasEmpleadosNube,
    recargarDatosBajoDemanda,
    handleAddEmpleado,
    handleUpdateEmpleado,
    handleDeleteEmpleado,
    handleAddCargo,
    handleUpdateCargo,
    handleDeleteCargo,
    handleAddArea,
    handleUpdateArea,
    handleDeleteArea,
    handleAddProceso,
    handleUpdateProceso,
    handleDeleteProceso,
    handleAddSolicitud,
    handleUpdateEstadoSolicitud,
    handleSaveEvaluacion,
    handleDeleteEvaluacion,
    handleActualizarInventarioEpp,
    handleActualizarSolicitudesEpp,
    handleActualizarUsuarios,
    handleDatosLimpiados,
    handleLimpiarEpp,
    handleLimpiarCapacitaciones,
    handleLimpiarEstructura,
    handleCatalogoCargado,
    handleEmpleadosImportados,
    empresa,
    handleUpdateEmpresa
  } = useCompanySync();

  const navigate = useNavigate();
  const location = useLocation();

  const [activeEvaluacionDetalleId, setActiveEvaluacionDetalleId] = useState<string | null>(null);
  const [gestionDatosModalOpen, setGestionDatosModalOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [moduloActivo, setModuloActivo] = useState<'selector' | 'humano' | 'comercial'>(() => {
    const guardado = sessionStorage.getItem('cimiento_modulo_activo');
    if (guardado === 'humano' || guardado === 'comercial') return guardado;
    return 'selector';
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const codigoVerificar = params.get('verificar');
      if (codigoVerificar && !location.pathname.includes('verificar')) {
        navigate(`/verificar-certificados?verificar=${encodeURIComponent(codigoVerificar)}`);
      }
    }
  }, [location.pathname, navigate]);

  const currentPath = location.pathname.replace('/', '') || 'dashboard';

  const [pwaNotifModalOpen, setPwaNotifModalOpen] = useState(false);
  const [conteoNoLeidasPwa, setConteoNoLeidasPwa] = useState<number>(() => {
    return pwaNotificationService.contarNoLeidas(currentUser?.empleadoId);
  });

  // Estado para cambio de contraseña del usuario autenticado
  const [modalCambiarClaveOpen, setModalCambiarClaveOpen] = useState(false);
  const [claveActualInput, setClaveActualInput] = useState('');
  const [claveNuevaInput, setClaveNuevaInput] = useState('');
  const [claveConfirmarInput, setClaveConfirmarInput] = useState('');
  const [cambiandoClave, setCambiandoClave] = useState(false);
  const [errorCambioClave, setErrorCambioClave] = useState<string | null>(null);
  const [exitoCambioClave, setExitoCambioClave] = useState<string | null>(null);

  const handleConfirmarCambioClave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorCambioClave(null);
    setExitoCambioClave(null);
    if (!claveActualInput) {
      setErrorCambioClave('Ingrese su contraseña actual o la contraseña temporal asignada.');
      return;
    }
    if (claveNuevaInput.length < 6) {
      setErrorCambioClave('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (claveNuevaInput !== claveConfirmarInput) {
      setErrorCambioClave('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    setCambiandoClave(true);
    try {
      await cambiarContrasenaUsuarioActual(claveActualInput, claveNuevaInput);
      setExitoCambioClave('Contraseña actualizada correctamente. Úsela en su próximo inicio de sesión.');
      setClaveActualInput('');
      setClaveNuevaInput('');
      setClaveConfirmarInput('');
      setTimeout(() => {
        setModalCambiarClaveOpen(false);
        setExitoCambioClave(null);
      }, 1800);
    } catch (err: any) {
      setErrorCambioClave(traducirErrorAuth(err));
    } finally {
      setCambiandoClave(false);
    }
  };

  useEffect(() => {
    const actualizarConteo = () => {
      setConteoNoLeidasPwa(pwaNotificationService.contarNoLeidas(currentUser?.empleadoId));
    };
    actualizarConteo();
    window.addEventListener('pwa:notificaciones-actualizadas', actualizarConteo);
    return () => {
      window.removeEventListener('pwa:notificaciones-actualizadas', actualizarConteo);
    };
  }, [currentUser]);

  const ultimaRecargaRutaRef = React.useRef<number>(0);

  useEffect(() => {
    if (!currentUser) return;
    const ruta = location.pathname;
    const esRutaAprobacion =
      ruta.startsWith('/solicitudes') ||
      ruta.startsWith('/vacaciones') ||
      ruta.startsWith('/nomina') ||
      ruta.startsWith('/dashboard');
    if (!esRutaAprobacion) return;
    const ahora = Date.now();
    if (ahora - ultimaRecargaRutaRef.current < 15000) return;
    ultimaRecargaRutaRef.current = ahora;
    recargarDatosBajoDemanda();
  }, [location.pathname, currentUser, recargarDatosBajoDemanda]);

  const pendientesCount = solicitudes.filter(s => esSolicitudPendiente(s.estado)).length;
  const currentEvaluacionDetalle = evaluaciones.find(e => e.id === activeEvaluacionDetalleId);

  // Soporte universal para parámetros de consulta en HashRouter (?doc=... en hash o en URL base)
  const searchParams = useMemo(() => {
    const locSearch = new URLSearchParams(location.search);
    const winSearch = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
    let hashParams = new URLSearchParams();
    if (typeof window !== 'undefined' && window.location.hash.includes('?')) {
      const qIndex = window.location.hash.indexOf('?');
      hashParams = new URLSearchParams(window.location.hash.slice(qIndex));
    }
    return {
      get: (key: string) => locSearch.get(key) || winSearch.get(key) || hashParams.get(key)
    };
  }, [location.search]);

  const paramVerificar = searchParams.get('verificar') || searchParams.get('codigo');
  const isPublicVerificationRoute = location.pathname.startsWith('/verificar') || Boolean(paramVerificar);

  const paramDocCandidato = searchParams.get('doc') || searchParams.get('documento') || searchParams.get('candidato');
  const paramEtapa = searchParams.get('etapa');
  const isPublicCandidateRoute =
    location.pathname.startsWith('/hoja-vida') ||
    location.pathname.startsWith('/candidato') ||
    location.pathname.startsWith('/diligenciar-hoja-vida') ||
    Boolean(
      paramDocCandidato &&
      (
        paramEtapa === 'hoja_vida' ||
        paramEtapa === 'firma_contrato' ||
        location.pathname.includes('expediente') ||
        location.pathname.includes('hoja-vida') ||
        location.pathname === '/'
      )
    );

  const esAsesorExterno = esPerfilSoloLectura(currentUser);
  const esEmpleado = !esAsesorExterno && (userRole === 'empleado' || currentUser?.rol === 'empleado');

  const currentEmpleadoLogueado = useMemo(() => {
    if (!currentUser) return null;
    return (
      empleados.find(e => currentUser.empleadoId && e.id === currentUser.empleadoId) ||
      empleados.find(e => currentUser.documento && (e.documento === currentUser.documento || e.persona?.numeroDocumento === currentUser.documento)) ||
      empleados.find(e => currentUser.email && e.email?.toLowerCase().trim() === currentUser.email?.toLowerCase().trim()) ||
      empleados.find(e => currentUser.email && e.contacto?.correoPersonal?.toLowerCase().trim() === currentUser.email?.toLowerCase().trim()) ||
      empleados.find(e => currentUser.email && e.contacto?.correoCorporativo?.toLowerCase().trim() === currentUser.email?.toLowerCase().trim()) ||
      (esEmpleado && empleados.length > 0 ? empleados[0] : null)
    );
  }, [empleados, currentUser, esEmpleado]);

  if (!currentUser) {
    if (isPublicVerificationRoute) {
      return (
        <VerificadorCertificadosView
          empresa={empresa}
          isPublicLanding={true}
          onIrALogin={() => {
            navigate('/', { replace: true });
          }}
        />
      );
    }

    if (isPublicCandidateRoute) {
      return (
        <PortalCandidatoPublicoView
          empleados={empleados}
          documentoInicial={paramDocCandidato || ''}
          empresa={empresa}
          onActualizarEmpleado={handleUpdateEmpleado}
          onIrALogin={() => {
            navigate('/', { replace: true });
          }}
        />
      );
    }

    return (
      <LoginView
        empresa={empresa}
        usuarios={usuariosList}
        onLoginSuccess={(usr) => {
          sessionStorage.removeItem('cimiento_modulo_activo');
          setModuloActivo('selector');
          loginSuccess(usr);
        }}
        onIrAVerificacion={() => {
          navigate('/verificar');
        }}
        onIrACandidato={() => {
          navigate('/hoja-vida');
        }}
      />
    );
  }

  if (moduloActivo === 'selector') {
    return (
      <ModuloSelectorView
        currentUser={currentUser}
        empresa={empresa}
        onSeleccionarModulo={(mod) => {
          sessionStorage.setItem('cimiento_modulo_activo', mod);
          setModuloActivo(mod);
        }}
        onLogout={() => {
          sessionStorage.removeItem('cimiento_modulo_activo');
          logout();
        }}
      />
    );
  }

  if (moduloActivo === 'comercial') {
    const esAdminComercial = currentUser.rol === 'superadmin' || currentUser.rol === 'admin_gh' || esAsesorExterno;
    if (!esAdminComercial) {
      sessionStorage.setItem('cimiento_modulo_activo', 'humano');
      setModuloActivo('humano');
    } else {
      return (
        <CimientoComercialDashboard
          currentUser={currentUser}
          empresa={empresa}
          onVolverAHumano={() => {
            sessionStorage.setItem('cimiento_modulo_activo', 'humano');
            setModuloActivo('humano');
          }}
          onLogout={() => {
            sessionStorage.removeItem('cimiento_modulo_activo');
            logout();
          }}
        />
      );
    }
  }

  return (
    <div className="flex h-[100dvh] w-full bg-[#FFFFFF] text-[#282829] overflow-hidden font-sans">
      <Sidebar
        currentRole={userRole}
        currentView={currentPath}
        onNavigate={(view) => navigate('/' + view)}
        pendingRequestsCount={pendientesCount}
        currentUser={currentUser}
        onLogout={logout}
        empresa={empresa}
        isOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
        onCambiarModulo={() => {
          setMobileSidebarOpen(false);
          sessionStorage.removeItem('cimiento_modulo_activo');
          setModuloActivo('selector');
        }}
      />

      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-[#FFFFFF]">
        <header className="h-14 bg-[#18235C] border-b border-[#101740] px-2.5 sm:px-6 flex items-center justify-between gap-2 shrink-0 z-20 text-white shadow-xs min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              id="btn-menu-movil"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] rounded-lg bg-[#101740] hover:bg-[#8FA7D6]/20 border border-[#8FA7D6]/30 text-white flex items-center justify-center shrink-0 cursor-pointer"
              aria-label="Abrir menú de navegación"
            >
              <Menu className="w-5 h-5" />
            </button>

            <span className="lg:hidden text-xs font-bold text-white truncate max-w-[110px] sm:max-w-[200px]">
              {empresa?.nombreComercial || 'B GROUP GH'}
            </span>

            <span className="hidden xl:inline-block text-xs font-semibold px-2.5 py-1 rounded-md bg-[#101740] text-[#8FA7D6] border border-[#8FA7D6]/30 whitespace-nowrap shrink-0">
              {new Date().toLocaleDateString('es-CO', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            </span>

            <button
              type="button"
              onClick={() => navigate('/portal')}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#101740] hover:bg-[#18235C] text-[#8FA7D6] hover:text-white border border-[#8FA7D6]/30 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              title="Abrir portal de módulos"
            >
              <Layers className="w-3.5 h-3.5 text-[#00FF00]" />
              <span>Portal de Módulos</span>
            </button>

            {(currentUser?.rol === 'superadmin' || currentUser?.rol === 'admin_gh' || esAsesorExterno) && (
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem('cimiento_modulo_activo', 'comercial');
                  setModuloActivo('comercial');
                }}
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#F59E0B]/20 to-[#D97706]/20 hover:from-[#F59E0B]/30 hover:to-[#D97706]/30 border border-[#F59E0B]/40 text-[#FDE68A] text-xs font-bold transition-all cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
                title="Acceder al módulo de Cimiento Comercial"
              >
                <LogoCimientoComercial size={16} />
                <span>Cimiento Comercial</span>
              </button>
            )}

            {empresa?.nombreComercial && (
              <button
                type="button"
                onClick={() => (isSuperAdmin || currentUser?.rol === 'admin_gh' || esAsesorExterno) ? navigate('/empresa') : null}
                className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#101740] border border-emerald-500/30 text-xs transition-colors shadow-2xs shrink-0 ${
                  (isSuperAdmin || currentUser?.rol === 'admin_gh' || esAsesorExterno) ? 'hover:bg-[#18235C] cursor-pointer text-emerald-300' : 'cursor-default text-emerald-300'
                }`}
                title={empresa.razonSocial || 'Empresa Activa'}
              >
                <Building2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="font-bold text-white max-w-[160px] truncate">{empresa.nombreComercial}</span>
                {empresa.nit && (
                  <span className="text-[10px] text-emerald-400 font-mono">
                    NIT {empresa.nit}{empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => recargarDatosBajoDemanda()}
              disabled={cargandoNube}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#101740] hover:bg-[#18235C] text-[#8FA7D6] hover:text-white border border-[#8FA7D6]/30 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 shrink-0"
              title="Consultar lote actualizado de Firestore bajo demanda"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cargandoNube ? 'animate-spin text-white' : 'text-[#8FA7D6]'}`} />
              <span className="hidden md:inline">{cargandoNube ? 'Consultando...' : 'Actualizar Nube'}</span>
            </button>

            {isSuperAdmin ? (
              <button
                type="button"
                id="btn-gestion-datos-nube"
                onClick={() => setGestionDatosModalOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#101740] hover:bg-[#18235C] text-white border border-[#8FA7D6]/40 text-xs font-semibold transition-colors cursor-pointer shrink-0"
                title="Administrar base de datos en la nube (Exclusivo Superadministrador)"
              >
                <Cloud className="w-3.5 h-3.5 text-[#8FA7D6]" />
                <span className="hidden xl:inline text-[#8FA7D6]">Base en Nube:</span>
                <span className="font-bold text-white">Firestore</span>
                <span className="w-2 h-2 rounded-full bg-[#00FF00] shadow-[0_0_8px_#00FF00] animate-pulse" />
              </button>
            ) : (
              <div
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#101740]/80 text-white border border-[#8FA7D6]/20 text-xs font-medium shadow-2xs shrink-0"
                title="Conexión en Nube Activa"
              >
                <Cloud className="w-3.5 h-3.5 text-[#8FA7D6]" />
                <span className="hidden xl:inline text-[#8FA7D6]">Nube:</span>
                <span className="font-semibold text-white">Conectada</span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#00FF00]" />
              </div>
            )}

            {esAsesorExterno ? (
              <div
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-sky-950/90 rounded-full border border-sky-400/40 text-xs shadow-2xs"
                title="Perfil Asesor Externo: acceso de consulta total en todos los módulos sin permisos de edición"
              >
                <Eye className="w-3.5 h-3.5 text-sky-300" />
                <span className="text-sky-200 font-medium">Perfil:</span>
                <span className="font-semibold text-white">Asesor Externo</span>
                <span className="text-[10px] px-1.5 py-0.5 bg-sky-900 text-sky-200 border border-sky-400/40 rounded font-bold inline-flex items-center gap-0.5">
                  <Lock className="w-2.5 h-2.5" />
                  Solo Lectura
                </span>
              </div>
            ) : currentUser?.rol === 'empleado' ? (
              <div
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-[#101740] rounded-full border border-[#8FA7D6]/30 text-xs shadow-2xs"
                title="Perfil Institucional de Colaborador con RBAC Estricto"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-[#8FA7D6] font-medium">Perfil:</span>
                <span className="font-semibold text-white">Colaborador</span>
                <span className="text-[10px] px-1.5 py-0.5 bg-emerald-950/80 text-emerald-400 border border-emerald-500/30 rounded font-bold inline-flex items-center gap-0.5">
                  <Lock className="w-2.5 h-2.5" />
                  RBAC
                </span>
              </div>
            ) : (isSuperAdmin || currentUser?.rol === 'admin_gh') ? (
              <div className="hidden lg:flex items-center gap-1.5 px-2 py-1 bg-[#101740] rounded-lg border border-[#8FA7D6]/30 text-xs">
                <span className="text-[11px] font-bold text-[#8FA7D6] flex items-center gap-1" title="Alternar entre vista de gestión y portal del colaborador">
                  <User className="w-3 h-3 text-[#8FA7D6]" />
                  Vista:
                </span>
                <button
                  onClick={() => setUserRole('admin')}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-bold transition-colors ${
                    userRole === 'admin'
                      ? 'bg-[#8FA7D6] text-[#18235C] shadow-2xs'
                      : 'text-[#8FA7D6] hover:text-white'
                  }`}
                >
                  Admin
                </button>
                <button
                  onClick={() => setUserRole('empleado')}
                  className={`px-2.5 py-0.5 rounded text-[11px] font-bold transition-colors ${
                    userRole === 'empleado'
                      ? 'bg-[#8FA7D6] text-[#18235C] shadow-2xs'
                      : 'text-[#8FA7D6] hover:text-white'
                  }`}
                >
                  Vista Colaborador
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-1 sm:gap-3 shrink-0">
            {(isSuperAdmin || currentUser?.rol === 'admin_gh' || esAsesorExterno || currentUser?.permisos?.includes('auditoria')) && (
              <button
                onClick={() => navigate('/auditoria')}
                className={`hidden sm:flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors shadow-2xs ${
                  currentPath === 'auditoria'
                    ? 'bg-amber-400 text-[#18235C] border-amber-300 font-bold'
                    : 'bg-[#101740] text-amber-300 hover:bg-[#18235C] border-amber-400/30'
                }`}
                title="Libro Mayor de Auditoría Inmutable (CST / DIAN / UGPP)"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span className="hidden md:inline font-medium">Auditoría</span>
              </button>
            )}

            {isSuperAdmin && (
              <button
                onClick={() => setGestionDatosModalOpen(true)}
                className="hidden xl:flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-[#8FA7D6] hover:bg-white text-[#18235C] font-bold transition-colors shadow-2xs"
                title="Administración y Depuración de Bases de Datos"
              >
                <Database className="w-3.5 h-3.5 text-[#18235C]" />
                <span>Base de Datos</span>
              </button>
            )}

            {pendientesCount > 0 && (
              <button
                onClick={() => navigate('/solicitudes')}
                className="flex items-center gap-1 text-xs px-2 sm:px-2.5 py-1.5 rounded-md bg-[#00FF00] text-[#18235C] font-bold transition-colors hover:opacity-90 shadow-2xs shrink-0"
                title={`${pendientesCount} solicitud(es) por aprobar`}
              >
                <Bell className="w-3.5 h-3.5 text-[#18235C]" />
                <span>{pendientesCount}</span>
                <span className="hidden sm:inline">por aprobar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => recargarDatosBajoDemanda()}
              disabled={cargandoNube}
              className="sm:hidden p-2 rounded-lg bg-[#101740] hover:bg-[#18235C] text-[#8FA7D6] border border-[#8FA7D6]/30 transition-colors cursor-pointer disabled:opacity-60"
              aria-label="Actualizar datos"
            >
              <RefreshCw className={`w-4 h-4 ${cargandoNube ? 'animate-spin text-white' : 'text-[#8FA7D6]'}`} />
            </button>

            {/* Botón Centro de Notificaciones PWA (Nómina y Manual de Funciones) */}
            <button
              type="button"
              onClick={() => setPwaNotifModalOpen(true)}
              className="relative p-2 sm:p-1.5 rounded-lg bg-[#101740] hover:bg-[#18235C] text-white border border-[#8FA7D6]/30 transition-colors cursor-pointer"
              title="Centro de Notificaciones PWA (Desprendibles de nómina y manuales de funciones)"
              aria-label="Notificaciones"
            >
              <Bell className="w-4 h-4 text-[#F59E0B]" />
              {conteoNoLeidasPwa > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-rose-500 text-white rounded-full text-[10px] font-black flex items-center justify-center shadow-xs ring-1 ring-[#18235C]">
                  {conteoNoLeidasPwa}
                </span>
              )}
            </button>

            {/* Botón PWA para instalar la App en Móvil / PC */}
            <div className="hidden sm:block">
              <PWAInstallButton variant="header" />
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-3 border-l border-[#8FA7D6]/30">
              <div className="hidden sm:flex w-8 h-8 rounded-lg bg-[#8FA7D6] text-[#18235C] items-center justify-center font-bold text-xs shadow-2xs border border-[#8FA7D6]">
                {currentUser.nombre ? currentUser.nombre.slice(0, 2).toUpperCase() : 'GH'}
              </div>
              <div className="hidden md:block text-left">
                <div className="text-xs font-semibold text-white leading-tight truncate max-w-[140px]">
                  {currentUser.nombre}
                </div>
                <div className="text-[10px] text-[#8FA7D6] font-mono leading-tight truncate max-w-[140px]">
                  {currentUser.email}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setErrorCambioClave(null);
                  setExitoCambioClave(null);
                  setClaveActualInput('');
                  setClaveNuevaInput('');
                  setClaveConfirmarInput('');
                  setModalCambiarClaveOpen(true);
                }}
                className="p-2 sm:p-1.5 rounded-lg text-[#8FA7D6] hover:text-white hover:bg-[#8FA7D6]/20 transition-colors cursor-pointer"
                title="Cambiar mi contraseña de acceso"
                aria-label="Cambiar contraseña"
              >
                <Key className="w-4 h-4 text-[#00FF00]" />
              </button>
              <button
                onClick={logout}
                className="p-2 sm:p-1.5 rounded-lg text-[#8FA7D6] hover:text-white hover:bg-[#8FA7D6]/20 transition-colors cursor-pointer"
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut className="w-4 h-4 text-rose-300 hover:text-rose-200" />
              </button>
            </div>
          </div>
        </header>

        {cloudError && (
          <div className="bg-amber-50 border-b border-amber-200 px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 shrink-0">
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
              <span className="break-words">
                <strong>Modo sin conexión:</strong> {cloudError}. Operando con datos locales.
              </span>
            </div>
            <button
              onClick={() => recargarDatosBajoDemanda()}
              disabled={cargandoNube}
              className="self-start sm:self-auto px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg shadow-xs transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cargandoNube ? 'animate-spin' : ''}`} />
              <span>Reintentar</span>
            </button>
          </div>
        )}

        {esAsesorExterno && (
          <div className="bg-sky-50 border-b border-sky-200 px-4 py-2 flex items-center justify-between gap-3 text-xs text-sky-900 shrink-0">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-sky-700 shrink-0" />
              <span>
                <strong>Modo Consulta Activo (Asesor Externo · Solo Lectura):</strong> Puede visualizar todos los módulos, expedientes, reportes y auditorías de la empresa sin permiso para crear, editar o eliminar información.
              </span>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-sky-300 text-[10px] font-bold text-sky-800 shrink-0">
              <Lock className="w-3 h-3" />
              Sin Edición
            </span>
          </div>
        )}

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-6 lg:p-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-8 bg-[#FFFFFF] min-w-0">
          <div className="max-w-7xl mx-auto min-w-0">
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route
                path="/portal"
                element={
                  <ModulosPortalView
                    userRole={userRole}
                    currentUser={currentUser}
                    onNavigate={(view) => navigate('/' + view)}
                    pendingRequestsCount={pendientesCount}
                  />
                }
              />
              <Route
                path="/empresa"
                element={
                  <EmpresaConfigView
                    empresa={empresa}
                    onUpdateEmpresa={handleUpdateEmpresa}
                    currentUser={currentUser}
                    isSuperAdmin={isSuperAdmin}
                  />
                }
              />
              <Route
                path="/dashboard"
                element={
                  <DashboardView
                    cargos={cargos}
                    empleados={empleados}
                    solicitudes={solicitudes}
                    evaluaciones={evaluaciones}
                    userRole={userRole}
                    currentUser={currentUser}
                    onNavigate={(view) => navigate('/' + view)}
                    onOpenEvaluacionDetalle={(evalId) => setActiveEvaluacionDetalleId(evalId)}
                    onOpenGestionDatos={isSuperAdmin ? () => setGestionDatosModalOpen(true) : undefined}
                    initialTab="anuncios"
                  />
                }
              />
              <Route
                path="/muro"
                element={
                  <DashboardView
                    cargos={cargos}
                    empleados={empleados}
                    solicitudes={solicitudes}
                    evaluaciones={evaluaciones}
                    userRole={userRole}
                    currentUser={currentUser}
                    onNavigate={(view) => navigate('/' + view)}
                    onOpenEvaluacionDetalle={(evalId) => setActiveEvaluacionDetalleId(evalId)}
                    onOpenGestionDatos={isSuperAdmin ? () => setGestionDatosModalOpen(true) : undefined}
                    initialTab="muro"
                  />
                }
              />
              <Route
                path="/estructura"
                element={
                  esEmpleado ? (
                    <div className="max-w-2xl mx-auto my-12 p-8 bg-white rounded-2xl border border-[#8FA7D6]/40 shadow-sm text-center space-y-4">
                      <div className="w-16 h-16 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-[#18235C]">
                        <Briefcase className="w-8 h-8 text-[#8FA7D6]" />
                      </div>
                      <h2 className="text-xl font-bold text-[#18235C]">Acceso Exclusivo de Gestión Humana</h2>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        El módulo de estructura orgánica, organigramas y mapa de procesos es de administración exclusiva para la dirección y gestión humana de la organización.
                      </p>
                      <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => navigate('/empleados')}
                          className="px-4 py-2 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          Ir a Mi Expediente Digital
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('/cargos')}
                          className="px-4 py-2 rounded-lg border border-[#8FA7D6] bg-white hover:bg-slate-50 text-[#18235C] text-xs font-bold transition-colors cursor-pointer"
                        >
                          Ir a Mi Manual de Cargo
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('/portal')}
                          className="px-4 py-2 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                        >
                          Ir a Mi Portal
                        </button>
                      </div>
                    </div>
                  ) : (
                    <EstructuraView
                      cargos={cargos}
                      empleados={empleados}
                      areas={areas}
                      procesos={procesos}
                      onAddCargo={handleAddCargo}
                      onUpdateCargo={handleUpdateCargo}
                      onDeleteCargo={handleDeleteCargo}
                      onAddArea={handleAddArea}
                      onUpdateArea={handleUpdateArea}
                      onDeleteArea={handleDeleteArea}
                      onAddProceso={handleAddProceso}
                      onUpdateProceso={handleUpdateProceso}
                      onDeleteProceso={handleDeleteProceso}
                      onSelectCargoForManual={(_cargoId) => navigate('/cargos')}
                      isSuperAdmin={isSuperAdmin}
                      onDepurarEstructura={isSuperAdmin ? handleLimpiarEstructura : undefined}
                    />
                  )
                }
              />
              <Route
                path="/cargos"
                element={
                  <ManualCargosView
                    cargos={cargos}
                    empresa={empresa}
                    userRole={userRole}
                    currentUser={currentUser}
                    empleado={currentEmpleadoLogueado}
                    onUpdateCargo={handleUpdateCargo}
                    onUpdateCargoFicha={(cargoId, updatedFicha) => {
                      const cargoActual = cargos.find(c => c.id === cargoId);
                      if (cargoActual) {
                        handleUpdateCargo({ ...cargoActual, ficha: updatedFicha });
                      }
                    }}
                    onAddCargo={handleAddCargo}
                  />
                }
              />
              <Route
                path="/empleados"
                element={
                  <EmpleadosView
                    empleados={empleados}
                    cargos={cargos}
                    empresa={empresa}
                    areas={areas}
                    procesos={procesos}
                    solicitudes={solicitudes}
                    evaluaciones={evaluaciones}
                    onAddEmpleado={handleAddEmpleado}
                    onOpenEvaluacionDetalle={(evalId) => setActiveEvaluacionDetalleId(evalId)}
                    inventarioEpp={inventarioEpp}
                    solicitudesEpp={solicitudesEpp}
                    onActualizarInventario={handleActualizarInventarioEpp}
                    onActualizarSolicitudes={handleActualizarSolicitudesEpp}
                    onUpdateEmpleado={handleUpdateEmpleado}
                    onDeleteEmpleado={handleDeleteEmpleado}
                    isSuperAdmin={isSuperAdmin}
                    currentUser={currentUser}
                    userRole={userRole}
                    usuarios={usuariosList}
                    hayMasNube={hayMasEmpleadosNube}
                    cargandoMasNube={cargandoMasEmpleados}
                    onCargarMasNube={cargarMasEmpleadosNube}
                    cargandoNube={cargandoNube}
                    onRefrescarNube={recargarDatosBajoDemanda}
                    onNavigate={(view) => navigate('/' + view)}
                  />
                }
              />
              <Route
                path="/evaluaciones"
                element={
                  <EvaluacionesAdminView
                    evaluaciones={evaluaciones}
                    empleados={empleados}
                    cargos={cargos}
                    userRole={userRole}
                    currentEmpleadoId={currentEmpleadoLogueado?.id || currentUser?.empleadoId || currentUser?.id || 'e1'}
                    currentUser={currentUser}
                    onSaveEvaluacion={handleSaveEvaluacion}
                    onDeleteEvaluacion={handleDeleteEvaluacion}
                  />
                }
              />
              <Route
                path="/solicitudes"
                element={
                  <SolicitudesView
                    solicitudes={solicitudes}
                    empleados={empleados}
                    cargos={cargos}
                    empresa={empresa}
                    onAddSolicitud={handleAddSolicitud}
                    onUpdateEstado={handleUpdateEstadoSolicitud}
                    userRole={userRole}
                    currentUser={currentUser}
                    isSuperAdmin={isSuperAdmin}
                    onRefrescarNube={recargarDatosBajoDemanda}
                    cargandoNube={cargandoNube}
                    onNavigate={(view) => navigate('/' + view)}
                  />
                }
              />
              <Route
                path="/capacitaciones"
                element={
                  <CapacitacionesView
                    cargos={cargos}
                    empleados={empleados}
                    userRole={userRole}
                    rolSistema={currentUser?.rol}
                    currentEmpleadoId={currentUser?.empleadoId || currentUser?.id || empleados[0]?.id || 'e1'}
                    currentUser={currentUser}
                    empresa={empresa}
                  />
                }
              />
              <Route
                path="/sst"
                element={
                  <SstView
                    key="sst-general"
                    userRole={userRole}
                    currentUser={currentUser}
                    currentEmpleadoId={currentUser?.empleadoId || currentUser?.id || empleados[0]?.id || 'e1'}
                    empleados={empleados}
                    cargos={cargos}
                    areas={areas}
                    procesos={procesos}
                    onUpdateEmpleado={handleUpdateEmpleado}
                    onNavigate={(view) => navigate('/' + view)}
                  />
                }
              />
              <Route
                path="/matriz-gtc45"
                element={
                  <MatrizRiesgosGTC45View
                    cargos={cargos}
                    areas={areas}
                    procesos={procesos}
                    empleados={empleados}
                    userRole={userRole}
                    currentUser={currentUser}
                  />
                }
              />
              <Route
                path="/matriz-riesgos"
                element={
                  <MatrizRiesgosGTC45View
                    cargos={cargos}
                    areas={areas}
                    procesos={procesos}
                    empleados={empleados}
                    userRole={userRole}
                    currentUser={currentUser}
                  />
                }
              />
              <Route
                path="/indicadores-sst"
                element={
                  <IndicadoresSstView
                    cargos={cargos}
                    areas={areas}
                    procesos={procesos}
                    empleados={empleados}
                    userRole={userRole}
                    currentUser={currentUser}
                    onNavigate={(view) => navigate('/' + view)}
                  />
                }
              />
              <Route
                path="/sst-indicadores"
                element={
                  <IndicadoresSstView
                    cargos={cargos}
                    areas={areas}
                    procesos={procesos}
                    empleados={empleados}
                    userRole={userRole}
                    currentUser={currentUser}
                    onNavigate={(view) => navigate('/' + view)}
                  />
                }
              />
              <Route
                path="/indicadores"
                element={
                  <IndicadoresSstView
                    cargos={cargos}
                    areas={areas}
                    procesos={procesos}
                    empleados={empleados}
                    userRole={userRole}
                    currentUser={currentUser}
                    onNavigate={(view) => navigate('/' + view)}
                  />
                }
              />
              <Route
                path="/sst-examenes"
                element={
                  <ExamenesMedicosOcupacionalesView
                    empleados={empleados}
                    cargos={cargos}
                    areas={areas}
                    userRole={userRole}
                    onUpdateEmpleado={handleUpdateEmpleado}
                  />
                }
              />
              <Route
                path="/examenes-medicos"
                element={
                  <ExamenesMedicosOcupacionalesView
                    empleados={empleados}
                    cargos={cargos}
                    areas={areas}
                    userRole={userRole}
                    onUpdateEmpleado={handleUpdateEmpleado}
                  />
                }
              />
              <Route
                path="/examenes"
                element={
                  <ExamenesMedicosOcupacionalesView
                    empleados={empleados}
                    cargos={cargos}
                    areas={areas}
                    userRole={userRole}
                    onUpdateEmpleado={handleUpdateEmpleado}
                  />
                }
              />
              <Route
                path="/votaciones-sst"
                element={
                  <VotacionesSstView
                    userRole={userRole}
                    currentEmpleadoId={currentUser?.empleadoId || currentUser?.id || empleados[0]?.id || 'e1'}
                    empleados={empleados}
                    empresa={empresa}
                  />
                }
              />
              <Route
                path="/epps"
                element={
                  <EppInventarioView
                    userRole={userRole}
                    rolSistema={currentUser?.rol}
                    currentUser={currentUser}
                    currentEmpleadoId={currentUser?.empleadoId || currentUser?.id || empleados[0]?.id || 'e1'}
                    empleados={empleados}
                    inventarioEpp={inventarioEpp}
                    solicitudesEpp={solicitudesEpp}
                    empresa={empresa}
                    onActualizarInventario={handleActualizarInventarioEpp}
                    onActualizarSolicitudes={handleActualizarSolicitudesEpp}
                  />
                }
              />
              <Route
                path="/nomina"
                element={
                  <NominaView
                    empleados={empleados}
                    cargos={cargos}
                    userRole={userRole}
                    currentEmpleadoId={currentUser?.empleadoId || currentUser?.id || empleados[0]?.id || 'e1'}
                    currentUser={currentUser}
                    isSuperAdmin={isSuperAdmin}
                    empresa={empresa}
                    solicitudes={solicitudes}
                    onAddSolicitud={handleAddSolicitud}
                    onUpdateEstadoSolicitud={handleUpdateEstadoSolicitud}
                    onRefrescarNube={recargarDatosBajoDemanda}
                    cargandoNube={cargandoNube}
                    onNavigate={(view) => navigate('/' + view)}
                  />
                }
              />
              <Route
                path="/saldos-iniciales"
                element={
                  !isSuperAdmin && currentUser?.rol !== 'admin_gh' && !esAsesorExterno && !currentUser?.permisos?.includes('saldos-iniciales') && !currentUser?.permisos?.includes('nomina') ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-xl shadow-xs border border-rose-200 text-center">
                      <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
                        <ShieldAlert className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-slate-800">Acceso No Autorizado a Saldos Iniciales</h2>
                      <p className="text-sm text-slate-600 mt-2">
                        La carga masiva de saldos iniciales de nómina y prestaciones está reservada para la Dirección de Gestión Humana y Administradores.
                      </p>
                    </div>
                  ) : (
                    <SaldosInicialesView
                      empleados={empleados}
                      cargos={cargos}
                      userRole={userRole}
                      currentUser={currentUser}
                      empresa={empresa}
                      isSuperAdmin={isSuperAdmin}
                      onNavigate={(view) => navigate('/' + view)}
                    />
                  )
                }
              />
              <Route path="/saldos" element={<Navigate to="/saldos-iniciales" replace />} />
              <Route
                path="/parametros-nomina"
                element={
                  !isSuperAdmin && currentUser?.rol !== 'admin_gh' && !esAsesorExterno ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-xl shadow-xs border border-rose-200 text-center">
                      <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
                        <ShieldAlert className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-slate-800">Acceso No Autorizado</h2>
                      <p className="text-sm text-slate-600 mt-2">
                        La configuración de parámetros de nómina está reservada exclusivamente para directores de Gestión Humana y Superadministradores.
                      </p>
                    </div>
                  ) : (
                    <ParametrosNominaView isSuperAdmin={isSuperAdmin} />
                  )
                }
              />
              <Route
                path="/vacaciones"
                element={
                  <ControlVacacionesView
                    empleados={empleados}
                    cargos={cargos}
                    userRole={userRole}
                    currentEmpleadoId={currentUser?.empleadoId || currentUser?.id || empleados[0]?.id || 'e1'}
                    currentUser={currentUser}
                    isSuperAdmin={isSuperAdmin}
                    empresa={empresa}
                    solicitudesGenerales={solicitudes}
                    onAddSolicitudGeneral={handleAddSolicitud}
                    onUpdateEstadoSolicitudGeneral={handleUpdateEstadoSolicitud}
                    onRefrescarNube={recargarDatosBajoDemanda}
                    cargandoNube={cargandoNube}
                  />
                }
              />
              <Route
                path="/incapacidades"
                element={
                  <IncapacidadesView
                    empleados={empleados}
                    cargos={cargos}
                    empresa={empresa}
                    userRole={userRole}
                    currentUser={currentUser}
                    onNavigate={(view) => navigate('/' + view)}
                  />
                }
              />
              <Route path="/control-incapacidades" element={<Navigate to="/incapacidades" replace />} />
              <Route
                path="/usuarios"
                element={
                  currentUser?.rol === 'empleado' && !currentUser?.permisos?.includes('usuarios') ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-xl shadow-xs border border-rose-200 text-center">
                      <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
                        <ShieldAlert className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-slate-800">Acceso No Autorizado</h2>
                      <p className="text-sm text-slate-600 mt-2">
                        Su perfil de colaborador no dispone de privilegios para administrar cuentas, roles o credenciales del sistema.
                      </p>
                    </div>
                  ) : (
                    <UsuariosView
                      empleados={empleados}
                      cargos={cargos}
                      userRole={userRole}
                      isSuperAdmin={isSuperAdmin}
                      usuarios={usuariosList}
                      onActualizarUsuarios={handleActualizarUsuarios}
                      currentUser={currentUser}
                    />
                  )
                }
              />
              <Route
                path="/documentos"
                element={
                  currentUser?.rol === 'empleado' || (!isSuperAdmin && currentUser?.rol !== 'admin_gh' && currentUser?.rol !== 'lider_area' && currentUser?.rol !== 'responsable_sst' && !esAsesorExterno && !currentUser?.permisos?.includes('documentos')) ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-xl shadow-xs border border-rose-200 text-center">
                      <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
                        <ShieldAlert className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-slate-800">Acceso Restringido a Documentos</h2>
                      <p className="text-xs text-slate-500 mt-2">
                        El Repositorio y Generador de Documentos Institucionales está reservado para la Dirección de Gestión Humana, Líderes y SST.
                      </p>
                      <button
                        onClick={() => navigate('/dashboard')}
                        className="mt-4 px-4 py-2 bg-[#18235C] text-white text-xs font-bold rounded-lg hover:bg-[#101740] transition-colors"
                      >
                        Volver al Dashboard
                      </button>
                    </div>
                  ) : (
                    <DocumentosView
                      cargos={cargos}
                      empleados={empleados}
                      evaluaciones={evaluaciones}
                      onOpenEvaluacionDetalle={(evalId) => setActiveEvaluacionDetalleId(evalId)}
                      empresa={empresa}
                    />
                  )
                }
              />
              <Route
                path="/auditoria"
                element={
                  !isSuperAdmin && currentUser?.rol !== 'admin_gh' && !esAsesorExterno && !currentUser?.permisos?.includes('auditoria') ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-xl shadow-xs border border-rose-200 text-center">
                      <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
                        <ShieldAlert className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-slate-800">Acceso Restringido a Auditoría</h2>
                      <p className="text-sm text-slate-600 mt-2">
                        El Libro Mayor de Auditoría Inmutable (Resolución DIAN / CST / UGPP) está reservado para directores de auditoría y administradores de Gestión Humana.
                      </p>
                    </div>
                  ) : (
                    <AuditoriaView currentUser={currentUser} />
                  )
                }
              />
              <Route
                path="/buzon-correo"
                element={
                  !isSuperAdmin && currentUser?.rol !== 'admin_gh' && !esAsesorExterno ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-xl shadow-xs border border-rose-200 text-center">
                      <div className="w-12 h-12 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-3">
                        <ShieldAlert className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-slate-800">Acceso Restringido a Configuración</h2>
                      <p className="text-sm text-slate-600 mt-2">
                        La configuración del servidor SMTP y buzón de salida está reservada exclusivamente para la Dirección de Gestión Humana y Superadministradores.
                      </p>
                    </div>
                  ) : (
                    <ConfiguracionBuzonCorreoView
                      currentUser={currentUser}
                      empresa={empresa}
                    />
                  )
                }
              />
              <Route
                path="/verificar-certificados"
                element={
                  !isSuperAdmin && currentUser?.rol !== 'admin_gh' && !esAsesorExterno ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-2xl shadow-xs border border-amber-200 text-center space-y-3">
                      <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto">
                        <Lock className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-[#18235C]">Módulo Exclusivo para Gestión Humana y Administración</h2>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        La verificación interna y auditoría de autenticidad documental está reservada exclusivamente para el rol de Gestión Humana y Administradores de la plataforma.
                      </p>
                      <button
                        onClick={() => navigate('/dashboard')}
                        className="mt-2 px-4 py-2 bg-[#18235C] hover:bg-[#101740] text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                      >
                        Volver a Mi Tablero
                      </button>
                    </div>
                  ) : (
                    <VerificadorCertificadosView
                      empresa={empresa}
                      onAbrirEscanerCamara={() => navigate('/escaner-contratos')}
                    />
                  )
                }
              />
              <Route
                path="/verificar"
                element={
                  !isSuperAdmin && currentUser?.rol !== 'admin_gh' && !esAsesorExterno ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-2xl shadow-xs border border-amber-200 text-center space-y-3">
                      <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto">
                        <Lock className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-[#18235C]">Módulo Exclusivo para Gestión Humana y Administración</h2>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        La verificación interna y auditoría de autenticidad documental está reservada exclusivamente para el rol de Gestión Humana y Administradores de la plataforma.
                      </p>
                      <button
                        onClick={() => navigate('/dashboard')}
                        className="mt-2 px-4 py-2 bg-[#18235C] hover:bg-[#101740] text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                      >
                        Volver a Mi Tablero
                      </button>
                    </div>
                  ) : (
                    <VerificadorCertificadosView
                      empresa={empresa}
                      onAbrirEscanerCamara={() => navigate('/escaner-contratos')}
                    />
                  )
                }
              />
              <Route
                path="/escaner-contratos"
                element={
                  !isSuperAdmin && currentUser?.rol !== 'admin_gh' && !esAsesorExterno ? (
                    <div className="p-8 max-w-xl mx-auto my-12 bg-white rounded-2xl shadow-xs border border-amber-200 text-center space-y-3">
                      <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto">
                        <Lock className="w-6 h-6" />
                      </div>
                      <h2 className="text-lg font-bold text-[#18235C]">Escáner QR Exclusivo para Administradores</h2>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        El escáner de contratos físicos por cámara y auditoría criptográfica en Firestore está reservado para Administradores y Gestión Humana.
                      </p>
                      <button
                        onClick={() => navigate('/dashboard')}
                        className="mt-2 px-4 py-2 bg-[#18235C] hover:bg-[#101740] text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                      >
                        Volver a Mi Tablero
                      </button>
                    </div>
                  ) : (
                    <EscanerQrContratosView
                      empleados={empleados}
                      empresa={empresa}
                      currentUser={currentUser}
                      onIrAEmpleados={() => navigate('/empleados')}
                      onIrAVerificadorManual={() => navigate('/verificar-certificados')}
                    />
                  )
                }
              />
              <Route
                path="/escaner-qr"
                element={
                  !isSuperAdmin && currentUser?.rol !== 'admin_gh' && !esAsesorExterno ? (
                    <Navigate to="/dashboard" replace />
                  ) : (
                    <EscanerQrContratosView
                      empleados={empleados}
                      empresa={empresa}
                      currentUser={currentUser}
                      onIrAEmpleados={() => navigate('/empleados')}
                      onIrAVerificadorManual={() => navigate('/verificar-certificados')}
                    />
                  )
                }
              />
              <Route
                path="/firma-digital"
                element={
                  <FirmaDigitalStudioView
                    currentUser={currentUser}
                    empleados={empleados}
                    cargos={cargos}
                    empresa={empresa}
                  />
                }
              />
              <Route
                path="/firma"
                element={
                  <FirmaDigitalStudioView
                    currentUser={currentUser}
                    empleados={empleados}
                    cargos={cargos}
                    empresa={empresa}
                  />
                }
              />
              <Route
                path="/hoja-vida"
                element={
                  <PortalCandidatoPublicoView
                    empleados={empleados}
                    documentoInicial={paramDocCandidato || ''}
                    empresa={empresa}
                    onActualizarEmpleado={handleUpdateEmpleado}
                    onIrALogin={() => navigate('/dashboard')}
                  />
                }
              />
              <Route
                path="/diligenciar-hoja-vida"
                element={
                  <PortalCandidatoPublicoView
                    empleados={empleados}
                    documentoInicial={paramDocCandidato || ''}
                    empresa={empresa}
                    onActualizarEmpleado={handleUpdateEmpleado}
                    onIrALogin={() => navigate('/dashboard')}
                  />
                }
              />
              <Route
                path="/candidato"
                element={
                  <PortalCandidatoPublicoView
                    empleados={empleados}
                    documentoInicial={paramDocCandidato || ''}
                    empresa={empresa}
                    onActualizarEmpleado={handleUpdateEmpleado}
                    onIrALogin={() => navigate('/dashboard')}
                  />
                }
              />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </div>
        </main>
      </div>

      {/* Barra de navegación inferior para dispositivos móviles (compacta, con soporte safe-area sin comprimir botones) */}
      <nav
        aria-label="Navegación rápida móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#8FA7D6]/30 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(24,35,92,0.08)] print:hidden"
      >
        <div className="flex h-14 items-stretch justify-around px-1">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold min-h-[44px] ${
              currentPath === 'dashboard' || currentPath === 'portal'
                ? 'text-[#18235C]'
                : 'text-slate-500'
            }`}
          >
            <Home className="w-5 h-5 shrink-0" />
            <span className="truncate max-w-full px-0.5">Inicio</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/solicitudes')}
            className={`relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold min-h-[44px] ${
              currentPath === 'solicitudes' ? 'text-[#18235C]' : 'text-slate-500'
            }`}
          >
            <div className="relative">
              <ClipboardList className="w-5 h-5 shrink-0" />
              {pendientesCount > 0 && (
                <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {pendientesCount > 9 ? '9+' : pendientesCount}
                </span>
              )}
            </div>
            <span className="truncate max-w-full px-0.5">Solicitudes</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/vacaciones')}
            className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold min-h-[44px] ${
              currentPath === 'vacaciones' ? 'text-[#18235C]' : 'text-slate-500'
            }`}
          >
            <Palmtree className="w-5 h-5 shrink-0" />
            <span className="truncate max-w-full px-0.5">Vacaciones</span>
          </button>
          {(isSuperAdmin || currentUser?.rol === 'admin_gh' || esAsesorExterno || currentUser?.permisos?.includes('nomina')) ? (
            <button
              type="button"
              onClick={() => navigate('/nomina')}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold min-h-[44px] ${
                currentPath === 'nomina' ? 'text-[#18235C]' : 'text-slate-500'
              }`}
            >
              <Receipt className="w-5 h-5 shrink-0" />
              <span className="truncate max-w-full px-0.5">Nómina</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/empleados')}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold min-h-[44px] ${
                currentPath === 'empleados' ? 'text-[#18235C]' : 'text-slate-500'
              }`}
            >
              <User className="w-5 h-5 shrink-0" />
              <span className="truncate max-w-full px-0.5">Mi Ficha</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-500 min-h-[44px]"
          >
            <Menu className="w-5 h-5 shrink-0" />
            <span className="truncate max-w-full px-0.5">Menú</span>
          </button>
        </div>
      </nav>

      {currentEvaluacionDetalle && (
        <EvaluacionDetalleModal
          evaluacion={currentEvaluacionDetalle}
          empleados={empleados}
          cargos={cargos}
          onClose={() => setActiveEvaluacionDetalleId(null)}
        />
      )}

      {isSuperAdmin && gestionDatosModalOpen && (
        <GestionDatosModal
          onClose={() => setGestionDatosModalOpen(false)}
          empleadosCount={empleados.length}
          inventarioCount={inventarioEpp.length}
          solicitudesCount={solicitudes.length}
          cargos={cargos}
          onDatosLimpiados={handleDatosLimpiados}
          onCatalogoCargado={handleCatalogoCargado}
          onEmpleadosImportados={handleEmpleadosImportados}
          onLimpiarEpp={handleLimpiarEpp}
          onLimpiarCapacitaciones={handleLimpiarCapacitaciones}
          onLimpiarEstructura={handleLimpiarEstructura}
          isSuperAdmin={isSuperAdmin}
        />
      )}

      {/* Sugerencia flotante para instalación en dispositivos móviles */}
      <PWAInstallButton variant="floating" />

      {/* Modal Centro de Notificaciones PWA */}
      {pwaNotifModalOpen && (
        <PWANotificationCenterModal
          currentUser={currentUser}
          onClose={() => {
            setPwaNotifModalOpen(false);
            setConteoNoLeidasPwa(pwaNotificationService.contarNoLeidas(currentUser?.empleadoId));
          }}
          onNavigate={(path) => navigate(path)}
        />
      )}

      {/* Modal Cambiar Mi Contraseña */}
      {modalCambiarClaveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#18235C]/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl border border-[#8FA7D6] shadow-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto my-auto">
            <div className="bg-[#18235C] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-[#00FF00]" />
                <h3 className="text-sm font-bold">Cambiar Mi Contraseña</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalCambiarClaveOpen(false)}
                className="text-white/70 hover:text-white font-bold px-1.5 py-0.5"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleConfirmarCambioClave} className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">
                Usuario: <strong className="text-[#18235C]">{currentUser?.email}</strong>
              </p>

              {errorCambioClave && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorCambioClave}</span>
                </div>
              )}

              {exitoCambioClave && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{exitoCambioClave}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-[#18235C] mb-1">Contraseña Actual o Asignada</label>
                <input
                  type="password"
                  required
                  value={claveActualInput}
                  onChange={e => setClaveActualInput(e.target.value)}
                  className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                  placeholder="Ingrese su clave actual"
                />
              </div>

              <div>
                <label className="block font-bold text-[#18235C] mb-1">Nueva Contraseña (mínimo 6 caracteres)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={claveNuevaInput}
                  onChange={e => setClaveNuevaInput(e.target.value)}
                  className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                  placeholder="Nueva contraseña segura"
                />
              </div>

              <div>
                <label className="block font-bold text-[#18235C] mb-1">Confirmar Nueva Contraseña</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={claveConfirmarInput}
                  onChange={e => setClaveConfirmarInput(e.target.value)}
                  className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#18235C]"
                  placeholder="Repita la nueva contraseña"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalCambiarClaveOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={cambiandoClave}
                  className="px-4 py-1.5 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white font-bold disabled:opacity-60"
                >
                  {cambiandoClave ? 'Actualizando...' : 'Actualizar Contraseña'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <AuthProvider>
        <SyncProvider>
          <AppLayout />
        </SyncProvider>
      </AuthProvider>
    </Router>
  );
}
