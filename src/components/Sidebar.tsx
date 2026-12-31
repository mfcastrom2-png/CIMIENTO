import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';
import { ConfiguracionEmpresa, Role, RolSistema, UsuarioSistema } from '../types';
import { CorporateLogo } from './CorporateLogo';
import { LogoCimientoComercial } from './logos/LogosModulos';
import {
  NavCategory,
  buildNavigationCategories,
  categoryHasAlertBadge,
  findCategoryIdForView,
  getPinnedNavigationItems,
  normalizeText,
  normalizeViewRoute
} from './navigation/navigationConfig';

const STORAGE_KEY_COLLAPSED = 'cimiento_sidebar_collapsed';
const STORAGE_KEY_GROUPS = 'cimiento_sidebar_groups';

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
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

interface FlyoutState {
  category: NavCategory;
  top: number;
  left: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentRole = 'admin',
  currentView,
  onNavigate,
  pendingRequestsCount = 0,
  userName = 'Dirección de Gestión Humana',
  userSubtitle = 'Organización',
  currentUser,
  onLogout,
  empresa,
  onCambiarModulo,
  isOpen = false,
  onClose,
  collapsed: controlledCollapsed,
  onToggleCollapse
}) => {
  const rolReal: RolSistema = currentUser?.rol || 'empleado';
  const esAdminReal = rolReal === 'superadmin' || rolReal === 'admin_gh';
  const esAsesorExterno = rolReal === 'asesor_externo';
  const rol: RolSistema = esAdminReal
    ? currentRole === 'empleado'
      ? 'empleado'
      : rolReal
    : rolReal;
  const permisos = currentUser?.permisos || [];

  // Estado colapsado en escritorio (controlado desde App o interno con persistencia local)
  const [internalCollapsed, setInternalCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_COLLAPSED) === 'true';
    } catch {
      return false;
    }
  });

  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

  const handleToggleCollapse = () => {
    if (onToggleCollapse) {
      onToggleCollapse();
      return;
    }
    setInternalCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY_COLLAPSED, String(next));
      } catch {
        // ignorar si localStorage no está disponible
      }
      return next;
    });
  };

  // Fuente única de verdad de navegación (categorías acordeón y accesos fijados)
  const pinnedItems = useMemo(() => getPinnedNavigationItems(rol), [rol]);
  const categories = useMemo(
    () =>
      buildNavigationCategories({
        rolEfectivo: rol,
        permisos,
        pendingRequestsCount
      }),
    [rol, permisos, pendingRequestsCount]
  );

  // Buscador compacto dentro del menú expandido
  const [menuSearch, setMenuSearch] = useState('');

  const filteredCategories = useMemo(() => {
    const q = normalizeText(menuSearch);
    if (!q) return categories;
    return categories
      .map(cat => {
        const matchCat = normalizeText(cat.label).includes(q);
        const matchingItems = matchCat
          ? cat.items
          : cat.items.filter(
              item =>
                normalizeText(item.label).includes(q) ||
                normalizeText(item.description).includes(q)
            );
        return { ...cat, items: matchingItems };
      })
      .filter(cat => cat.items.length > 0);
  }, [categories, menuSearch]);

  const activeCategoryId = useMemo(
    () => findCategoryIdForView(currentView, categories),
    [currentView, categories]
  );

  // Grupos expandidos del acordeón (persistidos en localStorage)
  const [expandedGroups, setExpandedGroups] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_GROUPS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return ['gestion-humana', 'solicitudes-servicios', 'servicios', 'gestion-personal'];
  });

  // Abrir automáticamente la categoría que contiene la ruta actual
  useEffect(() => {
    if (!activeCategoryId) return;
    setExpandedGroups(prev => {
      if (prev.includes(activeCategoryId)) return prev;
      const next = [...prev, activeCategoryId];
      try {
        localStorage.setItem(STORAGE_KEY_GROUPS, JSON.stringify(next));
      } catch {
        // ignorar
      }
      return next;
    });
  }, [activeCategoryId]);

  const toggleGroup = (groupId: string) => {
    setExpandedGroups(prev => {
      const next = prev.includes(groupId)
        ? prev.filter(id => id !== groupId)
        : [...prev, groupId];
      try {
        localStorage.setItem(STORAGE_KEY_GROUPS, JSON.stringify(next));
      } catch {
        // ignorar
      }
      return next;
    });
  };

  // Menú flotante (flyout) cuando la barra lateral está colapsada en escritorio
  const [flyout, setFlyout] = useState<FlyoutState | null>(null);
  const closeFlyoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelCloseFlyout = () => {
    if (closeFlyoutTimerRef.current) {
      clearTimeout(closeFlyoutTimerRef.current);
      closeFlyoutTimerRef.current = null;
    }
  };

  const scheduleCloseFlyout = () => {
    cancelCloseFlyout();
    closeFlyoutTimerRef.current = setTimeout(() => setFlyout(null), 160);
  };

  const openFlyoutFor = (category: NavCategory, el: HTMLElement) => {
    if (!isCollapsed) return;
    cancelCloseFlyout();
    const rect = el.getBoundingClientRect();
    const maxHeight = window.innerHeight - 16;
    const estimatedHeight = Math.min(category.items.length * 44 + 52, maxHeight);
    const top = Math.max(8, Math.min(rect.top, window.innerHeight - estimatedHeight - 8));
    setFlyout({
      category,
      top,
      left: rect.right + 8
    });
  };

  useEffect(() => {
    if (!isCollapsed) {
      setFlyout(null);
    }
  }, [isCollapsed]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFlyout(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      cancelCloseFlyout();
    };
  }, []);

  const handleNav = (view: string) => {
    onNavigate(view);
    setFlyout(null);
    setMenuSearch('');
    onClose?.();
  };

  const currentNorm = normalizeViewRoute(currentView);
  const esVistaActiva = (view: string) => normalizeViewRoute(view) === currentNorm;

  const nombreComercial = empresa?.nombreComercial || 'Organización';
  const razonSocial = empresa?.razonSocial || nombreComercial;
  const esEmpleado = rol === 'empleado';

  // En móvil (isOpen === true) siempre mostrar versión expandida legible
  const compact = isCollapsed && !isOpen;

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
        aria-label="Menú principal"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] h-[100dvh] bg-[#18235C] text-white flex flex-col shrink-0 select-none border-r border-[#101740] shadow-2xl overflow-x-hidden px-3 py-3 transition-[width,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:static lg:z-auto lg:max-w-none lg:h-full lg:shadow-none lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        } ${isCollapsed ? 'lg:w-[72px]' : 'lg:w-64'}`}
      >
        {/* Cabecera móvil */}
        <div className="flex items-center justify-between lg:hidden pb-3 mb-2 border-b border-[#8FA7D6]/20">
          <span className="text-xs font-bold uppercase tracking-wider text-[#8FA7D6]">
            Menú de Navegación
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú"
            className="min-w-[40px] min-h-[40px] rounded-lg bg-[#101740] hover:bg-[#8FA7D6]/20 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cabecera institucional + botón de colapso (escritorio) */}
        <div className="pb-3 border-b border-[#8FA7D6]/20 mb-2.5 space-y-2">
          <div className="flex items-center justify-between gap-1.5 min-h-[44px]">
            <button
              type="button"
              onClick={compact ? handleToggleCollapse : undefined}
              title={compact ? 'Expandir menú lateral' : nombreComercial}
              aria-label={compact ? 'Expandir menú lateral' : nombreComercial}
              className={`bg-white rounded-xl border border-slate-200 shadow-sm flex items-center justify-center overflow-hidden transition-[width,padding,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                compact
                  ? 'w-11 h-10 p-1.5 mx-auto cursor-pointer hover:ring-2 hover:ring-[#00FF00]/60'
                  : 'flex-1 min-w-0 h-11 px-2.5 py-1.5 cursor-default'
              }`}
            >
              <CorporateLogo
                logoUrl={empresa?.identidadVisual?.logoUrl}
                nombreComercial={nombreComercial}
                size="sm"
                imageClassName={`w-auto max-w-full object-contain transition-[max-height] duration-300 ${
                  compact ? 'max-h-7' : 'max-h-8'
                }`}
              />
            </button>

            <button
              type="button"
              id={compact ? 'btn-expandir-sidebar' : 'btn-colapsar-sidebar'}
              onClick={handleToggleCollapse}
              title={compact ? 'Expandir panel de menú' : 'Contraer a solo íconos'}
              aria-label={compact ? 'Expandir panel de menú' : 'Contraer a solo íconos'}
              className={`hidden lg:flex rounded-lg bg-[#101740] hover:bg-[#8FA7D6]/25 border border-[#8FA7D6]/30 text-[#8FA7D6] hover:text-white items-center justify-center shrink-0 transition-[width,opacity,margin] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer overflow-hidden ${
                compact ? 'w-0 opacity-0 pointer-events-none border-0' : 'w-8 h-8 opacity-100'
              }`}
            >
              <PanelLeftClose className="w-4 h-4 shrink-0" />
            </button>
          </div>

          {/* Botón rápido de expandir cuando está en modo solo íconos */}
          <div
            className={`hidden lg:grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              compact ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
            }`}
          >
            <div className="overflow-hidden">
              <button
                type="button"
                id={compact ? 'btn-expandir-sidebar-rail' : undefined}
                onClick={handleToggleCollapse}
                title="Expandir panel de menú"
                aria-label="Expandir panel de menú"
                className="w-full h-9 rounded-lg bg-[#101740] hover:bg-[#8FA7D6]/25 border border-[#8FA7D6]/30 text-[#8FA7D6] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>

          {/* Nombre institucional con colapso suave */}
          <div
            className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              compact ? 'grid-rows-[0fr] opacity-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100'
            }`}
          >
            <div className="overflow-hidden min-w-0 px-0.5">
              <span
                className="text-xs font-bold tracking-wide text-white block leading-tight truncate"
                title={nombreComercial}
              >
                {nombreComercial}
              </span>
              <span
                className="text-[10px] text-[#8FA7D6] tracking-wider font-medium block leading-tight truncate"
                title={razonSocial}
              >
                {razonSocial}
              </span>
            </div>
          </div>

          {/* Selector Cimiento Comercial con ícono anclado */}
          {(rolReal === 'superadmin' || rolReal === 'admin_gh' || esAsesorExterno) && onCambiarModulo && (
            <button
              type="button"
              onClick={onCambiarModulo}
              title={
                compact
                  ? 'Cambiar a Cimiento Comercial'
                  : esAsesorExterno
                  ? 'Consultar Cimiento Comercial (Solo Lectura)'
                  : 'Ingresar a la terminal de gestión comercial'
              }
              aria-label="Cambiar a Cimiento Comercial"
              className="w-full h-9 px-3.5 rounded-xl bg-gradient-to-r from-[#F59E0B]/20 via-[#D97706]/20 to-[#B45309]/20 hover:from-[#F59E0B]/30 hover:to-[#D97706]/30 border border-[#F59E0B]/40 text-[#FDE68A] text-[11px] font-bold flex items-center transition-colors cursor-pointer overflow-hidden"
            >
              <span className="w-5 h-5 flex items-center justify-center shrink-0">
                <LogoCimientoComercial size={16} />
              </span>
              <span
                className={`sidebar-label-transition flex items-center justify-between flex-1 min-w-0 ${
                  compact ? 'max-w-0 opacity-0 ml-0' : 'max-w-[180px] opacity-100 ml-2'
                }`}
              >
                <span className="truncate">Cimiento Comercial</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 ml-1" />
              </span>
            </button>
          )}
        </div>

        {/* Buscador rápido dentro del menú con colapso vertical suave */}
        <div
          className={`grid transition-[grid-template-rows,opacity,margin] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            compact ? 'grid-rows-[0fr] opacity-0 mb-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100 mb-2.5'
          }`}
        >
          <div className="overflow-hidden">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8FA7D6] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={menuSearch}
                onChange={e => setMenuSearch(e.target.value)}
                placeholder="Filtrar menú..."
                aria-label="Filtrar opciones del menú"
                tabIndex={compact ? -1 : 0}
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#101740] border border-[#8FA7D6]/25 text-xs text-white placeholder:text-[#8FA7D6]/70 focus:outline-none focus:border-[#00FF00]/60"
              />
              {menuSearch && (
                <button
                  type="button"
                  onClick={() => setMenuSearch('')}
                  aria-label="Limpiar filtro"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8FA7D6] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Navegación principal */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden space-y-1">
          {/* Accesos generales fijados (íconos anclados con etiquetas deslizables) */}
          <div className="space-y-1 pb-2 mb-2 border-b border-[#8FA7D6]/20">
            {pinnedItems.map(item => {
              const Icon = item.icon;
              const activa = esVistaActiva(item.view);
              const navId = item.view === 'dashboard' ? 'nav-dashboard' : 'nav-muro';

              return (
                <button
                  key={item.id}
                  id={navId}
                  type="button"
                  onClick={() => handleNav(item.view)}
                  title={compact ? item.label : undefined}
                  aria-label={item.label}
                  className={`w-full h-10 px-3.5 rounded-lg flex items-center text-[13px] transition-colors text-left cursor-pointer overflow-hidden ${
                    activa
                      ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                      : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white font-medium'
                  }`}
                >
                  <span className="w-5 h-5 flex items-center justify-center shrink-0">
                    <Icon
                      className={`w-4 h-4 ${
                        activa
                          ? 'text-[#18235C]'
                          : item.view === 'muro'
                          ? 'text-[#00FF00]'
                          : 'text-[#8FA7D6]'
                      }`}
                    />
                  </span>
                  <span
                    className={`sidebar-label-transition truncate ${
                      compact ? 'max-w-0 opacity-0 ml-0' : 'max-w-[180px] opacity-100 ml-2.5'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Categorías acordeón (expandido) o íconos con menú flotante (colapsado) */}
          {!compact && filteredCategories.length === 0 ? (
            <div className="px-3 py-6 text-center text-[11px] text-[#8FA7D6]">
              Sin módulos que coincidan con “{menuSearch}”.
            </div>
          ) : (
            <div className="space-y-1">
              {(compact ? categories : filteredCategories).map(cat => {
                const CatIcon = cat.icon;
                const isExpanded =
                  !compact &&
                  (menuSearch.trim().length > 0 || expandedGroups.includes(cat.id));
                const tieneActivo = activeCategoryId === cat.id;
                const alertas = categoryHasAlertBadge(cat);
                const abiertoEnFlyout = compact && flyout?.category.id === cat.id;

                return (
                  <div key={cat.id} className="rounded-lg">
                    <button
                      type="button"
                      id={`nav-group-${cat.id}`}
                      aria-expanded={compact ? abiertoEnFlyout : isExpanded}
                      aria-label={cat.label}
                      onMouseEnter={compact ? e => openFlyoutFor(cat, e.currentTarget) : undefined}
                      onMouseLeave={compact ? scheduleCloseFlyout : undefined}
                      onClick={e => {
                        if (compact) {
                          if (abiertoEnFlyout) {
                            setFlyout(null);
                          } else {
                            openFlyoutFor(cat, e.currentTarget);
                          }
                        } else {
                          toggleGroup(cat.id);
                        }
                      }}
                      className={`relative w-full h-10 px-3.5 rounded-lg flex items-center text-left transition-colors cursor-pointer overflow-hidden ${
                        compact && (tieneActivo || abiertoEnFlyout)
                          ? 'bg-[#8FA7D6]/25 text-white ring-1 ring-[#00FF00]/50'
                          : tieneActivo && !isExpanded
                          ? 'bg-[#8FA7D6]/20 text-white'
                          : 'text-[#8FA7D6] hover:bg-[#8FA7D6]/12 hover:text-white'
                      }`}
                    >
                      <span className="w-5 h-5 flex items-center justify-center shrink-0">
                        <CatIcon
                          className={`w-4 h-4 transition-colors ${
                            tieneActivo ? 'text-[#00FF00]' : 'text-[#8FA7D6]'
                          }`}
                        />
                      </span>

                      {compact && alertas > 0 && (
                        <span
                          className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#00FF00]"
                          aria-hidden="true"
                        />
                      )}

                      <span
                        className={`sidebar-label-transition flex items-center justify-between flex-1 min-w-0 ${
                          compact ? 'max-w-0 opacity-0 ml-0' : 'max-w-[190px] opacity-100 ml-2.5'
                        }`}
                      >
                        <span className="text-[11px] font-bold uppercase tracking-wider truncate">
                          {cat.label}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0 ml-1">
                          {alertas > 0 && !isExpanded && (
                            <span className="px-1.5 py-0.5 text-[9px] font-extrabold rounded-full bg-[#00FF00] text-[#18235C]">
                              {alertas}
                            </span>
                          )}
                          <ChevronRight
                            className={`w-3.5 h-3.5 text-[#8FA7D6] transition-transform duration-200 ${
                              isExpanded ? 'rotate-90' : 'rotate-0'
                            }`}
                          />
                        </span>
                      </span>
                    </button>

                    {/* Contenido acordeón con transición fluida de altura */}
                    <div
                      className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                        isExpanded
                          ? 'grid-rows-[1fr] opacity-100'
                          : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                      }`}
                    >
                      <div className="overflow-hidden">
                        <div className="pl-2.5 pr-0.5 py-1 space-y-0.5 border-l border-[#8FA7D6]/20 ml-5">
                          {cat.items.map(item => {
                            const ItemIcon = item.icon;
                            const activa = esVistaActiva(item.view);
                            const itemDomId =
                              item.view === 'solicitudes'
                                ? esEmpleado
                                  ? 'nav-solicitudes-empleado'
                                  : 'nav-solicitudes'
                                : `nav-${item.id}`;

                            return (
                              <button
                                key={item.id}
                                id={itemDomId}
                                type="button"
                                tabIndex={isExpanded ? 0 : -1}
                                onClick={() => handleNav(item.view)}
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[12.5px] transition-colors text-left cursor-pointer ${
                                  activa
                                    ? 'bg-[#8FA7D6] text-[#18235C] font-bold shadow-xs'
                                    : 'text-white/85 hover:bg-[#8FA7D6]/15 hover:text-white'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <ItemIcon
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      activa ? 'text-[#18235C]' : 'text-[#8FA7D6]'
                                    }`}
                                  />
                                  <span className="truncate">{item.label}</span>
                                </div>
                                {item.badge !== undefined && (
                                  <span
                                    id={
                                      item.view === 'solicitudes'
                                        ? esEmpleado
                                          ? 'badge-solicitudes-pendientes-emp'
                                          : 'badge-solicitudes-pendientes'
                                        : undefined
                                    }
                                    className={`px-1.5 py-0.5 text-[9.5px] font-extrabold rounded-full shrink-0 ${
                                      item.badgeTone === 'alert'
                                        ? 'bg-[#00FF00] text-[#18235C]'
                                        : 'bg-white/15 text-white'
                                    }`}
                                  >
                                    {item.badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </nav>

        {/* Pie: usuario y cierre de sesión con colapso suave */}
        <div className="pt-3 mt-2 border-t border-[#8FA7D6]/20 space-y-2">
          <div
            title={
              compact
                ? `${currentUser?.nombre || userName} (${esAsesorExterno ? 'Solo Lectura' : rol.replace('_', ' ')})`
                : undefined
            }
            className="w-full h-11 px-3.5 rounded-lg bg-[#101740] border border-[#8FA7D6]/30 flex items-center overflow-hidden"
          >
            <span className="w-5 h-5 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-[#00FF00]" />
            </span>
            <div
              className={`sidebar-label-transition flex-1 min-w-0 ${
                compact ? 'max-w-0 opacity-0 ml-0' : 'max-w-[180px] opacity-100 ml-2.5'
              }`}
            >
              <span className="text-xs font-semibold text-white truncate block leading-tight">
                {currentUser?.nombre || userName}
              </span>
              <div className="flex items-center justify-between gap-1.5 mt-0.5">
                <span className="text-[10px] text-[#8FA7D6] block truncate leading-tight">
                  {currentUser?.cargoNombre || userSubtitle}
                </span>
                <span className="text-[8.5px] uppercase font-mono px-1 py-0.5 rounded bg-[#8FA7D6]/20 text-[#00FF00] font-bold shrink-0 leading-none">
                  {esAsesorExterno ? 'LECTURA' : rol.replace('_', ' ')}
                </span>
              </div>
            </div>
          </div>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={compact ? 'Cerrar Sesión' : 'Cerrar sesión segura del sistema'}
              aria-label="Cerrar Sesión"
              className="w-full h-9 px-3.5 rounded-lg bg-[#8FA7D6]/10 hover:bg-rose-950/45 text-xs text-[#8FA7D6] hover:text-white flex items-center transition-colors cursor-pointer overflow-hidden"
            >
              <span className="w-5 h-5 flex items-center justify-center shrink-0">
                <LogOut className="w-4 h-4 text-rose-400" />
              </span>
              <span
                className={`sidebar-label-transition truncate ${
                  compact ? 'max-w-0 opacity-0 ml-0' : 'max-w-[160px] opacity-100 ml-2.5'
                }`}
              >
                Cerrar Sesión
              </span>
            </button>
          )}
        </div>
      </aside>

      {/* Menú flotante lateral cuando el panel está contraído en escritorio */}
      {compact && flyout && (
        <div
          style={{ top: flyout.top, left: flyout.left }}
          onMouseEnter={cancelCloseFlyout}
          onMouseLeave={scheduleCloseFlyout}
          className="animate-sidebar-flyout hidden lg:block fixed z-[60] w-64 bg-[#18235C] text-white rounded-xl border border-[#8FA7D6]/40 shadow-2xl p-2"
        >
          <div className="px-2.5 py-1.5 border-b border-[#8FA7D6]/20 mb-1 flex items-center gap-2">
            <flyout.category.icon className="w-3.5 h-3.5 text-[#00FF00]" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#8FA7D6]">
              {flyout.category.label}
            </span>
          </div>
          <div className="space-y-0.5 max-h-[65vh] overflow-y-auto">
            {flyout.category.items.map(item => {
              const ItemIcon = item.icon;
              const activa = esVistaActiva(item.view);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.view)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                    activa
                      ? 'bg-[#8FA7D6] text-[#18235C] font-bold'
                      : 'text-white/90 hover:bg-[#8FA7D6]/15 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ItemIcon className={`w-3.5 h-3.5 shrink-0 ${activa ? 'text-[#18235C]' : 'text-[#8FA7D6]'}`} />
                    <span className="truncate">{item.label}</span>
                  </div>
                  {item.badge !== undefined && (
                    <span className="px-1.5 py-0.5 text-[9.5px] font-extrabold rounded-full bg-[#00FF00] text-[#18235C] shrink-0">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
};
