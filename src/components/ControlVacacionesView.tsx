import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Cargo,
  ControlVacacionesEmpleado,
  Empleado,
  EstadoSolicitud,
  Role,
  Solicitud,
  SolicitudVacacionDetalle,
  UsuarioSistema,
  ConfiguracionEmpresa
} from '../types';
import {
  INITIAL_CONTROL_VACACIONES,
  INITIAL_SOLICITUDES_VACACIONES
} from '../data/usuariosYVotacionesData';
import {
  obtenerVacacionesFB,
  guardarSolicitudVacacionFB,
  eliminarSolicitudVacacionFB,
  guardarControlVacacionFB,
  guardarVacacionesLoteFB
} from '../lib/firebase';
import { ControlVacacionesRecuperacionModal } from './ControlVacacionesRecuperacionModal';
import { PARAMETROS_COLOMBIA_2026 } from '../services/payrollEngine';
import { obtenerFechaInicioLabores } from '../utils/fechaLaboralUtils';
import { esPerfilSoloLectura, isModoSoloLecturaActivo } from '../utils/soloLecturaUtils';
import {
  ESTADOS_PERIODO_VACACIONES,
  PERIODOS_VACACIONES_SUGERIDOS,
  aplicarCambioSolicitudEnControl,
  aplicarEdicionControlVacaciones,
  calcularEstadoAlertaVacaciones,
  calcularFechasRetornoVacaciones,
  calcularValorEstimadoVacaciones,
  debePersistirSolicitudesLocal,
  deduplicarSolicitudesVacaciones,
  esSolicitudVacacionMock,
  fusionarControlesVacaciones,
  fusionarHistorialVacaciones,
  puedeEditarPeriodosVacaciones,
  redondearDiasVacaciones
} from '../utils/vacacionesUtils';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Calendar,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Edit3,
  Eye,
  FileCheck,
  FileSpreadsheet,
  FileText,
  Filter,
  Info,
  Layers,
  Palmtree,
  Plus,
  Printer,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  User,
  RotateCcw,
  UserCheck,
  Users,
  X,
  XCircle
} from 'lucide-react';

import {
  generarIdSolicitudVacaciones,
  normalizarEmailSolicitud
} from '../utils/solicitudesUtils';

interface ControlVacacionesViewProps {
  empleados: Empleado[];
  cargos: Cargo[];
  userRole?: Role;
  currentEmpleadoId?: string;
  currentUser?: UsuarioSistema | null;
  isSuperAdmin?: boolean;
  empresa?: ConfiguracionEmpresa;
  solicitudesGenerales?: Solicitud[];
  onAddSolicitudGeneral?: (solicitud: Solicitud) => Promise<void> | void;
  onUpdateEstadoSolicitudGeneral?: (id: string, nuevoEstado: EstadoSolicitud, comentario: string) => Promise<void> | void;
  onRefrescarNube?: () => Promise<void> | void;
  cargandoNube?: boolean;
  initialTab?: 'matriz' | 'aprobaciones' | 'solicitudes' | 'normativa';
}

/**
 * Parsea salario a número para provisión contable
 */
const parseSalarioNumerico = (salario: number | string | undefined): number => {
  if (typeof salario === 'number') return salario;
  if (!salario) return PARAMETROS_COLOMBIA_2026.smmlv;
  const limpio = String(salario).replace(/[^0-9.-]+/g, '');
  const num = Number(limpio);
  return isNaN(num) || num <= 0 ? PARAMETROS_COLOMBIA_2026.smmlv : num;
};

/**
 * Calcula días laborados contables entre fecha de inicio y fecha de corte
 */
export const calcularDiasLaborados = (fechaIngresoStr: string, fechaCorteStr?: string): number => {
  if (!fechaIngresoStr) return 0;
  const partes = fechaIngresoStr.split('-');
  if (partes.length < 3) return 0;
  const y = parseInt(partes[0], 10);
  const m = parseInt(partes[1], 10) - 1;
  const d = parseInt(partes[2], 10);
  const inicio = new Date(y, m, d);

  let corte = new Date();
  if (fechaCorteStr) {
    const partesCorte = fechaCorteStr.split('-');
    if (partesCorte.length === 3) {
      corte = new Date(parseInt(partesCorte[0], 10), parseInt(partesCorte[1], 10) - 1, parseInt(partesCorte[2], 10));
    }
  }

  inicio.setHours(0, 0, 0, 0);
  corte.setHours(0, 0, 0, 0);

  if (corte.getTime() < inicio.getTime()) return 0;

  const diffMs = corte.getTime() - inicio.getTime();
  const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
  return diffDias;
};

/**
 * Genera el registro de control de vacaciones dinámico y proporcional conforme al Art. 186 CST
 */
export const calcularRegistroVacaciones = (
  empleado: Empleado,
  cargoNombre: string,
  diasDisfrutadosHistoricos: number = 0,
  diasEnSolicitud: number = 0,
  ultimoPeriodo?: string
): ControlVacacionesEmpleado => {
  const fechaIngreso = obtenerFechaInicioLabores(empleado, '2026-01-01');
  const diasLaborados = calcularDiasLaborados(fechaIngreso);

  // Fórmula legal Art. 186 CST: (Días laborados * 15) / 360
  const diasCausados = Math.round(((diasLaborados * 15) / 360) * 100) / 100;
  const diasDisfrutados = redondearDiasVacaciones(diasDisfrutadosHistoricos);
  const diasPendientes = redondearDiasVacaciones(diasCausados - diasDisfrutados);
  const periodosAcumulados = redondearDiasVacaciones(diasPendientes / 15);
  const estadoAlerta = calcularEstadoAlertaVacaciones(diasPendientes);

  const salario = parseSalarioNumerico(empleado.contrato?.salario);
  const salarioDiario = salario / 30;
  const provisionCOP = Math.round(salarioDiario * diasPendientes);

  return {
    empleadoId: empleado.id,
    empleadoNombre: empleado.nombre,
    documento: empleado.documento,
    cargoNombre,
    fechaIngreso,
    diasLaboradosTotal: diasLaborados,
    diasVacacionesCausados: diasCausados,
    diasDisfrutadosAcumulados: diasDisfrutados,
    diasEnSolicitud,
    diasPendientesDisfrute: diasPendientes,
    periodosAcumulados,
    estadoAlerta,
    provisionAcumuladaCOP: provisionCOP,
    ultimoPeriodoDisfrutado: ultimoPeriodo || (diasDisfrutados > 0 ? `${Math.floor(diasDisfrutados / 15)} periodo(s)` : 'Ninguno')
  };
};

export function ControlVacacionesView({
  empleados,
  cargos,
  userRole = 'admin',
  currentEmpleadoId,
  currentUser,
  isSuperAdmin,
  empresa,
  solicitudesGenerales = [],
  onAddSolicitudGeneral,
  onUpdateEstadoSolicitudGeneral,
  onRefrescarNube,
  cargandoNube = false,
  initialTab = 'matriz'
}: ControlVacacionesViewProps) {
  const [controles, setControles] = useState<ControlVacacionesEmpleado[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('bgroup_vacaciones_controles');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        } catch {}
      }
    }
    const limpio = typeof window !== 'undefined' && localStorage.getItem('bgroup_datos_limpios') === 'true';
    const isProd = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.PROD);
    if (limpio || isProd || empleados.length === 0) {
      return [];
    }
    const empIds = new Set(empleados.map(e => e.id));
    return INITIAL_CONTROL_VACACIONES.filter(c => empIds.has(c.empleadoId));
  });

  const [solicitudes, setSolicitudes] = useState<SolicitudVacacionDetalle[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('bgroup_vacaciones_solicitudes');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            return deduplicarSolicitudesVacaciones(parsed);
          }
        } catch {}
      }
    }
    const limpio = typeof window !== 'undefined' && localStorage.getItem('bgroup_datos_limpios') === 'true';
    const isProd = typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.PROD);
    if (limpio || isProd || empleados.length === 0 || (solicitudesGenerales && solicitudesGenerales.length > 0)) {
      return [];
    }
    const empIds = new Set(empleados.map(e => e.id));
    return INITIAL_SOLICITUDES_VACACIONES.filter(s => empIds.has(s.empleadoId));
  });

  const ultimaEliminacionExplicitaRef = useRef<boolean>(false);
  const vacacionesNubeCargadasRef = useRef<string | null>(null);
  const backupVacacionesEjecutadoRef = useRef<boolean>(false);

  // Detección del modo Colaborador, Solo Lectura y permisos de edición (Administrador y Gestor TH)
  const esSoloLectura = esPerfilSoloLectura(currentUser) || isModoSoloLecturaActivo();
  const puedeGestionarVacaciones = puedeEditarPeriodosVacaciones(currentUser, isSuperAdmin, esSoloLectura);
  const isEmployeeMode = !esSoloLectura && (userRole === 'empleado' || currentUser?.rol === 'empleado');

  // Buscar el empleado actual en base a currentUser / currentEmpleadoId
  const myEmpleado = useMemo(() => {
    return empleados.find(e =>
      (currentUser?.empleadoId && e.id === currentUser.empleadoId) ||
      (currentEmpleadoId && e.id === currentEmpleadoId) ||
      (currentUser?.email && e.email?.toLowerCase() === currentUser.email?.toLowerCase()) ||
      (currentUser?.documento && e.documento === currentUser.documento)
    );
  }, [empleados, currentEmpleadoId, currentUser]);

  const [simulatedEmpleadoId, setSimulatedEmpleadoId] = useState<string>(() => {
    return myEmpleado?.id || currentEmpleadoId || currentUser?.empleadoId || empleados[0]?.id || '';
  });

  useEffect(() => {
    if (myEmpleado?.id) {
      setSimulatedEmpleadoId(myEmpleado.id);
    } else if (currentEmpleadoId) {
      setSimulatedEmpleadoId(currentEmpleadoId);
    } else if (empleados.length > 0 && !simulatedEmpleadoId) {
      setSimulatedEmpleadoId(empleados[0].id);
    }
  }, [myEmpleado?.id, currentEmpleadoId, empleados]);

  const effectiveEmpleado = (isEmployeeMode && myEmpleado && !isSuperAdmin)
    ? myEmpleado
    : (empleados.find(e => e.id === simulatedEmpleadoId) || myEmpleado || empleados[0]);

  const miControl = useMemo(() => {
    if (!effectiveEmpleado) return null;
    return controles.find(c => c.empleadoId === effectiveEmpleado.id) || null;
  }, [controles, effectiveEmpleado]);

  const misSolicitudes = useMemo(() => {
    if (!effectiveEmpleado) return [];
    return solicitudes.filter(s => s.empleadoId === effectiveEmpleado.id);
  }, [solicitudes, effectiveEmpleado]);

  // Modo de vista: 'admin' (Cuadro General de la Empresa) o 'empleado' (Mi Portal de Vacaciones)
  const [viewMode, setViewMode] = useState<'admin' | 'empleado'>(isEmployeeMode ? 'empleado' : 'admin');

  useEffect(() => {
    if (isEmployeeMode) {
      setViewMode('empleado');
    }
  }, [isEmployeeMode]);

  const [employeeTab, setEmployeeTab] = useState<'solicitudes' | 'periodos' | 'normativa'>('solicitudes');

  // Sincronizar automáticamente controles calculando causación proporcional exacta (Art. 186 CST)
  // Sin borrar jamás el historial real de solicitudes cuando empleados está cargando o paginado
  useEffect(() => {
    if (empleados.length === 0) {
      return;
    }

    setControles(prev => {
      const prevMap = new Map(prev.map(c => [c.empleadoId, c]));
      const initMap = new Map(INITIAL_CONTROL_VACACIONES.map(c => [c.empleadoId, c]));
      const empIds = new Set(empleados.map(e => e.id));

      const actualizados = empleados.map(emp => {
        const cargo = cargos.find(cg => cg.id === emp.cargoId);
        const existing = prevMap.get(emp.id) || initMap.get(emp.id);

        const diasDisfrutados = existing?.diasDisfrutadosAcumulados || 0;
        const diasEnSolicitud = existing?.diasEnSolicitud || 0;
        const ultimoPeriodo = existing?.ultimoPeriodoDisfrutado;

        return calcularRegistroVacaciones(
          emp,
          cargo?.nombre || existing?.cargoNombre || 'Colaborador',
          diasDisfrutados,
          diasEnSolicitud,
          ultimoPeriodo
        );
      });

      // Conservar controles previos de otros empleados fuera de la página actual
      const preservados = prev.filter(c => !empIds.has(c.empleadoId));
      return [...actualizados, ...preservados];
    });
  }, [empleados, cargos]);

  // Persistir cambios en localStorage con guarda contra sobrescritura vacía accidental
  useEffect(() => {
    if (esSoloLectura || typeof window === 'undefined') return;
    try {
      if (controles.length > 0) {
        localStorage.setItem('bgroup_vacaciones_controles', JSON.stringify(controles));
      }
      const rawActual = localStorage.getItem('bgroup_vacaciones_solicitudes');
      if (debePersistirSolicitudesLocal(rawActual, solicitudes, ultimaEliminacionExplicitaRef.current)) {
        localStorage.setItem('bgroup_vacaciones_solicitudes', JSON.stringify(deduplicarSolicitudesVacaciones(solicitudes)));
        ultimaEliminacionExplicitaRef.current = false;
      }
    } catch (err) {
      console.warn('Error al guardar vacaciones en localStorage', err);
    }
  }, [controles, solicitudes, esSoloLectura]);

  // Cargar y respaldar de forma segura historial y saldos desde Cloud Firestore (/vacaciones)
  useEffect(() => {
    const scopeKey = `${currentUser?.id || 'anon'}_${puedeGestionarVacaciones ? 'admin' : 'emp'}_${myEmpleado?.id || currentEmpleadoId || ''}`;
    if (!currentUser?.id || vacacionesNubeCargadasRef.current === scopeKey) return;
    vacacionesNubeCargadasRef.current = scopeKey;

    const esConsultaAdmin = puedeGestionarVacaciones || currentUser.rol === 'asesor_externo';
    const empIdConsulta = !esConsultaAdmin ? (myEmpleado?.id || currentEmpleadoId || currentUser.empleadoId) : undefined;
    if (!esConsultaAdmin && !empIdConsulta) return;

    let cancelado = false;
    obtenerVacacionesFB(empIdConsulta ? { empleadoIdSoloPropio: empIdConsulta } : undefined)
      .then(res => {
        if (cancelado || !res.ok) return;

        if (res.solicitudes.length > 0 || (solicitudesGenerales && solicitudesGenerales.length > 0)) {
          setSolicitudes(prev =>
            fusionarHistorialVacaciones(prev, res.solicitudes, solicitudesGenerales, empleados)
          );
        }

        if (res.controles.length > 0) {
          setControles(prev => fusionarControlesVacaciones(prev, res.controles));
        }

        // Respaldo automático único: subir a Firestore cualquier solicitud o control real local aún no respaldado
        if (puedeGestionarVacaciones && !esSoloLectura && !backupVacacionesEjecutadoRef.current) {
          backupVacacionesEjecutadoRef.current = true;
          try {
            const rawLocal = localStorage.getItem('bgroup_vacaciones_solicitudes');
            const parsedLocal = rawLocal ? JSON.parse(rawLocal) : [];
            const idsNube = new Set(res.solicitudes.map(s => s.id));
            const realesFaltantes = Array.isArray(parsedLocal)
              ? deduplicarSolicitudesVacaciones(parsedLocal).filter(
                  s => s?.id && !idsNube.has(s.id) && !esSolicitudVacacionMock(s.id)
                )
              : [];

            const rawCtrlLocal = localStorage.getItem('bgroup_vacaciones_controles');
            const parsedCtrlLocal = rawCtrlLocal ? JSON.parse(rawCtrlLocal) : [];
            const idsCtrlNube = new Set(res.controles.map(c => c.empleadoId));
            const controlesFaltantes = Array.isArray(parsedCtrlLocal)
              ? parsedCtrlLocal.filter(
                  (c: ControlVacacionesEmpleado) =>
                    c?.empleadoId &&
                    !idsCtrlNube.has(c.empleadoId) &&
                    ((c.diasDisfrutadosAcumulados || 0) > 0 || (c.diasEnSolicitud || 0) > 0)
                )
              : [];

            if (realesFaltantes.length > 0 || controlesFaltantes.length > 0) {
              guardarVacacionesLoteFB(realesFaltantes, controlesFaltantes).catch(err => {
                console.warn('Respaldo automático de historial de vacaciones pendiente:', err);
              });
            }
          } catch {}
        }
      })
      .catch(() => {});

    return () => {
      cancelado = true;
    };
  }, [currentUser?.id, currentUser?.rol, puedeGestionarVacaciones, myEmpleado?.id, currentEmpleadoId, esSoloLectura, empleados, solicitudesGenerales]);

  // Sincronizar solicitudes de tipo Vacaciones provenientes de Firestore (/solicitudes) sin perder metadatos
  useEffect(() => {
    if (!solicitudesGenerales || solicitudesGenerales.length === 0) return;
    setSolicitudes(prev => {
      const merged = fusionarHistorialVacaciones(prev, [], solicitudesGenerales, empleados);
      if (merged.length !== prev.length) return merged;
      const cambio = merged.some((m, i) => {
        const p = prev[i];
        return (
          !p ||
          m.id !== p.id ||
          m.estado !== p.estado ||
          m.motivoRechazo !== p.motivoRechazo ||
          m.fechaAprobacion !== p.fechaAprobacion ||
          m.aprobadoPor !== p.aprobadoPor
        );
      });
      return cambio ? merged : prev;
    });
  }, [solicitudesGenerales, empleados]);

  const [activeTab, setActiveTab] = useState<'matriz' | 'aprobaciones' | 'solicitudes' | 'normativa'>(initialTab);
  const [filtroAprobacion, setFiltroAprobacion] = useState<'Pendiente' | 'Aprobada' | 'Rechazada' | 'TODAS'>('Pendiente');

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [filtroAlerta, setFiltroAlerta] = useState<string>('TODOS');
  const [filtroEstadoSolicitud, setFiltroEstadoSolicitud] = useState<string>('TODOS');

  // Modal formal de decisión (aprobar / rechazar) para Administrador de Nómina / GH
  const [modalDecision, setModalDecision] = useState<{
    solicitud: SolicitudVacacionDetalle;
    accion: 'Aprobada' | 'Rechazada';
  } | null>(null);
  const [decisionComentario, setDecisionComentario] = useState('');
  const [decisionLiquidarNomina, setDecisionLiquidarNomina] = useState(false);
  const [decisionValorPagado, setDecisionValorPagado] = useState('');
  const [errorDecision, setErrorDecision] = useState<string | null>(null);

  // Modales
  const [modalNuevaSolicitudOpen, setModalNuevaSolicitudOpen] = useState(false);
  const [modalPlanillaOpen, setModalPlanillaOpen] = useState(false);
  const [modalRecuperacionOpen, setModalRecuperacionOpen] = useState(false);
  const [solicitudSeleccionada, setSolicitudSeleccionada] = useState<SolicitudVacacionDetalle | null>(null);

  // Modal editar saldo / periodos disfrutados (Tab 1: Matriz)
  const [controlAEditar, setControlAEditar] = useState<ControlVacacionesEmpleado | null>(null);
  const [formEditarSaldo, setFormEditarSaldo] = useState({
    diasDisfrutadosAcumulados: 0,
    diasEnSolicitud: 0,
    ultimoPeriodoDisfrutado: 'Ninguno',
    motivoAjuste: ''
  });
  const [errorEditarSaldo, setErrorEditarSaldo] = useState<string | null>(null);

  // Modal editar periodo / solicitud (Tab 2: Historial)
  const [solicitudAEditar, setSolicitudAEditar] = useState<SolicitudVacacionDetalle | null>(null);
  const [confirmarEliminarPeriodo, setConfirmarEliminarPeriodo] = useState(false);
  const [errorEditarPeriodo, setErrorEditarPeriodo] = useState<string | null>(null);
  const [formEditarPeriodo, setFormEditarPeriodo] = useState<{
    periodoCorrespondiente: string;
    fechaInicio: string;
    fechaFin: string;
    fechaReintegro: string;
    diasHabiles: number;
    diasCalendario: number;
    estado: SolicitudVacacionDetalle['estado'];
    reemplazoCargo: string;
    liquidadoEnNomina: boolean;
    valorPagadoCOP: string;
    motivoRechazo: string;
  }>({
    periodoCorrespondiente: '2025 - 2026',
    fechaInicio: '',
    fechaFin: '',
    fechaReintegro: '',
    diasHabiles: 15,
    diasCalendario: 15,
    estado: 'Aprobada',
    reemplazoCargo: '',
    liquidadoEnNomina: false,
    valorPagadoCOP: '',
    motivoRechazo: ''
  });

  // Formulario nueva solicitud
  const [formSolicitud, setFormSolicitud] = useState({
    empleadoId: empleados[0]?.id || '',
    fechaInicio: '2026-10-15',
    diasHabiles: 10,
    periodoCorrespondiente: '2025 - 2026',
    reemplazoCargo: 'Colaborador de Apoyo',
    reemplazoEmpleadoId: empleados[1]?.id || '',
    observaciones: ''
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [enviandoSolicitud, setEnviandoSolicitud] = useState(false);
  const [errorNuevaSolicitud, setErrorNuevaSolicitud] = useState<string | null>(null);
  const [aprobarDirectoAdmin, setAprobarDirectoAdmin] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const formatCOP = (valor: number) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0
    }).format(valor);
  };

  // Resumen métrico del cuadro de control
  const resumenVacaciones = useMemo(() => {
    let totalCausados = 0;
    let totalDisfrutados = 0;
    let totalPendientes = 0;
    let totalProvision = 0;
    let alertasCriticas = 0;

    controles.forEach(c => {
      totalCausados += c.diasVacacionesCausados;
      totalDisfrutados += c.diasDisfrutadosAcumulados;
      totalPendientes += c.diasPendientesDisfrute;
      totalProvision += c.provisionAcumuladaCOP;
      if (c.estadoAlerta === 'Crítico (≥ 2 periodos)') alertasCriticas++;
    });

    const pendientesAprobacion = solicitudes.filter(s => s.estado === 'Pendiente').length;

    return {
      totalCausados: Math.round(totalCausados * 10) / 10,
      totalDisfrutados: Math.round(totalDisfrutados * 10) / 10,
      totalPendientes: Math.round(totalPendientes * 10) / 10,
      totalProvision,
      alertasCriticas,
      pendientesAprobacion
    };
  }, [controles, solicitudes]);

  // Filtrado de la matriz de saldos
  const filteredControles = useMemo(() => {
    return controles.filter(c => {
      const matchSearch =
        c.empleadoNombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.documento.includes(searchTerm) ||
        c.cargoNombre.toLowerCase().includes(searchTerm.toLowerCase());

      const matchAlerta = filtroAlerta === 'TODOS' || c.estadoAlerta === filtroAlerta;

      return matchSearch && matchAlerta;
    });
  }, [controles, searchTerm, filtroAlerta]);

  // Filtrado de solicitudes
  const filteredSolicitudes = useMemo(() => {
    return solicitudes.filter(s => {
      const matchSearch = s.empleadoNombre.toLowerCase().includes(searchTerm.toLowerCase());
      const matchEstado = filtroEstadoSolicitud === 'TODOS' || s.estado === filtroEstadoSolicitud;
      return matchSearch && matchEstado;
    });
  }, [solicitudes, searchTerm, filtroEstadoSolicitud]);

  // Datos enriquecidos para la bandeja de aprobación de nómina
  const resumenAprobacion = useMemo(() => {
    const pendientes = solicitudes.filter(s => s.estado === 'Pendiente');
    const aprobadasSinLiquidar = solicitudes.filter(s => s.estado === 'Aprobada' && !s.liquidadoEnNomina);
    const totalDiasPendientes = pendientes.reduce((acc, s) => acc + (s.diasHabiles || 0), 0);
    const totalValorEstimadoPendiente = pendientes.reduce((acc, s) => {
      const emp = empleados.find(e => e.id === s.empleadoId);
      const sal = parseSalarioNumerico(emp?.contrato?.salario);
      return acc + calcularValorEstimadoVacaciones(sal, s.diasHabiles || 0);
    }, 0);
    return {
      pendientesCount: pendientes.length,
      totalDiasPendientes: Math.round(totalDiasPendientes * 100) / 100,
      totalValorEstimadoPendiente,
      aprobadasSinLiquidarCount: aprobadasSinLiquidar.length
    };
  }, [solicitudes, empleados]);

  const solicitudesBandeja = useMemo(() => {
    return solicitudes.filter(s => {
      const q = searchTerm.trim().toLowerCase();
      const matchSearch =
        !q ||
        s.empleadoNombre.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.periodoCorrespondiente || '').toLowerCase().includes(q);
      const matchEstado = filtroAprobacion === 'TODAS' || s.estado === filtroAprobacion;
      return matchSearch && matchEstado;
    });
  }, [solicitudes, searchTerm, filtroAprobacion]);

  const abrirModalDecision = (sol: SolicitudVacacionDetalle, accion: 'Aprobada' | 'Rechazada') => {
    if (!puedeGestionarVacaciones) return;
    const emp = empleados.find(e => e.id === sol.empleadoId);
    const salarioNum = parseSalarioNumerico(emp?.contrato?.salario);
    const valorEst = sol.valorPagadoCOP || calcularValorEstimadoVacaciones(salarioNum, sol.diasHabiles);
    setModalDecision({ solicitud: sol, accion });
    setDecisionComentario(
      accion === 'Aprobada'
        ? ''
        : ''
    );
    setDecisionLiquidarNomina(Boolean(sol.liquidadoEnNomina));
    setDecisionValorPagado(String(valorEst));
    setErrorDecision(null);
  };

  // Acción: Aprobar Solicitud (ejecutable desde la bandeja o el modal)
  const ejecutarAprobacionSolicitud = (
    solicitudId: string,
    opciones?: { comentario?: string; liquidadoEnNomina?: boolean; valorPagadoCOP?: number }
  ) => {
    if (!puedeGestionarVacaciones) return;
    const sol = solicitudes.find(s => s.id === solicitudId);
    if (!sol) return;
    const fechaHoy = new Date().toISOString().split('T')[0];
    const aprobadorNombre = currentUser?.nombre || 'Administrador de Nómina / GH';
    const comentarioFinal = opciones?.comentario?.trim() || 'Solicitud de vacaciones aprobada para programación y pago en nómina.';

    const solActualizada: SolicitudVacacionDetalle = {
      ...sol,
      estado: 'Aprobada',
      aprobadoPor: aprobadorNombre,
      fechaAprobacion: fechaHoy,
      liquidadoEnNomina: opciones?.liquidadoEnNomina ?? sol.liquidadoEnNomina,
      valorPagadoCOP: opciones?.valorPagadoCOP ?? sol.valorPagadoCOP,
      motivoRechazo: undefined
    };

    setSolicitudes(prev => prev.map(s => (s.id === solicitudId ? solActualizada : s)));

    // Actualizar control del empleado de forma síncrona para garantizar persistencia en Firestore
    const controlPrevio = controles.find(c => c.empleadoId === sol.empleadoId);
    const empObjAprob = empleados.find(e => e.id === sol.empleadoId);
    const salarioNumAprob = parseSalarioNumerico(empObjAprob?.contrato?.salario);
    const controlActualizado = controlPrevio
      ? aplicarCambioSolicitudEnControl(
          controlPrevio,
          sol,
          {
            estado: 'Aprobada',
            diasHabiles: sol.diasHabiles,
            periodoCorrespondiente: sol.periodoCorrespondiente
          },
          salarioNumAprob
        )
      : null;

    if (controlActualizado) {
      setControles(prev =>
        prev.map(c => (c.empleadoId === controlActualizado.empleadoId ? controlActualizado : c))
      );
    }

    // Persistir detalle completo y saldo en Cloud Firestore (/vacaciones)
    guardarSolicitudVacacionFB(solActualizada).catch(err =>
      console.warn('No se pudo persistir aprobación en /vacaciones:', err)
    );
    if (controlActualizado) {
      guardarControlVacacionFB(controlActualizado).catch(err =>
        console.warn('No se pudo persistir control en /vacaciones:', err)
      );
    }

    // Sincronizar decisión con Firestore (/solicitudes) sin depender de caché local parcial
    if (onUpdateEstadoSolicitudGeneral) {
      Promise.resolve(onUpdateEstadoSolicitudGeneral(solicitudId, 'Aprobada', comentarioFinal)).catch((err: any) => {
        const msg = String(err?.message || '');
        if (!msg.toLowerCase().includes('no se encontró en la base de datos')) {
          showToast(msg || 'Error al sincronizar la aprobación en la nube.');
        }
      });
    }

    showToast(`Vacaciones de ${sol.empleadoNombre} aprobadas satisfactoriamente.`);
  };

  const handleAprobarSolicitud = (solicitudId: string) => {
    const sol = solicitudes.find(s => s.id === solicitudId);
    if (!sol) return;
    abrirModalDecision(sol, 'Aprobada');
  };

  // Acción: Abrir modal para Rechazar / Aplazar Solicitud (sin window.prompt)
  const handleRechazarSolicitud = (solicitudId: string) => {
    const sol = solicitudes.find(s => s.id === solicitudId);
    if (!sol) return;
    abrirModalDecision(sol, 'Rechazada');
  };

  const handleToggleLiquidadaNomina = (sol: SolicitudVacacionDetalle) => {
    if (!puedeGestionarVacaciones) return;
    const empObj = empleados.find(e => e.id === sol.empleadoId);
    const salarioNum = parseSalarioNumerico(empObj?.contrato?.salario);
    const nuevoValor = !sol.liquidadoEnNomina;
    const valorEst = sol.valorPagadoCOP || calcularValorEstimadoVacaciones(salarioNum, sol.diasHabiles);

    const solActualizada: SolicitudVacacionDetalle = {
      ...sol,
      liquidadoEnNomina: nuevoValor,
      valorPagadoCOP: nuevoValor ? valorEst : sol.valorPagadoCOP
    };

    setSolicitudes(prev => prev.map(s => (s.id === sol.id ? solActualizada : s)));
    guardarSolicitudVacacionFB(solActualizada).catch(err =>
      console.warn('No se pudo persistir estado de liquidación en /vacaciones:', err)
    );
    showToast(
      nuevoValor
        ? `Vacaciones de ${sol.empleadoNombre} marcadas como liquidadas en nómina.`
        : `Se desmarcó la liquidación en nómina para ${sol.empleadoNombre}.`
    );
  };

  const handleConfirmarDecisionModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalDecision || !puedeGestionarVacaciones) return;
    const { solicitud: sol, accion } = modalDecision;

    if (accion === 'Rechazada') {
      const motivo = decisionComentario.trim();
      if (motivo.length < 4) {
        setErrorDecision('Indique un motivo claro para el rechazo o aplazamiento.');
        return;
      }
      const solActualizada: SolicitudVacacionDetalle = {
        ...sol,
        estado: 'Rechazada',
        motivoRechazo: motivo
      };
      setSolicitudes(prev => prev.map(s => (s.id === sol.id ? solActualizada : s)));
      const controlPrevioRech = controles.find(c => c.empleadoId === sol.empleadoId);
      const empObjRech = empleados.find(e => e.id === sol.empleadoId);
      const salarioNumRech = parseSalarioNumerico(empObjRech?.contrato?.salario);
      const controlActualizado = controlPrevioRech
        ? aplicarCambioSolicitudEnControl(
            controlPrevioRech,
            sol,
            {
              estado: 'Rechazada',
              diasHabiles: sol.diasHabiles,
              periodoCorrespondiente: sol.periodoCorrespondiente
            },
            salarioNumRech
          )
        : null;
      if (controlActualizado) {
        setControles(prev =>
          prev.map(c => (c.empleadoId === controlActualizado.empleadoId ? controlActualizado : c))
        );
      }
      guardarSolicitudVacacionFB(solActualizada).catch(err =>
        console.warn('No se pudo persistir rechazo en /vacaciones:', err)
      );
      if (controlActualizado) {
        guardarControlVacacionFB(controlActualizado).catch(err =>
          console.warn('No se pudo persistir control en /vacaciones:', err)
        );
      }
      if (onUpdateEstadoSolicitudGeneral) {
        Promise.resolve(onUpdateEstadoSolicitudGeneral(sol.id, 'Rechazada', motivo)).catch((err: any) => {
          const msg = String(err?.message || '');
          if (!msg.toLowerCase().includes('no se encontró en la base de datos')) {
            showToast(msg || 'Error al sincronizar el rechazo en la nube.');
          }
        });
      }
      setModalDecision(null);
      showToast(`Solicitud de ${sol.empleadoNombre} marcada como rechazada / aplazada.`);
      return;
    }

    const valorNum = Number(String(decisionValorPagado).replace(/[^0-9]/g, ''));
    ejecutarAprobacionSolicitud(sol.id, {
      comentario: decisionComentario,
      liquidadoEnNomina: decisionLiquidarNomina,
      valorPagadoCOP: Number.isFinite(valorNum) && valorNum > 0 ? valorNum : undefined
    });
    setModalDecision(null);
  };

  // Acción: Abrir modal para editar saldo / periodos disfrutados de un colaborador (Tab 1)
  const handleAbrirEditarSaldo = (ctrl: ControlVacacionesEmpleado) => {
    if (!puedeGestionarVacaciones) return;
    setControlAEditar(ctrl);
    setFormEditarSaldo({
      diasDisfrutadosAcumulados: ctrl.diasDisfrutadosAcumulados,
      diasEnSolicitud: ctrl.diasEnSolicitud || 0,
      ultimoPeriodoDisfrutado: ctrl.ultimoPeriodoDisfrutado || 'Ninguno',
      motivoAjuste: ''
    });
    setErrorEditarSaldo(null);
  };

  const handleGuardarEditarSaldo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeGestionarVacaciones || !controlAEditar) return;

    const disfrutados = Number(formEditarSaldo.diasDisfrutadosAcumulados);
    const enSolicitud = Number(formEditarSaldo.diasEnSolicitud);

    if (!Number.isFinite(disfrutados) || disfrutados < 0) {
      setErrorEditarSaldo('Los días disfrutados deben ser un número igual o mayor a 0.');
      return;
    }
    if (!Number.isFinite(enSolicitud) || enSolicitud < 0) {
      setErrorEditarSaldo('Los días programados / en solicitud deben ser un número igual o mayor a 0.');
      return;
    }

    const empObj = empleados.find(emp => emp.id === controlAEditar.empleadoId);
    const salarioNum = parseSalarioNumerico(empObj?.contrato?.salario);

    const controlActualizado = aplicarEdicionControlVacaciones(controlAEditar, {
      diasDisfrutadosAcumulados: disfrutados,
      diasEnSolicitud: enSolicitud,
      ultimoPeriodoDisfrutado: formEditarSaldo.ultimoPeriodoDisfrutado,
      salarioMensual: salarioNum
    });
    setControles(prev =>
      prev.map(c => (c.empleadoId === controlAEditar.empleadoId ? controlActualizado : c))
    );
    guardarControlVacacionFB(controlActualizado).catch(err =>
      console.warn('No se pudo persistir ajuste de saldo en /vacaciones:', err)
    );

    const nombre = controlAEditar.empleadoNombre;
    setControlAEditar(null);
    setErrorEditarSaldo(null);
    showToast(`Saldos y periodos de ${nombre} actualizados correctamente.`);
  };

  // Acción: Abrir modal para editar un periodo disfrutado o programado (Tab 2)
  const handleAbrirEditarPeriodo = (sol: SolicitudVacacionDetalle) => {
    if (!puedeGestionarVacaciones) return;
    setSolicitudSeleccionada(null);
    setSolicitudAEditar(sol);
    setConfirmarEliminarPeriodo(false);
    setErrorEditarPeriodo(null);
    setFormEditarPeriodo({
      periodoCorrespondiente: sol.periodoCorrespondiente || '2025 - 2026',
      fechaInicio: sol.fechaInicio || '',
      fechaFin: sol.fechaFin || '',
      fechaReintegro: sol.fechaReintegro || '',
      diasHabiles: sol.diasHabiles,
      diasCalendario: sol.diasCalendario,
      estado: sol.estado,
      reemplazoCargo: sol.reemplazoCargo || '',
      liquidadoEnNomina: Boolean(sol.liquidadoEnNomina),
      valorPagadoCOP: sol.valorPagadoCOP !== undefined ? String(sol.valorPagadoCOP) : '',
      motivoRechazo: sol.motivoRechazo || ''
    });
  };

  const handleGuardarEditarPeriodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeGestionarVacaciones || !solicitudAEditar) return;

    const diasHabiles = Number(formEditarPeriodo.diasHabiles);
    if (!Number.isFinite(diasHabiles) || diasHabiles <= 0) {
      setErrorEditarPeriodo('Los días hábiles deben ser mayores a 0.');
      return;
    }
    if (!formEditarPeriodo.fechaInicio) {
      setErrorEditarPeriodo('Debes indicar la fecha de inicio del periodo.');
      return;
    }
    if (!formEditarPeriodo.periodoCorrespondiente.trim()) {
      setErrorEditarPeriodo('Debes indicar el periodo causado correspondiente.');
      return;
    }

    const calculado = calcularFechasRetornoVacaciones(formEditarPeriodo.fechaInicio, diasHabiles);
    const fechaFinFinal = formEditarPeriodo.fechaFin || calculado.fechaFin;
    const fechaReintegroFinal = formEditarPeriodo.fechaReintegro || calculado.fechaReintegro;
    const diasCalendarioFinal =
      Number.isFinite(Number(formEditarPeriodo.diasCalendario)) && Number(formEditarPeriodo.diasCalendario) > 0
        ? Math.round(Number(formEditarPeriodo.diasCalendario))
        : calculado.diasCalendario;

    const valorPagadoNum = formEditarPeriodo.valorPagadoCOP.trim()
      ? Number(formEditarPeriodo.valorPagadoCOP.replace(/[^0-9.]/g, ''))
      : undefined;

    const periodoActualizado: SolicitudVacacionDetalle = {
      ...solicitudAEditar,
      periodoCorrespondiente: formEditarPeriodo.periodoCorrespondiente.trim(),
      fechaInicio: formEditarPeriodo.fechaInicio,
      fechaFin: fechaFinFinal,
      fechaReintegro: fechaReintegroFinal,
      diasHabiles: redondearDiasVacaciones(diasHabiles),
      diasCalendario: diasCalendarioFinal,
      estado: formEditarPeriodo.estado,
      reemplazoCargo: formEditarPeriodo.reemplazoCargo.trim() || undefined,
      liquidadoEnNomina: formEditarPeriodo.liquidadoEnNomina,
      valorPagadoCOP: valorPagadoNum && Number.isFinite(valorPagadoNum) ? Math.round(valorPagadoNum) : undefined,
      motivoRechazo: formEditarPeriodo.estado === 'Rechazada' ? formEditarPeriodo.motivoRechazo.trim() : undefined,
      aprobadoPor:
        formEditarPeriodo.estado === 'Aprobada' || formEditarPeriodo.estado === 'Disfrutada'
          ? (solicitudAEditar.aprobadoPor || currentUser?.nombre || 'Gestión Humana')
          : undefined,
      fechaAprobacion:
        formEditarPeriodo.estado === 'Aprobada' || formEditarPeriodo.estado === 'Disfrutada'
          ? (solicitudAEditar.fechaAprobacion || new Date().toISOString().split('T')[0])
          : undefined
    };

    setSolicitudes(prev =>
      prev.map(s => (s.id === solicitudAEditar.id ? periodoActualizado : s))
    );

    const controlPrevioEdit = controles.find(c => c.empleadoId === solicitudAEditar.empleadoId);
    const empObjEdit = empleados.find(emp => emp.id === solicitudAEditar.empleadoId);
    const salarioNumEdit = parseSalarioNumerico(empObjEdit?.contrato?.salario);
    const controlActualizadoEdit = controlPrevioEdit
      ? aplicarCambioSolicitudEnControl(controlPrevioEdit, solicitudAEditar, periodoActualizado, salarioNumEdit)
      : null;

    if (controlActualizadoEdit) {
      setControles(prev =>
        prev.map(c => (c.empleadoId === controlActualizadoEdit.empleadoId ? controlActualizadoEdit : c))
      );
    }

    guardarSolicitudVacacionFB(periodoActualizado).catch(err =>
      console.warn('No se pudo persistir periodo editado en /vacaciones:', err)
    );
    if (controlActualizadoEdit) {
      guardarControlVacacionFB(controlActualizadoEdit).catch(err =>
        console.warn('No se pudo persistir control editado en /vacaciones:', err)
      );
    }
    if (
      onUpdateEstadoSolicitudGeneral &&
      periodoActualizado.estado !== solicitudAEditar.estado
    ) {
      const estadoGeneral: EstadoSolicitud =
        periodoActualizado.estado === 'Rechazada'
          ? 'Rechazada'
          : periodoActualizado.estado === 'Pendiente'
            ? 'Pendiente'
            : 'Aprobada';
      Promise.resolve(
        onUpdateEstadoSolicitudGeneral(
          periodoActualizado.id,
          estadoGeneral,
          periodoActualizado.motivoRechazo || `Estado actualizado a ${periodoActualizado.estado} en Control de Vacaciones.`
        )
      ).catch((err: any) => {
        const msg = String(err?.message || '');
        if (!msg.toLowerCase().includes('no se encontró en la base de datos')) {
          showToast(msg || 'Error al sincronizar el cambio de estado en la nube.');
        }
      });
    }

    setSolicitudAEditar(null);
    setConfirmarEliminarPeriodo(false);
    setErrorEditarPeriodo(null);
    showToast(`Periodo de vacaciones de ${periodoActualizado.empleadoNombre} actualizado correctamente.`);
  };

  const handleEliminarPeriodo = () => {
    if (!puedeGestionarVacaciones || !solicitudAEditar) return;

    ultimaEliminacionExplicitaRef.current = true;
    const idEliminado = solicitudAEditar.id;
    setSolicitudes(prev => prev.filter(s => s.id !== idEliminado));
    const controlPrevioDel = controles.find(c => c.empleadoId === solicitudAEditar.empleadoId);
    const empObjDel = empleados.find(emp => emp.id === solicitudAEditar.empleadoId);
    const salarioNumDel = parseSalarioNumerico(empObjDel?.contrato?.salario);
    const controlActualizadoDel = controlPrevioDel
      ? aplicarCambioSolicitudEnControl(controlPrevioDel, solicitudAEditar, null, salarioNumDel)
      : null;
    if (controlActualizadoDel) {
      setControles(prev =>
        prev.map(c => (c.empleadoId === controlActualizadoDel.empleadoId ? controlActualizadoDel : c))
      );
    }

    eliminarSolicitudVacacionFB(idEliminado).catch(err =>
      console.warn('No se pudo eliminar periodo en /vacaciones:', err)
    );
    if (controlActualizadoDel) {
      guardarControlVacacionFB(controlActualizadoDel).catch(err =>
        console.warn('No se pudo actualizar control tras eliminar periodo:', err)
      );
    }

    const nombre = solicitudAEditar.empleadoNombre;
    setSolicitudAEditar(null);
    setConfirmarEliminarPeriodo(false);
    showToast(`Periodo de vacaciones de ${nombre} eliminado y saldo recalculado.`);
  };

  // Abrir modal con colaborador y días sugeridos
  const handleAbrirModalSolicitud = (targetEmpleadoId?: string) => {
    if (esSoloLectura) return;
    const empId = targetEmpleadoId || (viewMode === 'empleado' ? effectiveEmpleado?.id : formSolicitud.empleadoId) || empleados[0]?.id || '';
    const ctrl = controles.find(c => c.empleadoId === empId);
    const saldo = ctrl ? Math.floor(ctrl.diasPendientesDisfrute) : 6;
    const diasSugeridos = Math.min(15, Math.max(1, saldo > 0 ? saldo : 6));

    // Sugerir fecha con 15 días hábiles de anticipación (Art. 187 CST)
    const fechaMin = new Date();
    fechaMin.setDate(fechaMin.getDate() + 15);
    const fechaMinStr = fechaMin.toISOString().split('T')[0];

    setFormSolicitud({
      empleadoId: empId,
      fechaInicio: fechaMinStr,
      diasHabiles: diasSugeridos,
      periodoCorrespondiente: ctrl?.ultimoPeriodoDisfrutado && ctrl.ultimoPeriodoDisfrutado !== 'Ninguno' ? '2025 - 2026' : '2024 - 2025',
      reemplazoCargo: '',
      reemplazoEmpleadoId: empleados.find(e => e.id !== empId)?.id || '',
      observaciones: ''
    });
    setAprobarDirectoAdmin(false);
    setErrorNuevaSolicitud(null);
    setModalNuevaSolicitudOpen(true);
  };

  // Acción: Crear nueva solicitud
  const handleCrearSolicitud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (esSoloLectura || enviandoSolicitud) return;
    setErrorNuevaSolicitud(null);
    const emp = empleados.find(e => e.id === formSolicitud.empleadoId);
    if (!emp) {
      setErrorNuevaSolicitud('Debe seleccionar un colaborador válido para registrar la solicitud.');
      return;
    }

    const controlEmp = controles.find(c => c.empleadoId === emp.id);
    const diasPedir = Number(formSolicitud.diasHabiles);

    if (controlEmp && diasPedir > controlEmp.diasPendientesDisfrute) {
      const confirmarAnticipadas = window.confirm(
        `Atención: El saldo actual causado es de ${controlEmp.diasPendientesDisfrute} días. ¿Deseas solicitar ${diasPedir} días programando la diferencia como vacaciones anticipadas conforme al Art. 187 del CST?`
      );
      if (!confirmarAnticipadas) return;
    }

    // Calcular fecha retorno estimada (sumando días hábiles)
    const fechaSalida = new Date(formSolicitud.fechaInicio);
    let fechaRetorno = new Date(fechaSalida);
    let diasContados = 0;
    while (diasContados < diasPedir) {
      fechaRetorno.setDate(fechaRetorno.getDate() + 1);
      if (fechaRetorno.getDay() !== 0) { // Omitir domingos
        diasContados++;
      }
    }

    const esAdminDirecto = puedeGestionarVacaciones && viewMode === 'admin' && aprobarDirectoAdmin;
    const fechaHoyStr = new Date().toISOString().split('T')[0];
    const fechaFinStr = fechaRetorno.toISOString().split('T')[0];

    const nuevaSol: SolicitudVacacionDetalle = {
      id: generarIdSolicitudVacaciones(),
      empleadoId: emp.id,
      empleadoNombre: emp.nombre,
      fechaSolicitud: fechaHoyStr,
      fechaInicio: formSolicitud.fechaInicio,
      fechaFin: fechaFinStr,
      fechaReintegro: fechaFinStr,
      diasHabiles: diasPedir,
      diasCalendario: Math.ceil((fechaRetorno.getTime() - fechaSalida.getTime()) / (1000 * 60 * 60 * 24)),
      periodoCorrespondiente: formSolicitud.periodoCorrespondiente,
      estado: esAdminDirecto ? 'Aprobada' : 'Pendiente',
      reemplazoCargo: formSolicitud.reemplazoCargo,
      reemplazoEmpleadoId: formSolicitud.reemplazoEmpleadoId,
      liquidadoEnNomina: false,
      aprobadoPor: esAdminDirecto ? (currentUser?.nombre || 'Administrador GH') : undefined,
      fechaAprobacion: esAdminDirecto ? fechaHoyStr : undefined
    };

    // Sincronizar primero con Firestore para evitar confirmar solicitudes que no llegaron al administrador
    if (onAddSolicitudGeneral) {
      setEnviandoSolicitud(true);
      try {
        await Promise.resolve(
          onAddSolicitudGeneral({
            id: nuevaSol.id,
            empleadoId: emp.id,
            empleadoNombre: emp.nombre,
            empleadoEmail: normalizarEmailSolicitud(emp.email || currentUser?.email),
            tipo: 'Vacaciones',
            inicio: formSolicitud.fechaInicio,
            fin: fechaFinStr,
            motivo: `Solicitud de vacaciones (${diasPedir} días hábiles) - Periodo ${formSolicitud.periodoCorrespondiente}. ${formSolicitud.observaciones || ''}`.trim(),
            estado: esAdminDirecto ? 'Aprobada' : 'Pendiente',
            decisorId: esAdminDirecto ? (currentUser?.id || 'admin') : null,
            fechaDecision: esAdminDirecto ? fechaHoyStr : null,
            comentario: formSolicitud.observaciones || '',
            fechaCreacion: fechaHoyStr
          })
        );
      } catch (err: any) {
        setEnviandoSolicitud(false);
        setErrorNuevaSolicitud(err?.message || 'No se pudo enviar la solicitud de vacaciones a la nube. Intente nuevamente.');
        return;
      }
      setEnviandoSolicitud(false);
    }

    setSolicitudes(prev => deduplicarSolicitudesVacaciones([nuevaSol, ...prev]));

    // Actualizar control de forma síncrona para garantizar persistencia en Firestore
    const controlPrevioNew = controles.find(c => c.empleadoId === emp.id);
    let controlActualizadoNew: ControlVacacionesEmpleado | null = null;
    if (controlPrevioNew) {
      if (esAdminDirecto) {
        const nuevosPendientes = Math.max(0, controlPrevioNew.diasPendientesDisfrute - nuevaSol.diasHabiles);
        const salarioNum = parseSalarioNumerico(emp.contrato?.salario);
        const nuevaProvision = Math.round((salarioNum / 30) * nuevosPendientes);

        controlActualizadoNew = {
          ...controlPrevioNew,
          diasDisfrutadosAcumulados: controlPrevioNew.diasDisfrutadosAcumulados + nuevaSol.diasHabiles,
          diasPendientesDisfrute: Math.round(nuevosPendientes * 100) / 100,
          periodosAcumulados: Math.round((nuevosPendientes / 15) * 100) / 100,
          provisionAcumuladaCOP: nuevaProvision,
          estadoAlerta: nuevosPendientes >= 30 ? 'Crítico (≥ 2 periodos)' : nuevosPendientes >= 15 ? '1 periodo' : 'Al día'
        };
      } else {
        controlActualizadoNew = {
          ...controlPrevioNew,
          diasEnSolicitud: (controlPrevioNew.diasEnSolicitud || 0) + nuevaSol.diasHabiles
        };
      }
      setControles(prev =>
        prev.map(c => (c.empleadoId === emp.id ? controlActualizadoNew! : c))
      );
    }

    if (puedeGestionarVacaciones && !esSoloLectura) {
      guardarSolicitudVacacionFB(nuevaSol).catch(err =>
        console.warn('No se pudo persistir nueva solicitud en /vacaciones:', err)
      );
      if (controlActualizadoNew) {
        guardarControlVacacionFB(controlActualizadoNew).catch(err =>
          console.warn('No se pudo persistir control actualizado en /vacaciones:', err)
        );
      }
    }

    setModalNuevaSolicitudOpen(false);
    setAprobarDirectoAdmin(false);
    setErrorNuevaSolicitud(null);
    showToast(
      esAdminDirecto
        ? `Vacaciones de ${emp.nombre} registradas y aprobadas exitosamente.`
        : `Solicitud de vacaciones de ${emp.nombre} (${diasPedir} días) radicada como pendiente de aprobación.`
    );
  };

  const getAlertaBadge = (alerta: string) => {
    switch (alerta) {
      case 'Crítico (≥ 2 periodos)':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-300 flex items-center gap-1 w-fit">
            <AlertTriangle className="w-3 h-3 text-rose-700" />
            Crítico (≥ 2 periodos)
          </span>
        );
      case '1 periodo':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300 flex items-center gap-1 w-fit">
            <Clock className="w-3 h-3 text-amber-700" />
            1 periodo pendiente
          </span>
        );
      case 'Al día':
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1 w-fit">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Al día (&lt; 1 periodo)
          </span>
        );
    }
  };

  const getEstadoSolicitudBadge = (estado: string) => {
    switch (estado) {
      case 'Aprobada':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center gap-1">
            <Check className="w-3 h-3 text-emerald-600" />
            Aprobada
          </span>
        );
      case 'Disfrutada':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#8FA7D6]/15 text-[#18235C] border border-[#8FA7D6]/40 flex items-center gap-1">
            <Sun className="w-3 h-3 text-[#18235C]" />
            Disfrutada
          </span>
        );
      case 'Rechazada':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1">
            <XCircle className="w-3 h-3" />
            Rechazada / Aplazada
          </span>
        );
      case 'Pendiente':
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
            <Clock className="w-3 h-3 text-amber-600" />
            Pendiente de Aprobación
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-[#18235C] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-xl border border-[#8FA7D6]/30 flex items-center gap-2 animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-[#00FF00]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Barra de alternancia de vista para Administradores / Gestión Humana */}
      {!isEmployeeMode && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-[#8FA7D6]/30 shadow-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold text-[#18235C] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              Modo de Gestión:
            </span>
            <div className="flex flex-wrap rounded-lg bg-slate-100 p-0.5 border border-[#8FA7D6]/30 w-full sm:w-auto">
              <button
                onClick={() => setViewMode('admin')}
                className={`flex-1 sm:flex-none px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-md transition-all text-center ${
                  viewMode === 'admin'
                    ? 'bg-[#18235C] text-white shadow-xs'
                    : 'text-[#282829]/70 hover:text-[#18235C]'
                }`}
              >
                Cuadro General GH
              </button>
              <button
                onClick={() => setViewMode('empleado')}
                className={`flex-1 sm:flex-none px-3 py-2 sm:py-1.5 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${
                  viewMode === 'empleado'
                    ? 'bg-[#18235C] text-white shadow-xs'
                    : 'text-[#282829]/70 hover:text-[#18235C]'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span>Mis Vacaciones</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
            {onRefrescarNube && (
              <button
                type="button"
                onClick={() => onRefrescarNube()}
                disabled={cargandoNube}
                className="px-3 py-1.5 rounded-lg border border-[#8FA7D6]/50 bg-white hover:bg-slate-50 text-[#18235C] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                title="Actualizar solicitudes de vacaciones desde la nube"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${cargandoNube ? 'animate-spin' : ''}`} />
                <span>Actualizar</span>
              </button>
            )}

            {viewMode === 'empleado' && (
              <div className="flex items-center gap-2 text-xs w-full sm:w-auto">
                <span className="text-[#282829]/70 whitespace-nowrap font-medium">Ver como:</span>
                <select
                  value={simulatedEmpleadoId}
                  onChange={e => setSimulatedEmpleadoId(e.target.value)}
                  className="bg-slate-50 border border-[#8FA7D6]/40 rounded-lg px-2.5 py-1 font-semibold text-[#18235C] focus:outline-none focus:border-[#18235C] text-xs"
                >
                  {empleados.map(emp => {
                    const ctrl = controles.find(c => c.empleadoId === emp.id);
                    return (
                      <option key={emp.id} value={emp.id}>
                        {emp.nombre} — Cód/CC: {emp.documento || emp.codigo} ({ctrl?.diasPendientesDisfrute ?? 0} d disponibles)
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* VISTA MODO COLABORADOR: "MIS VACACIONES"                */}
      {/* ======================================================== */}
      {viewMode === 'empleado' && (
        <div className="space-y-5">
          {/* Header Principal del Colaborador */}
          <div className="bg-white rounded-xl border border-[#8FA7D6]/30 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#18235C]/10 text-[#18235C] border border-[#18235C]/20 flex items-center gap-1">
                    <Palmtree className="w-3.5 h-3.5 text-[#18235C]" />
                    Portal de Autoservicio
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#8FA7D6]/15 text-[#18235C] border border-[#8FA7D6]/30">
                    Artículos 186 al 192 del CST
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300">
                    B GROUP INGENIERIA S.A.S.
                  </span>
                </div>
                <h2 className="text-xl font-bold text-[#18235C]">
                  Mis Vacaciones Remuneradas
                </h2>
                <p className="text-xs sm:text-sm text-[#282829]/70 mt-0.5 max-w-2xl">
                  Consulta en tiempo real tus días acumulados por tiempo de servicio laboral, tu saldo pendiente y radica tus solicitudes de descanso para revisión de Gestión Humana.
                </p>
              </div>

              {/* Botón Principal para Radicar Solicitud */}
              {!esSoloLectura && (
                <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
                  <button
                    id="btn-solicitar-mis-vacaciones"
                    onClick={() => handleAbrirModalSolicitud(effectiveEmpleado?.id)}
                    className="px-5 py-2.5 text-xs sm:text-sm font-bold bg-[#18235C] hover:bg-[#18235C]/90 text-white rounded-xl flex items-center gap-2 transition-all shadow-md hover:shadow-lg cursor-pointer transform active:scale-95"
                  >
                    <Palmtree className="w-4 h-4 text-[#00FF00]" />
                    <span>Solicitar Mis Vacaciones</span>
                  </button>
                </div>
              )}
            </div>

            {/* Ficha del Titular */}
            <div className="mt-5 pt-4 border-t border-[#8FA7D6]/20 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-slate-50 to-[#8FA7D6]/10 p-4 rounded-xl border border-[#8FA7D6]/30">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-[#18235C] text-white flex items-center justify-center font-bold text-lg shadow-xs shrink-0">
                  {effectiveEmpleado?.nombre?.split(' ').map(n => n[0]).slice(0, 2).join('') || 'CO'}
                </div>
                <div>
                  <div className="font-bold text-sm sm:text-base text-[#18235C] flex items-center gap-2 flex-wrap">
                    {effectiveEmpleado?.nombre}
                    <span className="text-[10px] px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-full font-semibold border border-emerald-200">
                      Contrato Activo
                    </span>
                  </div>
                  <div className="text-xs text-[#282829]/70 flex items-center gap-2 flex-wrap mt-0.5">
                    <span className="flex items-center gap-1 font-medium">
                      <Briefcase className="w-3 h-3 text-[#18235C]" />
                      {miControl?.cargoNombre || 'Colaborador'}
                    </span>
                    <span>•</span>
                    <span><strong>CC:</strong> {effectiveEmpleado?.documento}</span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#18235C]" />
                      <strong>Fecha de Ingreso:</strong> {miControl?.fechaIngreso || '2026-01-01'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-4 divide-x divide-[#8FA7D6]/30 pt-2 md:pt-0 border-t md:border-t-0 border-[#8FA7D6]/20">
                <div className="text-left md:text-right">
                  <div className="text-[10px] text-[#282829]/60 font-semibold uppercase tracking-wider">Antigüedad Contable</div>
                  <div className="text-xs font-bold text-[#18235C]">
                    {miControl?.diasLaboradosTotal || 0} días laborados
                  </div>
                  <div className="text-[10px] text-[#282829]/60">
                    Aprox. {((miControl?.diasLaboradosTotal || 0) / 30).toFixed(1)} meses continuos
                  </div>
                </div>
                <div className="pl-4 text-left md:text-right">
                  <div className="text-[10px] text-[#282829]/60 font-semibold uppercase tracking-wider">Causación Mensual</div>
                  <div className="text-xs font-bold text-emerald-700">1.25 días / mes</div>
                  <div className="text-[10px] text-[#282829]/60">15 días hábiles / año</div>
                </div>
              </div>
            </div>

            {/* 4 Métricas Principales del Colaborador */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 mt-4">
              {/* Días Causados Acumulados */}
              <div className="p-3.5 sm:p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-xl border border-[#8FA7D6]/30 shadow-xs min-w-0">
                <div className="text-[10px] font-semibold text-[#282829]/70 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>Días Causados Acumulados</span>
                  <Palmtree className="w-4 h-4 text-[#18235C] shrink-0" />
                </div>
                <div className="text-2xl font-black text-[#18235C] mt-1 tabular-nums">
                  {miControl?.diasVacacionesCausados ?? 0} <span className="text-xs font-medium text-[#282829]/60">días hábiles</span>
                </div>
                <div className="text-[10px] text-[#282829]/60 mt-1">
                  Causación Art. 186 CST (15 d / 360 d)
                </div>
              </div>

              {/* Días Disfrutados */}
              <div className="p-3.5 sm:p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-xl border border-[#8FA7D6]/30 shadow-xs min-w-0">
                <div className="text-[10px] font-semibold text-[#282829]/70 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>Días Disfrutados</span>
                  <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                </div>
                <div className="text-2xl font-black text-[#18235C] mt-1 tabular-nums">
                  {miControl?.diasDisfrutadosAcumulados ?? 0} <span className="text-xs font-medium text-[#282829]/60">días gozados</span>
                </div>
                <div className="text-[10px] text-[#282829]/60 mt-1 truncate">
                  Último periodo: {miControl?.ultimoPeriodoDisfrutado || 'Ninguno'}
                </div>
              </div>

              {/* Saldo Pendiente Disponible */}
              <div className="p-3.5 sm:p-4 bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent rounded-xl border border-emerald-300 shadow-xs min-w-0">
                <div className="text-[10px] font-semibold text-emerald-900 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>Saldo Disponible para Goce</span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
                <div className="text-2xl font-black text-emerald-800 mt-1 tabular-nums">
                  {miControl?.diasPendientesDisfrute ?? 0} <span className="text-xs font-medium text-emerald-700">días hábiles</span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-1 flex-wrap">
                  <span className="text-[10px] text-emerald-700 font-semibold">Saldo a tu favor</span>
                  {getAlertaBadge(miControl?.estadoAlerta || 'Al día')}
                </div>
              </div>

              {/* Días en Trámite / Solicitud */}
              <div className="p-3.5 sm:p-4 bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent rounded-xl border border-amber-300 shadow-xs min-w-0">
                <div className="text-[10px] font-semibold text-amber-900 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>Días en Trámite</span>
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                </div>
                <div className="text-2xl font-black text-amber-800 mt-1 tabular-nums">
                  {misSolicitudes.filter(s => s.estado === 'Pendiente').reduce((acc, s) => acc + s.diasHabiles, 0)} <span className="text-xs font-medium text-amber-700">días</span>
                </div>
                <div className="text-[10px] text-amber-700 mt-1">
                  {misSolicitudes.filter(s => s.estado === 'Pendiente').length} solicitud(es) en revisión por Gestión Humana
                </div>
              </div>
            </div>

            {/* Banner de Explicación Legal y Fórmula Exacta (Art. 186 CST) */}
            <div className="mt-4 p-4 bg-blue-50/70 rounded-xl border border-blue-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-blue-900">
              <div className="flex items-start gap-3">
                <Info className="w-5 h-5 text-[#18235C] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-[#18235C]">
                    ¿Cómo se calcula tu saldo de vacaciones acumuladas?
                  </div>
                  <p className="text-[#282829]/80 leading-relaxed text-[11px]">
                    Conforme al <strong>Art. 186 del Código Sustantivo del Trabajo (CST)</strong>, acumulas 15 días hábiles remunerados por cada 360 días laborados.
                    Desde tu fecha de ingreso (<strong>{miControl?.fechaIngreso}</strong>), has acumulado exactamente{' '}
                    <strong className="text-[#18235C]">{miControl?.diasVacacionesCausados} días hábiles</strong>.
                    Habiendo disfrutado <strong className="text-[#18235C]">{miControl?.diasDisfrutadosAcumulados} días</strong>, tu saldo disponible actual es de{' '}
                    <strong className="text-emerald-800 bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-300">
                      {miControl?.diasPendientesDisfrute} días hábiles
                    </strong>.
                  </p>
                </div>
              </div>
              {!esSoloLectura && (
                <button
                  onClick={() => handleAbrirModalSolicitud(effectiveEmpleado?.id)}
                  className="shrink-0 px-3.5 py-1.5 bg-[#18235C] text-white rounded-lg text-xs font-semibold hover:bg-[#18235C]/90 transition-colors flex items-center gap-1.5 shadow-xs"
                >
                  <span>Programar Descanso</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#00FF00]" />
                </button>
              )}
            </div>

            {/* Pestañas de Navegación del Colaborador */}
            <div className="flex border-b border-[#8FA7D6]/20 mt-6 gap-6 text-xs font-semibold overflow-x-auto">
              <button
                onClick={() => setEmployeeTab('solicitudes')}
                className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                  employeeTab === 'solicitudes'
                    ? 'border-[#18235C] text-[#18235C] font-bold'
                    : 'border-transparent text-[#282829]/60 hover:text-[#18235C]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                Mis Solicitudes y Descansos ({misSolicitudes.length})
                {misSolicitudes.filter(s => s.estado === 'Pendiente').length > 0 && (
                  <span className="px-1.5 py-0.2 bg-amber-500 text-white rounded-full text-[10px]">
                    {misSolicitudes.filter(s => s.estado === 'Pendiente').length} en trámite
                  </span>
                )}
              </button>
              <button
                onClick={() => setEmployeeTab('periodos')}
                className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                  employeeTab === 'periodos'
                    ? 'border-[#18235C] text-[#18235C] font-bold'
                    : 'border-transparent text-[#282829]/60 hover:text-[#18235C]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Mi Estado de Cuenta y Periodos
              </button>
              <button
                onClick={() => setEmployeeTab('normativa')}
                className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                  employeeTab === 'normativa'
                    ? 'border-[#18235C] text-[#18235C] font-bold'
                    : 'border-transparent text-[#282829]/60 hover:text-[#18235C]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Guía Laboral del Colaborador (CST)
              </button>
            </div>
          </div>

          {/* TAB 1 EMPLEADO: MIS SOLICITUDES */}
          {employeeTab === 'solicitudes' && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-[#8FA7D6]/30 overflow-hidden shadow-sm">
                <div className="p-4 border-b border-[#8FA7D6]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-sm text-[#18235C]">
                      Historial de Solicitudes Radicadas
                    </h3>
                    <p className="text-[11px] text-[#282829]/70">
                      Registro de tus peticiones de descanso, estado de visto bueno por Gestión Humana y fechas autorizadas.
                    </p>
                  </div>
                  {!esSoloLectura && (
                    <button
                      onClick={() => handleAbrirModalSolicitud(effectiveEmpleado?.id)}
                      className="px-3.5 py-1.5 bg-[#18235C] text-white text-xs font-semibold rounded-lg hover:bg-[#18235C]/90 flex items-center gap-1.5 shadow-xs shrink-0 self-start sm:self-auto"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#00FF00]" />
                      <span>Nueva Solicitud</span>
                    </button>
                  )}
                </div>

                {misSolicitudes.length === 0 ? (
                  <div className="p-12 text-center text-[#282829]/60 space-y-3">
                    <div className="w-16 h-16 bg-[#8FA7D6]/15 rounded-full flex items-center justify-center mx-auto text-[#18235C]">
                      <Palmtree className="w-8 h-8" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-[#18235C]">
                        No tienes solicitudes de vacaciones registradas
                      </h4>
                      <p className="text-xs text-[#282829]/70 max-w-md mx-auto mt-1">
                        Cuentas con <strong className="text-emerald-700">{miControl?.diasPendientesDisfrute ?? 0} días hábiles disponibles</strong>.
                        {!esSoloLectura ? ' Cuando desees programar tu descanso remunerado, haz clic en el botón a continuación.' : ''}
                      </p>
                    </div>
                    {!esSoloLectura && (
                      <button
                        onClick={() => handleAbrirModalSolicitud(effectiveEmpleado?.id)}
                        className="px-4 py-2 bg-[#18235C] text-white text-xs font-bold rounded-lg hover:bg-[#18235C]/90 inline-flex items-center gap-2 shadow-xs mt-2"
                      >
                        <Plus className="w-4 h-4 text-[#00FF00]" />
                        <span>Radicar mi Primera Solicitud</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Vista tarjetas en móvil */}
                    <div className="md:hidden divide-y divide-[#8FA7D6]/20">
                      {misSolicitudes.map(sol => (
                        <div key={`emp-mob-${sol.id}`} className="p-4 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-[#18235C] truncate">{sol.id}</div>
                              <div className="text-[11px] text-[#282829]/70">
                                Periodo {sol.periodoCorrespondiente} · {sol.fechaSolicitud}
                              </div>
                            </div>
                            <span className="font-bold text-[#18235C] shrink-0 tabular-nums">
                              {sol.diasHabiles} d háb.
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-2.5 border border-[#8FA7D6]/20">
                            <div>
                              <span className="text-[#282829]/60 block">Salida</span>
                              <span className="font-semibold text-[#18235C] tabular-nums">{sol.fechaInicio}</span>
                            </div>
                            <div>
                              <span className="text-[#282829]/60 block">Reintegro</span>
                              <span className="font-semibold text-emerald-700 tabular-nums">{sol.fechaReintegro}</span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            {getEstadoSolicitudBadge(sol.estado)}
                            <button
                              type="button"
                              onClick={() => setSolicitudSeleccionada(sol)}
                              className="px-3 min-h-[38px] text-[#18235C] hover:bg-[#8FA7D6]/20 rounded-lg border border-[#8FA7D6]/40 text-xs font-semibold flex items-center gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Ver detalle</span>
                            </button>
                          </div>
                          {sol.estado === 'Rechazada' && sol.motivoRechazo && (
                            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                              Observación: {sol.motivoRechazo}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Vista tabla en escritorio */}
                    <div className="hidden md:block overflow-auto max-h-[65vh]">
                      <table className="w-full text-left border-separate border-spacing-0 text-xs">
                        <thead className="sticky top-0 z-20 bg-[#18235C] shadow-xs">
                          <tr className="bg-[#18235C] text-white font-semibold uppercase tracking-wider text-[10px]">
                            <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Radicado & Periodo</th>
                            <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Fechas del Descanso</th>
                            <th className="p-3.5 text-center sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Días Hábiles</th>
                            <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Compañero de Cobertura</th>
                            <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Estado de la Solicitud</th>
                            <th className="p-3.5 text-center sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Detalle</th>
                          </tr>
                        </thead>
                        <tbody className="[&_tr:not(:last-child)>td]:border-b [&_tr:not(:last-child)>td]:border-[#8FA7D6]/20">
                          {misSolicitudes.map(sol => (
                            <tr key={sol.id} className="hover:bg-[#8FA7D6]/10 transition-colors">
                              <td className="p-3.5">
                                <div className="font-bold text-[#18235C]">{sol.id}</div>
                                <div className="text-[11px] text-[#282829]/70 font-medium">
                                  Periodo: {sol.periodoCorrespondiente}
                                </div>
                                <div className="text-[10px] text-[#282829]/50">
                                  Radicada el: {sol.fechaSolicitud}
                                </div>
                              </td>

                              <td className="p-3.5">
                                <div className="font-medium text-[#282829]">
                                  Salida: <strong>{sol.fechaInicio}</strong> → Fin: {sol.fechaFin}
                                </div>
                                <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                                  Reintegro a labores: {sol.fechaReintegro}
                                </div>
                              </td>

                              <td className="p-3.5 text-center">
                                <span className="px-2.5 py-1 rounded-md bg-[#18235C]/10 border border-[#18235C]/20 font-bold text-xs text-[#18235C] tabular-nums">
                                  {sol.diasHabiles} días hábiles
                                </span>
                                <div className="text-[10px] text-[#282829]/50 mt-1">
                                  {sol.diasCalendario} d. calendario
                                </div>
                              </td>

                              <td className="p-3.5 text-[#282829]/70">
                                <div className="font-medium text-[#282829]">
                                  {sol.reemplazoCargo || 'Sin cobertura requerida'}
                                </div>
                              </td>

                              <td className="p-3.5">
                                {getEstadoSolicitudBadge(sol.estado)}
                                {(sol.estado === 'Aprobada' || sol.estado === 'Disfrutada') && sol.aprobadoPor && (
                                  <div className="text-[10px] text-[#282829]/50 mt-1">
                                    Aprobó: {sol.aprobadoPor} ({sol.fechaAprobacion || ''})
                                  </div>
                                )}
                                {sol.estado === 'Rechazada' && sol.motivoRechazo && (
                                  <div className="text-[10px] text-rose-700 mt-1 italic">
                                    Observación GH: {sol.motivoRechazo}
                                  </div>
                                )}
                              </td>

                              <td className="p-3.5 text-center">
                                <button
                                  onClick={() => setSolicitudSeleccionada(sol)}
                                  className="p-1.5 text-[#18235C] hover:bg-[#8FA7D6]/20 rounded border border-[#8FA7D6]/40 transition-colors"
                                  title="Ver comprobante de solicitud"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 2 EMPLEADO: ESTADO DE CUENTA Y PERIODOS */}
          {employeeTab === 'periodos' && (
            <div className="space-y-4">
              <div className="bg-white p-5 rounded-xl border border-[#8FA7D6]/30 shadow-xs space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-[#8FA7D6]/20 pb-3">
                  <div>
                    <h3 className="font-bold text-sm text-[#18235C]">
                      Estado de Cuenta Individual de Vacaciones
                    </h3>
                    <p className="text-[11px] text-[#282829]/70">
                      Detalle técnico de causación continua conforme al Código Sustantivo del Trabajo de Colombia.
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-[#282829]/60 block uppercase font-semibold">Vigencia Actual</span>
                    <span className="font-bold text-[#18235C]">Año 2026</span>
                  </div>
                </div>

                {/* Fórmula explicativa */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-3.5 bg-slate-50 rounded-lg border border-[#8FA7D6]/30 space-y-1">
                    <div className="text-[10px] text-[#282829]/60 uppercase font-semibold">1. Tiempo de Servicio</div>
                    <div className="text-base font-bold text-[#18235C]">{miControl?.diasLaboradosTotal || 0} días</div>
                    <div className="text-[10px] text-[#282829]/70">Desde su ingreso ({miControl?.fechaIngreso})</div>
                  </div>

                  <div className="p-3.5 bg-slate-50 rounded-lg border border-[#8FA7D6]/30 space-y-1">
                    <div className="text-[10px] text-[#282829]/60 uppercase font-semibold">2. Tasa de Causación Legal</div>
                    <div className="text-base font-bold text-[#18235C]">15 días / 360 días</div>
                    <div className="text-[10px] text-[#282829]/70">Art. 186 CST (1.25 días por cada mes completo)</div>
                  </div>

                  <div className="p-3.5 bg-emerald-50 rounded-lg border border-emerald-300 space-y-1">
                    <div className="text-[10px] text-emerald-800 uppercase font-semibold">3. Saldo Disponible</div>
                    <div className="text-base font-bold text-emerald-800">{miControl?.diasPendientesDisfrute || 0} días hábiles</div>
                    <div className="text-[10px] text-emerald-700">Listos para solicitar</div>
                  </div>
                </div>

                {/* Tabla de desglose por periodos */}
                <div className="overflow-x-auto mt-2">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#18235C] text-white font-semibold text-[10px] uppercase">
                        <th className="p-2.5">Periodo Laboral</th>
                        <th className="p-2.5 text-center">Días Causados</th>
                        <th className="p-2.5 text-center">Días Disfrutados</th>
                        <th className="p-2.5 text-center">En Solicitud</th>
                        <th className="p-2.5 text-center font-bold">Saldo Pendiente</th>
                        <th className="p-2.5">Estado del Periodo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#8FA7D6]/20">
                      <tr className="hover:bg-slate-50">
                        <td className="p-2.5 font-semibold text-[#18235C]">
                          Periodo Histórico Previo (2024 - 2025)
                        </td>
                        <td className="p-2.5 text-center">
                          {Math.min(15, (miControl?.diasDisfrutadosAcumulados || 0))} días
                        </td>
                        <td className="p-2.5 text-center">
                          {Math.min(15, (miControl?.diasDisfrutadosAcumulados || 0))} días
                        </td>
                        <td className="p-2.5 text-center">0 días</td>
                        <td className="p-2.5 text-center font-bold text-emerald-700">0 días</td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            Disfrutado y Cerrado
                          </span>
                        </td>
                      </tr>
                      <tr className="hover:bg-slate-50 bg-emerald-50/30 font-medium">
                        <td className="p-2.5 font-bold text-[#18235C]">
                          Periodo Actual en Causación (2025 - 2026)
                        </td>
                        <td className="p-2.5 text-center font-bold text-[#18235C]">
                          {miControl?.diasVacacionesCausados || 0} días
                        </td>
                        <td className="p-2.5 text-center">
                          {Math.max(0, (miControl?.diasDisfrutadosAcumulados || 0) - 15)} días
                        </td>
                        <td className="p-2.5 text-center text-amber-700">
                          {misSolicitudes.filter(s => s.estado === 'Pendiente').reduce((acc, s) => acc + s.diasHabiles, 0)} días
                        </td>
                        <td className="p-2.5 text-center font-bold text-emerald-800 text-sm">
                          {miControl?.diasPendientesDisfrute || 0} días
                        </td>
                        <td className="p-2.5">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#00FF00]/20 text-[#18235C] border border-[#00FF00]/40">
                            En causación activa
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="p-3 bg-[#8FA7D6]/15 rounded-lg border border-[#8FA7D6]/40 text-[#18235C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-[11px]">
                    <strong>Semáforo de Acumulación:</strong> Conforme al Art. 190 del CST, se recomienda disfrutar al menos 6 días continuos al año para prevenir acumulación legal.
                  </div>
                  <button
                    onClick={() => handleAbrirModalSolicitud(effectiveEmpleado?.id)}
                    className="px-3 py-1 bg-[#18235C] text-white font-semibold rounded text-xs whitespace-nowrap self-start sm:self-auto"
                  >
                    Solicitar Vacaciones
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3 EMPLEADO: GUÍA LEGAL CST */}
          {employeeTab === 'normativa' && (
            <div className="space-y-4">
              <div className="bg-white p-5 rounded-xl border border-[#8FA7D6]/30 shadow-xs space-y-4">
                <h3 className="text-base font-bold text-[#18235C] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#18235C]" />
                  Preguntas Frecuentes sobre Vacaciones para Colaboradores (CST)
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 space-y-2">
                    <div className="font-bold text-[#18235C] text-sm flex items-center gap-1.5">
                      <Palmtree className="w-4 h-4 text-[#18235C]" />
                      ¿Cuántos días de vacaciones me corresponden?
                    </div>
                    <p className="text-[#282829]/75 leading-relaxed text-[11px]">
                      Por cada año continuo laborado (360 días contables), tienes derecho a <strong>15 días hábiles remunerados</strong> de descanso (Art. 186 CST). Si llevas menos tiempo, acumulas proporcionalmente a razón de <strong>1.25 días hábiles por mes laborado</strong>.
                    </p>
                  </div>

                  <div className="p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 space-y-2">
                    <div className="font-bold text-[#18235C] text-sm flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-amber-600" />
                      ¿Con cuánta anticipación debo solicitar mis vacaciones?
                    </div>
                    <p className="text-[#282829]/75 leading-relaxed text-[11px]">
                      El Código Sustantivo del Trabajo (Art. 187 CST) establece que la época de vacaciones debe programarse con al menos <strong>15 días calendario de anticipación</strong>. Esto permite coordinar los reemplazos y no afectar las operaciones de la empresa.
                    </p>
                  </div>

                  <div className="p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 space-y-2">
                    <div className="font-bold text-[#18235C] text-sm flex items-center gap-1.5">
                      <CalendarCheck className="w-4 h-4 text-emerald-600" />
                      ¿Puedo solicitar vacaciones si no he cumplido el año?
                    </div>
                    <p className="text-[#282829]/75 leading-relaxed text-[11px]">
                      Sí. Puedes solicitar los <strong>días causados proporcionalmente</strong> que tengas acumulados a la fecha. Si deseas tomar más días, la empresa puede concederte <strong>vacaciones anticipadas</strong> previo acuerdo entre las partes (Art. 187 CST).
                    </p>
                  </div>

                  <div className="p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 space-y-2">
                    <div className="font-bold text-[#18235C] text-sm flex items-center gap-1.5">
                      <DollarSign className="w-4 h-4 text-emerald-600" />
                      ¿Cómo se pagan mis vacaciones?
                    </div>
                    <p className="text-[#282829]/75 leading-relaxed text-[11px]">
                      Conforme al Art. 192 del CST, se liquidan y pagan con base en el <strong>último salario ordinario devengado</strong> al momento de iniciar el descanso. No se computa el auxilio de transporte ni horas extras. Se pagan antes del inicio del descanso.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* VISTA MODO GESTIÓN HUMANA / ADMINISTRADOR                */}
      {/* ======================================================== */}
      {viewMode === 'admin' && (
        <div className="space-y-6">
          {/* Header Principal */}
          <div className="bg-white rounded-xl border border-[#8FA7D6]/30 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#18235C]/10 text-[#18235C] border border-[#18235C]/20 flex items-center gap-1">
                    <Palmtree className="w-3.5 h-3.5 text-[#18235C]" />
                    Control de Descansos Remunerados
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#8FA7D6]/15 text-[#18235C] border border-[#8FA7D6]/30">
                    Artículos 186 al 192 del CST
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300">
                    B GROUP INGENIERIA S.A.S.
                  </span>
                </div>
                <h2 className="text-xl font-bold text-[#18235C]">
                  Cuadro de Control de Solicitudes y Saldos de Vacaciones
                </h2>
                <p className="text-xs sm:text-sm text-[#282829]/70 mt-0.5 max-w-2xl">
                  Seguimiento exacto de causación (15 días hábiles por año continuo de servicios), semáforo de acumulación legal para prevención de contingencias (Art. 190 CST) y registro contable de provisiones en libros.
                </p>
              </div>

              <div className="flex items-center gap-2 self-start md:self-auto flex-wrap">
                {puedeGestionarVacaciones && !esSoloLectura && (
                  <button
                    id="btn-recuperar-historial-vacaciones"
                    type="button"
                    onClick={() => setModalRecuperacionOpen(true)}
                    className="px-3.5 py-2 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-lg border border-amber-300 flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                    title="Escanear fuentes reales en la nube y restaurar historial o saldos de vacaciones"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
                    <span>Restaurar Historial</span>
                  </button>
                )}

                <button
                  id="btn-ver-planilla-vacaciones"
                  onClick={() => setModalPlanillaOpen(true)}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#8FA7D6]/15 hover:bg-[#8FA7D6]/25 text-[#18235C] rounded-lg border border-[#8FA7D6]/40 flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#18235C]" />
                  <span>Planilla Oficial Imprimible</span>
                </button>

                {!esSoloLectura && (
                  <button
                    id="btn-nueva-solicitud-vacaciones"
                    onClick={() => handleAbrirModalSolicitud()}
                    className="px-4 py-2 text-xs font-semibold bg-[#18235C] hover:bg-[#18235C]/90 text-white rounded-lg flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <Plus className="w-4 h-4 text-[#00FF00]" />
                    <span>Nueva Solicitud</span>
                  </button>
                )}
              </div>
            </div>

            {/* Métricas Consolidadas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5 mt-5 pt-4 border-t border-[#8FA7D6]/20">
              <div className="p-3.5 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 min-w-0">
                <div className="text-[10px] font-semibold text-[#282829]/70 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>Días Pendientes Totales</span>
                  <Palmtree className="w-3.5 h-3.5 text-[#18235C] shrink-0" />
                </div>
                <div className="text-xl font-bold text-[#18235C] mt-0.5 tabular-nums">
                  {resumenVacaciones.totalPendientes} <span className="text-xs font-normal text-[#282829]/60">días hábiles</span>
                </div>
                <div className="text-[10px] text-[#282829]/60">Por disfrutar en la plantilla</div>
              </div>

              <div className="p-3.5 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 min-w-0">
                <div className="text-[10px] font-semibold text-[#282829]/70 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>Alertas de Acumulación</span>
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                </div>
                <div className={`text-xl font-bold mt-0.5 tabular-nums ${resumenVacaciones.alertasCriticas > 0 ? 'text-rose-700' : 'text-[#18235C]'}`}>
                  {resumenVacaciones.alertasCriticas} <span className="text-xs font-normal text-[#282829]/60">casos críticos</span>
                </div>
                <div className="text-[10px] text-[#282829]/60">Riesgo legal Art. 190 CST</div>
              </div>

              <div className="p-3.5 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 min-w-0">
                <div className="text-[10px] font-semibold text-[#282829]/70 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>Solicitudes Pendientes</span>
                  <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                </div>
                <div className="text-xl font-bold text-[#18235C] mt-0.5 tabular-nums">
                  {resumenVacaciones.pendientesAprobacion}
                </div>
                <div className="text-[10px] text-[#282829]/60">Por autorizar por GH</div>
              </div>

              <div className="p-3.5 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 min-w-0">
                <div className="text-[10px] font-semibold text-[#282829]/70 uppercase tracking-wider flex items-center justify-between gap-2">
                  <span>Provisión en Libros</span>
                  <DollarSign className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                </div>
                <div className="text-base sm:text-lg font-bold text-[#18235C] mt-0.5 tabular-nums break-words">
                  {formatCOP(resumenVacaciones.totalProvision)}
                </div>
                <div className="text-[10px] text-[#282829]/60">Pasivo laboral consolidado</div>
              </div>
            </div>

            {/* Pestañas de Navegación */}
            <div className="flex border-b border-[#8FA7D6]/20 mt-6 gap-4 sm:gap-6 text-xs font-semibold overflow-x-auto pb-0.5">
              <button
                id="tab-vacaciones-aprobaciones"
                onClick={() => setActiveTab('aprobaciones')}
                className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'aprobaciones'
                    ? 'border-[#18235C] text-[#18235C] font-bold'
                    : 'border-transparent text-[#282829]/60 hover:text-[#18235C]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Aprobación de Nómina</span>
                {resumenAprobacion.pendientesCount > 0 && (
                  <span className="px-1.5 py-0.5 bg-amber-500 text-white rounded-full text-[10px] font-bold tabular-nums">
                    {resumenAprobacion.pendientesCount}
                  </span>
                )}
              </button>
              <button
                id="tab-vacaciones-matriz"
                onClick={() => setActiveTab('matriz')}
                className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'matriz'
                    ? 'border-[#18235C] text-[#18235C] font-bold'
                    : 'border-transparent text-[#282829]/60 hover:text-[#18235C]'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Matriz de Saldos ({filteredControles.length})</span>
              </button>
              <button
                id="tab-vacaciones-solicitudes"
                onClick={() => setActiveTab('solicitudes')}
                className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'solicitudes'
                    ? 'border-[#18235C] text-[#18235C] font-bold'
                    : 'border-transparent text-[#282829]/60 hover:text-[#18235C]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Historial ({solicitudes.length})</span>
              </button>
              <button
                id="tab-vacaciones-normativa"
                onClick={() => setActiveTab('normativa')}
                className={`pb-2.5 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'normativa'
                    ? 'border-[#18235C] text-[#18235C] font-bold'
                    : 'border-transparent text-[#282829]/60 hover:text-[#18235C]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Guía Legal CST</span>
              </button>
            </div>
          </div>

      {/* TAB 0: BANDEJA DE APROBACIÓN PARA ADMINISTRADOR DE NÓMINA */}
      {activeTab === 'aprobaciones' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-[#8FA7D6]/30 shadow-xs space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#18235C]">
                  Bandeja de Aprobación de Vacaciones · Administración de Nómina
                </h3>
                <p className="text-xs text-[#282829]/70 mt-0.5">
                  Revisa saldo disponible, proyección de pago (Art. 192 CST) y autoriza o aplaza cada solicitud. Las decisiones se reflejan al instante en el saldo y estado del colaborador.
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs tabular-nums flex-wrap shrink-0">
                <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                  {resumenAprobacion.pendientesCount} pendiente(s) · {resumenAprobacion.totalDiasPendientes} d
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[#18235C] font-semibold">
                  Est. pago: {formatCOP(resumenAprobacion.totalValorEstimadoPendiente)}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between pt-2 border-t border-[#8FA7D6]/15">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-[#282829]/40 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="search-aprobacion-vacaciones"
                  type="text"
                  placeholder="Buscar por colaborador, periodo o radicado..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-[#8FA7D6]/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#18235C]/20"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                {(['Pendiente', 'Aprobada', 'Rechazada', 'TODAS'] as const).map(estado => (
                  <button
                    key={estado}
                    type="button"
                    onClick={() => setFiltroAprobacion(estado)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filtroAprobacion === estado
                        ? 'bg-white text-[#18235C] shadow-xs'
                        : 'text-[#282829]/70 hover:text-[#18235C]'
                    }`}
                  >
                    {estado === 'Pendiente'
                      ? `Pendientes (${resumenAprobacion.pendientesCount})`
                      : estado === 'Aprobada'
                      ? 'Aprobadas'
                      : estado === 'Rechazada'
                      ? 'Rechazadas'
                      : 'Todas'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {!puedeGestionarVacaciones && !esSoloLectura && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                La aprobación o rechazo de solicitudes de vacaciones está reservada para el Administrador de Nómina, Gestión Humana y Superadministrador.
              </span>
            </div>
          )}

          {solicitudesBandeja.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#8FA7D6]/30 p-8 sm:p-12 text-center space-y-2 shadow-xs">
              <CalendarCheck className="w-9 h-9 text-[#8FA7D6] mx-auto" />
              <p className="text-sm font-bold text-[#18235C]">
                {filtroAprobacion === 'Pendiente'
                  ? 'No hay solicitudes de vacaciones pendientes por aprobar'
                  : 'No se encontraron solicitudes con el filtro seleccionado'}
              </p>
              <p className="text-xs text-[#282829]/65 max-w-md mx-auto">
                Cuando un colaborador radique una solicitud de descanso desde su portal o desde Solicitudes & Permisos, aparecerá aquí lista para revisión y autorización de nómina.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {solicitudesBandeja.map(sol => {
                const emp = empleados.find(e => e.id === sol.empleadoId);
                const ctrl = controles.find(c => c.empleadoId === sol.empleadoId);
                const salarioNum = parseSalarioNumerico(emp?.contrato?.salario);
                const valorEstimado = sol.valorPagadoCOP || calcularValorEstimadoVacaciones(salarioNum, sol.diasHabiles);
                const saldoActual = ctrl?.diasPendientesDisfrute ?? 0;
                const saldoProyectado = sol.estado === 'Pendiente'
                  ? redondearDiasVacaciones(saldoActual - sol.diasHabiles)
                  : saldoActual;
                const esAnticipada = sol.estado === 'Pendiente' && sol.diasHabiles > saldoActual;

                return (
                  <article
                    key={`aprob-${sol.id}`}
                    className="bg-white rounded-xl border border-[#8FA7D6]/35 p-4 sm:p-5 shadow-xs flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="text-sm sm:text-base font-bold text-[#18235C] truncate">
                            {sol.empleadoNombre}
                          </h4>
                          <p className="text-xs text-[#282829]/65 truncate">
                            {ctrl?.cargoNombre || 'Colaborador'} · CC {emp?.documento || ctrl?.documento || 'N/A'}
                          </p>
                          <p className="text-[11px] text-[#282829]/55 mt-0.5 tabular-nums">
                            {sol.id} · Periodo {sol.periodoCorrespondiente} · Radicada {sol.fechaSolicitud}
                          </p>
                        </div>
                        <div className="shrink-0">
                          {getEstadoSolicitudBadge(sol.estado)}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs bg-slate-50 rounded-lg p-3 border border-slate-200/80">
                        <div>
                          <span className="text-[11px] text-[#282829]/60 block">Salida y fin</span>
                          <span className="font-semibold text-[#18235C] tabular-nums block">
                            {sol.fechaInicio}
                          </span>
                          <span className="text-[11px] text-[#282829]/60 tabular-nums">
                            hasta {sol.fechaFin}
                          </span>
                        </div>
                        <div>
                          <span className="text-[11px] text-[#282829]/60 block">Reintegro</span>
                          <span className="font-semibold text-emerald-700 tabular-nums block">
                            {sol.fechaReintegro}
                          </span>
                          <span className="text-[11px] text-[#282829]/60 tabular-nums">
                            {sol.diasHabiles} d háb. / {sol.diasCalendario} cal.
                          </span>
                        </div>
                        <div className="col-span-2 sm:col-span-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                          <span className="text-[11px] text-[#282829]/60 block">Valor est. (Art. 192)</span>
                          <span className="font-bold text-[#18235C] text-sm tabular-nums block">
                            {formatCOP(valorEstimado)}
                          </span>
                          <span className="text-[11px] text-[#282829]/60">
                            {sol.liquidadoEnNomina ? 'Liquidada en nómina' : 'Pendiente por liquidar'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#282829]/75">
                        <span className="tabular-nums">
                          Saldo disponible: <strong className="text-[#18235C]">{saldoActual} d</strong>
                          {sol.estado === 'Pendiente' && (
                            <>
                              {' '}→ tras aprobar: <strong className={esAnticipada ? 'text-amber-700' : 'text-emerald-700'}>{saldoProyectado} d</strong>
                              {esAnticipada ? ' (anticipadas)' : ''}
                            </>
                          )}
                        </span>
                        {sol.reemplazoCargo && (
                          <span className="text-[11px] text-[#282829]/65 truncate max-w-full">
                            Cobertura: {sol.reemplazoCargo}
                          </span>
                        )}
                      </div>

                      {sol.aprobadoPor && sol.estado === 'Aprobada' && (
                        <p className="text-[11px] text-emerald-800">
                          Aprobada por {sol.aprobadoPor} {sol.fechaAprobacion ? `· ${sol.fechaAprobacion}` : ''}
                        </p>
                      )}
                      {sol.motivoRechazo && sol.estado === 'Rechazada' && (
                        <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                          Motivo: {sol.motivoRechazo}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-3 border-t border-slate-100">
                      {puedeGestionarVacaciones && sol.estado === 'Pendiente' && (
                        <>
                          <button
                            type="button"
                            onClick={() => abrirModalDecision(sol, 'Aprobada')}
                            className="flex-1 min-h-[42px] px-4 py-2 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Check className="w-4 h-4 text-[#00FF00]" />
                            <span>Aprobar Vacaciones</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => abrirModalDecision(sol, 'Rechazada')}
                            className="flex-1 sm:flex-none min-h-[42px] px-4 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                            <span>Rechazar / Aplazar</span>
                          </button>
                        </>
                      )}

                      {puedeGestionarVacaciones && (sol.estado === 'Aprobada' || sol.estado === 'Disfrutada') && (
                        <button
                          type="button"
                          onClick={() => handleToggleLiquidadaNomina(sol)}
                          className={`flex-1 min-h-[40px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                            sol.liquidadoEnNomina
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                              : 'bg-slate-50 text-[#18235C] border-[#8FA7D6]/40 hover:bg-[#8FA7D6]/15'
                          }`}
                        >
                          <DollarSign className="w-3.5 h-3.5" />
                          <span>{sol.liquidadoEnNomina ? 'Liquidada en Nómina' : 'Marcar Liquidada en Nómina'}</span>
                        </button>
                      )}

                      <div className="flex items-center gap-2 sm:ml-auto">
                        {puedeGestionarVacaciones && (
                          <button
                            type="button"
                            onClick={() => handleAbrirEditarPeriodo(sol)}
                            className="flex-1 sm:flex-none min-h-[40px] px-3 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSolicitudSeleccionada(sol)}
                          className="min-h-[40px] px-3 py-2 rounded-lg border border-[#8FA7D6]/40 text-[#18235C] hover:bg-[#8FA7D6]/15 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                          aria-label="Ver detalle"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span className="sm:hidden">Detalle</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: MATRIZ DE SALDOS POR COLABORADOR */}
      {activeTab === 'matriz' && (
        <div className="space-y-4">
          {/* Controles de filtro */}
          <div className="bg-white p-4 rounded-xl border border-[#8FA7D6]/30 flex flex-col md:flex-row gap-3 items-center justify-between shadow-xs">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-[#282829]/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="search-colaborador-vacaciones"
                type="text"
                placeholder="Buscar colaborador, documento o cargo..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-[#8FA7D6]/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#18235C]/20 focus:border-[#18235C]"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-[#282829]">
              <Filter className="w-3.5 h-3.5 text-[#18235C]" />
              <span className="text-[11px] font-semibold text-[#18235C]">Semáforo de Acumulación:</span>
              <select
                id="filter-semaforo-vacaciones"
                value={filtroAlerta}
                onChange={e => setFiltroAlerta(e.target.value)}
                className="bg-slate-50 border border-[#8FA7D6]/40 rounded-md px-2.5 py-1 text-xs text-[#282829] focus:outline-none focus:border-[#18235C]"
              >
                <option value="TODOS">Todos los estados</option>
                <option value="Al día">Al día (&lt; 1 periodo)</option>
                <option value="1 periodo">1 periodo pendiente</option>
                <option value="Crítico (≥ 2 periodos)">Crítico (≥ 2 periodos)</option>
              </select>
            </div>
          </div>

          {/* Tarjetas móviles para Matriz de Saldos */}
          <div className="md:hidden space-y-3">
            {filteredControles.map(c => (
              <div key={`mob-ctrl-${c.empleadoId}`} className="bg-white rounded-xl border border-[#8FA7D6]/30 p-4 shadow-xs space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[#18235C] text-sm truncate">{c.empleadoNombre}</div>
                    <div className="text-[11px] text-[#282829]/70 truncate">{c.cargoNombre} · CC {c.documento}</div>
                    <div className="text-[11px] text-[#282829]/55 tabular-nums">Ingreso: {c.fechaIngreso}</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-[#18235C]/10 text-[#18235C] font-bold text-xs border border-[#18235C]/20 shrink-0 tabular-nums">
                    {c.diasPendientesDisfrute} d pend.
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2.5 border border-[#8FA7D6]/20 tabular-nums">
                  <div>
                    <span className="text-[10px] text-[#282829]/60 block">Causados</span>
                    <span className="font-bold text-[#282829]">{c.diasVacacionesCausados} d</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#282829]/60 block">Disfrutados</span>
                    <span className="font-bold text-[#18235C]">{c.diasDisfrutadosAcumulados} d</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#282829]/60 block">En solicitud</span>
                    <span className="font-bold text-amber-700">{c.diasEnSolicitud} d</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {getAlertaBadge(c.estadoAlerta)}
                  <span className="text-xs font-bold text-[#18235C] tabular-nums">
                    Provisión: {formatCOP(c.provisionAcumuladaCOP)}
                  </span>
                </div>
                {!esSoloLectura && (
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    {puedeGestionarVacaciones && (
                      <button
                        type="button"
                        onClick={() => handleAbrirEditarSaldo(c)}
                        className="flex-1 min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg bg-amber-50 text-amber-900 border border-amber-300 flex items-center justify-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar saldo</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleAbrirModalSolicitud(c.empleadoId)}
                      className="flex-1 min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg bg-[#18235C] text-white flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Programar</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
            {filteredControles.length === 0 && (
              <div className="bg-white rounded-xl border border-[#8FA7D6]/30 p-8 text-center text-xs text-[#282829]/65">
                {empleados.length === 0
                  ? 'No hay colaboradores registrados.'
                  : 'No se encontraron registros con los filtros actuales.'}
              </div>
            )}
          </div>

          {/* Tabla de la Matriz de Control (Escritorio con encabezado fijo) */}
          <div className="hidden md:block bg-white rounded-xl border border-[#8FA7D6]/30 overflow-hidden shadow-sm">
            <div className="overflow-auto max-h-[68vh]">
              <table className="w-full text-left border-separate border-spacing-0 text-xs">
                <thead className="sticky top-0 z-20 bg-[#18235C] shadow-xs">
                  <tr className="bg-[#18235C] text-white font-semibold uppercase tracking-wider text-[10px]">
                    <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Colaborador & Cargo</th>
                    <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Fecha Ingreso</th>
                    <th className="p-3.5 text-center sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Días Causados</th>
                    <th className="p-3.5 text-center sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Días Disfrutados</th>
                    <th className="p-3.5 text-center sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">En Solicitud</th>
                    <th className="p-3.5 text-center font-bold sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Saldo Pendiente</th>
                    <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Semáforo Legal</th>
                    <th className="p-3.5 text-right sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Provisión en Libros</th>
                    <th className="p-3.5 text-center sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Acciones</th>
                  </tr>
                </thead>
                <tbody className="[&_tr:not(:last-child)>td]:border-b [&_tr:not(:last-child)>td]:border-[#8FA7D6]/20">
                  {filteredControles.map(c => (
                    <tr key={c.empleadoId} className="hover:bg-[#8FA7D6]/10 transition-colors">
                      <td className="p-3.5">
                        <div className="font-bold text-[#18235C]">{c.empleadoNombre}</div>
                        <div className="text-[11px] text-[#282829]/70">{c.cargoNombre}</div>
                        <div className="text-[10px] text-[#282829]/50">CC: {c.documento}</div>
                      </td>

                      <td className="p-3.5 text-[#282829] tabular-nums">
                        <div className="font-medium text-[#282829]">{c.fechaIngreso}</div>
                        <div className="text-[10px] text-[#282829]/50">{c.diasLaboradosTotal} días lab.</div>
                      </td>

                      <td className="p-3.5 text-center font-medium text-[#282829] tabular-nums">
                        {c.diasVacacionesCausados} d
                      </td>

                      <td className="p-3.5 text-center font-semibold text-[#18235C] tabular-nums">
                        <div>{c.diasDisfrutadosAcumulados} d</div>
                        {c.ultimoPeriodoDisfrutado && c.ultimoPeriodoDisfrutado !== 'Ninguno' && (
                          <div className="text-[10px] font-normal text-[#282829]/60 mt-0.5">
                            {c.ultimoPeriodoDisfrutado}
                          </div>
                        )}
                      </td>

                      <td className="p-3.5 text-center tabular-nums">
                        {c.diasEnSolicitud > 0 ? (
                          <span className="px-2 py-0.5 bg-amber-100 text-amber-800 font-bold rounded">
                            {c.diasEnSolicitud} d
                          </span>
                        ) : (
                          <span className="text-[#282829]/40">0</span>
                        )}
                      </td>

                      <td className="p-3.5 text-center tabular-nums">
                        <span className="px-2.5 py-1 rounded-md bg-[#18235C]/10 text-[#18235C] font-bold text-xs border border-[#18235C]/20">
                          {c.diasPendientesDisfrute} días
                        </span>
                      </td>

                      <td className="p-3.5">
                        {getAlertaBadge(c.estadoAlerta)}
                      </td>

                      <td className="p-3.5 text-right font-medium text-[#18235C] tabular-nums">
                        {formatCOP(c.provisionAcumuladaCOP)}
                      </td>

                      <td className="p-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {puedeGestionarVacaciones && (
                            <button
                              type="button"
                              onClick={() => handleAbrirEditarSaldo(c)}
                              className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 transition-colors flex items-center gap-1 cursor-pointer"
                              title="Editar días disfrutados, último periodo y días programados"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Editar</span>
                            </button>
                          )}
                          {!esSoloLectura && (
                            <button
                              type="button"
                              onClick={() => handleAbrirModalSolicitud(c.empleadoId)}
                              className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#18235C]/10 text-[#18235C] hover:bg-[#18235C] hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
                              title="Programar nuevo periodo de vacaciones"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Programar</span>
                            </button>
                          )}
                          {esSoloLectura && (
                            <span className="text-[10px] text-[#282829]/45 italic">Solo lectura</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredControles.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-[#282829]/60">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Palmtree className="w-8 h-8 text-[#8FA7D6]" />
                          <p className="font-semibold text-sm text-[#18235C]">
                            {empleados.length === 0
                              ? 'Base de datos limpia: No hay colaboradores registrados'
                              : 'No se encontraron registros de vacaciones con los filtros actuales'}
                          </p>
                          <p className="text-xs text-[#282829]/60 max-w-md">
                            {empleados.length === 0
                              ? 'Los datos de prueba han sido limpiados. Diríjase al módulo de Empleados para registrar o importar el personal real de su organización.'
                              : 'Intente buscar con otro nombre o cambie el filtro de acumulación.'}
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HISTORIAL DE SOLICITUDES Y APROBACIONES */}
      {activeTab === 'solicitudes' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-[#8FA7D6]/30 flex flex-col md:flex-row gap-3 items-center justify-between shadow-xs">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-[#282829]/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="search-solicitudes-vacaciones"
                type="text"
                placeholder="Buscar solicitud por colaborador..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-[#8FA7D6]/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#18235C]/20"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-[#282829]">
              <Filter className="w-3.5 h-3.5 text-[#18235C]" />
              <span className="text-[11px] font-semibold text-[#18235C]">Estado Solicitud:</span>
              <select
                id="filter-estado-solicitud-vacaciones"
                value={filtroEstadoSolicitud}
                onChange={e => setFiltroEstadoSolicitud(e.target.value)}
                className="bg-slate-50 border border-[#8FA7D6]/40 rounded-md px-2.5 py-1 text-xs text-[#282829] focus:outline-none focus:border-[#18235C]"
              >
                <option value="TODOS">Todos los estados</option>
                <option value="Pendiente">Pendientes de Aprobación</option>
                <option value="Aprobada">Aprobadas</option>
                <option value="Disfrutada">Disfrutadas</option>
                <option value="Rechazada">Rechazadas / Aplazadas</option>
              </select>
            </div>
          </div>

          {/* Tarjetas móviles para Historial de Solicitudes */}
          <div className="md:hidden space-y-3">
            {filteredSolicitudes.map(sol => (
              <div key={`mob-sol-${sol.id}`} className="bg-white rounded-xl border border-[#8FA7D6]/30 p-4 shadow-xs space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[#18235C] text-sm truncate">{sol.empleadoNombre}</div>
                    <div className="text-[11px] text-[#282829]/60 tabular-nums">
                      {sol.id} · Periodo {sol.periodoCorrespondiente}
                    </div>
                  </div>
                  <span className="font-bold text-[#18235C] shrink-0 tabular-nums">{sol.diasHabiles} d</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-2.5 border border-[#8FA7D6]/20 tabular-nums">
                  <div>
                    <span className="text-[#282829]/60 block">Salida</span>
                    <span className="font-semibold text-[#18235C]">{sol.fechaInicio}</span>
                  </div>
                  <div>
                    <span className="text-[#282829]/60 block">Reintegro</span>
                    <span className="font-semibold text-emerald-700">{sol.fechaReintegro}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {getEstadoSolicitudBadge(sol.estado)}
                  {(sol.estado === 'Aprobada' || sol.estado === 'Disfrutada') && sol.aprobadoPor && (
                    <span className="text-[11px] text-[#282829]/60 truncate">Por: {sol.aprobadoPor}</span>
                  )}
                </div>
                {sol.estado === 'Rechazada' && sol.motivoRechazo && (
                  <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                    Motivo: {sol.motivoRechazo}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  {puedeGestionarVacaciones && sol.estado === 'Pendiente' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleAprobarSolicitud(sol.id)}
                        className="flex-1 min-h-[40px] px-3 bg-[#18235C] text-white rounded-lg font-semibold text-xs flex items-center justify-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5 text-[#00FF00]" />
                        <span>Aprobar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRechazarSolicitud(sol.id)}
                        className="flex-1 min-h-[40px] px-3 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg font-semibold text-xs flex items-center justify-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Rechazar</span>
                      </button>
                    </>
                  )}
                  {puedeGestionarVacaciones && (
                    <button
                      type="button"
                      onClick={() => handleAbrirEditarPeriodo(sol)}
                      className="flex-1 min-h-[40px] px-3 bg-amber-50 text-amber-900 border border-amber-300 rounded-lg font-semibold text-xs flex items-center justify-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSolicitudSeleccionada(sol)}
                    className="min-h-[40px] px-3 text-[#18235C] border border-[#8FA7D6]/40 rounded-lg font-semibold text-xs flex items-center justify-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Ver</span>
                  </button>
                </div>
              </div>
            ))}
            {filteredSolicitudes.length === 0 && (
              <div className="bg-white rounded-xl border border-[#8FA7D6]/30 p-8 text-center text-xs text-[#282829]/65">
                No hay solicitudes de vacaciones registradas.
              </div>
            )}
          </div>

          <div className="hidden md:block bg-white rounded-xl border border-[#8FA7D6]/30 overflow-hidden shadow-sm">
            <div className="overflow-auto max-h-[68vh]">
              <table className="w-full text-left border-separate border-spacing-0 text-xs">
                <thead className="sticky top-0 z-20 bg-[#18235C] shadow-xs">
                  <tr className="bg-[#18235C] text-white font-semibold uppercase tracking-wider text-[10px]">
                    <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Radicado & Colaborador</th>
                    <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Periodo Causado</th>
                    <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Fechas Salida y Retorno</th>
                    <th className="p-3.5 text-center sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Días Hábiles</th>
                    <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Reemplazo Asignado</th>
                    <th className="p-3.5 sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Estado</th>
                    <th className="p-3.5 text-right sticky top-0 z-20 bg-[#18235C] border-b border-[#0f173e]">Acciones</th>
                  </tr>
                </thead>
                <tbody className="[&_tr:not(:last-child)>td]:border-b [&_tr:not(:last-child)>td]:border-[#8FA7D6]/20">
                  {filteredSolicitudes.map(sol => (
                    <tr key={sol.id} className="hover:bg-[#8FA7D6]/10 transition-colors">
                      <td className="p-3.5">
                        <div className="font-bold text-[#18235C]">{sol.empleadoNombre}</div>
                        <div className="text-[10px] text-[#282829]/50">Radicado: {sol.id} • Solicitado: {sol.fechaSolicitud}</div>
                      </td>

                      <td className="p-3.5 text-[#282829]">
                        <span className="font-semibold text-[#18235C]">{sol.periodoCorrespondiente}</span>
                      </td>

                      <td className="p-3.5 text-[#282829]">
                        <div className="font-medium">
                          Salida: <strong>{sol.fechaInicio}</strong> → Fin: {sol.fechaFin}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-semibold">
                          Reintegro a labores: {sol.fechaReintegro}
                        </div>
                      </td>

                      <td className="p-3.5 text-center">
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-[#8FA7D6]/40 font-bold text-xs text-[#18235C]">
                          {sol.diasHabiles} d
                        </span>
                        <div className="text-[10px] text-[#282829]/50 mt-0.5">{sol.diasCalendario} d cal.</div>
                      </td>

                      <td className="p-3.5 text-[#282829]/70">
                        {sol.reemplazoCargo || 'Sin reemplazo requerido'}
                      </td>

                      <td className="p-3.5">
                        {getEstadoSolicitudBadge(sol.estado)}
                        {(sol.estado === 'Aprobada' || sol.estado === 'Disfrutada') && sol.aprobadoPor && (
                          <div className="text-[10px] text-[#282829]/50 mt-0.5">
                            Por: {sol.aprobadoPor}
                          </div>
                        )}
                        {sol.estado === 'Rechazada' && sol.motivoRechazo && (
                          <div className="text-[10px] text-rose-700 mt-0.5 italic">
                            Motivo: {sol.motivoRechazo}
                          </div>
                        )}
                      </td>

                      <td className="p-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {puedeGestionarVacaciones && sol.estado === 'Pendiente' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleAprobarSolicitud(sol.id)}
                                className="px-2.5 py-1 bg-[#18235C] hover:bg-[#18235C]/90 text-white rounded font-semibold text-xs transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
                                title="Aprobar vacaciones"
                              >
                                <Check className="w-3 h-3 text-[#00FF00]" />
                                <span>Aprobar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRechazarSolicitud(sol.id)}
                                className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded font-semibold text-xs border border-rose-200 transition-colors cursor-pointer"
                                title="Rechazar o aplazar"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          {puedeGestionarVacaciones && (
                            <button
                              type="button"
                              onClick={() => handleAbrirEditarPeriodo(sol)}
                              className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded font-semibold text-xs border border-amber-300 transition-colors flex items-center gap-1 cursor-pointer"
                              title="Editar periodo disfrutado o programado"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Editar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSolicitudSeleccionada(sol)}
                            className="p-1.5 text-[#18235C] hover:text-[#18235C] hover:bg-[#8FA7D6]/20 rounded border border-[#8FA7D6]/40 cursor-pointer"
                            title="Ver detalle completo"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredSolicitudes.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-[#282829]/60">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Calendar className="w-8 h-8 text-[#8FA7D6]" />
                          <p className="font-semibold text-sm text-[#18235C]">
                            No hay solicitudes de vacaciones registradas
                          </p>
                          <p className="text-xs text-[#282829]/60 max-w-md">
                            Las solicitudes que tramiten los colaboradores o que programe el área de Gestión Humana aparecerán aquí para su respectiva aprobación y resolución.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: GUÍA LEGAL & NORMATIVA CST */}
      {activeTab === 'normativa' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-xl border border-[#8FA7D6]/30 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-[#18235C] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#18235C]" />
              Compendio Normativo de Vacaciones Laborales en Colombia (CST)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 space-y-2">
                <div className="font-bold text-[#18235C] text-sm">
                  1. Derecho al Descanso Remunerado (Art. 186 CST)
                </div>
                <p className="text-[#282829]/75 leading-relaxed">
                  Los trabajadores que hubieren prestado sus servicios durante un (1) año continuo tienen derecho a <strong>quince (15) días hábiles consecutivos de vacaciones remuneradas</strong>. Para su cómputo los sábados se computan según la jornada pactada de la empresa (si la jornada habitual no incluye sábados, no se contabilizan).
                </p>
              </div>

              <div className="p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 space-y-2">
                <div className="font-bold text-[#18235C] text-sm">
                  2. Época de las Vacaciones (Art. 187 CST)
                </div>
                <p className="text-[#282829]/75 leading-relaxed">
                  La época de las vacaciones debe ser señalada por el empleador a más tardar dentro del año subsiguiente a la causación. El empleador debe dar a conocer al trabajador con quince (15) días de anticipación la fecha en que le concederá el goce del descanso.
                </p>
              </div>

              <div className="p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 space-y-2">
                <div className="font-bold text-[#18235C] text-sm">
                  3. Acumulación de Vacaciones (Art. 190 CST)
                </div>
                <p className="text-[#282829]/75 leading-relaxed">
                  El trabajador debe gozar anualmente por lo menos de seis (6) días continuos de vacaciones, los cuales no son acumulables. Las partes pueden convenir en acumular los días restantes hasta por <strong>dos (2) años</strong> (o hasta por 4 años en el caso de trabajadores técnicos o de confianza).
                </p>
              </div>

              <div className="p-4 bg-gradient-to-br from-[#18235C]/5 to-transparent rounded-lg border border-[#8FA7D6]/30 space-y-2">
                <div className="font-bold text-[#18235C] text-sm">
                  4. Compensación en Dinero (Art. 189 CST)
                </div>
                <p className="text-[#282829]/75 leading-relaxed">
                  El empleador y el trabajador pueden acordar por escrito, previa solicitud del colaborador, compensar en dinero hasta la <strong>mitad (50%) de las vacaciones causadas</strong> sin necesidad de disfrutarlas físicamente. El 50% restante debe disfrutarse obligatoriamente en tiempo de descanso.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
        </div>
      )}

      {/* MODAL REGISTRAR NUEVA SOLICITUD */}
      {modalNuevaSolicitudOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#8FA7D6] max-w-lg w-full overflow-hidden shadow-2xl space-y-0 max-h-[92dvh] flex flex-col">
            <div className="bg-[#18235C] text-white p-3.5 sm:p-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Palmtree className="w-5 h-5 text-[#00FF00] shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-bold text-sm sm:text-base text-white truncate">
                    {viewMode === 'empleado' ? 'Radicar Solicitud de Vacaciones' : 'Programar Solicitud de Vacaciones'}
                  </h3>
                  <div className="text-[11px] text-[#8FA7D6] truncate">B GROUP INGENIERIA S.A.S.</div>
                </div>
              </div>
              <button
                onClick={() => {
                  setModalNuevaSolicitudOpen(false);
                  setAprobarDirectoAdmin(false);
                  setErrorNuevaSolicitud(null);
                }}
                className="text-white/70 hover:text-white transition-colors p-1 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCrearSolicitud} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <div>
                <label className="block font-semibold text-[#18235C] mb-1">
                  Colaborador Solicitante *
                </label>
                {viewMode === 'empleado' && !isSuperAdmin ? (
                  <div className="p-2.5 bg-slate-50 rounded-lg border border-[#8FA7D6]/40 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-[#18235C]">{effectiveEmpleado?.nombre}</div>
                      <div className="text-[10px] text-[#282829]/60">
                        {miControl?.cargoNombre || 'Colaborador'} • CC: {effectiveEmpleado?.documento}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-emerald-700 block font-semibold">Saldo Disponible:</span>
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-xs border border-emerald-300">
                        {miControl?.diasPendientesDisfrute ?? 0} días hábiles
                      </span>
                    </div>
                  </div>
                ) : (
                  <select
                    value={formSolicitud.empleadoId}
                    onChange={e => setFormSolicitud({ ...formSolicitud, empleadoId: e.target.value })}
                    className="w-full bg-slate-50 border border-[#8FA7D6]/40 rounded-lg px-2.5 py-1.5 font-medium text-[#282829] focus:outline-none focus:border-[#18235C]"
                  >
                    {empleados.map(emp => {
                      const ctrl = controles.find(c => c.empleadoId === emp.id);
                      return (
                        <option key={emp.id} value={emp.id}>
                          {emp.nombre} — Cód/CC: {emp.documento || emp.codigo} (Saldo: {ctrl?.diasPendientesDisfrute || 15} d)
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    Fecha de Inicio del Descanso *
                  </label>
                  <input
                    type="date"
                    required
                    value={formSolicitud.fechaInicio}
                    onChange={e => setFormSolicitud({ ...formSolicitud, fechaInicio: e.target.value })}
                    className="w-full bg-slate-50 border border-[#8FA7D6]/40 rounded-lg px-2.5 py-1.5 font-medium focus:outline-none focus:border-[#18235C]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    Días Hábiles a Disfrutar *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    value={formSolicitud.diasHabiles}
                    onChange={e => setFormSolicitud({ ...formSolicitud, diasHabiles: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-[#8FA7D6]/40 rounded-lg px-2.5 py-1.5 font-bold text-[#18235C] focus:outline-none focus:border-[#18235C]"
                  />
                  <span className="text-[10px] text-[#282829]/60">Mínimo legal 6 días continuos</span>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#18235C] mb-1">
                  Periodo Causado al que se Imputa
                </label>
                <select
                  value={formSolicitud.periodoCorrespondiente}
                  onChange={e => setFormSolicitud({ ...formSolicitud, periodoCorrespondiente: e.target.value })}
                  className="w-full bg-slate-50 border border-[#8FA7D6]/40 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#18235C]"
                >
                  {PERIODOS_VACACIONES_SUGERIDOS.map(periodo => (
                    <option key={periodo} value={periodo}>Periodo {periodo}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#18235C] mb-1">
                  Cobertura / Cargo de Reemplazo
                </label>
                <input
                  type="text"
                  value={formSolicitud.reemplazoCargo}
                  onChange={e => setFormSolicitud({ ...formSolicitud, reemplazoCargo: e.target.value })}
                  className="w-full bg-slate-50 border border-[#8FA7D6]/40 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#18235C]"
                  placeholder="Ej. Técnico de guardia o Coordinador alterno"
                />
              </div>

              {puedeGestionarVacaciones && viewMode === 'admin' && (
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/70 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={aprobarDirectoAdmin}
                    onChange={e => setAprobarDirectoAdmin(e.target.checked)}
                    className="mt-0.5 rounded border-amber-400 text-[#18235C] focus:ring-[#18235C]"
                  />
                  <span className="text-[11px] text-amber-950 leading-snug">
                    <strong className="block">Aprobar inmediatamente y descontar del saldo</strong>
                    Si se deja desmarcada, la solicitud quedará en estado <strong>Pendiente de Aprobación</strong> tanto en Solicitudes como en el portal del colaborador.
                  </span>
                </label>
              )}

              <div className="p-3 bg-[#8FA7D6]/15 rounded-lg border border-[#8FA7D6]/40 text-[#18235C]">
                <strong>Nota de Ley (Art. 192 CST):</strong> Las vacaciones se remuneran con base en el último salario ordinario devengado al momento de iniciar el descanso, excluyendo auxilio de transporte y horas extras.
              </div>

              {errorNuevaSolicitud && (
                <div className="p-3 bg-rose-50 border border-rose-300 rounded-lg text-rose-900 font-semibold text-[11px] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span>{errorNuevaSolicitud}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#8FA7D6]/20">
                <button
                  type="button"
                  disabled={enviandoSolicitud}
                  onClick={() => {
                    setModalNuevaSolicitudOpen(false);
                    setAprobarDirectoAdmin(false);
                    setErrorNuevaSolicitud(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg border border-[#8FA7D6]/40 text-[#282829] hover:bg-slate-50 transition-colors disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={enviandoSolicitud}
                  className="px-4 py-1.5 rounded-lg bg-[#18235C] text-white font-semibold hover:bg-[#18235C]/90 transition-colors shadow-xs disabled:opacity-60"
                >
                  {enviandoSolicitud
                    ? 'Enviando...'
                    : puedeGestionarVacaciones && viewMode === 'admin' && aprobarDirectoAdmin
                      ? 'Registrar y Aprobar'
                      : 'Registrar Solicitud'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DETALLE DE SOLICITUD */}
      {solicitudSeleccionada && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#8FA7D6] max-w-md w-full overflow-hidden shadow-2xl space-y-0">
            <div className="bg-[#18235C] text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#00FF00]" />
                <div>
                  <h3 className="font-bold text-sm text-white">Detalle de Solicitud de Vacaciones</h3>
                  <div className="text-[10px] text-[#8FA7D6]">Radicado: {solicitudSeleccionada.id}</div>
                </div>
              </div>
              <button
                onClick={() => setSolicitudSeleccionada(null)}
                className="text-white/70 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="bg-[#8FA7D6]/10 p-3 rounded-lg border border-[#8FA7D6]/30">
                <div className="font-bold text-[#18235C] text-sm">{solicitudSeleccionada.empleadoNombre}</div>
                <div className="text-[11px] text-[#282829]/70">Periodo imputado: {solicitudSeleccionada.periodoCorrespondiente}</div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 bg-slate-50 rounded border border-[#8FA7D6]/20">
                  <div className="text-[#282829]/60">Fecha de salida:</div>
                  <div className="font-bold text-[#18235C]">{solicitudSeleccionada.fechaInicio}</div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-[#8FA7D6]/20">
                  <div className="text-[#282829]/60">Fecha de reintegro:</div>
                  <div className="font-bold text-emerald-700">{solicitudSeleccionada.fechaReintegro}</div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-[#8FA7D6]/20">
                  <div className="text-[#282829]/60">Días hábiles:</div>
                  <div className="font-bold text-[#18235C]">{solicitudSeleccionada.diasHabiles} días</div>
                </div>
                <div className="p-2 bg-slate-50 rounded border border-[#8FA7D6]/20">
                  <div className="text-[#282829]/60">Estado:</div>
                  <div className="font-bold">{solicitudSeleccionada.estado}</div>
                </div>
              </div>
              {solicitudSeleccionada.reemplazoCargo && (
                <div className="text-[11px] text-[#282829]">
                  <strong>Cargo de reemplazo:</strong> {solicitudSeleccionada.reemplazoCargo}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-[#8FA7D6]/20">
                {puedeGestionarVacaciones && (
                  <button
                    type="button"
                    onClick={() => handleAbrirEditarPeriodo(solicitudSeleccionada)}
                    className="px-3.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editar Periodo</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSolicitudSeleccionada(null)}
                  className="px-4 py-1.5 bg-[#18235C] text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PLANILLA ANUAL IMPRIMIBLE */}
      {modalPlanillaOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#8FA7D6] max-w-3xl w-full p-4 sm:p-6 shadow-2xl space-y-4 max-h-[92dvh] overflow-y-auto print:p-0 print:shadow-none">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-[#8FA7D6]/30 pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileSpreadsheet className="w-5 h-5 text-[#18235C] shrink-0" />
                <h3 className="font-bold text-sm sm:text-base text-[#18235C] leading-tight">
                  Planilla Oficial de Control Anual de Vacaciones (Art. 187 CST)
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-[#18235C] text-white rounded text-xs font-semibold flex items-center gap-1.5 shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5 text-[#00FF00]" />
                  Imprimir Planilla
                </button>
                <button
                  onClick={() => setModalPlanillaOpen(false)}
                  className="p-1 text-[#282829]/70 hover:text-[#18235C]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 border border-[#8FA7D6]/40 rounded-lg space-y-4 bg-white text-xs">
              <div className="flex justify-between items-start border-b border-[#8FA7D6]/20 pb-3">
                <div>
                  <h4 className="font-bold text-sm text-[#18235C]">
                    {empresa?.razonSocial || empresa?.nombreComercial || 'Empresa'}{empresa?.nit ? ` - NIT ${empresa.nit}${empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}` : ''}
                  </h4>
                  <div className="text-[11px] text-[#282829]/70">Libro de Registro y Control de Vacaciones del Personal</div>
                </div>
                <div className="text-right text-[10px] text-[#282829]/70">
                  <div>Vigencia: 2026</div>
                  <div>Generado: {new Date().toLocaleDateString('es-CO')}</div>
                </div>
              </div>

              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#18235C] text-white font-semibold">
                    <th className="p-2">Colaborador</th>
                    <th className="p-2">Cédula</th>
                    <th className="p-2">Ingreso</th>
                    <th className="p-2 text-center">Causados</th>
                    <th className="p-2 text-center">Disfrutados</th>
                    <th className="p-2 text-center">Saldo</th>
                    <th className="p-2">Estado</th>
                    <th className="p-2 text-right">Provisión COP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#8FA7D6]/20">
                  {controles.map(c => (
                    <tr key={c.empleadoId} className="hover:bg-[#8FA7D6]/10">
                      <td className="p-2 font-medium text-[#18235C]">{c.empleadoNombre}</td>
                      <td className="p-2 text-[#282829]/70">{c.documento}</td>
                      <td className="p-2 text-[#282829]/70">{c.fechaIngreso}</td>
                      <td className="p-2 text-center">{c.diasVacacionesCausados}</td>
                      <td className="p-2 text-center">{c.diasDisfrutadosAcumulados}</td>
                      <td className="p-2 text-center font-bold text-[#18235C]">{c.diasPendientesDisfrute}</td>
                      <td className="p-2">{c.estadoAlerta}</td>
                      <td className="p-2 text-right">{formatCOP(c.provisionAcumuladaCOP)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="pt-6 grid grid-cols-2 gap-8 text-center text-[10px] text-[#282829]/70">
                <div className="border-t border-[#8FA7D6]/30 pt-2">
                  <div className="font-bold text-[#18235C]">Marcela Rueda</div>
                  <div>Directora de Gestión Humana</div>
                </div>
                <div className="border-t border-[#8FA7D6]/30 pt-2">
                  <div className="font-bold text-[#18235C]">Andrés Pinilla</div>
                  <div>Representante Legal / Gerente General</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* MODAL EDITAR SALDOS Y PERIODOS DISFRUTADOS (TAB 1 - ADMIN / GESTOR TH) */}
      {controlAEditar && puedeGestionarVacaciones && (() => {
        const empObj = empleados.find(e => e.id === controlAEditar.empleadoId);
        const salarioNum = parseSalarioNumerico(empObj?.contrato?.salario);
        const preview = aplicarEdicionControlVacaciones(controlAEditar, {
          diasDisfrutadosAcumulados: Number(formEditarSaldo.diasDisfrutadosAcumulados) || 0,
          diasEnSolicitud: Number(formEditarSaldo.diasEnSolicitud) || 0,
          ultimoPeriodoDisfrutado: formEditarSaldo.ultimoPeriodoDisfrutado,
          salarioMensual: salarioNum
        });
        const superaCausados = preview.diasDisfrutadosAcumulados > controlAEditar.diasVacacionesCausados;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-[#8FA7D6] max-w-lg w-full overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col">
              <div className="bg-[#18235C] text-white p-3.5 sm:p-4 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Edit3 className="w-5 h-5 text-[#00FF00] shrink-0" />
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm sm:text-base text-white truncate">
                      Editar Saldos y Periodos Disfrutados
                    </h3>
                    <div className="text-[11px] text-[#8FA7D6] truncate">
                      {controlAEditar.empleadoNombre} • CC: {controlAEditar.documento}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setControlAEditar(null)}
                  className="text-white/70 hover:text-white transition-colors cursor-pointer p-1 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleGuardarEditarSaldo} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
                {errorEditarSaldo && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{errorEditarSaldo}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-lg border border-[#8FA7D6]/30">
                  <div>
                    <div className="text-[10px] text-[#282829]/60 font-semibold uppercase">Fecha de Ingreso</div>
                    <div className="font-bold text-[#18235C]">{controlAEditar.fechaIngreso}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#282829]/60 font-semibold uppercase">Días Causados (Art. 186 CST)</div>
                    <div className="font-bold text-[#18235C]">{controlAEditar.diasVacacionesCausados} días hábiles</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#18235C] mb-1">
                      Días Disfrutados Acumulados *
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      required
                      value={formEditarSaldo.diasDisfrutadosAcumulados}
                      onChange={e =>
                        setFormEditarSaldo({
                          ...formEditarSaldo,
                          diasDisfrutadosAcumulados: Number(e.target.value)
                        })
                      }
                      className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-bold text-[#18235C] focus:outline-none focus:border-[#18235C]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-[#18235C] mb-1">
                      Días Programados / En Solicitud
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      required
                      value={formEditarSaldo.diasEnSolicitud}
                      onChange={e =>
                        setFormEditarSaldo({
                          ...formEditarSaldo,
                          diasEnSolicitud: Number(e.target.value)
                        })
                      }
                      className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-bold text-[#18235C] focus:outline-none focus:border-[#18235C]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    Último Periodo Disfrutado / Programado
                  </label>
                  <input
                    type="text"
                    list="periodos-vacaciones-opciones"
                    value={formEditarSaldo.ultimoPeriodoDisfrutado}
                    onChange={e =>
                      setFormEditarSaldo({
                        ...formEditarSaldo,
                        ultimoPeriodoDisfrutado: e.target.value
                      })
                    }
                    placeholder="Ej. 2024 - 2025 o Ninguno"
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-medium text-[#18235C] focus:outline-none focus:border-[#18235C]"
                  />
                  <datalist id="periodos-vacaciones-opciones">
                    <option value="Ninguno" />
                    {PERIODOS_VACACIONES_SUGERIDOS.map(p => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>

                {superaCausados && (
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                    <span>
                      Los días disfrutados ({preview.diasDisfrutadosAcumulados}) superan los días causados ({controlAEditar.diasVacacionesCausados}). El saldo pendiente se fijará en 0 días (vacaciones anticipadas).
                    </span>
                  </div>
                )}

                <div className="p-3.5 bg-[#18235C]/5 rounded-lg border border-[#8FA7D6]/40 space-y-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#18235C]">
                    Vista previa del saldo recalculado
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-white rounded-md p-2 border border-[#8FA7D6]/30">
                      <div className="text-[10px] text-[#282829]/60">Saldo Pendiente</div>
                      <div className="font-bold text-sm text-[#18235C]">{preview.diasPendientesDisfrute} d</div>
                    </div>
                    <div className="bg-white rounded-md p-2 border border-[#8FA7D6]/30">
                      <div className="text-[10px] text-[#282829]/60">Periodos Pend.</div>
                      <div className="font-bold text-sm text-[#18235C]">{preview.periodosAcumulados}</div>
                    </div>
                    <div className="bg-white rounded-md p-2 border border-[#8FA7D6]/30">
                      <div className="text-[10px] text-[#282829]/60">Provisión COP</div>
                      <div className="font-bold text-xs text-emerald-700">{formatCOP(preview.provisionAcumuladaCOP)}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-[#282829]/70">Semáforo Legal resultante:</span>
                    {getAlertaBadge(preview.estadoAlerta)}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-[#8FA7D6]/20">
                  <button
                    type="button"
                    onClick={() => setControlAEditar(null)}
                    className="px-3.5 py-1.5 rounded-lg border border-[#8FA7D6]/40 text-[#282829] hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#18235C] text-white font-semibold hover:bg-[#18235C]/90 transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-[#00FF00]" />
                    <span>Guardar Cambios</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL EDITAR PERIODO DISFRUTADO O PROGRAMADO (TAB 2 - ADMIN / GESTOR TH) */}
      {solicitudAEditar && puedeGestionarVacaciones && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#8FA7D6] max-w-xl w-full overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col">
            <div className="bg-[#18235C] text-white p-3.5 sm:p-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarCheck className="w-5 h-5 text-[#00FF00] shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-bold text-sm sm:text-base text-white truncate">
                    Editar Periodo de Vacaciones
                  </h3>
                  <div className="text-[11px] text-[#8FA7D6] truncate">
                    {solicitudAEditar.empleadoNombre} • Radicado: {solicitudAEditar.id}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSolicitudAEditar(null);
                  setConfirmarEliminarPeriodo(false);
                }}
                className="text-white/70 hover:text-white transition-colors cursor-pointer p-1 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGuardarEditarPeriodo} className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              {errorEditarPeriodo && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{errorEditarPeriodo}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    Estado del Periodo *
                  </label>
                  <select
                    value={formEditarPeriodo.estado}
                    onChange={e =>
                      setFormEditarPeriodo({
                        ...formEditarPeriodo,
                        estado: e.target.value as SolicitudVacacionDetalle['estado']
                      })
                    }
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-bold text-[#18235C] focus:outline-none focus:border-[#18235C]"
                  >
                    {ESTADOS_PERIODO_VACACIONES.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    Periodo Causado Correspondiente *
                  </label>
                  <input
                    type="text"
                    list="periodos-vacaciones-editar"
                    required
                    value={formEditarPeriodo.periodoCorrespondiente}
                    onChange={e =>
                      setFormEditarPeriodo({
                        ...formEditarPeriodo,
                        periodoCorrespondiente: e.target.value
                      })
                    }
                    placeholder="Ej. 2025 - 2026"
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-semibold text-[#18235C] focus:outline-none focus:border-[#18235C]"
                  />
                  <datalist id="periodos-vacaciones-editar">
                    {PERIODOS_VACACIONES_SUGERIDOS.map(p => (
                      <option key={p} value={p} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    Fecha de Inicio del Descanso *
                  </label>
                  <input
                    type="date"
                    required
                    value={formEditarPeriodo.fechaInicio}
                    onChange={e => {
                      const nuevaInicio = e.target.value;
                      const calc = calcularFechasRetornoVacaciones(nuevaInicio, formEditarPeriodo.diasHabiles);
                      setFormEditarPeriodo({
                        ...formEditarPeriodo,
                        fechaInicio: nuevaInicio,
                        fechaFin: calc.fechaFin,
                        fechaReintegro: calc.fechaReintegro,
                        diasCalendario: calc.diasCalendario
                      });
                    }}
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-medium focus:outline-none focus:border-[#18235C]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    Días Hábiles *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={60}
                    required
                    value={formEditarPeriodo.diasHabiles}
                    onChange={e => {
                      const nuevosDias = Number(e.target.value);
                      const calc = calcularFechasRetornoVacaciones(formEditarPeriodo.fechaInicio, nuevosDias);
                      setFormEditarPeriodo({
                        ...formEditarPeriodo,
                        diasHabiles: nuevosDias,
                        fechaFin: formEditarPeriodo.fechaInicio ? calc.fechaFin : formEditarPeriodo.fechaFin,
                        fechaReintegro: formEditarPeriodo.fechaInicio ? calc.fechaReintegro : formEditarPeriodo.fechaReintegro,
                        diasCalendario: formEditarPeriodo.fechaInicio ? calc.diasCalendario : formEditarPeriodo.diasCalendario
                      });
                    }}
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-bold text-[#18235C] focus:outline-none focus:border-[#18235C]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">Fecha Fin</label>
                  <input
                    type="date"
                    value={formEditarPeriodo.fechaFin}
                    onChange={e =>
                      setFormEditarPeriodo({ ...formEditarPeriodo, fechaFin: e.target.value })
                    }
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-medium focus:outline-none focus:border-[#18235C]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">Fecha Reintegro</label>
                  <input
                    type="date"
                    value={formEditarPeriodo.fechaReintegro}
                    onChange={e =>
                      setFormEditarPeriodo({ ...formEditarPeriodo, fechaReintegro: e.target.value })
                    }
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-medium focus:outline-none focus:border-[#18235C]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">Días Calendario</label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={formEditarPeriodo.diasCalendario}
                    onChange={e =>
                      setFormEditarPeriodo({
                        ...formEditarPeriodo,
                        diasCalendario: Number(e.target.value)
                      })
                    }
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 font-medium focus:outline-none focus:border-[#18235C]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#18235C] mb-1">
                  Cobertura / Cargo de Reemplazo
                </label>
                <input
                  type="text"
                  value={formEditarPeriodo.reemplazoCargo}
                  onChange={e =>
                    setFormEditarPeriodo({ ...formEditarPeriodo, reemplazoCargo: e.target.value })
                  }
                  placeholder="Ej. Técnico de guardia o Coordinador alterno"
                  className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#18235C]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <label className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-lg border border-[#8FA7D6]/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formEditarPeriodo.liquidadoEnNomina}
                    onChange={e =>
                      setFormEditarPeriodo({
                        ...formEditarPeriodo,
                        liquidadoEnNomina: e.target.checked
                      })
                    }
                    className="rounded border-[#8FA7D6] text-[#18235C]"
                  />
                  <span className="font-semibold text-[#18235C]">Liquidado en nómina</span>
                </label>

                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    Valor Pagado COP (opcional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formEditarPeriodo.valorPagadoCOP}
                    onChange={e =>
                      setFormEditarPeriodo({ ...formEditarPeriodo, valorPagadoCOP: e.target.value })
                    }
                    placeholder="Ej. 1500000"
                    className="w-full bg-slate-50 border border-[#8FA7D6]/60 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#18235C]"
                  />
                </div>
              </div>

              {formEditarPeriodo.estado === 'Rechazada' && (
                <div>
                  <label className="block font-semibold text-rose-800 mb-1">
                    Motivo de Rechazo / Aplazamiento
                  </label>
                  <input
                    type="text"
                    value={formEditarPeriodo.motivoRechazo}
                    onChange={e =>
                      setFormEditarPeriodo({ ...formEditarPeriodo, motivoRechazo: e.target.value })
                    }
                    placeholder="Describe el motivo del aplazamiento o rechazo"
                    className="w-full bg-rose-50/40 border border-rose-300 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-rose-500"
                  />
                </div>
              )}

              <div className="p-3 bg-[#8FA7D6]/15 rounded-lg border border-[#8FA7D6]/40 text-[#18235C] text-[11px]">
                Al guardar, el saldo pendiente, los días disfrutados, los días en solicitud y la provisión contable del colaborador se recalculan automáticamente.
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#8FA7D6]/20">
                {!confirmarEliminarPeriodo ? (
                  <button
                    type="button"
                    onClick={() => setConfirmarEliminarPeriodo(true)}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar Periodo</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-rose-700">¿Confirmar eliminación?</span>
                    <button
                      type="button"
                      onClick={handleEliminarPeriodo}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer"
                    >
                      Sí, eliminar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmarEliminarPeriodo(false)}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 text-slate-600 text-[11px] cursor-pointer"
                    >
                      No
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSolicitudAEditar(null);
                      setConfirmarEliminarPeriodo(false);
                    }}
                    className="px-3.5 py-1.5 rounded-lg border border-[#8FA7D6]/40 text-[#282829] hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#18235C] text-white font-semibold hover:bg-[#18235C]/90 transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-[#00FF00]" />
                    <span>Guardar Periodo</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DECISIÓN DE APROBACIÓN / RECHAZO DE VACACIONES (ADMINISTRADOR DE NÓMINA) */}
      {modalDecision && (() => {
        const sol = modalDecision.solicitud;
        const esAprobar = modalDecision.accion === 'Aprobada';
        const emp = empleados.find(e => e.id === sol.empleadoId);
        const ctrl = controles.find(c => c.empleadoId === sol.empleadoId);
        const salarioNum = parseSalarioNumerico(emp?.contrato?.salario);
        const saldoActual = ctrl?.diasPendientesDisfrute ?? 0;
        const saldoTrasAprobar = redondearDiasVacaciones(saldoActual - sol.diasHabiles);

        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-0 sm:p-4">
            <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-[#8FA7D6] w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
              <div className={`px-5 py-4 text-white flex items-center justify-between ${esAprobar ? 'bg-[#18235C]' : 'bg-rose-700'}`}>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm sm:text-base truncate">
                    {esAprobar ? 'Aprobar Solicitud de Vacaciones' : 'Rechazar o Aplazar Vacaciones'}
                  </h3>
                  <p className="text-[11px] text-white/80 truncate">
                    {sol.empleadoNombre} · Periodo {sol.periodoCorrespondiente}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalDecision(null)}
                  className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-white/15 flex items-center justify-center text-white"
                  aria-label="Cerrar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmarDecisionModal} className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 tabular-nums">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Fechas</span>
                    <span className="font-bold text-[#18235C] block">{sol.fechaInicio}</span>
                    <span className="text-[10px] text-slate-500">al {sol.fechaFin}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Días solicitados</span>
                    <span className="font-bold text-[#18235C] block">{sol.diasHabiles} días háb.</span>
                    <span className="text-[10px] text-emerald-700">Reintegro {sol.fechaReintegro}</span>
                  </div>
                  <div className="col-span-2 sm:col-span-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                    <span className="text-[10px] text-slate-500 block">Saldo actual → final</span>
                    <span className="font-bold text-[#18235C] block">
                      {saldoActual} d → {esAprobar ? `${saldoTrasAprobar} d` : `${saldoActual} d`}
                    </span>
                  </div>
                </div>

                {esAprobar && sol.diasHabiles > saldoActual && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Atención: el colaborador solicita <strong>{sol.diasHabiles} días</strong> pero solo tiene <strong>{saldoActual} días</strong> causados. Al aprobar quedará con saldo 0 (vacaciones anticipadas, Art. 187 CST).
                    </span>
                  </div>
                )}

                {esAprobar && (
                  <div className="space-y-3">
                    <div>
                      <label className="block font-semibold text-[#18235C] mb-1">
                        Valor estimado de remuneración en nómina (Art. 192 CST)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={decisionValorPagado}
                        onChange={e => setDecisionValorPagado(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg bg-slate-50 border border-[#8FA7D6]/50 font-bold text-[#18235C] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#18235C]/20"
                      />
                      <span className="text-[11px] text-slate-500 mt-0.5 block tabular-nums">
                        Referencia con salario base ({formatCOP(salarioNum)} / 30 × {sol.diasHabiles} d): {formatCOP(calcularValorEstimadoVacaciones(salarioNum, sol.diasHabiles))}
                      </span>
                    </div>

                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#8FA7D6]/40 bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={decisionLiquidarNomina}
                        onChange={e => setDecisionLiquidarNomina(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded accent-[#18235C]"
                      />
                      <span>
                        <strong className="text-[#18235C] block">Marcar como liquidada / incluida en nómina</strong>
                        <span className="text-[11px] text-slate-600">
                          Úsalo si el pago de estas vacaciones ya fue cargado al periodo de nómina vigente.
                        </span>
                      </span>
                    </label>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-[#18235C] mb-1">
                    {esAprobar ? 'Observaciones para el colaborador / nómina (opcional)' : 'Motivo del rechazo o aplazamiento *'}
                  </label>
                  {!esAprobar && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {[
                        'Traslape operativo de cuadrilla',
                        'Cierre contable / nómina del periodo',
                        'Reprogramar con 15 días de anticipación'
                      ].map(preset => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setDecisionComentario(preset);
                            setErrorDecision(null);
                          }}
                          className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea
                    rows={3}
                    value={decisionComentario}
                    onChange={e => {
                      setDecisionComentario(e.target.value);
                      setErrorDecision(null);
                    }}
                    placeholder={
                      esAprobar
                        ? 'Ej. Aprobado y programado para pago en la nómina del mes.'
                        : 'Explique brevemente el motivo y una fecha sugerida...'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-[#8FA7D6]/50 focus:outline-none focus:ring-2 focus:ring-[#18235C]/20"
                  />
                  {errorDecision && (
                    <p className="text-[11px] font-semibold text-rose-700 mt-1">{errorDecision}</p>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setModalDecision(null)}
                    className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className={`min-h-[42px] px-5 py-2 rounded-lg text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      esAprobar ? 'bg-[#18235C] hover:bg-[#101740]' : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    {esAprobar ? <Check className="w-4 h-4 text-[#00FF00]" /> : <X className="w-4 h-4" />}
                    <span>{esAprobar ? 'Confirmar Aprobación' : 'Confirmar Rechazo / Aplazamiento'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
      <ControlVacacionesRecuperacionModal
        open={modalRecuperacionOpen}
        onClose={() => setModalRecuperacionOpen(false)}
        empleados={empleados}
        controlesActuales={controles}
        solicitudesActuales={solicitudes}
        solicitudesGenerales={solicitudesGenerales}
        calcularDiasLaboradosFn={calcularDiasLaborados}
        parseSalarioNumericoFn={parseSalarioNumerico}
        onAplicarRestauracion={(solsRestauradas, ctrlsRestaurados, msg) => {
          setSolicitudes(deduplicarSolicitudesVacaciones(solsRestauradas));
          setControles(ctrlsRestaurados);
          showToast(msg);
        }}
      />
    </div>
  );
}
