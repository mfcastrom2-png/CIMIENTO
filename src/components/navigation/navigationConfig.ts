import {
  Award,
  BookOpen,
  ClipboardList,
  FileDown,
  FileText,
  GraduationCap,
  HardHat,
  LayoutDashboard,
  LucideIcon,
  Palmtree,
  PenTool,
  Receipt,
  Settings,
  Shield,
  Users,
  Vote
} from 'lucide-react';
import { RolSistema } from '../../types';
import { getVisiblePortalModules } from './portalModules';

export interface NavItem {
  id: string;
  label: string;
  description: string;
  view: string;
  icon: LucideIcon;
  badge?: string | number;
  badgeTone?: 'alert' | 'neutral';
}

export interface NavCategory {
  id: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
  items: NavItem[];
}

export interface BuildNavParams {
  rolEfectivo: RolSistema;
  permisos?: string[];
  pendingRequestsCount?: number;
}

export const VISTA_ETIQUETAS_BASE: Record<string, string> = {
  dashboard: 'Dashboard',
  muro: 'Muro de Documentos',
  'control-incapacidades': 'Control de Incapacidades',
  firma: 'Firma Digital'
};

export function normalizeText(value?: string | null): string {
  if (!value) return '';
  return value
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function normalizeViewRoute(view?: string | null): string {
  const clean = (view || '').replace(/^\/+/, '').trim();
  if (clean === 'portal') return 'dashboard';
  if (clean === 'documentos') return 'muro';
  if (clean === 'control-incapacidades') return 'incapacidades';
  if (clean === 'firma') return 'firma-digital';
  if (clean === 'saldos') return 'saldos-iniciales';
  return clean || 'dashboard';
}

export function buildNavigationCategories({
  rolEfectivo,
  permisos = [],
  pendingRequestsCount = 0
}: BuildNavParams): NavCategory[] {
  const safePermisos = Array.isArray(permisos) ? permisos : [];
  const tienePermisoEmp = (mod: string) => {
    if (mod === 'epps' && (safePermisos.includes('epps-entrega') || safePermisos.includes('epps-inventario'))) {
      return true;
    }
    return safePermisos.includes(mod);
  };

  if (rolEfectivo === 'empleado') {
    const serviciosItems: NavItem[] = [
      {
        id: 'emp-solicitudes',
        label: 'Mis Solicitudes',
        description: 'Permisos, licencias, incapacidades y trámites.',
        view: 'solicitudes',
        icon: ClipboardList,
        badge: pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
        badgeTone: 'alert'
      }
    ];

    if (tienePermisoEmp('nomina')) {
      serviciosItems.push({
        id: 'emp-nomina',
        label: 'Mi Desprendible de Pago',
        description: 'Consulta y descarga tus recibos de nómina.',
        view: 'nomina',
        icon: FileDown
      });
    }

    if (tienePermisoEmp('vacaciones')) {
      serviciosItems.push({
        id: 'emp-vacaciones',
        label: 'Mis Vacaciones',
        description: 'Saldos, programación y disfrute de descansos.',
        view: 'vacaciones',
        icon: Palmtree
      });
    }

    if (tienePermisoEmp('epps')) {
      serviciosItems.push({
        id: 'emp-epps',
        label: 'Mis Dotaciones y EPPs',
        description: 'Seguimiento de entregas y dotación asignada.',
        view: 'epps',
        icon: HardHat
      });
    }

    if (tienePermisoEmp('votaciones-sst')) {
      serviciosItems.push({
        id: 'emp-votaciones',
        label: 'Votaciones y Comités',
        description: 'COPASST y Comité de Convivencia.',
        view: 'votaciones-sst',
        icon: Vote
      });
    }

    const gestionItems: NavItem[] = [
      {
        id: 'emp-expediente',
        label: 'Mi Expediente Digital',
        description: 'Datos personales, historial y documentos laborales.',
        view: 'empleados',
        icon: Users
      },
      {
        id: 'emp-cargos',
        label: 'Mi Manual de Cargo',
        description: 'Funciones, responsabilidades y perfil de tu cargo.',
        view: 'cargos',
        icon: BookOpen
      },
      {
        id: 'emp-contratacion',
        label: 'Mis Otrosí y Contratos',
        description: 'Consulta, firma digital y descarga de Otrosí.',
        view: 'contratacion',
        icon: FileText
      },
      {
        id: 'emp-evaluaciones',
        label: 'Mi Evaluación de Desempeño',
        description: 'Calificaciones, metas y plan de desarrollo.',
        view: 'evaluaciones',
        icon: Award
      },
      {
        id: 'emp-firma',
        label: 'Mi Firma Digital',
        description: 'Gestiona tu firma electrónica institucional.',
        view: 'firma-digital',
        icon: PenTool
      }
    ];

    const formacionItems: NavItem[] = [];
    if (tienePermisoEmp('capacitaciones') || true) {
      formacionItems.push({
        id: 'emp-capacitaciones',
        label: 'Mis Capacitaciones',
        description: 'Asistencia, evaluaciones y constancias SST.',
        view: 'capacitaciones',
        icon: GraduationCap
      });
    }

    return [
      {
        id: 'servicios',
        label: 'Mis Servicios y Pagos',
        shortLabel: 'Servicios',
        icon: ClipboardList,
        items: serviciosItems
      },
      {
        id: 'gestion-personal',
        label: 'Mi Gestión Humana',
        shortLabel: 'Mi Perfil',
        icon: Users,
        items: gestionItems
      },
      {
        id: 'formacion',
        label: 'Formación y Competencias',
        shortLabel: 'Formación',
        icon: GraduationCap,
        items: formacionItems
      }
    ].filter(cat => cat.items.length > 0);
  }

  // Perfiles administrativos, SST, líderes y asesor externo:
  // Fuente única de verdad desde getVisiblePortalModules
  const modulos = getVisiblePortalModules(rolEfectivo, safePermisos);
  const tieneIncapacidadesEnFinanzas = modulos.finanzas.some(m => m.enlace === 'incapacidades');

  const mapear = (lista: typeof modulos.gestionHumana, omitirEnlaces: string[] = []): NavItem[] =>
    lista
      .filter(m => !omitirEnlaces.includes(m.enlace))
      .map(m => {
        const esSolicitud = m.enlace === 'solicitudes';
        return {
          id: m.id,
          label: m.titulo,
          description: m.descripcion,
          view: m.enlace,
          icon: m.icono,
          badge: esSolicitud && pendingRequestsCount > 0 ? pendingRequestsCount : undefined,
          badgeTone: esSolicitud && pendingRequestsCount > 0 ? 'alert' : 'neutral'
        };
      });

  const categorias: NavCategory[] = [
    {
      id: 'gestion-humana',
      label: 'Gestión Humana',
      shortLabel: 'GH',
      icon: Users,
      items: mapear(modulos.gestionHumana)
    },
    {
      id: 'solicitudes-servicios',
      label: 'Solicitudes y Trámites',
      shortLabel: 'Trámites',
      icon: ClipboardList,
      items: mapear(modulos.solicitudes)
    },
    {
      id: 'nomina-prestaciones',
      label: 'Nómina y Compensación',
      shortLabel: 'Nómina',
      icon: Receipt,
      items: mapear(modulos.finanzas)
    },
    {
      id: 'seguridad-sst',
      label: 'Seguridad y Salud (SST)',
      shortLabel: 'SST',
      icon: Shield,
      // Evita duplicar "Control de Incapacidades" si ya aparece en Nómina y Compensación
      items: mapear(modulos.sst, tieneIncapacidadesEnFinanzas ? ['incapacidades'] : [])
    },
    {
      id: 'formacion',
      label: 'Formación y Evaluaciones',
      shortLabel: 'Formación',
      icon: GraduationCap,
      items: mapear(modulos.capacitacion)
    },
    {
      id: 'documentacion',
      label: 'Documentos y Firmas',
      shortLabel: 'Docs',
      icon: FileText,
      items: mapear(modulos.documentos)
    },
    {
      id: 'administracion',
      label: 'Administración y Control',
      shortLabel: 'Admin',
      icon: Settings,
      items: mapear(modulos.administracion)
    }
  ];

  return categorias.filter(cat => cat.items.length > 0);
}

export function getPinnedNavigationItems(rolEfectivo: RolSistema): NavItem[] {
  const esEmpleado = rolEfectivo === 'empleado';
  return [
    {
      id: 'pinned-dashboard',
      label: esEmpleado ? 'Tablero de Anuncios' : 'Dashboard',
      description: esEmpleado ? 'Comunicados y novedades institucionales.' : 'Resumen ejecutivo e indicadores principales.',
      view: 'dashboard',
      icon: LayoutDashboard
    },
    {
      id: 'pinned-muro',
      label: 'Muro de Documentos',
      description: 'Políticas, reglamentos y circulares publicadas.',
      view: 'muro',
      icon: BookOpen
    }
  ];
}

export function flattenNavigationItems(
  pinned: NavItem[],
  categories: NavCategory[]
): Array<NavItem & { categoryLabel: string }> {
  const result: Array<NavItem & { categoryLabel: string }> = pinned.map(item => ({
    ...item,
    categoryLabel: 'General'
  }));
  categories.forEach(cat => {
    cat.items.forEach(item => {
      result.push({
        ...item,
        categoryLabel: cat.label
      });
    });
  });
  return result;
}

export function resolveNavigationBreadcrumb(
  currentView: string,
  pinned: NavItem[],
  categories: NavCategory[]
): { categoryLabel?: string; itemLabel: string } {
  const normalized = normalizeViewRoute(currentView);
  const pinnedMatch = pinned.find(item => normalizeViewRoute(item.view) === normalized);
  if (pinnedMatch) {
    return { itemLabel: pinnedMatch.label };
  }
  for (const cat of categories) {
    const match = cat.items.find(item => normalizeViewRoute(item.view) === normalized);
    if (match) {
      return { categoryLabel: cat.label, itemLabel: match.label };
    }
  }
  return { itemLabel: VISTA_ETIQUETAS_BASE[currentView] || 'Inicio' };
}

export function findCategoryIdForView(currentView: string, categories: NavCategory[]): string | null {
  const normalized = normalizeViewRoute(currentView);
  const found = categories.find(cat =>
    cat.items.some(item => normalizeViewRoute(item.view) === normalized)
  );
  return found?.id || null;
}

export function categoryHasAlertBadge(category: NavCategory): number {
  return category.items.reduce((acc, item) => {
    if (item.badgeTone === 'alert' && typeof item.badge === 'number') {
      return acc + item.badge;
    }
    return acc;
  }, 0);
}
