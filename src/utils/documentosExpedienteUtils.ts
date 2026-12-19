import {
  DocumentoExpedienteEmpleado,
  Empleado,
  EventoHistorialLaboral,
  UsuarioSistema
} from '../types';
import {
  TIPOS_DOCUMENTOS_EXPEDIENTE,
  normalizarTipoDocumentoExpediente
} from '../data/colombiaData';

export type ModalidadContratoDocumento = 'digital' | 'escaneado';

export const ESTADOS_DOCUMENTO_EXPEDIENTE: Array<DocumentoExpedienteEmpleado['estado']> = [
  'Vigente',
  'Por Renovar',
  'Vencido'
];

export const MENSAJE_EXCLUSIVO_ADMIN_DOCS =
  'Acción restringida: únicamente el Administrador puede adjuntar, modificar o eliminar archivos en el Repositorio de Documentos Digitales.';

export function esEnlaceNubeReal(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return Boolean(trimmed && trimmed !== '#' && /^https?:\/\//i.test(trimmed));
}

export function esTipoContratoLaboral(tipoDocumento?: string | null): boolean {
  const norm = (normalizarTipoDocumentoExpediente(tipoDocumento) || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return (
    norm === 'contrato laboral' ||
    norm === 'contrato laboral digital' ||
    norm === 'contrato laboral (digital)' ||
    norm === 'contrato laboral escaneado' ||
    norm === 'contrato laboral (escaneado)'
  );
}

export function obtenerModalidadContratoDocumento(
  doc?: Pick<DocumentoExpedienteEmpleado, 'tipoDocumento' | 'modalidadContrato' | 'urlArchivo'> | null
): ModalidadContratoDocumento | null {
  if (!doc || !esTipoContratoLaboral(doc.tipoDocumento)) return null;

  if (doc.modalidadContrato === 'escaneado') return 'escaneado';
  if (doc.modalidadContrato === 'digital') return 'digital';

  const tipoNorm = (doc.tipoDocumento || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (tipoNorm.includes('escanead')) return 'escaneado';
  if (tipoNorm.includes('digital')) return 'digital';

  // Compatibilidad con registros históricos cargados antes de este selector:
  // si tiene enlace real en la nube se interpreta como contrato escaneado.
  return esEnlaceNubeReal(doc.urlArchivo) ? 'escaneado' : 'digital';
}

export function esContratoDigitalDocumento(
  doc?: Pick<DocumentoExpedienteEmpleado, 'tipoDocumento' | 'modalidadContrato' | 'urlArchivo'> | null
): boolean {
  return obtenerModalidadContratoDocumento(doc) === 'digital';
}

export function esContratoEscaneadoDocumento(
  doc?: Pick<DocumentoExpedienteEmpleado, 'tipoDocumento' | 'modalidadContrato' | 'urlArchivo'> | null
): boolean {
  return obtenerModalidadContratoDocumento(doc) === 'escaneado';
}

export function obtenerEtiquetaTipoDocumento(
  doc?: Pick<DocumentoExpedienteEmpleado, 'tipoDocumento' | 'modalidadContrato' | 'urlArchivo'> | null
): string {
  if (!doc) return '';
  const modalidad = obtenerModalidadContratoDocumento(doc);
  if (modalidad === 'digital') return 'Contrato Laboral (Digital)';
  if (modalidad === 'escaneado') return 'Contrato Laboral (Escaneado)';
  return normalizarTipoDocumentoExpediente(doc.tipoDocumento);
}

export function puedeAdministrarDocumentosExpediente(
  currentUser?: UsuarioSistema | { rol?: string } | null,
  isSuperAdmin = false,
  esSoloLectura = false
): boolean {
  if (esSoloLectura) return false;
  if (currentUser?.rol === 'asesor_externo') return false;
  return Boolean(
    isSuperAdmin ||
      currentUser?.rol === 'superadmin' ||
      currentUser?.rol === 'admin_gh' ||
      currentUser?.rol === 'admin'
  );
}

export function construirOpcionesTipoDocumentoExpediente(tipoActual?: string | null): string[] {
  const opciones = [...TIPOS_DOCUMENTOS_EXPEDIENTE];
  const normalizado = normalizarTipoDocumentoExpediente(tipoActual);
  if (normalizado && esTipoContratoLaboral(normalizado)) {
    return opciones;
  }
  if (normalizado && !opciones.includes(normalizado)) {
    opciones.push(normalizado);
  }
  return opciones;
}

export function obtenerEstadoDocumentoBadgeClass(estado?: string): string {
  switch (estado) {
    case 'Vencido':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case 'Por Renovar':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Vigente':
    default:
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
}

export interface DatosEdicionDocumentoExpediente {
  tipoDocumento: string;
  nombreArchivo: string;
  urlArchivo?: string;
  estado: DocumentoExpedienteEmpleado['estado'];
  fechaExpedicion?: string;
  fechaVencimiento?: string;
  observaciones?: string;
  motivo: string;
  modalidadContrato?: ModalidadContratoDocumento | '';
}

export interface ResultadoEdicionDocumentoExpediente {
  empleadoActualizado: Empleado;
  documentoActualizado: DocumentoExpedienteEmpleado;
  eventoHistorial: EventoHistorialLaboral;
  cambiosResumen: string[];
}

export function coincideDocumentoExpediente(
  candidato: DocumentoExpedienteEmpleado,
  objetivo: DocumentoExpedienteEmpleado
): boolean {
  if (objetivo.id && candidato.id) {
    return candidato.id === objetivo.id;
  }
  return (
    candidato.nombreArchivo === objetivo.nombreArchivo &&
    candidato.fechaCarga === objetivo.fechaCarga
  );
}

export function existeContratoDigitalEnExpediente(
  documentos: DocumentoExpedienteEmpleado[] | undefined,
  excluirDocumento?: DocumentoExpedienteEmpleado | null
): boolean {
  return (documentos || []).some((doc) => {
    if (excluirDocumento && coincideDocumentoExpediente(doc, excluirDocumento)) {
      return false;
    }
    return esContratoDigitalDocumento(doc);
  });
}

export function validarDocumentoContratoAntesDeGuardar(params: {
  tipoDocumento: string;
  modalidadContrato?: ModalidadContratoDocumento | '' | null;
  urlArchivo?: string;
  documentosExistentes?: DocumentoExpedienteEmpleado[];
  excluirDocumento?: DocumentoExpedienteEmpleado | null;
}): { valido: boolean; error?: string } {
  const {
    tipoDocumento,
    modalidadContrato,
    urlArchivo,
    documentosExistentes = [],
    excluirDocumento = null
  } = params;

  if (!esTipoContratoLaboral(tipoDocumento)) {
    return { valido: true };
  }

  if (modalidadContrato !== 'digital' && modalidadContrato !== 'escaneado') {
    return {
      valido: false,
      error: 'Debe seleccionar si el contrato corresponde a "Contrato Digital (Plataforma)" o a "Contrato Escaneado (Enlace Drive)".'
    };
  }

  if (modalidadContrato === 'escaneado' && !esEnlaceNubeReal(urlArchivo)) {
    return {
      valido: false,
      error: 'Para un Contrato Escaneado debe ingresar un enlace URL válido (Google Drive o nube iniciando con https://).'
    };
  }

  if (
    modalidadContrato === 'digital' &&
    existeContratoDigitalEnExpediente(documentosExistentes, excluirDocumento)
  ) {
    return {
      valido: false,
      error: 'Ya existe un Contrato Laboral (Digital) en el expediente. Para evitar duplicidad, seleccione "Contrato Escaneado" o modifique el registro digital existente.'
    };
  }

  return { valido: true };
}

export function actualizarDocumentoEnExpediente(params: {
  empleado: Empleado;
  documentoOriginal: DocumentoExpedienteEmpleado;
  datos: DatosEdicionDocumentoExpediente;
  esAdmin: boolean;
  usuarioNombre?: string;
  fechaHoraISO?: string;
  eventId?: string;
}): ResultadoEdicionDocumentoExpediente {
  const {
    empleado,
    documentoOriginal,
    datos,
    esAdmin,
    usuarioNombre = 'Administrador GH',
    fechaHoraISO = new Date().toISOString(),
    eventId = `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  } = params;

  if (!esAdmin) {
    throw new Error(MENSAJE_EXCLUSIVO_ADMIN_DOCS);
  }

  const nombreLimpio = (datos.nombreArchivo || '').trim();
  if (!nombreLimpio) {
    throw new Error('El nombre del archivo o referencia es obligatorio.');
  }

  const esContratoNuevo = esTipoContratoLaboral(datos.tipoDocumento);
  const modalidadAnterior = obtenerModalidadContratoDocumento(documentoOriginal);
  const modalidadNueva: ModalidadContratoDocumento | undefined = esContratoNuevo
    ? datos.modalidadContrato === 'digital' || datos.modalidadContrato === 'escaneado'
      ? datos.modalidadContrato
      : undefined
    : undefined;

  const validacionContrato = validarDocumentoContratoAntesDeGuardar({
    tipoDocumento: datos.tipoDocumento,
    modalidadContrato: modalidadNueva,
    urlArchivo: datos.urlArchivo,
    documentosExistentes: empleado.documentos || [],
    excluirDocumento: documentoOriginal
  });

  if (!validacionContrato.valido) {
    throw new Error(validacionContrato.error || 'Configuración inválida para el contrato laboral.');
  }

  const tipoAnteriorEtiqueta = obtenerEtiquetaTipoDocumento(documentoOriginal);
  const tipoNuevo = esContratoNuevo
    ? 'Contrato Laboral'
    : normalizarTipoDocumentoExpediente(datos.tipoDocumento) ||
      normalizarTipoDocumentoExpediente(documentoOriginal.tipoDocumento);
  const urlAnterior = (documentoOriginal.urlArchivo || '#').trim() || '#';
  const urlNueva =
    esContratoNuevo && modalidadNueva === 'digital'
      ? '#'
      : (datos.urlArchivo ?? '').trim() || '#';
  const estadoAnterior = documentoOriginal.estado || 'Vigente';
  const estadoNuevo = ESTADOS_DOCUMENTO_EXPEDIENTE.includes(datos.estado)
    ? datos.estado
    : estadoAnterior;
  const fechaExpAnterior = (documentoOriginal.fechaExpedicion || '').trim();
  const fechaExpNueva = (datos.fechaExpedicion || '').trim();
  const fechaVenAnterior = (documentoOriginal.fechaVencimiento || '').trim();
  const fechaVenNueva = (datos.fechaVencimiento || '').trim();
  const obsAnterior = (documentoOriginal.observaciones || '').trim();
  const obsNueva = (datos.observaciones || '').trim();

  const documentoActualizado: DocumentoExpedienteEmpleado = {
    ...documentoOriginal,
    tipoDocumento: tipoNuevo,
    nombreArchivo: nombreLimpio,
    urlArchivo: urlNueva,
    estado: estadoNuevo,
    fechaExpedicion: fechaExpNueva || undefined,
    fechaVencimiento: fechaVenNueva || undefined,
    observaciones: obsNueva || undefined,
    modalidadContrato: modalidadNueva
  };

  if (!esContratoNuevo) {
    delete documentoActualizado.modalidadContrato;
  }

  const tipoNuevoEtiqueta = obtenerEtiquetaTipoDocumento(documentoActualizado);

  const cambiosResumen: string[] = [];
  if (tipoAnteriorEtiqueta !== tipoNuevoEtiqueta) {
    cambiosResumen.push(`Tipo: "${tipoAnteriorEtiqueta}" → "${tipoNuevoEtiqueta}"`);
  } else if (modalidadAnterior !== modalidadNueva && esContratoNuevo) {
    cambiosResumen.push(`Modalidad: "${modalidadAnterior || 'N/A'}" → "${modalidadNueva || 'N/A'}"`);
  }
  if (documentoOriginal.nombreArchivo !== nombreLimpio) {
    cambiosResumen.push(`Archivo: "${documentoOriginal.nombreArchivo}" → "${nombreLimpio}"`);
  }
  if (estadoAnterior !== estadoNuevo) {
    cambiosResumen.push(`Estado: "${estadoAnterior}" → "${estadoNuevo}"`);
  }
  if (urlAnterior !== urlNueva) {
    cambiosResumen.push('Enlace nube actualizado');
  }
  if (fechaExpAnterior !== fechaExpNueva) {
    cambiosResumen.push(`Expedición: "${fechaExpAnterior || 'N/A'}" → "${fechaExpNueva || 'N/A'}"`);
  }
  if (fechaVenAnterior !== fechaVenNueva) {
    cambiosResumen.push(`Vencimiento: "${fechaVenAnterior || 'N/A'}" → "${fechaVenNueva || 'N/A'}"`);
  }
  if (obsAnterior !== obsNueva) {
    cambiosResumen.push('Observaciones actualizadas');
  }

  const listaActual = empleado.documentos || [];
  let encontrado = false;
  const docsActualizados = listaActual.map((doc) => {
    if (!encontrado && coincideDocumentoExpediente(doc, documentoOriginal)) {
      encontrado = true;
      return documentoActualizado;
    }
    return doc;
  });

  if (!encontrado) {
    throw new Error('No se encontró el documento seleccionado en el expediente.');
  }

  const motivoLimpio =
    (datos.motivo || '').trim() ||
    `Actualización administrativa del documento "${nombreLimpio}" (${tipoNuevoEtiqueta}).`;

  const eventoHistorial: EventoHistorialLaboral = {
    id: eventId,
    fechaHora: fechaHoraISO,
    usuario: usuarioNombre,
    accion: 'CAMBIO_DATOS',
    titulo: 'Modificación de Documento en Repositorio Digital',
    motivo: motivoLimpio,
    valorAnterior: `${tipoAnteriorEtiqueta}: ${documentoOriginal.nombreArchivo} [${estadoAnterior}]${
      documentoOriginal.fechaVencimiento ? ` · Vence: ${documentoOriginal.fechaVencimiento}` : ''
    }`,
    valorNuevo: `${tipoNuevoEtiqueta}: ${nombreLimpio} [${estadoNuevo}]${
      fechaVenNueva ? ` · Vence: ${fechaVenNueva}` : ''
    }${cambiosResumen.length > 0 ? ` (${cambiosResumen.join(' | ')})` : ''}`
  };

  const empleadoActualizado: Empleado = {
    ...empleado,
    documentos: docsActualizados,
    historialLaboral: [eventoHistorial, ...(empleado.historialLaboral || [])]
  };

  return {
    empleadoActualizado,
    documentoActualizado,
    eventoHistorial,
    cambiosResumen
  };
}
