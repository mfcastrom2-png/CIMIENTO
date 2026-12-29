import {
  CambiosEstructuradosOtrosi,
  ConfiguracionEmpresa,
  DocumentoExpedienteEmpleado,
  Empleado,
  EventoHistorialLaboral,
  OtrosiContrato,
  PlantillaContratoLaboral,
  SnapshotDatosOtrosi,
  TipoModificacionOtrosi,
  TipoPlantillaContrato,
  VigenciaSalarialEmpleado
} from '../types';
import { PARAMETROS_COLOMBIA_2026 } from '../services/payrollEngine';
import { calcularPeriodoPruebaAutomaticoCST, normalizarCodigoContratoLaboral } from '../services/vinculacionService';
import { sanitizePreviewHtml } from './htmlSanitizer';
import { formatFechaEspanolFormal } from './contratoPdfGenerator';

export function numeroALetrasCOP(valor: number): string {
  const n = Math.max(0, Math.round(Number.isFinite(valor) ? valor : 0));
  if (n === 0) return 'CERO';
  const unidades = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
  const especiales = ['DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE'];
  const decenas = ['', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
  const centenas = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

  const seccion = (num: number): string => {
    if (num === 0) return '';
    if (num === 100) return 'CIEN';
    const c = Math.floor(num / 100);
    const resto = num % 100;
    let out = c > 0 ? `${centenas[c]} ` : '';
    if (resto >= 10 && resto < 20) {
      out += especiales[resto - 10];
    } else if (resto >= 21 && resto <= 29) {
      out += `VEINTI${unidades[resto - 20]}`;
    } else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      if (d > 0) out += decenas[d];
      if (d > 0 && u > 0) out += ' Y ';
      if (u > 0) out += unidades[u];
    }
    return out.trim();
  };

  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1_000);
  const resto = n % 1_000;
  const partes: string[] = [];

  if (millones === 1) partes.push('UN MILLÓN');
  else if (millones > 1) partes.push(`${seccion(millones)} MILLONES`);

  if (miles === 1) partes.push('MIL');
  else if (miles > 1) partes.push(`${seccion(miles)} MIL`);

  if (resto > 0) partes.push(seccion(resto));
  return partes.join(' ').trim();
}

export interface VariablePlantillaContrato {
  token: string;
  clave: string;
  etiqueta: string;
  grupo: 'Empleador' | 'Trabajador' | 'Condiciones' | 'Contrato';
  ejemplo: string;
}

export const CATALOGO_VARIABLES_CONTRATO: VariablePlantillaContrato[] = [
  // Empleador
  { token: '{{empleador_razon_social}}', clave: 'empleador_razon_social', etiqueta: 'Razón social empleador', grupo: 'Empleador', ejemplo: 'B GROUP INGENIERIA S.A.S.' },
  { token: '{{empleador_nit}}', clave: 'empleador_nit', etiqueta: 'NIT empleador', grupo: 'Empleador', ejemplo: '900.995.955-2' },
  { token: '{{empleador_rep_legal}}', clave: 'empleador_rep_legal', etiqueta: 'Representante legal', grupo: 'Empleador', ejemplo: 'Representante Legal' },
  { token: '{{empleador_rep_doc}}', clave: 'empleador_rep_doc', etiqueta: 'Documento rep. legal', grupo: 'Empleador', ejemplo: '1.000.000.000' },
  { token: '{{empleador_domicilio}}', clave: 'empleador_domicilio', etiqueta: 'Domicilio empleador', grupo: 'Empleador', ejemplo: 'Calle 100 # 15-20, Bogotá D.C.' },
  // Trabajador
  { token: '{{empleado_nombre}}', clave: 'empleado_nombre', etiqueta: 'Nombre del trabajador', grupo: 'Trabajador', ejemplo: 'JUAN PÉREZ GÓMEZ' },
  { token: '{{empleado_tipo_doc}}', clave: 'empleado_tipo_doc', etiqueta: 'Tipo de documento', grupo: 'Trabajador', ejemplo: 'C.C.' },
  { token: '{{empleado_documento}}', clave: 'empleado_documento', etiqueta: 'Número de documento', grupo: 'Trabajador', ejemplo: '1.020.304.050' },
  { token: '{{empleado_direccion}}', clave: 'empleado_direccion', etiqueta: 'Dirección residencia', grupo: 'Trabajador', ejemplo: 'Cra. 15 # 45-67' },
  { token: '{{empleado_correo}}', clave: 'empleado_correo', etiqueta: 'Correo electrónico', grupo: 'Trabajador', ejemplo: 'trabajador@empresa.com' },
  { token: '{{empleado_telefono}}', clave: 'empleado_telefono', etiqueta: 'Teléfono / celular', grupo: 'Trabajador', ejemplo: '3001234567' },
  // Condiciones
  { token: '{{cargo_nombre}}', clave: 'cargo_nombre', etiqueta: 'Cargo asignado', grupo: 'Condiciones', ejemplo: 'Ingeniero de Proyectos' },
  { token: '{{area_nombre}}', clave: 'area_nombre', etiqueta: 'Área organizacional', grupo: 'Condiciones', ejemplo: 'Operaciones' },
  { token: '{{salario_numero}}', clave: 'salario_numero', etiqueta: 'Salario en números', grupo: 'Condiciones', ejemplo: '$ 3.200.000' },
  { token: '{{salario_letras}}', clave: 'salario_letras', etiqueta: 'Salario en letras', grupo: 'Condiciones', ejemplo: 'TRES MILLONES DOSCIENTOS MIL PESOS M/CTE' },
  { token: '{{jornada}}', clave: 'jornada', etiqueta: 'Jornada laboral', grupo: 'Condiciones', ejemplo: '42 horas semanales (Ley 2101 de 2021)' },
  { token: '{{modalidad}}', clave: 'modalidad', etiqueta: 'Modalidad de trabajo', grupo: 'Condiciones', ejemplo: 'Presencial' },
  { token: '{{lugar_trabajo}}', clave: 'lugar_trabajo', etiqueta: 'Lugar de trabajo', grupo: 'Condiciones', ejemplo: 'Bogotá D.C., Colombia' },
  // Contrato
  { token: '{{codigo_contrato}}', clave: 'codigo_contrato', etiqueta: 'Código del contrato', grupo: 'Contrato', ejemplo: 'CTR-BGROUP-2026-0001' },
  { token: '{{tipo_contrato}}', clave: 'tipo_contrato', etiqueta: 'Tipo de contrato', grupo: 'Contrato', ejemplo: 'Término fijo inferior a un año' },
  { token: '{{fecha_inicio}}', clave: 'fecha_inicio', etiqueta: 'Fecha de inicio', grupo: 'Contrato', ejemplo: 'dos (2) de enero de 2026' },
  { token: '{{fecha_fin}}', clave: 'fecha_fin', etiqueta: 'Fecha de terminación', grupo: 'Contrato', ejemplo: 'treinta (30) de junio de 2026' },
  { token: '{{duracion_texto}}', clave: 'duracion_texto', etiqueta: 'Duración pactada', grupo: 'Contrato', ejemplo: 'seis (6) meses' },
  { token: '{{periodo_prueba}}', clave: 'periodo_prueba', etiqueta: 'Periodo de prueba', grupo: 'Contrato', ejemplo: 'treinta y seis (36) días' },
  { token: '{{fecha_firma}}', clave: 'fecha_firma', etiqueta: 'Fecha de firma', grupo: 'Contrato', ejemplo: 'dos (2) de enero de 2026' }
];

export const ETIQUETAS_TIPO_PLANTILLA: Record<TipoPlantillaContrato, { label: string; corto: string; norma: string }> = {
  fijo: {
    label: 'Término Fijo',
    corto: 'Fijo',
    norma: 'Art. 46 CST · Ley 2466 de 2025 (máx. 4 años acumulado)'
  },
  indefinido: {
    label: 'Término Indefinido',
    corto: 'Indefinido',
    norma: 'Art. 47 CST · Regla general Ley 2466 de 2025'
  },
  obra_labor: {
    label: 'Obra o Labor',
    corto: 'Obra o Labor',
    norma: 'Art. 45 CST · Duración determinada por la obra o labor'
  }
};

export const ETIQUETAS_TIPO_MODIFICACION: Record<TipoModificacionOtrosi, string> = {
  salario: 'Cambio Salarial',
  cargo: 'Cambio de Cargo y Área',
  jornada: 'Cambio de Jornada',
  modalidad: 'Modalidad de Trabajo',
  lugar_trabajo: 'Lugar o Sede',
  prorroga: 'Prórroga / Fecha Fin',
  tipo_contrato: 'Tipo de Contrato',
  clausula_especial: 'Cláusula Especial / Texto Libre'
};

export function inferirTipoPlantillaDesdeTexto(tipoContrato?: string): TipoPlantillaContrato {
  const t = (tipoContrato || '').toLowerCase();
  if (t.includes('obra') || t.includes('labor')) return 'obra_labor';
  if (t.includes('fijo')) return 'fijo';
  return 'indefinido';
}

export function extraerVariablesUsadas(html: string): string[] {
  if (!html) return [];
  const matches = html.match(/\{\{[a-z0-9_]+\}\}/gi) || [];
  return Array.from(new Set(matches.map(m => m.toLowerCase())));
}

export function formatearMonedaCOP(valor: number): string {
  const seguro = Number.isFinite(valor) ? Math.round(valor) : 0;
  return `$ ${seguro.toLocaleString('es-CO')}`;
}

function escaparHtml(valor: string): string {
  return String(valor || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generarPlantillaBasePorTipo(tipo: TipoPlantillaContrato): PlantillaContratoLaboral {
  const ahora = new Date().toISOString();

  const encabezadoComun = `
<h2 style="text-align:center;">CONTRATO INDIVIDUAL DE TRABAJO — {{tipo_contrato}}</h2>
<p style="text-align:center;"><strong>Radicado:</strong> {{codigo_contrato}}</p>
<p style="text-align:justify;">Entre <strong>{{empleador_razon_social}}</strong>, sociedad comercial identificada con NIT <strong>{{empleador_nit}}</strong>, con domicilio principal en {{empleador_domicilio}}, representada legalmente por <strong>{{empleador_rep_legal}}</strong>, identificado(a) con {{empleador_rep_doc}}, quien en adelante se denominará <strong>EL EMPLEADOR</strong>, y <strong>{{empleado_nombre}}</strong>, identificado(a) con {{empleado_tipo_doc}} <strong>{{empleado_documento}}</strong>, domiciliado(a) en {{empleado_direccion}}, correo electrónico {{empleado_correo}} y teléfono {{empleado_telefono}}, quien en adelante se denominará <strong>LA PERSONA TRABAJADORA</strong>, se celebra el presente contrato individual de trabajo regido por la Constitución Política de Colombia, el Código Sustantivo del Trabajo (CST), la Ley 2101 de 2021, la Ley 2466 de 2025 y las demás normas vigentes, sujeto a las siguientes cláusulas:</p>`;

  const cierreComun = `
<p style="text-align:justify;"><strong>SEXTA. OBLIGACIONES Y REGLAMENTO INTERNO.</strong> LA PERSONA TRABAJADORA se obliga a cumplir las instrucciones impartidas por EL EMPLEADOR, el Reglamento Interno de Trabajo, las normas de Seguridad y Salud en el Trabajo (SG-SST) y las políticas de confidencialidad y protección de datos personales (Ley 1581 de 2012).</p>
<p style="text-align:justify;"><strong>SÉPTIMA. SEGURIDAD SOCIAL INTEGRAL Y PRESTACIONES.</strong> EL EMPLEADOR afiliará a LA PERSONA TRABAJADORA al Sistema de Seguridad Social Integral (EPS, Fondo de Pensiones, ARL y Caja de Compensación Familiar) y reconocerá las prestaciones sociales de ley.</p>
<p style="text-align:justify;"><strong>OCTAVA. IRRENUNCIABILIDAD Y MODIFICACIONES.</strong> Conforme al artículo 14 del CST, los derechos mínimos laborales son irrenunciables. Toda modificación, adición o prórroga del presente contrato deberá constar por escrito mediante <strong>Otrosí</strong> suscrito de común acuerdo por ambas partes.</p>
<p style="text-align:justify;"><strong>NOVENA. VALIDEZ ELECTRÓNICA.</strong> Las partes aceptan la validez y fuerza probatoria de la firma electrónica o digital conforme a la Ley 527 de 1999 y el Decreto 2364 de 2012.</p>
<p style="text-align:justify;">Para constancia se firma en {{lugar_trabajo}}, el día {{fecha_firma}}.</p>`;

  if (tipo === 'fijo') {
    const contenidoHtml = sanitizePreviewHtml(`${encabezadoComun}
<p style="text-align:justify;"><strong>PRIMERA. OBJETO Y CARGO.</strong> LA PERSONA TRABAJADORA se obliga a prestar personalmente sus servicios en el cargo de <strong>{{cargo_nombre}}</strong>, adscrito al área de <strong>{{area_nombre}}</strong>, bajo la continuada subordinación de EL EMPLEADOR.</p>
<p style="text-align:justify;"><strong>SEGUNDA. REMUNERACIÓN.</strong> EL EMPLEADOR pagará como salario básico mensual la suma de <strong>{{salario_numero}}</strong> ({{salario_letras}}), pagaderos en forma periódica mediante transferencia bancaria, conforme al artículo 127 y siguientes del CST.</p>
<p style="text-align:justify;"><strong>TERCERA. DURACIÓN Y PRÓRROGAS (ART. 46 CST · LEY 2466 DE 2025).</strong> El presente contrato se pacta a <strong>término fijo</strong> con una duración de <strong>{{duracion_texto}}</strong>, iniciando el {{fecha_inicio}} y finalizando el {{fecha_fin}}. Las prórrogas, si las hubiere, observarán el preaviso legal y el límite máximo acumulado de cuatro (4) años previsto en la Ley 2466 de 2025; superado dicho límite o sin causa válida de renovación, se entenderá transformado en contrato a término indefinido.</p>
<p style="text-align:justify;"><strong>CUARTA. PERIODO DE PRUEBA (ARTS. 76–80 CST).</strong> Se pacta un periodo de prueba de <strong>{{periodo_prueba}}</strong>, que no excede la quinta parte del término inicialmente pactado ni el máximo legal de dos (2) meses, durante el cual las partes podrán darlo por terminado con sujeción a la ley y a la evaluación objetiva del desempeño.</p>
<p style="text-align:justify;"><strong>QUINTA. JORNADA, MODALIDAD Y LUGAR.</strong> La jornada ordinaria será de <strong>{{jornada}}</strong>, bajo la modalidad <strong>{{modalidad}}</strong>, en {{lugar_trabajo}}, garantizando el descanso semanal obligatorio y el respeto por la desconexión laboral (Ley 2191 de 2022).</p>${cierreComun}`);

    return {
      id: 'fijo',
      tipo: 'fijo',
      titulo: 'Contrato Individual de Trabajo a Término Fijo',
      descripcion: 'Plantilla legal editable para vinculaciones con fecha cierta de terminación (Art. 46 CST y Ley 2466 de 2025).',
      contenidoHtml,
      variablesUsadas: extraerVariablesUsadas(contenidoHtml),
      version: 1,
      activa: true,
      updatedAt: ahora,
      baseLegal: 'CST Art. 46 · Arts. 76–80 · Ley 2101/2021 · Ley 2466/2025'
    };
  }

  if (tipo === 'obra_labor') {
    const contenidoHtml = sanitizePreviewHtml(`${encabezadoComun}
<p style="text-align:justify;"><strong>PRIMERA. OBJETO Y OBRA O LABOR DETERMINADA (ART. 45 CST).</strong> LA PERSONA TRABAJADORA se obliga a prestar personalmente sus servicios en el cargo de <strong>{{cargo_nombre}}</strong>, adscrito al área de <strong>{{area_nombre}}</strong>, para la ejecución específica de la obra o labor determinada que da origen a este contrato.</p>
<p style="text-align:justify;"><strong>SEGUNDA. REMUNERACIÓN.</strong> EL EMPLEADOR pagará como salario básico mensual la suma de <strong>{{salario_numero}}</strong> ({{salario_letras}}), con sus respectivas prestaciones sociales y aportes de ley.</p>
<p style="text-align:justify;"><strong>TERCERA. DURACIÓN.</strong> El presente contrato inicia el {{fecha_inicio}} y durará estrictamente el tiempo requerido para la culminación objetiva de la obra o labor contratada, según las especificaciones técnicas y entregables definidos en el anexo operativo.</p>
<p style="text-align:justify;"><strong>CUARTA. PERIODO DE PRUEBA (ARTS. 76–80 CST).</strong> Las partes pactan por escrito un periodo de prueba de <strong>{{periodo_prueba}}</strong>, sin exceder el tope legal de dos (2) meses ni la quinta parte de la duración estimada cuando esta sea inferior a un año.</p>
<p style="text-align:justify;"><strong>QUINTA. JORNADA, MODALIDAD Y LUGAR.</strong> La jornada ordinaria será de <strong>{{jornada}}</strong>, en modalidad <strong>{{modalidad}}</strong>, ejecutada en {{lugar_trabajo}}, respetando las normas de seguridad industrial y salud en el trabajo aplicables a la obra o proyecto.</p>${cierreComun}`);

    return {
      id: 'obra_labor',
      tipo: 'obra_labor',
      titulo: 'Contrato Individual de Trabajo por Obra o Labor',
      descripcion: 'Plantilla legal editable para proyectos, frentes de obra o labores claramente determinadas (Art. 45 CST).',
      contenidoHtml,
      variablesUsadas: extraerVariablesUsadas(contenidoHtml),
      version: 1,
      activa: true,
      updatedAt: ahora,
      baseLegal: 'CST Art. 45 · Arts. 76–80 · Ley 2101/2021 · Ley 2466/2025'
    };
  }

  const contenidoHtml = sanitizePreviewHtml(`${encabezadoComun}
<p style="text-align:justify;"><strong>PRIMERA. OBJETO Y CARGO.</strong> LA PERSONA TRABAJADORA se obliga a prestar personalmente sus servicios en el cargo de <strong>{{cargo_nombre}}</strong>, adscrito al área de <strong>{{area_nombre}}</strong>, bajo la continuada subordinación de EL EMPLEADOR.</p>
<p style="text-align:justify;"><strong>SEGUNDA. REMUNERACIÓN.</strong> EL EMPLEADOR pagará como salario básico mensual la suma de <strong>{{salario_numero}}</strong> ({{salario_letras}}), pagaderos en forma periódica mediante transferencia bancaria a la cuenta autorizada por LA PERSONA TRABAJADORA.</p>
<p style="text-align:justify;"><strong>TERCERA. DURACIÓN INDEFINIDA (ART. 47 CST · LEY 2466 DE 2025).</strong> El presente contrato se celebra a <strong>término indefinido</strong> —regla general del ordenamiento laboral colombiano— e inicia el {{fecha_inicio}}. Tendrá vigencia mientras subsistan las causas que le dieron origen y la materia del trabajo, pudiendo terminarse conforme a las causales previstas en el CST.</p>
<p style="text-align:justify;"><strong>CUARTA. PERIODO DE PRUEBA (ARTS. 76–80 CST).</strong> Se pacta por escrito un periodo de prueba de <strong>{{periodo_prueba}}</strong>, que no podrá exceder de dos (2) meses (60 días calendario).</p>
<p style="text-align:justify;"><strong>QUINTA. JORNADA, MODALIDAD Y LUGAR.</strong> La jornada ordinaria será de <strong>{{jornada}}</strong>, bajo la modalidad <strong>{{modalidad}}</strong>, en {{lugar_trabajo}}, con garantía plena del descanso dominical, festivos y derecho a la desconexión laboral (Ley 2191 de 2022).</p>${cierreComun}`);

  return {
    id: 'indefinido',
    tipo: 'indefinido',
    titulo: 'Contrato Individual de Trabajo a Término Indefinido',
    descripcion: 'Plantilla legal editable para la modalidad general de contratación permanente en Colombia (Art. 47 CST y Ley 2466/2025).',
    contenidoHtml,
    variablesUsadas: extraerVariablesUsadas(contenidoHtml),
    version: 1,
    activa: true,
    updatedAt: ahora,
    baseLegal: 'CST Art. 47 · Arts. 76–80 · Ley 2101/2021 · Ley 2466/2025'
  };
}

export function obtenerPlantillasBasePorDefecto(): Record<TipoPlantillaContrato, PlantillaContratoLaboral> {
  return {
    fijo: generarPlantillaBasePorTipo('fijo'),
    indefinido: generarPlantillaBasePorTipo('indefinido'),
    obra_labor: generarPlantillaBasePorTipo('obra_labor')
  };
}

export function construirMapaVariablesEjemplo(empresa?: ConfiguracionEmpresa): Record<string, string> {
  const razon = empresa?.razonSocial || empresa?.nombreComercial || 'B GROUP INGENIERIA S.A.S.';
  const nit = empresa?.nit
    ? `${empresa.nit}${empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}`
    : '900.995.955-2';
  const repNombre = empresa?.representanteLegal?.nombre || 'Representante Legal';
  const repDoc = `${empresa?.representanteLegal?.tipoDocumento || 'C.C.'} ${empresa?.representanteLegal?.numeroDocumento || '—'}`;
  const domicilio = [empresa?.contacto?.direccion, empresa?.contacto?.ciudad].filter(Boolean).join(', ') || 'Bogotá D.C., Colombia';
  const hoy = formatFechaEspanolFormal().formalLarga;

  return {
    empleador_razon_social: razon,
    empleador_nit: nit,
    empleador_rep_legal: repNombre,
    empleador_rep_doc: repDoc,
    empleador_domicilio: domicilio,
    empleado_nombre: 'NOMBRE DEL TRABAJADOR',
    empleado_tipo_doc: 'C.C.',
    empleado_documento: '1.020.304.050',
    empleado_direccion: 'Dirección de residencia',
    empleado_correo: 'correo@trabajador.com',
    empleado_telefono: '300 000 0000',
    cargo_nombre: 'Ingeniero de Proyectos',
    area_nombre: 'Operaciones',
    salario_numero: formatearMonedaCOP(3200000),
    salario_letras: `${numeroALetrasCOP(3200000)} PESOS M/CTE`,
    jornada: '42 horas semanales (Ley 2101 de 2021)',
    modalidad: 'Presencial',
    lugar_trabajo: empresa?.contacto?.ciudad || 'Bogotá D.C., Colombia',
    codigo_contrato: `CTR-BGROUP-${new Date().getFullYear()}-0001`,
    tipo_contrato: 'Término Fijo',
    fecha_inicio: hoy,
    fecha_fin: 'treinta (30) de junio de dos mil veintisiete (2027)',
    duracion_texto: 'seis (6) meses',
    periodo_prueba: 'treinta y seis (36) días',
    fecha_firma: hoy
  };
}

export function construirMapaVariablesDesdeEmpleado(
  empleado: Empleado,
  empresa?: ConfiguracionEmpresa,
  override?: Partial<Record<string, string>>
): Record<string, string> {
  const contrato = empleado.vinculacion?.contratoDigital;
  const salario = Number(contrato?.salarioBasico || empleado.compensacion?.salarioBasico || empleado.salarioBase || 0);
  const razon = empresa?.razonSocial || empresa?.nombreComercial || 'B GROUP INGENIERIA S.A.S.';
  const nit = empresa?.nit
    ? `${empresa.nit}${empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}`
    : '900.995.955-2';
  const repNombre = empresa?.representanteLegal?.nombre || 'Representante Legal';
  const repDoc = `${empresa?.representanteLegal?.tipoDocumento || 'C.C.'} ${empresa?.representanteLegal?.numeroDocumento || '—'}`;
  const domicilio = [empresa?.contacto?.direccion, empresa?.contacto?.ciudad].filter(Boolean).join(', ') || 'Bogotá D.C., Colombia';
  const fechaInicio = contrato?.fechaInicio || empleado.laboral?.fechaInicioContrato || empleado.laboral?.fechaInicioLaboral || empleado.contrato?.inicio || '';
  const fechaFin = contrato?.fechaFin || empleado.laboral?.fechaTerminacionContrato || empleado.contrato?.fin || '';
  const tipoContrato = contrato?.tipoContrato || empleado.laboral?.tipoContrato || empleado.contrato?.tipo || 'Término indefinido';
  const diasPrueba = contrato?.periodoPruebaDias ?? calcularPeriodoPruebaAutomaticoCST(tipoContrato, contrato?.duracionMeses || 12);

  const base: Record<string, string> = {
    empleador_razon_social: razon,
    empleador_nit: nit,
    empleador_rep_legal: repNombre,
    empleador_rep_doc: repDoc,
    empleador_domicilio: domicilio,
    empleado_nombre: empleado.nombre || 'Trabajador',
    empleado_tipo_doc: empleado.tipoDocumento || empleado.persona?.tipoDocumento || 'C.C.',
    empleado_documento: empleado.documento || empleado.persona?.numeroDocumento || '—',
    empleado_direccion: empleado.contacto?.direccion || 'Registrada en expediente',
    empleado_correo: empleado.contacto?.correoPersonal || empleado.email || '—',
    empleado_telefono: empleado.contacto?.celular || empleado.telefono || '—',
    cargo_nombre: contrato?.cargoNombre || empleado.laboral?.cargoNombre || 'Cargo asignado',
    area_nombre: contrato?.areaNombre || empleado.laboral?.areaNombre || 'Área asignada',
    salario_numero: formatearMonedaCOP(salario),
    salario_letras: `${numeroALetrasCOP(Math.round(salario))} PESOS M/CTE`,
    jornada: contrato?.jornadaLaboral || empleado.laboral?.jornadaLaboral || '42 horas semanales (Ley 2101 de 2021)',
    modalidad: contrato?.modalidadTrabajo || empleado.laboral?.modalidadTrabajo || 'Presencial',
    lugar_trabajo: contrato?.lugarTrabajo || empleado.laboral?.lugarTrabajo || empresa?.contacto?.ciudad || 'Bogotá D.C., Colombia',
    codigo_contrato: normalizarCodigoContratoLaboral(contrato?.codigoContrato),
    tipo_contrato: tipoContrato,
    fecha_inicio: fechaInicio ? formatFechaEspanolFormal(fechaInicio).formalLarga : formatFechaEspanolFormal().formalLarga,
    fecha_fin: fechaFin ? formatFechaEspanolFormal(fechaFin).formalLarga : 'No aplica',
    duracion_texto: contrato?.duracionMeses ? `${contrato.duracionMeses} meses` : (tipoContrato.toLowerCase().includes('fijo') ? 'según fecha de terminación pactada' : 'indefinida'),
    periodo_prueba: `${diasPrueba} días`,
    fecha_firma: formatFechaEspanolFormal().formalLarga
  };

  if (override) {
    Object.entries(override).forEach(([k, v]) => {
      if (v !== undefined) base[k] = v;
    });
  }
  return base;
}

export function renderizarPlantillaConDatos(
  contenidoHtml: string,
  variables: Record<string, string>
): string {
  if (!contenidoHtml) return '';
  const reemplazado = contenidoHtml.replace(/\{\{([a-z0-9_]+)\}\}/gi, (_match, rawKey) => {
    const key = String(rawKey).toLowerCase();
    const valor = variables[key];
    if (valor === undefined || valor === null || valor === '') {
      return `{{${key}}}`;
    }
    return escaparHtml(valor);
  });
  return sanitizePreviewHtml(reemplazado);
}

export interface AlertaLegalLaboral {
  nivel: 'info' | 'warning' | 'danger';
  titulo: string;
  descripcion: string;
  norma: string;
}

export function evaluarAlertasLegalesContrato(params: {
  tipoContrato: string;
  salarioBasico: number;
  duracionMeses?: number;
  periodoPruebaDias?: number;
  fechaInicio?: string;
  fechaFin?: string;
}): AlertaLegalLaboral[] {
  const alertas: AlertaLegalLaboral[] = [];
  const tipo = (params.tipoContrato || '').toLowerCase();
  const smmlv = PARAMETROS_COLOMBIA_2026.smmlv;

  if (params.salarioBasico > 0 && params.salarioBasico < smmlv) {
    alertas.push({
      nivel: 'danger',
      titulo: 'Salario inferior al SMMLV vigente',
      descripcion: `El salario indicado (${formatearMonedaCOP(params.salarioBasico)}) es menor al SMMLV de referencia (${formatearMonedaCOP(smmlv)}). Verifique si se trata de jornada parcial proporcional.`,
      norma: 'Art. 145 CST'
    });
  }

  if (tipo.includes('fijo')) {
    const meses = params.duracionMeses ?? calcularMesesEntreFechas(params.fechaInicio, params.fechaFin);
    if (meses > 48) {
      alertas.push({
        nivel: 'warning',
        titulo: 'Duración supera el límite de 4 años para término fijo',
        descripcion: 'La reforma laboral establece un tope máximo acumulado de cuatro (4) años para contratos a término fijo y sus prórrogas.',
        norma: 'Ley 2466 de 2025 · Art. 46 CST'
      });
    }
    if (params.periodoPruebaDias && meses > 0 && meses < 12) {
      const maximoQuinta = Math.max(1, Math.floor((meses * 30) / 5));
      if (params.periodoPruebaDias > maximoQuinta) {
        alertas.push({
          nivel: 'warning',
          titulo: 'Periodo de prueba excede la quinta parte del plazo',
          descripcion: `Para un contrato fijo de ${meses} meses, el periodo de prueba legal máximo es ${maximoQuinta} días (actual: ${params.periodoPruebaDias}).`,
          norma: 'Art. 78 CST'
        });
      }
    }
  }

  if (params.periodoPruebaDias && params.periodoPruebaDias > 60 && !tipo.includes('aprendizaje')) {
    alertas.push({
      nivel: 'warning',
      titulo: 'Periodo de prueba superior a 60 días',
      descripcion: 'El periodo de prueba no puede exceder de dos (2) meses (60 días) en contratos laborales ordinarios.',
      norma: 'Art. 78 CST'
    });
  }

  alertas.push({
    nivel: 'info',
    titulo: 'Principio de irrenunciabilidad',
    descripcion: 'Las cláusulas editadas no pueden desmejorar derechos ni garantías mínimas reconocidas al trabajador.',
    norma: 'Art. 14 CST'
  });

  return alertas;
}

export function calcularMesesEntreFechas(inicio?: string, fin?: string): number {
  if (!inicio || !fin) return 0;
  const d1 = new Date(inicio);
  const d2 = new Date(fin);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime()) || d2 <= d1) return 0;
  const diffDias = (d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24);
  return Math.round((diffDias / 30.4375) * 10) / 10;
}

export function evaluarAlertasLegalesOtrosi(params: {
  snapshot: SnapshotDatosOtrosi;
  tiposModificacion: TipoModificacionOtrosi[];
  cambios: CambiosEstructuradosOtrosi;
}): AlertaLegalLaboral[] {
  const alertas: AlertaLegalLaboral[] = [];
  const smmlv = PARAMETROS_COLOMBIA_2026.smmlv;
  const { snapshot, tiposModificacion, cambios } = params;

  if (tiposModificacion.includes('salario') && cambios.nuevoSalario !== undefined) {
    if (cambios.nuevoSalario < smmlv) {
      alertas.push({
        nivel: 'danger',
        titulo: 'Nuevo salario por debajo del SMMLV',
        descripcion: `El salario propuesto (${formatearMonedaCOP(cambios.nuevoSalario)}) es inferior al SMMLV de referencia (${formatearMonedaCOP(smmlv)}). Confirme si aplica proporcionalidad por jornada.`,
        norma: 'Art. 145 CST'
      });
    }
    if (cambios.nuevoSalario > 0 && cambios.nuevoSalario < snapshot.empleadoSalarioActual) {
      alertas.push({
        nivel: 'danger',
        titulo: 'Posible desmejora salarial detectada',
        descripcion: `El salario propuesto (${formatearMonedaCOP(cambios.nuevoSalario)}) es inferior al actual (${formatearMonedaCOP(snapshot.empleadoSalarioActual)}). Cualquier reducción requiere causa objetiva, mutuo acuerdo expreso y revisión jurídica previa.`,
        norma: 'Art. 14 CST · Art. 50 CST'
      });
    }
  }

  if (
    (tiposModificacion.includes('prorroga') || tiposModificacion.includes('tipo_contrato')) &&
    (cambios.nuevaFechaFin || snapshot.empleadoFechaFinActual)
  ) {
    const tipoEfectivo = (cambios.nuevoTipoContrato || snapshot.empleadoTipoContratoActual || '').toLowerCase();
    if (tipoEfectivo.includes('fijo') && cambios.nuevaFechaFin) {
      const mesesAcumulados = calcularMesesEntreFechas(snapshot.empleadoFechaInicioActual, cambios.nuevaFechaFin);
      if (mesesAcumulados > 48) {
        alertas.push({
          nivel: 'warning',
          titulo: 'Prórroga supera el tope acumulado de 4 años',
          descripcion: `Desde el inicio del contrato (${snapshot.empleadoFechaInicioActual || 'N/D'}) hasta ${cambios.nuevaFechaFin} se acumulan ${mesesAcumulados} meses. Revise conversión a término indefinido.`,
          norma: 'Ley 2466 de 2025 · Art. 46 CST'
        });
      }
    }
  }

  alertas.push({
    nivel: 'info',
    titulo: 'Consentimiento bilateral obligatorio',
    descripcion: 'El Otrosí solo modifica el expediente laboral una vez cuente con firma digital del empleador y del trabajador.',
    norma: 'Art. 14 CST · Ley 527 de 1999'
  });

  return alertas;
}

export function generarCodigoOtrosi(consecutivo: number, anio: number = new Date().getFullYear()): string {
  const num = Math.max(1, Math.floor(consecutivo));
  return `OTS-BGROUP-${anio}-${String(num).padStart(4, '0')}`;
}

export function obtenerSiguienteConsecutivoOtrosi(otrosiesExistentes: OtrosiContrato[] = []): number {
  let maxNum = 0;
  for (const item of otrosiesExistentes) {
    if (typeof item.numeroOtrosi === 'number' && item.numeroOtrosi > maxNum) {
      maxNum = item.numeroOtrosi;
    }
    const match = item.codigoOtrosi?.match(/OTS-BGROUP-\d{4}-(\d+)/i);
    if (match && match[1]) {
      const parsed = parseInt(match[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return maxNum + 1;
}

export function construirSnapshotDatosOtrosi(
  empleado: Empleado,
  empresa?: ConfiguracionEmpresa,
  cargoNombreFallback?: string,
  areaNombreFallback?: string
): SnapshotDatosOtrosi {
  const contrato = empleado.vinculacion?.contratoDigital;
  const nit = empresa?.nit
    ? `${empresa.nit}${empresa.digitoVerificacion ? `-${empresa.digitoVerificacion}` : ''}`
    : '900.995.955-2';
  const razon = empresa?.razonSocial || empresa?.nombreComercial || 'B GROUP INGENIERIA S.A.S.';
  const repNombre = empresa?.representanteLegal?.nombre || 'Representante Legal';
  const repDoc = `${empresa?.representanteLegal?.tipoDocumento || 'C.C.'} ${empresa?.representanteLegal?.numeroDocumento || '—'}`;
  const ciudad = empresa?.contacto?.ciudad || 'Bogotá D.C.';
  const domicilio = [empresa?.contacto?.direccion, ciudad].filter(Boolean).join(', ');

  return {
    empleadorRazonSocial: razon,
    empleadorNit: nit,
    empleadorRepLegal: repNombre,
    empleadorRepDoc: repDoc,
    empleadorDomicilio: domicilio,
    empleadorCiudad: ciudad,
    empleadoNombre: empleado.nombre || 'Trabajador',
    empleadoTipoDocumento: empleado.tipoDocumento || empleado.persona?.tipoDocumento || 'C.C.',
    empleadoDocumento: empleado.documento || empleado.persona?.numeroDocumento || '—',
    empleadoCargoActual: contrato?.cargoNombre || empleado.laboral?.cargoNombre || cargoNombreFallback || 'Cargo actual',
    empleadoAreaActual: contrato?.areaNombre || empleado.laboral?.areaNombre || areaNombreFallback || 'Área actual',
    empleadoSalarioActual: Number(empleado.compensacion?.salarioBasico || contrato?.salarioBasico || empleado.salarioBase || 0),
    empleadoTipoSalarioActual: empleado.compensacion?.tipoSalario || contrato?.tipoSalario || 'Ordinario',
    empleadoJornadaActual: empleado.laboral?.jornadaLaboral || contrato?.jornadaLaboral || 'Tiempo completo (42 hrs semanales - Ley 2101)',
    empleadoModalidadActual: empleado.laboral?.modalidadTrabajo || contrato?.modalidadTrabajo || 'Presencial',
    empleadoLugarTrabajoActual: empleado.laboral?.lugarTrabajo || contrato?.lugarTrabajo || ciudad,
    empleadoTipoContratoActual: empleado.laboral?.tipoContrato || contrato?.tipoContrato || empleado.contrato?.tipo || 'Término indefinido',
    empleadoFechaInicioActual: empleado.laboral?.fechaInicioContrato || empleado.laboral?.fechaInicioLaboral || contrato?.fechaInicio || empleado.contrato?.inicio || '',
    empleadoFechaFinActual: empleado.laboral?.fechaTerminacionContrato || contrato?.fechaFin || empleado.contrato?.fin || undefined,
    codigoContratoBase: normalizarCodigoContratoLaboral(contrato?.codigoContrato)
  };
}

export function generarBorradorOtrosiHtml(params: {
  codigoOtrosi: string;
  snapshot: SnapshotDatosOtrosi;
  tiposModificacion: TipoModificacionOtrosi[];
  cambios: CambiosEstructuradosOtrosi;
  fechaVigencia: string;
  ciudadFirma: string;
  motivo: string;
}): string {
  const { codigoOtrosi, snapshot, tiposModificacion, cambios, fechaVigencia, ciudadFirma, motivo } = params;
  const fechaVigFmt = formatFechaEspanolFormal(fechaVigencia).formalLarga;
  const fechaEmisionFmt = formatFechaEspanolFormal().formalLarga;

  const clausulas: string[] = [];
  let indice = 1;
  const numerales = ['PRIMERA', 'SEGUNDA', 'TERCERA', 'CUARTA', 'QUINTA', 'SEXTA', 'SÉPTIMA', 'OCTAVA', 'NOVENA', 'DÉCIMA'];
  const etiquetaNum = (n: number) => numerales[n - 1] || `CLÁUSULA ${n}`;

  if (tiposModificacion.includes('salario')) {
    const nuevoSal = cambios.nuevoSalario ?? snapshot.empleadoSalarioActual;
    const nuevoTipoSal = cambios.nuevoTipoSalario || snapshot.empleadoTipoSalarioActual;
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. MODIFICACIÓN SALARIAL.</strong> A partir del ${fechaVigFmt}, el salario básico mensual pactado en el contrato base (${escaparHtml(snapshot.codigoContratoBase)}) pasa de <strong>${formatearMonedaCOP(snapshot.empleadoSalarioActual)}</strong> (${escaparHtml(snapshot.empleadoTipoSalarioActual)}) a <strong>${formatearMonedaCOP(nuevoSal)}</strong> (${escaparHtml(numeroALetrasCOP(Math.round(nuevoSal)))} PESOS M/CTE), modalidad <strong>${escaparHtml(nuevoTipoSal)}</strong>.</p>`
    );
  }

  if (tiposModificacion.includes('cargo')) {
    const nuevoCargo = cambios.nuevoCargoNombre || snapshot.empleadoCargoActual;
    const nuevaArea = cambios.nuevaAreaNombre || snapshot.empleadoAreaActual;
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. MODIFICACIÓN DE CARGO Y ÁREA.</strong> A partir del ${fechaVigFmt}, LA PERSONA TRABAJADORA desempeñará el cargo de <strong>${escaparHtml(nuevoCargo)}</strong> en el área de <strong>${escaparHtml(nuevaArea)}</strong> (anteriormente: ${escaparHtml(snapshot.empleadoCargoActual)} · ${escaparHtml(snapshot.empleadoAreaActual)}), conforme al manual de funciones vigente.</p>`
    );
  }

  if (tiposModificacion.includes('jornada')) {
    const nuevaJor = cambios.nuevaJornada || snapshot.empleadoJornadaActual;
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. MODIFICACIÓN DE JORNADA LABORAL.</strong> Se acuerda modificar la jornada ordinaria de trabajo, pasando de "${escaparHtml(snapshot.empleadoJornadaActual)}" a <strong>"${escaparHtml(nuevaJor)}"</strong>, con plena observancia de la Ley 2101 de 2021 y los descansos de ley.</p>`
    );
  }

  if (tiposModificacion.includes('modalidad')) {
    const nuevaMod = cambios.nuevaModalidad || snapshot.empleadoModalidadActual;
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. MODALIDAD DE TRABAJO.</strong> La prestación del servicio se ejecutará bajo la modalidad <strong>${escaparHtml(nuevaMod)}</strong> (anteriormente: ${escaparHtml(snapshot.empleadoModalidadActual)}), garantizando las condiciones de seguridad, salud y desconexión laboral.</p>`
    );
  }

  if (tiposModificacion.includes('lugar_trabajo')) {
    const nuevoLugar = cambios.nuevoLugarTrabajo || snapshot.empleadoLugarTrabajoActual;
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. LUGAR O SEDE DE TRABAJO.</strong> A partir del ${fechaVigFmt}, el lugar principal de ejecución de las labores será <strong>${escaparHtml(nuevoLugar)}</strong> (anteriormente: ${escaparHtml(snapshot.empleadoLugarTrabajoActual)}).</p>`
    );
  }

  if (tiposModificacion.includes('tipo_contrato')) {
    const nuevoTipo = cambios.nuevoTipoContrato || snapshot.empleadoTipoContratoActual;
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. MODIFICACIÓN DEL TIPO DE CONTRATO.</strong> Las partes acuerdan modificar la modalidad contractual de "${escaparHtml(snapshot.empleadoTipoContratoActual)}" a <strong>"${escaparHtml(nuevoTipo)}"</strong>, manteniendo la continuidad e integridad de la antigüedad y derechos laborales causados.</p>`
    );
  }

  if (tiposModificacion.includes('prorroga')) {
    const nuevaFin = cambios.nuevaFechaFin ? formatFechaEspanolFormal(cambios.nuevaFechaFin).formalLarga : 'la fecha acordada por las partes';
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. PRÓRROGA / VIGENCIA DEL CONTRATO.</strong> Se acuerda prorrogar y/o actualizar la fecha de terminación del contrato base hasta el <strong>${nuevaFin}</strong>${cambios.duracionProrrogaMeses ? ` (${cambios.duracionProrrogaMeses} meses)` : ''}, en cumplimiento del artículo 46 del CST y la Ley 2466 de 2025.</p>`
    );
  }

  if (tiposModificacion.includes('clausula_especial')) {
    const tituloEsp = (cambios.clausulaEspecialTitulo || 'ESTIPULACIÓN ESPECIAL').toUpperCase();
    const textoEsp = cambios.clausulaEspecialTexto || 'Escriba aquí el texto exacto de la cláusula adicional o modificatoria acordada entre las partes.';
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. ${escaparHtml(tituloEsp)}.</strong> ${escaparHtml(textoEsp)}</p>`
    );
  }

  if (clausulas.length === 0) {
    clausulas.push(
      `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. OBJETO DE LA MODIFICACIÓN.</strong> Las partes acuerdan modificar de común acuerdo los apartes señalados del contrato individual de trabajo ${escaparHtml(snapshot.codigoContratoBase)}.</p>`
    );
  }

  const clausulaContinuidad = `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. VIGENCIA DE LAS DEMÁS CLÁUSULAS.</strong> Las demás cláusulas y estipulaciones del contrato individual de trabajo (${escaparHtml(snapshot.codigoContratoBase)}) que no hayan sido expresamente modificadas por el presente Otrosí permanecen vigentes en su totalidad y sin alteración alguna.</p>`;

  const clausulaValidez = `<p style="text-align:justify;"><strong>${etiquetaNum(indice++)}. CONSENTIMIENTO Y VALIDEZ ELECTRÓNICA.</strong> El presente Otrosí se suscribe libre y voluntariamente por ambas partes, sin renuncia a derechos mínimos (Art. 14 CST), reconociendo plena validez jurídica a las firmas electrónicas conforme a la Ley 527 de 1999.</p>`;

  return sanitizePreviewHtml(`
<h2 style="text-align:center;">OTROSÍ MODIFICATORIO AL CONTRATO INDIVIDUAL DE TRABAJO</h2>
<p style="text-align:center;"><strong>Radicado:</strong> ${escaparHtml(codigoOtrosi)} · <strong>Contrato Base:</strong> ${escaparHtml(snapshot.codigoContratoBase)}</p>
<p style="text-align:justify;">Entre <strong>${escaparHtml(snapshot.empleadorRazonSocial)}</strong>, identificada con NIT <strong>${escaparHtml(snapshot.empleadorNit)}</strong>, con domicilio en ${escaparHtml(snapshot.empleadorDomicilio)}, representada legalmente por <strong>${escaparHtml(snapshot.empleadorRepLegal)}</strong> (${escaparHtml(snapshot.empleadorRepDoc)}), quien en adelante se denominará <strong>EL EMPLEADOR</strong>, y <strong>${escaparHtml(snapshot.empleadoNombre)}</strong>, identificado(a) con ${escaparHtml(snapshot.empleadoTipoDocumento)} <strong>${escaparHtml(snapshot.empleadoDocumento)}</strong>, vinculado(a) mediante contrato <strong>${escaparHtml(snapshot.codigoContratoBase)}</strong> (${escaparHtml(snapshot.empleadoTipoContratoActual)}), quien en adelante se denominará <strong>LA PERSONA TRABAJADORA</strong>, celebran el presente <strong>OTROSÍ</strong>${motivo ? ` fundamentado en: ${escaparHtml(motivo)}` : ''}, regido por las siguientes cláusulas:</p>
${clausulas.join('\n')}
${clausulaContinuidad}
${clausulaValidez}
<p style="text-align:justify;">Para constancia se firma en <strong>${escaparHtml(ciudadFirma)}</strong>, a los ${fechaEmisionFmt}, con vigencia a partir del <strong>${fechaVigFmt}</strong>.</p>
`);
}

export interface ResultadoAplicacionOtrosi {
  empleadoActualizado: Empleado;
  otrosiActualizado: OtrosiContrato;
  cambiosAplicados: string[];
}

/**
 * Aplica de forma estrictamente idempotente los cambios estructurados de un Otrosí
 * al expediente del colaborador. SOLO se ejecuta cuando el Otrosí está completamente firmado.
 */
export function aplicarOtrosiAlExpediente(
  empleado: Empleado,
  otrosi: OtrosiContrato,
  usuarioResponsable: string = 'Dirección de Gestión Humana'
): ResultadoAplicacionOtrosi {
  if (otrosi.aplicadoAlExpediente) {
    return {
      empleadoActualizado: empleado,
      otrosiActualizado: otrosi,
      cambiosAplicados: []
    };
  }

  const fechaIso = new Date().toISOString();
  const cambios = otrosi.cambios || {};
  const cambiosAplicados: string[] = [];

  let nuevoSalario = empleado.compensacion?.salarioBasico ?? empleado.salarioBase ?? 0;
  let nuevoTipoSalario = empleado.compensacion?.tipoSalario || 'Ordinario';
  let nuevoAuxilio = empleado.compensacion?.auxilioTransporte ?? false;
  let historialVigencias: VigenciaSalarialEmpleado[] = [...(empleado.compensacion?.historialVigencias || [])];

  if (otrosi.tiposModificacion.includes('salario') && cambios.nuevoSalario && cambios.nuevoSalario > 0) {
    const salarioAnterior = nuevoSalario;
    nuevoSalario = cambios.nuevoSalario;
    if (cambios.nuevoTipoSalario) nuevoTipoSalario = cambios.nuevoTipoSalario;
    if (typeof cambios.nuevoAplicaAuxilioTransporte === 'boolean') {
      nuevoAuxilio = cambios.nuevoAplicaAuxilioTransporte;
    }
    historialVigencias = [
      {
        id: `vig-${otrosi.id}`,
        salarioAnterior,
        nuevoSalario,
        tipoSalario: nuevoTipoSalario,
        fechaVigencia: otrosi.fechaVigencia || fechaIso.slice(0, 10),
        fechaRegistro: fechaIso,
        motivoCambio: `Otrosí ${otrosi.codigoOtrosi}: ${otrosi.motivo || 'Modificación salarial pactada'}`,
        usuarioRegistro: usuarioResponsable,
        aplicaAuxilioTransporte: nuevoAuxilio
      },
      ...historialVigencias
    ];
    cambiosAplicados.push(`Salario: ${formatearMonedaCOP(salarioAnterior)} → ${formatearMonedaCOP(nuevoSalario)}`);
  }

  let nuevoCargoId = empleado.cargoId;
  let nuevoCargoNombre = empleado.laboral?.cargoNombre;
  let nuevaAreaId = empleado.areaId || empleado.laboral?.areaId || '';
  let nuevaAreaNombre = empleado.laboral?.areaNombre;
  const historialCargos = [...(empleado.historialCargos || [])];

  if (otrosi.tiposModificacion.includes('cargo') && (cambios.nuevoCargoId || cambios.nuevoCargoNombre)) {
    const cargoAnt = nuevoCargoNombre || otrosi.snapshotDatos.empleadoCargoActual;
    if (cambios.nuevoCargoId) nuevoCargoId = cambios.nuevoCargoId;
    if (cambios.nuevoCargoNombre) nuevoCargoNombre = cambios.nuevoCargoNombre;
    if (cambios.nuevaAreaId) nuevaAreaId = cambios.nuevaAreaId;
    if (cambios.nuevaAreaNombre) nuevaAreaNombre = cambios.nuevaAreaNombre;
    historialCargos.unshift({
      id: `hc-${otrosi.id}`,
      cargoId: nuevoCargoId,
      cargoNombre: nuevoCargoNombre || cargoAnt,
      areaNombre: nuevaAreaNombre || otrosi.snapshotDatos.empleadoAreaActual,
      fechaInicio: otrosi.fechaVigencia || fechaIso.slice(0, 10),
      motivoCambio: `Otrosí ${otrosi.codigoOtrosi}: ${otrosi.motivo || 'Modificación de cargo pactada'}`,
      usuarioRegistro: usuarioResponsable
    });
    cambiosAplicados.push(`Cargo: ${cargoAnt} → ${nuevoCargoNombre || cargoAnt}`);
  }

  const nuevaJornada =
    otrosi.tiposModificacion.includes('jornada') && cambios.nuevaJornada
      ? cambios.nuevaJornada
      : empleado.laboral?.jornadaLaboral || 'Tiempo completo (42 hrs semanales - Ley 2101)';
  if (otrosi.tiposModificacion.includes('jornada') && cambios.nuevaJornada) {
    cambiosAplicados.push(`Jornada: ${cambios.nuevaJornada}`);
  }

  const nuevaModalidad = (
    otrosi.tiposModificacion.includes('modalidad') && cambios.nuevaModalidad
      ? cambios.nuevaModalidad
      : empleado.laboral?.modalidadTrabajo || 'Presencial'
  ) as 'Presencial' | 'Híbrida' | 'Trabajo remoto' | 'Teletrabajo';
  if (otrosi.tiposModificacion.includes('modalidad') && cambios.nuevaModalidad) {
    cambiosAplicados.push(`Modalidad: ${cambios.nuevaModalidad}`);
  }

  const nuevoLugar =
    otrosi.tiposModificacion.includes('lugar_trabajo') && cambios.nuevoLugarTrabajo
      ? cambios.nuevoLugarTrabajo
      : empleado.laboral?.lugarTrabajo || '';
  if (otrosi.tiposModificacion.includes('lugar_trabajo') && cambios.nuevoLugarTrabajo) {
    cambiosAplicados.push(`Lugar: ${cambios.nuevoLugarTrabajo}`);
  }

  const nuevoTipoContrato =
    otrosi.tiposModificacion.includes('tipo_contrato') && cambios.nuevoTipoContrato
      ? cambios.nuevoTipoContrato
      : empleado.laboral?.tipoContrato || empleado.contrato?.tipo || '';
  if (otrosi.tiposModificacion.includes('tipo_contrato') && cambios.nuevoTipoContrato) {
    cambiosAplicados.push(`Tipo contrato: ${cambios.nuevoTipoContrato}`);
  }

  const nuevaFechaFin =
    otrosi.tiposModificacion.includes('prorroga') && cambios.nuevaFechaFin
      ? cambios.nuevaFechaFin
      : empleado.laboral?.fechaTerminacionContrato || empleado.contrato?.fin || undefined;
  if (otrosi.tiposModificacion.includes('prorroga') && cambios.nuevaFechaFin) {
    cambiosAplicados.push(`Fecha fin: ${cambios.nuevaFechaFin}`);
  }

  const nuevoDocOtrosi: DocumentoExpedienteEmpleado = {
    id: `doc-otrosi-${otrosi.id}`,
    tipoDocumento: 'Otrosí',
    nombreArchivo: `${otrosi.codigoOtrosi}_${empleado.documento}.pdf`,
    fechaCarga: fechaIso.slice(0, 10),
    fechaExpedicion: otrosi.fechaEmision || fechaIso.slice(0, 10),
    usuarioCarga: 'Firma Digital Ley 527/1999',
    urlArchivo: '#',
    observaciones: `Otrosí firmado bilateralmente (${otrosi.tiposModificacion.map(t => ETIQUETAS_TIPO_MODIFICACION[t]).join(', ')}). SHA-256: ${(otrosi.hashSha256 || '').slice(0, 16)}...`,
    estado: 'Vigente',
    modalidadContrato: 'digital'
  };

  const eventoHistorial: EventoHistorialLaboral = {
    id: `hist-otrosi-${otrosi.id}`,
    fechaHora: fechaIso,
    usuario: usuarioResponsable,
    accion: otrosi.tiposModificacion.includes('salario')
      ? 'CAMBIO_SALARIO'
      : otrosi.tiposModificacion.includes('cargo')
      ? 'CAMBIO_CARGO'
      : otrosi.tiposModificacion.includes('modalidad')
      ? 'CAMBIO_MODALIDAD'
      : 'CAMBIO_CONTRATO',
    titulo: `Otrosí Firmado (${otrosi.codigoOtrosi})`,
    motivo: otrosi.motivo || 'Modificación contractual bilateral',
    valorNuevo: cambiosAplicados.length > 0 ? cambiosAplicados.join(' · ') : 'Cláusula especial adicionada'
  };

  const docsActuales = Array.isArray(empleado.documentos) ? empleado.documentos : [];
  const sinDuplicadoDoc = docsActuales.filter(d => d.id !== nuevoDocOtrosi.id);

  const histActual = Array.isArray(empleado.historialLaboral) ? empleado.historialLaboral : [];
  const sinDuplicadoHist = histActual.filter(h => h.id !== eventoHistorial.id);

  const empleadoActualizado: Empleado = {
    ...empleado,
    cargoId: nuevoCargoId,
    areaId: nuevaAreaId || empleado.areaId,
    salarioBase: nuevoSalario,
    contrato: {
      ...empleado.contrato,
      tipo: nuevoTipoContrato || empleado.contrato?.tipo || 'Término indefinido',
      fin: nuevaFechaFin || '',
      salario: String(nuevoSalario)
    },
    laboral: {
      ...(empleado.laboral || {
        codigoInterno: empleado.documento,
        fechaIngreso: empleado.contrato?.inicio || fechaIso.slice(0, 10),
        fechaInicioLaboral: empleado.contrato?.inicio || fechaIso.slice(0, 10),
        areaId: nuevaAreaId,
        cargoId: nuevoCargoId,
        tipoContrato: nuevoTipoContrato,
        fechaInicioContrato: empleado.contrato?.inicio || fechaIso.slice(0, 10),
        jornadaLaboral: nuevaJornada,
        modalidadTrabajo: nuevaModalidad,
        lugarTrabajo: nuevoLugar,
        estado: 'Activo'
      }),
      cargoId: nuevoCargoId,
      cargoNombre: nuevoCargoNombre,
      areaId: nuevaAreaId || empleado.laboral?.areaId || '',
      areaNombre: nuevaAreaNombre,
      tipoContrato: nuevoTipoContrato,
      fechaTerminacionContrato: nuevaFechaFin,
      jornadaLaboral: nuevaJornada,
      modalidadTrabajo: nuevaModalidad,
      lugarTrabajo: nuevoLugar
    },
    compensacion: {
      ...(empleado.compensacion || {
        periodicidadPago: 'Quincenal',
        formaPago: 'Transferencia bancaria',
        banco: '',
        tipoCuenta: 'Ahorros',
        numeroCuenta: ''
      }),
      salarioBasico: nuevoSalario,
      tipoSalario: nuevoTipoSalario,
      auxilioTransporte: nuevoAuxilio,
      historialVigencias
    },
    historialCargos,
    documentos: [nuevoDocOtrosi, ...sinDuplicadoDoc],
    historialLaboral: [eventoHistorial, ...sinDuplicadoHist],
    vinculacion: empleado.vinculacion?.contratoDigital
      ? {
          ...empleado.vinculacion,
          contratoDigital: {
            ...empleado.vinculacion.contratoDigital,
            cargoId: nuevoCargoId,
            cargoNombre: nuevoCargoNombre || empleado.vinculacion.contratoDigital.cargoNombre,
            areaId: nuevaAreaId || empleado.vinculacion.contratoDigital.areaId,
            areaNombre: nuevaAreaNombre || empleado.vinculacion.contratoDigital.areaNombre,
            salarioBasico: nuevoSalario,
            tipoSalario: nuevoTipoSalario,
            aplicaAuxilioTransporte: nuevoAuxilio,
            tipoContrato: nuevoTipoContrato || empleado.vinculacion.contratoDigital.tipoContrato,
            fechaFin: nuevaFechaFin,
            jornadaLaboral: nuevaJornada,
            modalidadTrabajo: nuevaModalidad,
            lugarTrabajo: nuevoLugar
          }
        }
      : empleado.vinculacion
  };

  const otrosiActualizado: OtrosiContrato = {
    ...otrosi,
    aplicadoAlExpediente: true,
    fechaAplicacionExpediente: fechaIso,
    updatedAt: fechaIso
  };

  return {
    empleadoActualizado,
    otrosiActualizado,
    cambiosAplicados
  };
}
