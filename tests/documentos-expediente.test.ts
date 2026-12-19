import { describe, it, expect } from 'vitest';
import {
  TIPOS_DOCUMENTOS_EXPEDIENTE,
  TIPO_DOCUMENTO_SOPORTE_AFILIACIONES_SS,
  normalizarTipoDocumentoExpediente
} from '../src/data/colombiaData';
import {
  actualizarDocumentoEnExpediente,
  construirOpcionesTipoDocumentoExpediente,
  esContratoDigitalDocumento,
  esContratoEscaneadoDocumento,
  esEnlaceNubeReal,
  esTipoContratoLaboral,
  existeContratoDigitalEnExpediente,
  obtenerEstadoDocumentoBadgeClass,
  obtenerEtiquetaTipoDocumento,
  obtenerModalidadContratoDocumento,
  puedeAdministrarDocumentosExpediente,
  validarDocumentoContratoAntesDeGuardar
} from '../src/utils/documentosExpedienteUtils';
import type { DocumentoExpedienteEmpleado, Empleado } from '../src/types';

describe('Repositorio de Documentos Digitales (Pestaña 11) - Unificación de Afiliaciones SS', () => {
  it('incluye únicamente "Soporte de afiliaciones a SS" en TIPOS_DOCUMENTOS_EXPEDIENTE sin tipos separados de EPS, AFP o ARL', () => {
    expect(TIPOS_DOCUMENTOS_EXPEDIENTE).toContain(TIPO_DOCUMENTO_SOPORTE_AFILIACIONES_SS);
    expect(TIPOS_DOCUMENTOS_EXPEDIENTE).toContain('Soporte de afiliaciones a SS');
    expect(TIPOS_DOCUMENTOS_EXPEDIENTE).not.toContain('Afiliación EPS');
    expect(TIPOS_DOCUMENTOS_EXPEDIENTE).not.toContain('Afiliación AFP');
    expect(TIPOS_DOCUMENTOS_EXPEDIENTE).not.toContain('Afiliación ARL');
  });

  it('normaliza tipos históricos de afiliaciones EPS, AFP/Pensión y ARL hacia "Soporte de afiliaciones a SS"', () => {
    expect(normalizarTipoDocumentoExpediente('Afiliación EPS')).toBe('Soporte de afiliaciones a SS');
    expect(normalizarTipoDocumentoExpediente('Afiliación AFP')).toBe('Soporte de afiliaciones a SS');
    expect(normalizarTipoDocumentoExpediente('Afiliación ARL')).toBe('Soporte de afiliaciones a SS');
    expect(normalizarTipoDocumentoExpediente('Afiliación Pensión')).toBe('Soporte de afiliaciones a SS');
    expect(normalizarTipoDocumentoExpediente('Afiliación Fondo de Pensión')).toBe('Soporte de afiliaciones a SS');
    expect(normalizarTipoDocumentoExpediente('Soporte de afiliaciones a SS')).toBe('Soporte de afiliaciones a SS');
  });

  it('preserva intactos los demás tipos documentales del expediente', () => {
    expect(normalizarTipoDocumentoExpediente('Documento de Identidad')).toBe('Documento de Identidad');
    expect(normalizarTipoDocumentoExpediente('Contrato Laboral')).toBe('Contrato Laboral');
    expect(normalizarTipoDocumentoExpediente('Examen Ocupacional')).toBe('Examen Ocupacional');
    expect(normalizarTipoDocumentoExpediente('')).toBe('');
  });
});

describe('Repositorio de Documentos Digitales (Pestaña 11) - Modificación Exclusiva de Administrador', () => {
  const docBase: DocumentoExpedienteEmpleado = {
    id: 'doc-1',
    tipoDocumento: 'Afiliación EPS',
    nombreArchivo: 'eps_inicial.pdf',
    fechaCarga: '2026-01-10',
    usuarioCarga: 'Admin GH',
    urlArchivo: 'https://drive.google.com/file/d/abc123/view',
    estado: 'Vigente',
    observaciones: 'Soporte inicial'
  };

  const empleadoBase = {
    id: 'emp-1',
    nombre: 'Carlos Pérez',
    documentos: [docBase],
    historialLaboral: []
  } as unknown as Empleado;

  it('permite administrar documentos únicamente a roles de administrador activos y nunca a solo lectura ni otros perfiles', () => {
    expect(puedeAdministrarDocumentosExpediente({ rol: 'superadmin' }, false, false)).toBe(true);
    expect(puedeAdministrarDocumentosExpediente({ rol: 'admin_gh' }, false, false)).toBe(true);
    expect(puedeAdministrarDocumentosExpediente({ rol: 'admin' }, false, false)).toBe(true);
    expect(puedeAdministrarDocumentosExpediente({ rol: 'empleado' }, true, false)).toBe(true);

    expect(puedeAdministrarDocumentosExpediente({ rol: 'superadmin' }, true, true)).toBe(false);
    expect(puedeAdministrarDocumentosExpediente({ rol: 'asesor_externo' }, true, false)).toBe(false);
    expect(puedeAdministrarDocumentosExpediente({ rol: 'empleado' }, false, false)).toBe(false);
    expect(puedeAdministrarDocumentosExpediente({ rol: 'lider_area' }, false, false)).toBe(false);
    expect(puedeAdministrarDocumentosExpediente({ rol: 'responsable_sst' }, false, false)).toBe(false);
    expect(puedeAdministrarDocumentosExpediente(null, false, false)).toBe(false);
  });

  it('rechaza la modificación si el usuario no es administrador', () => {
    expect(() =>
      actualizarDocumentoEnExpediente({
        empleado: empleadoBase,
        documentoOriginal: docBase,
        datos: {
          tipoDocumento: 'Soporte de afiliaciones a SS',
          nombreArchivo: 'ss_corregido.pdf',
          urlArchivo: 'https://drive.google.com/file/d/xyz999/view',
          estado: 'Vigente',
          motivo: 'Intento no autorizado'
        },
        esAdmin: false
      })
    ).toThrow(/únicamente el Administrador/i);
  });

  it('rechaza la modificación si el nombre de archivo queda vacío', () => {
    expect(() =>
      actualizarDocumentoEnExpediente({
        empleado: empleadoBase,
        documentoOriginal: docBase,
        datos: {
          tipoDocumento: 'Soporte de afiliaciones a SS',
          nombreArchivo: '   ',
          estado: 'Vigente',
          motivo: 'Prueba validación'
        },
        esAdmin: true
      })
    ).toThrow(/obligatorio/i);
  });

  it('actualiza campos del documento, normaliza el tipo SS, preserva metadatos de carga y registra evento en bitácora', () => {
    const resultado = actualizarDocumentoEnExpediente({
      empleado: empleadoBase,
      documentoOriginal: docBase,
      datos: {
        tipoDocumento: 'Afiliación ARL',
        nombreArchivo: 'soporte_ss_unificado_2026.pdf',
        urlArchivo: 'https://drive.google.com/file/d/nuevo456/view',
        estado: 'Por Renovar',
        fechaExpedicion: '2026-01-05',
        fechaVencimiento: '2026-12-31',
        observaciones: 'Se unificaron EPS, AFP y ARL',
        motivo: 'Actualización y unificación de soportes'
      },
      esAdmin: true,
      usuarioNombre: 'María Admin',
      fechaHoraISO: '2026-06-01T10:00:00.000Z',
      eventId: 'evt-test-1'
    });

    expect(resultado.documentoActualizado).toEqual({
      id: 'doc-1',
      tipoDocumento: 'Soporte de afiliaciones a SS',
      nombreArchivo: 'soporte_ss_unificado_2026.pdf',
      fechaCarga: '2026-01-10',
      usuarioCarga: 'Admin GH',
      urlArchivo: 'https://drive.google.com/file/d/nuevo456/view',
      estado: 'Por Renovar',
      fechaExpedicion: '2026-01-05',
      fechaVencimiento: '2026-12-31',
      observaciones: 'Se unificaron EPS, AFP y ARL'
    });

    expect(resultado.empleadoActualizado.documentos).toHaveLength(1);
    expect(resultado.empleadoActualizado.documentos?.[0]).toEqual(resultado.documentoActualizado);

    expect(resultado.empleadoActualizado.historialLaboral).toHaveLength(1);
    expect(resultado.eventoHistorial).toMatchObject({
      id: 'evt-test-1',
      fechaHora: '2026-06-01T10:00:00.000Z',
      usuario: 'María Admin',
      accion: 'CAMBIO_DATOS',
      titulo: 'Modificación de Documento en Repositorio Digital',
      motivo: 'Actualización y unificación de soportes'
    });
    expect(resultado.eventoHistorial.valorAnterior).toContain('Soporte de afiliaciones a SS: eps_inicial.pdf [Vigente]');
    expect(resultado.eventoHistorial.valorNuevo).toContain('soporte_ss_unificado_2026.pdf [Por Renovar]');
  });

  it('conserva opciones unificadas y agrega valores históricos distintos sin duplicar', () => {
    const opcionesConLegacy = construirOpcionesTipoDocumentoExpediente('Otrosí');
    expect(opcionesConLegacy).toContain('Soporte de afiliaciones a SS');
    expect(opcionesConLegacy).toContain('Otrosí');

    const opcionesConEPS = construirOpcionesTipoDocumentoExpediente('Afiliación EPS');
    expect(opcionesConEPS.filter(o => o === 'Soporte de afiliaciones a SS')).toHaveLength(1);
    expect(opcionesConEPS).not.toContain('Afiliación EPS');
  });

  it('retorna clases de estado diferenciadas para Vigente, Por Renovar y Vencido', () => {
    expect(obtenerEstadoDocumentoBadgeClass('Vigente')).toContain('emerald');
    expect(obtenerEstadoDocumentoBadgeClass('Por Renovar')).toContain('amber');
    expect(obtenerEstadoDocumentoBadgeClass('Vencido')).toContain('rose');
  });
});

describe('Repositorio de Documentos Digitales - Contrato Laboral Digital vs Escaneado', () => {
  const contratoDigital: DocumentoExpedienteEmpleado = {
    id: 'c-dig',
    tipoDocumento: 'Contrato Laboral',
    nombreArchivo: 'Contrato_Digital_Sistema.pdf',
    fechaCarga: '2026-02-01',
    urlArchivo: '#',
    estado: 'Vigente',
    modalidadContrato: 'digital'
  };

  const contratoEscaneadoLegacy: DocumentoExpedienteEmpleado = {
    id: 'c-esc-legacy',
    tipoDocumento: 'Contrato Laboral',
    nombreArchivo: 'Contrato_Fisico_Firmado.pdf',
    fechaCarga: '2026-02-02',
    urlArchivo: 'https://drive.google.com/file/d/escaneado123/view',
    estado: 'Vigente'
  };

  const contratoDigitalLegacy: DocumentoExpedienteEmpleado = {
    id: 'c-dig-legacy',
    tipoDocumento: 'Contrato Laboral',
    nombreArchivo: 'Contrato_Auto.pdf',
    fechaCarga: '2026-02-03',
    urlArchivo: '#',
    estado: 'Vigente'
  };

  it('detecta enlaces reales de nube y distingue tipos de contrato laboral', () => {
    expect(esEnlaceNubeReal('https://drive.google.com/file/d/abc/view')).toBe(true);
    expect(esEnlaceNubeReal('#')).toBe(false);
    expect(esEnlaceNubeReal('')).toBe(false);
    expect(esTipoContratoLaboral('Contrato Laboral')).toBe(true);
    expect(esTipoContratoLaboral('Contrato Laboral (Escaneado)')).toBe(true);
    expect(esTipoContratoLaboral('Hoja de Vida')).toBe(false);
  });

  it('clasifica contratos históricos con enlace Drive como escaneados y sin enlace como digitales', () => {
    expect(obtenerModalidadContratoDocumento(contratoDigital)).toBe('digital');
    expect(esContratoDigitalDocumento(contratoDigital)).toBe(true);
    expect(esContratoEscaneadoDocumento(contratoDigital)).toBe(false);
    expect(obtenerEtiquetaTipoDocumento(contratoDigital)).toBe('Contrato Laboral (Digital)');

    expect(obtenerModalidadContratoDocumento(contratoEscaneadoLegacy)).toBe('escaneado');
    expect(esContratoEscaneadoDocumento(contratoEscaneadoLegacy)).toBe(true);
    expect(esContratoDigitalDocumento(contratoEscaneadoLegacy)).toBe(false);
    expect(obtenerEtiquetaTipoDocumento(contratoEscaneadoLegacy)).toBe('Contrato Laboral (Escaneado)');

    expect(obtenerModalidadContratoDocumento(contratoDigitalLegacy)).toBe('digital');
    expect(obtenerModalidadContratoDocumento({ tipoDocumento: 'Hoja de Vida', urlArchivo: '#' })).toBeNull();
  });

  it('exige elegir modalidad, exige enlace Drive para escaneado y previene duplicidad de contratos digitales', () => {
    expect(
      validarDocumentoContratoAntesDeGuardar({
        tipoDocumento: 'Contrato Laboral',
        modalidadContrato: ''
      }).valido
    ).toBe(false);

    expect(
      validarDocumentoContratoAntesDeGuardar({
        tipoDocumento: 'Contrato Laboral',
        modalidadContrato: 'escaneado',
        urlArchivo: '#'
      }).valido
    ).toBe(false);

    expect(
      validarDocumentoContratoAntesDeGuardar({
        tipoDocumento: 'Contrato Laboral',
        modalidadContrato: 'escaneado',
        urlArchivo: 'https://drive.google.com/file/d/ok123/view',
        documentosExistentes: [contratoDigital]
      }).valido
    ).toBe(true);

    expect(
      validarDocumentoContratoAntesDeGuardar({
        tipoDocumento: 'Contrato Laboral',
        modalidadContrato: 'digital',
        documentosExistentes: [contratoDigital]
      }).valido
    ).toBe(false);

    expect(
      validarDocumentoContratoAntesDeGuardar({
        tipoDocumento: 'Contrato Laboral',
        modalidadContrato: 'digital',
        documentosExistentes: [contratoDigital],
        excluirDocumento: contratoDigital
      }).valido
    ).toBe(true);

    expect(existeContratoDigitalEnExpediente([contratoEscaneadoLegacy])).toBe(false);
    expect(existeContratoDigitalEnExpediente([contratoDigital])).toBe(true);
  });

  it('permite cambiar modalidad en edición y limpia enlace residual al pasar a Digital registrando bitácora', () => {
    const empleado = {
      id: 'emp-c',
      nombre: 'Laura Gómez',
      documentos: [contratoEscaneadoLegacy],
      historialLaboral: []
    } as unknown as Empleado;

    const aDigital = actualizarDocumentoEnExpediente({
      empleado,
      documentoOriginal: contratoEscaneadoLegacy,
      datos: {
        tipoDocumento: 'Contrato Laboral',
        modalidadContrato: 'digital',
        nombreArchivo: 'Contrato_Digital_Final.pdf',
        urlArchivo: 'https://drive.google.com/file/d/viejo/view',
        estado: 'Vigente',
        motivo: 'Cambio a contrato digital del sistema'
      },
      esAdmin: true,
      usuarioNombre: 'Admin',
      fechaHoraISO: '2026-12-19T12:00:00.000Z',
      eventId: 'evt-mod-1'
    });

    expect(aDigital.documentoActualizado.modalidadContrato).toBe('digital');
    expect(aDigital.documentoActualizado.urlArchivo).toBe('#');
    expect(aDigital.eventoHistorial.valorAnterior).toContain('Contrato Laboral (Escaneado)');
    expect(aDigital.eventoHistorial.valorNuevo).toContain('Contrato Laboral (Digital)');

    expect(() =>
      actualizarDocumentoEnExpediente({
        empleado: aDigital.empleadoActualizado,
        documentoOriginal: aDigital.documentoActualizado,
        datos: {
          tipoDocumento: 'Contrato Laboral',
          modalidadContrato: 'escaneado',
          nombreArchivo: 'Sin_Link.pdf',
          urlArchivo: '',
          estado: 'Vigente',
          motivo: 'Intento sin link'
        },
        esAdmin: true
      })
    ).toThrow(/enlace URL válido/i);
  });
});

