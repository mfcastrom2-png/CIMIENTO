import { describe, it, expect } from 'vitest';
import {
  fusionarColeccionPorId,
  debeAplicarActualizacionRemota
} from '../src/utils/syncIntegrityUtils';
import { sanitizePreviewHtml, sanitizeSafeUrl } from '../src/utils/htmlSanitizer';
import { isPrivateOrReservedIp, sanitizeEmailHtml } from '../serverSecurity';
import * as fs from 'fs';
import * as path from 'path';

describe('Auditoría de Estabilidad y Seguridad — Integridad de Datos', () => {
  it('fusionarColeccionPorId conserva registros previamente cargados fuera de la página remota', () => {
    const previos = [
      { id: 'emp-1', nombre: 'Nombre antiguo' },
      { id: 'emp-2', nombre: 'Página 2 preservada' },
      { id: 'emp-3', nombre: 'Página 3 preservada' }
    ];
    const remotos = [
      { id: 'emp-1', nombre: 'Nombre actualizado' },
      { id: 'emp-4', nombre: 'Nuevo registro' }
    ];

    const resultado = fusionarColeccionPorId(remotos, previos);
    expect(resultado.map(r => r.id)).toEqual(['emp-1', 'emp-4', 'emp-2', 'emp-3']);
    expect(resultado.find(r => r.id === 'emp-1')?.nombre).toBe('Nombre actualizado');
    expect(resultado.find(r => r.id === 'emp-2')?.nombre).toBe('Página 2 preservada');
  });

  it('debeAplicarActualizacionRemota bloquea sobrescrituras vacías o fallidas', () => {
    expect(debeAplicarActualizacionRemota(false, [{ id: '1' }], 0)).toBe(false);
    expect(debeAplicarActualizacionRemota(false, [], 5)).toBe(false);
    expect(debeAplicarActualizacionRemota(true, [], 5, false)).toBe(false);
    expect(debeAplicarActualizacionRemota(true, [], 5, true)).toBe(true);
    expect(debeAplicarActualizacionRemota(true, [{ id: '1' }], 5, false)).toBe(true);
    expect(debeAplicarActualizacionRemota(true, [], 0, false)).toBe(true);
  });
});

describe('Auditoría de Estabilidad y Seguridad — Sanitización y Secretos', () => {
  it('sanitizePreviewHtml bloquea script, math, template, style, handlers y CSS peligroso', () => {
    const payload =
      '<p onclick="alert(1)" style="color:red;behavior:url(x.htc)">Hola</p>' +
      '<script>alert(1)</script><math><mi>x</mi></math><template><img src=x onerror=alert(1)></template>' +
      '<style>body{background:url(javascript:alert(1))}</style>';
    const limpio = sanitizePreviewHtml(payload);
    expect(limpio).not.toMatch(/<script|<math|<template|<style|onclick|onerror|behavior:|javascript:/i);
    expect(limpio).toContain('Hola');
  });

  it('sanitizeSafeUrl y sanitizeEmailHtml bloquean esquemas peligrosos', () => {
    expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(sanitizeSafeUrl('https://ejemplo.com/doc')).toBe('https://ejemplo.com/doc');

    const htmlCorreo = sanitizeEmailHtml('<a href="javascript:alert(1)">X</a><iframe src="https://evil"></iframe><p>OK</p>');
    expect(htmlCorreo).not.toMatch(/javascript:|<iframe/i);
    expect(htmlCorreo).toContain('OK');
  });

  it('isPrivateOrReservedIp bloquea loopback, rangos privados y metadatos de nube', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('142.250.190.108')).toBe(false);
  });

  it('buzonCorreoService no persiste passwordSmtp en texto plano en Firestore ni localStorage', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../src/services/buzonCorreoService.ts'), 'utf8');
    expect(src).toContain("passwordSmtp: ''");
    expect(src).toContain('setDoc(docRef, configSinSecretos');
  });

  it('server.ts protege endpoints SMTP con verificación de rol administrador y soporta env vars', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    expect(src).toContain("app.post('/api/probar-conexion-smtp', requireFirebaseAuth, requireAdminRole");
    expect(src).toContain("app.post('/api/enviar-correo-institucional', requireFirebaseAuth, requireAdminRole");
    expect(src).toContain('process.env.SMTP_PASSWORD');
  });

  it('modales y vistas sensibles fallan cerrados (isSuperAdmin = false por defecto)', () => {
    const modal = fs.readFileSync(path.resolve(__dirname, '../src/components/GestionDatosModal.tsx'), 'utf8');
    const nomina = fs.readFileSync(path.resolve(__dirname, '../src/components/ParametrosNominaView.tsx'), 'utf8');
    expect(modal).toContain('isSuperAdmin = false');
    expect(nomina).toContain('isSuperAdmin = false');
  });
});
