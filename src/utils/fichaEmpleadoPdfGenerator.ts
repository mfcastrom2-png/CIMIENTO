import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import {
  AreaOrganizacion,
  Cargo,
  CentroTrabajo,
  ConfiguracionEmpresa,
  DocumentoExpedienteEmpleado,
  Empleado,
  EstudioAcademicoEmpleado,
  EventoHistorialLaboral,
  ExamenOcupacionalEmpleado,
  ExperienciaLaboralEmpleado,
  Familiar,
  ProcesoOrganizacion,
  SaldoInicialEmpleadoNomina,
  VigenciaSalarialEmpleado
} from '../types';
import { construirJsonQrDocumentoPdf } from '../services/verificacionCertificadosService';
import {
  normalizarEstudiosEmpleado,
  obtenerFechaInicioLabores
} from './fechaLaboralUtils';
import {
  esEnlaceNubeReal,
  obtenerEtiquetaTipoDocumento
} from './documentosExpedienteUtils';

export interface OpcionesFichaEmpleadoPdf {
  cargos?: Cargo[];
  areas?: AreaOrganizacion[];
  procesos?: ProcesoOrganizacion[];
  centrosTrabajo?: CentroTrabajo[];
  empleados?: Empleado[];
  /** Si es false, oculta restricciones médicas y detalles clínicos confidenciales (Res. 2346/2007). */
  incluirSSTConfidencial?: boolean;
  /** Si es false, oculta salario y datos bancarios sensibles. */
  incluirCompensacion?: boolean;
}

export interface DatosPdfFichaEmpleado {
  codigoFicha: string;
  codigoColaborador: string;
  fechaGeneracion: string;
  estadoGeneral: string;
  nombreEmpresa: string;
  nitEmpresa: string;
  domicilioEmpresa: string;
  ciudadEmpresa: string;

  // 1. Identificación & Sociodemográfico
  nombreCompleto: string;
  tipoDocumento: string;
  numeroDocumento: string;
  fechaNacimiento: string;
  lugarNacimiento: string;
  nacionalidad: string;
  genero: string;
  estadoCivil: string;
  grupoSanguineo: string;
  fotoUrl?: string | null;
  familia: Familiar[];

  // 2. Contacto, Residencia & Emergencia
  direccion: string;
  barrio: string;
  ciudad: string;
  departamento: string;
  codigoPostal: string;
  telefonoFijo: string;
  celular: string;
  correoCorporativo: string;
  correoPersonal: string;
  contactoEmergenciaNombre: string;
  contactoEmergenciaParentesco: string;
  contactoEmergenciaTelefono: string;

  // 3. Vinculación Laboral, Contrato & Estructura Orgánica
  fechaIngreso: string;
  fechaInicioContrato: string;
  fechaTerminacionContrato: string;
  tipoContrato: string;
  periodoPruebaDias?: number;
  jornadaLaboral: string;
  modalidadTrabajo: string;
  lugarTrabajo: string;
  centroTrabajoNombre: string;
  cargoNombre: string;
  areaNombre: string;
  procesoNombre: string;
  subarea: string;
  nivelJerarquico: string;
  centroCostos: string;
  jefeInmediatoNombre: string;
  fechaRetiro?: string;
  motivoRetiro?: string;
  observacionesRetiro?: string;

  // 4. Compensación & Datos Bancarios
  incluirCompensacion: boolean;
  salarioBasico: number;
  tipoSalario: string;
  periodicidadPago: string;
  auxilioTransporte: boolean;
  bonificaciones: number;
  comisiones: number;
  otrosConceptosSalariales: number;
  otrosConceptosNoSalariales: number;
  formaPago: string;
  banco: string;
  tipoCuenta: string;
  numeroCuenta: string;
  historialVigencias: VigenciaSalarialEmpleado[];

  // 5. Seguridad Social Integral
  eps: string;
  fondoPensiones: string;
  fondoCesantias: string;
  arl: string;
  nivelRiesgoArl: string;
  cajaCompensacion: string;
  tipoAfiliacion: string;
  fechaAfiliacion: string;
  estadoAfiliacion: string;

  // 6. Saldos Iniciales / Empalme (opcional)
  saldoInicial?: SaldoInicialEmpleadoNomina;

  // 7. Formación Académica & Experiencia Laboral
  formacionBase: string;
  experienciaBase: string;
  estudios: EstudioAcademicoEmpleado[];
  experiencias: ExperienciaLaboralEmpleado[];

  // 8. Información SG-SST & Dotación
  incluirSSTConfidencial: boolean;
  tallaCamisa: string;
  tallaPantalon: string;
  tallaCalzado: string;
  tallasObservaciones: string;
  conceptoAptitudVigente: string;
  restriccionesActivas: string;
  examenesOcupacionales: ExamenOcupacionalEmpleado[];

  // 9. Repositorio Documental & 10. Bitácora
  documentos: DocumentoExpedienteEmpleado[];
  historialLaboral: EventoHistorialLaboral[];

  // Firma digital (si existe en vinculación)
  firmaCandidatoUrl?: string | null;
  firmaFechaHora?: string;
  hashSha256?: string;
}

function limpiarTexto(valor?: string | number | null, fallback = 'No registrado'): string {
  if (valor === undefined || valor === null) return fallback;
  const clean = String(valor).trim();
  if (!clean || clean === 'Pendiente por candidato' || clean === 'Pendiente afiliación') {
    return fallback;
  }
  return clean;
}

function formatearCOP(valor?: number | string | null): string {
  const num = typeof valor === 'number'
    ? valor
    : Number(String(valor || '0').replace(/[^\d.-]/g, ''));
  if (!Number.isFinite(num) || num <= 0) return '$0';
  return `$${Math.round(num).toLocaleString('es-CO')}`;
}

function parsearSalarioBase(empleado: Empleado): number {
  if (typeof empleado.compensacion?.salarioBasico === 'number' && empleado.compensacion.salarioBasico > 0) {
    return empleado.compensacion.salarioBasico;
  }
  if (typeof empleado.salarioBase === 'number' && empleado.salarioBase > 0) {
    return empleado.salarioBase;
  }
  if (typeof empleado.vinculacion?.contratoDigital?.salarioBasico === 'number' && empleado.vinculacion.contratoDigital.salarioBasico > 0) {
    return empleado.vinculacion.contratoDigital.salarioBasico;
  }
  const raw = String(empleado.contrato?.salario || '').replace(/[^\d]/g, '');
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatearFechaHora(iso?: string): string {
  if (!iso) return 'N/D';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return iso.trim();
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function extraerIniciales(nombre: string): string {
  const parts = (nombre || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EM';
  return parts.slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('');
}

function detectarFormatoImagenDataUrl(dataUrl?: string | null): 'PNG' | 'JPEG' | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  return null;
}

export function construirDatosPdfFichaEmpleado(
  empleado: Empleado,
  empresa?: ConfiguracionEmpresa,
  opciones?: OpcionesFichaEmpleadoPdf
): DatosPdfFichaEmpleado {
  const cargos = opciones?.cargos || [];
  const areas = opciones?.areas || [];
  const procesos = opciones?.procesos || [];
  const centros = opciones?.centrosTrabajo || empresa?.centrosTrabajo || [];
  const empleadosLista = opciones?.empleados || [];
  const incluirSSTConfidencial = opciones?.incluirSSTConfidencial ?? true;
  const incluirCompensacion = opciones?.incluirCompensacion ?? true;

  const nombreCompleto = (
    empleado.nombre?.trim() ||
    [
      empleado.persona?.primerNombre,
      empleado.persona?.segundoNombre,
      empleado.persona?.primerApellido,
      empleado.persona?.segundoApellido
    ]
      .filter(Boolean)
      .join(' ')
      .trim() ||
    'COLABORADOR'
  );

  const tipoDocumento = limpiarTexto(empleado.persona?.tipoDocumento || empleado.tipoDocumento, 'CC');
  const numeroDocumento = limpiarTexto(empleado.documento || empleado.persona?.numeroDocumento, 'S/D');
  const docClean = numeroDocumento.replace(/[^a-zA-Z0-9]/g, '') || 'SINID';
  const codigoFicha = `FE-${docClean}`;
  const codigoColaborador = limpiarTexto(empleado.codigo || empleado.codigoInterno || empleado.documento, numeroDocumento);

  const nombreEmpresa = empresa?.razonSocial || empresa?.nombreComercial || 'B GROUP INGENIERÍA S.A.S.';
  const nitEmpresa = empresa?.nit
    ? `NIT ${empresa.nit}${empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}`
    : 'NIT 900.995.955-2';
  const domicilioEmpresa = empresa?.contacto?.direccion || 'Urbanización Villa Rubia, Manzana F, Lote 4';
  const ciudadEmpresa = empresa?.contacto?.ciudad || 'Cartagena de Indias';

  const cargoObj = cargos.find(c => c.id === empleado.cargoId);
  const cargoNombre = limpiarTexto(
    cargoObj?.nombre || empleado.laboral?.cargoNombre || empleado.vinculacion?.contratoDigital?.cargoNombre,
    'Cargo no asignado'
  );

  const areaId = empleado.areaId || empleado.laboral?.areaId;
  const areaObj = areas.find(a => a.id === areaId);
  const areaNombre = limpiarTexto(
    areaObj?.nombre || empleado.laboral?.areaNombre || empleado.vinculacion?.contratoDigital?.areaNombre,
    'Área no asignada'
  );

  const procesoId = (empleado as any).procesoId || empleado.vinculacion?.contratoDigital?.procesoId;
  const procesoObj = procesos.find(p => p.id === procesoId);
  const procesoNombre = limpiarTexto(
    procesoObj?.nombre || empleado.vinculacion?.contratoDigital?.procesoNombre,
    'No asignado'
  );

  const centroId = (empleado as any).centroTrabajoId || empleado.vinculacion?.contratoDigital?.centroTrabajoId;
  const centroObj = centros.find(c => c.id === centroId);
  const centroTrabajoNombre = limpiarTexto(
    centroObj?.nombre || empleado.vinculacion?.contratoDigital?.centroTrabajoNombre,
    'Sede principal'
  );

  const jefeId = empleado.laboral?.jefeInmediatoId || empleado.vinculacion?.contratoDigital?.jefeInmediatoId;
  const jefeObj = empleadosLista.find(e => e.id === jefeId);
  const jefeInmediatoNombre = limpiarTexto(
    jefeObj?.nombre || empleado.laboral?.jefeInmediatoNombre || empleado.vinculacion?.contratoDigital?.jefeInmediatoNombre,
    'No asignado'
  );

  const estudiosNormalizados = normalizarEstudiosEmpleado(empleado.estudios || []).filter(est =>
    Boolean(est.tituloObtenido?.trim() || est.programa?.trim() || est.institucion?.trim())
  );

  const experienciasLimpias = (empleado.experiencias || []).filter(exp =>
    Boolean(exp.empresa?.trim() || exp.cargo?.trim())
  );

  const contratoDigital = empleado.vinculacion?.contratoDigital;
  const estadoGeneral = empleado.laboral?.estado || empleado.estadoLaboral || (empleado.activo ? 'Activo' : 'Inactivo');

  return {
    codigoFicha,
    codigoColaborador,
    fechaGeneracion: new Date().toLocaleString('es-CO', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }),
    estadoGeneral: String(estadoGeneral),
    nombreEmpresa,
    nitEmpresa,
    domicilioEmpresa,
    ciudadEmpresa,

    nombreCompleto,
    tipoDocumento,
    numeroDocumento,
    fechaNacimiento: limpiarTexto(empleado.persona?.fechaNacimiento),
    lugarNacimiento: limpiarTexto(empleado.persona?.lugarNacimiento),
    nacionalidad: limpiarTexto(empleado.persona?.nacionalidad, 'Colombiana'),
    genero: limpiarTexto(
      empleado.persona?.genero === 'No especificado' ? '' : empleado.persona?.genero,
      'No especificado'
    ),
    estadoCivil: limpiarTexto(empleado.persona?.estadoCivil),
    grupoSanguineo: limpiarTexto(empleado.persona?.grupoSanguineo),
    fotoUrl: empleado.persona?.fotoUrl || null,
    familia: empleado.familia || [],

    direccion: limpiarTexto(empleado.contacto?.direccion),
    barrio: limpiarTexto(empleado.contacto?.barrio),
    ciudad: limpiarTexto(empleado.contacto?.ciudad),
    departamento: limpiarTexto(empleado.contacto?.departamento),
    codigoPostal: limpiarTexto(empleado.contacto?.codigoPostal, 'N/D'),
    telefonoFijo: limpiarTexto(empleado.contacto?.telefonoFijo, 'N/D'),
    celular: limpiarTexto(empleado.contacto?.celular || empleado.telefono),
    correoCorporativo: limpiarTexto(empleado.contacto?.correoCorporativo || empleado.email),
    correoPersonal: limpiarTexto(empleado.contacto?.correoPersonal),
    contactoEmergenciaNombre: limpiarTexto(empleado.contacto?.contactoEmergenciaNombre),
    contactoEmergenciaParentesco: limpiarTexto(empleado.contacto?.contactoEmergenciaParentesco),
    contactoEmergenciaTelefono: limpiarTexto(empleado.contacto?.contactoEmergenciaTelefono),

    fechaIngreso: obtenerFechaInicioLabores(empleado, '') || 'No registrada',
    fechaInicioContrato: limpiarTexto(
      empleado.laboral?.fechaInicioContrato || contratoDigital?.fechaInicio || empleado.contrato?.inicio
    ),
    fechaTerminacionContrato: limpiarTexto(
      empleado.laboral?.fechaTerminacionContrato || contratoDigital?.fechaFin || empleado.contrato?.fin,
      'Término indefinido / N/A'
    ),
    tipoContrato: limpiarTexto(
      empleado.laboral?.tipoContrato || contratoDigital?.tipoContrato || empleado.contrato?.tipo,
      'No definido'
    ),
    periodoPruebaDias: contratoDigital?.periodoPruebaDias,
    jornadaLaboral: limpiarTexto(
      empleado.laboral?.jornadaLaboral || contratoDigital?.jornadaLaboral,
      'Ordinaria'
    ),
    modalidadTrabajo: limpiarTexto(
      empleado.laboral?.modalidadTrabajo || contratoDigital?.modalidadTrabajo,
      'Presencial'
    ),
    lugarTrabajo: limpiarTexto(
      empleado.laboral?.lugarTrabajo || contratoDigital?.lugarTrabajo || centroTrabajoNombre
    ),
    centroTrabajoNombre,
    cargoNombre,
    areaNombre,
    procesoNombre,
    subarea: limpiarTexto(empleado.laboral?.subarea, 'N/A'),
    nivelJerarquico: limpiarTexto(empleado.laboral?.nivelJerarquico, 'No especificado'),
    centroCostos: limpiarTexto(empleado.laboral?.centroCostos, 'No asignado'),
    jefeInmediatoNombre,
    fechaRetiro: empleado.fechaRetiro,
    motivoRetiro: empleado.motivoRetiro,
    observacionesRetiro: empleado.observacionesRetiro,

    incluirCompensacion,
    salarioBasico: parsearSalarioBase(empleado),
    tipoSalario: limpiarTexto(empleado.compensacion?.tipoSalario || contratoDigital?.tipoSalario, 'Ordinario'),
    periodicidadPago: limpiarTexto(empleado.compensacion?.periodicidadPago, 'Quincenal'),
    auxilioTransporte: empleado.compensacion?.auxilioTransporte ?? contratoDigital?.aplicaAuxilioTransporte ?? false,
    bonificaciones: empleado.compensacion?.bonificaciones || 0,
    comisiones: empleado.compensacion?.comisiones || 0,
    otrosConceptosSalariales: empleado.compensacion?.otrosConceptosSalariales || 0,
    otrosConceptosNoSalariales: empleado.compensacion?.otrosConceptosNoSalariales || 0,
    formaPago: limpiarTexto(empleado.compensacion?.formaPago, 'Transferencia bancaria'),
    banco: limpiarTexto(empleado.compensacion?.banco),
    tipoCuenta: limpiarTexto(empleado.compensacion?.tipoCuenta, 'Ahorros'),
    numeroCuenta: limpiarTexto(empleado.compensacion?.numeroCuenta),
    historialVigencias: empleado.compensacion?.historialVigencias || [],

    eps: limpiarTexto(empleado.seguridadSocial?.eps),
    fondoPensiones: limpiarTexto(empleado.seguridadSocial?.fondoPensiones),
    fondoCesantias: limpiarTexto(empleado.seguridadSocial?.fondoCesantias),
    arl: limpiarTexto(empleado.seguridadSocial?.arl || empresa?.seguridadSocial?.arl),
    nivelRiesgoArl: limpiarTexto(
      empleado.seguridadSocial?.nivelRiesgoArl || (centroObj?.claseRiesgoARL ? `Clase ${centroObj.claseRiesgoARL}` : ''),
      'No especificado'
    ),
    cajaCompensacion: limpiarTexto(empleado.seguridadSocial?.cajaCompensacion || empresa?.seguridadSocial?.cajaCompensacion),
    tipoAfiliacion: limpiarTexto(empleado.seguridadSocial?.tipoAfiliacion, 'Cotizante Dependiente'),
    fechaAfiliacion: limpiarTexto(empleado.seguridadSocial?.fechaAfiliacion),
    estadoAfiliacion: limpiarTexto(empleado.seguridadSocial?.estadoAfiliacion, 'En trámite'),

    saldoInicial: empleado.saldoInicial,

    formacionBase: limpiarTexto(empleado.formacion, 'Sin perfil académico base registrado'),
    experienciaBase: limpiarTexto(empleado.experiencia, 'Sin resumen de experiencia base'),
    estudios: estudiosNormalizados,
    experiencias: experienciasLimpias,

    incluirSSTConfidencial,
    tallaCamisa: limpiarTexto(
      empleado.tallasDotacion?.camisa || empleado.dotacion?.camisa || empleado.sst?.tallas?.camisa,
      'N/D'
    ),
    tallaPantalon: limpiarTexto(
      empleado.tallasDotacion?.pantalon || empleado.dotacion?.pantalon || empleado.sst?.tallas?.pantalon,
      'N/D'
    ),
    tallaCalzado: limpiarTexto(
      empleado.tallasDotacion?.calzado || empleado.dotacion?.calzado || empleado.sst?.tallas?.calzado,
      'N/D'
    ),
    tallasObservaciones: limpiarTexto(
      empleado.tallasDotacion?.observaciones || empleado.dotacion?.observaciones || empleado.sst?.tallas?.observaciones,
      ''
    ),
    conceptoAptitudVigente: limpiarTexto(empleado.sst?.conceptoAptitudVigente, 'Pendiente'),
    restriccionesActivas: limpiarTexto(empleado.sst?.restriccionesActivas, 'Ninguna registrada'),
    examenesOcupacionales: empleado.sst?.examenesOcupacionales || [],

    documentos: empleado.documentos || [],
    historialLaboral: empleado.historialLaboral || [],

    firmaCandidatoUrl: contratoDigital?.firmaCandidatoUrl || null,
    firmaFechaHora: contratoDigital?.firmaFechaHora,
    hashSha256: contratoDigital?.hashSha256
  };
}

/**
 * Genera y descarga una Ficha de Empleado completa e imprimible en PDF vectorial
 * (formato Carta / Letter) consolidando todas las secciones del Expediente Digital.
 */
export async function generarPdfFichaEmpleadoVectorial(
  datos: DatosPdfFichaEmpleado,
  nombreArchivo?: string
): Promise<boolean> {
  try {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'letter',
      compress: true
    });

    const pageWidth = doc.internal.pageSize.getWidth(); // 215.9 mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 279.4 mm
    const marginX = 14;
    const topMargin = 14;
    const bottomMargin = 16;
    const contentWidth = pageWidth - marginX * 2; // 187.9 mm
    const maxY = pageHeight - bottomMargin;

    const NAVY: [number, number, number] = [24, 35, 92];
    const STEEL: [number, number, number] = [143, 167, 214];
    const SLATE_DARK: [number, number, number] = [15, 23, 42];
    const SLATE_BODY: [number, number, number] = [30, 41, 59];
    const SLATE_MUTED: [number, number, number] = [100, 116, 139];
    const BORDER: [number, number, number] = [203, 213, 225];
    const BG_SOFT: [number, number, number] = [248, 250, 252];
    const BG_TINT: [number, number, number] = [238, 242, 255];
    const EMERALD: [number, number, number] = [4, 120, 87];
    const AMBER: [number, number, number] = [180, 83, 9];
    const ROSE: [number, number, number] = [190, 18, 60];

    let cursorY = topMargin;

    const drawRunningPageHeader = () => {
      doc.setFillColor(...NAVY);
      doc.rect(marginX, 8, contentWidth, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(255, 255, 255);
      doc.text(`FICHA DE EMPLEADO — ${datos.nombreCompleto.toUpperCase()}`, marginX + 2.8, 12);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(203, 213, 225);
      doc.text(`${datos.codigoFicha} · ${datos.tipoDocumento} ${datos.numeroDocumento}`, marginX + contentWidth - 2.8, 12, { align: 'right' });
      cursorY = 17.5;
    };

    const ensureSpace = (neededMm: number) => {
      if (cursorY + neededMm > maxY) {
        doc.addPage();
        drawRunningPageHeader();
      }
    };

    const drawSectionHeader = (numero: string, titulo: string, subtituloDerecha?: string) => {
      ensureSpace(14);
      doc.setFillColor(...NAVY);
      doc.rect(marginX, cursorY, contentWidth, 6.8, 'F');
      doc.setFillColor(...STEEL);
      doc.rect(marginX, cursorY, 2.2, 6.8, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(255, 255, 255);
      doc.text(`${numero}. ${titulo.toUpperCase()}`, marginX + 4.5, cursorY + 4.6);

      if (subtituloDerecha) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(203, 213, 225);
        doc.text(subtituloDerecha, marginX + contentWidth - 3, cursorY + 4.6, { align: 'right' });
      }
      cursorY += 6.8;
    };

    const drawFullRow = (
      label: string,
      value: string,
      options?: { highlight?: boolean; shade?: boolean }
    ) => {
      const labelW = 46;
      const valW = contentWidth - labelW;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      const labelLines = doc.splitTextToSize(label, labelW - 4.5);

      doc.setFont('helvetica', options?.highlight ? 'bold' : 'normal');
      doc.setFontSize(7.8);
      const valLines = doc.splitTextToSize(value || 'No registrado', valW - 4.5);

      const lineCount = Math.max(labelLines.length, valLines.length);
      const rowH = Math.max(5.8, lineCount * 3.5 + 2.3);
      ensureSpace(rowH);

      doc.setFillColor(...(options?.highlight ? BG_TINT : options?.shade ? BG_SOFT : [255, 255, 255] as [number, number, number]));
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.18);
      doc.rect(marginX, cursorY, contentWidth, rowH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.3);
      doc.setTextColor(...(options?.highlight ? NAVY : SLATE_MUTED));
      doc.text(labelLines, marginX + 2.4, cursorY + 3.8);

      doc.setFont('helvetica', options?.highlight ? 'bold' : 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...(options?.highlight ? NAVY : SLATE_DARK));
      doc.text(valLines, marginX + labelW + 2, cursorY + 3.8);

      cursorY += rowH;
    };

    const drawPairRow = (
      labelL: string,
      valL: string,
      labelR: string,
      valR: string,
      shade = false
    ) => {
      const halfW = contentWidth / 2;
      const labelW = 35;
      const valW = halfW - labelW;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      const ll = doc.splitTextToSize(labelL, labelW - 3.5);
      const lr = doc.splitTextToSize(labelR, labelW - 3.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      const vl = doc.splitTextToSize(valL || 'No registrado', valW - 3.5);
      const vr = doc.splitTextToSize(valR || 'No registrado', valW - 3.5);

      const lineCount = Math.max(ll.length, lr.length, vl.length, vr.length);
      const rowH = Math.max(5.8, lineCount * 3.5 + 2.3);
      ensureSpace(rowH);

      doc.setFillColor(...(shade ? BG_SOFT : [255, 255, 255] as [number, number, number]));
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.18);
      doc.rect(marginX, cursorY, halfW, rowH, 'FD');
      doc.rect(marginX + halfW, cursorY, halfW, rowH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(ll, marginX + 2.2, cursorY + 3.8);
      doc.text(lr, marginX + halfW + 2.2, cursorY + 3.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...SLATE_DARK);
      doc.text(vl, marginX + labelW + 1.5, cursorY + 3.8);
      doc.text(vr, marginX + halfW + labelW + 1.5, cursorY + 3.8);

      cursorY += rowH;
    };

    const drawTable = (
      columns: Array<{ header: string; width: number; align?: 'left' | 'center' | 'right' }>,
      rows: string[][],
      emptyMessage: string
    ) => {
      const drawHeader = () => {
        ensureSpace(10);
        doc.setFillColor(241, 245, 249);
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.2);
        doc.rect(marginX, cursorY, contentWidth, 5.8, 'FD');

        let x = marginX;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.7);
        doc.setTextColor(...NAVY);
        columns.forEach(col => {
          const tx =
            col.align === 'center'
              ? x + col.width / 2
              : col.align === 'right'
                ? x + col.width - 2
                : x + 2;
          doc.text(col.header, tx, cursorY + 3.9, { align: col.align || 'left' });
          x += col.width;
        });
        cursorY += 5.8;
      };

      drawHeader();

      if (rows.length === 0) {
        ensureSpace(7);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...BORDER);
        doc.rect(marginX, cursorY, contentWidth, 6.2, 'FD');
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.2);
        doc.setTextColor(...SLATE_MUTED);
        doc.text(emptyMessage, marginX + contentWidth / 2, cursorY + 4.1, { align: 'center' });
        cursorY += 6.2;
        return;
      }

      rows.forEach((row, rIdx) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        const cellLines = row.map((cell, cIdx) =>
          doc.splitTextToSize(cell || '—', columns[cIdx].width - 3.2)
        );
        const maxLines = Math.max(1, ...cellLines.map(l => l.length));
        const rowH = Math.max(5.4, maxLines * 3.1 + 2.2);

        if (cursorY + rowH > maxY) {
          doc.addPage();
          drawRunningPageHeader();
          drawHeader();
        }

        doc.setFillColor(...(rIdx % 2 === 1 ? BG_SOFT : [255, 255, 255] as [number, number, number]));
        doc.setDrawColor(...BORDER);
        doc.setLineWidth(0.16);
        doc.rect(marginX, cursorY, contentWidth, rowH, 'FD');

        let x = marginX;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(...SLATE_BODY);
        cellLines.forEach((lines, cIdx) => {
          const col = columns[cIdx];
          const tx =
            col.align === 'center'
              ? x + col.width / 2
              : col.align === 'right'
                ? x + col.width - 1.8
                : x + 1.8;
          doc.text(lines, tx, cursorY + 3.5, { align: col.align || 'left' });
          x += col.width;
        });
        cursorY += rowH;
      });
    };

    const drawGap = (mm = 4) => {
      cursorY += mm;
    };

    // =========================================================================
    // ENCABEZADO PRINCIPAL INSTITUCIONAL (PÁGINA 1)
    // =========================================================================
    doc.setFillColor(...NAVY);
    doc.rect(marginX, cursorY, contentWidth, 24, 'F');
    doc.setFillColor(...STEEL);
    doc.rect(marginX, cursorY + 24, contentWidth, 1.4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.2);
    doc.setTextColor(255, 255, 255);
    doc.text('FICHA DE EMPLEADO', marginX + 4.5, cursorY + 8.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(203, 213, 225);
    doc.text('EXPEDIENTE LABORAL INTEGRAL · VERSIÓN IMPRIMIBLE', marginX + 4.5, cursorY + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(226, 232, 240);
    doc.text(
      `${datos.nombreEmpresa} · ${datos.nitEmpresa}`,
      marginX + 4.5,
      cursorY + 18.2
    );
    doc.text(
      `${datos.domicilioEmpresa}, ${datos.ciudadEmpresa}`,
      marginX + 4.5,
      cursorY + 21.8
    );

    // Recuadro derecho de control documental
    doc.setFillColor(16, 25, 68);
    doc.setDrawColor(...STEEL);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX + contentWidth - 52, cursorY + 3.2, 48.5, 17.5, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(...STEEL);
    doc.text('CÓDIGO DE FICHA', marginX + contentWidth - 27.7, cursorY + 7.2, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(255, 255, 255);
    doc.text(datos.codigoFicha, marginX + contentWidth - 27.7, cursorY + 11.8, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(226, 232, 240);
    doc.text(`Emitida: ${datos.fechaGeneracion}`, marginX + contentWidth - 27.7, cursorY + 15.8, { align: 'center' });

    const estadoColor: [number, number, number] =
      datos.estadoGeneral === 'Activo'
        ? EMERALD
        : datos.estadoGeneral === 'Retirado'
          ? ROSE
          : AMBER;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(
      estadoColor[0] === 4 ? 110 : estadoColor[0] === 190 ? 253 : 253,
      estadoColor[0] === 4 ? 231 : estadoColor[0] === 190 ? 164 : 230,
      estadoColor[0] === 4 ? 183 : estadoColor[0] === 190 ? 175 : 138
    );
    doc.text(`ESTADO: ${datos.estadoGeneral.toUpperCase()}`, marginX + contentWidth - 27.7, cursorY + 19.2, { align: 'center' });

    cursorY += 28;

    // Tarjeta resumen con foto / iniciales
    const cardH = 22;
    doc.setFillColor(...BG_SOFT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, cursorY, contentWidth, cardH, 1.5, 1.5, 'FD');

    const imgX = marginX + 3.5;
    const imgY = cursorY + 2.5;
    const imgSize = 17;
    const formatoFoto = detectarFormatoImagenDataUrl(datos.fotoUrl);
    if (formatoFoto && datos.fotoUrl) {
      try {
        doc.addImage(datos.fotoUrl, formatoFoto, imgX, imgY, imgSize, imgSize);
        doc.setDrawColor(...NAVY);
        doc.setLineWidth(0.35);
        doc.rect(imgX, imgY, imgSize, imgSize, 'S');
      } catch {
        doc.setFillColor(...NAVY);
        doc.roundedRect(imgX, imgY, imgSize, imgSize, 2, 2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(255, 255, 255);
        doc.text(extraerIniciales(datos.nombreCompleto), imgX + imgSize / 2, imgY + 10.6, { align: 'center' });
      }
    } else {
      doc.setFillColor(...NAVY);
      doc.roundedRect(imgX, imgY, imgSize, imgSize, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(255, 255, 255);
      doc.text(extraerIniciales(datos.nombreCompleto), imgX + imgSize / 2, imgY + 10.6, { align: 'center' });
    }

    const infoX = imgX + imgSize + 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...NAVY);
    doc.text(datos.nombreCompleto, infoX, cursorY + 7.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...SLATE_BODY);
    doc.text(`${datos.cargoNombre}  ·  ${datos.areaNombre}`, infoX, cursorY + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `Documento: ${datos.tipoDocumento} ${datos.numeroDocumento}   |   Código: ${datos.codigoColaborador}   |   Ingreso: ${datos.fechaIngreso}   |   Modalidad: ${datos.modalidadTrabajo}`,
      infoX,
      cursorY + 17.2
    );

    cursorY += cardH + 4;

    // =========================================================================
    // SECCIÓN 1: IDENTIFICACIÓN PERSONAL & SOCIODEMOGRÁFICO
    // =========================================================================
    drawSectionHeader('1', 'Identificación Personal y Datos Sociodemográficos', 'Pestaña 1');
    drawFullRow('Nombre Completo', datos.nombreCompleto, { highlight: true });
    drawPairRow('Tipo Documento', datos.tipoDocumento, 'Número Documento', datos.numeroDocumento, true);
    drawPairRow('Código Empleado', datos.codigoColaborador, 'Fecha Nacimiento', datos.fechaNacimiento);
    drawPairRow('Lugar Nacimiento', datos.lugarNacimiento, 'Nacionalidad', datos.nacionalidad, true);
    drawPairRow('Género', datos.genero, 'Estado Civil', datos.estadoCivil);
    drawPairRow('Grupo Sanguíneo / RH', datos.grupoSanguineo, 'Estado Laboral', datos.estadoGeneral, true);

    if (datos.familia.length > 0) {
      drawTable(
        [
          { header: 'FAMILIAR / BENEFICIARIO', width: 92 },
          { header: 'PARENTESCO', width: 52, align: 'center' },
          { header: 'FECHA NACIMIENTO', width: contentWidth - 144, align: 'center' }
        ],
        datos.familia.map(f => [f.nombre || '—', f.parentesco || '—', f.nacimiento || '—']),
        'Sin familiares registrados.'
      );
    }

    drawGap(3.5);

    // =========================================================================
    // SECCIÓN 2: CONTACTO, RESIDENCIA Y EMERGENCIA
    // =========================================================================
    drawSectionHeader('2', 'Contacto, Residencia y Red de Emergencia', 'Pestaña 2');
    drawFullRow('Dirección de Residencia', datos.direccion, { shade: true });
    drawPairRow('Barrio', datos.barrio, 'Código Postal', datos.codigoPostal);
    drawPairRow('Ciudad / Municipio', datos.ciudad, 'Departamento', datos.departamento, true);
    drawPairRow('Teléfono Celular', datos.celular, 'Teléfono Fijo', datos.telefonoFijo);
    drawPairRow('Correo Corporativo', datos.correoCorporativo, 'Correo Personal', datos.correoPersonal, true);
    drawFullRow(
      'Contacto de Emergencia',
      `${datos.contactoEmergenciaNombre} (${datos.contactoEmergenciaParentesco}) · Tel: ${datos.contactoEmergenciaTelefono}`,
      { highlight: true }
    );

    drawGap(3.5);

    // =========================================================================
    // SECCIÓN 3: VINCULACIÓN LABORAL, CONTRATO Y ESTRUCTURA ORGÁNICA
    // =========================================================================
    drawSectionHeader('3', 'Vinculación Laboral, Contrato y Estructura Orgánica', 'Pestañas 3 y 4');
    drawPairRow('Cargo Actual', datos.cargoNombre, 'Área Organizacional', datos.areaNombre, true);
    drawPairRow('Proceso', datos.procesoNombre, 'Subárea', datos.subarea);
    drawPairRow('Centro de Trabajo', datos.centroTrabajoNombre, 'Nivel Jerárquico', datos.nivelJerarquico, true);
    drawPairRow('Jefe Inmediato', datos.jefeInmediatoNombre, 'Centro de Costos', datos.centroCostos);
    drawPairRow('Tipo de Contrato', datos.tipoContrato, 'Modalidad Trabajo', datos.modalidadTrabajo, true);
    drawPairRow('Fecha Ingreso', datos.fechaIngreso, 'Inicio Contrato', datos.fechaInicioContrato);
    drawPairRow('Terminación Contrato', datos.fechaTerminacionContrato, 'Jornada Laboral', datos.jornadaLaboral, true);
    drawPairRow(
      'Lugar de Trabajo',
      datos.lugarTrabajo,
      'Periodo de Prueba',
      datos.periodoPruebaDias ? `${datos.periodoPruebaDias} días` : 'Según CST'
    );
    if (datos.fechaRetiro || datos.motivoRetiro) {
      drawFullRow(
        'Información de Retiro',
        `Fecha: ${datos.fechaRetiro || 'N/D'} · Motivo: ${datos.motivoRetiro || 'No registrado'}${datos.observacionesRetiro ? ` · Obs: ${datos.observacionesRetiro}` : ''}`,
        { shade: true }
      );
    }

    drawGap(3.5);

    // =========================================================================
    // SECCIÓN 4: COMPENSACIÓN Y DATOS BANCARIOS
    // =========================================================================
    drawSectionHeader('4', 'Compensación, Forma de Pago y Datos Bancarios', 'Pestaña 5');
    if (datos.incluirCompensacion) {
      drawPairRow('Salario Básico', formatearCOP(datos.salarioBasico), 'Tipo de Salario', datos.tipoSalario, true);
      drawPairRow('Periodicidad Pago', datos.periodicidadPago, 'Auxilio Transporte', datos.auxilioTransporte ? 'Sí aplica' : 'No aplica');
      drawPairRow('Bonificaciones', formatearCOP(datos.bonificaciones), 'Comisiones', formatearCOP(datos.comisiones), true);
      drawPairRow('Otros Salariales', formatearCOP(datos.otrosConceptosSalariales), 'No Salariales', formatearCOP(datos.otrosConceptosNoSalariales));
      drawPairRow('Forma de Pago', datos.formaPago, 'Banco', datos.banco, true);
      drawPairRow('Tipo de Cuenta', datos.tipoCuenta, 'Número de Cuenta', datos.numeroCuenta);
      if (datos.historialVigencias.length > 0) {
        drawTable(
          [
            { header: 'VIGENCIA', width: 28, align: 'center' },
            { header: 'SALARIO ANTERIOR', width: 34, align: 'right' },
            { header: 'NUEVO SALARIO', width: 34, align: 'right' },
            { header: 'TIPO', width: 28, align: 'center' },
            { header: 'MOTIVO DEL AJUSTE', width: contentWidth - 124 }
          ],
          datos.historialVigencias.slice(0, 6).map(v => [
            v.fechaVigencia || '—',
            formatearCOP(v.salarioAnterior),
            formatearCOP(v.nuevoSalario),
            v.tipoSalario || 'Ordinario',
            v.motivoCambio || 'Actualización salarial'
          ]),
          'Sin cambios salariales históricos.'
        );
      }
    } else {
      drawFullRow('Confidencialidad', 'Información salarial y bancaria reservada por perfil de usuario (Habeas Data).', { shade: true });
    }

    drawGap(3.5);

    // =========================================================================
    // SECCIÓN 5: SEGURIDAD SOCIAL INTEGRAL
    // =========================================================================
    drawSectionHeader('5', 'Seguridad Social Integral', 'Pestaña 6');
    drawPairRow('EPS (Salud)', datos.eps, 'Fondo de Pensiones', datos.fondoPensiones, true);
    drawPairRow('Fondo de Cesantías', datos.fondoCesantias, 'ARL', datos.arl);
    drawPairRow('Nivel de Riesgo ARL', datos.nivelRiesgoArl, 'Caja Compensación', datos.cajaCompensacion, true);
    drawPairRow('Tipo de Afiliación', datos.tipoAfiliacion, 'Estado Afiliación', datos.estadoAfiliacion);
    drawFullRow('Fecha de Afiliación', datos.fechaAfiliacion, { shade: true });

    // =========================================================================
    // SECCIÓN 6: SALDOS INICIALES / EMPALME (SI EXISTEN)
    // =========================================================================
    if (datos.saldoInicial) {
      drawGap(3.5);
      const s = datos.saldoInicial;
      drawSectionHeader('6', 'Saldos Iniciales / Empalme de Nómina', 'Pestaña 7');
      drawPairRow('Fecha de Corte', s.fechaCorteSaldos || '—', 'Días Lab. Año Actual', String(s.diasTrabajadosAnoActual ?? 'N/D'), true);
      drawPairRow('Vacaciones Pendientes', `${s.vacacionesDiasPendientes ?? 0} días`, 'Valor Vacaciones', formatearCOP(s.vacacionesValorAcumuladoCOP));
      drawPairRow('Cesantías Acumuladas', formatearCOP(s.cesantiasSaldoAcumuladoCOP), 'Int. Cesantías', formatearCOP(s.interesesCesantiasAcumuladoCOP), true);
      drawPairRow('Base Prima Semestre', formatearCOP(s.primaServiciosBaseSemestreCOP), 'Prima Acumulada', formatearCOP(s.primaServiciosValorAcumuladoCOP));
      drawPairRow('Saldo Préstamo Emp.', formatearCOP(s.prestamoEmpresaSaldoCOP), 'Saldo Libranza', formatearCOP(s.libranzaSaldoCOP), true);
      drawPairRow('Embargo Judicial', formatearCOP(s.embargoJudicialSaldoCOP), 'Otras Ded. Fijas/Mes', formatearCOP(s.otrasDeduccionesFijasMensualCOP));
      if (s.observaciones) {
        drawFullRow('Observaciones Corte', s.observaciones, { shade: true });
      }
    }

    drawGap(3.5);

    // =========================================================================
    // SECCIÓN 7: FORMACIÓN ACADÉMICA Y EXPERIENCIA LABORAL
    // =========================================================================
    const numForm = datos.saldoInicial ? '7' : '6';
    drawSectionHeader(numForm, 'Formación Académica y Experiencia Laboral', 'Pestañas 8 y 9');
    drawFullRow('Perfil Académico Base', datos.formacionBase, { shade: true });
    drawTable(
      [
        { header: 'NIVEL', width: 28 },
        { header: 'TÍTULO / PROGRAMA', width: 58 },
        { header: 'INSTITUCIÓN', width: 48 },
        { header: 'PERIODO', width: 29, align: 'center' },
        { header: 'ESTADO', width: contentWidth - 163, align: 'center' }
      ],
      datos.estudios.map(est => [
        est.nivelEducativo || '—',
        est.tituloObtenido || est.programa || '—',
        est.institucion || '—',
        `${est.fechaInicio || '—'} / ${est.fechaFin || est.fechaGraduacion || '—'}`,
        est.estado || '—'
      ]),
      'No hay estudios académicos detallados registrados.'
    );

    drawGap(2.5);
    drawFullRow('Resumen Experiencia', datos.experienciaBase, { shade: true });
    drawTable(
      [
        { header: 'EMPRESA', width: 44 },
        { header: 'CARGO DESEMPEÑADO', width: 40 },
        { header: 'PERIODO', width: 32, align: 'center' },
        { header: 'FUNCIONES PRINCIPALES', width: contentWidth - 116 }
      ],
      datos.experiencias.map(exp => [
        exp.empresa || '—',
        exp.cargo || '—',
        `${exp.fechaIngreso || '—'}\na ${exp.fechaRetiro || 'Actual'}`,
        exp.funcionesPrincipales || '—'
      ]),
      'No hay experiencias laborales detalladas registradas.'
    );

    drawGap(3.5);

    // =========================================================================
    // SECCIÓN 8: INFORMACIÓN SG-SST & DOTACIÓN
    // =========================================================================
    const numSst = datos.saldoInicial ? '8' : '7';
    drawSectionHeader(numSst, 'Información SG-SST y Tallas de Dotación', 'Pestaña 10');
    drawPairRow(
      'Tallas de Dotación',
      `Camisa: ${datos.tallaCamisa} · Pantalón: ${datos.tallaPantalon} · Calzado: ${datos.tallaCalzado}`,
      'Concepto Aptitud',
      datos.incluirSSTConfidencial ? datos.conceptoAptitudVigente : 'Confidencial (Ley 1581/Res. 2346)',
      true
    );
    if (datos.tallasObservaciones) {
      drawFullRow('Obs. Dotación', datos.tallasObservaciones);
    }
    if (datos.incluirSSTConfidencial) {
      drawFullRow('Restricciones Activas', datos.restriccionesActivas, { shade: true });
      drawTable(
        [
          { header: 'FECHA', width: 24, align: 'center' },
          { header: 'TIPO EXAMEN', width: 30 },
          { header: 'ENTIDAD / IPS', width: 46 },
          { header: 'CONCEPTO APTITUD', width: 40 },
          { header: 'PRÓX. EXAMEN', width: contentWidth - 140, align: 'center' }
        ],
        datos.examenesOcupacionales.map(ex => [
          ex.fecha || '—',
          ex.tipoExamen || '—',
          ex.entidadIps || '—',
          ex.conceptoAptitud || '—',
          ex.fechaProximoExamen || '—'
        ]),
        'Sin exámenes ocupacionales registrados.'
      );
    } else {
      drawFullRow('Reserva Médica', 'Información médica ocupacional protegida bajo confidencialidad clínica (Resolución 2346 de 2007).', { shade: true });
    }

    drawGap(3.5);

    // =========================================================================
    // SECCIÓN 9: REPOSITORIO DE DOCUMENTOS DIGITALES
    // =========================================================================
    const numDocs = datos.saldoInicial ? '9' : '8';
    drawSectionHeader(numDocs, `Repositorio de Documentos Digitales (${datos.documentos.length})`, 'Pestaña 11');
    drawTable(
      [
        { header: 'TIPO DOCUMENTAL', width: 52 },
        { header: 'NOMBRE DEL ARCHIVO', width: 66 },
        { header: 'FECHA CARGA', width: 24, align: 'center' },
        { header: 'SOPORTE', width: 24, align: 'center' },
        { header: 'ESTADO', width: contentWidth - 166, align: 'center' }
      ],
      datos.documentos.map(d => [
        obtenerEtiquetaTipoDocumento(d),
        d.nombreArchivo || '—',
        d.fechaCarga || '—',
        esEnlaceNubeReal(d.urlArchivo) ? 'Enlace Drive' : 'Sistema',
        d.estado || 'Vigente'
      ]),
      'No hay documentos custodiados en el expediente.'
    );

    drawGap(3.5);

    // =========================================================================
    // SECCIÓN 10: BITÁCORA LABORAL (ÚLTIMOS EVENTOS)
    // =========================================================================
    const numHist = datos.saldoInicial ? '10' : '9';
    const eventosMostrar = datos.historialLaboral.slice(0, 10);
    drawSectionHeader(
      numHist,
      `Bitácora de Eventos e Historial Laboral (${datos.historialLaboral.length})`,
      datos.historialLaboral.length > 10 ? 'Mostrando 10 recientes' : 'Pestaña 12'
    );
    drawTable(
      [
        { header: 'FECHA / HORA', width: 32, align: 'center' },
        { header: 'EVENTO / TÍTULO', width: 56 },
        { header: 'USUARIO', width: 34 },
        { header: 'MOTIVO / DETALLE', width: contentWidth - 122 }
      ],
      eventosMostrar.map(ev => [
        formatearFechaHora(ev.fechaHora),
        ev.titulo || ev.accion || '—',
        ev.usuario || 'Sistema',
        ev.motivo || ev.valorNuevo || '—'
      ]),
      'Sin eventos registrados en la bitácora laboral.'
    );

    drawGap(6);

    // =========================================================================
    // BLOQUE DE FIRMAS, HABEAS DATA Y CÓDIGO QR
    // =========================================================================
    ensureSpace(46);
    const sigBoxW = (contentWidth - 40) / 2;
    const sigBoxH = 27;

    // Firma del Colaborador
    doc.setFillColor(...BG_SOFT);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, cursorY, sigBoxW, sigBoxH, 1.5, 1.5, 'FD');

    const fmtFirma = detectarFormatoImagenDataUrl(datos.firmaCandidatoUrl);
    if (fmtFirma && datos.firmaCandidatoUrl) {
      try {
        doc.addImage(datos.firmaCandidatoUrl, fmtFirma, marginX + 18, cursorY + 2.5, sigBoxW - 36, 12);
      } catch {
        // continuar con línea de firma manual
      }
    }
    doc.setDrawColor(...NAVY);
    doc.setLineWidth(0.25);
    doc.line(marginX + 6, cursorY + 17.5, marginX + sigBoxW - 6, cursorY + 17.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...NAVY);
    doc.text('FIRMA DEL COLABORADOR', marginX + sigBoxW / 2, cursorY + 21.2, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`${datos.tipoDocumento} ${datos.numeroDocumento}`, marginX + sigBoxW / 2, cursorY + 24.4, { align: 'center' });

    // Firma Gestión Humana / Empleador
    const ghX = marginX + sigBoxW + 6;
    doc.setFillColor(...BG_SOFT);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(ghX, cursorY, sigBoxW, sigBoxH, 1.5, 1.5, 'FD');
    doc.setDrawColor(...NAVY);
    doc.line(ghX + 6, cursorY + 17.5, ghX + sigBoxW - 6, cursorY + 17.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...NAVY);
    doc.text('GESTIÓN HUMANA / V.B. EMPRESA', ghX + sigBoxW / 2, cursorY + 21.2, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...SLATE_MUTED);
    doc.text('Fecha, firma y sello institucional', ghX + sigBoxW / 2, cursorY + 24.4, { align: 'center' });

    // Código QR de identificación
    const qrX = marginX + contentWidth - 28;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(qrX, cursorY, 27, sigBoxH, 1.5, 1.5, 'FD');
    try {
      const { jsonString: qrPayload } = await construirJsonQrDocumentoPdf({
        nombreEmpleado: datos.nombreCompleto,
        numeroDocumento: datos.numeroDocumento,
        idContrato: datos.codigoFicha,
        tipoDocumento: 'Ficha de Empleado',
        hashSha256: datos.hashSha256
      });
      const qrDataUrl = await QRCode.toDataURL(qrPayload, {
        errorCorrectionLevel: 'M',
        margin: 1,
        width: 240,
        color: { dark: '#18235C', light: '#FFFFFF' }
      });
      doc.addImage(qrDataUrl, 'PNG', qrX + 2.5, cursorY + 1.5, 22, 22);
    } catch {
      // Continuar sin bloquear la descarga si QR falla
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(...NAVY);
    doc.text('VERIFICACIÓN', qrX + 13.5, cursorY + 25.3, { align: 'center' });

    cursorY += sigBoxH + 3.5;

    // Aviso legal Habeas Data
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.3);
    doc.setTextColor(...SLATE_MUTED);
    const notaLegal = doc.splitTextToSize(
      `Documento confidencial para uso interno de Talento Humano y archivo laboral de ${datos.nombreEmpresa} (${datos.nitEmpresa}). Su tratamiento se rige por la Ley Estatutaria 1581 de 2012 (Protección de Datos Personales) y el Código Sustantivo del Trabajo.`,
      contentWidth
    );
    doc.text(notaLegal, marginX, cursorY + 2);

    // =========================================================================
    // PIE DE PÁGINA UNIFORME EN TODAS LAS PÁGINAS
    // =========================================================================
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(...BORDER);
      doc.setLineWidth(0.2);
      doc.line(marginX, pageHeight - 11.5, pageWidth - marginX, pageHeight - 11.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(
        `${datos.nombreEmpresa} · Ficha de Empleado ${datos.codigoFicha} · Emitida: ${datos.fechaGeneracion}`,
        marginX,
        pageHeight - 7.8
      );
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...NAVY);
      doc.text(`Página ${i} de ${totalPages}`, pageWidth - marginX, pageHeight - 7.8, { align: 'right' });
    }

    const cleanDoc = (datos.numeroDocumento || 'Empleado').replace(/[^a-zA-Z0-9]/g, '_');
    const finalFileName = nombreArchivo || `Ficha_Empleado_${cleanDoc}.pdf`;
    doc.save(finalFileName);
    return true;
  } catch (err) {
    console.error('Error al generar PDF de Ficha de Empleado:', err);
    return false;
  }
}

export async function descargarFichaEmpleadoPdf(
  empleado: Empleado,
  empresa?: ConfiguracionEmpresa,
  opciones?: OpcionesFichaEmpleadoPdf
): Promise<boolean> {
  const datos = construirDatosPdfFichaEmpleado(empleado, empresa, opciones);
  return generarPdfFichaEmpleadoVectorial(datos);
}
