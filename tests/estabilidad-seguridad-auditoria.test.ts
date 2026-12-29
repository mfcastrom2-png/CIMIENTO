import { describe, it, expect } from 'vitest';
import {
  fusionarColeccionPorId,
  debeAplicarActualizacionRemota
} from '../src/utils/syncIntegrityUtils';
import { sanitizePreviewHtml, sanitizeSafeUrl } from '../src/utils/htmlSanitizer';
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

  it('sanitizeSafeUrl bloquea esquemas peligrosos', () => {
    expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(sanitizeSafeUrl('https://ejemplo.com/doc')).toBe('https://ejemplo.com/doc');
  });

  it('pasarela SMTP y buzonCorreoService fueron eliminados del aplicativo', () => {
    expect(fs.existsSync(path.resolve(__dirname, '../src/services/buzonCorreoService.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve(__dirname, '../src/components/ConfiguracionBuzonCorreoView.tsx'))).toBe(false);
    expect(fs.existsSync(path.resolve(__dirname, '../serverSecurity.ts'))).toBe(false);
    const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    expect(serverSrc).not.toContain('/api/probar-conexion-smtp');
    expect(serverSrc).not.toContain('/api/enviar-correo-institucional');
    expect(serverSrc).not.toContain('nodemailer');
    expect(serverSrc).toContain("app.all('/api/*'");
  });

  it('modales y vistas sensibles fallan cerrados (isSuperAdmin = false por defecto)', () => {
    const modal = fs.readFileSync(path.resolve(__dirname, '../src/components/GestionDatosModal.tsx'), 'utf8');
    const nomina = fs.readFileSync(path.resolve(__dirname, '../src/components/ParametrosNominaView.tsx'), 'utf8');
    expect(modal).toContain('isSuperAdmin = false');
    expect(nomina).toContain('isSuperAdmin = false');
  });
});
