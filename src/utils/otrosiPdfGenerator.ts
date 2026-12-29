import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { ConfiguracionEmpresa, FirmaDigitalOtrosi, OtrosiContrato } from '../types';
import { construirJsonQrDocumentoPdf } from '../services/verificacionCertificadosService';
import { sanitizePreviewHtml } from './htmlSanitizer';

export interface BloqueTextoLegalPdf {
  tipo: 'h2' | 'h3' | 'p' | 'li';
  texto: string;
  align?: 'left' | 'center' | 'right' | 'justify';
  bold?: boolean;
}

/**
 * Convierte HTML sanitizado del editor legal a bloques de texto estructurados
 * seguros para renderizado vectorial en jsPDF (sin ejecutar ni interpretar scripts).
 */
export function extraerBloquesTextoDesdeHtml(rawHtml: string): BloqueTextoLegalPdf[] {
  const safeHtml = sanitizePreviewHtml(rawHtml || '');
  const bloques: BloqueTextoLegalPdf[] = [];

  const obtenerAlineacion = (el?: Element): 'left' | 'center' | 'right' | 'justify' => {
    const style = el?.getAttribute('style') || '';
    const match = style.match(/text-align\s*:\s*(left|center|right|justify)/i);
    if (match && match[1]) {
      return match[1].toLowerCase() as 'left' | 'center' | 'right' | 'justify';
    }
    return 'justify';
  };

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<body>${safeHtml}</body>`, 'text/html');
    const children = Array.from(doc.body.children);

    if (children.length === 0) {
      const txt = (doc.body.textContent || '').trim();
      if (txt) bloques.push({ tipo: 'p', texto: txt, align: 'justify' });
      return bloques;
    }

    const procesarNodo = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      if (tag === 'ul' || tag === 'ol') {
        const items = Array.from(el.querySelectorAll(':scope > li'));
        items.forEach((li, idx) => {
          const texto = (li.textContent || '').replace(/\s+/g, ' ').trim();
          if (texto) {
            bloques.push({
              tipo: 'li',
              texto: tag === 'ol' ? `${idx + 1}. ${texto}` : `• ${texto}`,
              align: 'left'
            });
          }
        });
        return;
      }

      if (tag === 'h1' || tag === 'h2') {
        const texto = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (texto) bloques.push({ tipo: 'h2', texto, align: obtenerAlineacion(el), bold: true });
        return;
      }
      if (tag === 'h3' || tag === 'h4') {
        const texto = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (texto) bloques.push({ tipo: 'h3', texto, align: obtenerAlineacion(el), bold: true });
        return;
      }

      if (tag === 'div' && el.children.length > 0 && Array.from(el.children).some(c => ['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'div'].includes(c.tagName.toLowerCase()))) {
        Array.from(el.children).forEach(procesarNodo);
        return;
      }

      const texto = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (texto) {
        bloques.push({ tipo: 'p', texto, align: obtenerAlineacion(el) });
      }
    };

    children.forEach(procesarNodo);
    return bloques;
  }

  // Respaldo para entornos sin DOM (ej. pruebas unitarias Node)
  const sinTags = safeHtml
    .replace(/<\/(p|h1|h2|h3|h4|div|li)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  return sinTags.map(texto => ({ tipo: 'p', texto, align: 'justify' }));
}

function dibujarBloquesEnPdf(
  doc: jsPDF,
  bloques: BloqueTextoLegalPdf[],
  opciones: {
    marginX: number;
    contentWidth: number;
    ensureSpace: (h: number) => void;
    getY: () => number;
    setY: (y: number) => void;
  }
) {
  const { marginX, contentWidth, ensureSpace, getY, setY } = opciones;
  const NAVY: [number, number, number] = [24, 35, 92];
  const TEXT_DARK: [number, number, number] = [30, 41, 59];

  for (const bloque of bloques) {
    if (bloque.tipo === 'h2') {
      ensureSpace(12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...NAVY);
      const lineas = doc.splitTextToSize(bloque.texto, contentWidth);
      const align = bloque.align === 'center' ? 'center' : bloque.align === 'right' ? 'right' : 'left';
      const x = align === 'center' ? marginX + contentWidth / 2 : align === 'right' ? marginX + contentWidth : marginX;
      let y = getY();
      lineas.forEach((linea: string) => {
        ensureSpace(6);
        y = getY();
        doc.text(linea, x, y, { align });
        setY(y + 5.2);
      });
      setY(getY() + 2);
      continue;
    }

    if (bloque.tipo === 'h3') {
      ensureSpace(10);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.8);
      doc.setTextColor(...NAVY);
      const lineas = doc.splitTextToSize(bloque.texto, contentWidth);
      lineas.forEach((linea: string) => {
        ensureSpace(5.5);
        const y = getY();
        doc.text(linea, marginX, y);
        setY(y + 4.8);
      });
      setY(getY() + 1.5);
      continue;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(...TEXT_DARK);
    const indent = bloque.tipo === 'li' ? 4 : 0;
    const width = contentWidth - indent;
    const lineas = doc.splitTextToSize(bloque.texto, width);
    lineas.forEach((linea: string) => {
      ensureSpace(5.2);
      const y = getY();
      if (bloque.align === 'center') {
        doc.text(linea, marginX + contentWidth / 2, y, { align: 'center' });
      } else if (bloque.align === 'right') {
        doc.text(linea, marginX + contentWidth, y, { align: 'right' });
      } else {
        doc.text(linea, marginX + indent, y);
      }
      setY(y + 4.4);
    });
    setY(getY() + (bloque.tipo === 'li' ? 1.2 : 2.6));
  }
}

export async function generarPdfDocumentoLegalHtml(params: {
  titulo: string;
  subtitulo?: string;
  codigoDocumento: string;
  contenidoHtml: string;
  empresa?: ConfiguracionEmpresa;
  nombreArchivo: string;
}): Promise<boolean> {
  try {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 18;
    const contentWidth = pageWidth - marginX * 2;
    let cursorY = 18;

    const ensureSpace = (needed: number) => {
      if (cursorY + needed > pageHeight - 20) {
        doc.addPage();
        cursorY = 20;
      }
    };

    const razon = params.empresa?.razonSocial || params.empresa?.nombreComercial || 'B GROUP INGENIERIA S.A.S.';
    const nit = params.empresa?.nit
      ? `NIT ${params.empresa.nit}${params.empresa.digitoVerificacion ? `-${params.empresa.digitoVerificacion}` : ''}`
      : 'NIT 900.995.955-2';

    doc.setFillColor(24, 35, 92);
    doc.rect(marginX, cursorY, contentWidth, 16, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(255, 255, 255);
    doc.text(razon.toUpperCase(), marginX + 4, cursorY + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(210, 222, 244);
    doc.text(`${nit} · ${params.subtitulo || 'Vista previa de plantilla contractual'}`, marginX + 4, cursorY + 11.8);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(255, 255, 255);
    doc.text(params.codigoDocumento, pageWidth - marginX - 4, cursorY + 9.2, { align: 'right' });

    cursorY += 23;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(24, 35, 92);
    doc.text(params.titulo.toUpperCase(), pageWidth / 2, cursorY, { align: 'center' });
    cursorY += 7;

    const bloques = extraerBloquesTextoDesdeHtml(params.contenidoHtml);
    dibujarBloquesEnPdf(doc, bloques, {
      marginX,
      contentWidth,
      ensureSpace,
      getY: () => cursorY,
      setY: y => { cursorY = y; }
    });

    const totalPages = doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${razon} · ${params.codigoDocumento}`, marginX, pageHeight - 8.5);
      doc.setFont('helvetica', 'bold');
      doc.text(`Página ${page} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, { align: 'right' });
    }

    const cleanName = (params.nombreArchivo.endsWith('.pdf') ? params.nombreArchivo : `${params.nombreArchivo}.pdf`).replace(/[\\/:*?"<>|]/g, '_');
    doc.save(cleanName);
    return true;
  } catch (err) {
    console.error('[otrosiPdfGenerator] Error generando PDF de plantilla:', err);
    return false;
  }
}

function dibujarTarjetaFirma(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  titulo: string,
  nombreDefault: string,
  docDefault: string,
  subtitulo: string,
  firma?: FirmaDigitalOtrosi
) {
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(x, y, width, 44, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(24, 35, 92);
  doc.text(titulo.toUpperCase(), x + 3, y + 5.2);

  if (firma?.firmaUrl && firma.firmaUrl.startsWith('data:image/')) {
    try {
      doc.addImage(firma.firmaUrl, 'PNG', x + 5, y + 7.5, width - 10, 17, undefined, 'FAST');
    } catch {
      // Continuar si el navegador no permite incrustar la imagen
    }
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Pendiente de firma', x + width / 2, y + 17, { align: 'center' });
  }

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.25);
  doc.line(x + 4, y + 26, x + width - 4, y + 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text((firma?.nombre || nombreDefault).slice(0, 42), x + 3, y + 30.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(firma?.documento || docDefault, x + 3, y + 34.5);
  doc.text(subtitulo.slice(0, 44), x + 3, y + 38.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    firma?.fechaHora ? `Firmado: ${firma.fechaHora.slice(0, 19).replace('T', ' ')}` : 'Validez electrónica Ley 527 de 1999',
    x + 3,
    y + 41.8
  );
}

/**
 * Genera el PDF vectorial oficial de un Otrosí modificatorio con firmas bilaterales,
 * sello SHA-256 y código QR verificable en el validador institucional.
 */
export async function generarPdfOtrosiVectorial(
  otrosi: OtrosiContrato,
  empresa?: ConfiguracionEmpresa,
  nombreArchivoOverride?: string
): Promise<boolean> {
  try {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 18;
    const contentWidth = pageWidth - marginX * 2;
    let cursorY = 16;

    const ensureSpace = (needed: number) => {
      if (cursorY + needed > pageHeight - 20) {
        doc.addPage();
        cursorY = 20;
      }
    };

    const snap = otrosi.snapshotDatos;
    const razon = snap.empleadorRazonSocial || empresa?.razonSocial || 'B GROUP INGENIERIA S.A.S.';
    const nit = snap.empleadorNit || '900.995.955-2';

    // Encabezado institucional
    doc.setFillColor(24, 35, 92);
    doc.rect(marginX, cursorY, contentWidth, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text(razon.toUpperCase(), marginX + 4, cursorY + 7);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(210, 222, 244);
    doc.text(`NIT ${nit} · OTROSÍ MODIFICATORIO AL CONTRATO LABORAL`, marginX + 4, cursorY + 12.8);
    doc.setFont('courier', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(otrosi.codigoOtrosi, pageWidth - marginX - 4, cursorY + 7.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(210, 222, 244);
    doc.text(`Contrato base: ${otrosi.codigoContratoBase}`, pageWidth - marginX - 4, cursorY + 12.8, { align: 'right' });

    cursorY += 24;

    // Bloque resumen de partes
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, cursorY, contentWidth, 18, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(24, 35, 92);
    doc.text('TRABAJADOR(A)', marginX + 3.5, cursorY + 5);
    doc.text('VIGENCIA', marginX + contentWidth * 0.56, cursorY + 5);
    doc.text('ESTADO', marginX + contentWidth * 0.80, cursorY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(`${snap.empleadoNombre}`, marginX + 3.5, cursorY + 10);
    doc.text(`${snap.empleadoTipoDocumento} ${snap.empleadoDocumento}`, marginX + 3.5, cursorY + 14.3);
    doc.text(`Desde: ${otrosi.fechaVigencia}`, marginX + contentWidth * 0.56, cursorY + 10);
    doc.text(`Emisión: ${otrosi.fechaEmision}`, marginX + contentWidth * 0.56, cursorY + 14.3);
    doc.setFont('helvetica', 'bold');
    doc.text(otrosi.estado.toUpperCase(), marginX + contentWidth * 0.80, cursorY + 11.5);

    cursorY += 24;

    // Cuerpo del Otrosí desde el HTML editado/sanitizado
    const bloques = extraerBloquesTextoDesdeHtml(otrosi.contenidoHtml);
    dibujarBloquesEnPdf(doc, bloques, {
      marginX,
      contentWidth,
      ensureSpace,
      getY: () => cursorY,
      setY: y => { cursorY = y; }
    });

    cursorY += 6;
    ensureSpace(50);

    // Firmas bilaterales
    const cardGap = 6;
    const cardWidth = (contentWidth - cardGap) / 2;
    dibujarTarjetaFirma(
      doc,
      marginX,
      cursorY,
      cardWidth,
      'Por el Empleador',
      snap.empleadorRepLegal,
      snap.empleadorRepDoc,
      `${razon} · Representante Legal`,
      otrosi.firmaEmpleador
    );
    dibujarTarjetaFirma(
      doc,
      marginX + cardWidth + cardGap,
      cursorY,
      cardWidth,
      'Por la Persona Trabajadora',
      snap.empleadoNombre,
      `${snap.empleadoTipoDocumento} ${snap.empleadoDocumento}`,
      otrosi.cambios.nuevoCargoNombre || snap.empleadoCargoActual,
      otrosi.firmaTrabajador
    );

    cursorY += 50;

    // Bloque QR y hash de integridad SHA-256
    ensureSpace(28);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, cursorY, contentWidth, 25, 1.5, 1.5, 'FD');

    try {
      const { jsonString } = await construirJsonQrDocumentoPdf({
        nombreEmpleado: snap.empleadoNombre,
        numeroDocumento: snap.empleadoDocumento,
        idContrato: otrosi.codigoOtrosi,
        tipoDocumento: 'Otrosí Contractual',
        hashSha256: otrosi.hashSha256
      });
      const qrDataUrl = await QRCode.toDataURL(jsonString, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#18235C', light: '#FFFFFF' }
      });
      doc.addImage(qrDataUrl, 'PNG', marginX + 3, cursorY + 2.5, 20, 20);
    } catch {
      // Continuar sin bloquear la descarga
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text('Verificación de Integridad y Firma Electrónica (Ley 527 de 1999)', marginX + 26, cursorY + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Radicado: ${otrosi.codigoOtrosi} · Contrato base: ${otrosi.codigoContratoBase} · Titular: ${snap.empleadoDocumento}`,
      marginX + 26,
      cursorY + 11.5
    );
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(
      otrosi.hashSha256
        ? `SHA-256: ${otrosi.hashSha256}`
        : 'Estado: Borrador / Pendiente de firma bilateral',
      marginX + 26,
      cursorY + 16.5
    );
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.6);
    doc.setTextColor(24, 35, 92);
    doc.text(
      'Escanee el código QR o consulte #/verificar para validar la autenticidad de este Otrosí.',
      marginX + 26,
      cursorY + 21.5
    );

    const totalPages = doc.getNumberOfPages();
    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);
      if (page > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(100, 116, 139);
        doc.text(`${razon.toUpperCase()} · OTROSÍ MODIFICATORIO`, marginX, 11);
        doc.setFont('courier', 'bold');
        doc.text(otrosi.codigoOtrosi, pageWidth - marginX, 11, { align: 'right' });
        doc.setDrawColor(203, 213, 225);
        doc.line(marginX, 13.5, pageWidth - marginX, 13.5);
      }
      doc.setDrawColor(203, 213, 225);
      doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(`${snap.empleadoNombre} (${snap.empleadoDocumento}) · ${otrosi.codigoOtrosi}`, marginX, pageHeight - 8.5);
      doc.setFont('helvetica', 'bold');
      doc.text(`Página ${page} de ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, { align: 'right' });
    }

    const nombreBase = nombreArchivoOverride || `Otrosi_${otrosi.codigoOtrosi}_${snap.empleadoDocumento}_${otrosi.estado.replace(/\s+/g, '_')}`;
    const cleanFileName = (nombreBase.endsWith('.pdf') ? nombreBase : `${nombreBase}.pdf`).replace(/[\\/:*?"<>|]/g, '_');
    doc.save(cleanFileName);
    return true;
  } catch (err) {
    console.error('[otrosiPdfGenerator] Error generando PDF vectorial del Otrosí:', err);
    return false;
  }
}
