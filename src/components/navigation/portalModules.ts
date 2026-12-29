import {
  Briefcase,
  BookOpen,
  ClipboardList,
  Shield,
  BarChart3,
  Users,
  Building2,
  FileCheck2,
  Palmtree,
  FileText,
  Mail,
  UserCog,
  Database,
  QrCode,
  PenTool,
  Receipt,
  Scale,
  Lock,
  Vote,
  HardHat,
  Award,
  GraduationCap,
  Stethoscope,
  Camera,
  LucideIcon
} from 'lucide-react';
import type { RolSistema } from '../../types';

export interface PortalModule {
  id: string;
  titulo: string;
  descripcion: string;
  icono: LucideIcon;
  enlace: string;
  color: 'primary' | 'secondary' | 'accent' | 'success' | 'warning' | 'danger';
  requierePermiso?: string;
  rolesAutorizados?: RolSistema[];
  badge?: string;
  esAdmin?: boolean;
}

export const MODULOS_GESTION_HUMANA: PortalModule[] = [
  {
    id: 'expedientes',
    titulo: 'Expedientes Digitales',
    descripcion: 'Gestión 360° de colaboradores.',
    icono: Users,
    enlace: 'empleados',
    color: 'primary',
    requierePermiso: 'empleados'
  },
  {
    id: 'manual-cargos',
    titulo: 'Manual de Cargos',
    descripcion: 'Fichas y perfiles por competencias.',
    icono: BookOpen,
    enlace: 'cargos',
    color: 'primary',
    requierePermiso: 'cargos'
  },
  {
    id: 'estructura',
    titulo: 'Estructura Organizacional',
    descripcion: 'Diseño y análisis jerárquico.',
    icono: Briefcase,
    enlace: 'estructura',
    color: 'secondary',
    requierePermiso: 'estructura',
    rolesAutorizados: ['superadmin', 'admin_gh', 'lider_area', 'responsable_sst', 'asesor_externo']
  },
  {
    id: 'contratacion',
    titulo: 'Contratación y Otrosí',
    descripcion: 'Plantillas legales editables y generación de Otrosí.',
    icono: FileText,
    enlace: 'contratacion',
    color: 'primary',
    requierePermiso: 'contratacion'
  },
  {
    id: 'evaluaciones',
    titulo: 'Evaluaciones & Desempeño',
    descripcion: 'Gestión de competencias y rendimiento.',
    icono: ClipboardList,
    enlace: 'evaluaciones',
    color: 'accent',
    requierePermiso: 'evaluaciones'
  }
];

export const MODULOS_SST: PortalModule[] = [
  {
    id: 'sg-sst',
    titulo: 'Sistema SG-SST',
    descripcion: 'Conformidad Res. 0312 (21 Estándares).',
    icono: Shield,
    enlace: 'sst',
    color: 'primary',
    requierePermiso: 'sst',
    badge: '21'
  },
  {
    id: 'indicadores-sst',
    titulo: 'Indicadores SG-SST',
    descripcion: 'Seguimiento PHVA y métricas.',
    icono: BarChart3,
    enlace: 'indicadores-sst',
    color: 'secondary',
    requierePermiso: 'indicadores-sst',
    badge: 'PHVA'
  },
  {
    id: 'matriz-riesgos',
    titulo: 'Matriz de Riesgos',
    descripcion: 'Mapeo GTC 45 y control.',
    icono: Building2,
    enlace: 'matriz-gtc45',
    color: 'accent',
    requierePermiso: 'matriz-gtc45',
    badge: 'GTC 45'
  },
  {
    id: 'examenes',
    titulo: 'Exámenes Médicos',
    descripcion: 'Seguimiento ocupacional y salud.',
    icono: FileCheck2,
    enlace: 'sst-examenes',
    color: 'success',
    requierePermiso: 'sst-examenes'
  },
  {
    id: 'epps',
    titulo: 'Inventario de EPPs',
    descripcion: 'Gestión de equipos de protección.',
    icono: HardHat,
    enlace: 'epps',
    color: 'warning',
    requierePermiso: 'epps',
    badge: 'Almacén'
  },
  {
    id: 'votaciones-sst',
    titulo: 'Votaciones & Comités',
    descripcion: 'COPASST y participación SST.',
    icono: Vote,
    enlace: 'votaciones-sst',
    color: 'primary',
    requierePermiso: 'votaciones-sst',
    badge: 'COPASST'
  },
  {
    id: 'incapacidades-sst',
    titulo: 'Control de Incapacidades',
    descripcion: 'Ausentismo laboral, días acumulados y reintegro.',
    icono: Stethoscope,
    enlace: 'incapacidades',
    color: 'warning',
    requierePermiso: 'incapacidades',
    badge: 'SST'
  }
];

export const MODULOS_FINANZAS_COMPENSACION: PortalModule[] = [
  {
    id: 'nomina',
    titulo: 'Nómina y Prestaciones',
    descripcion: 'Gestión de liquidación y pagos.',
    icono: Receipt,
    enlace: 'nomina',
    color: 'primary',
    requierePermiso: 'nomina',
    esAdmin: true
  },
  {
    id: 'incapacidades',
    titulo: 'Control de Incapacidades',
    descripcion: 'Días acumulados, recobros EPS/ARL y reporte.',
    icono: Stethoscope,
    enlace: 'incapacidades',
    color: 'warning',
    requierePermiso: 'incapacidades',
    badge: 'CST'
  },
  {
    id: 'parametros-nomina',
    titulo: 'Parámetros de Nómina',
    descripcion: 'Configuración SMMLV y variables.',
    icono: Scale,
    enlace: 'parametros-nomina',
    color: 'secondary',
    requierePermiso: 'parametros-nomina',
    esAdmin: true,
    badge: 'SMMLV'
  },
  {
    id: 'saldos-iniciales',
    titulo: 'Saldos Iniciales',
    descripcion: 'Carga masiva de datos iniciales.',
    icono: Database,
    enlace: 'saldos-iniciales',
    color: 'accent',
    requierePermiso: 'saldos-iniciales',
    esAdmin: true,
    badge: 'Carga'
  },
  {
    id: 'vacaciones',
    titulo: 'Control de Vacaciones',
    descripcion: 'Gestión de descansos y derechos.',
    icono: Palmtree,
    enlace: 'vacaciones',
    color: 'success',
    requierePermiso: 'vacaciones',
    badge: 'Art. 186'
  }
];

export const MODULOS_DOCUMENTOS_GOBERNANZA: PortalModule[] = [
  {
    id: 'documentos',
    titulo: 'Documentos Institucionales',
    descripcion: 'Repositorio y generador de documentos.',
    icono: FileText,
    enlace: 'documentos',
    color: 'primary',
    requierePermiso: 'documentos',
    esAdmin: true
  },
  {
    id: 'verificar-certificados',
    titulo: 'Verificar Certificados',
    descripcion: 'Auditoría de autenticidad documental.',
    icono: QrCode,
    enlace: 'verificar-certificados',
    color: 'warning',
    requierePermiso: 'documentos',
    esAdmin: true,
    badge: 'QR'
  },
  {
    id: 'escaner-contratos',
    titulo: 'Escáner QR de Contratos',
    descripcion: 'Validación por cámara contra hash en Firestore.',
    icono: Camera,
    enlace: 'escaner-contratos',
    color: 'success',
    requierePermiso: 'documentos',
    esAdmin: true,
    badge: 'Cámara'
  },
  {
    id: 'firma-digital',
    titulo: 'Estudio de Firma Digital',
    descripcion: 'Herramienta institucional de firmas.',
    icono: PenTool,
    enlace: 'firma-digital',
    color: 'accent',
    requierePermiso: 'documentos',
    esAdmin: true,
    badge: 'Ley 527'
  }
];

export const MODULOS_ADMINISTRACION: PortalModule[] = [
  {
    id: 'usuarios',
    titulo: 'Gestión de Usuarios',
    descripcion: 'Control de acceso y permisos.',
    icono: UserCog,
    enlace: 'usuarios',
    color: 'primary',
    requierePermiso: 'usuarios',
    esAdmin: true,
    badge: 'RBAC'
  },
  {
    id: 'buzon-correo',
    titulo: 'Buzón de Notificaciones',
    descripcion: 'Configuración SMTP y envíos.',
    icono: Mail,
    enlace: 'buzon-correo',
    color: 'secondary',
    requierePermiso: 'buzon-correo',
    esAdmin: true,
    badge: 'SMTP'
  },
  {
    id: 'auditoria',
    titulo: 'Auditoría & Trazabilidad',
    descripcion: 'Libro Mayor Inmutable (DIAN/CST).',
    icono: Lock,
    enlace: 'auditoria',
    color: 'danger',
    requierePermiso: 'auditoria',
    esAdmin: true,
    badge: 'Audit'
  },
  {
    id: 'empresa',
    titulo: 'Configuración Empresa',
    descripcion: 'Datos corporativos e identidad visual.',
    icono: Building2,
    enlace: 'empresa',
    color: 'primary',
    requierePermiso: 'empresa',
    esAdmin: true,
    badge: 'Empresa'
  }
];

export const MODULOS_CAPACITACION: PortalModule[] = [
  {
    id: 'capacitaciones',
    titulo: 'Capacitaciones',
    descripcion: 'Programa de formación y desarrollo.',
    icono: GraduationCap,
    enlace: 'capacitaciones',
    color: 'primary',
    requierePermiso: 'capacitaciones',
    badge: '2026'
  }
];

export const MODULOS_SOLICITUDES: PortalModule[] = [
  {
    id: 'solicitudes',
    titulo: 'Solicitudes',
    descripcion: 'Permisos, licencias y certificados.',
    icono: ClipboardList,
    enlace: 'solicitudes',
    color: 'primary',
    requierePermiso: 'solicitudes'
  }
];

export interface PortalModulosPorRol {
  gestionHumana: PortalModule[];
  sst: PortalModule[];
  finanzas: PortalModule[];
  documentos: PortalModule[];
  administracion: PortalModule[];
  capacitacion: PortalModule[];
  solicitudes: PortalModule[];
}

export function getVisiblePortalModules(
  role: RolSistema = 'empleado',
  permisos: string[] = []
): PortalModulosPorRol {
  const safeRole = typeof role === 'string' ? role : 'empleado';
  const esAdmin = ['admin', 'superadmin', 'admin_gh'].includes(safeRole);
  const esAsesorExterno = safeRole === 'asesor_externo';
  const esAccesoGlobal = esAdmin || esAsesorExterno;
  const esSST = safeRole === 'responsable_sst' || esAccesoGlobal;
  const esLider = safeRole === 'lider_area' || esAccesoGlobal;
  const esEmpleado = safeRole === 'empleado';

  // Filtrar módulos por rol y permisos
  const filtrarModulos = (modulos: PortalModule[]): PortalModule[] => {
    if (!Array.isArray(modulos)) return [];
    return modulos.filter((mod) => {
      // Si requiere admin y no tiene acceso global (Admin o Asesor Externo en solo lectura)
      if (mod.esAdmin && !esAccesoGlobal) return false;

      // Si tiene roles autorizados específicos
      if (mod.rolesAutorizados && !mod.rolesAutorizados.includes(safeRole as RolSistema)) return false;

      // El empleado no requiere ni tiene acceso a estructura orgánica
      if (esEmpleado && mod.id === 'estructura') return false;

      // Si requiere permiso específico
      if (mod.requierePermiso && !esAccesoGlobal) {
        if (['empleado', 'responsable_sst', 'lider_area'].includes(safeRole)) {
          return true;
        }
        return Array.isArray(permisos) && permisos.includes(mod.requierePermiso);
      }

      return true;
    }).map((mod) => {
      if (esEmpleado) {
        if (mod.id === 'expedientes') {
          return {
            ...mod,
            titulo: 'Mi Expediente Digital',
            descripcion: 'Consulta tu expediente digital personal, contratos, historial y documentos laborales.'
          };
        }
        if (mod.id === 'manual-cargos') {
          return {
            ...mod,
            titulo: 'Mi Manual de Cargo',
            descripcion: 'Consulta las funciones críticas, responsabilidades y competencias oficiales de tu cargo.'
          };
        }
        if (mod.id === 'contratacion') {
          return {
            ...mod,
            titulo: 'Mis Otrosí y Contratos',
            descripcion: 'Consulta, firma digitalmente y descarga los Otrosí asociados a tu contrato.'
          };
        }
        if (mod.id === 'evaluaciones') {
          return {
            ...mod,
            titulo: 'Mi Evaluación de Desempeño',
            descripcion: 'Consulta tus calificaciones técnicas de desempeño, metas y plan de desarrollo concertado.'
          };
        }
      }
      return mod;
    });
  };

  return {
    gestionHumana: filtrarModulos(MODULOS_GESTION_HUMANA),
    sst: esSST ? filtrarModulos(MODULOS_SST) : [],
    finanzas: esAccesoGlobal ? filtrarModulos(MODULOS_FINANZAS_COMPENSACION) : [],
    documentos: esAccesoGlobal || esLider ? filtrarModulos(MODULOS_DOCUMENTOS_GOBERNANZA) : [],
    administracion: esAccesoGlobal ? filtrarModulos(MODULOS_ADMINISTRACION) : [],
    capacitacion: filtrarModulos(MODULOS_CAPACITACION),
    solicitudes: filtrarModulos(MODULOS_SOLICITUDES)
  };
}
