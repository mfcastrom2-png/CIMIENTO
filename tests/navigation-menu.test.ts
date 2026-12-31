import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildNavigationCategories,
  categoryHasAlertBadge,
  findCategoryIdForView,
  flattenNavigationItems,
  getPinnedNavigationItems,
  normalizeText,
  normalizeViewRoute,
  resolveNavigationBreadcrumb
} from '../src/components/navigation/navigationConfig';

describe('Navegación colapsable, categorías y búsqueda rápida', () => {
  it('normaliza texto removiendo tildes y mayúsculas', () => {
    expect(normalizeText('  Nómina y Prestación  ')).toBe('nomina y prestacion');
    expect(normalizeText('Capacitación')).toBe('capacitacion');
    expect(normalizeText(null)).toBe('');
  });

  it('normaliza alias de rutas conocidos y redirige portal a dashboard y documentos a muro', () => {
    expect(normalizeViewRoute('/portal')).toBe('dashboard');
    expect(normalizeViewRoute('/documentos')).toBe('muro');
    expect(normalizeViewRoute('/control-incapacidades')).toBe('incapacidades');
    expect(normalizeViewRoute('firma')).toBe('firma-digital');
    expect(normalizeViewRoute('saldos')).toBe('saldos-iniciales');
    expect(normalizeViewRoute('')).toBe('dashboard');
    expect(normalizeViewRoute('/vacaciones')).toBe('vacaciones');
  });

  it('construye categorías para superadmin sin duplicar incapacidades', () => {
    const categories = buildNavigationCategories({
      rolEfectivo: 'superadmin',
      permisos: [],
      pendingRequestsCount: 4
    });

    expect(categories.length).toBeGreaterThanOrEqual(5);
    const allItems = categories.flatMap(c => c.items);
    const incapacidadesMatches = allItems.filter(item => item.view === 'incapacidades');
    expect(incapacidadesMatches.length).toBe(1);
    expect(allItems.some(item => item.view === 'documentos')).toBe(false);

    const solicitudesItem = allItems.find(item => item.view === 'solicitudes');
    expect(solicitudesItem?.badge).toBe(4);
    expect(solicitudesItem?.badgeTone).toBe('alert');

    const solicitudesCat = categories.find(c => c.items.some(i => i.view === 'solicitudes'));
    expect(solicitudesCat).toBeDefined();
    expect(categoryHasAlertBadge(solicitudesCat!)).toBe(4);
  });

  it('construye categorías aisladas para empleado preservando módulos personales', () => {
    const categoriesBase = buildNavigationCategories({
      rolEfectivo: 'empleado',
      permisos: [],
      pendingRequestsCount: 2
    });

    const viewsBase = categoriesBase.flatMap(c => c.items.map(i => i.view));
    expect(viewsBase).toContain('solicitudes');
    expect(viewsBase).toContain('empleados');
    expect(viewsBase).toContain('cargos');
    expect(viewsBase).toContain('contratacion');
    expect(viewsBase).toContain('evaluaciones');
    expect(viewsBase).toContain('firma-digital');
    expect(viewsBase).toContain('capacitaciones');
    expect(viewsBase).not.toContain('auditoria');
    expect(viewsBase).not.toContain('usuarios');
    expect(viewsBase).not.toContain('empresa');
    expect(viewsBase).not.toContain('nomina');

    const categoriesConPermisos = buildNavigationCategories({
      rolEfectivo: 'empleado',
      permisos: ['nomina', 'vacaciones', 'epps-entrega', 'votaciones-sst'],
      pendingRequestsCount: 0
    });
    const viewsPerm = categoriesConPermisos.flatMap(c => c.items.map(i => i.view));
    expect(viewsPerm).toContain('nomina');
    expect(viewsPerm).toContain('vacaciones');
    expect(viewsPerm).toContain('epps');
    expect(viewsPerm).toContain('votaciones-sst');
  });

  it('construye menú para admin_gh, responsable_sst, lider_area y asesor_externo', () => {
    const roles = ['admin_gh', 'responsable_sst', 'lider_area', 'asesor_externo'] as const;
    for (const rol of roles) {
      const cats = buildNavigationCategories({ rolEfectivo: rol, permisos: [] });
      expect(cats.length).toBeGreaterThan(0);
      for (const cat of cats) {
        expect(cat.items.length).toBeGreaterThan(0);
      }
    }
  });

  it('resuelve breadcrumb y categoría activa sin incluir el Portal de Módulos ni Documentos Institucionales', () => {
    const pinned = getPinnedNavigationItems('superadmin');
    const categories = buildNavigationCategories({ rolEfectivo: 'superadmin', permisos: [] });

    expect(pinned.some(i => i.view === 'portal')).toBe(false);
    expect(resolveNavigationBreadcrumb('dashboard', pinned, categories)).toEqual({
      itemLabel: 'Dashboard'
    });
    expect(resolveNavigationBreadcrumb('portal', pinned, categories)).toEqual({
      itemLabel: 'Dashboard'
    });
    expect(resolveNavigationBreadcrumb('documentos', pinned, categories)).toEqual({
      itemLabel: 'Muro de Documentos'
    });

    const incBreadcrumb = resolveNavigationBreadcrumb('control-incapacidades', pinned, categories);
    expect(incBreadcrumb.categoryLabel).toBeTruthy();
    expect(incBreadcrumb.itemLabel).toMatch(/Incapacidades/i);

    const catId = findCategoryIdForView('control-incapacidades', categories);
    expect(catId).toBeTruthy();

    const flat = flattenNavigationItems(pinned, categories);
    expect(flat.length).toBe(pinned.length + categories.reduce((acc, c) => acc + c.items.length, 0));
  });

  it('mantiene etiquetas apropiadas para empleado en accesos fijados', () => {
    const pinnedEmp = getPinnedNavigationItems('empleado');
    const dashboard = pinnedEmp.find(i => i.view === 'dashboard');
    expect(dashboard?.label).toBe('Tablero de Anuncios');
  });

  it('verifica la eliminación de ModulosPortalView y DocumentosView y las animaciones de colapso en Sidebar y App', () => {
    const portalPath = path.resolve(process.cwd(), 'src/components/navigation/ModulosPortalView.tsx');
    expect(fs.existsSync(portalPath)).toBe(false);

    const documentosViewPath = path.resolve(process.cwd(), 'src/components/DocumentosView.tsx');
    expect(fs.existsSync(documentosViewPath)).toBe(false);

    const sidebarSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/Sidebar.tsx'),
      'utf-8'
    );
    expect(sidebarSource).toContain('cimiento_sidebar_collapsed');
    expect(sidebarSource).toContain('cimiento_sidebar_groups');
    expect(sidebarSource).toContain('PanelLeftClose');
    expect(sidebarSource).toContain('PanelLeftOpen');
    expect(sidebarSource).toContain('nav-dashboard');
    expect(sidebarSource).toContain('nav-muro');
    expect(sidebarSource).toContain('btn-colapsar-sidebar');
    expect(sidebarSource).toContain('btn-expandir-sidebar');
    expect(sidebarSource).toContain('sidebar-label-transition');
    expect(sidebarSource).toContain('animate-sidebar-flyout');
    expect(sidebarSource).toContain('transition-[width,transform]');
    expect(sidebarSource).not.toContain('nav-portal');

    const cssSource = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(cssSource).toContain('sidebar-flyout-in');
    expect(cssSource).toContain('.sidebar-label-transition');

    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSource).toContain('CommandPaletteModal');
    expect(appSource).toContain('cimiento_sidebar_collapsed');
    expect(appSource).toContain('btn-buscar-modulos');
    expect(appSource).toContain('btn-toggle-sidebar-header');
    expect(appSource).toContain("e.key.toLowerCase() === 'k'");
    expect(appSource).not.toContain('ModulosPortalView');
    expect(appSource).not.toContain('DocumentosView');
  });
});
