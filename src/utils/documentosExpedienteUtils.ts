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

export const ESTADOS_DOCUMENTO_EXPEDIENTE: Array<DocumentoExpedienteEmpleado['estado']> = [
  'Vigente',
  'Por Renovar',
  'Vencido'
];

export const MENSAJE_EXCLUSIVO_ADMIN_DOCS =
  'Acción restringida: únicamente el Administrador puede adjuntar, modificar o eliminar archivos en el Repositorio de Documentos Digitales.';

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

  const tipoAnterior = normalizarTipoDocumentoExpediente(documentoOriginal.tipoDocumento);
  const tipoNuevo = normalizarTipoDocumentoExpediente(datos.tipoDocumento) || tipoAnterior;
  const urlAnterior = (documentoOriginal.urlArchivo || '#').trim() || '#';
  const urlNueva = (datos.urlArchivo ?? '').trim() || '#';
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

  const cambiosResumen: string[] = [];
  if (tipoAnterior !== tipoNuevo) cambiosResumen.push(`Tipo: "${tipoAnterior}" → "${tipoNuevo}"`);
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

  const documentoActualizado: DocumentoExpedienteEmpleado = {
    ...documentoOriginal,
    tipoDocumento: tipoNuevo,
    nombreArchivo: nombreLimpio,
    urlArchivo: urlNueva,
    estado: estadoNuevo,
    fechaExpedicion: fechaExpNueva || undefined,
    fechaVencimiento: fechaVenNueva || undefined,
    observaciones: obsNueva || undefined
  };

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
    `Actualización administrativa del documento "${nombreLimpio}" (${tipoNuevo}).`;

  const eventoHistorial: EventoHistorialLaboral = {
    id: eventId,
    fechaHora: fechaHoraISO,
    usuario: usuarioNombre,
    accion: 'CAMBIO_DATOS',
    titulo: 'Modificación de Documento en Repositorio Digital',
    motivo: motivoLimpio,
    valorAnterior: `${tipoAnterior}: ${documentoOriginal.nombreArchivo} [${estadoAnterior}]${
      documentoOriginal.fechaVencimiento ? ` · Vence: ${documentoOriginal.fechaVencimiento}` : ''
    }`,
    valorNuevo: `${tipoNuevo}: ${nombreLimpio} [${estadoNuevo}]${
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
