import { describe, it, expect } from 'vitest';
import {
  TIPOS_DOCUMENTOS_EXPEDIENTE,
  TIPO_DOCUMENTO_SOPORTE_AFILIACIONES_SS,
  normalizarTipoDocumentoExpediente
} from '../src/data/colombiaData';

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
