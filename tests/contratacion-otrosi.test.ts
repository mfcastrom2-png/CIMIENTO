import { describe, expect, it } from 'vitest';
import {
  aplicarOtrosiAlExpediente,
  construirSnapshotDatosOtrosi,
  evaluarAlertasLegalesContrato,
  evaluarAlertasLegalesOtrosi,
  generarBorradorOtrosiHtml,
  generarCodigoOtrosi,
  obtenerPlantillasBasePorDefecto,
  obtenerSiguienteConsecutivoOtrosi,
  renderizarPlantillaConDatos
} from '../src/utils/contratacionUtils';
import { Empleado, OtrosiContrato } from '../src/types';

const empleadoBase: Empleado = {
  id: 'emp-test-1',
  nombre: 'CARLOS MÉNDEZ',
  documento: '1020304050',
  tipoDocumento: 'C.C.',
  email: 'carlos@bgroup.com.co',
  telefono: '3001234567',
  cargoId: 'cargo-1',
  areaId: 'area-1',
  formacion: 'Ingeniero',
  experiencia: '5 años',
  salarioBase: 2500000,
  contrato: {
    tipo: 'Término fijo inferior a un año',
    inicio: '2026-01-15',
    fin: '2026-07-14',
    salario: '2500000'
  },
  laboral: {
    codigoInterno: '1020304050',
    fechaIngreso: '2026-01-15',
    fechaInicioLaboral: '2026-01-15',
    areaId: 'area-1',
    areaNombre: 'Operaciones',
    cargoId: 'cargo-1',
    cargoNombre: 'Analista Técnico',
    tipoContrato: 'Término fijo inferior a un año',
    fechaInicioContrato: '2026-01-15',
    fechaTerminacionContrato: '2026-07-14',
    jornadaLaboral: 'Tiempo completo (42 hrs semanales - Ley 2101)',
    modalidadTrabajo: 'Presencial',
    lugarTrabajo: 'Bogotá D.C.',
    estado: 'Activo'
  },
  compensacion: {
    salarioBasico: 2500000,
    tipoSalario: 'Ordinario',
    periodicidadPago: 'Quincenal',
    auxilioTransporte: true,
    formaPago: 'Transferencia bancaria',
    banco: 'Bancolombia',
    tipoCuenta: 'Ahorros',
    numeroCuenta: '123456789',
    historialVigencias: []
  },
  familia: [],
  activo: true,
  documentos: [],
  historialLaboral: []
};

describe('Módulo de Contratación y Otrosí', () => {
  it('genera plantillas base para los tres tipos de contrato (fijo, indefinido, obra_labor)', () => {
    const plantillas = obtenerPlantillasBasePorDefecto();
    expect(plantillas.fijo.tipo).toBe('fijo');
    expect(plantillas.indefinido.tipo).toBe('indefinido');
    expect(plantillas.obra_labor.tipo).toBe('obra_labor');
    expect(plantillas.fijo.contenidoHtml).toContain('{{empleado_nombre}}');
    expect(plantillas.fijo.contenidoHtml).toContain('Ley 2466 de 2025');
    expect(plantillas.indefinido.contenidoHtml).toContain('término indefinido');
    expect(plantillas.obra_labor.contenidoHtml).toContain('obra o labor');
  });

  it('reemplaza variables dinámicas y sanitiza contenido potencialmente peligroso', () => {
    const html = '<p>Trabajador: {{empleado_nombre}}</p><script>alert(1)</script><p onclick="evil()">Cargo: {{cargo_nombre}}</p>';
    const resultado = renderizarPlantillaConDatos(html, {
      empleado_nombre: 'CARLOS <MÉNDEZ>',
      cargo_nombre: 'Ingeniero Líder'
    });
    expect(resultado).toContain('CARLOS &lt;MÉNDEZ&gt;');
    expect(resultado).toContain('Ingeniero Líder');
    expect(resultado).not.toContain('<script');
    expect(resultado).not.toContain('onclick=');
  });

  it('detecta alertas legales preventivas bajo CST y Ley 2466 de 2025', () => {
    const alertasContrato = evaluarAlertasLegalesContrato({
      tipoContrato: 'Término fijo',
      salarioBasico: 1000000,
      duracionMeses: 60,
      periodoPruebaDias: 70
    });
    expect(alertasContrato.some(a => a.norma.includes('Art. 145 CST'))).toBe(true);
    expect(alertasContrato.some(a => a.norma.includes('Ley 2466 de 2025'))).toBe(true);
    expect(alertasContrato.some(a => a.norma.includes('Art. 78 CST'))).toBe(true);
  });

  it('alerta por posible desmejora salarial y prórroga mayor a 4 años en Otrosí', () => {
    const snap = construirSnapshotDatosOtrosi(empleadoBase);
    const alertas = evaluarAlertasLegalesOtrosi({
      snapshot: snap,
      tiposModificacion: ['salario', 'prorroga'],
      cambios: {
        nuevoSalario: 2000000,
        nuevaFechaFin: '2031-01-15'
      }
    });
    expect(alertas.some(a => a.titulo.toLowerCase().includes('desmejora'))).toBe(true);
    expect(alertas.some(a => a.titulo.toLowerCase().includes('4 años'))).toBe(true);
  });

  it('calcula consecutivos oficiales de Otrosí y genera borrador con datos precargados', () => {
    const existentes: Partial<OtrosiContrato>[] = [
      { codigoOtrosi: 'OTS-BGROUP-2026-0001', numeroOtrosi: 1 },
      { codigoOtrosi: 'OTS-BGROUP-2026-0003', numeroOtrosi: 3 }
    ];
    const sig = obtenerSiguienteConsecutivoOtrosi(existentes as OtrosiContrato[]);
    expect(sig).toBe(4);
    const codigo = generarCodigoOtrosi(sig, 2026);
    expect(codigo).toBe('OTS-BGROUP-2026-0004');

    const snap = construirSnapshotDatosOtrosi(empleadoBase);
    const html = generarBorradorOtrosiHtml({
      codigoOtrosi: codigo,
      snapshot: snap,
      tiposModificacion: ['salario', 'cargo'],
      cambios: { nuevoSalario: 3100000, nuevoCargoNombre: 'Coordinador Técnico', nuevaAreaNombre: 'Proyectos' },
      fechaVigencia: '2026-04-01',
      ciudadFirma: 'Bogotá D.C.',
      motivo: 'Ascenso'
    });
    expect(html).toContain('CARLOS MÉNDEZ');
    expect(html).toContain('Coordinador Técnico');
    expect(html).toContain('3.100.000');
    expect(html).toContain('OTS-BGROUP-2026-0004');
  });

  it('actualiza automáticamente el expediente al aplicar un Otrosí firmado y es estrictamente idempotente', () => {
    const snap = construirSnapshotDatosOtrosi(empleadoBase);
    const otrosiFirmado: OtrosiContrato = {
      id: 'ots-100',
      codigoOtrosi: 'OTS-BGROUP-2026-0001',
      numeroOtrosi: 1,
      empleadoId: empleadoBase.id,
      empleadoNombre: empleadoBase.nombre,
      empleadoDocumento: empleadoBase.documento,
      codigoContratoBase: snap.codigoContratoBase,
      fechaEmision: '2026-03-20',
      fechaVigencia: '2026-04-01',
      ciudadFirma: 'Bogotá D.C.',
      tiposModificacion: ['salario', 'cargo', 'modalidad'],
      motivo: 'Promoción y trabajo híbrido',
      cambios: {
        nuevoSalario: 3200000,
        nuevoCargoId: 'cargo-2',
        nuevoCargoNombre: 'Líder Técnico',
        nuevaAreaId: 'area-2',
        nuevaAreaNombre: 'Ingeniería',
        nuevaModalidad: 'Híbrida'
      },
      snapshotDatos: snap,
      contenidoHtml: '<p>Otrosí firmado</p>',
      estado: 'Firmado',
      hashSha256: 'abc123def456',
      aplicadoAlExpediente: false,
      createdAt: '2026-03-20T10:00:00.000Z',
      updatedAt: '2026-03-20T12:00:00.000Z'
    };

    const res1 = aplicarOtrosiAlExpediente(empleadoBase, otrosiFirmado, 'Admin GH');
    expect(res1.empleadoActualizado.salarioBase).toBe(3200000);
    expect(res1.empleadoActualizado.compensacion?.salarioBasico).toBe(3200000);
    expect(res1.empleadoActualizado.cargoId).toBe('cargo-2');
    expect(res1.empleadoActualizado.laboral?.cargoNombre).toBe('Líder Técnico');
    expect(res1.empleadoActualizado.laboral?.modalidadTrabajo).toBe('Híbrida');
    expect(res1.empleadoActualizado.compensacion?.historialVigencias.length).toBe(1);
    expect(res1.empleadoActualizado.historialCargos?.length).toBe(1);
    expect(res1.empleadoActualizado.documentos?.some(d => d.tipoDocumento === 'Otrosí')).toBe(true);
    expect(res1.otrosiActualizado.aplicadoAlExpediente).toBe(true);

    // Segunda ejecución no debe duplicar registros
    const res2 = aplicarOtrosiAlExpediente(res1.empleadoActualizado, res1.otrosiActualizado, 'Admin GH');
    expect(res2.cambiosAplicados).toEqual([]);
    expect(res2.empleadoActualizado.compensacion?.historialVigencias.length).toBe(1);
    expect(res2.empleadoActualizado.documentos?.length).toBe(1);
  });
});
