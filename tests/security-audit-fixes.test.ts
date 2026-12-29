import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sanitizeSafeUrl, sanitizePreviewHtml } from '../src/utils/htmlSanitizer';
import { formatDriveDirectUrl, formatDriveViewUrl, getDriveImageCandidates } from '../src/utils/driveUtils';
import {
  convertirUrlGoogleDriveAImagen,
  convertirUrlGoogleDriveAPdf,
  obtenerUrlDescargaGoogleDrive
} from '../src/utils/googleDriveUtils';
import { generarPasswordTemporalSeguro } from '../src/utils/accesoColaboradorUtils';

describe('Security Audit Remediations', () => {
  describe('URL sanitization & Drive URL helpers', () => {
    it('blocks javascript:, vbscript:, and data:text/html schemes', () => {
      expect(sanitizeSafeUrl('javascript:alert(1)')).toBe('');
      expect(sanitizeSafeUrl('  JaVaScRiPt:\nalert(1)')).toBe('');
      expect(sanitizeSafeUrl('vbscript:msgbox(1)')).toBe('');
      expect(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>')).toBe('');
      expect(sanitizeSafeUrl('data:image/png;base64,iVBORw0KGgo=')).toBe('');
      expect(sanitizeSafeUrl('data:image/png;base64,iVBORw0KGgo=', { allowDataImage: true })).toBe('data:image/png;base64,iVBORw0KGgo=');
      expect(sanitizeSafeUrl('https://example.com/doc.pdf')).toBe('https://example.com/doc.pdf');
      expect(sanitizeSafeUrl('/ruta/interna')).toBe('/ruta/interna');
      expect(sanitizeSafeUrl('//evil.example/payload')).toBe('');
    });

    it('sanitizes non-Drive URLs in driveUtils and googleDriveUtils', () => {
      expect(formatDriveDirectUrl('javascript:alert(1)')).toBe('');
      expect(formatDriveViewUrl('javascript:alert(1)')).toBe('');
      expect(getDriveImageCandidates('javascript:alert(1)')).toEqual([]);
      expect(convertirUrlGoogleDriveAImagen('javascript:alert(1)')).toBe('');
      expect(convertirUrlGoogleDriveAPdf('data:text/html,<script>alert(1)</script>')).toBe('');
      expect(obtenerUrlDescargaGoogleDrive('vbscript:msgbox(1)')).toBe('');

      const driveUrl = 'https://drive.google.com/file/d/abc123XYZ/view?usp=sharing';
      expect(formatDriveDirectUrl(driveUrl)).toBe('https://lh3.googleusercontent.com/d/abc123XYZ');
      expect(convertirUrlGoogleDriveAPdf(driveUrl)).toBe('https://drive.google.com/file/d/abc123XYZ/preview');
    });
  });

  describe('HTML preview sanitization', () => {
    it('strips scripts, iframes, inline event handlers, and javascript URLs while preserving content', () => {
      const dirty = `<div class="hoja"><h2>Ficha</h2><script>alert(1)</script><iframe src="https://evil.test"></iframe><img src="x" onerror="alert(2)" /><a href="javascript:alert(3)">Ver</a></div>`;
      const clean = sanitizePreviewHtml(dirty);
      expect(clean).toContain('Ficha');
      expect(clean.toLowerCase()).not.toContain('<script');
      expect(clean.toLowerCase()).not.toContain('<iframe');
      expect(clean.toLowerCase()).not.toContain('onerror');
      expect(clean.toLowerCase()).not.toContain('javascript:');
    });
  });

  describe('CSPRNG temporary password generator', () => {
    it('generates strong unique passwords without hardcoded defaults', () => {
      const p1 = generarPasswordTemporalSeguro();
      const p2 = generarPasswordTemporalSeguro();
      expect(p1).not.toBe('BGroup2026*');
      expect(p1).not.toBe(p2);
      expect(p1.length).toBeGreaterThanOrEqual(12);
      expect(/[A-Z]/.test(p1)).toBe(true);
      expect(/[a-z]/.test(p1)).toBe(true);
      expect(/[0-9]/.test(p1)).toBe(true);
      expect(/[!@#$%*\-_]/.test(p1)).toBe(true);
    });
  });

  describe('Firestore rules hardening checks', () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf-8');

    it('blocks external advisors and new writes on legacy buzon_correo doc', () => {
      expect(rules).toContain("isExternalAdvisor() && docId != 'buzon_correo'");
      expect(rules).toContain("allow create, update: if isAdmin() && docId != 'buzon_correo';");
    });

    it('blocks unauthenticated Pre-selección updates to privileged employee fields via strict whitelist', () => {
      expect(rules).toContain("request.resource.data.diff(resource.data).affectedKeys().hasOnly([");
      expect(rules).not.toMatch(/Pre-selecci[\s\S]*affectedKeys\(\)\.hasOnly\(\[[^\]]*'(?:contrato|laboral|salario|salarioBase|rol|permisos|activo|email)'/);
    });

    it('restricts pagos_recaudos and arqueos_cajas creation to commercial/admin roles', () => {
      expect(rules).toContain("function isCommercialRole()");
      expect(rules).toContain("return isAdmin() || hasRole(['superadmin', 'admin_gh', 'cajero', 'asesor_comercial']);");
      expect(rules).toContain("allow create: if !isExternalAdvisor() && isCommercialRole();");
    });
  });
});
