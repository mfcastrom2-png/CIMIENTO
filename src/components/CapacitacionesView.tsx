import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Capacitacion,
  Cargo,
  ConfiguracionEmpresa,
  Empleado,
  RegistroParticipanteCapacitacion,
  Role,
  RolSistema,
  UsuarioSistema
} from '../types';
import { useCompanySyncOptional } from '../context/SyncContext';
import {
  actualizarParticipantesCapacitacionFB,
  eliminarCapacitacionFB,
  guardarCapacitacionFB,
  guardarCapacitacionesLoteFB,
  guardarTiposCapacitacionFB,
  limpiarCapacitacionesFB,
  obtenerCapacitacionesConEstadoFB,
  obtenerTiposCapacitacionFB
} from '../lib/firebase';
import { exportarContenedorAPDF } from '../utils/printUtils';
import { esPerfilSoloLectura, isModoSoloLecturaActivo } from '../utils/soloLecturaUtils';
import {
  TIPOS_CAPACITACION_DEFAULT,
  calcularIndicadoresCapacitacion,
  construirCodigoCertificado,
  estaEmpleadoAsignado,
  generarSiguienteCodigo,
  normalizarCapacitacion,
  normalizarTexto,
  obtenerAnioFecha,
  obtenerAniosDisponibles,
  obtenerCalificacionParticipante,
  obtenerCargoIdEmpleado,
  obtenerRegistroParticipante,
  obtenerTrimestre,
  participanteCompletoCapacitacion,
  participanteEstaAprobado,
  requiereExamenCapacitacion,
  resolverEmpleadoActual,
  sincronizarParticipantesAsignados
} from '../utils/capacitacionesUtils';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Edit,
  ExternalLink,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  GraduationCap,
  HelpCircle,
  Loader2,
  PenTool,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Tag,
  Target,
  Timer,
  Trash2,
  TrendingUp,
  User,
  UserCheck,
  Users,
  Video,
  X,
  XCircle
} from 'lucide-react';
import { ReporteConsolidadoCapacitacionesModal } from './ReporteConsolidadoCapacitacionesModal';
import { CapacitacionEditarModal } from './capacitaciones/CapacitacionEditarModal';
import { CapacitacionParticipantesModal } from './capacitaciones/CapacitacionParticipantesModal';
import { CapacitacionCrearForm } from './capacitaciones/CapacitacionCrearForm';

const CACHE_KEY_CAPACITACIONES = 'bgroup_capacitaciones_catalogo';
const CACHE_KEY_TIPOS = 'bgroup_catalogo_tipos_capacitacion';

interface CapacitacionesViewProps {
  cargos: Cargo[];
  empleados: Empleado[];
  userRole: Role;
  rolSistema?: RolSistema;
  currentEmpleadoId?: string;
  currentUser?: UsuarioSistema;
  empresa?: ConfiguracionEmpresa;
}

type ToastState = {
  mensaje: string;
  tipo: 'success' | 'error' | 'info';
} | null;

export function CapacitacionesView({
  cargos,
  empleados,
  userRole,
  rolSistema,
  currentEmpleadoId,
  currentUser,
  empresa
}: CapacitacionesViewProps) {
  const syncContext = useCompanySyncOptional();
  const empresaActiva = empresa || syncContext?.empresa;
  const nombreEmpresa = empresaActiva?.razonSocial || empresaActiva?.nombreComercial || 'Organización';
  const nitEmpresa = empresaActiva?.nit
    ? `NIT ${empresaActiva.nit}${empresaActiva.digitoVerificacion ? `-${empresaActiva.digitoVerificacion}` : ''}`
    : '';

  const esSoloLectura = esPerfilSoloLectura(currentUser) || isModoSoloLecturaActivo();
  const isSuperAdmin = !esSoloLectura && rolSistema === 'superadmin';
  const esAdmin =
    !esSoloLectura &&
    userRole !== 'empleado' &&
    (rolSistema === 'superadmin' ||
      rolSistema === 'admin_gh' ||
      rolSistema === 'responsable_sst' ||
      userRole === 'admin');

  // Estado real sincronizado con Firestore (sin auto-cargar datos de demostración)
  const [capacitaciones, setCapacitaciones] = useState<Capacitacion[]>([]);
  const [cargandoNube, setCargandoNube] = useState<boolean>(true);
  const [errorNube, setErrorNube] = useState<string | null>(null);
  const [usandoCacheOffline, setUsandoCacheOffline] = useState<boolean>(false);
  const [guardandoNube, setGuardandoNube] = useState<boolean>(false);
  const [guardandoCapId, setGuardandoCapId] = useState<string | null>(null);

  const [tiposCapacitacion, setTiposCapacitacion] = useState<string[]>(TIPOS_CAPACITACION_DEFAULT);

  // Toast de notificaciones (éxito, error o información)
  const [toast, setToast] = useState<ToastState>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((mensaje: string, tipo: 'success' | 'error' | 'info' = 'success') => {
    setToast({ mensaje, tipo });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const actualizarCacheLocal = useCallback((lista: Capacitacion[]) => {
    if (esSoloLectura) return;
    try {
      localStorage.setItem(CACHE_KEY_CAPACITACIONES, JSON.stringify(lista));
    } catch {
      // ignorar si localStorage no está disponible
    }
  }, [esSoloLectura]);

  const actualizarCacheTipos = useCallback((lista: string[]) => {
    if (esSoloLectura) return;
    try {
      localStorage.setItem(CACHE_KEY_TIPOS, JSON.stringify(lista));
    } catch {
      // ignorar
    }
  }, [esSoloLectura]);

  // Carga real desde Firestore
  const cargarDesdeNube = useCallback(async (mostrarAviso = false) => {
    setCargandoNube(true);
    setErrorNube(null);
    setUsandoCacheOffline(false);

    const [resCaps, resTipos] = await Promise.all([
      obtenerCapacitacionesConEstadoFB(),
      obtenerTiposCapacitacionFB()
    ]);

    if (resCaps.ok) {
      const normalizadas = resCaps.items.map(normalizarCapacitacion);
      setCapacitaciones(normalizadas);
      actualizarCacheLocal(normalizadas);
      if (mostrarAviso) {
        showToast('Catálogo de capacitaciones actualizado desde la nube.', 'info');
      }
    } else {
      setErrorNube(resCaps.error || 'No se pudo conectar con la base de datos en la nube.');
      try {
        const cached = localStorage.getItem(CACHE_KEY_CAPACITACIONES);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setCapacitaciones(parsed.map(normalizarCapacitacion));
            setUsandoCacheOffline(true);
          }
        }
      } catch {
        // sin caché válida
      }
    }

    if (resTipos.ok && resTipos.tipos && resTipos.tipos.length > 0) {
      setTiposCapacitacion(resTipos.tipos);
      actualizarCacheTipos(resTipos.tipos);
    } else if (!resTipos.ok) {
      try {
        const cachedTipos = localStorage.getItem(CACHE_KEY_TIPOS);
        if (cachedTipos) {
          const parsed = JSON.parse(cachedTipos);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setTiposCapacitacion(parsed);
          }
        }
      } catch {
        // usar estándar
      }
    }

    setCargandoNube(false);
  }, [actualizarCacheLocal, actualizarCacheTipos, showToast]);

  useEffect(() => {
    cargarDesdeNube(false);
  }, [cargarDesdeNube]);

  // Pestañas activas
  const [activeTab, setActiveTab] = useState<'catalogo' | 'misCapacitaciones' | 'indicadores' | 'crear'>(
    userRole === 'empleado' ? 'misCapacitaciones' : 'catalogo'
  );

  useEffect(() => {
    if (userRole === 'empleado') {
      setActiveTab('misCapacitaciones');
    }
  }, [userRole]);

  // Selector de empleado (solo para vista administrativa de auditoría individual)
  const [selectedEmpleadoId, setSelectedEmpleadoId] = useState<string>(
    currentEmpleadoId || ''
  );

  useEffect(() => {
    if (currentEmpleadoId && !selectedEmpleadoId) {
      setSelectedEmpleadoId(currentEmpleadoId);
    }
  }, [currentEmpleadoId, selectedEmpleadoId]);

  // Resolución estricta del empleado actual (nunca inventa ni cae en empleados[0] para un empleado sin vincular)
  const empleadoActual = useMemo(
    () =>
      resolverEmpleadoActual({
        empleados,
        currentUser,
        selectedEmpleadoId,
        currentEmpleadoId,
        userRole
      }),
    [empleados, currentUser, selectedEmpleadoId, currentEmpleadoId, userRole]
  );

  // Filtro de estado en portal de colaborador
  const [filtroEstadoEmpleado, setFiltroEstadoEmpleado] = useState<
    'TODOS' | 'PENDIENTES_ASISTENCIA' | 'PENDIENTES_EXAMEN' | 'APROBADAS'
  >('TODOS');

  // Todas las capacitaciones asignadas al empleado (por participantes, nominal, TODOS, cargoId o nombre de cargo)
  const capacitacionesDelEmpleado = useMemo(() => {
    if (!empleadoActual) return [];
    return capacitaciones.filter(cap => estaEmpleadoAsignado(cap, empleadoActual, cargos));
  }, [capacitaciones, empleadoActual, cargos]);

  const misCapacitacionesFiltradas = useMemo(() => {
    if (!empleadoActual) return [];
    return capacitacionesDelEmpleado.filter(cap => {
      const reg = obtenerRegistroParticipante(cap, empleadoActual.id);
      const conExamen = requiereExamenCapacitacion(cap);
      if (filtroEstadoEmpleado === 'PENDIENTES_ASISTENCIA') {
        return !reg?.asistenciaConfirmada;
      }
      if (filtroEstadoEmpleado === 'PENDIENTES_EXAMEN') {
        return conExamen && Boolean(reg?.asistenciaConfirmada) && (!reg?.evaluacionPresentada || !participanteEstaAprobado(reg));
      }
      if (filtroEstadoEmpleado === 'APROBADAS') {
        return participanteCompletoCapacitacion(cap, reg);
      }
      return true;
    });
  }, [capacitacionesDelEmpleado, empleadoActual, filtroEstadoEmpleado]);

  // Filtros en Catálogo
  const [searchCatalogo, setSearchCatalogo] = useState('');
  const [filterTipoCatalogo, setFilterTipoCatalogo] = useState<string>('TODOS');
  const [filterEstadoCatalogo, setFilterEstadoCatalogo] = useState<string>('TODOS');

  const capacitacionesFiltradas = useMemo(() => {
    const q = normalizarTexto(searchCatalogo);
    return capacitaciones.filter(c => {
      const matchTipo = filterTipoCatalogo === 'TODOS' || c.tipo === filterTipoCatalogo;
      const matchEstado = filterEstadoCatalogo === 'TODOS' || c.estado === filterEstadoCatalogo;
      const matchSearch =
        !q ||
        normalizarTexto(c.titulo).includes(q) ||
        normalizarTexto(c.codigo).includes(q) ||
        normalizarTexto(c.facilitador).includes(q) ||
        normalizarTexto(c.objetivo).includes(q);
      return matchTipo && matchEstado && matchSearch;
    });
  }, [capacitaciones, searchCatalogo, filterTipoCatalogo, filterEstadoCatalogo]);

  // Modales
  const [modalDepurarOpen, setModalDepurarOpen] = useState(false);
  const [depurando, setDepurando] = useState(false);
  const [modalReportePacOpen, setModalReportePacOpen] = useState(false);
  const [modalConfigTiposOpen, setModalConfigTiposOpen] = useState(false);
  const [nuevoTipoInput, setNuevoTipoInput] = useState('');
  const [tipoEnEdicion, setTipoEnEdicion] = useState<{ index: number; valor: string } | null>(null);

  const [capacitacionAEditar, setCapacitacionAEditar] = useState<Capacitacion | null>(null);
  const [errorEditar, setErrorEditar] = useState<string | null>(null);
  const [capacitacionAEliminar, setCapacitacionAEliminar] = useState<Capacitacion | null>(null);
  const [eliminandoCap, setEliminandoCap] = useState(false);
  const [gestionParticipantesCapId, setGestionParticipantesCapId] = useState<string | null>(null);

  const gestionParticipantesCap = useMemo(
    () => (gestionParticipantesCapId ? capacitaciones.find(c => c.id === gestionParticipantesCapId) || null : null),
    [capacitaciones, gestionParticipantesCapId]
  );

  const [certificadoModal, setCertificadoModal] = useState<{
    capacitacion: Capacitacion;
    empleado: Empleado;
    participante: RegistroParticipanteCapacitacion;
  } | null>(null);

  const [actaAsistenciaCap, setActaAsistenciaCap] = useState<Capacitacion | null>(null);

  const [detalleIndicadorCap, setDetalleIndicadorCap] = useState<
    (Capacitacion & ReturnType<typeof calcularIndicadoresCapacitacion>) | null
  >(null);

  // Estado del Examen Interactivo
  const [activeExamCapacitacion, setActiveExamCapacitacion] = useState<Capacitacion | null>(null);
  const [examAnswers, setExamAnswers] = useState<Record<string, number>>({});
  const [enviandoExamen, setEnviandoExamen] = useState(false);
  const [examResult, setExamResult] = useState<{
    presentado: boolean;
    puntaje: number;
    aprobado: boolean;
    totalPreguntas: number;
    correctas: number;
    guardadoEnNube: boolean;
    retroalimentaciones: {
      pregunta: string;
      opcionSeleccionada: string;
      opcionCorrecta: string;
      esCorrecta: boolean;
      explicacion: string;
    }[];
  } | null>(null);

  const [segundosRestantes, setSegundosRestantes] = useState<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (activeExamCapacitacion && !examResult) {
      const tiempoMin = activeExamCapacitacion.examenConocimiento?.tiempoLimiteMinutos || 20;
      setSegundosRestantes(tiempoMin * 60);
      timerRef.current = setInterval(() => {
        setSegundosRestantes(prev => {
          if (prev <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeExamCapacitacion, examResult]);

  // Gestión de Tipos de Capacitación (persistidos en Firestore)
  const guardarTiposEnNube = async (nuevos: string[], mensajeExito: string) => {
    if (esSoloLectura) return;
    setGuardandoNube(true);
    try {
      await guardarTiposCapacitacionFB(nuevos, currentUser?.nombre || currentUser?.email);
      setTiposCapacitacion(nuevos);
      actualizarCacheTipos(nuevos);
      showToast(mensajeExito, 'success');
    } catch (e: any) {
      showToast(`No se pudieron guardar los tipos: ${e?.message || 'Error de conexión'}`, 'error');
    } finally {
      setGuardandoNube(false);
    }
  };

  const handleAgregarTipo = async () => {
    const limpio = nuevoTipoInput.trim();
    if (!limpio) return;
    if (tiposCapacitacion.some(t => normalizarTexto(t) === normalizarTexto(limpio))) {
      showToast('Este tipo de capacitación ya existe.', 'info');
      return;
    }
    await guardarTiposEnNube([...tiposCapacitacion, limpio], `Tipo "${limpio}" guardado en la nube.`);
    setNuevoTipoInput('');
  };

  const handleGuardarEdicionTipo = async () => {
    if (!tipoEnEdicion || !tipoEnEdicion.valor.trim()) return;
    const nuevoNombre = tipoEnEdicion.valor.trim();
    const anteriorNombre = tiposCapacitacion[tipoEnEdicion.index];
    const actualizados = [...tiposCapacitacion];
    actualizados[tipoEnEdicion.index] = nuevoNombre;

    setGuardandoNube(true);
    try {
      await guardarTiposCapacitacionFB(actualizados, currentUser?.nombre || currentUser?.email);
      const afectadas = capacitaciones
        .filter(c => c.tipo === anteriorNombre)
        .map(c => ({ ...c, tipo: nuevoNombre, updatedAt: new Date().toISOString() }));
      if (afectadas.length > 0) {
        await guardarCapacitacionesLoteFB(afectadas);
      }
      setTiposCapacitacion(actualizados);
      actualizarCacheTipos(actualizados);
      if (afectadas.length > 0) {
        const nuevaLista = capacitaciones.map(c =>
          c.tipo === anteriorNombre ? { ...c, tipo: nuevoNombre } : c
        );
        setCapacitaciones(nuevaLista);
        actualizarCacheLocal(nuevaLista);
      }
      setTipoEnEdicion(null);
      showToast(`Tipo actualizado a "${nuevoNombre}" en el catálogo.`, 'success');
    } catch (e: any) {
      showToast(`Error al actualizar el tipo: ${e?.message || 'Error'}`, 'error');
    } finally {
      setGuardandoNube(false);
    }
  };

  const handleEliminarTipo = async (tipoABorrar: string) => {
    if (tiposCapacitacion.length <= 1) {
      showToast('Debe permanecer al menos un tipo de capacitación configurado.', 'info');
      return;
    }
    await guardarTiposEnNube(
      tiposCapacitacion.filter(t => t !== tipoABorrar),
      `Tipo "${tipoABorrar}" eliminado.`
    );
  };

  const handleRestablecerTiposDefault = async () => {
    await guardarTiposEnNube(
      TIPOS_CAPACITACION_DEFAULT,
      'Tipos de capacitación restablecidos a los valores estándar.'
    );
  };

  // Depurar asistencias/participantes (Exclusivo Superadmin)
  const handleEjecutarDepuracionCapacitaciones = async () => {
    if (esSoloLectura) return;
    setDepurando(true);
    try {
      await limpiarCapacitacionesFB();
      const reseteadas = capacitaciones.map(c => ({ ...c, participantes: [] }));
      setCapacitaciones(reseteadas);
      actualizarCacheLocal(reseteadas);
      setModalDepurarOpen(false);
      showToast('Historial de asistencias y calificaciones restablecido en la nube.', 'success');
    } catch (e: any) {
      showToast(`Error al restablecer registros: ${e?.message || 'Error'}`, 'error');
    } finally {
      setDepurando(false);
    }
  };

  // Confirmar Asistencia (usa updateDoc SOLO sobre participantes + updatedAt -> cumple firestore.rules)
  const handleConfirmarAsistencia = async (capacitacionId: string, empId: string) => {
    if (esSoloLectura) return;
    const cap = capacitaciones.find(c => c.id === capacitacionId);
    if (!cap) return;

    const conExamen = requiereExamenCapacitacion(cap);
    const fechaHora = new Date().toLocaleString('es-CO');
    const fechaISO = new Date().toISOString();
    const emp = empleados.find(e => e.id === empId) || empleadoActual;
    const codigoCert = !conExamen
      ? construirCodigoCertificado(cap.codigo, emp?.documento || empId)
      : null;

    const participantes = [...cap.participantes];
    const idx = participantes.findIndex(p => p.empleadoId === empId);
    if (idx >= 0) {
      const actualizado: RegistroParticipanteCapacitacion = {
        ...participantes[idx],
        asistenciaConfirmada: true,
        fechaAsistencia: fechaHora,
        fechaHoraAsistencia: fechaISO
      };
      if (codigoCert && !actualizado.codigoCertificado) {
        actualizado.codigoCertificado = codigoCert;
      }
      participantes[idx] = actualizado;
    } else {
      const nuevo: RegistroParticipanteCapacitacion = {
        empleadoId: empId,
        cargoId: obtenerCargoIdEmpleado(emp),
        asistenciaConfirmada: true,
        fechaAsistencia: fechaHora,
        fechaHoraAsistencia: fechaISO,
        evaluacionPresentada: false
      };
      if (codigoCert) {
        nuevo.codigoCertificado = codigoCert;
      }
      participantes.push(nuevo);
    }

    setGuardandoCapId(capacitacionId);
    try {
      await actualizarParticipantesCapacitacionFB(capacitacionId, participantes);
      const actualizadas = capacitaciones.map(c =>
        c.id === capacitacionId ? { ...c, participantes, updatedAt: fechaISO } : c
      );
      setCapacitaciones(actualizadas);
      actualizarCacheLocal(actualizadas);
      showToast(
        conExamen
          ? 'Asistencia confirmada. La evaluación de conocimiento ya está habilitada.'
          : 'Asistencia confirmada. Tu constancia de participación ya está disponible.',
        'success'
      );
    } catch (e: any) {
      showToast(
        `No se pudo guardar tu asistencia en la base de datos: ${e?.message || 'Error de permisos o conexión'}`,
        'error'
      );
    } finally {
      setGuardandoCapId(null);
    }
  };

  // Iniciar Examen
  const handleIniciarExamen = (cap: Capacitacion) => {
    if (esSoloLectura) return;
    if (!requiereExamenCapacitacion(cap)) {
      showToast('Esta capacitación no requiere examen escrito.', 'info');
      return;
    }
    setActiveExamCapacitacion(cap);
    setExamAnswers({});
    setExamResult(null);
  };

  // Enviar y calificar examen (usa updateDoc SOLO sobre participantes + updatedAt)
  const handleSubmitExamen = useCallback(async () => {
    if (esSoloLectura || !activeExamCapacitacion || !empleadoActual || enviandoExamen) return;
    const examen = activeExamCapacitacion.examenConocimiento;
    const preguntas = examen?.preguntas || [];
    if (preguntas.length === 0) return;

    let correctas = 0;
    const total = preguntas.length;

    const retroalimentaciones = preguntas.map(p => {
      const respUsuarioIndice = examAnswers[p.id];
      const esCorrecta = respUsuarioIndice === p.opcionCorrectaIndice;
      if (esCorrecta) correctas++;
      return {
        pregunta: p.enunciado,
        opcionSeleccionada:
          respUsuarioIndice !== undefined ? p.opciones[respUsuarioIndice] : 'Sin responder',
        opcionCorrecta: p.opciones[p.opcionCorrectaIndice],
        esCorrecta,
        explicacion: p.explicacionRespuesta || ''
      };
    });

    const puntaje = Math.round((correctas / total) * 100);
    const notaMinima = examen?.notaMinimaAprobatoria ?? 80;
    const aprobado = puntaje >= notaMinima;
    const fechaHora = new Date().toLocaleString('es-CO');
    const fechaISO = new Date().toISOString();
    const codigoCertificadoGenerado = aprobado
      ? construirCodigoCertificado(activeExamCapacitacion.codigo, empleadoActual.documento || empleadoActual.id)
      : null;

    const participantes = [...activeExamCapacitacion.participantes];
    const pIdx = participantes.findIndex(p => p.empleadoId === empleadoActual.id);
    if (pIdx >= 0) {
      const prev = participantes[pIdx];
      const actualizado: RegistroParticipanteCapacitacion = {
        ...prev,
        asistenciaConfirmada: true,
        fechaAsistencia: prev.fechaAsistencia || fechaHora,
        fechaHoraAsistencia: prev.fechaHoraAsistencia || fechaISO,
        evaluacionPresentada: true,
        fechaEvaluacion: fechaHora,
        fechaHoraEvaluacion: fechaISO,
        calificacionObtenida: puntaje,
        puntajeObtenido: puntaje,
        aprobada: aprobado,
        aprobado,
        intentosRealizados: (prev.intentosRealizados || 0) + 1
      };
      if (codigoCertificadoGenerado) {
        actualizado.codigoCertificado = codigoCertificadoGenerado;
      } else {
        delete actualizado.codigoCertificado;
      }
      participantes[pIdx] = actualizado;
    } else {
      const nuevo: RegistroParticipanteCapacitacion = {
        empleadoId: empleadoActual.id,
        cargoId: obtenerCargoIdEmpleado(empleadoActual),
        asistenciaConfirmada: true,
        fechaAsistencia: fechaHora,
        fechaHoraAsistencia: fechaISO,
        evaluacionPresentada: true,
        fechaEvaluacion: fechaHora,
        fechaHoraEvaluacion: fechaISO,
        calificacionObtenida: puntaje,
        puntajeObtenido: puntaje,
        aprobada: aprobado,
        aprobado,
        intentosRealizados: 1
      };
      if (codigoCertificadoGenerado) {
        nuevo.codigoCertificado = codigoCertificadoGenerado;
      }
      participantes.push(nuevo);
    }

    setEnviandoExamen(true);
    let guardadoEnNube = false;
    try {
      await actualizarParticipantesCapacitacionFB(activeExamCapacitacion.id, participantes);
      guardadoEnNube = true;
      const capActualizada: Capacitacion = {
        ...activeExamCapacitacion,
        participantes,
        updatedAt: fechaISO
      };
      setActiveExamCapacitacion(capActualizada);
      const actualizadas = capacitaciones.map(c =>
        c.id === capActualizada.id ? capActualizada : c
      );
      setCapacitaciones(actualizadas);
      actualizarCacheLocal(actualizadas);
      showToast(
        aprobado
          ? '¡Evaluación aprobada y registrada en la nube!'
          : 'Resultado guardado. Puedes reintentar la evaluación.',
        aprobado ? 'success' : 'info'
      );
    } catch (e: any) {
      showToast(
        `No se pudo guardar el resultado en la nube: ${e?.message || 'Error de conexión'}`,
        'error'
      );
    } finally {
      setEnviandoExamen(false);
    }

    setExamResult({
      presentado: true,
      puntaje,
      aprobado,
      totalPreguntas: total,
      correctas,
      guardadoEnNube,
      retroalimentaciones
    });
  }, [esSoloLectura, activeExamCapacitacion, empleadoActual, enviandoExamen, examAnswers, capacitaciones, actualizarCacheLocal, showToast]);

  // Auto-envío cuando el tiempo llega a 0
  useEffect(() => {
    if (
      activeExamCapacitacion &&
      !examResult &&
      !enviandoExamen &&
      segundosRestantes === 0 &&
      Object.keys(examAnswers).length > 0
    ) {
      handleSubmitExamen();
      showToast('Tiempo límite alcanzado. Evaluación calificada automáticamente.', 'info');
    }
  }, [segundosRestantes, activeExamCapacitacion, examResult, enviandoExamen, examAnswers, handleSubmitExamen, showToast]);

  // Crear nueva capacitación (Admin / SST)
  const handleGuardarNuevaCapacitacion = async (nuevoRegistro: Capacitacion): Promise<boolean> => {
    if (esSoloLectura) return false;
    setGuardandoNube(true);
    try {
      await guardarCapacitacionFB(nuevoRegistro);
      const actualizadas = [nuevoRegistro, ...capacitaciones];
      setCapacitaciones(actualizadas);
      actualizarCacheLocal(actualizadas);
      showToast('Capacitación guardada y publicada en la nube.', 'success');
      setActiveTab('catalogo');
      return true;
    } catch (e: any) {
      showToast(`No se pudo guardar la capacitación: ${e?.message || 'Error'}`, 'error');
      return false;
    } finally {
      setGuardandoNube(false);
    }
  };

  // Guardar edición de capacitación existente (Admin / SST)
  const handleGuardarEdicionCapacitacion = async (capEditada: Capacitacion) => {
    if (esSoloLectura) return;
    setGuardandoNube(true);
    setErrorEditar(null);
    const conAuditoria: Capacitacion = {
      ...capEditada,
      actualizadoPor: currentUser?.nombre || currentUser?.email || capEditada.actualizadoPor,
      updatedAt: new Date().toISOString()
    };
    try {
      await guardarCapacitacionFB(conAuditoria);
      const actualizadas = capacitaciones.map(c => (c.id === conAuditoria.id ? conAuditoria : c));
      setCapacitaciones(actualizadas);
      actualizarCacheLocal(actualizadas);
      if (actaAsistenciaCap?.id === conAuditoria.id) {
        setActaAsistenciaCap(conAuditoria);
      }
      setCapacitacionAEditar(null);
      showToast('Capacitación actualizada y sincronizada en la nube.', 'success');
    } catch (e: any) {
      const msg = e?.message || 'Error al guardar los cambios en Firestore.';
      setErrorEditar(msg);
      showToast(msg, 'error');
    } finally {
      setGuardandoNube(false);
    }
  };

  // Eliminar capacitación (Admin / SST)
  const handleConfirmarEliminacion = async () => {
    if (!capacitacionAEliminar || esSoloLectura) return;
    setEliminandoCap(true);
    try {
      await eliminarCapacitacionFB(capacitacionAEliminar.id);
      const actualizadas = capacitaciones.filter(c => c.id !== capacitacionAEliminar.id);
      setCapacitaciones(actualizadas);
      actualizarCacheLocal(actualizadas);
      setCapacitacionAEliminar(null);
      showToast('Capacitación eliminada del catálogo.', 'success');
    } catch (e: any) {
      showToast(`Error al eliminar la capacitación: ${e?.message || 'Error'}`, 'error');
    } finally {
      setEliminandoCap(false);
    }
  };

  // Cambiar estado del ciclo de vida
  const handleCambiarEstado = async (capId: string, nuevoEstado: Capacitacion['estado']) => {
    if (esSoloLectura) return;
    const cap = capacitaciones.find(c => c.id === capId);
    if (!cap) return;
    const actualizada: Capacitacion = {
      ...cap,
      estado: nuevoEstado,
      actualizadoPor: currentUser?.nombre || currentUser?.email,
      updatedAt: new Date().toISOString()
    };
    setGuardandoCapId(capId);
    try {
      await guardarCapacitacionFB(actualizada);
      const lista = capacitaciones.map(c => (c.id === capId ? actualizada : c));
      setCapacitaciones(lista);
      actualizarCacheLocal(lista);
      showToast(`Estado actualizado a: ${nuevoEstado}`, 'success');
    } catch (e: any) {
      showToast(`No se pudo actualizar el estado: ${e?.message || 'Error'}`, 'error');
    } finally {
      setGuardandoCapId(null);
    }
  };

  // Helper para persistir cambios en participantes desde el modal administrativo
  const persistirParticipantesAdmin = async (
    capId: string,
    participantes: RegistroParticipanteCapacitacion[],
    mensajeExito: string
  ) => {
    if (esSoloLectura) return;
    setGuardandoNube(true);
    try {
      await actualizarParticipantesCapacitacionFB(capId, participantes);
      const ahora = new Date().toISOString();
      const lista = capacitaciones.map(c =>
        c.id === capId ? { ...c, participantes, updatedAt: ahora } : c
      );
      setCapacitaciones(lista);
      actualizarCacheLocal(lista);
      if (actaAsistenciaCap?.id === capId) {
        setActaAsistenciaCap({ ...actaAsistenciaCap, participantes, updatedAt: ahora });
      }
      showToast(mensajeExito, 'success');
    } catch (e: any) {
      showToast(`Error al guardar en la nube: ${e?.message || 'Error'}`, 'error');
    } finally {
      setGuardandoNube(false);
    }
  };

  const handleToggleAsistenciaAdmin = async (capId: string, empId: string) => {
    const cap = capacitaciones.find(c => c.id === capId);
    if (!cap) return;
    const fechaHora = new Date().toLocaleString('es-CO');
    const fechaISO = new Date().toISOString();
    const conExamen = requiereExamenCapacitacion(cap);
    const emp = empleados.find(e => e.id === empId);

    const participantes = [...cap.participantes];
    const pIdx = participantes.findIndex(p => p.empleadoId === empId);
    if (pIdx >= 0) {
      const prev = participantes[pIdx];
      const nuevoEstado = !prev.asistenciaConfirmada;
      const actualizado: RegistroParticipanteCapacitacion = {
        ...prev,
        asistenciaConfirmada: nuevoEstado
      };
      if (nuevoEstado) {
        actualizado.fechaAsistencia = fechaHora;
        actualizado.fechaHoraAsistencia = fechaISO;
        if (!conExamen && !actualizado.codigoCertificado) {
          actualizado.codigoCertificado = construirCodigoCertificado(cap.codigo, emp?.documento || empId);
        }
      } else {
        delete actualizado.fechaAsistencia;
        delete actualizado.fechaHoraAsistencia;
        if (!conExamen) {
          delete actualizado.codigoCertificado;
        }
      }
      participantes[pIdx] = actualizado;
    } else {
      const nuevo: RegistroParticipanteCapacitacion = {
        empleadoId: empId,
        cargoId: obtenerCargoIdEmpleado(emp),
        asistenciaConfirmada: true,
        fechaAsistencia: fechaHora,
        fechaHoraAsistencia: fechaISO,
        evaluacionPresentada: false
      };
      if (!conExamen) {
        nuevo.codigoCertificado = construirCodigoCertificado(cap.codigo, emp?.documento || empId);
      }
      participantes.push(nuevo);
    }

    await persistirParticipantesAdmin(capId, participantes, 'Asistencia actualizada.');
  };

  const handleGuardarCalificacionAdmin = async (
    capId: string,
    empId: string,
    calificacion: number | null
  ) => {
    const cap = capacitaciones.find(c => c.id === capId);
    if (!cap) return;
    const fechaHora = new Date().toLocaleString('es-CO');
    const fechaISO = new Date().toISOString();
    const emp = empleados.find(e => e.id === empId);
    const notaMinima = cap.examenConocimiento?.notaMinimaAprobatoria ?? 80;

    const participantes = [...cap.participantes];
    const pIdx = participantes.findIndex(p => p.empleadoId === empId);

    if (calificacion === null) {
      if (pIdx < 0) return;
      const copia: RegistroParticipanteCapacitacion = {
        ...participantes[pIdx],
        evaluacionPresentada: false
      };
      delete copia.calificacionObtenida;
      delete copia.puntajeObtenido;
      delete copia.aprobada;
      delete copia.aprobado;
      delete copia.fechaEvaluacion;
      delete copia.fechaHoraEvaluacion;
      delete copia.codigoCertificado;
      participantes[pIdx] = copia;
      await persistirParticipantesAdmin(capId, participantes, 'Calificación retirada.');
      return;
    }

    const aprobada = calificacion >= notaMinima;
    const codigoCert = aprobada
      ? construirCodigoCertificado(cap.codigo, emp?.documento || empId)
      : null;

    if (pIdx >= 0) {
      const actualizado: RegistroParticipanteCapacitacion = {
        ...participantes[pIdx],
        asistenciaConfirmada: true,
        fechaAsistencia: participantes[pIdx].fechaAsistencia || fechaHora,
        fechaHoraAsistencia: participantes[pIdx].fechaHoraAsistencia || fechaISO,
        evaluacionPresentada: true,
        fechaEvaluacion: participantes[pIdx].fechaEvaluacion || fechaHora,
        fechaHoraEvaluacion: participantes[pIdx].fechaHoraEvaluacion || fechaISO,
        calificacionObtenida: calificacion,
        puntajeObtenido: calificacion,
        aprobada,
        aprobado: aprobada
      };
      if (codigoCert) {
        actualizado.codigoCertificado = codigoCert;
      } else {
        delete actualizado.codigoCertificado;
      }
      participantes[pIdx] = actualizado;
    } else {
      const nuevo: RegistroParticipanteCapacitacion = {
        empleadoId: empId,
        cargoId: obtenerCargoIdEmpleado(emp),
        asistenciaConfirmada: true,
        fechaAsistencia: fechaHora,
        fechaHoraAsistencia: fechaISO,
        evaluacionPresentada: true,
        fechaEvaluacion: fechaHora,
        fechaHoraEvaluacion: fechaISO,
        calificacionObtenida: calificacion,
        puntajeObtenido: calificacion,
        aprobada,
        aprobado: aprobada
      };
      if (codigoCert) {
        nuevo.codigoCertificado = codigoCert;
      }
      participantes.push(nuevo);
    }

    await persistirParticipantesAdmin(capId, participantes, 'Calificación guardada.');
  };

  const handleAgregarParticipanteAdmin = async (capId: string, empId: string) => {
    const cap = capacitaciones.find(c => c.id === capId);
    if (!cap) return;
    if (cap.participantes.some(p => p.empleadoId === empId)) return;
    const emp = empleados.find(e => e.id === empId);
    const participantes: RegistroParticipanteCapacitacion[] = [
      ...cap.participantes,
      {
        empleadoId: empId,
        cargoId: obtenerCargoIdEmpleado(emp),
        asistenciaConfirmada: false,
        evaluacionPresentada: false
      }
    ];
    await persistirParticipantesAdmin(
      capId,
      participantes,
      `${emp?.nombre || 'Colaborador'} inscrito en la capacitación.`
    );
  };

  const handleRemoverParticipanteAdmin = async (capId: string, empId: string) => {
    const cap = capacitaciones.find(c => c.id === capId);
    if (!cap) return;
    const participantes = cap.participantes.filter(p => p.empleadoId !== empId);
    await persistirParticipantesAdmin(capId, participantes, 'Participante retirado.');
  };

  const handleSincronizarConvocadosAdmin = async (capId: string) => {
    const cap = capacitaciones.find(c => c.id === capId);
    if (!cap) return;
    const { capacitacion: sincronizada, cambio } = sincronizarParticipantesAsignados(cap, empleados, cargos);
    if (!cambio) {
      showToast('Todos los colaboradores activos asignados ya están en la lista.', 'info');
      return;
    }
    const agregados = sincronizada.participantes.length - cap.participantes.length;
    await persistirParticipantesAdmin(
      capId,
      sincronizada.participantes,
      `Se incorporaron ${agregados} colaborador(es) activo(s) a la convocatoria.`
    );
  };

  // Exportar CSV
  const handleExportarPlanCapacitacionesCSV = () => {
    const encabezados = [
      'Código',
      'Título de la Capacitación',
      'Tipo / Eje Temático',
      'Facilitador',
      'Entidad Capacitadora',
      'Fecha Programada',
      'Hora',
      'Duración (Horas)',
      'Modalidad',
      'Estado',
      'Población Asignada',
      'Total Asignados',
      'Total Asistentes',
      '% Cobertura Asistencia',
      'Requiere Examen',
      'Total Evaluados',
      'Total Aprobados',
      '% Aprobación'
    ];

    const filas = capacitaciones.map(c => {
      const ind = calcularIndicadoresCapacitacion(c);
      const cargosTexto = c.cargosAsignados.includes('TODOS')
        ? 'Todos los Cargos'
        : c.cargosAsignados.map(cid => cargos.find(cg => cg.id === cid)?.nombre || cid).join(' - ');
      const extraIndiv = c.empleadosAsignados?.length ? ` (+${c.empleadosAsignados.length} indiv.)` : '';

      return [
        `"${c.codigo}"`,
        `"${(c.titulo || '').replace(/"/g, '""')}"`,
        `"${(c.tipo || '').replace(/"/g, '""')}"`,
        `"${(c.facilitador || '').replace(/"/g, '""')}"`,
        `"${(c.entidadFacilitadora || nombreEmpresa).replace(/"/g, '""')}"`,
        `"${c.fechaProgramada}"`,
        `"${c.horaInicio}"`,
        c.duracionHoras,
        `"${c.modalidad}"`,
        `"${c.estado}"`,
        `"${(cargosTexto + extraIndiv).replace(/"/g, '""')}"`,
        ind.convocados,
        ind.asistentes,
        `"${ind.pctCobertura}%"`,
        requiereExamenCapacitacion(c) ? 'Sí' : 'No',
        ind.evaluados,
        ind.aprobados,
        `"${ind.pctAprobacion}%"`
      ].join(';');
    });

    const sufijoEmpresa = nombreEmpresa.replace(/[^A-Za-z0-9]/g, '_').slice(0, 24) || 'EMPRESA';
    const csvContent = '\uFEFF' + [encabezados.join(';'), ...filas].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Matriz_Plan_Capacitaciones_${sufijoEmpresa}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Matriz de capacitaciones exportada exitosamente a CSV.', 'success');
  };

  // Estadísticas globales
  const stats = useMemo(() => {
    let totalAsignaciones = 0;
    let totalAsistencias = 0;
    let totalEvaluaciones = 0;
    let totalAprobados = 0;

    capacitaciones.forEach(c => {
      c.participantes.forEach(p => {
        totalAsignaciones++;
        if (p.asistenciaConfirmada) totalAsistencias++;
        if (p.evaluacionPresentada) {
          totalEvaluaciones++;
          if (participanteEstaAprobado(p)) totalAprobados++;
        }
      });
    });

    return {
      totalCapacitaciones: capacitaciones.length,
      totalAsignaciones,
      totalAsistencias,
      pctAsistencia: totalAsignaciones > 0 ? Math.round((totalAsistencias / totalAsignaciones) * 100) : 0,
      totalEvaluaciones,
      totalAprobados,
      pctAprobacion: totalEvaluaciones > 0 ? Math.round((totalAprobados / totalEvaluaciones) * 100) : 0
    };
  }, [capacitaciones]);

  // Indicadores dinámicos por año y trimestre
  const aniosDisponibles = useMemo(() => obtenerAniosDisponibles(capacitaciones), [capacitaciones]);
  const [anioIndicadores, setAnioIndicadores] = useState<number | 'TODOS'>(() => new Date().getFullYear());
  const [periodoIndicadores, setPeriodoIndicadores] = useState<'ANUAL' | 'T1' | 'T2' | 'T3' | 'T4'>('ANUAL');
  const [filtroTipoIndicador, setFiltroTipoIndicador] = useState<string>('TODOS');
  const [busquedaIndicador, setBusquedaIndicador] = useState<string>('');

  const capacitacionesAnio = useMemo(() => {
    if (anioIndicadores === 'TODOS') return capacitaciones;
    return capacitaciones.filter(c => obtenerAnioFecha(c.fechaProgramada) === anioIndicadores);
  }, [capacitaciones, anioIndicadores]);

  const metricasTrimestrales = useMemo(() => {
    const trimestres = ['T1', 'T2', 'T3', 'T4'] as const;
    const resultados = {
      T1: { nombre: 'Trimestre 1', meses: 'Ene - Mar', programadas: 0, ejecutadas: 0, pctCumplimiento: 0, convocados: 0, asistentes: 0, pctCobertura: 0, evaluados: 0, aprobados: 0, pctAprobacion: 0, horasHombre: 0 },
      T2: { nombre: 'Trimestre 2', meses: 'Abr - Jun', programadas: 0, ejecutadas: 0, pctCumplimiento: 0, convocados: 0, asistentes: 0, pctCobertura: 0, evaluados: 0, aprobados: 0, pctAprobacion: 0, horasHombre: 0 },
      T3: { nombre: 'Trimestre 3', meses: 'Jul - Sep', programadas: 0, ejecutadas: 0, pctCumplimiento: 0, convocados: 0, asistentes: 0, pctCobertura: 0, evaluados: 0, aprobados: 0, pctAprobacion: 0, horasHombre: 0 },
      T4: { nombre: 'Trimestre 4', meses: 'Oct - Dic', programadas: 0, ejecutadas: 0, pctCumplimiento: 0, convocados: 0, asistentes: 0, pctCobertura: 0, evaluados: 0, aprobados: 0, pctAprobacion: 0, horasHombre: 0 }
    };

    capacitacionesAnio.forEach(c => {
      const t = obtenerTrimestre(c.fechaProgramada);
      const data = resultados[t];
      const ind = calcularIndicadoresCapacitacion(c);
      data.programadas++;
      if (c.estado === 'Finalizada' || ind.asistentes > 0) data.ejecutadas++;
      data.convocados += ind.convocados;
      data.asistentes += ind.asistentes;
      data.evaluados += ind.evaluados;
      data.aprobados += ind.aprobados;
      data.horasHombre += c.duracionHoras * ind.asistentes;
    });

    trimestres.forEach(t => {
      const d = resultados[t];
      d.pctCumplimiento = d.programadas > 0 ? Math.round((d.ejecutadas / d.programadas) * 100) : 0;
      d.pctCobertura = d.convocados > 0 ? Math.round((d.asistentes / d.convocados) * 100) : 0;
      d.pctAprobacion = d.evaluados > 0 ? Math.round((d.aprobados / d.evaluados) * 100) : 0;
    });

    return resultados;
  }, [capacitacionesAnio]);

  const metricasPeriodo = useMemo(() => {
    const cursosPeriodo = capacitacionesAnio.filter(c =>
      periodoIndicadores === 'ANUAL' ? true : obtenerTrimestre(c.fechaProgramada) === periodoIndicadores
    );

    const programadas = cursosPeriodo.length;
    let ejecutadas = 0;
    let convocados = 0;
    let asistentes = 0;
    let evaluados = 0;
    let aprobados = 0;
    let horasHombre = 0;

    cursosPeriodo.forEach(c => {
      const ind = calcularIndicadoresCapacitacion(c);
      if (c.estado === 'Finalizada' || ind.asistentes > 0) ejecutadas++;
      convocados += ind.convocados;
      asistentes += ind.asistentes;
      evaluados += ind.evaluados;
      aprobados += ind.aprobados;
      horasHombre += c.duracionHoras * ind.asistentes;
    });

    return {
      cursosPeriodo,
      programadas,
      ejecutadas,
      pctCumplimiento: programadas > 0 ? Math.round((ejecutadas / programadas) * 100) : 0,
      convocados,
      asistentes,
      pctCobertura: convocados > 0 ? Math.round((asistentes / convocados) * 100) : 0,
      evaluados,
      aprobados,
      pctAprobacion: evaluados > 0 ? Math.round((aprobados / evaluados) * 100) : 0,
      horasHombre
    };
  }, [capacitacionesAnio, periodoIndicadores]);

  const capacitacionesConIndicadores = useMemo(() => {
    const q = normalizarTexto(busquedaIndicador);
    return metricasPeriodo.cursosPeriodo
      .filter(c => {
        const matchTipo = filtroTipoIndicador === 'TODOS' || c.tipo === filtroTipoIndicador;
        const matchBusqueda =
          !q ||
          normalizarTexto(c.titulo).includes(q) ||
          normalizarTexto(c.codigo).includes(q) ||
          normalizarTexto(c.facilitador).includes(q);
        return matchTipo && matchBusqueda;
      })
      .map(c => ({ ...c, ...calcularIndicadoresCapacitacion(c) }));
  }, [metricasPeriodo.cursosPeriodo, filtroTipoIndicador, busquedaIndicador]);

  const formatearTiempo = (seg: number) => {
    const m = Math.floor(seg / 60);
    const s = seg % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg border flex items-center gap-2 ${
            toast.tipo === 'error'
              ? 'bg-rose-900 text-white border-rose-400'
              : toast.tipo === 'info'
              ? 'bg-slate-800 text-white border-slate-400'
              : 'bg-[#18235C] text-white border-[#8FA7D6]/40'
          }`}
        >
          {toast.tipo === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#00FF00] shrink-0" />
          )}
          <span>{toast.mensaje}</span>
        </div>
      )}

      {/* Aviso de error de sincronización */}
      {errorNube && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                {usandoCacheOffline
                  ? 'Mostrando copia local temporal (sin conexión con la nube)'
                  : 'No se pudo cargar el catálogo desde la base de datos'}
              </div>
              <div className="text-amber-900 mt-0.5">{errorNube}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => cargarDesdeNube(true)}
            className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {/* Header Principal */}
      <div className="bg-white rounded-xl border border-[#8FA7D6] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#18235C]/10 text-[#18235C] border border-[#18235C]/20 flex items-center gap-1">
                <GraduationCap className="w-3.5 h-3.5 text-[#00FF00]" />
                Plan Anual de Capacitación
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F8FAFC] text-[#282829] border border-[#8FA7D6]">
                Estándar 2.4.1 Res. 0312 / CST
              </span>
            </div>
            <h1 className="text-2xl font-bold font-serif text-[#18235C]">
              Gestión de Capacitaciones y Competencias
            </h1>
            <p className="text-xs sm:text-sm text-[#282829] mt-1 max-w-2xl">
              Programación formativa por cargos y colaboradores, control de asistencia, evaluaciones de conocimiento y constancias oficiales sincronizadas en la nube.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => cargarDesdeNube(true)}
              disabled={cargandoNube}
              className="px-3 py-2 bg-white hover:bg-slate-50 text-[#18235C] border border-[#8FA7D6] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Actualizar capacitaciones desde la base de datos"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cargandoNube ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>

            <button
              type="button"
              onClick={() => setModalReportePacOpen(true)}
              className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5 text-emerald-700" />
              <span>Reporte PAC (PDF)</span>
            </button>

            {esAdmin && (
              <button
                type="button"
                onClick={() => setModalConfigTiposOpen(true)}
                className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-[#18235C] rounded-lg text-xs font-bold flex items-center gap-1.5 border border-[#8FA7D6] transition-colors cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5 text-[#18235C]" />
                <span>Tipos ({tiposCapacitacion.length})</span>
              </button>
            )}

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setModalDepurarOpen(true)}
                className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-bold flex items-center gap-1.5 border border-rose-300 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                <span>Restablecer Registros</span>
              </button>
            )}

            {/* Ficha del Colaborador o Selector Administrativo */}
            {userRole === 'empleado' ? (
              <div className="p-2.5 bg-white rounded-xl border border-[#8FA7D6]/60 text-xs min-w-[210px]">
                <div className="text-[10px] uppercase font-bold text-[#282829]/60 flex items-center justify-between gap-2">
                  <span>Colaborador</span>
                  <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                    En Sesión
                  </span>
                </div>
                {empleadoActual ? (
                  <>
                    <div className="font-bold text-[#18235C] text-xs mt-1">{empleadoActual.nombre}</div>
                    <div className="text-[10px] text-[#282829]/70 mt-0.5">
                      {cargos.find(c => c.id === obtenerCargoIdEmpleado(empleadoActual))?.nombre || empleadoActual.laboral?.cargoNombre || 'Sin cargo'} • CC: {empleadoActual.documento || '—'}
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] font-semibold text-amber-800 mt-1">
                    Cuenta sin ficha vinculada
                  </div>
                )}
              </div>
            ) : (
              <div className="p-2.5 bg-white rounded-xl border border-[#8FA7D6] text-xs space-y-1 min-w-[230px]">
                <div className="text-[10px] uppercase font-bold text-[#282829] flex items-center justify-between">
                  <span>Vista individual:</span>
                  <span className="text-[#18235C] font-semibold">Auditoría</span>
                </div>
                <select
                  value={empleadoActual?.id || ''}
                  onChange={e => setSelectedEmpleadoId(e.target.value)}
                  className="w-full px-2 py-1 bg-white border border-[#8FA7D6] rounded text-xs text-[#18235C] font-medium"
                >
                  {empleados.length === 0 && <option value="">Sin colaboradores registrados</option>}
                  {empleados.map(emp => {
                    const c = cargos.find(cg => cg.id === obtenerCargoIdEmpleado(emp));
                    return (
                      <option key={emp.id} value={emp.id}>
                        {emp.nombre} — CC: {emp.documento || '—'} ({c?.nombre || emp.laboral?.cargoNombre || 'Sin cargo'})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Métricas del Plan Formativo */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-6 pt-5 border-t border-[#8FA7D6]">
          <div className="p-3.5 bg-white rounded-lg border border-[#8FA7D6]/70">
            <div className="text-[11px] font-semibold text-[#282829] uppercase tracking-wider mb-1 flex items-center justify-between">
              Capacitaciones
              <BookOpen className="w-3.5 h-3.5 text-[#18235C]" />
            </div>
            <div className="text-xl font-bold text-[#18235C]">
              {cargandoNube ? '—' : stats.totalCapacitaciones}
            </div>
            <div className="text-[10px] text-[#282829] mt-0.5">Registradas en el plan</div>
          </div>

          <div className="p-3.5 bg-white rounded-lg border border-[#8FA7D6]/70">
            <div className="text-[11px] font-semibold text-[#282829] uppercase tracking-wider mb-1 flex items-center justify-between">
              Cobertura Asistencia
              <UserCheck className="w-3.5 h-3.5 text-[#18235C]" />
            </div>
            <div className="text-xl font-bold text-[#18235C]">
              {cargandoNube ? '—' : `${stats.pctAsistencia}%`}
            </div>
            <div className="text-[10px] text-[#282829] mt-0.5">
              {stats.totalAsistencias} de {stats.totalAsignaciones} asistencias
            </div>
          </div>

          <div className="p-3.5 bg-white rounded-lg border border-[#8FA7D6]/70">
            <div className="text-[11px] font-semibold text-[#282829] uppercase tracking-wider mb-1 flex items-center justify-between">
              Tasa de Aprobación
              <Award className="w-3.5 h-3.5 text-[#B5842A]" />
            </div>
            <div className="text-xl font-bold text-[#18235C]">
              {cargandoNube ? '—' : `${stats.pctAprobacion}%`}
            </div>
            <div className="text-[10px] text-[#282829] mt-0.5">
              {stats.totalAprobados} de {stats.totalEvaluaciones} evaluaciones aprobadas
            </div>
          </div>

          <div className="p-3.5 bg-[#18235C]/5 rounded-lg border border-[#18235C]/20">
            <div className="text-[11px] font-semibold text-[#18235C] uppercase tracking-wider mb-1 flex items-center justify-between">
              Mis Asignadas
              <GraduationCap className="w-3.5 h-3.5 text-[#18235C]" />
            </div>
            <div className="text-xl font-bold text-[#18235C]">
              {cargandoNube ? '—' : capacitacionesDelEmpleado.length}
            </div>
            <div className="text-[10px] text-[#282829] mt-0.5 truncate">
              {empleadoActual ? `Para ${empleadoActual.nombre}` : 'Sin colaborador vinculado'}
            </div>
          </div>
        </div>

        {/* Pestañas */}
        <div className="flex border-b border-[#8FA7D6] mt-6 gap-6 text-xs font-semibold overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('misCapacitaciones')}
            className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'misCapacitaciones'
                ? 'border-[#18235C] text-[#18235C]'
                : 'border-transparent text-[#282829] hover:text-[#18235C]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Mis Capacitaciones ({capacitacionesDelEmpleado.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('catalogo')}
            className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'catalogo'
                ? 'border-[#18235C] text-[#18235C]'
                : 'border-transparent text-[#282829] hover:text-[#18235C]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Catálogo General ({capacitaciones.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('indicadores')}
            className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'indicadores'
                ? 'border-[#18235C] text-[#18235C]'
                : 'border-transparent text-[#282829] hover:text-[#18235C]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#18235C]" />
            <span>Indicadores SST</span>
          </button>

          {esAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('crear')}
              className={`pb-2.5 whitespace-nowrap transition-colors border-b-2 flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'crear'
                  ? 'border-[#18235C] text-[#18235C]'
                  : 'border-transparent text-[#282829] hover:text-[#18235C]'
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-[#00FF00]" />
              <span>Crear Capacitación</span>
            </button>
          )}
        </div>
      </div>

      {/* Estado de carga inicial */}
      {cargandoNube ? (
        <div className="bg-white rounded-xl border border-[#8FA7D6] p-12 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#18235C] animate-spin mx-auto" />
          <div className="text-sm font-bold text-[#18235C]">Cargando capacitaciones desde la nube...</div>
          <p className="text-xs text-[#282829]">Consultando el catálogo institucional y tus asignaciones vigentes.</p>
        </div>
      ) : (
        <>
          {/* TAB 1: MIS CAPACITACIONES */}
          {activeTab === 'misCapacitaciones' && (
            <div className="space-y-4">
              {userRole === 'empleado' && !empleadoActual ? (
                <div className="p-8 bg-amber-50 rounded-xl border border-amber-300 text-center space-y-2">
                  <AlertTriangle className="w-10 h-10 text-amber-700 mx-auto" />
                  <h4 className="font-bold text-sm text-amber-950">
                    Tu cuenta de usuario aún no está vinculada a un expediente de colaborador
                  </h4>
                  <p className="text-xs text-amber-900 max-w-lg mx-auto">
                    No pudimos encontrar una ficha laboral que coincida con tu correo (<strong>{currentUser?.email || '—'}</strong>) o documento (<strong>{currentUser?.documento || '—'}</strong>). Solicita a Gestión Humana o al Administrador vincular tu usuario en el módulo de Usuarios / Empleados para ver tus capacitaciones asignadas.
                  </p>
                </div>
              ) : (
                <>
                  <div className="p-4 bg-white rounded-xl border border-[#8FA7D6] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-sm text-[#18235C]">
                        Capacitaciones Asignadas: {empleadoActual?.nombre || '—'}
                      </h3>
                      <div className="text-xs text-[#282829] mt-0.5">
                        Cargo: <strong>{cargos.find(c => c.id === obtenerCargoIdEmpleado(empleadoActual))?.nombre || empleadoActual?.laboral?.cargoNombre || 'Sin cargo'}</strong> • Confirma tu asistencia y completa la ruta de acreditación.
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[
                        { id: 'TODOS', label: `Todas (${capacitacionesDelEmpleado.length})`, active: 'bg-[#18235C] text-white', idle: 'bg-slate-100 text-[#282829] hover:bg-slate-200' },
                        { id: 'PENDIENTES_ASISTENCIA', label: 'Por Asistir', active: 'bg-amber-600 text-white', idle: 'bg-amber-50 text-amber-800 hover:bg-amber-100' },
                        { id: 'PENDIENTES_EXAMEN', label: 'Examen Pendiente', active: 'bg-indigo-600 text-white', idle: 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100' },
                        { id: 'APROBADAS', label: 'Completadas', active: 'bg-emerald-600 text-white', idle: 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100' }
                      ].map(f => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFiltroEstadoEmpleado(f.id as typeof filtroEstadoEmpleado)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            filtroEstadoEmpleado === f.id ? f.active : f.idle
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    {misCapacitacionesFiltradas.length === 0 ? (
                      <div className="p-8 text-center bg-white rounded-xl border border-dashed border-[#8FA7D6] space-y-2">
                        <GraduationCap className="w-10 h-10 text-[#18235C] mx-auto opacity-40" />
                        <h4 className="font-bold text-sm text-[#18235C]">
                          {capacitaciones.length === 0
                            ? 'Aún no hay capacitaciones programadas en el sistema'
                            : filtroEstadoEmpleado !== 'TODOS'
                            ? 'No hay capacitaciones en este filtro'
                            : 'No tienes capacitaciones asignadas en este momento'}
                        </h4>
                        <p className="text-xs text-[#282829] max-w-md mx-auto">
                          {filtroEstadoEmpleado !== 'TODOS'
                            ? 'Prueba seleccionando "Todas" para ver el resto de tus sesiones.'
                            : 'Cuando Gestión Humana o SST programen una capacitación para tu cargo o te inscriban directamente, aparecerá aquí.'}
                        </p>
                      </div>
                    ) : (
                      misCapacitacionesFiltradas.map(cap => {
                        const miRegistro = obtenerRegistroParticipante(cap, empleadoActual?.id);
                        const asistenciaConfirmada = Boolean(miRegistro?.asistenciaConfirmada);
                        const evaluacionPresentada = Boolean(miRegistro?.evaluacionPresentada);
                        const aprobada = participanteEstaAprobado(miRegistro);
                        const calificacion = obtenerCalificacionParticipante(miRegistro);
                        const conExamen = requiereExamenCapacitacion(cap);
                        const acreditada = participanteCompletoCapacitacion(cap, miRegistro);
                        const guardandoEsta = guardandoCapId === cap.id;
                        const esEnlace =
                          cap.lugarOEnlace.startsWith('http') ||
                          cap.lugarOEnlace.includes('meet.google.com') ||
                          cap.lugarOEnlace.includes('zoom.us') ||
                          cap.lugarOEnlace.includes('teams.microsoft.com');

                        return (
                          <div
                            key={cap.id}
                            className="bg-white rounded-xl border border-[#8FA7D6] p-5 shadow-sm space-y-4 hover:border-[#18235C]/50 transition-colors"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#8FA7D6]/40 pb-3">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap mb-1">
                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#18235C] text-white font-mono">
                                    {cap.codigo}
                                  </span>
                                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#18235C]/10 text-[#18235C] border border-[#18235C]/20">
                                    {cap.tipo}
                                  </span>
                                  <span className="text-xs text-[#282829]">
                                    Duración: {cap.duracionHoras} horas
                                  </span>
                                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-[#18235C]">
                                    {cap.estado}
                                  </span>
                                </div>
                                <h4 className="text-base font-bold text-[#18235C] font-serif">{cap.titulo}</h4>
                              </div>

                              <div className="text-xs text-[#282829] sm:text-right">
                                <div className="font-semibold text-[#18235C] flex items-center sm:justify-end gap-1">
                                  <Calendar className="w-3.5 h-3.5 text-[#18235C]" />
                                  {cap.fechaProgramada} • {cap.horaInicio}
                                </div>
                                <div className="text-[11px] mt-0.5">
                                  {cap.modalidad}{cap.lugarOEnlace ? ` — ${cap.lugarOEnlace}` : ''}
                                </div>
                              </div>
                            </div>

                            <p className="text-xs text-[#282829] leading-relaxed">{cap.objetivo}</p>

                            <div className="text-xs text-[#282829] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <span>
                                Facilitador: <strong>{cap.facilitador}</strong>
                                {cap.entidadFacilitadora ? ` (${cap.entidadFacilitadora})` : ''}
                              </span>
                              {esEnlace && (
                                <a
                                  href={cap.lugarOEnlace.startsWith('http') ? cap.lugarOEnlace : `https://${cap.lugarOEnlace}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 rounded-lg text-xs font-bold border border-blue-200 flex items-center gap-1.5 self-start sm:self-auto"
                                >
                                  <Video className="w-3.5 h-3.5 text-blue-600" />
                                  <span>Ingresar a Sesión Virtual</span>
                                  <ExternalLink className="w-3 h-3 text-blue-500" />
                                </a>
                              )}
                            </div>

                            <div className="p-4 bg-slate-50/80 rounded-xl border border-[#8FA7D6]/60 space-y-3">
                              <div className="text-xs font-bold text-[#18235C] uppercase tracking-wider">
                                Ruta de Acreditación:
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                                {/* Paso 1: Asistencia */}
                                <div
                                  className={`p-3.5 rounded-xl border ${
                                    asistenciaConfirmada
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                      : 'bg-white border-[#8FA7D6] text-[#18235C]'
                                  }`}
                                >
                                  <div className="font-bold flex items-center justify-between mb-1">
                                    <span>1. Asistencia</span>
                                    {asistenciaConfirmada ? (
                                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                    ) : (
                                      <Clock className="w-4 h-4 text-[#282829]" />
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#282829]">
                                    {asistenciaConfirmada ? (
                                      <span className="text-emerald-800 font-semibold">
                                        Registrada: {miRegistro?.fechaAsistencia || 'Confirmada'}
                                      </span>
                                    ) : (
                                      'Pendiente por confirmar asistencia'
                                    )}
                                  </div>
                                  {!esSoloLectura && !asistenciaConfirmada && empleadoActual && (
                                    <button
                                      type="button"
                                      disabled={guardandoEsta}
                                      onClick={() => handleConfirmarAsistencia(cap.id, empleadoActual.id)}
                                      className="mt-2.5 w-full py-1.5 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                                    >
                                      {guardandoEsta ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <UserCheck className="w-3.5 h-3.5 text-[#00FF00]" />
                                      )}
                                      <span>{guardandoEsta ? 'Guardando...' : 'Confirmar Mi Asistencia'}</span>
                                    </button>
                                  )}
                                </div>

                                {/* Paso 2: Examen */}
                                <div
                                  className={`p-3.5 rounded-xl border ${
                                    !conExamen
                                      ? 'bg-slate-50 border-slate-200 text-[#282829]'
                                      : !asistenciaConfirmada
                                      ? 'bg-slate-100 border-slate-300 text-[#282829] opacity-80'
                                      : evaluacionPresentada
                                      ? aprobada
                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                        : 'bg-rose-50 border-rose-300 text-rose-900'
                                      : 'bg-white border-[#8FA7D6] text-[#18235C]'
                                  }`}
                                >
                                  <div className="font-bold flex items-center justify-between mb-1">
                                    <span>2. Evaluación</span>
                                    {!conExamen ? (
                                      <CheckCircle2 className="w-4 h-4 text-slate-400" />
                                    ) : evaluacionPresentada ? (
                                      aprobada ? (
                                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                      ) : (
                                        <XCircle className="w-4 h-4 text-rose-600" />
                                      )
                                    ) : (
                                      <HelpCircle className="w-4 h-4 text-[#282829]" />
                                    )}
                                  </div>
                                  <div className="text-[11px]">
                                    {!conExamen ? (
                                      <span>No requiere evaluación escrita (formación por asistencia).</span>
                                    ) : !asistenciaConfirmada ? (
                                      <span className="italic">Confirma tu asistencia para habilitar el examen.</span>
                                    ) : evaluacionPresentada ? (
                                      <div>
                                        <span className="font-extrabold">Puntaje: {calificacion ?? 0}%</span> —{' '}
                                        <span className="font-bold">
                                          {aprobada ? 'Aprobado' : 'No aprobado (puedes reintentar)'}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-[#18235C] font-semibold">
                                        Examen habilitado ({cap.examenConocimiento.preguntas.length} preguntas)
                                      </span>
                                    )}
                                  </div>
                                  {!esSoloLectura && conExamen && asistenciaConfirmada && (!evaluacionPresentada || !aprobada) && (
                                    <button
                                      type="button"
                                      onClick={() => handleIniciarExamen(cap)}
                                      className="mt-2.5 w-full py-1.5 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                      <PenTool className="w-3.5 h-3.5 text-[#00FF00]" />
                                      <span>{evaluacionPresentada ? 'Reintentar Evaluación' : 'Presentar Evaluación'}</span>
                                    </button>
                                  )}
                                </div>

                                {/* Paso 3: Constancia */}
                                <div
                                  className={`p-3.5 rounded-xl border ${
                                    acreditada
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                      : 'bg-slate-100 border-slate-300 text-[#282829] opacity-80'
                                  }`}
                                >
                                  <div className="font-bold flex items-center justify-between mb-1">
                                    <span>3. Constancia</span>
                                    <Award className="w-4 h-4 text-emerald-600" />
                                  </div>
                                  <div className="text-[11px]">
                                    {acreditada ? (
                                      <div>
                                        <span className="font-bold text-emerald-900">
                                          {conExamen ? 'Certificado Oficial Emitido' : 'Constancia de Asistencia Emitida'}
                                        </span>
                                        <div className="text-[10px] font-mono text-[#18235C] mt-0.5">
                                          {miRegistro?.codigoCertificado || construirCodigoCertificado(cap.codigo, empleadoActual?.documento || empleadoActual?.id || '')}
                                        </div>
                                      </div>
                                    ) : conExamen ? (
                                      <span>Aprueba con {cap.examenConocimiento.notaMinimaAprobatoria}% mínimo para emitir constancia.</span>
                                    ) : (
                                      <span>Confirma tu asistencia para emitir tu constancia.</span>
                                    )}
                                  </div>
                                  {acreditada && miRegistro && empleadoActual && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCertificadoModal({
                                          capacitacion: cap,
                                          empleado: empleadoActual,
                                          participante: miRegistro
                                        })
                                      }
                                      className="mt-2.5 w-full py-1.5 bg-white hover:bg-slate-50 text-[#18235C] border border-[#18235C] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                                    >
                                      <Award className="w-3.5 h-3.5 text-[#00FF00]" />
                                      <span>Ver Constancia</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: CATÁLOGO GENERAL */}
          {activeTab === 'catalogo' && (
            <div className="space-y-4">
              <div className="bg-white p-4 rounded-xl border border-[#8FA7D6] shadow-xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#282829]" />
                  <input
                    type="text"
                    placeholder="Buscar por título, código o facilitador..."
                    value={searchCatalogo}
                    onChange={e => setSearchCatalogo(e.target.value)}
                    className="w-full text-xs pl-9 pr-3 py-2 rounded-lg border border-[#8FA7D6] bg-slate-50 font-medium"
                  />
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Filter className="w-4 h-4 text-[#282829] shrink-0" />
                  <select
                    value={filterTipoCatalogo}
                    onChange={e => setFilterTipoCatalogo(e.target.value)}
                    className="text-xs p-2 rounded-lg border border-[#8FA7D6] bg-slate-50 font-bold text-[#18235C]"
                  >
                    <option value="TODOS">Todos los tipos</option>
                    {tiposCapacitacion.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                  <select
                    value={filterEstadoCatalogo}
                    onChange={e => setFilterEstadoCatalogo(e.target.value)}
                    className="text-xs p-2 rounded-lg border border-[#8FA7D6] bg-slate-50 font-bold text-[#18235C]"
                  >
                    <option value="TODOS">Todos los estados</option>
                    <option value="Programada">Programada</option>
                    <option value="En ejecución">En ejecución</option>
                    <option value="Finalizada">Finalizada</option>
                    <option value="Cancelada">Cancelada</option>
                  </select>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#8FA7D6] overflow-hidden shadow-sm">
                <div className="p-4 bg-slate-50 border-b border-[#8FA7D6] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-[#18235C]">
                      Catálogo General del Plan Anual de Capacitación
                    </h3>
                    <p className="text-xs text-[#282829]">
                      Población convocada, asistencia, evaluaciones y actas oficiales.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleExportarPlanCapacitacionesCSV}
                      disabled={capacitaciones.length === 0}
                      className="px-3 py-1.5 bg-white hover:bg-slate-100 text-[#18235C] border border-[#8FA7D6] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Exportar CSV</span>
                    </button>

                    {esAdmin && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('crear')}
                        className="px-3 py-1.5 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#00FF00]" />
                        <span>Nueva Capacitación</span>
                      </button>
                    )}
                  </div>
                </div>

                {capacitaciones.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <GraduationCap className="w-12 h-12 text-[#18235C] opacity-30 mx-auto" />
                    <h4 className="text-sm font-bold text-[#18235C]">
                      Aún no hay capacitaciones registradas
                    </h4>
                    <p className="text-xs text-[#282829] max-w-md mx-auto">
                      El módulo está listo para operación real. Crea tu primera capacitación para asignarla por cargos o colaboradores y comenzar a registrar asistencias y evaluaciones.
                    </p>
                    {esAdmin && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('crear')}
                        className="px-4 py-2 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4 text-[#00FF00]" />
                        <span>Crear Primera Capacitación</span>
                      </button>
                    )}
                  </div>
                ) : capacitacionesFiltradas.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#282829]">
                    No se encontraron capacitaciones que coincidan con los filtros aplicados.
                  </div>
                ) : (
                  <div className="divide-y divide-[#8FA7D6]/60">
                    {capacitacionesFiltradas.map(cap => {
                      const ind = calcularIndicadoresCapacitacion(cap);
                      const conExamen = requiereExamenCapacitacion(cap);
                      const actualizandoEstado = guardandoCapId === cap.id;

                      return (
                        <div key={cap.id} className="p-5 hover:bg-slate-50/60 transition-colors space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold font-mono text-[#18235C]">{cap.codigo}</span>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#18235C]/10 text-[#18235C]">
                                  {cap.tipo}
                                </span>
                                <span className="text-xs text-[#282829]">
                                  {cap.duracionHoras}h • {cap.modalidad} • {cap.fechaProgramada}
                                </span>
                                {esAdmin ? (
                                  <select
                                    value={cap.estado || 'Programada'}
                                    disabled={actualizandoEstado}
                                    onChange={e => handleCambiarEstado(cap.id, e.target.value as Capacitacion['estado'])}
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded border cursor-pointer disabled:opacity-50 ${
                                      cap.estado === 'Finalizada'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                        : cap.estado === 'En ejecución'
                                        ? 'bg-blue-50 text-blue-800 border-blue-300'
                                        : cap.estado === 'Cancelada'
                                        ? 'bg-rose-50 text-rose-800 border-rose-300'
                                        : 'bg-amber-50 text-amber-800 border-amber-300'
                                    }`}
                                  >
                                    <option value="Programada">Programada</option>
                                    <option value="En ejecución">En ejecución</option>
                                    <option value="Finalizada">Finalizada</option>
                                    <option value="Cancelada">Cancelada</option>
                                  </select>
                                ) : (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-[#18235C] border border-[#8FA7D6]">
                                    {cap.estado || 'Programada'}
                                  </span>
                                )}
                              </div>
                              <h4 className="font-bold text-sm text-[#18235C] mt-1">{cap.titulo}</h4>
                              <p className="text-[11px] text-[#282829] mt-0.5">
                                Facilitador: <strong>{cap.facilitador}</strong>
                                {cap.entidadFacilitadora ? ` (${cap.entidadFacilitadora})` : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                              <button
                                type="button"
                                onClick={() => setDetalleIndicadorCap({ ...cap, ...ind })}
                                className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <TrendingUp className="w-3.5 h-3.5 text-emerald-700" />
                                <span>Indicadores</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setActaAsistenciaCap(cap)}
                                className="px-2.5 py-1.5 rounded-lg border border-[#8FA7D6] bg-white hover:bg-slate-100 text-[#18235C] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5 text-[#18235C]" />
                                <span>Acta Oficial</span>
                              </button>

                              {esAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setGestionParticipantesCapId(cap.id)}
                                    className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <UserCheck className="w-3.5 h-3.5 text-indigo-700" />
                                    <span>Asistencias & Notas</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setErrorEditar(null);
                                      setCapacitacionAEditar(cap);
                                    }}
                                    className="p-1.5 rounded-lg border border-[#8FA7D6] bg-white hover:bg-slate-100 text-[#18235C] cursor-pointer"
                                    title="Editar capacitación, población y evaluación"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCapacitacionAEliminar(cap)}
                                    className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                    title="Eliminar capacitación"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-[#8FA7D6]/60">
                            <div>
                              <span className="text-[10px] text-[#282829] block uppercase font-bold">Población Asignada:</span>
                              <div className="flex flex-wrap gap-1 mt-1">
                                {cap.cargosAsignados.includes('TODOS') ? (
                                  <span className="px-2 py-0.5 bg-white border border-[#8FA7D6] rounded text-[10px] font-bold text-[#18235C]">
                                    Todos los cargos
                                  </span>
                                ) : (
                                  cap.cargosAsignados.map(cid => (
                                    <span key={cid} className="px-2 py-0.5 bg-white border border-[#8FA7D6] rounded text-[10px] font-semibold text-[#18235C]">
                                      {cargos.find(cg => cg.id === cid)?.nombre || cid}
                                    </span>
                                  ))
                                )}
                                {cap.empleadosAsignados && cap.empleadosAsignados.length > 0 && (
                                  <span className="px-2 py-0.5 bg-indigo-50 border border-indigo-200 rounded text-[10px] font-semibold text-indigo-800">
                                    +{cap.empleadosAsignados.length} individual(es)
                                  </span>
                                )}
                              </div>
                            </div>

                            <div>
                              <span className="text-[10px] text-[#282829] block uppercase font-bold">Asistencia:</span>
                              <div className="text-xs font-bold text-[#18235C] mt-1">
                                {ind.asistentes} de {ind.convocados} convocados ({ind.pctCobertura}%)
                              </div>
                            </div>

                            <div>
                              <span className="text-[10px] text-[#282829] block uppercase font-bold">Evaluación:</span>
                              {conExamen ? (
                                <>
                                  <div className="text-xs font-bold text-[#18235C] mt-1">
                                    {ind.aprobados} de {ind.evaluados} aprobados ({ind.pctAprobacion}%)
                                  </div>
                                  <div className="text-[10px] text-[#282829]">
                                    Nota mínima: {cap.examenConocimiento.notaMinimaAprobatoria}% ({cap.examenConocimiento.preguntas.length} preguntas)
                                  </div>
                                </>
                              ) : (
                                <div className="text-xs text-[#282829] mt-1">Solo asistencia (sin examen)</div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: INDICADORES SST */}
          {activeTab === 'indicadores' && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-[#8FA7D6] p-5 shadow-sm space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#18235C]/10 text-[#18235C] border border-[#18235C]/20 flex items-center gap-1">
                        <Target className="w-3.5 h-3.5 text-[#18235C]" />
                        Estándar 2.4.1 Res. 0312 / Decreto 1072
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Vigencia: {anioIndicadores === 'TODOS' ? 'Histórico Completo' : anioIndicadores}
                      </span>
                    </div>
                    <h3 className="text-xl font-bold font-serif text-[#18235C]">
                      Indicadores del Plan de Capacitación
                    </h3>
                    <p className="text-xs text-[#282829] max-w-2xl mt-0.5">
                      Seguimiento real de cumplimiento, cobertura de asistencia, aprobación y horas hombre capacitación (HHC).
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      value={anioIndicadores}
                      onChange={e => setAnioIndicadores(e.target.value === 'TODOS' ? 'TODOS' : Number(e.target.value))}
                      className="px-3 py-1.5 rounded-lg border border-[#8FA7D6] bg-white text-xs font-bold text-[#18235C]"
                    >
                      <option value="TODOS">Todos los años</option>
                      {aniosDisponibles.map(a => (
                        <option key={a} value={a}>Año {a}</option>
                      ))}
                    </select>

                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-[#8FA7D6]/60 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setPeriodoIndicadores('ANUAL')}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          periodoIndicadores === 'ANUAL' ? 'bg-[#18235C] text-white' : 'text-[#282829] hover:bg-white'
                        }`}
                      >
                        Anual
                      </button>
                      {(['T1', 'T2', 'T3', 'T4'] as const).map(t => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setPeriodoIndicadores(t)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            periodoIndicadores === t ? 'bg-[#18235C] text-white' : 'text-[#282829] hover:bg-white'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-[#8FA7D6]/40">
                  <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6]/80 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-[#18235C]">
                      <span>Cumplimiento</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white border border-[#8FA7D6]">Meta ≥ 90%</span>
                    </div>
                    <div className="text-2xl font-extrabold text-[#18235C]">{metricasPeriodo.pctCumplimiento}%</div>
                    <div className="text-[11px] text-[#282829]">
                      Ejecutadas: <strong>{metricasPeriodo.ejecutadas}</strong> / {metricasPeriodo.programadas}
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6]/80 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-[#18235C]">
                      <span>Cobertura</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white border border-[#8FA7D6]">Meta ≥ 85%</span>
                    </div>
                    <div className="text-2xl font-extrabold text-[#18235C]">{metricasPeriodo.pctCobertura}%</div>
                    <div className="text-[11px] text-[#282829]">
                      Asistentes: <strong>{metricasPeriodo.asistentes}</strong> / {metricasPeriodo.convocados}
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6]/80 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-[#18235C]">
                      <span>Aprobación</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-white border border-[#8FA7D6]">Meta ≥ 80%</span>
                    </div>
                    <div className="text-2xl font-extrabold text-[#18235C]">{metricasPeriodo.pctAprobacion}%</div>
                    <div className="text-[11px] text-[#282829]">
                      Aprobados: <strong>{metricasPeriodo.aprobados}</strong> / {metricasPeriodo.evaluados}
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6]/80 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-[#18235C]">
                      <span>Horas Hombre (HHC)</span>
                      <Clock className="w-4 h-4 text-[#18235C]" />
                    </div>
                    <div className="text-2xl font-extrabold text-[#18235C]">
                      {metricasPeriodo.horasHombre} <span className="text-sm font-semibold">hrs</span>
                    </div>
                    <div className="text-[11px] text-[#282829]">Efectivas por asistencia registrada.</div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#8FA7D6] p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-[#8FA7D6]/40 pb-3">
                  <h4 className="text-sm font-bold text-[#18235C] flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4" />
                    Comparativa Trimestral ({anioIndicadores === 'TODOS' ? 'Todos los años' : anioIndicadores})
                  </h4>
                  <span className="text-xs font-mono font-bold text-[#18235C]">
                    {capacitacionesAnio.length} curso(s)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {(['T1', 'T2', 'T3', 'T4'] as const).map(t => {
                    const met = metricasTrimestrales[t];
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setPeriodoIndicadores(t)}
                        className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                          periodoIndicadores === t
                            ? 'bg-[#18235C]/5 border-[#18235C] ring-2 ring-[#18235C]/20'
                            : 'bg-slate-50 hover:bg-slate-100 border-[#8FA7D6]/70'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-xs text-[#18235C]">{met.nombre}</span>
                          <span className="text-[10px] font-semibold text-[#282829] bg-white px-2 py-0.5 rounded border border-[#8FA7D6]/60">
                            {met.meses}
                          </span>
                        </div>
                        <div className="space-y-1.5 text-[11px]">
                          <div className="flex justify-between"><span>Cumplimiento:</span><strong>{met.pctCumplimiento}%</strong></div>
                          <div className="flex justify-between"><span>Cobertura:</span><strong className="text-emerald-700">{met.pctCobertura}%</strong></div>
                          <div className="flex justify-between"><span>Aprobación:</span><strong className="text-blue-700">{met.pctAprobacion}%</strong></div>
                          <div className="pt-2 border-t border-[#8FA7D6]/30 flex justify-between text-[10px]">
                            <span>Cursos: <strong>{met.ejecutadas}/{met.programadas}</strong></span>
                            <span>HHC: <strong>{met.horasHombre}h</strong></span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#8FA7D6] p-5 shadow-sm space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#8FA7D6]/40 pb-3">
                  <h4 className="text-base font-bold text-[#18235C] font-serif flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    Detalle por Capacitación
                  </h4>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#282829]" />
                      <input
                        type="text"
                        placeholder="Filtrar curso..."
                        value={busquedaIndicador}
                        onChange={e => setBusquedaIndicador(e.target.value)}
                        className="text-xs pl-8 pr-3 py-1.5 rounded-lg border border-[#8FA7D6] bg-slate-50 w-44"
                      />
                    </div>
                    <select
                      value={filtroTipoIndicador}
                      onChange={e => setFiltroTipoIndicador(e.target.value)}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-[#8FA7D6] bg-slate-50 font-bold text-[#18235C]"
                    >
                      <option value="TODOS">Todos los tipos</option>
                      {tiposCapacitacion.map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto border border-[#8FA7D6] rounded-xl">
                  <table className="w-full text-left text-xs min-w-[720px]">
                    <thead className="bg-[#18235C] text-white text-[11px]">
                      <tr>
                        <th className="p-3">Código</th>
                        <th className="p-3">Capacitación</th>
                        <th className="p-3 text-center">Fecha</th>
                        <th className="p-3 text-center">Convocados</th>
                        <th className="p-3 text-center">Cobertura</th>
                        <th className="p-3 text-center">Aprobación</th>
                        <th className="p-3 text-center">Promedio</th>
                        <th className="p-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#8FA7D6]/40">
                      {capacitacionesConIndicadores.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-[#282829]">
                            No hay capacitaciones en el período o filtro seleccionado.
                          </td>
                        </tr>
                      ) : (
                        capacitacionesConIndicadores.map(c => (
                          <tr key={c.id} className="hover:bg-slate-50">
                            <td className="p-3 font-mono font-bold text-[#18235C]">{c.codigo}</td>
                            <td className="p-3">
                              <div className="font-bold text-[#18235C]">{c.titulo}</div>
                              <div className="text-[11px] text-[#282829]">{c.tipo} • {c.facilitador} ({c.duracionHoras}h)</div>
                            </td>
                            <td className="p-3 text-center whitespace-nowrap">
                              <span className="px-1.5 py-0.5 rounded bg-[#18235C]/10 text-[#18235C] text-[10px] font-bold mr-1">
                                {c.trimestre}
                              </span>
                              <span>{c.fechaProgramada}</span>
                            </td>
                            <td className="p-3 text-center font-bold">{c.convocados}</td>
                            <td className="p-3 text-center font-bold">{c.pctCobertura}% ({c.asistentes}/{c.convocados})</td>
                            <td className="p-3 text-center font-bold">
                              {requiereExamenCapacitacion(c) ? `${c.pctAprobacion}% (${c.aprobados}/${c.evaluados})` : 'N/A'}
                            </td>
                            <td className="p-3 text-center font-bold">
                              {c.calificacionPromedio > 0 ? `${c.calificacionPromedio}%` : '—'}
                            </td>
                            <td className="p-3 text-right whitespace-nowrap">
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDetalleIndicadorCap(c)}
                                  className="px-2 py-1 rounded bg-[#18235C] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3 text-[#00FF00]" />
                                  <span>Ver</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActaAsistenciaCap(c)}
                                  className="px-2 py-1 rounded bg-slate-100 border border-[#8FA7D6] text-[#18235C] text-[11px] font-bold cursor-pointer"
                                >
                                  Acta
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: CREAR CAPACITACIÓN */}
          {activeTab === 'crear' && esAdmin && (
            <CapacitacionCrearForm
              codigoSugerido={generarSiguienteCodigo(capacitaciones)}
              entidadDefault={empresaActiva?.razonSocial || empresaActiva?.nombreComercial || ''}
              cargos={cargos}
              empleados={empleados}
              tiposCapacitacion={tiposCapacitacion}
              guardando={guardandoNube}
              creadoPor={currentUser?.nombre || currentUser?.email}
              onGuardar={handleGuardarNuevaCapacitacion}
              onCancelar={() => setActiveTab('catalogo')}
              onAbrirConfigTipos={() => setModalConfigTiposOpen(true)}
            />
          )}
        </>
      )}

      {/* MODAL: EXAMEN INTERACTIVO */}
      {activeExamCapacitacion && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#8FA7D6] max-w-2xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start border-b border-[#8FA7D6] pb-4 mb-4 gap-3">
              <div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#18235C]/10 text-[#18235C] uppercase">
                  Evaluación de Conocimiento
                </span>
                <h3 className="font-bold text-base text-[#18235C] mt-1 font-serif">
                  {activeExamCapacitacion.examenConocimiento.titulo}
                </h3>
                <div className="text-xs text-[#282829]">
                  Colaborador: <strong>{empleadoActual?.nombre || '—'}</strong> • Nota mínima: {activeExamCapacitacion.examenConocimiento.notaMinimaAprobatoria}%
                </div>
              </div>
              {!examResult && (
                <div
                  className={`text-xs font-mono font-bold px-3 py-1.5 rounded-lg border flex items-center gap-1.5 shrink-0 ${
                    segundosRestantes < 120
                      ? 'bg-rose-50 text-rose-700 border-rose-300'
                      : 'bg-slate-50 text-[#18235C] border-[#8FA7D6]'
                  }`}
                >
                  <Timer className="w-4 h-4" />
                  <span>{formatearTiempo(segundosRestantes)}</span>
                </div>
              )}
            </div>

            {!examResult ? (
              <div className="space-y-5">
                <p className="text-xs text-[#282829] bg-slate-50 p-3 rounded-lg border border-[#8FA7D6]/60">
                  {activeExamCapacitacion.examenConocimiento.instrucciones}
                </p>

                <div className="space-y-4">
                  {activeExamCapacitacion.examenConocimiento.preguntas.map((preg, idx) => (
                    <div key={preg.id} className="p-4 bg-white rounded-xl border border-[#8FA7D6] space-y-3">
                      <div className="font-bold text-xs text-[#18235C] flex items-start gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#18235C] text-white text-[11px] flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span>{preg.enunciado}</span>
                      </div>
                      <div className="space-y-2 pl-7">
                        {preg.opciones.map((opc, opcIdx) => {
                          const isChecked = examAnswers[preg.id] === opcIdx;
                          return (
                            <label
                              key={opcIdx}
                              className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                isChecked
                                  ? 'bg-[#18235C]/10 border-[#18235C] text-[#18235C] font-semibold'
                                  : 'bg-slate-50 border-[#8FA7D6]/60 text-[#282829] hover:bg-white'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`preg_${preg.id}`}
                                checked={isChecked}
                                onChange={() => setExamAnswers(prev => ({ ...prev, [preg.id]: opcIdx }))}
                                className="mt-0.5 cursor-pointer"
                              />
                              <span>{opc}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-between items-center pt-4 border-t border-[#8FA7D6]">
                  <button
                    type="button"
                    onClick={() => setActiveExamCapacitacion(null)}
                    disabled={enviandoExamen}
                    className="px-4 py-2 text-xs font-semibold text-[#282829] hover:text-[#18235C] cursor-pointer"
                  >
                    Salir sin guardar
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitExamen}
                    disabled={
                      enviandoExamen ||
                      Object.keys(examAnswers).length < activeExamCapacitacion.examenConocimiento.preguntas.length
                    }
                    className="px-5 py-2.5 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed"
                  >
                    {enviandoExamen ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5 text-[#00FF00]" />
                    )}
                    <span>
                      {enviandoExamen
                        ? 'Guardando resultado...'
                        : `Calificar (${Object.keys(examAnswers).length}/${activeExamCapacitacion.examenConocimiento.preguntas.length})`}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div
                  className={`p-6 rounded-2xl border text-center ${
                    examResult.aprobado
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : 'bg-rose-50 border-rose-300 text-rose-950'
                  }`}
                >
                  {examResult.aprobado ? (
                    <Award className="w-12 h-12 mx-auto mb-2 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-12 h-12 mx-auto mb-2 text-rose-600" />
                  )}
                  <h4 className="text-lg font-bold font-serif">
                    {examResult.aprobado ? '¡Evaluación Aprobada!' : 'Evaluación No Aprobada'}
                  </h4>
                  <div className="text-3xl font-extrabold my-1">{examResult.puntaje}%</div>
                  <div className="text-xs font-medium">
                    {examResult.correctas} de {examResult.totalPreguntas} correctas (Mínimo: {activeExamCapacitacion.examenConocimiento.notaMinimaAprobatoria}%)
                  </div>
                  {!examResult.guardadoEnNube && (
                    <div className="mt-3 p-2 bg-amber-100 border border-amber-300 rounded text-[11px] font-semibold text-amber-900">
                      Atención: el resultado no se pudo guardar en la nube. Verifica tu conexión e intenta nuevamente.
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  {examResult.retroalimentaciones.map((item, i) => (
                    <div
                      key={i}
                      className={`p-3 rounded-xl border text-xs space-y-1 ${
                        item.esCorrecta ? 'bg-emerald-50/50 border-emerald-200' : 'bg-rose-50/50 border-rose-200'
                      }`}
                    >
                      <div className="font-bold flex items-center justify-between gap-2">
                        <span className="text-[#18235C]">{i + 1}. {item.pregunta}</span>
                        <span className={item.esCorrecta ? 'text-emerald-700' : 'text-rose-700'}>
                          {item.esCorrecta ? 'Correcta' : 'Incorrecta'}
                        </span>
                      </div>
                      <div className="text-[11px]">Tu respuesta: <strong>{item.opcionSeleccionada}</strong></div>
                      {!item.esCorrecta && (
                        <div className="text-[11px] text-emerald-800">
                          Correcta: <strong>{item.opcionCorrecta}</strong>
                        </div>
                      )}
                      {item.explicacion && (
                        <div className="text-[11px] bg-white p-2 rounded border border-[#8FA7D6]/40">
                          {item.explicacion}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex justify-between items-center pt-4 border-t border-[#8FA7D6]">
                  {examResult.aprobado && examResult.guardadoEnNube && empleadoActual ? (
                    <button
                      type="button"
                      onClick={() => {
                        const miReg = obtenerRegistroParticipante(activeExamCapacitacion, empleadoActual.id);
                        if (miReg) {
                          setCertificadoModal({
                            capacitacion: activeExamCapacitacion,
                            empleado: empleadoActual,
                            participante: miReg
                          });
                        }
                        setActiveExamCapacitacion(null);
                        setExamResult(null);
                      }}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Award className="w-4 h-4 text-[#00FF00]" />
                      <span>Ver Constancia</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setExamAnswers({});
                        setExamResult(null);
                        setSegundosRestantes((activeExamCapacitacion.examenConocimiento?.tiempoLimiteMinutos || 20) * 60);
                      }}
                      className="px-4 py-2 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4 text-[#00FF00]" />
                      <span>Reintentar Examen</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setActiveExamCapacitacion(null);
                      setExamResult(null);
                    }}
                    className="px-4 py-2 border border-[#8FA7D6] text-[#282829] rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: CONSTANCIA OFICIAL */}
      {certificadoModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div
            id="area-impresion-constancia-capacitacion"
            className="documento-imprimible bg-white rounded-2xl border-2 border-[#18235C] max-w-2xl w-full p-8 shadow-2xl relative my-8 print:border-none print:shadow-none"
          >
            <button
              type="button"
              onClick={() => setCertificadoModal(null)}
              className="absolute top-4 right-4 text-[#282829] hover:text-[#18235C] p-1 print:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center space-y-4">
              <div className="flex flex-col items-center justify-center gap-2 mb-1">
                {empresaActiva?.identidadVisual?.logoUrl ? (
                  <img
                    src={empresaActiva.identidadVisual.logoUrl}
                    alt={nombreEmpresa}
                    className="max-h-16 w-auto max-w-[240px] object-contain"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#18235C] flex items-center justify-center text-white">
                    <ShieldCheck className="w-7 h-7 text-[#00FF00]" />
                  </div>
                )}
              </div>

              <div className="text-xs uppercase tracking-widest text-[#18235C] font-bold">
                {nombreEmpresa}{nitEmpresa ? ` • ${nitEmpresa}` : ''} • SISTEMA DE GESTIÓN SST
              </div>
              <h2 className="text-xl sm:text-2xl font-bold font-serif text-[#18235C] uppercase">
                Constancia Oficial de Capacitación
              </h2>
              <p className="text-xs text-[#282829] max-w-lg mx-auto">
                En cumplimiento del Decreto 1072 de 2015 y la Resolución 0312 de 2019 (Estándar 2.4.1), se certifica que:
              </p>

              <div className="py-2">
                <div className="text-xl font-bold font-serif text-[#18235C] underline decoration-[#18235C] decoration-2 underline-offset-4">
                  {certificadoModal.empleado.nombre}
                </div>
                <div className="text-xs text-[#282829] mt-1">
                  Documento N° <strong>{certificadoModal.empleado.documento || '—'}</strong> • Cargo: {cargos.find(c => c.id === obtenerCargoIdEmpleado(certificadoModal.empleado))?.nombre || certificadoModal.empleado.laboral?.cargoNombre || 'Colaborador'}
                </div>
              </div>

              <p className="text-xs text-[#282829] max-w-lg mx-auto">
                {requiereExamenCapacitacion(certificadoModal.capacitacion)
                  ? 'Asistió y aprobó satisfactoriamente la capacitación y evaluación de conocimientos:'
                  : 'Asistió satisfactoriamente a la sesión de capacitación:'}
              </p>

              <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6] max-w-lg mx-auto text-left space-y-1">
                <div className="text-sm font-bold text-[#18235C]">{certificadoModal.capacitacion.titulo}</div>
                <div className="text-xs text-[#18235C] font-semibold">
                  Código: {certificadoModal.capacitacion.codigo} • {certificadoModal.capacitacion.duracionHoras} Horas • {certificadoModal.capacitacion.modalidad}
                </div>
                <div className="text-xs text-[#282829]">
                  Fecha: {certificadoModal.capacitacion.fechaProgramada} • Facilitador: {certificadoModal.capacitacion.facilitador}
                </div>
                {requiereExamenCapacitacion(certificadoModal.capacitacion) &&
                  typeof obtenerCalificacionParticipante(certificadoModal.participante) === 'number' && (
                    <div className="text-xs text-emerald-700 font-bold">
                      Calificación obtenida: {obtenerCalificacionParticipante(certificadoModal.participante)}%
                    </div>
                  )}
                <div className="text-[10px] text-[#282829]/70 font-mono pt-1">
                  Radicado: {certificadoModal.participante.codigoCertificado || construirCodigoCertificado(certificadoModal.capacitacion.codigo, certificadoModal.empleado.documento || certificadoModal.empleado.id)}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-8 pt-8 border-t border-[#8FA7D6] text-center text-xs">
                <div>
                  <div className="h-10 flex items-end justify-center pb-1">
                    <span className="font-serif italic text-sm text-[#282829]">{certificadoModal.capacitacion.facilitador}</span>
                  </div>
                  <div className="border-t border-[#18235C] pt-1 font-bold text-[#18235C]">Facilitador / Instructor</div>
                  <div className="text-[10px] text-[#282829]">{certificadoModal.capacitacion.entidadFacilitadora || nombreEmpresa}</div>
                </div>
                <div>
                  <div className="h-10 flex items-end justify-center pb-1">
                    <span className="font-serif italic text-sm text-[#282829]">Dirección de Gestión Humana</span>
                  </div>
                  <div className="border-t border-[#18235C] pt-1 font-bold text-[#18235C]">Gestión del Talento & SG-SST</div>
                  <div className="text-[10px] text-[#282829]">{nombreEmpresa}{nitEmpresa ? ` — ${nitEmpresa}` : ''}</div>
                </div>
              </div>

              <div className="flex justify-center gap-3 pt-4 print:hidden">
                <button
                  type="button"
                  onClick={() =>
                    exportarContenedorAPDF(
                      'area-impresion-constancia-capacitacion',
                      `Constancia_Capacitacion_${certificadoModal.capacitacion.codigo}_${certificadoModal.empleado.documento || certificadoModal.empleado.id}`
                    )
                  }
                  className="px-5 py-2.5 bg-[#00FF00] hover:bg-emerald-400 text-[#18235C] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  <span>Exportar a PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCertificadoModal(null)}
                  className="px-4 py-2.5 border border-[#8FA7D6] text-[#282829] rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ACTA OFICIAL */}
      {actaAsistenciaCap && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div
            id="area-impresion-acta-capacitacion"
            className="documento-imprimible bg-white rounded-2xl border border-[#8FA7D6] max-w-3xl w-full p-6 sm:p-8 shadow-2xl relative my-8 print:border-none print:shadow-none space-y-5"
          >
            <button
              type="button"
              onClick={() => setActaAsistenciaCap(null)}
              className="absolute top-4 right-4 text-[#282829] hover:text-[#18235C] p-1 print:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-[#8FA7D6] pb-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-[#282829] flex-wrap gap-2">
                <span className="font-bold text-[#18235C]">
                  {nombreEmpresa}{nitEmpresa ? ` • ${nitEmpresa}` : ''}
                </span>
                <span className="font-mono">Código: {actaAsistenciaCap.codigo}</span>
              </div>
              <h3 className="text-lg font-bold font-serif text-[#18235C]">
                ACTA OFICIAL DE ASISTENCIA Y EVALUACIÓN (SG-SST)
              </h3>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-[#8FA7D6]/60 text-xs">
              <div>
                <span className="text-[10px] uppercase font-bold block">Tema:</span>
                <span className="font-bold text-[#18235C]">{actaAsistenciaCap.titulo}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold block">Facilitador:</span>
                <span className="font-semibold text-[#18235C]">{actaAsistenciaCap.facilitador}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold block">Fecha / Duración:</span>
                <span>{actaAsistenciaCap.fechaProgramada} ({actaAsistenciaCap.duracionHoras}h)</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold block">Modalidad:</span>
                <span>{actaAsistenciaCap.modalidad}</span>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#8FA7D6] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#18235C] text-white text-[11px]">
                    <th className="p-2.5">#</th>
                    <th className="p-2.5">Colaborador</th>
                    <th className="p-2.5">Documento</th>
                    <th className="p-2.5">Cargo</th>
                    <th className="p-2.5 text-center">Asistencia</th>
                    <th className="p-2.5 text-center">Calificación</th>
                    <th className="p-2.5 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#8FA7D6]/40">
                  {actaAsistenciaCap.participantes.map((p, idx) => {
                    const emp = empleados.find(e => e.id === p.empleadoId);
                    const cargo = cargos.find(c => c.id === (p.cargoId || obtenerCargoIdEmpleado(emp)));
                    const aprobado = participanteEstaAprobado(p);
                    const nota = obtenerCalificacionParticipante(p);
                    const conExamen = requiereExamenCapacitacion(actaAsistenciaCap);
                    return (
                      <tr key={p.empleadoId}>
                        <td className="p-2.5 font-bold text-[#18235C]">{idx + 1}</td>
                        <td className="p-2.5 font-semibold text-[#18235C]">{emp?.nombre || p.empleadoId}</td>
                        <td className="p-2.5 font-mono">{emp?.documento || '—'}</td>
                        <td className="p-2.5">{cargo?.nombre || emp?.laboral?.cargoNombre || '—'}</td>
                        <td className="p-2.5 text-center">
                          {p.asistenciaConfirmada ? (
                            <span className="text-emerald-700 font-bold">✓ Confirmada</span>
                          ) : (
                            <span className="text-amber-700">Pendiente</span>
                          )}
                        </td>
                        <td className="p-2.5 text-center font-bold">
                          {conExamen && p.evaluacionPresentada && typeof nota === 'number' ? `${nota}%` : '—'}
                        </td>
                        <td className="p-2.5 text-right">
                          {!conExamen ? (
                            p.asistenciaConfirmada ? 'ACREDITADO' : 'PENDIENTE'
                          ) : aprobado ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">APROBADO</span>
                          ) : p.evaluacionPresentada ? (
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">NO APROBÓ</span>
                          ) : (
                            <span className="text-[10px] text-[#282829]/60">Sin evaluar</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button
                type="button"
                onClick={() => exportarContenedorAPDF('area-impresion-acta-capacitacion', `Acta_Capacitacion_${actaAsistenciaCap.codigo}`)}
                className="px-4 py-2 bg-[#00FF00] hover:bg-emerald-400 text-[#18235C] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Exportar a PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setActaAsistenciaCap(null)}
                className="px-4 py-2 border border-[#8FA7D6] text-[#282829] rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DEPURAR REGISTROS (Superadmin) */}
      {isSuperAdmin && modalDepurarOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18235C]/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-rose-300 max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-rose-900">
              ¿Restablecer asistencias y evaluaciones?
            </h3>
            <p className="text-xs text-[#282829] leading-relaxed">
              Esta acción limpiará la lista de participantes, asistencias y calificaciones de todas las capacitaciones en Firestore. Los cursos creados se conservarán.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-rose-100">
              <button
                type="button"
                onClick={() => setModalDepurarOpen(false)}
                disabled={depurando}
                className="px-3.5 py-2 text-xs font-bold border border-[#8FA7D6] rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleEjecutarDepuracionCapacitaciones}
                disabled={depurando}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                {depurando ? 'Restableciendo...' : 'Sí, Restablecer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GESTIÓN DE ASISTENCIAS Y CALIFICACIONES (Admin / SST) */}
      {gestionParticipantesCap && (
        <CapacitacionParticipantesModal
          capacitacion={gestionParticipantesCap}
          empleados={empleados}
          cargos={cargos}
          guardando={guardandoNube}
          onClose={() => setGestionParticipantesCapId(null)}
          onToggleAsistencia={handleToggleAsistenciaAdmin}
          onGuardarCalificacion={handleGuardarCalificacionAdmin}
          onAgregarParticipante={handleAgregarParticipanteAdmin}
          onRemoverParticipante={handleRemoverParticipanteAdmin}
          onSincronizarConvocados={handleSincronizarConvocadosAdmin}
        />
      )}

      {/* MODAL: EDITAR CAPACITACIÓN (Admin / SST) */}
      {capacitacionAEditar && (
        <CapacitacionEditarModal
          capacitacion={capacitacionAEditar}
          cargos={cargos}
          empleados={empleados}
          tiposCapacitacion={tiposCapacitacion}
          guardando={guardandoNube}
          errorGuardado={errorEditar}
          onClose={() => setCapacitacionAEditar(null)}
          onGuardar={handleGuardarEdicionCapacitacion}
          onAbrirConfigTipos={() => setModalConfigTiposOpen(true)}
        />
      )}

      {/* MODAL: ELIMINAR CAPACITACIÓN */}
      {capacitacionAEliminar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18235C]/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-rose-300 max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-rose-900">¿Eliminar capacitación?</h3>
            <p className="text-xs font-mono text-rose-700">
              {capacitacionAEliminar.codigo} — {capacitacionAEliminar.titulo}
            </p>
            <p className="text-xs text-[#282829]">
              Se eliminará permanentemente de Firestore junto con sus registros de asistencia y evaluación.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-rose-100">
              <button
                type="button"
                onClick={() => setCapacitacionAEliminar(null)}
                disabled={eliminandoCap}
                className="px-3.5 py-2 text-xs font-bold border border-[#8FA7D6] rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarEliminacion}
                disabled={eliminandoCap}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                {eliminandoCap ? 'Eliminando...' : 'Sí, Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIGURAR TIPOS (persistidos en Firestore) */}
      {modalConfigTiposOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18235C]/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-[#8FA7D6] max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-[#8FA7D6] pb-3">
              <div>
                <h3 className="text-base font-bold text-[#18235C] font-serif flex items-center gap-2">
                  <Tag className="w-4 h-4" />
                  Tipos de Capacitación
                </h3>
                <p className="text-xs text-[#282829]">Sincronizado en la nube para todo el equipo.</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalConfigTiposOpen(false);
                  setTipoEnEdicion(null);
                }}
                className="p-1 text-[#282829] hover:text-[#18235C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Nuevo tipo de capacitación..."
                value={nuevoTipoInput}
                onChange={e => setNuevoTipoInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAgregarTipo();
                  }
                }}
                className="flex-1 px-3 py-1.5 border border-[#8FA7D6] rounded-lg text-xs"
              />
              <button
                type="button"
                disabled={guardandoNube}
                onClick={handleAgregarTipo}
                className="px-3 py-1.5 bg-[#18235C] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5 text-[#00FF00]" />
                <span>Agregar</span>
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {tiposCapacitacion.map((tipo, idx) => (
                <div
                  key={tipo}
                  className="p-2.5 rounded-lg border border-[#8FA7D6]/60 bg-slate-50 flex items-center justify-between gap-2 text-xs"
                >
                  {tipoEnEdicion?.index === idx ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        type="text"
                        value={tipoEnEdicion.valor}
                        onChange={e => setTipoEnEdicion({ ...tipoEnEdicion, valor: e.target.value })}
                        className="flex-1 px-2 py-1 bg-white border border-[#18235C] rounded text-xs font-bold text-[#18235C]"
                      />
                      <button
                        type="button"
                        disabled={guardandoNube}
                        onClick={handleGuardarEdicionTipo}
                        className="px-2 py-1 bg-emerald-600 text-white rounded text-[11px] font-bold cursor-pointer"
                      >
                        Guardar
                      </button>
                      <button
                        type="button"
                        onClick={() => setTipoEnEdicion(null)}
                        className="px-2 py-1 bg-slate-200 rounded text-[11px] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="font-bold text-[#18235C]">{tipo}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setTipoEnEdicion({ index: idx, valor: tipo })}
                          className="p-1 text-[#18235C] hover:bg-slate-200 rounded cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={guardandoNube}
                          onClick={() => handleEliminarTipo(tipo)}
                          className="p-1 text-rose-600 hover:bg-rose-100 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-[#8FA7D6]/40 text-xs">
              <button
                type="button"
                disabled={guardandoNube}
                onClick={handleRestablecerTiposDefault}
                className="text-slate-600 hover:text-[#18235C] font-semibold underline cursor-pointer text-[11px]"
              >
                Restablecer Predeterminados
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalConfigTiposOpen(false);
                  setTipoEnEdicion(null);
                }}
                className="px-4 py-1.5 bg-[#18235C] text-white rounded-lg font-bold cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DETALLE INDICADORES DE CAPACITACIÓN */}
      {detalleIndicadorCap && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-[#8FA7D6] max-w-4xl w-full p-6 sm:p-8 shadow-2xl relative my-8 space-y-5">
            <button
              type="button"
              onClick={() => setDetalleIndicadorCap(null)}
              className="absolute top-4 right-4 text-[#282829] hover:text-[#18235C] p-1 print:hidden cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-[#8FA7D6] pb-4 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded font-mono font-bold bg-[#18235C] text-white text-xs">
                  {detalleIndicadorCap.codigo}
                </span>
                <span className="px-2.5 py-0.5 rounded text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
                  {detalleIndicadorCap.tipo}
                </span>
                <span className="text-xs text-[#282829]">
                  {detalleIndicadorCap.trimestre} ({detalleIndicadorCap.fechaProgramada})
                </span>
              </div>
              <h3 className="text-xl font-bold font-serif text-[#18235C]">{detalleIndicadorCap.titulo}</h3>
              <p className="text-xs text-[#282829]">{detalleIndicadorCap.objetivo}</p>
              <div className="text-xs text-[#282829] flex flex-wrap gap-3">
                <span><strong>Facilitador:</strong> {detalleIndicadorCap.facilitador} ({detalleIndicadorCap.entidadFacilitadora || nombreEmpresa})</span>
                <span><strong>Duración:</strong> {detalleIndicadorCap.duracionHoras}h</span>
                <span><strong>Modalidad:</strong> {detalleIndicadorCap.modalidad}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6] space-y-2">
                <div className="font-bold text-xs text-[#18235C]">Cobertura de Asistencia</div>
                <div className="text-3xl font-extrabold text-[#18235C]">{detalleIndicadorCap.pctCobertura}%</div>
                <div className="text-xs text-[#282829]">
                  {detalleIndicadorCap.asistentes} asistentes de {detalleIndicadorCap.convocados} convocados
                </div>
              </div>
              <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6] space-y-2">
                <div className="font-bold text-xs text-[#18235C]">Tasa de Aprobación</div>
                <div className="text-3xl font-extrabold text-[#18235C]">
                  {requiereExamenCapacitacion(detalleIndicadorCap) ? `${detalleIndicadorCap.pctAprobacion}%` : 'N/A'}
                </div>
                <div className="text-xs text-[#282829]">
                  {requiereExamenCapacitacion(detalleIndicadorCap)
                    ? `${detalleIndicadorCap.aprobados} aprobados de ${detalleIndicadorCap.evaluados} evaluados (Promedio: ${detalleIndicadorCap.calificacionPromedio}%)`
                    : 'Formación acreditada por asistencia.'}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#8FA7D6] rounded-xl max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#18235C] text-white text-[11px] sticky top-0">
                  <tr>
                    <th className="p-2.5">Colaborador</th>
                    <th className="p-2.5">Documento</th>
                    <th className="p-2.5 text-center">Asistencia</th>
                    <th className="p-2.5 text-center">Calificación</th>
                    <th className="p-2.5 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#8FA7D6]/40">
                  {detalleIndicadorCap.participantes.map(p => {
                    const emp = empleados.find(e => e.id === p.empleadoId);
                    const nota = obtenerCalificacionParticipante(p);
                    const aprobado = participanteEstaAprobado(p);
                    return (
                      <tr key={p.empleadoId}>
                        <td className="p-2 font-bold text-[#18235C]">{emp?.nombre || p.empleadoId}</td>
                        <td className="p-2 font-mono text-[11px]">{emp?.documento || '—'}</td>
                        <td className="p-2 text-center">{p.asistenciaConfirmada ? '✓ Asistió' : 'Pendiente'}</td>
                        <td className="p-2 text-center font-bold">
                          {p.evaluacionPresentada && typeof nota === 'number' ? `${nota}%` : '—'}
                        </td>
                        <td className="p-2 text-right">
                          {!requiereExamenCapacitacion(detalleIndicadorCap)
                            ? (p.asistenciaConfirmada ? 'Acreditado' : 'Pendiente')
                            : aprobado
                            ? 'Aprobado'
                            : p.evaluacionPresentada
                            ? 'Reprobado'
                            : 'Por evaluar'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-[#8FA7D6] print:hidden flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActaAsistenciaCap(detalleIndicadorCap)}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-[#18235C] font-bold text-xs rounded-lg border border-[#8FA7D6] cursor-pointer"
                >
                  Ver Acta Oficial
                </button>
                {esAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setGestionParticipantesCapId(detalleIndicadorCap.id);
                      setDetalleIndicadorCap(null);
                    }}
                    className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 font-bold text-xs rounded-lg border border-indigo-200 cursor-pointer"
                  >
                    Gestionar Asistencias
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-[#18235C] text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#00FF00]" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetalleIndicadorCap(null)}
                  className="px-4 py-2 border border-[#8FA7D6] text-[#282829] text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reporte Consolidado PAC (PDF) */}
      <ReporteConsolidadoCapacitacionesModal
        isOpen={modalReportePacOpen}
        onClose={() => setModalReportePacOpen(false)}
        capacitaciones={capacitaciones}
        empleados={empleados}
        cargos={cargos}
        empresa={empresaActiva}
      />
    </div>
  );
}
