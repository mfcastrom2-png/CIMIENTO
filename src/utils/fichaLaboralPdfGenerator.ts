import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import {
  ConfiguracionEmpresa,
  Empleado,
  EstudioAcademicoEmpleado,
  EtapaVinculacion,
  ExperienciaLaboralEmpleado
} from '../types';
import { construirJsonQrDocumentoPdf } from '../services/verificacionCertificadosService';
import { normalizarEstudiosEmpleado, obtenerFechaInicioLabores } from './fechaLaboralUtils';

export interface OverridesFichaLaboral {
  fechaNacimiento?: string;
  lugarNacimiento?: string;
  nacionalidad?: string;
  genero?: string;
  estadoCivil?: string;
  grupoSanguineo?: string;
  direccion?: string;
  barrio?: string;
  departamento?: string;
  ciudad?: string;
  celular?: string;
  correoPersonal?: string;
  contactoEmergenciaNombre?: string;
  contactoEmergenciaParentesco?: string;
  contactoEmergenciaTelefono?: string;
  eps?: string;
  fondoPensiones?: string;
  fondoCesantias?: string;
  arl?: string;
  cajaCompensacion?: string;
  tallaCamisa?: string;
  tallaPantalon?: string;
  tallaCalzado?: string;
  estudios?: EstudioAcademicoEmpleado[];
  experiencias?: ExperienciaLaboralEmpleado[];
  autorizaHabeasData?: boolean;
  declaraVeracidad?: boolean;
}

export interface DatosPdfFichaLaboral {
  codigoFicha: string;
  codigoColaborador: string;
  etapaActual: EtapaVinculacion | string;
  etapaLabel: string;
  estadoGeneralLabel: string;
  fechaGeneracion: string;
  fechaRadicacionHv?: string;
  nombreEmpresa: string;
  nitEmpresa: string;
  domicilioEmpresa: string;
  ciudadEmpresa: string;

  // Identificación y datos sociodemográficos
  nombreCompleto: string;
  tipoDocumento: string;
  numeroDocumento: string;
  fechaNacimiento: string;
  lugarNacimiento: string;
  nacionalidad: string;
  genero: string;
  estadoCivil: string;
  grupoSanguineo: string;

  // Contexto laboral / postulación
  cargoNombre: string;
  areaNombre: string;
  tipoContrato: string;
  modalidadTrabajo: string;
  fechaInicioLabores: string;

  // Residencia, contacto y emergencia
  direccion: string;
  barrio: string;
  departamento: string;
  ciudad: string;
  celular: string;
  correoPersonal: string;
  contactoEmergenciaNombre: string;
  contactoEmergenciaParentesco: string;
  contactoEmergenciaTelefono: string;

  // Seguridad social & dotación
  eps: string;
  fondoPensiones: string;
  fondoCesantias: string;
  arl: string;
  cajaCompensacion: string;
  fechaAfiliacion: string;
  estadoAfiliacion: string;
  tallaCamisa: string;
  tallaPantalon: string;
  tallaCalzado: string;

  // Formación y experiencia
  formacionBase: string;
  experienciaBase: string;
  estudios: EstudioAcademicoEmpleado[];
  experiencias: ExperienciaLaboralEmpleado[];

  // Autorizaciones & firma
  autorizaHabeasData: boolean;
  declaraVeracidad: boolean;
  firmaCapturadaUrl?: string | null;
  firmaFechaHora?: string;
  hashSha256?: string;
}

function obtenerEtapaLabel(etapa: string, activo?: boolean): string {
  switch (etapa) {
    case 'pre_seleccion':
      return 'Etapa 1: Pre-selección (Preingreso)';
    case 'hoja_vida_completada':
      return 'Etapa 2: Hoja de Vida Radicada';
    case 'pendiente_firma_contrato':
      return 'Etapa 3: Pendiente Firma de Contrato';
    case 'contrato_firmado':
      return 'Etapa 4: Contrato Suscrito';
    case 'vinculado_activo':
      return activo ? 'Colaborador Activo · Formalizado' : 'Vinculación Formalizada';
    default:
      return activo ? 'Colaborador Activo' : 'Preingreso / Vinculación';
  }
}

function limpiarValorTexto(valor?: string | null, fallback = 'No registrado'): string {
  const clean = (valor || '').trim();
  if (!clean || clean === 'Pendiente por candidato' || clean === 'Pendiente afiliación') {
    return fallback;
  }
  return clean;
}

function formatearFechaHoraLegible(iso?: string): string {
  if (!iso) return new Date().toLocaleDateString('es-CO');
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

export function construirDatosPdfFichaLaboral(
  empleado: Empleado,
  empresa?: ConfiguracionEmpresa,
  overrides?: OverridesFichaLaboral
): DatosPdfFichaLaboral {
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
    'CANDIDATO / COLABORADOR'
  );

  const tipoDocumento = (empleado.persona?.tipoDocumento || empleado.tipoDocumento || 'C.C.').trim();
  const numeroDocumento = (empleado.documento || empleado.persona?.numeroDocumento || 'S/D').trim();
  const docSoloAlfanum = numeroDocumento.replace(/[^a-zA-Z0-9]/g, '') || 'SINID';
  const codigoFicha = `FL-${docSoloAlfanum}`;
  const codigoColaborador = (empleado.codigo || empleado.codigoInterno || numeroDocumento).trim();

  const etapaActual: EtapaVinculacion | string =
    empleado.vinculacion?.etapaActual || (empleado.activo ? 'vinculado_activo' : 'pre_seleccion');

  const nombreEmpresa = empresa?.razonSocial || empresa?.nombreComercial || 'B GROUP INGENIERÍA S.A.S.';
  const nitEmpresa = empresa?.nit
    ? `NIT ${empresa.nit}${empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}`
    : 'NIT 900.995.955-2';
  const domicilioEmpresa = empresa?.contacto?.direccion || 'Urbanización Villa Rubia, Manzana F, Lote 4';
  const ciudadEmpresa = empresa?.contacto?.ciudad || 'Cartagena de Indias';

  const estudiosFuente = overrides?.estudios ?? empleado.estudios ?? [];
  const estudiosNormalizados = normalizarEstudiosEmpleado(estudiosFuente).filter(est =>
    Boolean(est.tituloObtenido?.trim() || est.programa?.trim() || est.institucion?.trim())
  );

  const experienciasFuente = overrides?.experiencias ?? empleado.experiencias ?? [];
  const experienciasLimpias = experienciasFuente.filter(exp =>
    Boolean(exp.empresa?.trim() || exp.cargo?.trim())
  );

  const yaRadicoHojaVida =
    etapaActual !== 'pre_seleccion' || Boolean(empleado.vinculacion?.fechaHojaVidaCompletada);

  const fechaInicio = obtenerFechaInicioLabores(empleado, '') || 'Por definir en contratación';
  const contratoDigital = empleado.vinculacion?.contratoDigital;

  return {
    codigoFicha,
    codigoColaborador,
    etapaActual,
    etapaLabel: obtenerEtapaLabel(etapaActual, empleado.activo),
    estadoGeneralLabel: empleado.estadoLaboral || empleado.laboral?.estado || (empleado.activo ? 'Activo' : 'Pre-selección'),
    fechaGeneracion: new Date().toLocaleString('es-CO', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }),
    fechaRadicacionHv: empleado.vinculacion?.fechaHojaVidaCompletada
      ? formatearFechaHoraLegible(empleado.vinculacion.fechaHojaVidaCompletada)
      : undefined,
    nombreEmpresa,
    nitEmpresa,
    domicilioEmpresa,
    ciudadEmpresa,

    nombreCompleto,
    tipoDocumento,
    numeroDocumento,
    fechaNacimiento: limpiarValorTexto(overrides?.fechaNacimiento ?? empleado.persona?.fechaNacimiento),
    lugarNacimiento: limpiarValorTexto(overrides?.lugarNacimiento ?? empleado.persona?.lugarNacimiento),
    nacionalidad: limpiarValorTexto(overrides?.nacionalidad ?? empleado.persona?.nacionalidad, 'Colombiana'),
    genero: limpiarValorTexto(
      (overrides?.genero ?? empleado.persona?.genero) === 'No especificado'
        ? ''
        : (overrides?.genero ?? empleado.persona?.genero),
      'No especificado'
    ),
    estadoCivil: limpiarValorTexto(overrides?.estadoCivil ?? empleado.persona?.estadoCivil, 'No registrado'),
    grupoSanguineo: limpiarValorTexto(overrides?.grupoSanguineo ?? empleado.persona?.grupoSanguineo, 'No registrado'),

    cargoNombre: limpiarValorTexto(
      contratoDigital?.cargoNombre || empleado.laboral?.cargoNombre,
      'Cargo por asignar'
    ),
    areaNombre: limpiarValorTexto(
      contratoDigital?.areaNombre || empleado.laboral?.areaNombre,
      'Área por asignar'
    ),
    tipoContrato: limpiarValorTexto(
      contratoDigital?.tipoContrato || empleado.laboral?.tipoContrato || empleado.contrato?.tipo,
      'Por definir en contratación'
    ),
    modalidadTrabajo: limpiarValorTexto(
      contratoDigital?.modalidadTrabajo || empleado.laboral?.modalidadTrabajo,
      'Presencial'
    ),
    fechaInicioLabores: fechaInicio,

    direccion: limpiarValorTexto(overrides?.direccion ?? empleado.contacto?.direccion),
    barrio: limpiarValorTexto(overrides?.barrio ?? empleado.contacto?.barrio, 'No especificado'),
    departamento: limpiarValorTexto(overrides?.departamento ?? empleado.contacto?.departamento, 'No registrado'),
    ciudad: limpiarValorTexto(overrides?.ciudad ?? empleado.contacto?.ciudad, 'No registrada'),
    celular: limpiarValorTexto(overrides?.celular ?? empleado.contacto?.celular ?? empleado.telefono),
    correoPersonal: limpiarValorTexto(
      overrides?.correoPersonal ?? empleado.contacto?.correoPersonal ?? empleado.email
    ),
    contactoEmergenciaNombre: limpiarValorTexto(
      overrides?.contactoEmergenciaNombre ?? empleado.contacto?.contactoEmergenciaNombre
    ),
    contactoEmergenciaParentesco: limpiarValorTexto(
      overrides?.contactoEmergenciaParentesco ?? empleado.contacto?.contactoEmergenciaParentesco
    ),
    contactoEmergenciaTelefono: limpiarValorTexto(
      overrides?.contactoEmergenciaTelefono ?? empleado.contacto?.contactoEmergenciaTelefono
    ),

    eps: limpiarValorTexto(overrides?.eps ?? empleado.seguridadSocial?.eps, 'Pendiente por definir'),
    fondoPensiones: limpiarValorTexto(
      overrides?.fondoPensiones ?? empleado.seguridadSocial?.fondoPensiones,
      'Pendiente por definir'
    ),
    fondoCesantias: limpiarValorTexto(
      overrides?.fondoCesantias ?? empleado.seguridadSocial?.fondoCesantias,
      'Pendiente por definir'
    ),
    arl: limpiarValorTexto(
      overrides?.arl ?? empleado.seguridadSocial?.arl ?? empresa?.seguridadSocial?.arl,
      'Asignada por empresa'
    ),
    cajaCompensacion: limpiarValorTexto(
      overrides?.cajaCompensacion ?? empleado.seguridadSocial?.cajaCompensacion ?? empresa?.seguridadSocial?.cajaCompensacion,
      'Asignada por empresa'
    ),
    fechaAfiliacion: limpiarValorTexto(
      empleado.seguridadSocial?.fechaAfiliacion,
      'Pendiente formalización GH'
    ),
    estadoAfiliacion: limpiarValorTexto(empleado.seguridadSocial?.estadoAfiliacion, 'En trámite'),
    tallaCamisa: limpiarValorTexto(
      overrides?.tallaCamisa ??
        empleado.tallasDotacion?.camisa ??
        empleado.dotacion?.camisa ??
        empleado.sst?.tallas?.camisa,
      'N/D'
    ),
    tallaPantalon: limpiarValorTexto(
      overrides?.tallaPantalon ??
        empleado.tallasDotacion?.pantalon ??
        empleado.dotacion?.pantalon ??
        empleado.sst?.tallas?.pantalon,
      'N/D'
    ),
    tallaCalzado: limpiarValorTexto(
      overrides?.tallaCalzado ??
        empleado.tallasDotacion?.calzado ??
        empleado.dotacion?.calzado ??
        empleado.sst?.tallas?.calzado,
      'N/D'
    ),

    formacionBase: limpiarValorTexto(empleado.formacion, 'Sin perfil base registrado'),
    experienciaBase: limpiarValorTexto(empleado.experiencia, 'Sin trayectoria base registrada'),
    estudios: estudiosNormalizados,
    experiencias: experienciasLimpias,

    autorizaHabeasData: overrides?.autorizaHabeasData ?? yaRadicoHojaVida,
    declaraVeracidad: overrides?.declaraVeracidad ?? yaRadicoHojaVida,
    firmaCapturadaUrl: contratoDigital?.firmaCandidatoUrl || null,
    firmaFechaHora: contratoDigital?.firmaFechaHora || empleado.vinculacion?.fechaHojaVidaCompletada,
    hashSha256: contratoDigital?.hashSha256
  };
}

/**
 * Genera y descarga la versión PDF vectorial de alta fidelidad de la
 * Ficha Laboral de Pre-ingreso / Hoja de Vida Digital del colaborador.
 */
export async function generarPdfFichaLaboralVectorial(
  datos: DatosPdfFichaLaboral,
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
    const marginX = 16;
    const topMargin = 16;
    const bottomMargin = 16;
    const contentWidth = pageWidth - marginX * 2; // 183.9 mm
    const maxY = pageHeight - bottomMargin;

    const NAVY: [number, number, number] = [24, 35, 92];
    const INDIGO: [number, number, number] = [67, 56, 202];
    const SLATE_DARK: [number, number, number] = [15, 23, 42];
    const SLATE_BODY: [number, number, number] = [30, 41, 59];
    const SLATE_MUTED: [number, number, number] = [100, 116, 139];
    const BORDER_LIGHT: [number, number, number] = [203, 213, 225];
    const BG_SOFT: [number, number, number] = [248, 250, 252];
    const BG_HIGHLIGHT: [number, number, number] = [238, 242, 255];
    const EMERALD: [number, number, number] = [4, 120, 87];
    const AMBER: [number, number, number] = [180, 83, 9];

    let cursorY = topMargin;

    const ensureSpace = (neededMm: number) => {
      if (cursorY + neededMm > maxY) {
        doc.addPage();
        cursorY = topMargin + 3;
      }
    };

    const drawSectionHeader = (titulo: string, subtituloDerecha: string) => {
      ensureSpace(15);
      doc.setFillColor(...NAVY);
      doc.rect(marginX, cursorY, contentWidth, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(255, 255, 255);
      doc.text(titulo, marginX + 3.5, cursorY + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(203, 213, 225);
      doc.text(subtituloDerecha, marginX + contentWidth - 3.5, cursorY + 4.8, { align: 'right' });
      cursorY += 7;
    };

    const drawFullRow = (
      label: string,
      value: string,
      options?: { highlight?: boolean; shade?: boolean }
    ) => {
      const labelW = 46;
      const valW = contentWidth - labelW;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      const labelLines = doc.splitTextToSize(label, labelW - 5);

      doc.setFont('helvetica', options?.highlight ? 'bold' : 'normal');
      doc.setFontSize(8.2);
      const valLines = doc.splitTextToSize(value || 'No registrado', valW - 5);

      const lineCount = Math.max(labelLines.length, valLines.length);
      const rowH = Math.max(6.4, lineCount * 3.9 + 2.6);
      ensureSpace(rowH);

      if (options?.highlight) {
        doc.setFillColor(...BG_HIGHLIGHT);
      } else if (options?.shade) {
        doc.setFillColor(...BG_SOFT);
      } else {
        doc.setFillColor(255, 255, 255);
      }

      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.2);
      doc.rect(marginX, cursorY, contentWidth, rowH, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(...(options?.highlight ? NAVY : SLATE_MUTED));
      doc.text(labelLines, marginX + 3, cursorY + 4.2);

      doc.setFont('helvetica', options?.highlight ? 'bold' : 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...(options?.highlight ? NAVY : SLATE_DARK));
      doc.text(valLines, marginX + labelW + 2, cursorY + 4.2);

      cursorY += rowH;
    };

    const drawPairedRow = (
      leftLabel: string,
      leftVal: string,
      rightLabel: string,
      rightVal: string,
      shade = false
    ) => {
      const halfW = contentWidth / 2;
      const lblW = 34;
      const valW = halfW - lblW;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      const lLblLines = doc.splitTextToSize(leftLabel, lblW - 4);
      const rLblLines = doc.splitTextToSize(rightLabel, lblW - 4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const lValLines = doc.splitTextToSize(leftVal || 'No registrado', valW - 4);
      const rValLines = doc.splitTextToSize(rightVal || 'No registrado', valW - 4);

      const maxLines = Math.max(lLblLines.length, lValLines.length, rLblLines.length, rValLines.length);
      const rowH = Math.max(6.4, maxLines * 3.8 + 2.5);
      ensureSpace(rowH);

      doc.setFillColor(...(shade ? BG_SOFT : ([255, 255, 255] as [number, number, number])));
      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.2);
      doc.rect(marginX, cursorY, halfW, rowH, 'FD');
      doc.rect(marginX + halfW, cursorY, halfW, rowH, 'FD');

      // Columna izquierda
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(lLblLines, marginX + 2.5, cursorY + 4.1);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...SLATE_DARK);
      doc.text(lValLines, marginX + lblW + 1, cursorY + 4.1);

      // Columna derecha
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(rLblLines, marginX + halfW + 2.5, cursorY + 4.1);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...SLATE_DARK);
      doc.text(rValLines, marginX + halfW + lblW + 1, cursorY + 4.1);

      cursorY += rowH;
    };

    // =========================================================================
    // ENCABEZADO CORPORATIVO DE LA FICHA LABORAL
    // =========================================================================
    doc.setDrawColor(...NAVY);
    doc.setFillColor(...BG_SOFT);
    doc.setLineWidth(0.5);
    doc.roundedRect(marginX, cursorY, contentWidth, 27, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...NAVY);
    doc.text(`${datos.nombreEmpresa.toUpperCase()}`, marginX + 4, cursorY + 6.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE_BODY);
    doc.text(`${datos.nitEmpresa} · Dirección de Gestión Humana`, marginX + 4, cursorY + 11.8);
    doc.text(`${datos.domicilioEmpresa}, ${datos.ciudadEmpresa}`, marginX + 4, cursorY + 16.2);

    const esCompletada = datos.etapaActual !== 'pre_seleccion';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(...(esCompletada ? EMERALD : AMBER));
    doc.text(datos.etapaLabel.toUpperCase(), marginX + 4, cursorY + 21.8);

    // Recuadro derecho de identificación de ficha
    const boxW = 66;
    const boxX = marginX + contentWidth - boxW - 3;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.3);
    doc.roundedRect(boxX, cursorY + 2.5, boxW, 22, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...NAVY);
    doc.text('FICHA LABORAL DE INGRESO', boxX + boxW - 3, cursorY + 7.2, { align: 'right' });
    doc.text('HOJA DE VIDA DIGITAL', boxX + boxW - 3, cursorY + 10.6, { align: 'right' });

    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...INDIGO);
    doc.text(datos.codigoFicha, boxX + boxW - 3, cursorY + 16, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`Emitida: ${datos.fechaGeneracion}`, boxX + boxW - 3, cursorY + 20.8, { align: 'right' });

    cursorY += 31;

    // =========================================================================
    // SECCIÓN 1: IDENTIFICACIÓN PERSONAL Y DATOS SOCIODEMOGRÁFICOS
    // =========================================================================
    drawSectionHeader('1. IDENTIFICACIÓN PERSONAL Y DATOS SOCIODEMOGRÁFICOS', 'Formulario Pre-ingreso');
    drawFullRow('Nombres y Apellidos:', datos.nombreCompleto.toUpperCase(), { highlight: true });
    drawPairedRow(
      'Documento:',
      `${datos.tipoDocumento} ${datos.numeroDocumento}`,
      'Código Interno:',
      datos.codigoColaborador,
      true
    );
    drawPairedRow(
      'Fecha Nac.:',
      datos.fechaNacimiento,
      'Lugar Nac.:',
      datos.lugarNacimiento,
      false
    );
    drawPairedRow('Nacionalidad:', datos.nacionalidad, 'Género:', datos.genero, true);
    drawPairedRow(
      'Estado Civil:',
      datos.estadoCivil,
      'Grupo RH:',
      datos.grupoSanguineo,
      false
    );
    drawPairedRow('Cargo Postulado:', datos.cargoNombre, 'Área:', datos.areaNombre, true);
    drawPairedRow(
      'Fecha Inicio:',
      datos.fechaInicioLabores,
      'Tipo Contrato:',
      `${datos.tipoContrato} (${datos.modalidadTrabajo})`,
      false
    );

    cursorY += 4.5;

    // =========================================================================
    // SECCIÓN 2: RESIDENCIA, CONTACTO Y EMERGENCIAS
    // =========================================================================
    drawSectionHeader('2. RESIDENCIA, CONTACTO Y EMERGENCIAS', 'Decreto 1072 de 2015');
    drawFullRow('Dirección Residencia:', datos.direccion, { shade: false });
    drawPairedRow('Barrio:', datos.barrio, 'Ciudad / Mpio:', datos.ciudad, true);
    drawPairedRow('Departamento:', datos.departamento, 'Celular:', datos.celular, false);
    drawFullRow('Correo Personal:', datos.correoPersonal, { shade: true });

    // Sub-bloque Contacto de Emergencia
    ensureSpace(14);
    doc.setFillColor(254, 243, 199); // amber-100 suave
    doc.setDrawColor(252, 211, 77);
    doc.setLineWidth(0.25);
    doc.rect(marginX, cursorY, contentWidth, 5.8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(146, 64, 14);
    doc.text('CONTACTO EN CASO DE EMERGENCIA (OBLIGATORIO SG-SST)', marginX + 3, cursorY + 4);
    cursorY += 5.8;

    drawFullRow(
      'Nombre y Parentesco:',
      `${datos.contactoEmergenciaNombre} (${datos.contactoEmergenciaParentesco})  ·  Teléfono: ${datos.contactoEmergenciaTelefono}`,
      { shade: false }
    );

    cursorY += 4.5;

    // =========================================================================
    // SECCIÓN 3: SEGURIDAD SOCIAL INTEGRAL Y DOTACIÓN LABORAL
    // =========================================================================
    drawSectionHeader('3. SEGURIDAD SOCIAL INTEGRAL Y DOTACIÓN LABORAL', 'Art. 230 CST');
    drawPairedRow('EPS (Salud):', datos.eps, 'Fondo Pensión:', datos.fondoPensiones, false);
    drawPairedRow('Cesantías:', datos.fondoCesantias, 'ARL Empresa:', datos.arl, true);
    drawPairedRow(
      'Caja Comp.:',
      datos.cajaCompensacion,
      'Estado / Fecha:',
      `${datos.estadoAfiliacion} · ${datos.fechaAfiliacion}`,
      false
    );

    // 3 tarjetas compactas de tallas de dotación
    ensureSpace(17);
    const tallaGap = 3;
    const tallaW = (contentWidth - tallaGap * 2) / 3;
    const tallasCards = [
      { label: 'TALLA CAMISA / BLUSA', val: datos.tallaCamisa },
      { label: 'TALLA PANTALÓN', val: datos.tallaPantalon },
      { label: 'CALZADO / BOTAS SST', val: datos.tallaCalzado }
    ];
    for (let i = 0; i < tallasCards.length; i++) {
      const tx = marginX + i * (tallaW + tallaGap);
      doc.setFillColor(...BG_SOFT);
      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.2);
      doc.rect(tx, cursorY, tallaW, 13, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(tallasCards[i].label, tx + tallaW / 2, cursorY + 4.3, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...NAVY);
      doc.text(tallasCards[i].val, tx + tallaW / 2, cursorY + 10.2, { align: 'center' });
    }
    cursorY += 17;

    // =========================================================================
    // SECCIÓN 4: TÍTULOS Y FORMACIÓN ACADÉMICA
    // =========================================================================
    drawSectionHeader(
      '4. TÍTULOS Y FORMACIÓN ACADÉMICA',
      `${datos.estudios.length} registro(s)`
    );

    const drawEstudiosTableHeader = () => {
      ensureSpace(7);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.2);
      doc.rect(marginX, cursorY, contentWidth, 6.2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.setTextColor(...NAVY);
      doc.text('Nivel', marginX + 2.5, cursorY + 4.2);
      doc.text('Título Obtenido / Programa', marginX + 32, cursorY + 4.2);
      doc.text('Institución Educativa', marginX + 98, cursorY + 4.2);
      doc.text('Graduación / Estado', marginX + 152, cursorY + 4.2);
      cursorY += 6.2;
    };

    if (datos.estudios.length > 0) {
      drawEstudiosTableHeader();
      for (let i = 0; i < datos.estudios.length; i++) {
        const est = datos.estudios[i];
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        const nivelLines = doc.splitTextToSize(est.nivelEducativo || 'Estudio', 27);
        const tituloLines = doc.splitTextToSize(est.tituloObtenido || est.programa || 'Sin título', 62);
        const instLines = doc.splitTextToSize(est.institucion || 'No especificada', 50);
        const gradTexto = [est.fechaGraduacion || est.fechaFin || '', est.estado || 'Graduado']
          .filter(Boolean)
          .join(' · ');
        const gradLines = doc.splitTextToSize(gradTexto, 29);

        const maxL = Math.max(nivelLines.length, tituloLines.length, instLines.length, gradLines.length);
        const rowH = Math.max(6.5, maxL * 3.8 + 2.6);

        if (cursorY + rowH > maxY) {
          doc.addPage();
          cursorY = topMargin + 3;
          drawEstudiosTableHeader();
        }

        doc.setFillColor(...(i % 2 === 1 ? BG_SOFT : ([255, 255, 255] as [number, number, number])));
        doc.setDrawColor(...BORDER_LIGHT);
        doc.setLineWidth(0.2);
        doc.rect(marginX, cursorY, contentWidth, rowH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(...NAVY);
        doc.text(nivelLines, marginX + 2.5, cursorY + 4.1);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(...SLATE_DARK);
        doc.text(tituloLines, marginX + 32, cursorY + 4.1);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...SLATE_BODY);
        doc.text(instLines, marginX + 98, cursorY + 4.1);

        doc.setFontSize(7.4);
        doc.setTextColor(...SLATE_MUTED);
        doc.text(gradLines, marginX + 152, cursorY + 4.1);

        cursorY += rowH;
      }
    } else {
      drawFullRow('Formación Base:', datos.formacionBase, { shade: true });
    }

    cursorY += 4.5;

    // =========================================================================
    // SECCIÓN 5: TRAYECTORIA Y EXPERIENCIA LABORAL PREVIA
    // =========================================================================
    drawSectionHeader(
      '5. TRAYECTORIA Y EXPERIENCIA LABORAL PREVIA',
      `${datos.experiencias.length} registro(s)`
    );

    if (datos.experiencias.length > 0) {
      for (let i = 0; i < datos.experiencias.length; i++) {
        const exp = datos.experiencias[i];
        const periodo = `${exp.fechaIngreso || 'N/D'} — ${exp.fechaRetiro || 'Actual'}`;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.7);
        const funcLines = exp.funcionesPrincipales?.trim()
          ? doc.splitTextToSize(`Funciones: ${exp.funcionesPrincipales.trim()}`, contentWidth - 7)
          : [];
        const cardH = 11.5 + (funcLines.length > 0 ? funcLines.length * 3.7 + 1.5 : 0);

        ensureSpace(cardH);
        doc.setFillColor(...(i % 2 === 0 ? ([255, 255, 255] as [number, number, number]) : BG_SOFT));
        doc.setDrawColor(...BORDER_LIGHT);
        doc.setLineWidth(0.2);
        doc.rect(marginX, cursorY, contentWidth, cardH, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(...NAVY);
        doc.text((exp.cargo || 'Cargo desempeñado').slice(0, 62), marginX + 3, cursorY + 4.5);

        doc.setFont('courier', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(...SLATE_MUTED);
        doc.text(periodo, marginX + contentWidth - 3, cursorY + 4.5, { align: 'right' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.7);
        doc.setTextColor(...SLATE_DARK);
        doc.text(`Empresa / Empleador: ${exp.empresa || 'No registrada'}`, marginX + 3, cursorY + 9);

        if (funcLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.6);
          doc.setTextColor(...SLATE_BODY);
          doc.text(funcLines, marginX + 3, cursorY + 13.2);
        }

        cursorY += cardH;
      }
    } else {
      drawFullRow('Trayectoria Base:', datos.experienciaBase, { shade: true });
    }

    cursorY += 5;

    // =========================================================================
    // SECCIÓN 6: AUTORIZACIONES LEGALES, FIRMAS Y SELLO DE VERIFICACIÓN QR
    // =========================================================================
    ensureSpace(88);
    drawSectionHeader('6. AUTORIZACIONES LEGALES, RATIFICACIÓN Y VERIFICACIÓN', 'Ley 1581/2012 · Art. 62 CST');

    const textoHabeas =
      `[${datos.autorizaHabeasData ? 'AUTORIZADO' : 'PENDIENTE'}] Autorización de Tratamiento de Datos Personales (Ley 1581 de 2012 y Decreto 1377 de 2013): ` +
      `El titular autoriza de manera libre, previa, expresa e informada a ${datos.nombreEmpresa} para recolectar, almacenar y tratar sus datos personales exclusivamente para selección, contratación laboral, afiliaciones a Seguridad Social Integral y custodia del expediente digital único.`;

    const textoJuramento =
      `[${datos.declaraVeracidad ? 'ACEPTADO' : 'PENDIENTE'}] Declaración Juramentada de Veracidad (Art. 62 CST): ` +
      `Declara bajo la gravedad de juramento que toda la información consignada en esta Ficha Laboral es verídica, fidedigna y susceptible de comprobación documental.`;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    const habeasLines = doc.splitTextToSize(textoHabeas, contentWidth - 6);
    const juraLines = doc.splitTextToSize(textoJuramento, contentWidth - 6);
    const legalBoxH = habeasLines.length * 3.5 + juraLines.length * 3.5 + 7;

    ensureSpace(legalBoxH + 62);
    doc.setFillColor(...BG_SOFT);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.2);
    doc.rect(marginX, cursorY, contentWidth, legalBoxH, 'FD');

    doc.setTextColor(...SLATE_BODY);
    doc.text(habeasLines, marginX + 3, cursorY + 4.2);
    doc.text(juraLines, marginX + 3, cursorY + 4.2 + habeasLines.length * 3.5 + 2);
    cursorY += legalBoxH + 3.5;

    // Tarjetas de Firma (Candidato / Trabajador y Gestión Humana)
    const cardGap = 5;
    const cardW = (contentWidth - cardGap) / 2;
    const cardH = 34;
    ensureSpace(cardH + 26);

    // Izquierda: Trabajador / Candidato
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(marginX, cursorY, cardW, cardH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...NAVY);
    doc.text('FIRMA DEL CANDIDATO / TRABAJADOR:', marginX + 3, cursorY + 4.8);

    if (datos.firmaCapturadaUrl && datos.firmaCapturadaUrl.startsWith('data:image/')) {
      try {
        doc.addImage(datos.firmaCapturadaUrl, 'PNG', marginX + 10, cursorY + 6.5, cardW - 20, 13, undefined, 'FAST');
      } catch {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(...SLATE_MUTED);
        doc.text('[Firma Digital Registrada]', marginX + cardW / 2, cursorY + 14, { align: 'center' });
      }
    } else {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(
        datos.fechaRadicacionHv ? '(Radicado electrónicamente en Portal de Vinculación)' : '(Espacio para firma física o ratificación digital)',
        marginX + cardW / 2,
        cursorY + 15,
        { align: 'center' }
      );
    }

    doc.setDrawColor(...BORDER_LIGHT);
    doc.line(marginX + 4, cursorY + 21, marginX + cardW - 4, cursorY + 21);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_DARK);
    doc.text(datos.nombreCompleto.slice(0, 44), marginX + 3, cursorY + 25.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`${datos.tipoDocumento} ${datos.numeroDocumento}`, marginX + 3, cursorY + 29);
    doc.text(
      datos.fechaRadicacionHv ? `Radicación HV: ${datos.fechaRadicacionHv}` : `Emitido: ${datos.fechaGeneracion}`,
      marginX + 3,
      cursorY + 32.3
    );

    // Derecha: Gestión Humana
    const rightX = marginX + cardW + cardGap;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(rightX, cursorY, cardW, cardH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...NAVY);
    doc.text('VALIDACIÓN DIRECCIÓN DE GESTIÓN HUMANA:', rightX + 3, cursorY + 4.8);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_MUTED);
    doc.text('Recepción y verificación documental de ingreso', rightX + cardW / 2, cursorY + 15, { align: 'center' });

    doc.setDrawColor(...BORDER_LIGHT);
    doc.line(rightX + 4, cursorY + 21, rightX + cardW - 4, cursorY + 21);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_DARK);
    doc.text(datos.nombreEmpresa.slice(0, 44), rightX + 3, cursorY + 25.2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(`${datos.nitEmpresa} · Gestión del Talento Humano`, rightX + 3, cursorY + 29);
    doc.text(`Estado: ${datos.estadoGeneralLabel}`, rightX + 3, cursorY + 32.3);

    cursorY += cardH + 3.5;

    // Bloque QR institucional
    ensureSpace(24);
    doc.setFillColor(...BG_SOFT);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(marginX, cursorY, contentWidth, 22, 1.5, 1.5, 'FD');

    try {
      const { jsonString: qrPayload } = await construirJsonQrDocumentoPdf({
        nombreEmpleado: datos.nombreCompleto,
        numeroDocumento: datos.numeroDocumento,
        idContrato: datos.codigoFicha,
        tipoDocumento: 'Ficha Laboral',
        hashSha256: datos.hashSha256
      });
      const qrDataUrl = await QRCode.toDataURL(qrPayload, {
        width: 220,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#18235C', light: '#FFFFFF' }
      });
      doc.addImage(qrDataUrl, 'PNG', marginX + 2.5, cursorY + 2, 18, 18);
    } catch {
      // Continuar sin bloquear la descarga si QR falla
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...NAVY);
    doc.text('Sello de Trazabilidad · Ficha Laboral Digital', marginX + 23, cursorY + 6.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...SLATE_BODY);
    doc.text(
      `Código: ${datos.codigoFicha} · Titular: ${datos.nombreCompleto} (${datos.tipoDocumento} ${datos.numeroDocumento})`,
      marginX + 23,
      cursorY + 11
    );
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.7);
    doc.setTextColor(...SLATE_MUTED);
    doc.text(
      `Documento generado desde el formulario de pre-ingreso del Portal de Gestión del Talento Humano · Ley 1581/2012 y Dec. 1072/2015.`,
      marginX + 23,
      cursorY + 16.2
    );

    // =========================================================================
    // ENCABEZADOS Y PIES DE PÁGINA CORRELATIVOS
    // =========================================================================
    const totalPages = doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);

      if (page > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...SLATE_MUTED);
        doc.text(
          `${datos.nombreEmpresa.toUpperCase()} · FICHA LABORAL DE INGRESO`,
          marginX,
          10.5
        );
        doc.setFont('courier', 'bold');
        doc.text(datos.codigoFicha, pageWidth - marginX, 10.5, { align: 'right' });
        doc.setDrawColor(...BORDER_LIGHT);
        doc.setLineWidth(0.2);
        doc.line(marginX, 13, pageWidth - marginX, 13);
      }

      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.2);
      doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(...SLATE_MUTED);
      doc.text(
        `${datos.nombreCompleto} (${datos.tipoDocumento} ${datos.numeroDocumento}) · ${datos.codigoFicha}`,
        marginX,
        pageHeight - 8.5
      );
      doc.setFont('helvetica', 'bold');
      doc.text(`Página ${page} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
        align: 'right'
      });
    }

    const defaultName = `Ficha_Laboral_${datos.nombreCompleto.replace(/\s+/g, '_')}_${datos.numeroDocumento}.pdf`;
    const cleanFileName = (nombreArchivo || defaultName).replace(/[\\/:*?"<>|]/g, '_');
    const finalFileName = cleanFileName.endsWith('.pdf') ? cleanFileName : `${cleanFileName}.pdf`;
    doc.save(finalFileName);
    return true;
  } catch (err) {
    console.error('[fichaLaboralPdfGenerator] Error generando PDF de Ficha Laboral:', err);
    return false;
  }
}

export async function descargarFichaLaboralPdfDesdeEmpleado(
  empleado: Empleado,
  empresa?: ConfiguracionEmpresa,
  overrides?: OverridesFichaLaboral
): Promise<boolean> {
  const datos = construirDatosPdfFichaLaboral(empleado, empresa, overrides);
  return generarPdfFichaLaboralVectorial(datos);
}
