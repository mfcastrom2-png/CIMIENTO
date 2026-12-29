/**
 * ============================================================================
 * ARQUITECTURA OFICIAL DEL SISTEMA: EMPRESA ÚNICA (SINGLE-TENANT)
 * ============================================================================
 * Cada despliegue de esta aplicación e instancia de base de datos Firestore
 * corresponde a una única empresa corporativa institucional (ej. CIMIENTO S.A.S.).
 *
 * En este modelo de Empresa Única:
 * - Toda la base de datos y colecciones operan para la entidad institucional única.
 * - La seguridad y reglas de acceso se rigen por Roles (RBAC: superadmin, admin_gh,
 *   responsable_sst, lider_area, empleado) y titularidad individual de datos
 *   (Habeas Data / Ley 1581 de 2012), sin requerir partición por tenant.
 * - Cualquier campo 'empresaId' opcional es de naturaleza referencial.
 * ============================================================================
 */

export type Role = 'admin' | 'empleado';

export type Modalidad = 'Presencial' | 'Remoto' | 'Híbrido';
export type EstadoFicha = 'Vigente' | 'Borrador' | 'En revisión';
export type Criticidad = 'Alta' | 'Media' | 'Baja';
export type NivelCompetencia = 'Básico' | 'Intermedio' | 'Alto';
export type TipoCompetencia = 'Corporativa' | 'Técnica';
export type TipoSolicitud = 'Vacaciones' | 'Permiso' | 'Licencia' | 'Incapacidad' | 'Cesantías' | 'Certificado';
export type EstadoSolicitud = 'Radicada' | 'En Revisión' | 'Aprobada' | 'Rechazada' | 'Requiere Corrección' | 'Autogenerada' | 'Pendiente';

export type TipoProceso = 'Estratégico' | 'Misional / Operativo' | 'Apoyo' | 'Control y Evaluación';

export interface ProcesoOrganizacion {
  id: string;
  empresaId?: string;
  codigo?: string;
  nombre: string;
  tipo: TipoProceso;
  objetivo?: string;
  liderCargoId?: string;
  liderNombre?: string;
}

export interface AreaOrganizacion {
  id: string;
  empresaId?: string;
  codigo?: string;
  nombre: string;
  procesoId?: string;
  procesoNombre?: string;
  lider?: string;
  liderCargoId?: string;
  descripcion?: string;
}

// 1. Identificación y estructura de cargo
export interface FuncionCargo {
  id: string;
  texto: string;
  condicion: string;
  resultado: string;
  criticidad: Criticidad;
  estado: string;
}

export interface ResponsabilidadCargo {
  id: string;
  categoria: 'Operativa' | 'Cliente' | 'Recursos' | 'Información' | 'Cumplimiento' | 'Calidad' | 'SST' | 'Seguridad' | 'Ambiental';
  descripcion: string;
}

export interface IndicadorCargo {
  id: string;
  nombre: string;
  formula: string;
  unidad: string; // '%', 'días', '$', etc.
  frecuencia: 'Mensual' | 'Trimestral' | 'Semestral' | 'Anual';
  pesoSugerido?: number; // p.ej. 15%
  meta?: string | number;
}

export interface AutoridadRelaciones {
  decide: string;
  aprueba: string;
  modifica: string;
  consulta: string;
  escala: string;
  supervisaA: string;
  coordinaCon: string;
  soportaA: string;
  recibeDe: string;
  entregaA: string;
  consultaA: string;
}

export interface CompetenciaCargo {
  id: string;
  nombre: string;
  tipo: TipoCompetencia;
  nivel: NivelCompetencia;
  conductas: string;
}

export interface RequisitosCargo {
  formacion: string;
  experiencia: string;
  conocimientos: string;
  certificaciones: string;
}

export interface NormativaItem {
  id: string;
  norma: string;
  tema: string;
  vigencia: string;
}

export interface CumplimientoCargo {
  sst: string;
  datos: string;
  normativa: NormativaItem[];
}

export interface DocumentoCargo {
  id: string;
  nombre: string;
}

export interface HistorialVersionCargo {
  id: string;
  version: string;
  fecha: string;
  motivo: string;
  responsable: string;
  aprobador: string;
}

export interface FichaCargo {
  identificacion: {
    codigo: string;
    familia: string;
    area: string;
    proceso: string;
    tipoVinculacion: string;
    modalidad: Modalidad;
    ubicacion: string;
    personalACargo: string;
    estado: EstadoFicha;
    version: string;
  };
  proposito: string;
  funciones: FuncionCargo[];
  responsabilidades: ResponsabilidadCargo[];
  indicadores: IndicadorCargo[];
  autoridad: {
    decide: string;
    aprueba: string;
    modifica: string;
    consulta: string;
    escala: string;
  };
  relaciones: {
    supervisaA: string;
    coordinaCon: string;
    soportaA: string;
    recibeDe: string;
    entregaA: string;
    consultaA: string;
  };
  competencias: CompetenciaCargo[];
  requisitos: RequisitosCargo;
  cumplimiento: CumplimientoCargo;
  documentos: DocumentoCargo[];
  historial: HistorialVersionCargo[];
}

export interface Cargo {
  id: string;
  empresaId?: string;
  nombre: string;
  reportaA: string | null;
  ficha: FichaCargo;
  areaId?: string;
  procesoId?: string;
  procesoNombre?: string;
  salarioReferencia?: number;
  nivel?: string;
}

export interface Familiar {
  nombre: string;
  parentesco: string;
  nacimiento: string;
}

export interface ContratoEmpleado {
  tipo: string;
  inicio: string;
  fin: string;
  salario: string;
}

// ==========================================
// SUB-ENTIDADES CONCEPTUALES DEL EMPLEADO (EXPEDIENTE DIGITAL)
// Persona → Empleado → Contrato → Cargo → Compensación → Seguridad Social → Documentos → Historial
// ==========================================

export interface PersonaEmpleado {
  tipoDocumento: string; // CC, CE, Pasaporte, PPT, PEP
  numeroDocumento: string;
  primerNombre: string;
  segundoNombre?: string;
  primerApellido: string;
  segundoApellido?: string;
  fechaNacimiento: string;
  lugarNacimiento?: string;
  nacionalidad: string;
  genero: string;
  estadoCivil: string;
  grupoSanguineo?: string;
  fotoUrl?: string;
}

export interface ContactoResidenciaEmpleado {
  direccion: string;
  departamento: string;
  ciudad: string;
  barrio?: string;
  codigoPostal?: string;
  telefonoFijo?: string;
  celular: string;
  correoPersonal: string;
  correoCorporativo?: string;
  contactoEmergenciaNombre: string;
  contactoEmergenciaParentesco: string;
  contactoEmergenciaTelefono: string;
}

export type EstadoColaborador =
  | 'Pre-selección'
  | 'Preingreso'
  | 'Activo'
  | 'Vacaciones'
  | 'Licencia'
  | 'Suspensión'
  | 'Inactivo'
  | 'Retirado';

export type EtapaVinculacion =
  | 'pre_seleccion'
  | 'hoja_vida_completada'
  | 'pendiente_firma_contrato'
  | 'contrato_firmado'
  | 'vinculado_activo';

export interface NotificacionVinculacion {
  id: string;
  fecha: string;
  destinatario: 'candidato' | 'administrador_gh';
  destinatarioNombre: string;
  destinatarioEmail: string;
  destinatarioTelefono?: string;
  tipo:
    | 'invitacion_hoja_vida'
    | 'hoja_vida_enviada'
    | 'contrato_listo_firma'
    | 'contrato_firmado'
    | 'bienvenida_activa';
  asunto: string;
  mensaje: string;
  leido: boolean;
  canal: 'Correo' | 'WhatsApp' | 'Portal';
  enlaceAccion?: string;
}

export type TipoNotificacionPWA =
  | 'nomina_desprendible'
  | 'manual_funciones'
  | 'capacitacion_sst'
  | 'solicitud_aprobada'
  | 'comunicado_general';

export interface NotificacionPWAColaborador {
  id: string;
  empleadoId?: string; // ID específico del empleado o 'todos' para difusión masiva
  empleadoNombre?: string;
  documentoEmpleado?: string;
  cargoId?: string;
  cargoNombre?: string;
  tipo: TipoNotificacionPWA;
  titulo: string;
  mensaje: string;
  fechaCreacion: string;
  leido: boolean;
  canal: 'push_pwa' | 'in_app' | 'mixto';
  estadoEnvioPush?: 'entregado' | 'pendiente' | 'no_soportado' | 'permiso_denegado';
  enlaceAccion?: string;
  periodoNomina?: string;
  versionManual?: string;
  metadatos?: Record<string, any>;
}

export interface ContratoLaboralDigital {
  id: string;
  codigoContrato: string;
  tipoContrato: string;
  cargoId?: string;
  cargoNombre: string;
  areaId?: string;
  areaNombre: string;
  procesoId?: string;
  procesoNombre?: string;
  centroTrabajoId?: string;
  centroTrabajoNombre?: string;
  jefeInmediatoId?: string;
  jefeInmediatoNombre?: string;
  salarioBasico: number;
  tipoSalario: string;
  aplicaAuxilioTransporte: boolean;
  fechaInicio: string;
  fechaFin?: string;
  duracionMeses?: number;
  periodoPruebaDias: number;
  jornadaLaboral: string;
  modalidadTrabajo: string;
  lugarTrabajo: string;
  clausulaConfidencialidad?: boolean;
  clausulaExclusividad?: boolean;
  firmaCandidatoUrl?: string;
  firmaCandidatoNombre?: string;
  firmaCandidatoDocumento?: string;
  firmaFechaHora?: string;
  hashSha256?: string;
  estado: 'Pendiente Firma' | 'Firmado' | 'Formalizado';
  observaciones?: string;
  /** Tipo de plantilla aplicada ('fijo' | 'indefinido' | 'obra_labor') al emitir el contrato. */
  plantillaTipo?: TipoPlantillaContrato;
  /** Versión congelada de la plantilla legal al generar/firmar (garantiza inmutabilidad histórica). */
  plantillaVersion?: number;
  /** Copia HTML sanitizada y renderizada de la plantilla aplicada (nunca se sobreescribe en contratos firmados). */
  plantillaHtmlSnapshot?: string;
}

export type TipoPlantillaContrato = 'fijo' | 'indefinido' | 'obra_labor';

export interface PlantillaContratoLaboral {
  id: TipoPlantillaContrato;
  tipo: TipoPlantillaContrato;
  titulo: string;
  descripcion: string;
  contenidoHtml: string;
  variablesUsadas: string[];
  version: number;
  activa: boolean;
  updatedAt: string;
  actualizadoPor?: string;
  baseLegal?: string;
}

export type TipoModificacionOtrosi =
  | 'salario'
  | 'cargo'
  | 'jornada'
  | 'modalidad'
  | 'lugar_trabajo'
  | 'prorroga'
  | 'tipo_contrato'
  | 'clausula_especial';

export interface CambiosEstructuradosOtrosi {
  nuevoSalario?: number;
  nuevoTipoSalario?: 'Ordinario' | 'Integral' | 'Por comisión' | string;
  nuevoAplicaAuxilioTransporte?: boolean;
  nuevoCargoId?: string;
  nuevoCargoNombre?: string;
  nuevaAreaId?: string;
  nuevaAreaNombre?: string;
  nuevaJornada?: string;
  nuevaModalidad?: 'Presencial' | 'Híbrida' | 'Trabajo remoto' | 'Teletrabajo' | string;
  nuevoLugarTrabajo?: string;
  nuevoTipoContrato?: string;
  nuevaFechaFin?: string;
  duracionProrrogaMeses?: number;
  clausulaEspecialTitulo?: string;
  clausulaEspecialTexto?: string;
}

export interface SnapshotDatosOtrosi {
  empleadorRazonSocial: string;
  empleadorNit: string;
  empleadorRepLegal: string;
  empleadorRepDoc: string;
  empleadorDomicilio: string;
  empleadorCiudad: string;
  empleadoNombre: string;
  empleadoTipoDocumento: string;
  empleadoDocumento: string;
  empleadoCargoActual: string;
  empleadoAreaActual: string;
  empleadoSalarioActual: number;
  empleadoTipoSalarioActual: string;
  empleadoJornadaActual: string;
  empleadoModalidadActual: string;
  empleadoLugarTrabajoActual: string;
  empleadoTipoContratoActual: string;
  empleadoFechaInicioActual: string;
  empleadoFechaFinActual?: string;
  codigoContratoBase: string;
}

export interface FirmaDigitalOtrosi {
  nombre: string;
  documento: string;
  cargo?: string;
  firmaUrl: string;
  fechaHora: string;
}

export type EstadoOtrosi = 'Borrador' | 'Pendiente de Firma' | 'Firmado' | 'Anulado';

export interface OtrosiContrato {
  id: string;
  codigoOtrosi: string;
  numeroOtrosi: number;
  empleadoId: string;
  empleadoNombre: string;
  empleadoDocumento: string;
  codigoContratoBase: string;
  fechaEmision: string;
  fechaVigencia: string;
  ciudadFirma: string;
  tiposModificacion: TipoModificacionOtrosi[];
  clausulasModificadas?: string;
  motivo: string;
  cambios: CambiosEstructuradosOtrosi;
  snapshotDatos: SnapshotDatosOtrosi;
  contenidoHtml: string;
  estado: EstadoOtrosi;
  firmaEmpleador?: FirmaDigitalOtrosi;
  firmaTrabajador?: FirmaDigitalOtrosi;
  hashSha256?: string;
  aplicadoAlExpediente: boolean;
  fechaAplicacionExpediente?: string;
  creadoPor?: string;
  actualizadoPor?: string;
  createdAt: string;
  updatedAt: string;
  motivoAnulacion?: string;
}

export interface FlujoVinculacionEmpleado {
  etapaActual: EtapaVinculacion;
  fechaRegistroCandidato: string;
  fechaHojaVidaCompletada?: string;
  fechaContratoGenerado?: string;
  fechaContratoFirmado?: string;
  fechaVinculacionFinalizada?: string;
  contratoDigital?: ContratoLaboralDigital;
  notificaciones: NotificacionVinculacion[];
  elementosExpedientePendientes?: {
    afiliacionEps: boolean;
    afiliacionPension: boolean;
    afiliacionArl: boolean;
    afiliacionCaja: boolean;
    examenIngresoSst: boolean;
    dotacionEpp: boolean;
    creacionUsuario: boolean;
  };
}

export interface DatosLaboralesEmpleado {
  codigoInterno: string;
  fechaIngreso: string;
  fechaInicioLaboral: string;
  areaId: string;
  areaNombre?: string;
  cargoId: string;
  cargoNombre?: string;
  jefeInmediatoId?: string;
  jefeInmediatoNombre?: string;
  centroCostos?: string;
  tipoContrato: string;
  fechaInicioContrato: string;
  fechaTerminacionContrato?: string;
  jornadaLaboral: string;
  modalidadTrabajo: 'Presencial' | 'Híbrida' | 'Trabajo remoto' | 'Teletrabajo';
  lugarTrabajo: string;
  nivelJerarquico?: string;
  subarea?: string;
  estado: EstadoColaborador;
}

export interface HistorialCargoEmpleado {
  id: string;
  cargoId: string;
  cargoNombre: string;
  areaNombre: string;
  fechaInicio: string;
  fechaFin?: string;
  motivoCambio: string;
  usuarioRegistro?: string;
}

export interface VigenciaSalarialEmpleado {
  id: string;
  salarioAnterior: number;
  nuevoSalario: number;
  tipoSalario: 'Ordinario' | 'Integral' | 'Por comisión' | string;
  fechaVigencia: string;
  fechaRegistro: string;
  motivoCambio: string;
  usuarioRegistro?: string;
  aplicaAuxilioTransporte: boolean;
}

export interface CompensacionEmpleado {
  salarioBasico: number;
  tipoSalario: 'Ordinario' | 'Integral' | 'Por comisión' | string;
  periodicidadPago: 'Quincenal' | 'Mensual';
  auxilioTransporte: boolean;
  bonificaciones?: number;
  comisiones?: number;
  otrosConceptosSalariales?: number;
  otrosConceptosNoSalariales?: number;
  formaPago: 'Transferencia bancaria' | 'Cheque' | 'Efectivo';
  banco: string;
  tipoCuenta: 'Ahorros' | 'Corriente';
  numeroCuenta: string;
  historialVigencias: VigenciaSalarialEmpleado[];
}

export interface SeguridadSocialEmpleado {
  eps: string;
  fondoPensiones: string;
  arl: string;
  nivelRiesgoArl?: 'I (0.522%)' | 'II (1.044%)' | 'III (2.436%)' | 'IV (4.350%)' | 'V (6.960%)';
  cajaCompensacion: string;
  fondoCesantias: string;
  fechaAfiliacion?: string;
  estadoAfiliacion?: 'Activa' | 'En trámite' | 'Retirada';
  tipoAfiliacion?: 'Cotizante Dependiente' | 'Aprendiz' | 'Practicante' | string;
}

export interface EstudioAcademicoEmpleado {
  id: string;
  nivelEducativo: 'Primaria' | 'Bachillerato' | 'Técnico' | 'Tecnólogo' | 'Profesional' | 'Especialización' | 'Maestría' | 'Doctorado' | string;
  programa: string;
  tituloObtenido: string;
  institucion: string;
  ciudad?: string;
  fechaInicio: string;
  fechaFin: string;
  fechaGraduacion?: string;
  estado: 'Graduado' | 'En curso' | 'Aplazado' | 'Incompleto';
  tarjetaProfesional?: string;
  soporteUrl?: string;
}

export interface ExperienciaLaboralEmpleado {
  id: string;
  empresa: string;
  cargo: string;
  fechaIngreso: string;
  fechaRetiro: string;
  mesesExperiencia?: number;
  funcionesPrincipales: string;
  tipoVinculo?: string;
  contactoReferencia?: string;
  soporteUrl?: string;
}

export interface ExamenOcupacionalEmpleado {
  id: string;
  fecha: string;
  tipoExamen: 'Ingreso' | 'Periódico' | 'Egreso' | 'Posincapacidad' | 'Reubicación' | string;
  entidadIps: string;
  conceptoAptitud: 'Apto' | 'Apto con recomendaciones' | 'Apto con restricciones' | 'No apto' | 'Pendiente' | string;
  restricciones?: string;
  recomendaciones?: string;
  fechaProximoExamen?: string;
  confidencialMedico: boolean;
  medicoEvaluador?: string;
  licenciaSst?: string;
  enfasisExamen?: string;
  estado?: 'Programado' | 'Realizado' | 'Pendiente' | 'Cancelado';
  observaciones?: string;
  empleadoId?: string;
  empleadoNombre?: string;
  cargoNombre?: string;
}

export interface TallasDotacionEmpleado {
  camisa?: string; // ej. 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'
  pantalon?: string; // ej. '28', '30', '32', '34', '36', '38', '40', '42'
  calzado?: string; // ej. '36', '37', '38', '39', '40', '41', '42', '43', '44', '45'
  observaciones?: string;
}

export interface InfoSstEmpleado {
  examenesOcupacionales?: ExamenOcupacionalEmpleado[];
  restriccionesActivas?: string;
  conceptoAptitudVigente?: 'Apto' | 'Apto con recomendaciones' | 'Apto con restricciones' | 'No apto' | 'Pendiente' | string;
  dotacionesEntregadasIds?: string[];
  capacitacionesCompletadasIds?: string[];
  incidentesRelacionadosIds?: string[];
  tallas?: TallasDotacionEmpleado;
}

export interface DocumentoExpedienteEmpleado {
  id: string;
  tipoDocumento:
    | 'Documento de Identidad'
    | 'Hoja de Vida'
    | 'Contrato Laboral'
    | 'Otrosí'
    | 'Certificado Académico'
    | 'Certificación Laboral'
    | 'Soporte de afiliaciones a SS'
    | 'Examen Ocupacional'
    | 'Certificación Bancaria'
    | 'Otro'
    | (string & {});
  nombreArchivo: string;
  fechaCarga: string;
  fechaExpedicion?: string;
  fechaVencimiento?: string;
  usuarioCarga?: string;
  urlArchivo: string;
  observaciones?: string;
  estado: 'Vigente' | 'Vencido' | 'Por Renovar';
  /** Distingue si un Contrato Laboral corresponde al contrato digital del sistema o a un archivo escaneado cargado por enlace. */
  modalidadContrato?: 'digital' | 'escaneado';
}

export interface EventoHistorialLaboral {
  id: string;
  fechaHora: string;
  usuario: string;
  accion:
    | 'CREACION'
    | 'CAMBIO_CARGO'
    | 'CAMBIO_SALARIO'
    | 'CAMBIO_CONTRATO'
    | 'CAMBIO_MODALIDAD'
    | 'CAMBIO_DATOS'
    | 'SUSPENSION'
    | 'VACACIONES'
    | 'LICENCIA'
    | 'REINTEGRO'
    | 'INACTIVACION'
    | 'RETIRO';
  titulo: string;
  motivo?: string;
  valorAnterior?: string;
  valorNuevo?: string;
}

export interface Empleado {
  id: string;
  empresaId?: string; // Referencial (Arquitectura Empresa Única)
  codigo?: string;
  codigoInterno?: string;
  nombre: string;
  documento: string;
  tipoDocumento?: string;
  email: string;
  telefono: string;
  cargoId: string;
  areaId?: string;
  formacion: string;
  experiencia: string;
  salarioBase?: number;
  contrato: ContratoEmpleado;
  familia: Familiar[];
  activo: boolean;
  estadoLaboral?: 'activo' | 'inactivo' | 'retirado' | EstadoColaborador;
  fechaRetiro?: string;
  motivoRetiro?: string;
  observacionesRetiro?: string;

  // Expediente Digital Normalizado en 10 Pestañas
  persona?: PersonaEmpleado;
  contacto?: ContactoResidenciaEmpleado;
  laboral?: DatosLaboralesEmpleado;
  historialCargos?: HistorialCargoEmpleado[];
  compensacion?: CompensacionEmpleado;
  seguridadSocial?: SeguridadSocialEmpleado;
  estudios?: EstudioAcademicoEmpleado[];
  experiencias?: ExperienciaLaboralEmpleado[];
  sst?: InfoSstEmpleado;
  dotacion?: TallasDotacionEmpleado;
  tallasDotacion?: TallasDotacionEmpleado;
  documentos?: DocumentoExpedienteEmpleado[];
  historialLaboral?: EventoHistorialLaboral[];
  saldoInicial?: SaldoInicialEmpleadoNomina;
  vinculacion?: FlujoVinculacionEmpleado;
}

export interface Solicitud {
  id: string;
  empresaId?: string; // Referencial (Arquitectura Empresa Única)
  empresaNombre?: string;
  sedeTrabajo?: string;
  empleadoId: string;
  empleadoNombre?: string;
  empleadoDocumento?: string;
  empleadoEmail?: string;
  cargoNombre?: string;
  tipo: TipoSolicitud;
  inicio: string;
  fin: string;
  motivo: string;
  estado: EstadoSolicitud;
  decisorId: string | null;
  fechaDecision: string | null;
  comentario: string;
  fechaCreacion?: string;

  // CAMPOS NORMADOS COLOMBIA (CST & LEYES VIGENTES)
  // 1. Cesantías (Retiro Parcial de Cesantías Ley 50/90 & Dec 1072/15)
  subtipoCesantias?:
    | 'Vivienda - Compra / Lote'
    | 'Vivienda - Construcción / Mejora'
    | 'Liberación de Gravámenes / Hipoteca'
    | 'Educación Superior / Técnica / Tecnológica'
    | 'Acciones del Estado';
  montoSolicitadoCOP?: number;

  // 2. Licencias de Ley (CST & Leyes especiales)
  subtipoLicencia?:
    | 'Maternidad (18 semanas - Ley 2114)'
    | 'Paternidad (2 semanas - Ley 2114)'
    | 'Luto (5 días hábiles - Ley 1280)'
    | 'Calamidad Doméstica (Remunerada)'
    | 'Sufragio / Voto (Media jornada - Ley 403)';

  // 3. Permisos Remunerados con exclusión de Festivos/Fines de Semana
  diasCantidad?: number;
  diasFestivosInvolucrados?: string[];

  // 4. Certificados Laborales (Evasión de aprobación humana / Autogenerados)
  subtipoCertificado?: 'Bancario' | 'Arrendamiento' | 'Trámite Personal' | 'Entidad Específica';
  entidadDestino?: string;
  codigoVerificacionCertificado?: string;
  certificadoGeneradoData?: any;

  // Soportes y Trazabilidad en Google Drive / Buzón RRHH
  soporteUrlDrive?: string;
  observacionRRHH?: string;
  historialRespuestas?: {
    fecha: string;
    usuarioNombre: string;
    estadoAnterior: string;
    estadoNuevo: string;
    comentario: string;
  }[];
}

export interface PreguntaEncuesta {
  id: string;
  texto: string;
  tipo: 'escala' | 'texto';
}

export interface RespuestaEncuesta {
  empleadoId: string;
  [key: string]: string;
}

export interface Encuesta {
  id: string;
  titulo: string;
  preguntas: PreguntaEncuesta[];
  respuestas: RespuestaEncuesta[];
}

// ==========================================
// MODELO DE EVALUACIÓN DE DESEMPEÑO (100 PTS)
// Según documento técnico:
// Componente 1: Resultados del cargo (50%)
// Componente 2: Competencias (25%)
// Componente 3: Responsabilidades y Cumplimiento (15%)
// Componente 4: Desarrollo y Mejora (10%)
// ==========================================

export type NivelCumplimiento = 1 | 2 | 3 | 4 | 5;

export interface ItemResultadoEvaluacion {
  id: string;
  indicadorNombre: string;
  formula: string;
  unidad: string;
  meta: number;
  resultadoReal: number;
  evidencia: string; // ej. "Reporte OT-2026-09"
  peso: number; // Porcentaje del componente, ej. 15%
  nivelCalculado: NivelCumplimiento; // 1: <70%, 2: 70-89%, 3: 90-99%, 4: 100-109%, 5: >=110%
  puntajePonderado: number; // Aporte al subtotal de 50 pts
  observacion?: string;
}

export interface ItemCompetenciaEvaluacion {
  id: string;
  competenciaNombre: string;
  tipo: TipoCompetencia;
  nivelRequerido: NivelCompetencia;
  calificacionNivel: NivelCumplimiento; // 1 a 5 según conductas observables
  conductaObservable: string; // Descripción del comportamiento manifestado
  evidencia: string; // Obligatorio según modelo técnico (ej. caso PQR, orden, acta)
  observacion: string;
}

export interface ComponenteCumplimientoEvaluacion {
  cumplimientoProcedimientos: { nivel: NivelCumplimiento; evidencia: string; peso: 4 };
  sgSst: { 
    nivel: NivelCumplimiento; 
    evidencia: string; 
    peso: 4; 
    usaEpp: boolean;
    reportaCondiciones: boolean;
    cumpleTrabajoSeguro: boolean;
    participaCapacitaciones: boolean;
  };
  gestionInformacion: { nivel: NivelCumplimiento; evidencia: string; peso: 3 };
  cumplimientoAdministrativo: { nivel: NivelCumplimiento; evidencia: string; peso: 2 };
  convivenciaConducta: { nivel: NivelCumplimiento; evidencia: string; peso: 2 };
  totalObtenido: number; // Hasta 15 pts
}

export interface ComponenteDesarrolloEvaluacion {
  cumplimientoPlanAnterior: { nivel: NivelCumplimiento; detalle: string; peso: 4 };
  aprendizajeCapacitacion: { nivel: NivelCumplimiento; detalle: string; peso: 3 };
  iniciativasMejora: { nivel: NivelCumplimiento; detalle: string; peso: 3 }; // ej. aportó checklist que redujo reprocesos
  totalObtenido: number; // Hasta 10 pts
}

export type EstadoEvaluacion = 
  | 'BORRADOR'
  | 'AUTOEVALUACION'
  | 'EVALUACION_JEFE'
  | 'VALIDACION'
  | 'RETROALIMENTACION'
  | 'PLAN_DESARROLLO'
  | 'APROBADA'
  | 'CERRADA';

export type ClasificacionDesempeno = 
  | 'Excepcional'    // 90-100
  | 'Sobresaliente'  // 80-89
  | 'Satisfactorio'  // 70-79
  | 'En desarrollo'  // 60-69
  | 'Crítico';        // <60

export interface ItemPlanDesarrollo {
  id: string;
  competenciaOIndicador: string;
  brechaDetectada: string;
  causaRaiz: string;
  accionPropuesta: string; // Capacitación, coaching, reentrenamiento, etc.
  responsable: string;
  fechaCompromiso: string;
  evidenciaEsperada: string;
  estado: 'Pendiente' | 'En curso' | 'Cumplido';
}

export interface PonderacionMultifuente {
  jefePeso: number; // ej. 60
  autoevaluacionPeso: number; // ej. 10
  paresPeso: number; // ej. 15
  clientesPeso: number; // ej. 15
}

export interface SesgoDetectado {
  tipo: 'FaltaEvidencia' | 'EfectoHalo' | 'Indulgencia' | 'InconsistenciaFormula';
  mensaje: string;
  severidad: 'alta' | 'media' | 'baja';
}

export interface EvaluacionDesempeno {
  id: string;
  empresaId?: string;
  empleadoId: string;
  cargoId: string;
  periodo: string; // ej. "2026 - S1"
  evaluadorId: string;
  fechaCreacion: string;
  fechaCierre?: string;
  estado: EstadoEvaluacion;
  multifuente: PonderacionMultifuente;

  // 4 Componentes técnicos (100 pts)
  resultados: ItemResultadoEvaluacion[]; // Hasta 50 pts
  competencias: ItemCompetenciaEvaluacion[]; // Hasta 25 pts
  cumplimiento: ComponenteCumplimientoEvaluacion; // Hasta 15 pts
  desarrollo: ComponenteDesarrolloEvaluacion; // Hasta 10 pts

  // Puntuaciones
  subtotalResultados: number; // / 50
  subtotalCompetencias: number; // / 25
  subtotalCumplimiento: number; // / 15
  subtotalDesarrollo: number; // / 10
  puntajeFinal: number; // / 100
  clasificacion: ClasificacionDesempeno;

  // Auditoría y asistencia de IA
  sesgosYAlertas: SesgoDetectado[];
  retroalimentacionTexto: string;
  planDesarrollo: ItemPlanDesarrollo[];
  historialCambios: {
    fecha: string;
    usuario: string;
    accion: string;
    estadoAnterior: string;
    estadoNuevo: string;
  }[];
}

// ==========================================
// 1. MÓDULO DE NÓMINA Y PRESTACIONES SOCIALES (COLOMBIA)
// Normatividad: Código Sustantivo del Trabajo (CST), Ley 100/93,
// Ley 1607/12, Ley 1819/16, Ley 2101/21 y decretos reglamentarios
// ==========================================

export type ClaseRiesgoARL = 'I' | 'II' | 'III' | 'IV' | 'V';

export interface ParametrosLegalesNomina {
  anoVigencia: number;
  smmlv: number; // Salario Mínimo Mensual Legal Vigente
  auxilioTransporte: number; // Auxilio Legal de Transporte
  uvt: number; // Unidad de Valor Tributario
  topeSmmlvAuxilioTransporte: number; // Máximo 2 SMMLV
  topeSmmlvExoneracionParafiscales: number; // Menor a 10 SMMLV (Art 114-1 ET)
  pctSaludEmpleado: number; // 4.0%
  pctPensionEmpleado: number; // 4.0%
  pctSaludEmpleador: number; // 8.5% (exonerable)
  pctPensionEmpleador: number; // 12.0%
  tarifasARL: Record<ClaseRiesgoARL, number>; // I: 0.522%, II: 1.044%, III: 2.436%, IV: 4.350%, V: 6.960%
  pctCajaCompensacion: number; // 4.0%
  pctSena: number; // 2.0% (exonerable)
  pctIcbf: number; // 3.0% (exonerable)
  pctCesantias: number; // 8.33%
  pctInteresesCesantias: number; // 1.0% mensual / 12% anual
  pctPrimaServicios: number; // 8.33%
  pctVacaciones: number; // 4.17%
  horasSemanalesJornada?: number; // p.ej. 42h (Ley 2101 de 2021)
  horasMensualesJornada?: number; // Jornada comercial mensual Ley 2101/21 (210 horas en 2026 para 42h/semana)
  factorRecargoNocturno?: number; // 0.35 (35%)
  factorExtraDiurna?: number; // 1.25 (125% - recargo 25%)
  factorExtraNocturna?: number; // 1.75 (175% - recargo 75%)
  factorDominicalFestivoDiurno?: number; // 1.75 (175% - recargo 75%)
  factorDominicalFestivoNocturno?: number; // 2.10 (210% - recargo 110%)
  exoneradoParafiscalesLey1607?: boolean; // Exoneración general si aplica Art 114-1 ET
}

export interface ReservaProvisionEmpleado {
  empleadoId: string;
  empleadoNombre: string;
  cargoNombre: string;
  salarioBasico: number;
  basePrestaciones: number;
  baseVacaciones: number;
  mesesAcumuladosAno: number;
  diasAcumuladosAno: number;
  cesantiasMes: number;
  interesesCesantiasMes: number;
  primaServiciosMes: number;
  vacacionesMes: number;
  totalProvisionesMes: number;
  cesantiasAcumuladas: number;
  interesesCesantiasAcumulados: number;
  primaServiciosAcumulada: number;
  vacacionesAcumuladas: number;
  totalPasivoAcumulado: number;
  pensionPatronalMes: number;
  saludPatronalMes: number;
  arlMes: number;
  cajaCompensacionMes: number;
  senaMes: number;
  icbfMes: number;
  totalCargaPatronalMes: number;
  totalCostoEmpresaMes: number;
}

export interface NovedadNominaEmpleado {
  diasTrabajados: number; // 30 días base mes comercial
  horasExtrasDiurnas: number; // Recargo 25%
  horasExtrasNocturnas: number; // Recargo 75%
  horasFestivasDiurnas: number; // Recargo 75% o 100%
  horasFestivasNocturnas: number; // Recargo 110% o 150%
  recargoNocturnoOrdinario: number; // Recargo 35%
  bonificacionesSalariales: number;
  bonificacionesNoSalariales: number;
  comisiones: number;
  incapacidadDias: number;
  licenciaRemuneradaDias: number;
  prestamosYDeducciones: number;
  otrasDeduccionesTexto?: string;
}

export interface DetalleDevengado {
  salarioBasico: number;
  salarioProporcional: number;
  auxilioTransporte: number;
  valorHorasExtrasYRecargos: number;
  bonificacionesYComisiones: number;
  totalDevengado: number;
}

export interface DetalleDeducciones {
  saludEmpleado: number; // 4%
  pensionEmpleado: number; // 4%
  fondoSolidaridadPensional: number; // 1% - 2% si > 4 SMMLV
  retencionFuente: number;
  prestamosOtrasDeducciones: number;
  totalDeducciones: number;
}

export interface DetalleAportesEmpresa {
  saludEmpleador: number; // 8.5% o 0 si exonerado
  pensionEmpleador: number; // 12%
  arl: number; // Tarifa según clase
  tarifaArlAplicada: number;
  cajaCompensacion: number; // 4%
  sena: number; // 2% o 0 si exonerado
  icbf: number; // 3% o 0 si exonerado
  totalSeguridadSocialYParafiscales: number;
  exoneradoArt114_1: boolean;
}

export interface DetalleProvisionesPrestaciones {
  cesantias: number; // 8.33%
  interesesCesantias: number; // 1%
  primaServicios: number; // 8.33%
  vacaciones: number; // 4.17%
  totalProvisiones: number;
}

export interface LiquidacionEmpleadoNomina {
  empleadoId: string;
  empleadoNombre: string;
  empleadoDocumento: string;
  cargoNombre: string;
  tipoContrato: string;
  claseRiesgoARL: ClaseRiesgoARL;
  salarioBasicoPactado: number;
  tieneDerechoAuxilioTransporte: boolean;
  novedades: NovedadNominaEmpleado;
  devengados: DetalleDevengado;
  deducciones: DetalleDeducciones;
  netoAPagar: number;
  aportesEmpresa: DetalleAportesEmpresa;
  provisiones: DetalleProvisionesPrestaciones;
  costoTotalEmpresa: number;
}

export interface PeriodoNomina {
  id: string;
  empresaId?: string;
  codigoPeriodo: string; // ej. "2026-03"
  nombre: string; // "Nómina Mensual Marzo 2026"
  mes: number;
  ano: number;
  tipoPeriodo: 'Mensual' | 'Primera Quincena' | 'Segunda Quincena';
  tipo?: 'Mensual' | 'Primera Quincena' | 'Segunda Quincena';
  fechaInicio: string;
  fechaFin: string;
  fechaPago: string;
  estado: 'Borrador' | 'Liquidada' | 'Pagada';
  liquidaciones: LiquidacionEmpleadoNomina[];
  totales: {
    totalDevengado: number;
    totalDeducciones: number;
    totalNetoPagar: number;
    totalSeguridadSocialEmpresa: number;
    totalParafiscalesEmpresa: number;
    totalProvisionesPrestaciones: number;
    costoGranTotalEmpresa: number;
  };
}

export interface SimulacionLiquidacionDefinitiva {
  empleadoId: string;
  fechaIngreso: string;
  fechaRetiro: string;
  motivoRetiro: 'Renuncia voluntaria' | 'Despido con justa causa' | 'Despido sin justa causa' | 'Terminación contrato término fijo' | 'Mutuo acuerdo';
  salarioBase: number;
  incluyeAuxilioTransporte: boolean;
  diasTrabajadosPeriodoActual: number;
  diasTotalesLaborados: number;
  cesantiasPendientes: number;
  interesesCesantiasPendientes: number;
  primaServiciosPendiente: number;
  vacacionesPendientesDias: number;
  valorVacacionesPendientes: number;
  indemnizacionDespidoInjusto: number; // Art 64 CST
  totalLiquidacionDefinitiva: number;
}

export interface CalculoPrimaSemestralResult {
  empleadoId: string;
  empleadoNombre: string;
  documento: string;
  cargoNombre: string;
  tipoContrato: string;
  esSalarioIntegral: boolean;
  semestre: 1 | 2;
  ano: number;
  diasLaboradosSemestre: number;
  salarioBasico: number;
  promedioComisionesYRecargos: number;
  tieneDerechoAuxilioTransporte: boolean;
  auxilioTransporte: number;
  baseSalarioPromedio: number;
  primaSemestralCausada: number;
  primaMensualProvision: number;
  diasEquivalentesPrima: number;
  fechaPagoLimite: string;
}

export interface CalculoCesantiasResult {
  empleadoId: string;
  empleadoNombre: string;
  documento: string;
  cargoNombre: string;
  tipoContrato: string;
  esSalarioIntegral: boolean;
  ano: number;
  mes: number;
  diasLaboradosAno: number;
  salarioBasico: number;
  promedioComisionesYRecargos: number;
  tieneDerechoAuxilioTransporte: boolean;
  auxilioTransporte: number;
  baseSalarioCesantias: number;
  provisionMensualCesantias: number;
  provisionMensualIntereses: number;
  cesantiasAcumuladasYTD: number;
  interesesCesantiasAcumuladosYTD: number;
  fondoCesantias: string;
  fechaLimiteConsignacionFondo: string;
  fechaLimitePagoIntereses: string;
}

export interface CalculoVacacionesResult {
  empleadoId: string;
  empleadoNombre: string;
  documento: string;
  cargoNombre: string;
  tipoContrato: string;
  esSalarioIntegral: boolean;
  ano: number;
  mes: number;
  diasLaboradosAno: number;
  salarioBasico: number;
  baseSalarioVacaciones: number;
  diasCausadosMes: number;
  diasCausadosAno: number;
  diasDisfrutadosHistorico: number;
  diasPendientesDisfrute: number;
  provisionMensualVacaciones: number;
  vacacionesAcumuladasYTD: number;
  fechaIngreso: string;
}

// ==========================================
// 2. MÓDULO DE SG-SST (RESOLUCIÓN 0312 DE 2019 - 21 ESTÁNDARES MÍNIMOS)
// Para empresas de 11 a 50 trabajadores clasificadas en Riesgo I, II o III
// ==========================================

export type CicloPHVA = 'Planear' | 'Hacer' | 'Verificar' | 'Actuar';
export type EstadoEstandar = 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA_JUSTIFICADO';

export interface EstandarMinimoSST {
  id: string; // ej. "1.1.1"
  numeral: string;
  ciclo: CicloPHVA;
  categoria: string; // "I. Recursos", "II. Gestión Integral", etc.
  itemEstandar: string;
  pesoPorcentual: number; // Suma total = 100.0%
  criterioResolucion0312: string;
  modoVerificacion: string;
  estado: EstadoEstandar;
  evidenciaRegistrada: string;
  fechaVerificacion: string;
  responsableVerificacion: string;
  observaciones: string;
  planMejoraAccion?: string;
  planMejoraFecha?: string;
  planMejoraResponsable?: string;
}

export interface PeligroRiesgoGTC45 {
  id: string;
  proceso: string;
  areaId?: string;
  areaNombre?: string;
  cargoId?: string;
  cargoNombre?: string;
  cargosExpuestosIds?: string[];
  cargosExpuestosNombres?: string[];
  numeroExpuestos?: number;
  peorConsecuencia?: string;
  requisitoLegal?: boolean;
  requisitoLegalDetalle?: string;
  fechaEvaluacion?: string;
  responsableEvaluacion?: string;
  zonaLugar: string;
  actividad: string;
  rutinaria: boolean;
  clasificacionPeligro: 'Biológico' | 'Físico' | 'Químico' | 'Psicosocial' | 'Biomecánico' | 'Condiciones de Seguridad' | 'Fenómenos Naturales' | string;
  descripcionPeligro: string;
  efectosPosibles: string;
  controlesExistentes: {
    fuente: string;
    medio: string;
    individuo: string;
  };
  nivelDeficiencia: number; // 0, 2, 6, 10
  nivelExposicion: number; // 1, 2, 3, 4
  nivelProbabilidad: number; // ND * NE
  interpretacionProbabilidad: 'Baja' | 'Media' | 'Alta' | 'Muy Alta' | string;
  nivelConsecuencia: number; // 10, 25, 60, 100
  nivelRiesgo: number; // NP * NC
  interpretacionRiesgo: 'I' | 'II' | 'III' | 'IV' | string;
  aceptabilidadRiesgo: 'No Aceptable' | 'No Aceptable o Aceptable con Control Específico' | 'Mejorable' | 'Aceptable' | string;
  medidasIntervencion: {
    eliminacion: string;
    sustitucion: string;
    controlesIngenieria: string;
    controlesAdministrativos: string;
    epp: string;
  };
}

export interface ActaComiteSST {
  id: string;
  tipo: 'COPASST' | 'Comité de Convivencia' | 'Brigada de Emergencia';
  numeroActa: string;
  fecha: string;
  lugar: string;
  asistentes: string[];
  temasTratados: string;
  compromisos: {
    tarea: string;
    responsable: string;
    fechaLimite: string;
    estado: 'Pendiente' | 'En proceso' | 'Cumplido';
  }[];
}

export interface EstadisticaSiniestralidadSST {
  mesAno: string;
  numeroTrabajadores: number;
  horasHombreTrabajadas: number;
  accidentesTrabajo: number;
  diasIncapacidadAT: number;
  enfermedadesLaborales: number;
  diasIncapacidadEL: number;
  indiceFrecuenciaAT: number; // (AT * 240.000) / HHT
  indiceSeveridadAT: number; // (Días * 240.000) / HHT
  mortalidad: number;
  tasaAusentismoPct: number;
}

// ==========================================
// 3. MÓDULO DE PLAN DE CAPACITACIONES
// Con asignación por cargos, control de asistencia,
// y evaluación de conocimiento previa por el administrador
// ==========================================

export type TipoCapacitacion =
  | 'SST'
  | 'Técnica'
  | 'Habilidades Blandas'
  | 'Normativa y Cumplimiento'
  | 'Gestión Operativa'
  | string;
export type ModalidadCapacitacion = 'Presencial' | 'Virtual sincrónica' | 'Virtual asincrónica' | 'Mixta' | 'Asincrónica';

export interface PreguntaExamenCapacitacion {
  id: string;
  enunciado: string;
  opciones: string[];
  opcionCorrectaIndice: number; // 0, 1, 2, 3
  explicacionRespuesta: string;
  puntos: number;
}

export type PreguntaExamen = PreguntaExamenCapacitacion;

export interface ExamenConocimientoCapacitacion {
  id: string;
  titulo: string;
  instrucciones: string;
  notaMinimaAprobatoria: number; // e.g. 80 sobre 100
  tiempoLimiteMinutos?: number;
  preguntas: PreguntaExamenCapacitacion[];
}

export interface RegistroParticipanteCapacitacion {
  empleadoId: string;
  cargoId: string;
  asistenciaConfirmada: boolean;
  fechaHoraAsistencia?: string;
  fechaAsistencia?: string;
  firmaOConfirmacionTexto?: string;
  evaluacionPresentada: boolean;
  fechaHoraEvaluacion?: string;
  fechaEvaluacion?: string;
  respuestasEmpleado?: number[]; // Índices de respuestas seleccionadas
  puntajeObtenido?: number; // 0 a 100
  calificacionObtenida?: number;
  aprobado?: boolean;
  aprobada?: boolean;
  intentosRealizados?: number;
  retroalimentacion?: string;
  codigoCertificado?: string;
}

export interface Capacitacion {
  id: string;
  codigo: string; // ej. "CAP-2026-001"
  titulo: string;
  objetivo: string;
  tipo: TipoCapacitacion;
  facilitador: string;
  entidadFacilitadora?: string;
  duracionHoras: number;
  modalidad: ModalidadCapacitacion;
  fechaProgramada: string;
  horaInicio: string;
  lugarOEnlace: string;
  cargosAsignados: string[]; // IDs de los cargos o ['TODOS']
  estado: 'Programada' | 'En ejecución' | 'Finalizada' | 'Cancelada';
  examenConocimiento: ExamenConocimientoCapacitacion;
  participantes: RegistroParticipanteCapacitacion[];
}

// ==========================================
// 4. MÓDULO DE GESTIÓN DE USUARIOS Y ACCESOS
// ==========================================

export type RolSistema = 'superadmin' | 'admin_gh' | 'lider_area' | 'responsable_sst' | 'asesor_externo' | 'empleado';
export type EstadoUsuario = 'activo' | 'inactivo' | 'bloqueado';

export interface PermisoSistema {
  id: string;
  modulo: string;
  descripcion: string;
}

export interface UsuarioSistema {
  id: string;
  nombre: string;
  documento: string;
  email: string;
  rol: RolSistema;
  empresaId?: string; // Referencial (Arquitectura Empresa Única)
  empleadoId?: string; // Vinculación con registro de empleado
  cargoNombre?: string;
  estado: EstadoUsuario;
  ultimoAcceso: string;
  fechaCreacion: string;
  dobleFactorHabilitado: boolean;
  requiereCambioPassword?: boolean;
  password?: string; // Solo volátil en memoria durante el despacho inicial; NUNCA persistido en Firestore
  permisos: string[]; // IDs de módulos autorizados: 'estructura', 'cargos', 'empleados', 'evaluaciones', 'solicitudes', 'capacitaciones', 'sst', 'nomina', 'usuarios', 'documentos'
}

export interface LogAuditoriaUsuario {
  id: string;
  usuarioId: string;
  usuarioNombre: string;
  accion: string;
  modulo: string;
  ip: string;
  fechaHora: string;
  tipo: 'INFO' | 'SEGURIDAD' | 'MODIFICACION';
}

// ==========================================
// 5. VOTACIONES COPASST Y COMITÉ DE CONVIVENCIA
// Conforme a Res. 2013/1986, Res. 652/2012 y Res. 0312/2019
// ==========================================

export type TipoComiteEleccion = 'COPASST' | 'Comité de Convivencia';
export type EstadoVotacion = 'Configuracion' | 'Abierta' | 'Cerrada' | 'Escrutada';

export interface CandidatoVotacion {
  id: string;
  nombre: string;
  cargo: string;
  documento: string;
  empleadoId: string;
  numeroTarjeton: number;
  propuesta: string;
  foto?: string;
  votosObtenidos: number;
  esPrincipal?: boolean;
  esSuplente?: boolean;
}

export interface ProcesoVotacionSST {
  id: string;
  tipo: TipoComiteEleccion;
  titulo: string;
  periodo: string; // ej. "2026 - 2028"
  fechaApertura: string;
  fechaCierre: string;
  estado: EstadoVotacion;
  censoElectoralTotal: number; // Total trabajadores habilitados
  candidatos: CandidatoVotacion[];
  votosEnBlanco: number;
  totalVotosEmitidos: number;
  votantesRegistrados: {
    empleadoId: string;
    fechaHoraVoto: string;
    codigoCertificado: string;
  }[];
  juradosElectorales: string[];
  actaApertura?: string;
  actaCierreEscrutinio?: string;
}

export interface CertificadoVotoEmpleado {
  codigoCertificado: string;
  procesoId: string;
  tipoProceso: TipoComiteEleccion;
  periodo: string;
  empleadoId: string;
  empleadoNombre: string;
  empleadoDocumento: string;
  fechaHoraVoto: string;
  mesaVotacion: string;
}

// ==========================================
// 6. CUADRO DE CONTROL DE VACACIONES Y NOVEDADES
// Conforme al Art. 186 y siguientes del Código Sustantivo del Trabajo
// ==========================================

/**
 * Saldo Inicial Integral de Nómina y Empleado
 * Permite cargar cortes contables y prestaciones acumuladas previas a la entrada en vigencia del sistema
 */
export interface SaldoInicialEmpleadoNomina {
  id: string; // ej. "saldo-1020892411"
  empleadoId?: string; // ID interno si existe en el censo
  documento: string; // Cédula de ciudadanía o extranjería (clave unívoca de cruce)
  nombreCompleto: string;
  cargoNombre?: string;
  fechaIngreso?: string;
  fechaCorteSaldos: string; // ej. "2025-12-31" o "2026-02-28"

  // Datos contractuales y salariales de inicio de producción
  salarioBasico?: number;
  tipoSalario?: 'Ordinario' | 'Integral' | 'Por comisión' | string;
  tipoContrato?: string;
  diasTrabajadosAnoActual?: number;

  // Afiliaciones a Seguridad Social
  eps?: string;
  fondoPensiones?: string;
  arl?: string;
  cajaCompensacion?: string;
  fondoCesantias?: string;

  // 1. Prestaciones Sociales y Pasivos Laborales Acumulados (CST)
  vacacionesDiasPendientes: number; // Días de vacaciones acumulados pendientes de disfrutar (Art. 186 CST)
  vacacionesValorAcumuladoCOP: number; // Provisión o valor acumulado de vacaciones pendientes
  provisionMensualVacacionesCOP?: number; // Provisión mensual de vacaciones: 4.17% del salario básico (Art. 186 y 192 CST)
  cesantiasSaldoAcumuladoCOP: number; // Saldo de cesantías acumuladas pendientes de liquidar o consignar (Art. 249 CST)
  provisionMensualCesantiasCOP?: number; // Provisión mensual de cesantías: 8.33% de la base computable
  interesesCesantiasAcumuladoCOP: number; // Saldo de intereses a cesantías acumulados pendientes (Ley 52/1975 - 12% anual)
  provisionMensualInteresesCOP?: number; // Provisión mensual de intereses a cesantías: 1.0% mensual
  totalPasivosLaboralesCOP?: number; // Pasivo laboral consolidado total (Vacaciones + Cesantías + Intereses + Prima)
  totalProvisionMensualPrestacionesCOP?: number; // Provisión mensual consolidada total de prestaciones (21.83%)

  // Prima de Servicios (Art. 306 CST & Ley 1788/2016 - Pago semestral: Junio y Diciembre)
  semestrePrimaActual?: '1er Semestre (Ene - Jun)' | '2do Semestre (Jul - Dic)';
  primaServiciosBaseSemestreCOP: number; // Base salarial mensual para cálculo de la prima del semestre en curso
  diasTrabajadosSemestrePrima: number; // Días computables trabajados en el semestre actual (1 a 180 días)
  primaServiciosValorAcumuladoCOP?: number; // Valor pasivo acumulado de prima pendiente de pago = (base * días) / 360
  primaServiciosPagadaAnoCOP?: number; // Prima de servicios pagada en el semestre previo del año (DIAN Frm 220)
  provisionMensualPrimaCOP?: number; // Provisión mensual de prima de servicios: 8.33% de la base computable

  // 2. Acumulados Tributarios y Certificado de Ingresos (Art. 378 / 383 ET - Formulario 220)
  ingresosLaboralesAcumuladosAnoCOP: number; // Ingresos brutos acumulados año en curso
  saludAportesAcumuladosAnoCOP: number; // Aportes obligatorios a salud acumulados del empleado
  pensionAportesAcumuladosAnoCOP: number; // Aportes obligatorios a pensión acumulados del empleado
  fspAportesAcumuladosAnoCOP: number; // Fondo de Solidaridad Pensional acumulado
  retencionFuenteAcumuladaAnoCOP: number; // Retención en la fuente practicada acumulada
  cesantiasPagadasAnoCOP: number; // Cesantías e intereses efectivamente pagados en el año gravable
  aporteVoluntarioPensionAnoCOP?: number; // Aportes AFC / AVC (Renta Exenta Art. 126-1 E.T.)
  deduccionDependientesAnoCOP?: number; // Deducción por dependientes económicos o vivienda (Art. 387 E.T.)
  saludPrepagadaAnoCOP?: number; // Deducción medicina prepagada / póliza de salud

  // 3. Préstamos, Libranzas y Deducciones Recurrentes Activas
  prestamoEmpresaSaldoCOP: number; // Saldo pendiente total de deuda
  prestamoEmpresaCuotaMensualCOP: number; // Valor a descontar periódicamente en nómina
  libranzaSaldoCOP: number; // Saldo pendiente de libranza bancaria o comercial
  libranzaCuotaMensualCOP: number; // Cuota periódica libranza
  embargoJudicialSaldoCOP: number; // Saldo total embargo judicial
  embargoJudicialCuotaMensualCOP?: number; // Cuota periódica embargo
  otrasDeduccionesFijasMensualCOP: number; // Aportes a fondos de empleados, cooperativas, etc.

  // 4. Metadatos de Auditoría y Estado
  observaciones?: string;
  creadoPor?: string;
  fechaRegistro: string;
  aplicadoEnNomina?: boolean;
  aplicadoEnVacaciones?: boolean;
}

export interface ControlVacacionesEmpleado {
  empleadoId: string;
  empleadoNombre: string;
  documento: string;
  cargoNombre: string;
  fechaIngreso: string;
  diasLaboradosTotal: number;
  diasVacacionesCausados: number; // (diasLaborados * 15) / 360
  diasDisfrutadosAcumulados: number;
  diasEnSolicitud: number;
  diasPendientesDisfrute: number; // causados - disfrutados
  periodosAcumulados: number;
  estadoAlerta: 'Al día' | '1 periodo' | 'Crítico (≥ 2 periodos)';
  provisionAcumuladaCOP: number;
  ultimoPeriodoDisfrutado?: string;
}

export interface SolicitudVacacionDetalle {
  id: string;
  empleadoId: string;
  empleadoNombre: string;
  fechaSolicitud: string;
  fechaInicio: string;
  fechaFin: string;
  fechaReintegro: string;
  diasHabiles: number;
  diasCalendario: number;
  periodoCorrespondiente: string; // ej. "2024 - 2025"
  estado: 'Pendiente' | 'Aprobada' | 'Rechazada' | 'Disfrutada';
  reemplazoCargo?: string;
  reemplazoEmpleadoId?: string;
  aprobadoPor?: string;
  fechaAprobacion?: string;
  liquidadoEnNomina: boolean;
  valorPagadoCOP?: number;
  motivoRechazo?: string;
}

// ==========================================
// 7. INVENTARIO Y CONTROL DE EPPs (Res. 2400/1979 & Dec. 1072/2015)
// ==========================================

export type CategoriaEPP =
  | 'Protección Cabeza'
  | 'Protección Visual y Facial'
  | 'Protección Auditiva'
  | 'Protección Respiratoria'
  | 'Protección Manos'
  | 'Protección Pies'
  | 'Trabajo Seguro en Alturas'
  | 'Protección Corporal / Ropa de Trabajo';

export interface ItemInventarioEPP {
  id: string;
  empresaId?: string;
  codigo: string; // ej. EPP-CAS-01
  nombre: string;
  categoria: CategoriaEPP;
  normaTecnica: string; // ANSI Z89.1, OSHA 1926.502, ASTM F2413, etc.
  stockActual: number;
  stockMinimo: number;
  unidad: 'Unidad' | 'Par' | 'Juego / Kit' | 'Caja';
  vidaUtilDias: number; // Días estimados de durabilidad
  tallasDisponibles: string[]; // ej. ['Única'], ['38', '39', '40', '41', '42'], ['S', 'M', 'L', 'XL']
  descripcion: string;
  ubicacionAlmacen: string;
  proveedor?: string;
  lote?: string;
  fechaIngreso?: string;
  precioUnitarioEstimadoCOP?: number;
  ultimoMovimientoTipo?: 'entrada' | 'salida';
  ultimoMovimientoCantidad?: number;
  ultimoMovimientoMotivo?: string;
  ultimoMovimientoFecha?: string;
  ultimoMovimientoUsuario?: string;
}

export type EstadoSolicitudEPP = 'Pendiente' | 'Aprobada' | 'Entregada' | 'Rechazada';

export interface SolicitudEntregaEPP {
  id: string;
  empresaId?: string;
  empleadoId: string;
  empleadoNombre: string;
  cargoNombre: string;
  eppId: string;
  eppCodigo: string;
  eppNombre: string;
  eppCategoria: CategoriaEPP;
  talla: string;
  cantidad: number;
  fechaSolicitud: string;
  motivo:
    | 'Dotación Periódica Obligatoria'
    | 'Desgaste Normal / Fin Vida Útil'
    | 'Deterioro / Accidente Operativo'
    | 'Pérdida o Extravío Reportado'
    | 'Nuevo Ingreso o Cambio de Cargo';
  observacionesEmpleado: string;
  estado: EstadoSolicitudEPP;
  // Campos al momento de la entrega:
  fechaEntrega?: string;
  responsableEntrega?: string;
  loteOSerie?: string;
  observacionesEntrega?: string;
  actaEntregaNumero?: string;
  firmaConformidadTrabajador?: boolean;
  proximaReposicionSugerida?: string;
}

export type AccionAuditoria =
  | 'CREACION'
  | 'ACTUALIZACION'
  | 'ELIMINACION'
  | 'EXPORTACION'
  | 'CIERRE_PERIODO'
  | 'APERTURA_PERIODO'
  | 'PURGA_DATOS';

export interface EventoAuditoria {
  id?: string;
  timestamp: string;
  accion: AccionAuditoria | string;
  entidad: string;
  entidadId?: string;
  detalle: string;
  usuario?: {
    uid?: string;
    email?: string;
    nombre?: string;
    rol?: string;
  };
  empresaId?: string;
  metadatos?: Record<string, any>;
}

export type CategoriaAnuncio =
  | 'Comunicado Oficial'
  | 'Seguridad & SG-SST'
  | 'Bienestar & Salud'
  | 'Capacitación & Desarrollo'
  | 'Logros & Reconocimientos'
  | 'Democracia & Votaciones'
  | 'Beneficios & Nómina';

export interface AnuncioSlide {
  id: string;
  titulo: string;
  subtitulo?: string;
  categoria: CategoriaAnuncio;
  imagenUrl: string;
  descripcion: string;
  fechaPublicacion: string;
  vigenciaHasta?: string;
  activo: boolean; // Control del administrador para visibilidad en el portal de empleados
  orden: number;
  autorNombre?: string;
  linkAccion?: string;
  textoBoton?: string;
  destacado?: boolean;
}

export type CategoriaDocumentoMuro =
  | 'Reglamentos & Políticas'
  | 'Seguridad & SG-SST'
  | 'Bienestar & Beneficios'
  | 'Procedimientos & Manuales'
  | 'Circulares & Comunicados'
  | 'Legal & Normativa';

export interface DocumentoMuroPDF {
  id: string;
  titulo: string;
  descripcion: string;
  categoria: CategoriaDocumentoMuro;
  urlPdf: string; // URL directa o enlace de Google Drive
  nombreArchivo?: string;
  codigoDocumento?: string; // Ej: RIT-001, POL-SST-002, MAN-CON-003
  version?: string; // Ej: v2.0
  fechaPublicacion: string;
  fechaActualizacion?: string;
  tamanoAprox?: string; // Ej: 1.4 MB
  numPaginas?: number;
  obligatorioLectura?: boolean;
  destacado?: boolean;
  activo: boolean; // Visibilidad para empleados
  autorNombre: string;
  tags?: string[];
}

export interface CentroTrabajo {
  id: string;
  nombre: string;
  codigo?: string;
  claseRiesgoARL: 'I' | 'II' | 'III' | 'IV' | 'V';
  departamento: string;
  ciudad: string;
  direccion: string;
  telefono?: string;
  esSedePrincipal?: boolean;
}

export interface ConfiguracionEmpresa {
  id: string;
  razonSocial: string;
  nombreComercial: string;
  nit: string;
  digitoVerificacion: string;
  tipoDocumento: string;
  tipoPersona: 'Jurídica' | 'Natural';
  tipoSociedad: string;
  matriculaMercantil?: string;
  camaraComercio?: string;
  fechaConstitucion?: string;
  representanteLegal: {
    nombre: string;
    tipoDocumento: string;
    numeroDocumento: string;
    email: string;
    telefono: string;
    cargo: string;
  };
  actividadEconomica: string;
  codigoCiiu: string;
  sector: string;
  contacto: {
    direccion: string;
    ciudad: string;
    departamento: string;
    pais: string;
    codigoPostal: string;
    telefonoFijo: string;
    celular: string;
    emailCorporativo: string;
    emailContactoGH: string;
    sitioWeb: string;
  };
  seguridadSocial: {
    arl: string;
    nivelRiesgoPrincipal: 'I' | 'II' | 'III' | 'IV' | 'V';
    codigoArl?: string;
    cajaCompensacion: string;
    epsPrincipal?: string;
    fondoCesantiasPrincipal?: string;
  };
  sst: {
    responsableSST: string;
    numeroLicenciaSST: string;
    vigenciaLicenciaSST: string;
    contactoEmergenciaSST: string;
    estandaresAplicables: '7' | '21' | '60';
  };
  identidadVisual: {
    logoUrl?: string;
    colorPrimario?: string;
    lemaInstitucional?: string;
    mision?: string;
    vision?: string;
    politicaSST?: string;
  };
  centrosTrabajo?: CentroTrabajo[];
  fechaActualizacion?: string;
  actualizadoPor?: string;
}

export interface ConfiguracionBuzonCorreo {
  id: string;
  activo: boolean;
  proveedor: 'smtp_personalizado' | 'gmail_workspace' | 'microsoft_365' | 'amazon_ses' | 'sendgrid';
  nombreRemitente: string;
  emailRemitente: string;
  emailRespuesta?: string;
  servidorSmtp: string;
  puertoSmtp: number;
  seguridadSmtp: 'TLS' | 'SSL' | 'STARTTLS' | 'NINGUNA';
  usuarioSmtp: string;
  passwordSmtp: string;
  firmalegalHabeasData?: string;
  incluirLogoCabecera: boolean;
  fechaUltimaPrueba?: string;
  estadoPrueba?: 'Exitosa' | 'Fallida' | 'Pendiente';
  detalleUltimaPrueba?: string;
}

export interface RegistroEnvioCorreo {
  id: string;
  fecha: string;
  destinatario: string;
  destinatarioNombre?: string;
  asunto: string;
  tipoNotificacion:
    | 'bienvenida_cuenta'
    | 'entrega_epp'
    | 'vacaciones'
    | 'nomina'
    | 'evaluacion'
    | 'prueba_sistema'
    | 'invitacion_hoja_vida'
    | 'hoja_vida_enviada'
    | 'contrato_listo_firma'
    | 'contrato_firmado'
    | 'bienvenida_activa';
  estado: 'Enviado' | 'Entregado' | 'Fallido';
  remitenteUtilizado: string;
  mensajeRespuesta?: string;
}

// ==========================================
// 8. MÓDULO DE GESTIÓN, MEDICIÓN Y SEGUIMIENTO DE INDICADORES DEL SG-SST
// Conforme a Resolución 0312 de 2019 (Arts. 30, 31, 32) y Decreto 1072 de 2015
// ==========================================

export type TipoIndicadorSST = 'Estructura' | 'Proceso' | 'Resultado' | 'Institucional';
export type SentidoIndicadorSST = 'Mayor es mejor' | 'Menor es mejor' | 'Dentro de rango';
export type PeriodicidadIndicadorSST = 'Mensual' | 'Bimestral' | 'Trimestral' | 'Semestral' | 'Anual';
export type CicloPHVAIndicador = 'Planear' | 'Hacer' | 'Verificar' | 'Actuar';
export type EstadoIndicadorSST = 'Activo' | 'Inactivo' | 'Histórico';
export type SemaforoResultado = 'VERDE' | 'AMARILLO' | 'ROJO' | 'NO_CALCULABLE';

export interface MedicionIndicadorSST {
  id: string;
  indicadorId: string;
  periodo: string; // ej. "2026-01", "2026-T1"
  fechaMedicion: string;
  numeradorValor?: number;
  denominadorValor?: number;
  resultadoNumerico?: number | null; // null si no es calculable
  resultadoFormateado: string; // ej. "85%", "12.4 días", "No calculable"
  metaEsperada: number;
  semaforo: SemaforoResultado;
  cumpleMeta: boolean;
  fuenteDatos: string;
  responsableMedicion: string;
  observaciones?: string;
  evidenciasUrls?: string[];
  analisisCausas?: {
    identificado: boolean;
    causaRaiz?: string;
    riesgoAsociado?: string;
    requiereAccion: boolean;
    accionIdGenerada?: string;
  };
  fechaRegistro: string;
  usuarioRegistro: string;
}

export interface AccionMejoraIndicadorSST {
  id: string;
  indicadorId: string;
  indicadorNombre: string;
  medicionId?: string;
  periodoOrigen: string;
  tipoAccion: 'Correctiva' | 'Preventiva' | 'Mejora' | 'Corrección Inmediata';
  hallazgoDesviacion: string;
  causaRaiz: string;
  accionPropuesta: string;
  responsableCargoId?: string;
  responsableNombre: string;
  fechaInicio: string;
  fechaLimite: string;
  prioridad: 'Alta' | 'Media' | 'Baja';
  estado: 'Pendiente' | 'En ejecución' | 'Pendiente de verificación' | 'Cerrada Eficaz' | 'Cerrada No Eficaz';
  porcentajeAvance: number; // 0 a 100
  recursosRequeridos?: string;
  fechaVerificacion?: string;
  responsableVerificacion?: string;
  resultadoVerificacion?: string;
  esEficaz?: boolean;
  justificacionEficacia?: string;
  requiereNuevaAccion?: boolean;
}

export interface IndicadorSST {
  id: string;
  empresaId?: string;
  codigo: string; // ej. "IND-EST-01"
  nombre: string;
  descripcion: string;
  tipo: TipoIndicadorSST;
  cicloPHVA: CicloPHVAIndicador;
  procesoRelacionado: string;
  areaId?: string;
  areaNombre?: string;
  estandar0312Relacionado?: string; // ej. "1.1.1", "2.1.1"
  referenciaNormativa: string; // ej. "Resolución 0312/2019 Art. 30"
  objetivoMedicion: string;
  interpretacion: string;
  unidadMedida: '%' | 'Tasa' | 'Días' | 'Número' | 'COP';
  sentido: SentidoIndicadorSST;
  formulaTexto: string;
  nombreVariableNumerador: string;
  nombreVariableDenominador: string;
  factorMultiplicador: number; // 100 para %, 240000 para tasas ARL, 1 para números
  meta: number;
  limiteAmarillo: number; // Umbral de advertencia
  rangoMin?: number; // Para sentido 'Dentro de rango'
  rangoMax?: number; // Para sentido 'Dentro de rango'
  periodicidad: PeriodicidadIndicadorSST;
  responsableMedicionCargo?: string;
  responsableAnalisisCargo?: string;
  estado: EstadoIndicadorSST;
  fechaCreacion: string;
  mediciones?: MedicionIndicadorSST[];
  acciones?: AccionMejoraIndicadorSST[];
}

// ==========================================
// MÓDULO CIMIENTO COMERCIAL & SUBMÓDULOS
// ==========================================

export type ModuloSistema = 'humano' | 'comercial';

export interface ClienteComercial {
  id: string;
  codigo: string; // Igual al documento de identidad / NIT del usuario
  nombre: string;
  identificacion: string;
  tipoIdentificacion: 'CC' | 'NIT' | 'CE' | 'Pasaporte' | 'PPT';
  direccion: string;
  ciudad: string;
  telefono: string;
  email: string;
  planServicio: string; // ej. "Fibra Óptica 300 Mbps Dedicado"
  velocidadMbps?: number;
  saldoPendiente: number; // Saldo deudor en pesos COP
  fechaVencimiento: string;
  estado: 'Al día' | 'En mora' | 'Suspendido' | 'Retirado';
  ultimoPagoFecha?: string;
  ultimoPagoMonto?: number;
  fechaCreacion: string;
  contratoId?: string;
}

export interface CajaTurno {
  id: string;
  codigo: string; // ej. "CAJA-2026-001"
  cajeroId: string;
  cajeroNombre: string;
  fechaApertura: string;
  fechaCierre?: string;
  montoApertura: number; // Base de caja en efectivo
  totalRecaudadoEfectivo: number;
  totalRecaudadoDigital: number;
  totalEgresos: number;
  saldoEsperadoEfectivo: number;
  saldoRealEfectivo?: number;
  diferencia?: number;
  estado: 'Abierta' | 'Cerrada';
  observaciones?: string;
}

export interface PagoRecaudo {
  id: string;
  codigoRecibo: string; // ej. "REC-2026-00045"
  clienteId: string;
  clienteNombre: string;
  clienteIdentificacion: string;
  monto: number;
  fecha: string;
  metodoPago: 'Efectivo' | 'Nequi' | 'Daviplata' | 'Bancolombia' | 'Transferencia' | 'Tarjeta';
  referenciaTransaccion?: string;
  cajaTurnoId?: string;
  cajeroNombre: string;
  saldoAnterior: number;
  saldoActual: number;
  concepto: string;
  comprobanteEnviadoWhatsapp?: boolean;
  comprobanteEnviadoEmail?: boolean;
  comprobanteCompartido?: boolean;
  telefonoDestinoWhatsapp?: string;
  emailDestino?: string;
  observaciones?: string;
}

export interface ArqueoCaja {
  id: string;
  codigo: string; // ej. "ARQ-2026-0018"
  fecha: string;
  cajaTurnoId: string;
  asesorId: string;
  asesorNombre: string;
  // Conteo físico de billetes y monedas
  billetes100k: number;
  billetes50k: number;
  billetes20k: number;
  billetes10k: number;
  billetes5k: number;
  billetes2k: number;
  monedasTotal: number;
  efectivoTotalFisico: number;
  digitalTotal: number;
  totalFisico: number;
  totalSistema: number;
  diferencia: number;
  estado: 'Cuadrado' | 'Faltante' | 'Sobrante';
  inmutable: boolean; // Verdadero para asesores comerciales
  creadoPor: string;
  fechaCreacion: string;
  hashAuditoria: string; // SHA-256 de seguridad
  observacionesAsesor?: string;
  // Ajuste administrativo autorizado (Solo administradores)
  modificadoPorAdmin?: {
    adminId: string;
    adminNombre: string;
    fechaModificacion: string;
    motivoAjuste: string;
    valoresPrevios: {
      totalFisico: number;
      totalSistema: number;
      diferencia: number;
    };
  };
}

export interface ContratoCliente {
  id: string;
  codigoContrato: string; // ej. "CTR-TELCO-2026-089"
  clienteId: string;
  clienteCodigo?: string; // Igual al documento de identidad / NIT del usuario
  clienteNombre: string;
  clienteIdentificacion: string;
  clienteTipoIdentificacion?: 'CC' | 'NIT' | 'CE' | 'Pasaporte' | 'PPT';
  clienteTelefono?: string;
  clienteEmail?: string;
  ciudadInstalacion?: string;
  barrioVereda?: string;
  estrato?: '1' | '2' | '3' | '4' | '5' | '6' | 'Comercial' | 'Industrial';
  fechaContrato: string;
  fechaInicioFacturacion?: string;
  diaCorteMensual?: number;
  tipoServicio?: 'Internet Fijo FTTH' | 'Dúo Internet + TV Digital' | 'Trío Internet + TV + Voz IP' | 'Canal Dedicado Empresarial' | 'Radioenlace Microondas';
  tecnologiaAcceso?: 'Fibra Óptica GPON (FTTH)' | 'Radioenlace Punto a Punto' | 'Fibra Dedicada MetroEthernet';
  planServicio: string;
  velocidadMbps: number;
  velocidadSubidaMbps?: number;
  tarifaMensual: number;
  aplicaIva?: boolean;
  valorIva?: number;
  totalMensualPagar?: number;
  permanenciaMeses: number;
  cargoConexionTotal?: number;
  cargoConexionDescuento?: number;
  direccionInstalacion: string;
  ipAsignada?: string;
  nodoCajaNap?: string;
  equipoComodato?: {
    marcaModelo: string;
    serialOnt: string;
    macAddress: string;
    valorReposicion: number;
  };
  autorizaHabeasData?: boolean;
  autorizaCentralesRiesgo?: boolean;
  aceptaFacturaElectronica?: boolean;
  firmaDigitalUrl?: string; // Data URL de la firma en canvas
  firmaNombre: string;
  firmaCedula: string;
  firmaFecha: string;
  asesorComercialNombre?: string;
  hashIntegridadSha256: string;
  carpetaDriveId?: string;
  urlCarpetaDrive?: string;
  estado: 'Borrador' | 'Firmado' | 'Activo' | 'Suspendido' | 'En Instalación' | 'Cancelado';
  archivoContratoDriveUrl?: string;
  observaciones?: string;
}

// ==========================================
// MÓDULO DE CONTROL DE INCAPACIDADES
// Normatividad: CST, Ley 100 de 1993, Decreto 19 de 2012, Res. 0312/2019
// ==========================================

export type OrigenIncapacidad = 'Comun' | 'Laboral';

export type SubtipoIncapacidad =
  | 'Enfermedad General'
  | 'Licencia de Maternidad'
  | 'Licencia de Paternidad'
  | 'Accidente de Trabajo'
  | 'Enfermedad Laboral';

export type TipoContingenciaIncapacidad = 'Inicial' | 'Prorroga';

export type EstadoIncapacidad =
  | 'Activa'
  | 'Finalizada'
  | 'Por Vencer'
  | 'Vencida'
  | 'Pendiente Cobro'
  | 'Cobrada';

export type EstadoCobroIncapacidad =
  | 'Pendiente Radicación'
  | 'Radicado ante Entidad'
  | 'Reconocido'
  | 'Pagado'
  | 'Glosado / Objetado';

export interface Incapacidad {
  id: string;
  empleadoId: string;
  empleadoNombre: string;
  empleadoNumeroDocumento: string;
  cargoId?: string;
  cargoNombre?: string;
  areaNombre?: string;
  origen: OrigenIncapacidad;
  subtipo: SubtipoIncapacidad;
  tipoContingencia: TipoContingenciaIncapacidad;
  incapacidadAnteriorId?: string;
  fechaInicio: string; // YYYY-MM-DD
  fechaFin: string; // YYYY-MM-DD
  fechaExpedicion: string; // YYYY-MM-DD
  diasIncapacidad: number; // total días calendario inclusive
  diasEmpresa: number; // días a cargo del empleador (días 1 y 2 en origen común)
  diasEntidad: number; // días asumidos por EPS / ARL
  salarioBase: number; // salario base para cálculos de auxilio e impacto
  valorEstimadoEmpresa: number; // costo estimado que asume la empresa
  valorEstimadoEntidad: number; // auxilio económico por cobrar/recobrar a EPS/ARL
  codigoCIE10: string; // ej. M54.5, J00, etc.
  diagnostico: string; // descripción del diagnóstico
  entidadEmisora: string; // EPS, ARL o IPS
  numeroRadicado: string; // certificado o radicado oficial
  medicoTratante?: string;
  registroMedico?: string;
  ipsAtencion?: string;
  estado: EstadoIncapacidad;
  estadoCobro: EstadoCobroIncapacidad;
  observaciones?: string;
  documentoSoporteUrl?: string; // enlace a soporte digital
  requiereExamenReintegro?: boolean;
  examenReintegroAgendado?: boolean;
  fechaRegistro: string;
  registradoPor?: string;
}

export interface CalculoAcumuladoIncapacidadEmpleado {
  empleadoId: string;
  empleadoNombre: string;
  empleadoNumeroDocumento: string;
  cargoNombre?: string;
  areaNombre?: string;
  salarioBase: number;
  totalIncapacidades: number;
  diasAcumuladosAno: number;
  diasAcumuladosHistorico: number;
  diasOrigenComun: number;
  diasOrigenLaboral: number;
  diasEpisodioContinuoActual: number;
  tieneIncapacidadActiva: boolean;
  incapacidadActivaId?: string;
  fechaProximoVencimiento?: string;
  diasParaVencer?: number;
  alertaNivel: 'normal' | 'preventiva_90' | 'alerta_120' | 'critica_180' | 'fuero_salud';
  mensajeAlerta?: string;
  diagnosticosFrecuentes: string[];
}

