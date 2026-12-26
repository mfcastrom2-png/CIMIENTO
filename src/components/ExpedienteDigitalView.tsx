import React, { useState } from 'react';
import {
  Empleado,
  Cargo,
  AreaOrganizacion,
  UsuarioSistema,
  Solicitud,
  EvaluacionDesempeno,
  DocumentoExpedienteEmpleado,
  EventoHistorialLaboral,
  ConfiguracionEmpresa,
  CentroTrabajo,
  ProcesoOrganizacion,
  NotificacionVinculacion
} from '../types';
import {
  ArrowLeft,
  User,
  MapPin,
  Briefcase,
  Layers,
  DollarSign,
  ShieldCheck,
  GraduationCap,
  History,
  HardHat,
  FileText,
  Printer,
  Edit,
  Power,
  Trash2,
  Key,
  ExternalLink,
  Download,
  Eye,
  Plus,
  AlertTriangle,
  Lock,
  Calendar,
  Building,
  Building2,
  CheckCircle2,
  Clock,
  Award,
  HardDrive,
  Database,
  PenTool,
  Bell,
  Shirt
} from 'lucide-react';
import { uid, initialEmpresa } from '../data/initialData';
import { useCompanySyncOptional } from '../context/SyncContext';
import { DriveLinkField } from './common/DriveLinkField';
import { formatDriveViewUrl, isGoogleDriveUrl } from '../utils/driveUtils';
import { BannerFlujoVinculacionExpediente } from './vinculacion/BannerFlujoVinculacionExpediente';
import { ModalDiligenciarHojaVida } from './vinculacion/ModalDiligenciarHojaVida';
import { ModalDefinirContratoVinculacion } from './vinculacion/ModalDefinirContratoVinculacion';
import { ModalFirmaContratoLaboral } from './vinculacion/ModalFirmaContratoLaboral';
import { ModalVerNotificacionesVinculacion } from './vinculacion/ModalVerNotificacionesVinculacion';
import {
  generarPdfContratoLaboralVectorial,
  construirDatosPdfContratoDesdeEmpleado
} from '../utils/contratoPdfGenerator';
import { descargarFichaLaboralPdfDesdeEmpleado } from '../utils/fichaLaboralPdfGenerator';
import { descargarFichaEmpleadoPdf } from '../utils/fichaEmpleadoPdfGenerator';
import { normalizarCodigoContratoLaboral } from '../services/vinculacionService';
import {
  obtenerFechaInicioLabores,
  construirCamposFechaInicioUnificada
} from '../utils/fechaLaboralUtils';
import { esPerfilSoloLectura, isModoSoloLecturaActivo } from '../utils/soloLecturaUtils';
import {
  normalizarTipoDocumentoExpediente,
  TALLAS_CAMISA_DOTACION,
  TALLAS_PANTALON_DOTACION,
  TALLAS_CALZADO_DOTACION
} from '../data/colombiaData';
import {
  ESTADOS_DOCUMENTO_EXPEDIENTE,
  ModalidadContratoDocumento,
  actualizarDocumentoEnExpediente,
  construirOpcionesTipoDocumentoExpediente,
  esContratoDigitalDocumento,
  esContratoEscaneadoDocumento,
  esEnlaceNubeReal as esEnlaceNubeRealUtil,
  esTipoContratoLaboral,
  existeContratoDigitalEnExpediente,
  obtenerEstadoDocumentoBadgeClass,
  obtenerEtiquetaTipoDocumento,
  obtenerModalidadContratoDocumento,
  puedeAdministrarDocumentosExpediente,
  validarDocumentoContratoAntesDeGuardar
} from '../utils/documentosExpedienteUtils';

interface ExpedienteDigitalViewProps {
  empleado: Empleado;
  cargos: Cargo[];
  empresa?: ConfiguracionEmpresa;
  centrosTrabajo?: CentroTrabajo[];
  areas?: AreaOrganizacion[];
  procesos?: ProcesoOrganizacion[];
  empleados?: Empleado[];
  currentUser?: UsuarioSistema | null;
  solicitudes?: Solicitud[];
  evaluaciones?: EvaluacionDesempeno[];
  onVolver?: () => void;
  onEditar?: (emp: Empleado) => void;
  onGestionarEstado?: (emp: Empleado) => void;
  onEliminar?: (emp: Empleado) => void;
  onActualizarEmpleado?: (emp: Empleado) => Promise<void> | void;
  onVincularUsuario?: (emp: Empleado) => void;
  usuarioVinculado?: UsuarioSistema | null;
  initialTab?: string;
  esEmpleado?: boolean;
  isSuperAdmin?: boolean;
}

export const ExpedienteDigitalView: React.FC<ExpedienteDigitalViewProps> = ({
  empleado,
  cargos,
  empresa,
  centrosTrabajo,
  areas = [],
  procesos = [],
  empleados = [],
  currentUser,
  solicitudes = [],
  evaluaciones = [],
  onVolver,
  onEditar,
  onGestionarEstado,
  onEliminar,
  onActualizarEmpleado,
  onVincularUsuario,
  usuarioVinculado,
  initialTab = 'general',
  esEmpleado = false,
  isSuperAdmin = false
}) => {
  const esColaborador = esEmpleado || currentUser?.rol === 'empleado';
  const esSoloLectura = esPerfilSoloLectura(currentUser) || isModoSoloLecturaActivo();
  const esAdmin = puedeAdministrarDocumentosExpediente(currentUser, isSuperAdmin, esSoloLectura);
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [docModalPreview, setDocModalPreview] = useState<DocumentoExpedienteEmpleado | null>(null);
  const [modalSubirDoc, setModalSubirDoc] = useState(false);
  const [docAEliminar, setDocAEliminar] = useState<DocumentoExpedienteEmpleado | null>(null);
  const [motivoEliminarDoc, setMotivoEliminarDoc] = useState('Cargado erróneamente al expediente');
  const [eliminandoDoc, setEliminandoDoc] = useState(false);
  const [docAEditar, setDocAEditar] = useState<DocumentoExpedienteEmpleado | null>(null);
  const [editDocTipo, setEditDocTipo] = useState<string>('Documento de Identidad');
  const [editDocNombre, setEditDocNombre] = useState('');
  const [editDocUrlDrive, setEditDocUrlDrive] = useState('');
  const [editDocEstado, setEditDocEstado] = useState<DocumentoExpedienteEmpleado['estado']>('Vigente');
  const [editDocFechaExpedicion, setEditDocFechaExpedicion] = useState('');
  const [editDocFechaVencimiento, setEditDocFechaVencimiento] = useState('');
  const [editDocObs, setEditDocObs] = useState('');
  const [editDocModalidadContrato, setEditDocModalidadContrato] = useState<ModalidadContratoDocumento | ''>('');
  const [motivoEditarDoc, setMotivoEditarDoc] = useState('Actualización de datos del soporte documental');
  const [guardandoEdicionDoc, setGuardandoEdicionDoc] = useState(false);
  const [errorEdicionDoc, setErrorEdicionDoc] = useState<string | null>(null);
  const [mensajeExitoDoc, setMensajeExitoDoc] = useState<string | null>(null);
  const [nuevoDocTipo, setNuevoDocTipo] = useState<any>('Documento de Identidad');
  const [nuevoDocModalidadContrato, setNuevoDocModalidadContrato] = useState<ModalidadContratoDocumento | ''>('');
  const [nuevoDocNombre, setNuevoDocNombre] = useState('');
  const [nuevoDocUrlDrive, setNuevoDocUrlDrive] = useState('');
  const [nuevoDocObs, setNuevoDocObs] = useState('');
  const [errorSubirDoc, setErrorSubirDoc] = useState<string | null>(null);
  const [generandoFichaEmpleadoPdf, setGenerandoFichaEmpleadoPdf] = useState(false);

  // Respaldo dinámico desde SyncContext para garantizar sincronización total de estructura
  const companySync = useCompanySyncOptional();
  const cargosEfectivos = (cargos && cargos.length > 0) ? cargos : (companySync?.cargos || []);
  const areasEfectivas = (areas && areas.length > 0) ? areas : (companySync?.areas || []);
  const procesosEfectivos = (procesos && procesos.length > 0) ? procesos : (companySync?.procesos || []);
  const empleadosEfectivos = (empleados && empleados.length > 0) ? empleados : (companySync?.empleados || []);

  // Modales del Flujo de Vinculación y Contratación Laboral
  const [modalDiligenciarHv, setModalDiligenciarHv] = useState(false);
  const [modalDefinirContrato, setModalDefinirContrato] = useState(false);
  const [modalFirmaContrato, setModalFirmaContrato] = useState(false);
  const [modalNotificacionesVinculacion, setModalNotificacionesVinculacion] = useState(false);

  // Registro de Fecha de Afiliación a Seguridad Social (Módulo de Afiliación)
  const [fechaAfiliacionInput, setFechaAfiliacionInput] = useState<string>(
    empleado.seguridadSocial?.fechaAfiliacion || obtenerFechaInicioLabores(empleado, new Date().toISOString().slice(0, 10))
  );
  const [guardandoAfiliacion, setGuardandoAfiliacion] = useState(false);
  const [mensajeAfiliacion, setMensajeAfiliacion] = useState<string | null>(null);

  // Edición de Tallas y Dotación (Art. 230 CST)
  const puedeEditarDotacion =
    !esSoloLectura &&
    Boolean(onActualizarEmpleado) &&
    (esAdmin || currentUser?.rol === 'responsable_sst' || esColaborador);
  const [modalEditarDotacion, setModalEditarDotacion] = useState(false);
  const [editTallaCamisa, setEditTallaCamisa] = useState('');
  const [editTallaPantalon, setEditTallaPantalon] = useState('');
  const [editTallaCalzado, setEditTallaCalzado] = useState('');
  const [editObsDotacion, setEditObsDotacion] = useState('');
  const [guardandoDotacion, setGuardandoDotacion] = useState(false);
  const [errorDotacion, setErrorDotacion] = useState<string | null>(null);
  const [mensajeDotacion, setMensajeDotacion] = useState<string | null>(null);

  const tallasActualesEmpleado = {
    camisa: empleado.tallasDotacion?.camisa || empleado.dotacion?.camisa || empleado.sst?.tallas?.camisa || 'M',
    pantalon: empleado.tallasDotacion?.pantalon || empleado.dotacion?.pantalon || empleado.sst?.tallas?.pantalon || '32',
    calzado: empleado.tallasDotacion?.calzado || empleado.dotacion?.calzado || empleado.sst?.tallas?.calzado || '40',
    observaciones:
      empleado.tallasDotacion?.observaciones ||
      empleado.dotacion?.observaciones ||
      empleado.sst?.tallas?.observaciones ||
      ''
  };

  const abrirModalEditarDotacion = () => {
    setEditTallaCamisa(tallasActualesEmpleado.camisa);
    setEditTallaPantalon(tallasActualesEmpleado.pantalon);
    setEditTallaCalzado(tallasActualesEmpleado.calzado);
    setEditObsDotacion(tallasActualesEmpleado.observaciones);
    setErrorDotacion(null);
    setModalEditarDotacion(true);
  };

  const handleGuardarDotacion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeEditarDotacion || !onActualizarEmpleado) return;
    const camisa = editTallaCamisa.trim();
    const pantalon = editTallaPantalon.trim();
    const calzado = editTallaCalzado.trim();
    const observaciones = editObsDotacion.trim();

    if (!camisa || !pantalon || !calzado) {
      setErrorDotacion('Debes seleccionar talla de camisa, pantalón y calzado.');
      return;
    }

    setGuardandoDotacion(true);
    setErrorDotacion(null);
    try {
      const nuevasTallas = {
        camisa,
        pantalon,
        calzado,
        ...(observaciones ? { observaciones } : {})
      };
      const resumenAnterior = `Camisa: ${tallasActualesEmpleado.camisa} · Pantalón: ${tallasActualesEmpleado.pantalon} · Calzado: ${tallasActualesEmpleado.calzado}${tallasActualesEmpleado.observaciones ? ` · Obs: ${tallasActualesEmpleado.observaciones}` : ''}`;
      const resumenNuevo = `Camisa: ${camisa} · Pantalón: ${pantalon} · Calzado: ${calzado}${observaciones ? ` · Obs: ${observaciones}` : ''}`;

      const empleadoActualizado: Empleado = {
        ...empleado,
        tallasDotacion: nuevasTallas,
        dotacion: nuevasTallas,
        sst: {
          ...(empleado.sst || {}),
          tallas: nuevasTallas
        },
        historialLaboral: [
          {
            id: uid(),
            fechaHora: new Date().toISOString(),
            usuario: currentUser?.nombre || (esColaborador ? empleado.nombre : 'Gestión Humana'),
            accion: 'CAMBIO_DATOS',
            titulo: 'Actualización de Tallas y Dotación / EPP',
            motivo: 'Actualización de tallas de dotación laboral y calzado de seguridad desde el Expediente Digital.',
            valorAnterior: resumenAnterior,
            valorNuevo: resumenNuevo
          },
          ...(empleado.historialLaboral || [])
        ]
      };

      await onActualizarEmpleado(empleadoActualizado);
      setModalEditarDotacion(false);
      setMensajeDotacion('Tallas y dotación actualizadas correctamente.');
      setTimeout(() => setMensajeDotacion(null), 4000);
    } catch (err: any) {
      console.error('Error al actualizar tallas y dotación:', err);
      setErrorDotacion(err?.message || 'No se pudieron guardar los cambios. Intenta nuevamente.');
    } finally {
      setGuardandoDotacion(false);
    }
  };

  const handleGuardarFechaAfiliacion = async () => {
    if (esSoloLectura || !onActualizarEmpleado || !fechaAfiliacionInput) return;
    setGuardandoAfiliacion(true);
    try {
      const fechaHoy = new Date().toISOString();
      const empleadoActualizado: Empleado = {
        ...empleado,
        seguridadSocial: {
          ...(empleado.seguridadSocial || {}),
          eps: empleado.seguridadSocial?.eps || 'SURA EPS',
          fondoPensiones: empleado.seguridadSocial?.fondoPensiones || 'Protección',
          fondoCesantias: empleado.seguridadSocial?.fondoCesantias || 'Porvenir',
          arl: empleado.seguridadSocial?.arl || 'Positiva Compañía de Seguros S.A.',
          cajaCompensacion: empleado.seguridadSocial?.cajaCompensacion || 'Compensar',
          fechaAfiliacion: fechaAfiliacionInput,
          estadoAfiliacion: 'Activa'
        },
        historialLaboral: [
          {
            id: uid(),
            fechaHora: fechaHoy,
            usuario: currentUser?.nombre || 'Gestión Humana',
            accion: 'CAMBIO_DATOS',
            titulo: 'Fecha de Afiliación a Seguridad Social Registrada',
            motivo: 'Formalización de fecha de afiliación con las entidades seleccionadas por el trabajador en su hoja de vida digital.',
            valorNuevo: `Fecha Afiliación: ${fechaAfiliacionInput} · Estado: Activa`
          },
          ...(empleado.historialLaboral || [])
        ]
      };
      await onActualizarEmpleado(empleadoActualizado);
      setMensajeAfiliacion('Fecha de afiliación guardada exitosamente.');
      setTimeout(() => setMensajeAfiliacion(null), 4000);
    } catch (err: any) {
      console.error('Error al guardar fecha de afiliación:', err);
    } finally {
      setGuardandoAfiliacion(false);
    }
  };

  // Eliminación de Documento Erróneo por parte del Administrador
  const handleConfirmarEliminarDoc = async () => {
    if (!esAdmin || !docAEliminar) return;
    setEliminandoDoc(true);
    try {
      const docsActualizados = (empleado.documentos || []).filter(d => {
        if (docAEliminar.id && d.id) {
          return d.id !== docAEliminar.id;
        }
        return !(d.nombreArchivo === docAEliminar.nombreArchivo && d.fechaCarga === docAEliminar.fechaCarga);
      });

      const fechaHoy = new Date().toISOString();
      const tipoDocNormalizado = normalizarTipoDocumentoExpediente(docAEliminar.tipoDocumento);
      const nuevoEventoHistorial: EventoHistorialLaboral = {
        id: uid(),
        fechaHora: fechaHoy,
        usuario: currentUser?.nombre || 'Administrador GH',
        accion: 'CAMBIO_DATOS',
        titulo: 'Eliminación de Documento Erróneo del Repositorio',
        motivo: motivoEliminarDoc.trim() || `Documento "${docAEliminar.nombreArchivo}" (${tipoDocNormalizado}) eliminado por carga errónea.`,
        valorAnterior: `${tipoDocNormalizado}: ${docAEliminar.nombreArchivo}`,
        valorNuevo: 'Documento retirado del expediente digital'
      };

      const empleadoActualizado: Empleado = {
        ...empleado,
        documentos: docsActualizados,
        historialLaboral: [nuevoEventoHistorial, ...(empleado.historialLaboral || [])]
      };

      if (onActualizarEmpleado) {
        await onActualizarEmpleado(empleadoActualizado);
      }

      setMensajeExitoDoc(`El documento "${docAEliminar.nombreArchivo}" fue eliminado exitosamente del repositorio.`);
      setTimeout(() => setMensajeExitoDoc(null), 5000);
      setDocAEliminar(null);
      setMotivoEliminarDoc('Cargado erróneamente al expediente');
    } catch (err) {
      console.error('Error al eliminar documento del expediente:', err);
    } finally {
      setEliminandoDoc(false);
    }
  };

  // Finalizar Vinculación y Activar Colaborador
  const handleFinalizarVinculacion = async () => {
    if (esSoloLectura) return;
    const fechaHoy = new Date().toISOString();
    const fechaCorta = fechaHoy.slice(0, 10);
    const fechaInicioUnificada = obtenerFechaInicioLabores(empleado, fechaCorta);
    const fechasUnificadas = construirCamposFechaInicioUnificada(fechaInicioUnificada, empleado);
    const nombreOrg = empresa?.razonSocial || empresa?.nombreComercial || 'B GROUP INGENIERIA S.A.S.';

    const notifBienvenida: NotificacionVinculacion = {
      id: uid(),
      fecha: fechaHoy,
      destinatario: 'candidato',
      destinatarioNombre: empleado.nombre,
      destinatarioEmail: empleado.email,
      destinatarioTelefono: empleado.telefono,
      tipo: 'bienvenida_activa',
      asunto: `¡Bienvenido(a) a ${nombreOrg}! — Vinculación Laboral Formalizada`,
      mensaje: `Apreciado(a) ${empleado.nombre},\n\nNos complace informarle que su proceso de vinculación laboral ha concluido exitosamente y su expediente digital ha quedado en estado ACTIVO en ${nombreOrg}.\n\n• Cargo: ${empleado.laboral?.cargoNombre || 'Colaborador'}\n• Área: ${empleado.laboral?.areaNombre || 'Área Asignada'}\n• Fecha de Inicio de Labores: ${fechaInicioUnificada}\n• Salario Básico: $${(empleado.salarioBase || 0).toLocaleString('es-CO')} COP\n\n¡Le deseamos los mayores éxitos en sus labores profesionales!`,
      leido: false,
      canal: 'Correo'
    };

    const vinculacionActualizada = {
      ...(empleado.vinculacion || {
        fechaRegistroCandidato: fechaHoy,
        notificaciones: []
      }),
      ...(fechasUnificadas.contratoDigital ? { contratoDigital: fechasUnificadas.contratoDigital } : {}),
      etapaActual: 'vinculado_activo' as const,
      fechaVinculacionFinalizada: fechaHoy,
      notificaciones: [notifBienvenida, ...(empleado.vinculacion?.notificaciones || [])]
    };

    const empleadoActualizado: Empleado = {
      ...empleado,
      activo: true,
      estadoLaboral: 'Activo',
      contrato: {
        ...(empleado.contrato || {
          tipo: empleado.laboral?.tipoContrato || 'Contrato a Término Indefinido',
          fin: empleado.laboral?.fechaTerminacionContrato || '',
          salario: String(empleado.salarioBase || 0)
        }),
        inicio: fechasUnificadas.contratoInicio
      },
      laboral: {
        ...(empleado.laboral || {
          codigoInterno: empleado.documento,
          tipoContrato: 'Contrato a Término Indefinido',
          jornadaLaboral: 'Tiempo completo',
          modalidadTrabajo: 'Presencial',
          lugarTrabajo: 'Bogotá D.C.',
          cargoId: empleado.cargoId,
          areaId: empleado.areaId || ''
        }),
        ...fechasUnificadas.laboralFechas,
        estado: 'Activo'
      },
      vinculacion: vinculacionActualizada,
      historialLaboral: [
        {
          id: uid(),
          fechaHora: fechaHoy,
          usuario: currentUser?.nombre || 'Administrador GH',
          accion: 'REINTEGRO',
          titulo: 'Vinculación Laboral Formalizada (Pase a Estado Activo)',
          motivo: 'Culminación de todas las etapas del flujo de contratación (Pre-selección → Hoja de Vida → Condiciones y Contrato → Firma Digital Ley 527/1999 → Formalización de Expediente).',
          valorNuevo: 'Estado: ACTIVO en funciones de nómina y SG-SST'
        },
        ...(empleado.historialLaboral || [])
      ]
    };

    if (onActualizarEmpleado) {
      await onActualizarEmpleado(empleadoActualizado);
    }
  };

  const cargoNombre = cargosEfectivos.find(c => c.id === empleado.cargoId)?.nombre || empleado.laboral?.cargoNombre || 'Cargo no definido';
  const areaNombre = areasEfectivas.find(a => a.id === empleado.areaId)?.nombre || empleado.laboral?.areaNombre || 'Operaciones';

  const esEnlaceNubeReal = esEnlaceNubeRealUtil;

  const handleDescargarContratoPdfDirecto = async (firmaOverride?: string | null) => {
    const empresaActiva = empresa || companySync?.empresa;
    const codContrato = normalizarCodigoContratoLaboral(empleado.vinculacion?.contratoDigital?.codigoContrato);
    const firmaEfectiva =
      empleado.vinculacion?.contratoDigital?.firmaCandidatoUrl ||
      (firmaOverride && firmaOverride.startsWith('data:image/') ? firmaOverride : null);

    const datosContrato = construirDatosPdfContratoDesdeEmpleado(empleado, empresaActiva, {
      cargoNombreOverride: cargoNombre !== 'Cargo no definido' ? cargoNombre : undefined,
      areaNombreOverride: areaNombre,
      firmaCapturadaUrlOverride: firmaEfectiva
    });

    const estadoDoc = firmaEfectiva ? 'Firmado' : 'Borrador_Previo_Firma';
    const nombreArchivo = `Contrato_Termino_Fijo_${codContrato}_${datosContrato.empleadoDocumento}_${estadoDoc}.pdf`;
    await generarPdfContratoLaboralVectorial(datosContrato, nombreArchivo);
  };

  const handleDescargarFichaLaboralPdf = async () => {
    const empresaActiva = empresa || companySync?.empresa;
    await descargarFichaLaboralPdfDesdeEmpleado(empleado, empresaActiva);
  };

  const handleDescargarFichaEmpleadoPdf = async () => {
    if (generandoFichaEmpleadoPdf) return;
    setGenerandoFichaEmpleadoPdf(true);
    try {
      const empresaActiva = empresa || companySync?.empresa;
      await descargarFichaEmpleadoPdf(empleado, empresaActiva, {
        cargos: cargosEfectivos,
        areas: areasEfectivas,
        procesos: procesosEfectivos,
        centrosTrabajo: centrosTrabajo || empresaActiva?.centrosTrabajo,
        empleados: empleadosEfectivos,
        incluirSSTConfidencial: puedeVerSSTConfidencial,
        incluirCompensacion: esAdmin || esColaborador || esSoloLectura
      });
    } finally {
      setGenerandoFichaEmpleadoPdf(false);
    }
  };

  const handleDescargarDocumento = async (
    docOrNombre: DocumentoExpedienteEmpleado | string,
    tipoArg: string = 'Documento'
  ) => {
    const docObj = typeof docOrNombre === 'string' ? null : docOrNombre;
    const nombreArchivo: string = typeof docOrNombre === 'string' ? docOrNombre : docOrNombre.nombreArchivo;
    const tipo: string = normalizarTipoDocumentoExpediente(
      typeof docOrNombre === 'string' ? tipoArg : docOrNombre.tipoDocumento
    );

    // Solo generar el PDF vectorial legal del sistema cuando corresponda a un Contrato Laboral Digital.
    // Si es un Contrato Escaneado o posee un enlace real de Drive/nube, SIEMPRE abrir el enlace cargado.
    const esContratoEscaneado = docObj ? esContratoEscaneadoDocumento(docObj) : false;
    const tieneEnlaceReal = esEnlaceNubeReal(docObj?.urlArchivo);
    const esContratoDigital = docObj
      ? esContratoDigitalDocumento(docObj)
      : esTipoContratoLaboral(tipo);

    if (!esContratoEscaneado && !tieneEnlaceReal && (esContratoDigital || nombreArchivo.toLowerCase().includes('contrato'))) {
      await handleDescargarContratoPdfDirecto(docObj?.urlArchivo);
      return;
    }

    // Si es un documento externo en Google Drive / URL web válida, abrir en pestaña nueva
    if (docObj?.urlArchivo && esEnlaceNubeReal(docObj.urlArchivo)) {
      const a = document.createElement('a');
      a.href = formatDriveViewUrl(docObj.urlArchivo);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    // Para constancias simples sin archivo PDF adjunto, generar constancia en texto (.txt) sin extensión engañosa .pdf
    const nombreOrg = empresa?.razonSocial || empresa?.nombreComercial || 'EMPRESA';
    const nitOrg = empresa?.nit ? `NIT: ${empresa.nit}${empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}` : '';
    const dirOrg = (empresa as any)?.direccion || empresa?.contacto?.direccion ? `Dirección: ${(empresa as any)?.direccion || empresa?.contacto?.direccion}` : '';
    const encabezadoOrg = [nombreOrg, nitOrg, dirOrg].filter(Boolean).join('\n');
    const contenido = `EXPEDIENTE DIGITAL DE TALENTO HUMANO\n${encabezadoOrg}\n---------------------------------------\nColaborador: ${empleado.nombre}\nDocumento: ${empleado.documento}\nTipo de Archivo: ${tipo}\nNombre del Documento: ${nombreArchivo}\nFecha de Emisión: ${new Date().toLocaleDateString('es-CO')}\nEstado: Documento Válido y Certificado en Plataforma`;
    const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const baseName = nombreArchivo.replace(/\.pdf$/i, '');
    link.download = baseName.endsWith('.txt') ? baseName : `Constancia_${baseName}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Verificar si rol es restringido de ver datos médicos confidenciales (solo admin_gh, responsable_sst y superadmin tienen acceso completo)
  const puedeVerSSTConfidencial =
    currentUser?.rol === 'superadmin' ||
    currentUser?.rol === 'admin_gh' ||
    currentUser?.rol === 'responsable_sst' ||
    currentUser?.rol === 'asesor_externo';
  const esRolNomina = !puedeVerSSTConfidencial;

  const estadoBadge = () => {
    const st = empleado.laboral?.estado || (empleado.activo ? 'Activo' : 'Inactivo');
    const colorMap: Record<string, string> = {
      Activo: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      Preingreso: 'bg-blue-50 text-blue-800 border-blue-300',
      Vacaciones: 'bg-indigo-50 text-indigo-800 border-indigo-300',
      Licencia: 'bg-purple-50 text-purple-800 border-purple-300',
      Suspensión: 'bg-amber-50 text-amber-800 border-amber-300',
      Inactivo: 'bg-yellow-50 text-yellow-800 border-yellow-300',
      Retirado: 'bg-rose-50 text-rose-800 border-rose-300'
    };
    return (
      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${colorMap[st] || 'bg-slate-100 text-slate-800 border-slate-300'}`}>
        <span className="w-2 h-2 rounded-full bg-current" />
        {st}
      </span>
    );
  };

  const handleSubirDocumento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esAdmin) return;
    setErrorSubirDoc(null);

    if (!nuevoDocNombre.trim()) {
      setErrorSubirDoc('El nombre del archivo o referencia es obligatorio.');
      return;
    }

    const esContrato = esTipoContratoLaboral(nuevoDocTipo);
    const validacion = validarDocumentoContratoAntesDeGuardar({
      tipoDocumento: nuevoDocTipo,
      modalidadContrato: esContrato ? nuevoDocModalidadContrato : undefined,
      urlArchivo: nuevoDocUrlDrive,
      documentosExistentes: empleado.documentos || []
    });

    if (!validacion.valido) {
      setErrorSubirDoc(validacion.error || 'Debe seleccionar la modalidad del contrato antes de guardar.');
      return;
    }

    const urlFinal = esContrato && nuevoDocModalidadContrato === 'digital'
      ? '#'
      : nuevoDocUrlDrive.trim() || '#';

    const nuevo: DocumentoExpedienteEmpleado = {
      id: uid(),
      tipoDocumento: esContrato ? 'Contrato Laboral' : normalizarTipoDocumentoExpediente(nuevoDocTipo),
      nombreArchivo: nuevoDocNombre.trim(),
      fechaCarga: new Date().toISOString().slice(0, 10),
      usuarioCarga: currentUser?.nombre || 'Administrador GH',
      urlArchivo: urlFinal,
      estado: 'Vigente',
      observaciones: nuevoDocObs.trim() || undefined,
      ...(esContrato && (nuevoDocModalidadContrato === 'digital' || nuevoDocModalidadContrato === 'escaneado')
        ? { modalidadContrato: nuevoDocModalidadContrato }
        : {})
    };

    const docsActualizados = [nuevo, ...(empleado.documentos || [])];
    const empleadoActualizado: Empleado = {
      ...empleado,
      documentos: docsActualizados
    };

    if (onActualizarEmpleado) {
      await onActualizarEmpleado(empleadoActualizado);
    }
    setMensajeExitoDoc(`El documento "${nuevo.nombreArchivo}" (${obtenerEtiquetaTipoDocumento(nuevo)}) fue adjuntado exitosamente.`);
    setTimeout(() => setMensajeExitoDoc(null), 5000);
    setNuevoDocNombre('');
    setNuevoDocUrlDrive('');
    setNuevoDocObs('');
    setNuevoDocModalidadContrato('');
    setErrorSubirDoc(null);
    setModalSubirDoc(false);
  };

  const abrirModalEditarDoc = (doc: DocumentoExpedienteEmpleado) => {
    if (!esAdmin) return;
    const esContrato = esTipoContratoLaboral(doc.tipoDocumento);
    setDocAEditar(doc);
    setEditDocTipo(esContrato ? 'Contrato Laboral' : (normalizarTipoDocumentoExpediente(doc.tipoDocumento) || 'Otro Documento'));
    setEditDocModalidadContrato(obtenerModalidadContratoDocumento(doc) || '');
    setEditDocNombre(doc.nombreArchivo || '');
    setEditDocUrlDrive(doc.urlArchivo && doc.urlArchivo !== '#' ? doc.urlArchivo : '');
    setEditDocEstado(doc.estado || 'Vigente');
    setEditDocFechaExpedicion(doc.fechaExpedicion || '');
    setEditDocFechaVencimiento(doc.fechaVencimiento || '');
    setEditDocObs(doc.observaciones || '');
    setMotivoEditarDoc('Actualización de datos del soporte documental');
    setErrorEdicionDoc(null);
  };

  const handleGuardarEdicionDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!esAdmin || !docAEditar) return;
    setErrorEdicionDoc(null);
    setGuardandoEdicionDoc(true);
    try {
      const { empleadoActualizado, documentoActualizado } = actualizarDocumentoEnExpediente({
        empleado,
        documentoOriginal: docAEditar,
        datos: {
          tipoDocumento: editDocTipo,
          modalidadContrato: esTipoContratoLaboral(editDocTipo) ? editDocModalidadContrato : undefined,
          nombreArchivo: editDocNombre,
          urlArchivo: editDocUrlDrive,
          estado: editDocEstado,
          fechaExpedicion: editDocFechaExpedicion,
          fechaVencimiento: editDocFechaVencimiento,
          observaciones: editDocObs,
          motivo: motivoEditarDoc
        },
        esAdmin,
        usuarioNombre: currentUser?.nombre || 'Administrador GH',
        eventId: uid()
      });

      if (onActualizarEmpleado) {
        await onActualizarEmpleado(empleadoActualizado);
      }

      setMensajeExitoDoc(`El documento "${documentoActualizado.nombreArchivo}" fue modificado exitosamente.`);
      setTimeout(() => setMensajeExitoDoc(null), 5000);
      setDocAEditar(null);
      setErrorEdicionDoc(null);
    } catch (err: any) {
      console.error('Error al modificar documento del expediente:', err);
      setErrorEdicionDoc(err?.message || 'No fue posible guardar los cambios del documento.');
    } finally {
      setGuardandoEdicionDoc(false);
    }
  };

  const tabs = [
    { id: 'general', label: '1. Identificación', icon: User },
    { id: 'contacto', label: '2. Contacto & Residencia', icon: MapPin },
    { id: 'laboral', label: '3. Vinculación Laboral & Contrato', icon: Briefcase },
    { id: 'estructura', label: '4. Cargo & Estructura Orgánica', icon: Layers },
    { id: 'compensacion', label: '5. Compensación & Pagos', icon: DollarSign },
    { id: 'seguridadSocial', label: '6. Seguridad Social Integral', icon: ShieldCheck },
    { id: 'saldosIniciales', label: '7. Saldos Iniciales / Empalme', icon: Database },
    { id: 'academica', label: '8. Formación Académica', icon: GraduationCap },
    { id: 'experiencia', label: '9. Experiencia Laboral', icon: History },
    { id: 'sst', label: '10. Información SST (SG-SST)', icon: HardHat },
    { id: 'documentos', label: `11. Documentos (${(empleado.documentos || []).length})`, icon: FileText },
    { id: 'historial', label: `12. Bitácora Laboral (${(empleado.historialLaboral || []).length})`, icon: Clock },
    { id: 'solicitudes', label: `13. Solicitudes (${solicitudes.length})`, icon: Calendar }
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header del Expediente */}
      <div className="bg-white rounded-xl border border-[#8FA7D6] p-5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            {onVolver && !esColaborador && (
              <button
                onClick={onVolver}
                className="p-2.5 rounded-lg border border-[#8FA7D6] bg-[#F8FAFC] hover:bg-white text-[#18235C] transition-colors cursor-pointer"
                title="Volver a la Gestión de Empleados"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}

            <div className="flex items-center gap-3.5">
              {empleado.persona?.fotoUrl ? (
                <img
                  src={empleado.persona.fotoUrl}
                  alt={empleado.nombre}
                  className="w-16 h-16 rounded-full object-cover border-2 border-[#18235C] shadow-xs"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-[#18235C] text-[#8FA7D6] font-bold text-xl flex items-center justify-center border-2 border-[#8FA7D6]/40 shadow-xs">
                  {empleado.nombre.split(' ').map(n => n[0]).slice(0, 2).join('')}
                </div>
              )}

              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-2xl font-extrabold text-[#18235C] tracking-tight">
                    {empleado.nombre}
                  </h1>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-[#18235C] border border-[#8FA7D6]/40" title="Código de Empleado (Documento de Identidad)">
                    Cód: {empleado.codigo || empleado.documento || empleado.codigoInterno || 'S/C'}
                  </span>
                  {estadoBadge()}
                  {esColaborador && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#18235C] text-[#00FF00] border border-[#00FF00]/40">
                      Mi Expediente Digital
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#282829] mt-0.5">
                  <span className="font-semibold text-[#18235C]">{cargoNombre}</span> · Área: <span className="font-semibold">{areaNombre}</span> · Documento: <span className="font-mono font-semibold">{empleado.persona?.tipoDocumento || empleado.tipoDocumento || 'CC'} {empleado.documento}</span>
                </p>
              </div>
            </div>
          </div>

          {/* Acciones principales */}
          <div className="flex items-center gap-2 flex-wrap">
            {!esColaborador && !esSoloLectura && onEditar && (
              <button
                onClick={() => onEditar(empleado)}
                className="px-3.5 py-1.5 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <Edit className="w-3.5 h-3.5 text-[#8FA7D6]" />
                <span>Editar Expediente</span>
              </button>
            )}

            {!esColaborador && !esSoloLectura && onGestionarEstado && (
              <button
                onClick={() => onGestionarEstado(empleado)}
                className="px-3 py-1.5 rounded-lg border border-[#8FA7D6] bg-white hover:bg-slate-50 text-[#18235C] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
              >
                <Power className="w-3.5 h-3.5 text-amber-600" />
                <span>Gestionar Estado</span>
              </button>
            )}

            {!esColaborador && !esSoloLectura && isSuperAdmin && onEliminar && (
              <button
                type="button"
                onClick={() => onEliminar(empleado)}
                className="px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                title="Eliminar Expediente Definitivamente"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDescargarFichaEmpleadoPdf}
              disabled={generandoFichaEmpleadoPdf}
              className="px-3 py-1.5 rounded-lg bg-[#18235C] hover:bg-[#101740] disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              title="Descargar Ficha Completa de Empleado en PDF imprimible"
            >
              <Printer className="w-4 h-4 text-[#8FA7D6]" />
              <span>{generandoFichaEmpleadoPdf ? 'Generando PDF...' : 'Ficha Empleado (PDF)'}</span>
            </button>

            <button
              type="button"
              onClick={handleDescargarFichaLaboralPdf}
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-[#18235C] text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
              title="Descargar Ficha Laboral (Pre-ingreso / Hoja de Vida Digital) en PDF"
            >
              <Download className="w-4 h-4 text-[#18235C]" />
              <span>Ficha Laboral (PDF)</span>
            </button>

            <button
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg border border-[#8FA7D6] bg-white hover:bg-slate-50 text-[#18235C] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
              title="Imprimir vista actual del Expediente Digital"
            >
              <Printer className="w-4 h-4 text-[#18235C]" />
              <span>Imprimir Vista</span>
            </button>
          </div>
        </div>
      </div>

      {/* Flujo de Contratación & Vinculación Laboral (4 Etapas CST) */}
      <BannerFlujoVinculacionExpediente
        empleado={empleado}
        onAbrirDiligenciarHv={() => setModalDiligenciarHv(true)}
        onAbrirDefinirContrato={() => setModalDefinirContrato(true)}
        onAbrirFirmaContrato={() => setModalFirmaContrato(true)}
        onDescargarContratoPdf={() => handleDescargarContratoPdfDirecto()}
        onDescargarFichaLaboralPdf={handleDescargarFichaLaboralPdf}
        onAbrirNotificaciones={() => setModalNotificacionesVinculacion(true)}
        onFinalizarVinculacion={handleFinalizarVinculacion}
        onIrAPestana={(tabId) => setActiveTab(tabId)}
        esEmpleado={esColaborador}
        soloLectura={esSoloLectura}
      />

      {/* Tabs Bar */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-[#8FA7D6]/40 pb-px text-xs">
        {tabs.map(t => {
          const Icon = t.icon;
          const isAct = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2 font-bold rounded-t-lg transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                isAct
                  ? 'bg-white text-[#18235C] border-t-2 border-[#18235C] border-x border-t-[#18235C] shadow-2xs'
                  : 'text-slate-600 hover:text-[#18235C] hover:bg-slate-50'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isAct ? 'text-[#18235C]' : 'text-slate-400'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="bg-white rounded-xl border border-[#8FA7D6] p-6 shadow-xs min-h-[400px]">
        {/* TAB 1: IDENTIFICACIÓN */}
        {activeTab === 'general' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2">
              Expediente Digital – Pestaña 1: Identificación y Datos Personales
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Tipo y Número de Documento:</span>
                <span className="text-[#18235C] font-bold text-sm font-mono">
                  {empleado.persona?.tipoDocumento || empleado.tipoDocumento || 'CC'} {empleado.documento}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Nombres Completos:</span>
                <span className="text-[#18235C] font-bold">
                  {empleado.persona?.primerNombre || empleado.nombre.split(' ')[0]} {empleado.persona?.segundoNombre || ''}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Apellidos Completos:</span>
                <span className="text-[#18235C] font-bold">
                  {empleado.persona?.primerApellido || ''} {empleado.persona?.segundoApellido || ''}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Fecha de Nacimiento:</span>
                <span className="text-slate-800 font-semibold">{empleado.persona?.fechaNacimiento || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Lugar de Nacimiento:</span>
                <span className="text-slate-800 font-semibold">{empleado.persona?.lugarNacimiento || 'Bogotá D.C.'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Nacionalidad:</span>
                <span className="text-slate-800 font-semibold">{empleado.persona?.nacionalidad || 'Colombiana'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Sexo / Género:</span>
                <span className="text-slate-800 font-semibold">{empleado.persona?.genero || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Estado Civil:</span>
                <span className="text-slate-800 font-semibold">{empleado.persona?.estadoCivil || 'Soltero(a)'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Código de Empleado (Doc. Identidad):</span>
                <span className="text-[#18235C] font-bold font-mono">{empleado.codigo || empleado.documento || empleado.codigoInterno || '—'}</span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CONTACTO & RESIDENCIA */}
        {activeTab === 'contacto' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2">
              Expediente Digital – Pestaña 2: Contacto y Residencia Familiar
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Dirección Residencial:</span>
                <span className="text-slate-800 font-bold">{empleado.contacto?.direccion || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Departamento:</span>
                <span className="text-slate-800 font-semibold">{empleado.contacto?.departamento || 'Cundinamarca'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Ciudad / Municipio:</span>
                <span className="text-slate-800 font-semibold">{empleado.contacto?.ciudad || 'Bogotá D.C.'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Barrio:</span>
                <span className="text-slate-800 font-semibold">{empleado.contacto?.barrio || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Teléfono Celular:</span>
                <span className="text-[#18235C] font-bold font-mono">{empleado.contacto?.celular || empleado.telefono || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Correo Electrónico Personal:</span>
                <span className="text-slate-800 font-medium">{empleado.contacto?.correoPersonal || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 md:col-span-3">
                <span className="text-slate-500 block font-semibold">Correo Corporativo Institucional:</span>
                <span className="text-[#18235C] font-bold text-sm">{empleado.contacto?.correoCorporativo || empleado.email || '—'}</span>
              </div>
            </div>

            {/* Contacto Emergencia */}
            <div className="mt-4 p-4 rounded-xl border border-rose-200 bg-rose-50/60 space-y-2">
              <div className="flex items-center gap-2 text-rose-900 font-bold text-xs uppercase tracking-wider">
                <ShieldCheck className="w-4 h-4 text-rose-600" />
                <span>Contacto Autorizado para Emergencias (SST)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                <div>
                  <span className="text-rose-900/80 block font-semibold">Nombre:</span>
                  <span className="text-rose-950 font-bold">{empleado.contacto?.contactoEmergenciaNombre || 'No registrado'}</span>
                </div>
                <div>
                  <span className="text-rose-900/80 block font-semibold">Parentesco:</span>
                  <span className="text-rose-950 font-bold">{empleado.contacto?.contactoEmergenciaParentesco || '—'}</span>
                </div>
                <div>
                  <span className="text-rose-900/80 block font-semibold">Teléfono de Emergencia:</span>
                  <span className="text-rose-950 font-bold font-mono">{empleado.contacto?.contactoEmergenciaTelefono || '—'}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: INFORMACIÓN LABORAL */}
        {activeTab === 'laboral' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2">
              Expediente Digital – Pestaña 3: Información Laboral y Contractual
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Código de Empleado (Doc. Identidad):</span>
                <span className="text-[#18235C] font-mono font-bold">{empleado.codigo || empleado.documento || empleado.laboral?.codigoInterno || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Tipo de Contrato:</span>
                <span className="text-[#18235C] font-bold">{empleado.laboral?.tipoContrato || empleado.contrato?.tipo || 'Término indefinido'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Fecha de Inicio de Labores:</span>
                <span className="text-slate-800 font-bold">{obtenerFechaInicioLabores(empleado) || '—'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Fecha de Vencimiento:</span>
                <span className="text-slate-800 font-semibold">{empleado.laboral?.fechaTerminacionContrato || empleado.contrato?.fin || 'Indefinido'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Modalidad de Trabajo:</span>
                <span className="text-slate-800 font-bold">{empleado.laboral?.modalidadTrabajo || 'Presencial'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Jornada Laboral:</span>
                <span className="text-slate-800 font-semibold">{empleado.laboral?.jornadaLaboral || 'Tiempo completo ordinario'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 col-span-1 sm:col-span-2">
                {(() => {
                  const centrosDisponibles = empresa?.centrosTrabajo || centrosTrabajo || initialEmpresa.centrosTrabajo || [];
                  const ctAsignado = centrosDisponibles.find(
                    ct => ct.nombre === empleado.laboral?.lugarTrabajo || (ct.codigo && ct.codigo === empleado.laboral?.lugarTrabajo)
                  ) || centrosDisponibles.find(c => c.esSedePrincipal) || centrosDisponibles[0];
                  const nombreSede = empleado.laboral?.lugarTrabajo || ctAsignado?.nombre || 'Sede Principal Bogotá';
                  return (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-slate-500 font-semibold flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span>Sede / Centro de Trabajo (SG-SST):</span>
                        </span>
                        {ctAsignado && (
                          <span className="px-2 py-0.5 bg-emerald-800 text-[#00FF00] font-mono text-[10px] font-bold rounded">
                            Riesgo ARL {ctAsignado.claseRiesgoARL}
                          </span>
                        )}
                      </div>
                      <span className="text-[#18235C] font-bold text-sm block">
                        {nombreSede}
                      </span>
                      {ctAsignado ? (
                        <div className="mt-1 text-[11px] text-slate-600 space-y-0.5 border-t border-slate-200 pt-1">
                          <div>Código: <span className="font-mono font-bold text-slate-800">{ctAsignado.codigo || 'CT-01'}</span></div>
                          <div>Ubicación: <span className="font-semibold text-slate-800">{ctAsignado.direccion} — {ctAsignado.ciudad}, {ctAsignado.departamento}</span></div>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-500 block mt-0.5">Ubicación operativa registrada</span>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Centro de Costos:</span>
                <span className="text-slate-800 font-mono font-semibold">{empleado.laboral?.centroCostos || 'CC-OPERACIONES'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Estado del Empleado:</span>
                <div>{estadoBadge()}</div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: CARGO & ESTRUCTURA */}
        {activeTab === 'estructura' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2">
              Expediente Digital – Pestaña 4: Cargo y Estructura Organizacional
            </h3>
            {(() => {
              const cargoObj = cargos.find(c => c.id === empleado.cargoId);
              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Código Ficha Cargo:</span>
                      <span className="text-[#18235C] font-mono font-bold text-sm">
                        {cargoObj?.ficha?.identificacion?.codigo || 'CAR-001'} (v{cargoObj?.ficha?.identificacion?.version || '1.0'})
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Nivel Jerárquico:</span>
                      <span className="text-[#18235C] font-bold text-sm">
                        {empleado.laboral?.nivelJerarquico || 'Operativo / Técnico'}
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Subárea o Sección:</span>
                      <span className="text-slate-800 font-bold">
                        {empleado.laboral?.subarea || 'Operaciones de Red FTTH'}
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Jefe Inmediato:</span>
                      <span className="text-slate-800 font-bold">
                        {empleado.laboral?.jefeInmediatoNombre || 'Dirección de Operaciones'}
                      </span>
                    </div>
                  </div>

                  {cargoObj?.ficha?.proposito && (
                    <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl text-xs space-y-1">
                      <span className="font-bold text-[#18235C] block text-[11px] uppercase tracking-wider">
                        Propósito / Misión Oficial del Cargo (Manual Institucional):
                      </span>
                      <p className="text-slate-700 italic leading-relaxed">
                        {cargoObj.ficha.proposito}
                      </p>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Historial de Cargos */}
            <div className="mt-4 p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <h4 className="font-bold text-xs text-[#18235C] uppercase tracking-wider flex items-center gap-1.5">
                <History className="w-4 h-4 text-[#18235C]" />
                <span>Historial de Cargos y Movimientos Internos</span>
              </h4>
              {(empleado.historialCargos || []).length === 0 ? (
                <p className="text-xs text-slate-500 italic">
                  El colaborador se mantiene en su cargo original desde la vinculación. Al realizar una promoción o traslado, el sistema conservará la vigencia histórica sin sobrescribir los datos previos.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {empleado.historialCargos?.map((hc, idx) => (
                    <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-[#18235C]">{hc.cargoNombre}</strong> · Área: {hc.areaNombre}
                        <div className="text-[11px] text-slate-500">Motivo: {hc.motivoCambio}</div>
                      </div>
                      <div className="text-right font-mono text-[11px] text-slate-600">
                        {hc.fechaInicio} ➔ {hc.fechaFin || 'Presente'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: COMPENSACIÓN */}
        {activeTab === 'compensacion' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2">
              Expediente Digital – Pestaña 5: Compensación, Vigencias y Dispersión
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
              <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200">
                <span className="text-emerald-900 block font-semibold">Salario Básico Mensual:</span>
                <span className="text-emerald-950 font-extrabold text-base font-mono">
                  ${(empleado.compensacion?.salarioBasico || empleado.salarioBase || 0).toLocaleString('es-CO')} COP
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Tipo de Salario:</span>
                <span className="text-slate-800 font-bold">{empleado.compensacion?.tipoSalario || 'Ordinario'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Periodicidad de Pago:</span>
                <span className="text-slate-800 font-bold">{empleado.compensacion?.periodicidadPago || 'Quincenal'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Auxilio Legal de Transporte:</span>
                <span className={`font-bold ${empleado.compensacion?.auxilioTransporte ? 'text-emerald-700' : 'text-slate-500'}`}>
                  {empleado.compensacion?.auxilioTransporte ? 'Sí aplica (Ley 15/1959)' : 'No aplica'}
                </span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Forma de Pago:</span>
                <span className="text-slate-800 font-semibold">{empleado.compensacion?.formaPago || 'Transferencia bancaria'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Entidad Bancaria:</span>
                <span className="text-[#18235C] font-bold">{empleado.compensacion?.banco || 'Bancolombia'}</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                <span className="text-slate-500 block font-semibold">Tipo y Número de Cuenta:</span>
                <span className="text-[#18235C] font-mono font-bold">
                  {empleado.compensacion?.tipoCuenta || 'Ahorros'} · {empleado.compensacion?.numeroCuenta || '—'}
                </span>
              </div>
            </div>

            {/* Vigencias Salariales */}
            <div className="mt-4 p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
              <h4 className="font-bold text-xs text-[#18235C] uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#18235C]" />
                <span>Historial Inmutable de Vigencias Salariales (CST)</span>
              </h4>
              {(empleado.compensacion?.historialVigencias || []).length === 0 ? (
                <p className="text-xs text-slate-500 italic">
                  Salario inicial de vinculación vigente. Toda modificación salarial posterior generará un registro con fecha, salario previo, motivo y usuario auditor.
                </p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {empleado.compensacion?.historialVigencias.map((v, i) => (
                    <div key={i} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono font-bold text-emerald-800 text-sm">
                          ${v.nuevoSalario.toLocaleString('es-CO')}
                        </span>
                        <span className="text-slate-500 ml-2">(Antes: ${v.salarioAnterior.toLocaleString('es-CO')})</span>
                        <div className="text-[11px] text-slate-600">Motivo: {v.motivoCambio} · Registrado por: {v.usuarioRegistro}</div>
                      </div>
                      <div className="text-right font-mono text-[11px] text-slate-500">
                        Vigencia desde: {v.fechaVigencia}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 6: SEGURIDAD SOCIAL */}
        {activeTab === 'seguridadSocial' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <h3 className="font-bold text-base text-[#18235C]">
                  Expediente Digital – Pestaña 6: Afiliaciones a Seguridad Social Integral & Dotación
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Entidades seleccionadas por el trabajador en su Hoja de Vida Digital para radicación previa de afiliaciones y suministro de dotación.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shrink-0 self-start sm:self-auto">
                {empleado.seguridadSocial?.estadoAfiliacion || 'Activa'}
              </span>
            </div>

            {/* Aviso informativo de pre-selección */}
            <div className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-2xl flex items-start gap-2.5 text-xs text-blue-950">
              <ShieldCheck className="w-4 h-4 text-[#18235C] shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>Afiliaciones Anticipadas desde Hoja de Vida:</strong> El colaborador indicó en su formulario digital sus entidades de seguridad social actuales (EPS, Fondo de Pensiones y Cesantías). En este módulo de Gestión Humana únicamente se requiere registrar la <strong>Fecha de Afiliación</strong> efectiva para completar la vinculación formal.
              </div>
            </div>

            {/* Formulario rápido para formalizar Fecha de Afiliación */}
            {!esColaborador && !esSoloLectura && (
              <div className="p-4 bg-gradient-to-r from-slate-50 to-amber-50/50 border border-amber-200/80 rounded-2xl space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="font-bold text-xs text-[#18235C] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#F59E0B]" />
                    <span>Formalizar Fecha de Afiliación en Seguridad Social</span>
                  </h4>
                  {mensajeAfiliacion && (
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full border border-emerald-300">
                      ✓ {mensajeAfiliacion}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 text-xs">
                  <div className="flex-1">
                    <label className="block font-bold text-slate-700 mb-1">
                      Fecha Efectiva de Afiliación *
                    </label>
                    <input
                      type="date"
                      value={fechaAfiliacionInput}
                      onChange={e => setFechaAfiliacionInput(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-xs font-semibold"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleGuardarFechaAfiliacion}
                    disabled={guardandoAfiliacion || !fechaAfiliacionInput}
                    className="px-4 py-2 bg-[#18235C] hover:bg-[#1E3A8A] text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0 shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>{guardandoAfiliacion ? 'Guardando...' : 'Guardar Fecha de Afiliación'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Cuadrícula de Entidades de Seguridad Social */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">EPS (Salud) · Seleccionada por Trabajador:</span>
                <span className="text-[#18235C] font-bold text-sm block">{empleado.seguridadSocial?.eps || 'SURA EPS'}</span>
                <span className="text-[10px] text-emerald-700 font-medium">✓ Registrada en pre-selección</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">AFP (Fondo de Pensiones) · Trabajador:</span>
                <span className="text-[#18235C] font-bold text-sm block">{empleado.seguridadSocial?.fondoPensiones || 'Protección'}</span>
                <span className="text-[10px] text-emerald-700 font-medium">✓ Registrado en pre-selección</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">Fondo de Cesantías · Trabajador:</span>
                <span className="text-[#18235C] font-bold text-sm block">{empleado.seguridadSocial?.fondoCesantias || 'Porvenir'}</span>
                <span className="text-[10px] text-emerald-700 font-medium">✓ Registrado en pre-selección</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">ARL (Riesgos Laborales) · Empresa:</span>
                <span className="text-[#18235C] font-bold text-sm block">{empleado.seguridadSocial?.arl || 'Positiva Compañía de Seguros S.A.'}</span>
                <span className="text-[10px] text-slate-500">Póliza patronal vigente</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">Nivel de Riesgo ARL:</span>
                <span className="text-amber-900 font-bold font-mono text-sm block">{empleado.seguridadSocial?.nivelRiesgoArl || 'V (6.960%)'}</span>
                <span className="text-[10px] text-slate-500">Según clase de riesgo del centro</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">Caja de Compensación Familiar (CCF):</span>
                <span className="text-slate-800 font-bold text-sm block">{empleado.seguridadSocial?.cajaCompensacion || 'Compensar'}</span>
                <span className="text-[10px] text-slate-500">Aportes parafiscales de ley</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">Fecha Efectiva de Afiliación:</span>
                <span className="text-emerald-800 font-bold font-mono text-sm block">
                  {empleado.seguridadSocial?.fechaAfiliacion || obtenerFechaInicioLabores(empleado) || 'Pendiente'}
                </span>
                <span className="text-[10px] text-slate-500">Fecha de radicación o ingreso</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">Estado de Afiliación:</span>
                <span className="text-emerald-700 font-bold text-sm block">{empleado.seguridadSocial?.estadoAfiliacion || 'Activa'}</span>
                <span className="text-[10px] text-slate-500">Cobertura integral activa</span>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                <span className="text-slate-500 block font-semibold text-[10px]">Tipo de Cotizante:</span>
                <span className="text-slate-800 font-bold text-sm block">{empleado.seguridadSocial?.tipoAfiliacion || 'Cotizante Dependiente'}</span>
                <span className="text-[10px] text-slate-500">Planilla Integrada PILA</span>
              </div>
            </div>

            {/* Tallas de Ropa de Trabajo & Calzado para Dotación (Art. 230 CST) */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <h4 className="font-bold text-xs text-[#18235C] flex items-center gap-2">
                  <Shirt className="w-4 h-4 text-[#F59E0B]" />
                  <span>Tallas para Dotación & EPP (Art. 230 Código Sustantivo del Trabajo)</span>
                </h4>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                    Registrado en Hoja de Vida Digital
                  </span>
                  {puedeEditarDotacion && (
                    <button
                      type="button"
                      onClick={abrirModalEditarDotacion}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      <Edit className="w-3 h-3" />
                      <span>Editar Tallas</span>
                    </button>
                  )}
                </div>
              </div>

              {mensajeDotacion && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-[11px] font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{mensajeDotacion}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-1">
                  <span className="text-[10px] text-slate-500 block font-semibold">Talla de Camisa / Blusa</span>
                  <span className="font-extrabold text-base text-[#18235C]">
                    {tallasActualesEmpleado.camisa}
                  </span>
                  <span className="text-[10px] text-slate-400 block">Dotación cuatrimestral</span>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-1">
                  <span className="text-[10px] text-slate-500 block font-semibold">Talla de Pantalón</span>
                  <span className="font-extrabold text-base text-[#18235C]">
                    {tallasActualesEmpleado.pantalon}
                  </span>
                  <span className="text-[10px] text-slate-400 block">Dotación cuatrimestral</span>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-1">
                  <span className="text-[10px] text-slate-500 block font-semibold">Calzado / Botas de Seguridad</span>
                  <span className="font-extrabold text-base text-[#18235C] font-mono">
                    {tallasActualesEmpleado.calzado}
                  </span>
                  <span className="text-[10px] text-slate-400 block">Calzado de labor CST</span>
                </div>
              </div>

              {tallasActualesEmpleado.observaciones && (
                <div className="p-2.5 bg-white rounded-xl border border-slate-200 text-[11px] text-slate-700">
                  <strong className="text-[#18235C]">Observaciones de dotación / EPP:</strong>{' '}
                  {tallasActualesEmpleado.observaciones}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: SALDOS INICIALES Y EMPALME CONTABLE */}
        {activeTab === 'saldosIniciales' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-bold text-base text-[#18235C]">
                Expediente Digital – Pestaña 7: Saldos Iniciales, Acumulados y Empalme
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#18235C] text-white">
                Finanzas & Nómina
              </span>
            </div>

            {empleado.saldoInicial ? (
              <div className="space-y-4 text-xs">
                {/* Resumen del Corte */}
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#18235C] block">Fecha de Corte de Saldos Cargada:</span>
                    <span className="font-mono text-slate-700">{empleado.saldoInicial.fechaCorteSaldos || 'No especificada'}</span>
                  </div>
                  <div>
                    <span className="font-bold text-[#18235C] block">Registrado Por:</span>
                    <span className="text-slate-700">{empleado.saldoInicial.creadoPor || 'Administrador GH'}</span>
                  </div>
                  <div>
                    <span className="font-bold text-[#18235C] block">Fecha de Registro:</span>
                    <span className="font-mono text-slate-700">
                      {empleado.saldoInicial.fechaRegistro ? new Date(empleado.saldoInicial.fechaRegistro).toLocaleDateString('es-CO') : '—'}
                    </span>
                  </div>
                </div>

                {/* 1. Pasivos Prestacionales */}
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                  <h4 className="font-bold text-xs text-[#18235C] uppercase tracking-wider flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-[#18235C]" />
                    <span>1. Prestaciones Sociales y Pasivos Laborales Acumulados</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Vacaciones Pendientes:</span>
                      <span className="text-[#18235C] font-extrabold text-sm">{empleado.saldoInicial.vacacionesDiasPendientes} días</span>
                      <span className="text-slate-500 text-[10px] block mt-0.5">
                        ${(empleado.saldoInicial.vacacionesValorAcumuladoCOP || 0).toLocaleString('es-CO')} COP
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Cesantías Acumuladas:</span>
                      <span className="text-[#18235C] font-extrabold text-sm">
                        ${(empleado.saldoInicial.cesantiasSaldoAcumuladoCOP || 0).toLocaleString('es-CO')} COP
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Intereses a Cesantías:</span>
                      <span className="text-[#18235C] font-extrabold text-sm">
                        ${(empleado.saldoInicial.interesesCesantiasAcumuladoCOP || 0).toLocaleString('es-CO')} COP
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Prima de Servicios Acumulada:</span>
                      <span className="text-[#18235C] font-extrabold text-sm">
                        ${(empleado.saldoInicial.primaServiciosBaseSemestreCOP || 0).toLocaleString('es-CO')} COP
                      </span>
                      <span className="text-slate-500 text-[10px] block mt-0.5">
                        {empleado.saldoInicial.diasTrabajadosSemestrePrima || 0} días computables
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Acumulados Tributarios DIAN */}
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                  <h4 className="font-bold text-xs text-[#18235C] uppercase tracking-wider flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4 text-[#18235C]" />
                    <span>2. Acumulados Tributarios y Retención en la Fuente (Art. 383 E.T.)</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Ingresos Brutos Año:</span>
                      <span className="text-slate-900 font-bold">
                        ${(empleado.saldoInicial.ingresosLaboralesAcumuladosAnoCOP || 0).toLocaleString('es-CO')} COP
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Aportes Salud Año:</span>
                      <span className="text-slate-900 font-bold">
                        ${(empleado.saldoInicial.saludAportesAcumuladosAnoCOP || 0).toLocaleString('es-CO')} COP
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Aportes Pensión Año:</span>
                      <span className="text-slate-900 font-bold">
                        ${(empleado.saldoInicial.pensionAportesAcumuladosAnoCOP || 0).toLocaleString('es-CO')} COP
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Retención Practicada Año:</span>
                      <span className="text-emerald-700 font-bold">
                        ${(empleado.saldoInicial.retencionFuenteAcumuladaAnoCOP || 0).toLocaleString('es-CO')} COP
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. Deducciones Recurrentes */}
                <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                  <h4 className="font-bold text-xs text-[#18235C] uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#18235C]" />
                    <span>3. Carteras de Préstamos, Libranzas y Embargos Activos</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Préstamo Empresa:</span>
                      <span className="text-slate-900 font-bold">
                        Saldo: ${(empleado.saldoInicial.prestamoEmpresaSaldoCOP || 0).toLocaleString('es-CO')}
                      </span>
                      <span className="text-slate-500 text-[10px] block mt-0.5">
                        Cuota: ${(empleado.saldoInicial.prestamoEmpresaCuotaMensualCOP || 0).toLocaleString('es-CO')}/mes
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Libranzas Bancarias:</span>
                      <span className="text-slate-900 font-bold">
                        Saldo: ${(empleado.saldoInicial.libranzaSaldoCOP || 0).toLocaleString('es-CO')}
                      </span>
                      <span className="text-slate-500 text-[10px] block mt-0.5">
                        Cuota: ${(empleado.saldoInicial.libranzaCuotaMensualCOP || 0).toLocaleString('es-CO')}/mes
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Embargos Judiciales:</span>
                      <span className="text-amber-800 font-bold">
                        Saldo: ${(empleado.saldoInicial.embargoJudicialSaldoCOP || 0).toLocaleString('es-CO')}
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                      <span className="text-slate-500 block font-semibold">Otras Deducciones Fijas:</span>
                      <span className="text-slate-900 font-bold">
                        ${(empleado.saldoInicial.otrasDeduccionesFijasMensualCOP || 0).toLocaleString('es-CO')}/mes
                      </span>
                    </div>
                  </div>
                </div>

                {empleado.saldoInicial.observaciones && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900">
                    <span className="font-bold block mb-0.5">Observaciones de Empalme:</span>
                    <span>{empleado.saldoInicial.observaciones}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-8 text-center bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                <Database className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="text-slate-600 font-bold text-sm">
                  Este colaborador no tiene un registro de Saldo Inicial / Empalme Contable asignado.
                </p>
                <p className="text-slate-500 text-xs max-w-md mx-auto">
                  Puedes cargar o importar su saldo inicial desde la opción de "Carga Masiva de Saldos Iniciales" en Finanzas & GH para incluir sus días de vacaciones acumulados y deducciones.
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 8: INFORMACIÓN ACADÉMICA */}
        {activeTab === 'academica' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2">
              Expediente Digital – Pestaña 8: Formación Académica y Títulos
            </h3>
            {(empleado.estudios || []).length === 0 ? (
              <div className="p-4 bg-slate-50 rounded-lg text-center text-slate-500 text-xs">
                No registra títulos formales cargados.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {empleado.estudios?.map((est, i) => (
                  <div key={i} className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#18235C] text-sm">{est.tituloObtenido || est.programa || 'Formación Académica'}</span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                        {est.nivelEducativo}
                      </span>
                    </div>
                    <p className="text-slate-700 font-semibold">{est.institucion || 'Institución no especificada'} {est.ciudad ? `· ${est.ciudad}` : ''}</p>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                      <span>
                        {est.fechaInicio && est.fechaFin
                          ? `Período: ${est.fechaInicio} al ${est.fechaFin}`
                          : est.fechaGraduacion || est.fechaFin
                          ? `Graduación / Fin: ${est.fechaGraduacion || est.fechaFin}`
                          : `Estado: ${est.estado || 'Graduado'}`}
                      </span>
                      {est.tarjetaProfesional && (
                        <span className="text-slate-800 font-bold">TP: {est.tarjetaProfesional}</span>
                      )}
                    </div>
                    {est.soporteUrl && (
                      <div className="pt-1">
                        <a
                          href={formatDriveViewUrl(est.soporteUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200"
                        >
                          <HardDrive className="w-3 h-3 text-emerald-600" />
                          <span>Ver soporte en Google Drive</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 9: EXPERIENCIA LABORAL */}
        {activeTab === 'experiencia' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2">
              Expediente Digital – Pestaña 9: Experiencia Laboral y Trayectoria
            </h3>
            {(empleado.experiencias || []).length === 0 ? (
              <div className="p-4 bg-slate-50 rounded-lg text-center text-slate-500 text-xs">
                No registra historial de experiencias laborales previas.
              </div>
            ) : (
              <div className="space-y-3">
                {empleado.experiencias?.map((exp, i) => (
                  <div key={i} className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <strong className="text-sm text-[#18235C]">{exp.cargo}</strong>
                      <span className="px-2.5 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px]">
                        {exp.mesesExperiencia || 12} meses de trayectoria
                      </span>
                    </div>
                    <div className="text-slate-700 font-semibold">{exp.empresa} ({exp.fechaIngreso} al {exp.fechaRetiro})</div>
                    <p className="text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200">
                      {exp.funcionesPrincipales}
                    </p>
                    {exp.soporteUrl && (
                      <div className="pt-1">
                        <a
                          href={formatDriveViewUrl(exp.soporteUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200"
                        >
                          <HardDrive className="w-3 h-3 text-emerald-600" />
                          <span>Ver certificación laboral en Google Drive</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 10: INFORMACIÓN SST */}
        {activeTab === 'sst' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2 flex items-center justify-between">
              <span>Expediente Digital – Pestaña 10: Seguridad y Salud en el Trabajo (SG-SST)</span>
              <span className="text-[11px] font-bold text-rose-800 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                Confidencialidad Médica (Res. 2346/2007)
              </span>
            </h3>

            {esRolNomina ? (
              <div className="p-6 bg-amber-50 rounded-xl border border-amber-200 text-center space-y-2">
                <Lock className="w-8 h-8 text-amber-600 mx-auto" />
                <h4 className="font-bold text-sm text-amber-950">Acceso Restringido a Información Médica Sensible</h4>
                <p className="text-xs text-amber-800 max-w-md mx-auto">
                  Por disposición legal del Ministerio de Trabajo y la Resolución 2346 de 2007, el módulo de Nómina tiene acceso únicamente a certificados de aptitud pero no al expediente médico ocupacional detallado.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-emerald-950 block">Concepto de Aptitud Laboral Vigente:</span>
                    <span className="font-semibold text-emerald-800">{empleado.sst?.conceptoAptitudVigente || 'Apto sin restricciones'}</span>
                  </div>
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                </div>

                <div className="space-y-3">
                  <h4 className="font-bold text-xs text-[#18235C] uppercase tracking-wider">
                    Exámenes Médicos Ocupacionales Realizados
                  </h4>
                  {(empleado.sst?.examenesOcupacionales || []).map((ex, i) => (
                    <div key={i} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#18235C]">Examen Ocupacional de {ex.tipoExamen}</span>
                        <span className="font-mono text-slate-500">{ex.fecha}</span>
                      </div>
                      <p className="text-slate-700"><strong>IPS Evaluadora:</strong> {ex.entidadIps}</p>
                      <p className="text-slate-700"><strong>Concepto:</strong> {ex.conceptoAptitud}</p>
                      {ex.restricciones && <p className="text-slate-700"><strong>Restricciones:</strong> {ex.restricciones}</p>}
                      {ex.recomendaciones && <p className="text-slate-700"><strong>Recomendaciones:</strong> {ex.recomendaciones}</p>}
                    </div>
                  ))}
                </div>

                {/* Tallas de Dotación & EPP */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <h4 className="font-bold text-xs text-[#18235C] flex items-center gap-2">
                      <Shirt className="w-4 h-4 text-[#F59E0B]" />
                      <span>Dotación Laboral & Elementos de Protección Personal (EPP)</span>
                    </h4>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                        Suministro Legal (Art. 230 CST)
                      </span>
                      {puedeEditarDotacion && (
                        <button
                          type="button"
                          onClick={abrirModalEditarDotacion}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          <Edit className="w-3 h-3" />
                          <span>Editar Tallas</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {mensajeDotacion && (
                    <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-[11px] font-semibold flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{mensajeDotacion}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-1">
                      <span className="text-[10px] text-slate-500 block font-semibold">Talla de Camisa / Blusa</span>
                      <span className="font-extrabold text-base text-[#18235C]">
                        {tallasActualesEmpleado.camisa}
                      </span>
                    </div>

                    <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-1">
                      <span className="text-[10px] text-slate-500 block font-semibold">Talla de Pantalón</span>
                      <span className="font-extrabold text-base text-[#18235C]">
                        {tallasActualesEmpleado.pantalon}
                      </span>
                    </div>

                    <div className="p-3 bg-white rounded-xl border border-slate-200 text-center space-y-1">
                      <span className="text-[10px] text-slate-500 block font-semibold">Calzado / Botas de Seguridad</span>
                      <span className="font-extrabold text-base text-[#18235C] font-mono">
                        {tallasActualesEmpleado.calzado}
                      </span>
                    </div>
                  </div>

                  {tallasActualesEmpleado.observaciones && (
                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 text-[11px] text-slate-700">
                      <strong className="text-[#18235C]">Observaciones de dotación / EPP:</strong>{' '}
                      {tallasActualesEmpleado.observaciones}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 11: DOCUMENTOS */}
        {activeTab === 'documentos' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-bold text-base text-[#18235C]">
                  Expediente Digital – Pestaña 11: Repositorio de Documentos Digitales
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Repositorio integral de soportes contractuales, afiliaciones, certificaciones y documentos de identidad.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {esAdmin ? (
                  <>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200" title="Como administrador, puede adjuntar, modificar y eliminar documentos del repositorio">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                      <span>Control de Administrador</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setModalSubirDoc(true)}
                      className="px-3 py-1.5 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Adjuntar Documento</span>
                    </button>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200" title="La carga, modificación y eliminación de archivos está restringida exclusivamente al Administrador">
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                    <span>Solo consulta · Modificación exclusiva de Administrador</span>
                  </span>
                )}
              </div>
            </div>

            {mensajeExitoDoc && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs flex items-center justify-between animate-fade-in">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-medium">{mensajeExitoDoc}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMensajeExitoDoc(null)}
                  className="text-emerald-700 hover:text-emerald-900 font-bold ml-2 cursor-pointer p-0.5"
                >
                  ✕
                </button>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 bg-slate-50">
                    <th className="py-2.5 px-3 font-semibold">Tipo Documental</th>
                    <th className="py-2.5 px-3 font-semibold">Archivo</th>
                    <th className="py-2.5 px-3 font-semibold">Enlace Nube (Drive)</th>
                    <th className="py-2.5 px-3 font-semibold">Fecha Carga</th>
                    <th className="py-2.5 px-3 font-semibold">Estado</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(empleado.documentos || []).map((doc, idx) => {
                    const esContratoDigital = esContratoDigitalDocumento(doc);
                    const esContratoEscaneado = esContratoEscaneadoDocumento(doc);
                    const tieneDrive = esEnlaceNubeReal(doc.urlArchivo);
                    return (
                    <tr key={doc.id || idx} className="hover:bg-slate-50/60">
                      <td className="py-3 px-3 font-bold text-[#18235C]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{esContratoDigital || esContratoEscaneado ? 'Contrato Laboral' : normalizarTipoDocumentoExpediente(doc.tipoDocumento)}</span>
                          {esContratoDigital && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              Digital
                            </span>
                          )}
                          {esContratoEscaneado && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                              Escaneado
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 font-mono text-[11px]">{doc.nombreArchivo}</td>
                      <td className="py-3 px-3">
                        {tieneDrive && !esContratoDigital ? (
                          <a
                            href={formatDriveViewUrl(doc.urlArchivo)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors"
                            title={esContratoEscaneado ? 'Abrir contrato escaneado en Google Drive' : 'Abrir documento en Google Drive'}
                          >
                            <HardDrive className="w-3 h-3 text-emerald-600" />
                            <span>{esContratoEscaneado ? 'Ver Contrato Escaneado' : 'Abrir en Drive'}</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : esContratoDigital ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                            <FileText className="w-3 h-3" />
                            <span>Contrato Digital (PDF)</span>
                          </span>
                        ) : esContratoEscaneado ? (
                          <span className="text-amber-700 text-[10px] font-semibold">Sin enlace válido</span>
                        ) : (
                          <span className="text-slate-400 text-[10px] italic">Sin enlace en nube</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-500 font-mono">{doc.fechaCarga}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${obtenerEstadoDocumentoBadgeClass(doc.estado || 'Vigente')}`}>
                          {doc.estado || 'Vigente'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {tieneDrive && !esContratoDigital && (
                            <a
                              href={formatDriveViewUrl(doc.urlArchivo)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1 text-blue-700 hover:bg-blue-50 rounded cursor-pointer"
                              title={esContratoEscaneado ? 'Abrir contrato escaneado en Google Drive' : 'Abrir en Google Drive'}
                            >
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (esContratoDigital) {
                                setModalFirmaContrato(true);
                              } else {
                                setDocModalPreview(doc);
                              }
                            }}
                            className="p-1 text-[#18235C] hover:bg-slate-100 rounded cursor-pointer"
                            title={
                              esContratoDigital
                                ? 'Ver e imprimir contrato laboral digital (25 cláusulas)'
                                : esContratoEscaneado
                                  ? 'Visualizar ficha y enlace del contrato escaneado'
                                  : 'Visualizar ficha de radicación'
                            }
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDescargarDocumento(doc)}
                            className="p-1 text-[#18235C] hover:bg-slate-100 rounded cursor-pointer"
                            title={
                              esContratoDigital
                                ? 'Descargar Contrato Laboral Digital (PDF)'
                                : esContratoEscaneado && tieneDrive
                                  ? 'Abrir Contrato Escaneado en Drive'
                                  : 'Descargar constancia documental'
                            }
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          {esAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => abrirModalEditarDoc(doc)}
                                className="p-1 text-indigo-700 hover:text-indigo-900 hover:bg-indigo-50 rounded cursor-pointer transition-colors"
                                title="Modificar documento (Exclusivo Administrador)"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDocAEliminar(doc);
                                  setMotivoEliminarDoc('Cargado erróneamente al expediente');
                                }}
                                className="p-1 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded cursor-pointer transition-colors"
                                title="Eliminar documento cargado erróneamente (Exclusivo Administrador)"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {(empleado.documentos || []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No hay documentos adjuntos en el expediente.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 12: HISTORIAL LABORAL */}
        {activeTab === 'historial' && (
          <div className="space-y-4">
            <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2 flex items-center justify-between">
              <span>Expediente Digital – Pestaña 12: Bitácora de Eventos e Historial Laboral</span>
              <span className="text-[11px] font-semibold text-slate-500">Inmutable · Auditoría Permanente</span>
            </h3>

            <div className="space-y-3">
              {(empleado.historialLaboral || []).map((ev, i) => (
                <div key={ev.id || i} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#18235C] text-sm">{ev.titulo}</span>
                    <span className="font-mono text-slate-500 text-[11px]">{ev.fechaHora}</span>
                  </div>
                  <p className="text-slate-700"><strong>Acción:</strong> {ev.accion} · <strong>Usuario:</strong> {ev.usuario}</p>
                  {ev.motivo && <p className="text-slate-600 italic"><strong>Motivo:</strong> {ev.motivo}</p>}
                  {ev.valorAnterior && <p className="text-slate-500"><strong>Antes:</strong> {ev.valorAnterior}</p>}
                  {ev.valorNuevo && <p className="text-[#18235C] font-semibold"><strong>Nuevo:</strong> {ev.valorNuevo}</p>}
                </div>
              ))}
              {(empleado.historialLaboral || []).length === 0 && (
                <div className="p-6 text-center text-slate-500 text-xs">
                  No hay eventos registrados en la bitácora aún.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 13: SOLICITUDES & EVALUACIONES */}
        {activeTab === 'solicitudes' && (
          <div className="space-y-6">
            <div>
              <h3 className="font-bold text-base text-[#18235C] border-b border-slate-200 pb-2 mb-3">
                Expediente Digital – Pestaña 13: Solicitudes y Novedades del Colaborador
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600 bg-slate-50">
                      <th className="py-2.5 px-3">Tipo</th>
                      <th className="py-2.5 px-3">Fechas</th>
                      <th className="py-2.5 px-3">Motivo</th>
                      <th className="py-2.5 px-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {solicitudes.map(s => (
                      <tr key={s.id}>
                        <td className="py-2.5 px-3 font-bold text-[#18235C]">{s.tipo}</td>
                        <td className="py-2.5 px-3 text-slate-600 font-mono">{s.inicio} al {s.fin}</td>
                        <td className="py-2.5 px-3 text-slate-700">{s.motivo}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            s.estado === 'Aprobada' ? 'bg-emerald-50 text-emerald-800' :
                            s.estado === 'Rechazada' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-800'
                          }`}>
                            {s.estado}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {solicitudes.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500">Sin solicitudes registradas.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal Subir Documento (Exclusivo Administrador) */}
      {modalSubirDoc && esAdmin && (() => {
        const esContratoNuevo = esTipoContratoLaboral(nuevoDocTipo);
        const yaExisteContratoDigital = existeContratoDigitalEnExpediente(empleado.documentos || []);
        return (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#8FA7D6] max-w-md w-full p-5 shadow-xl space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <h3 className="font-bold text-base text-[#18235C]">Adjuntar Documento al Expediente</h3>
            {errorSubirDoc && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-[11px] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{errorSubirDoc}</span>
              </div>
            )}
            <form onSubmit={handleSubirDocumento} className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tipo de Documento *</label>
                <select
                  value={nuevoDocTipo}
                  onChange={e => {
                    const val = e.target.value;
                    setNuevoDocTipo(val as any);
                    setErrorSubirDoc(null);
                    if (!esTipoContratoLaboral(val)) {
                      setNuevoDocModalidadContrato('');
                    }
                  }}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                >
                  <option value="Documento de Identidad">Documento de Identidad</option>
                  <option value="Hoja de Vida">Hoja de Vida</option>
                  <option value="Contrato Laboral">Contrato Laboral</option>
                  <option value="Otrosí">Otrosí</option>
                  <option value="Certificado Académico">Certificado Académico</option>
                  <option value="Certificación Laboral">Certificación Laboral</option>
                  <option value="Soporte de afiliaciones a SS">Soporte de afiliaciones a SS</option>
                  <option value="Examen Ocupacional">Examen Ocupacional</option>
                  <option value="Certificación Bancaria">Certificación Bancaria</option>
                  <option value="Otro">Otro</option>
                </select>
              </div>

              {esContratoNuevo && (
                <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/50 space-y-2">
                  <label className="block font-bold text-[#18235C]">
                    Modalidad del Contrato *
                  </label>
                  <p className="text-[11px] text-slate-600">
                    Para evitar duplicidades, indique si desea vincular el contrato digital generado por el sistema o cargar un contrato físico escaneado.
                  </p>
                  <div className="grid grid-cols-1 gap-2">
                    <label
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors ${
                        yaExisteContratoDigital
                          ? 'bg-slate-100 border-slate-200 opacity-65 cursor-not-allowed'
                          : nuevoDocModalidadContrato === 'digital'
                            ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-500 cursor-pointer'
                            : 'bg-white border-slate-300 hover:border-indigo-300 cursor-pointer'
                      }`}
                    >
                      <input
                        type="radio"
                        name="nuevoDocModalidadContrato"
                        value="digital"
                        disabled={yaExisteContratoDigital}
                        checked={nuevoDocModalidadContrato === 'digital'}
                        onChange={() => {
                          setNuevoDocModalidadContrato('digital');
                          setNuevoDocUrlDrive('');
                          setErrorSubirDoc(null);
                        }}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-[#18235C] block">Contrato Digital (Plataforma)</span>
                        <span className="text-[10px] text-slate-600">
                          {yaExisteContratoDigital
                            ? 'Ya existe un Contrato Digital en este expediente. Use "Contrato Escaneado" o edite el registro existente.'
                            : 'Muestra el contrato vigente generado y firmado digitalmente en el aplicativo (25 cláusulas + QR).'}
                        </span>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                        nuevoDocModalidadContrato === 'escaneado'
                          ? 'bg-sky-50 border-sky-500 ring-1 ring-sky-500'
                          : 'bg-white border-slate-300 hover:border-sky-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="nuevoDocModalidadContrato"
                        value="escaneado"
                        checked={nuevoDocModalidadContrato === 'escaneado'}
                        onChange={() => {
                          setNuevoDocModalidadContrato('escaneado');
                          setErrorSubirDoc(null);
                        }}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="font-bold text-sky-900 block">Contrato Escaneado (Enlace Drive)</span>
                        <span className="text-[10px] text-slate-600">
                          Siempre abrirá y mostrará el enlace cargado en la nube, sin reemplazarlo por el contrato digital del sistema.
                        </span>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nombre del Archivo / Referencia *</label>
                <input
                  type="text"
                  required
                  placeholder={esContratoNuevo && nuevoDocModalidadContrato === 'escaneado' ? 'Ej: Contrato_Firmado_Escaneado_2026.pdf' : 'Ej: Contrato_Laboral_2026.pdf'}
                  value={nuevoDocNombre}
                  onChange={e => setNuevoDocNombre(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              {/* Enlace de Google Drive */}
              {esContratoNuevo && nuevoDocModalidadContrato === 'digital' ? (
                <div className="p-2.5 rounded-lg bg-indigo-50/60 border border-indigo-200 text-[11px] text-indigo-900">
                  No se requiere enlace externo: al consultar este documento se abrirá directamente el contrato digital vigente del aplicativo.
                </div>
              ) : (
                <DriveLinkField
                  label={
                    esContratoNuevo && nuevoDocModalidadContrato === 'escaneado'
                      ? 'Enlace al Contrato Escaneado en Google Drive / Nube *'
                      : 'Enlace al Archivo en Google Drive / Nube (Recomendado)'
                  }
                  value={nuevoDocUrlDrive}
                  onChange={val => {
                    setNuevoDocUrlDrive(val);
                    setErrorSubirDoc(null);
                  }}
                  placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                  helpText={
                    esContratoNuevo && nuevoDocModalidadContrato === 'escaneado'
                      ? 'Obligatorio para contratos escaneados. El sistema abrirá exclusivamente este enlace.'
                      : 'Pega el enlace de Google Drive institucional. Esto evita costos de almacenamiento de archivos en el aplicativo.'
                  }
                />
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Observaciones</label>
                <textarea
                  rows={2}
                  placeholder="Notas adicionales..."
                  value={nuevoDocObs}
                  onChange={e => setNuevoDocObs(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setModalSubirDoc(false);
                    setErrorSubirDoc(null);
                  }}
                  className="px-3 py-1.5 rounded border border-slate-300 text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-[#18235C] hover:bg-[#101740] text-white font-bold cursor-pointer"
                >
                  Guardar Documento
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Modal Preview Documento */}
      {docModalPreview && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#8FA7D6] max-w-lg w-full p-6 shadow-xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-sm text-[#18235C]">{docModalPreview.nombreArchivo}</h3>
              <button onClick={() => setDocModalPreview(null)} className="text-slate-400 hover:text-slate-600 font-bold">✕</button>
            </div>
            <div className="p-4 bg-slate-50 rounded-lg space-y-2 font-mono text-[11px]">
              <p><strong>Tipo:</strong> {obtenerEtiquetaTipoDocumento(docModalPreview)}</p>
              <p><strong>Fecha de Carga:</strong> {docModalPreview.fechaCarga}</p>
              <p><strong>Usuario Responsable:</strong> {docModalPreview.usuarioCarga}</p>
              <p><strong>Estado:</strong> {docModalPreview.estado}</p>
              {esEnlaceNubeReal(docModalPreview.urlArchivo) && !esContratoDigitalDocumento(docModalPreview) && (
                <p className="flex items-center gap-1.5 pt-1">
                  <strong>Enlace Nube:</strong>
                  <a
                    href={formatDriveViewUrl(docModalPreview.urlArchivo)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 hover:underline font-bold inline-flex items-center gap-1"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Ver en Google Drive</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </p>
              )}
              {docModalPreview.observaciones && <p><strong>Observaciones:</strong> {docModalPreview.observaciones}</p>}
            </div>
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2 pt-3 border-t border-slate-200">
              <div className="flex items-center gap-2 flex-wrap">
                {esAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const target = docModalPreview;
                        setDocModalPreview(null);
                        abrirModalEditarDoc(target);
                      }}
                      className="w-full sm:w-auto px-3 py-1.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-300 font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      title="Modificar este documento (Exclusivo Administrador)"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      <span>Modificar Documento</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = docModalPreview;
                        setDocModalPreview(null);
                        setDocAEliminar(target);
                        setMotivoEliminarDoc('Cargado erróneamente al expediente');
                      }}
                      className="w-full sm:w-auto px-3 py-1.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      title="Eliminar este documento cargado erróneamente"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar Documento</span>
                    </button>
                  </>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setDocModalPreview(null)}
                  className="px-3.5 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cerrar
                </button>
                {esContratoDigitalDocumento(docModalPreview) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDocModalPreview(null);
                      setModalFirmaContrato(true);
                    }}
                    className="px-3.5 py-1.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Ver Contrato Completo</span>
                  </button>
                )}
                {esEnlaceNubeReal(docModalPreview.urlArchivo) && !esContratoDigitalDocumento(docModalPreview) && (
                  <a
                    href={formatDriveViewUrl(docModalPreview.urlArchivo)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{esContratoEscaneadoDocumento(docModalPreview) ? 'Abrir Contrato Escaneado' : 'Abrir en Drive'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleDescargarDocumento(docModalPreview)}
                  className="px-4 py-1.5 rounded bg-[#18235C] hover:bg-[#101740] text-white font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {esContratoDigitalDocumento(docModalPreview)
                      ? 'Descargar Contrato (PDF)'
                      : esContratoEscaneadoDocumento(docModalPreview) && esEnlaceNubeReal(docModalPreview.urlArchivo)
                        ? 'Descargar / Ver Archivo'
                        : 'Descargar Ficha'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Eliminación de Documento Erróneo (Exclusivo Administrador) */}
      {docAEliminar && esAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-rose-300 max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs animate-scale-in">
            <div className="flex items-start gap-3 border-b border-rose-100 pb-3">
              <div className="p-2.5 rounded-full bg-rose-100 text-rose-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="font-extrabold text-base text-[#18235C]">
                  Eliminar Documento Cargado Erróneamente
                </h3>
                <p className="text-slate-500 text-[11px] mt-0.5">
                  Expediente Digital · Pestaña 11: Repositorio de Documentos Digitales
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocAEliminar(null)}
                disabled={eliminandoDoc}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 bg-rose-50/70 rounded-lg border border-rose-200 text-slate-700 space-y-2">
              <p className="text-xs font-semibold text-rose-900">
                Está a punto de eliminar el siguiente documento del expediente de <span className="font-bold">{empleado.nombre}</span>:
              </p>
              <div className="bg-white p-3 rounded-md border border-rose-200/80 space-y-1 font-mono text-[11px]">
                <p><strong className="text-slate-800">Tipo:</strong> <span className="text-[#18235C] font-semibold">{obtenerEtiquetaTipoDocumento(docAEliminar)}</span></p>
                <p><strong className="text-slate-800">Archivo:</strong> <span className="text-slate-900 break-all">{docAEliminar.nombreArchivo}</span></p>
                <p><strong className="text-slate-800">Fecha Carga:</strong> <span>{docAEliminar.fechaCarga}</span></p>
                {docAEliminar.usuarioCarga && (
                  <p><strong className="text-slate-800">Cargado por:</strong> <span>{docAEliminar.usuarioCarga}</span></p>
                )}
                {docAEliminar.observaciones && (
                  <p><strong className="text-slate-800">Observaciones:</strong> <span>{docAEliminar.observaciones}</span></p>
                )}
              </div>
              <div className="flex items-start gap-1.5 text-[11px] text-rose-800 pt-0.5">
                <span className="font-bold text-rose-700">⚠️ Aviso de Auditoría:</span>
                <span>Esta acción retirará el documento del repositorio digital. Se registrará automáticamente una anotación en la bitácora laboral para fines de trazabilidad de Talento Humano.</span>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Motivo de la Eliminación / Corrección *
              </label>
              <input
                type="text"
                value={motivoEliminarDoc}
                onChange={e => setMotivoEliminarDoc(e.target.value)}
                placeholder="Ej: Archivo erróneo / Soporte no corresponde a este colaborador"
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-rose-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDocAEliminar(null)}
                disabled={eliminandoDoc}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmarEliminarDoc}
                disabled={eliminandoDoc || !motivoEliminarDoc.trim()}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
              >
                {eliminandoDoc ? (
                  <span>Eliminando...</span>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Confirmar y Eliminar</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Modificar Documento del Repositorio (Exclusivo Administrador) */}
      {docAEditar && esAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-indigo-300 max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs animate-scale-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-start gap-3 border-b border-indigo-100 pb-3">
              <div className="p-2.5 rounded-full bg-indigo-100 text-indigo-700 shrink-0">
                <Edit className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="font-extrabold text-base text-[#18235C]">
                  Modificar Documento del Repositorio
                </h3>
                <p className="text-slate-500 text-[11px] mt-0.5">
                  Expediente Digital · Pestaña 11 · Exclusivo Administrador (Auditado en Bitácora)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDocAEditar(null)}
                disabled={guardandoEdicionDoc}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {errorEdicionDoc && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{errorEdicionDoc}</span>
              </div>
            )}

            <form onSubmit={handleGuardarEdicionDoc} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tipo de Documento *</label>
                  <select
                    value={editDocTipo}
                    onChange={e => {
                      const val = e.target.value;
                      setEditDocTipo(val);
                      setErrorEdicionDoc(null);
                      if (!esTipoContratoLaboral(val)) {
                        setEditDocModalidadContrato('');
                      }
                    }}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    {construirOpcionesTipoDocumentoExpediente(docAEditar.tipoDocumento).map(tipo => (
                      <option key={tipo} value={tipo}>
                        {tipo}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Estado del Documento *</label>
                  <select
                    value={editDocEstado}
                    onChange={e => setEditDocEstado(e.target.value as DocumentoExpedienteEmpleado['estado'])}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    {ESTADOS_DOCUMENTO_EXPEDIENTE.map(est => (
                      <option key={est} value={est}>
                        {est}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {esTipoContratoLaboral(editDocTipo) && (() => {
                const otroDigitalExiste = existeContratoDigitalEnExpediente(empleado.documentos || [], docAEditar);
                return (
                  <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/50 space-y-2">
                    <label className="block font-bold text-[#18235C]">
                      Modalidad del Contrato *
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label
                        className={`flex items-start gap-2 p-2.5 rounded-lg border transition-colors ${
                          otroDigitalExiste
                            ? 'bg-slate-100 border-slate-200 opacity-65 cursor-not-allowed'
                            : editDocModalidadContrato === 'digital'
                              ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-500 cursor-pointer'
                              : 'bg-white border-slate-300 hover:border-indigo-300 cursor-pointer'
                        }`}
                      >
                        <input
                          type="radio"
                          name="editDocModalidadContrato"
                          value="digital"
                          disabled={otroDigitalExiste}
                          checked={editDocModalidadContrato === 'digital'}
                          onChange={() => {
                            setEditDocModalidadContrato('digital');
                            setEditDocUrlDrive('');
                            setErrorEdicionDoc(null);
                          }}
                          className="mt-0.5"
                        />
                        <div>
                          <span className="font-bold text-[#18235C] block">Contrato Digital</span>
                          <span className="text-[10px] text-slate-600">
                            {otroDigitalExiste ? 'Ya existe otro contrato digital.' : 'Contrato vigente del sistema.'}
                          </span>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                          editDocModalidadContrato === 'escaneado'
                            ? 'bg-sky-50 border-sky-500 ring-1 ring-sky-500'
                            : 'bg-white border-slate-300 hover:border-sky-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="editDocModalidadContrato"
                          value="escaneado"
                          checked={editDocModalidadContrato === 'escaneado'}
                          onChange={() => {
                            setEditDocModalidadContrato('escaneado');
                            setErrorEdicionDoc(null);
                          }}
                          className="mt-0.5"
                        />
                        <div>
                          <span className="font-bold text-sky-900 block">Contrato Escaneado</span>
                          <span className="text-[10px] text-slate-600">Abre exclusivamente el enlace Drive.</span>
                        </div>
                      </label>
                    </div>
                  </div>
                );
              })()}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nombre del Archivo / Referencia *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Soporte_Afiliaciones_SS_2026.pdf"
                  value={editDocNombre}
                  onChange={e => setEditDocNombre(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha de Expedición (Opcional)</label>
                  <input
                    type="date"
                    value={editDocFechaExpedicion}
                    onChange={e => setEditDocFechaExpedicion(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha de Vencimiento (Opcional)</label>
                  <input
                    type="date"
                    value={editDocFechaVencimiento}
                    onChange={e => setEditDocFechaVencimiento(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              {esTipoContratoLaboral(editDocTipo) && editDocModalidadContrato === 'digital' ? (
                <div className="p-2.5 rounded-lg bg-indigo-50/60 border border-indigo-200 text-[11px] text-indigo-900">
                  No se requiere enlace externo: este registro apunta al contrato digital vigente del aplicativo.
                </div>
              ) : (
                <DriveLinkField
                  label={
                    esTipoContratoLaboral(editDocTipo) && editDocModalidadContrato === 'escaneado'
                      ? 'Enlace al Contrato Escaneado en Google Drive / Nube *'
                      : 'Enlace al Archivo en Google Drive / Nube'
                  }
                  value={editDocUrlDrive}
                  onChange={val => {
                    setEditDocUrlDrive(val);
                    setErrorEdicionDoc(null);
                  }}
                  placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                  helpText={
                    esTipoContratoLaboral(editDocTipo) && editDocModalidadContrato === 'escaneado'
                      ? 'Obligatorio para contratos escaneados. Al abrir o descargar se mostrará este enlace.'
                      : 'Actualice el enlace institucional de Google Drive si el archivo fue reemplazado en la nube.'
                  }
                />
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Observaciones</label>
                <textarea
                  rows={2}
                  placeholder="Notas adicionales sobre la actualización..."
                  value={editDocObs}
                  onChange={e => setEditDocObs(e.target.value)}
                  className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Motivo de la Modificación (Auditoría) *</label>
                <input
                  type="text"
                  required
                  value={motivoEditarDoc}
                  onChange={e => setMotivoEditarDoc(e.target.value)}
                  placeholder="Ej: Corrección de enlace Drive / Actualización de vigencia del soporte"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="p-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-[11px] text-indigo-900">
                <strong className="font-bold">Trazabilidad:</strong> Cada modificación quedará registrada automáticamente en la Pestaña 12 (Bitácora Laboral) con los valores anteriores y nuevos.
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setDocAEditar(null)}
                  disabled={guardandoEdicionDoc}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoEdicionDoc || !editDocNombre.trim() || !motivoEditarDoc.trim()}
                  className="px-4 py-2 rounded-lg bg-[#18235C] hover:bg-[#101740] disabled:opacity-50 text-white font-bold flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
                >
                  {guardandoEdicionDoc ? (
                    <span>Guardando...</span>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Guardar Cambios</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Tallas y Dotación (Art. 230 CST) */}
      {modalEditarDotacion && puedeEditarDotacion && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs animate-scale-in">
            <div className="flex items-start gap-3 border-b border-slate-100 pb-3">
              <div className="p-2.5 rounded-full bg-amber-100 text-amber-700 shrink-0">
                <Shirt className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="font-extrabold text-base text-[#18235C]">
                  Editar Tallas y Dotación / EPP
                </h3>
                <p className="text-slate-500 text-[11px] mt-0.5">
                  {empleado.nombre} · Art. 230 CST (cambio registrado en bitácora laboral)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalEditarDotacion(false)}
                disabled={guardandoDotacion}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {errorDotacion && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{errorDotacion}</span>
              </div>
            )}

            <form onSubmit={handleGuardarDotacion} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Camisa / Blusa *</label>
                  <select
                    value={editTallaCamisa}
                    onChange={e => setEditTallaCamisa(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-[#18235C] focus:ring-2 focus:ring-[#18235C] focus:outline-none"
                    required
                  >
                    {!TALLAS_CAMISA_DOTACION.includes(editTallaCamisa) && editTallaCamisa && (
                      <option value={editTallaCamisa}>{editTallaCamisa}</option>
                    )}
                    {TALLAS_CAMISA_DOTACION.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Pantalón *</label>
                  <select
                    value={editTallaPantalon}
                    onChange={e => setEditTallaPantalon(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-[#18235C] focus:ring-2 focus:ring-[#18235C] focus:outline-none"
                    required
                  >
                    {!TALLAS_PANTALON_DOTACION.includes(editTallaPantalon) && editTallaPantalon && (
                      <option value={editTallaPantalon}>{editTallaPantalon}</option>
                    )}
                    {TALLAS_PANTALON_DOTACION.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Calzado / Botas *</label>
                  <select
                    value={editTallaCalzado}
                    onChange={e => setEditTallaCalzado(e.target.value)}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-[#18235C] font-mono focus:ring-2 focus:ring-[#18235C] focus:outline-none"
                    required
                  >
                    {!TALLAS_CALZADO_DOTACION.includes(editTallaCalzado) && editTallaCalzado && (
                      <option value={editTallaCalzado}>{editTallaCalzado}</option>
                    )}
                    {TALLAS_CALZADO_DOTACION.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#18235C] mb-1">
                  Observaciones de Dotación / EPP (opcional)
                </label>
                <textarea
                  rows={3}
                  value={editObsDotacion}
                  onChange={e => setEditObsDotacion(e.target.value)}
                  placeholder="Ej: Requiere bota dieléctrica puntera composite, ajuste de manga larga, etc."
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-[#18235C] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalEditarDotacion(false)}
                  disabled={guardandoDotacion}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoDotacion}
                  className="px-4 py-2 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{guardandoDotacion ? 'Guardando...' : 'Guardar Tallas'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modales del Flujo de Vinculación y Contratación Laboral */}
      {modalDiligenciarHv && (
        <ModalDiligenciarHojaVida
          empleado={empleado}
          empresa={empresa || companySync?.empresa}
          onClose={() => setModalDiligenciarHv(false)}
          onGuardarHojaVida={async (empActualizado) => {
            if (onActualizarEmpleado) await onActualizarEmpleado(empActualizado);
            setModalDiligenciarHv(false);
          }}
          esVistaCandidato={esColaborador}
        />
      )}

      {modalDefinirContrato && (
        <ModalDefinirContratoVinculacion
          empleado={empleado}
          cargos={cargosEfectivos}
          areas={areasEfectivas}
          procesos={procesosEfectivos}
          centrosTrabajo={centrosTrabajo}
          empleados={empleadosEfectivos}
          empresa={empresa}
          onClose={() => setModalDefinirContrato(false)}
          onContratoDefinido={async (empActualizado) => {
            if (onActualizarEmpleado) await onActualizarEmpleado(empActualizado);
            setModalDefinirContrato(false);
          }}
        />
      )}

      {modalFirmaContrato && (
        <ModalFirmaContratoLaboral
          empleado={empleado}
          empresa={empresa}
          onClose={() => setModalFirmaContrato(false)}
          onContratoFirmado={async (empActualizado) => {
            if (onActualizarEmpleado) await onActualizarEmpleado(empActualizado);
            setModalFirmaContrato(false);
          }}
          esVistaCandidato={esColaborador}
        />
      )}

      {modalNotificacionesVinculacion && (
        <ModalVerNotificacionesVinculacion
          empleado={empleado}
          onClose={() => setModalNotificacionesVinculacion(false)}
        />
      )}
    </div>
  );
};
