import React from 'react';
import {
  LayoutDashboard,
  GitFork,
  BookOpen,
  Users,
  Award,
  CalendarCheck,
  FileText,
  ShieldCheck,
  GraduationCap,
  HardHat,
  Receipt,
  Lock,
  Vote,
  Palmtree,
  UserCog,
  Clock,
  LogOut,
  Package,
  FileDown,
  Warehouse,
  Scale,
  ShieldAlert,
  Stethoscope,
  Building2,
  Mail,
  Layers,
  Target,
  Database,
  QrCode,
  PenTool,
  ArrowRight,
  ClipboardList,
  X
} from 'lucide-react';
import { Role, UsuarioSistema, RolSistema, ConfiguracionEmpresa } from '../types';
import { CorporateLogo } from './CorporateLogo';
import { LogoCimientoComercial } from './logos/LogosModulos';

interface SidebarProps {
  currentRole?: Role;
  currentView: string;
  onNavigate: (view: string) => void;
  pendingRequestsCount?: number;
  userName?: string;
  userSubtitle?: string;
  currentUser?: UsuarioSistema | null;
  onLogout?: () => void;
  empresa?: ConfiguracionEmpresa;
  onCambiarModulo?: () => void;
  isOpen?: boolean;
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentRole = 'admin',
  currentView,
  onNavigate,
  pendingRequestsCount = 0,
  userName = 'Dirección de Gestión Humana',
  userSubtitle = 'B GROUP INGENIERIA S.A.S.',
  currentUser,
  onLogout,
  empresa,
  onCambiarModulo,
  isOpen = false,
  onClose
}) => {
  const rolReal: RolSistema = currentUser?.rol || 'empleado';
  const esAdminReal = rolReal === 'superadmin' || rolReal === 'admin_gh';
  const esAsesorExterno = rolReal === 'asesor_externo';
  const rol: RolSistema = esAdminReal ? (currentRole === 'empleado' ? 'empleado' : rolReal) : rolReal;
  const permisos = currentUser?.permisos || [];

  const handleNav = (view: string) => {
    onNavigate(view);
    onClose?.();
  };

  const tienePermiso = (modulo: string) => {
    if (modulo === 'solicitudes' || modulo === 'incapacidades') return true;
    if (esAsesorExterno) return true;
    if (modulo === 'epps' && (permisos.includes('epps-entrega') || permisos.includes('epps-inventario'))) return true;
    if (rolReal === 'empleado') {
      if (modulo === 'evaluaciones' || modulo === 'contratacion') return true;
      if (modulo === 'documentos') return false;
      return permisos.includes(modulo);
    }
    if (rol === 'empleado') {
      return ['dashboard', 'solicitudes', 'capacitaciones', 'vacaciones', 'votaciones-sst', 'epps', 'evaluaciones', 'nomina', 'contratacion'].includes(modulo);
    }
    if (rol === 'superadmin' || rol === 'admin_gh') return true;
    if (permisos.includes(modulo)) return true;
    return false;
  };

  const esEmpleado = rolReal === 'empleado' || rol === 'empleado';

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#101740]/60 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] h-[100dvh] bg-[#18235C] text-white flex flex-col shrink-0 p-4 sm:p-5 select-none border-r border-[#101740] shadow-2xl transform transition-transform duration-200 ease-out lg:static lg:z-auto lg:w-64 lg:max-w-none lg:h-full lg:shadow-none lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between lg:hidden pb-3 mb-2 border-b border-[#8FA7D6]/20">
          <span className="text-xs font-bold uppercase tracking-wider text-[#8FA7D6]">Menú de Navegación</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-[#101740] hover:bg-[#8FA7D6]/20 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="pb-4 border-b border-[#8FA7D6]/20 mb-4 space-y-2">
          <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-sm flex items-center justify-center max-h-16 overflow-hidden">
          <CorporateLogo
            logoUrl={empresa?.identidadVisual?.logoUrl}
            nombreComercial={empresa?.nombreComercial || 'B GROUP INGENIERIA'}
            size="sm"
            imageClassName="max-h-11 w-auto max-w-full object-contain"
          />
        </div>
        <div className="min-w-0 px-1">
          <span className="text-sm font-bold tracking-wide text-white block leading-tight truncate" title={empresa?.nombreComercial || 'B GROUP'}>
            {empresa?.nombreComercial || 'B GROUP'}
          </span>
          <span className="text-[10px] text-[#8FA7D6] tracking-wider font-semibold block leading-tight truncate" title={empresa?.razonSocial || 'INGENIERIA S.A.S.'}>
            {empresa?.razonSocial || 'INGENIERIA S.A.S.'}
          </span>
        </div>

        {(rolReal === 'superadmin' || rolReal === 'admin_gh' || esAsesorExterno) && onCambiarModulo && (
          <button
            type="button"
            onClick={onCambiarModulo}
            className="w-full mt-2 py-1.5 px-2.5 rounded-xl bg-gradient-to-r from-[#F59E0B]/20 via-[#D97706]/20 to-[#B45309]/20 hover:from-[#F59E0B]/30 hover:to-[#D97706]/30 border border-[#F59E0B]/40 text-[#FDE68A] text-[11px] font-bold flex items-center justify-between transition-all cursor-pointer shadow-xs"
            title={esAsesorExterno ? 'Consultar Cimiento Comercial (Solo Lectura)' : 'Ingresar a la terminal de gestión comercial'}
          >
            <div className="flex items-center gap-1.5 truncate">
              <LogoCimientoComercial size={16} />
              <span className="truncate">Cimiento Comercial</span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
          </button>
        )}
      </div>

      <div className="mb-3">
        <button
          type="button"
          onClick={() => handleNav('portal')}
          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
            currentView === 'portal'
              ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
              : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
          }`}
          aria-label="Abrir portal de módulos"
        >
          <div className="flex items-center gap-3">
            <Layers className={`w-4 h-4 ${currentView === 'portal' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
            <span>Portal de Módulos</span>
          </div>
          <ArrowRight className="w-3.5 h-3.5 text-[#00FF00] shrink-0" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto pr-1">
        <div className="text-[11px] font-bold text-[#8FA7D6] uppercase tracking-wider px-3 pt-2 pb-1">
          {esEmpleado ? 'Mi Portal' : 'General'}
        </div>

        {tienePermiso('dashboard') && (
          <>
            <button
              id="nav-dashboard"
              onClick={() => handleNav('dashboard')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                currentView === 'dashboard'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <LayoutDashboard className={`w-4 h-4 ${currentView === 'dashboard' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
              <span>{esEmpleado ? 'Tablero de Anuncios' : 'Dashboard'}</span>
            </button>

            <button
              id="nav-muro"
              onClick={() => handleNav('muro')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                currentView === 'muro'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <BookOpen className={`w-4 h-4 ${currentView === 'muro' ? 'text-[#18235C]' : 'text-[#00FF00]'}`} />
              <span>Muro de Documentos</span>
            </button>
          </>
        )}

        {!esEmpleado && (
          <>
            <button
              id="nav-solicitudes"
              onClick={() => handleNav('solicitudes')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                currentView === 'solicitudes'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <ClipboardList className={`w-4 h-4 shrink-0 ${currentView === 'solicitudes' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
                <span className="truncate">Solicitudes & Permisos</span>
              </div>
              {pendingRequestsCount > 0 && (
                <span
                  id="badge-solicitudes-pendientes"
                  className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-[#00FF00] text-[#18235C] shadow-2xs animate-pulse"
                  title={`${pendingRequestsCount} solicitud(es) pendientes por aprobar`}
                >
                  {pendingRequestsCount}
                </span>
              )}
            </button>

            <button
              id="nav-incapacidades"
              onClick={() => handleNav('incapacidades')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                currentView === 'incapacidades' || currentView === 'control-incapacidades'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Stethoscope className={`w-4 h-4 shrink-0 ${currentView === 'incapacidades' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
                <span className="truncate">Control de Incapacidades</span>
              </div>
              <span
                className="px-1.5 py-0.5 text-[9px] font-bold rounded bg-amber-400/20 text-[#FDE68A]"
                title="Normatividad CST & Ausentismo Res. 0312"
              >
                CST
              </span>
            </button>
            <button
              id="nav-contratacion"
              onClick={() => handleNav('contratacion')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                currentView === 'contratacion'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <FileText className={`w-4 h-4 shrink-0 ${currentView === 'contratacion' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
              <span className="truncate">Contratación y Otrosí</span>
            </button>
          </>
        )}

        {esEmpleado && (
          <>
            {(tienePermiso('nomina') || tienePermiso('epps') || tienePermiso('solicitudes') || tienePermiso('vacaciones')) && (
              <div className="text-[11px] font-bold text-[#8FA7D6] uppercase tracking-wider px-3 pt-3 pb-1">
                Mis Servicios & Pagos
              </div>
            )}

            <button
              id="nav-solicitudes-empleado"
              onClick={() => handleNav('solicitudes')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                currentView === 'solicitudes'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <ClipboardList className={`w-4 h-4 shrink-0 ${currentView === 'solicitudes' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
                <span className="truncate">Mis Solicitudes</span>
              </div>
              {pendingRequestsCount > 0 && (
                <span
                  id="badge-solicitudes-pendientes-emp"
                  className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-[#00FF00] text-[#18235C] shadow-2xs"
                  title={`${pendingRequestsCount} en revisión`}
                >
                  {pendingRequestsCount}
                </span>
              )}
            </button>

            {tienePermiso('nomina') && (
              <button
                id="nav-nomina-empleado"
                onClick={() => handleNav('nomina')}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                  currentView === 'nomina'
                    ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                    : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
                }`}
              >
                <FileDown className={`w-4 h-4 ${currentView === 'nomina' ? 'text-[#18235C]' : 'text-[#00FF00]'}`} />
                <span>Mi Desprendible de Pago</span>
              </button>
            )}

            <div className="text-[11px] font-bold text-[#8FA7D6] uppercase tracking-wider px-3 pt-3 pb-1">
              Mi Gestión Humana
            </div>

            <button
              id="nav-expediente-empleado"
              onClick={() => handleNav('empleados')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-left ${
                currentView === 'empleados'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <Users className={`w-4 h-4 ${currentView === 'empleados' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
              <span>Mi Expediente Digital</span>
            </button>

            <button
              id="nav-cargos-empleado"
              onClick={() => handleNav('cargos')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-left ${
                currentView === 'cargos'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <BookOpen className={`w-4 h-4 ${currentView === 'cargos' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
              <span>Mi Manual de Cargo</span>
            </button>

            <button
              id="nav-contratacion-empleado"
              onClick={() => handleNav('contratacion')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-left ${
                currentView === 'contratacion'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <FileText className={`w-4 h-4 ${currentView === 'contratacion' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
              <span>Mis Otrosí y Contratos</span>
            </button>

            <button
              id="nav-evaluaciones-empleado"
              onClick={() => handleNav('evaluaciones')}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-left ${
                currentView === 'evaluaciones'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <Award className={`w-4 h-4 ${currentView === 'evaluaciones' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
              <span>Mi Evaluación de Desempeño</span>
            </button>

            <button
              id="nav-firma-digital-empleado"
              onClick={() => handleNav('firma-digital')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
                currentView === 'firma-digital' || currentView === 'firma'
                  ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                  : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
              }`}
            >
              <PenTool className={`w-4 h-4 ${currentView === 'firma-digital' || currentView === 'firma' ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
              <span>Mi Firma Digital</span>
            </button>
          </>
        )}
      </nav>

      <div className="pt-3 mt-auto border-t border-[#8FA7D6]/20 space-y-2">
        <div className="bg-[#101740] p-2.5 rounded-lg border border-[#8FA7D6]/30">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00FF00] shrink-0" />
              <span className="text-xs font-semibold text-white truncate">
                {currentUser?.nombre || userName}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] text-[#8FA7D6] block truncate">
              {currentUser?.cargoNombre || userSubtitle}
            </span>
            <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-[#8FA7D6]/20 text-[#00FF00] font-bold shrink-0">
              {esAsesorExterno ? 'SOLO LECTURA' : rol.replace('_', ' ')}
            </span>
          </div>
        </div>

        {onLogout && (
          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 py-1.5 px-3 rounded-lg bg-[#8FA7D6]/10 hover:bg-rose-950/40 text-xs text-[#8FA7D6] hover:text-white transition-colors"
            title="Cerrar sesión segura del sistema"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span>Cerrar Sesión</span>
          </button>
        )}
      </div>
      </aside>
    </>
  );
};
