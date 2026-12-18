import { describe, it, expect, vi } from 'vitest';
import {
  construirDatosPdfFichaLaboral,
  generarPdfFichaLaboralVectorial
} from '../src/utils/fichaLaboralPdfGenerator';
import { ConfiguracionEmpresa, Empleado } from '../src/types';
import { initialEmpresa } from '../src/data/initialData';

const saveMock = vi.fn();

vi.mock('jspdf', async importOriginal => {
  const mod = await importOriginal<any>();
  const RealJsPDF = mod.default;
  function WrappedJsPDF(...args: any[]) {
    const instance = new RealJsPDF(...args);
    instance.save = saveMock;
    return instance;
  }
  WrappedJsPDF.prototype = RealJsPDF.prototype;
  return { ...mod, default: WrappedJsPDF };
});

const EMPRESA_MOCK: ConfiguracionEmpresa = {
  ...initialEmpresa,
  razonSocial: 'B GROUP INGENIERÍA S.A.S.',
  nit: '900995955',
  digitoVerificacion: '2'
};

const CANDIDATO_BASE: Empleado = {
  id: 'emp_cand_1',
  codigo: '1047444555',
  nombre: 'Laura Sofía Mendoza Ruiz',
  documento: '1047444555',
  tipoDocumento: 'CC',
  email: 'laura.mendoza@correo.com',
  telefono: '3105556677',
  cargoId: 'c_tec',
  areaId: 'ar_ops',
  formacion: 'Tecnóloga en Redes',
  experiencia: '2 años en telecomunicaciones',
  contrato: { tipo: 'Término fijo', inicio: '2026-11-03', fin: '2027-05-02', salario: '$1.800.000' },
  familia: [],
  activo: false,
  estadoLaboral: 'Pre-selección',
  persona: {
    tipoDocumento: 'CC',
    numeroDocumento: '1047444555',
    primerNombre: 'Laura',
    segundoNombre: 'Sofía',
    primerApellido: 'Mendoza',
    segundoApellido: 'Ruiz',
    fechaNacimiento: '1998-04-12',
    lugarNacimiento: 'Cartagena',
    nacionalidad: 'Colombiana',
    genero: 'Femenino',
    estadoCivil: 'Soltero(a)',
    grupoSanguineo: 'A+'
  },
  contacto: {
    direccion: 'Calle 30 # 18-45',
    barrio: 'Manga',
    departamento: 'Bolívar',
    ciudad: 'Cartagena de Indias',
    celular: '3105556677',
    correoPersonal: 'laura.mendoza@correo.com',
    contactoEmergenciaNombre: 'Carlos Mendoza',
    contactoEmergenciaParentesco: 'Padre',
    contactoEmergenciaTelefono: '3112223344'
  },
  laboral: {
    codigoInterno: '1047444555',
    fechaIngreso: '2026-11-03',
    fechaInicioLaboral: '2026-11-03',
    areaId: 'ar_ops',
    areaNombre: 'Operaciones',
    cargoId: 'c_tec',
    cargoNombre: 'Técnico FTTH',
    tipoContrato: 'Término fijo',
    fechaInicioContrato: '2026-11-03',
    jornadaLaboral: 'Tiempo completo',
    modalidadTrabajo: 'Presencial',
    lugarTrabajo: 'Cartagena',
    estado: 'Pre-selección'
  },
  seguridadSocial: {
    eps: 'SURA EPS',
    fondoPensiones: 'Porvenir',
    fondoCesantias: 'Porvenir Cesantías',
    arl: 'Positiva Compañía de Seguros S.A.',
    cajaCompensacion: 'Comfenalco',
    estadoAfiliacion: 'En trámite'
  },
  dotacion: {
    camisa: 'S',
    pantalon: '30',
    calzado: '37'
  },
  estudios: [
    {
      id: 'est_1',
      nivelEducativo: 'Tecnólogo',
      programa: 'Tecnología en Gestión de Redes de Datos',
      tituloObtenido: 'Tecnóloga en Gestión de Redes de Datos',
      institucion: 'SENA',
      fechaInicio: '2020-02-01',
      fechaFin: '2022-06-30',
      fechaGraduacion: '2022-07-15',
      estado: 'Graduado'
    }
  ],
  experiencias: [
    {
      id: 'exp_1',
      empresa: 'Conectividad Caribe S.A.S.',
      cargo: 'Auxiliar de Redes',
      fechaIngreso: '2023-01-15',
      fechaRetiro: '2025-08-30',
      funcionesPrincipales: 'Instalación de acometidas FTTH y mantenimiento preventivo.'
    }
  ],
  vinculacion: {
    etapaActual: 'hoja_vida_completada',
    fechaRegistroCandidato: '2026-11-01T10:00:00.000Z',
    fechaHojaVidaCompletada: '2026-11-01T15:30:00.000Z',
    notificaciones: []
  }
};

describe('Generador de Ficha Laboral PDF desde formulario de pre-ingreso', () => {
  it('mapea integralmente todos los campos del formulario de preingreso a DatosPdfFichaLaboral', () => {
    const datos = construirDatosPdfFichaLaboral(CANDIDATO_BASE, EMPRESA_MOCK);

    expect(datos.codigoFicha).toBe('FL-1047444555');
    expect(datos.nombreEmpresa).toBe('B GROUP INGENIERÍA S.A.S.');
    expect(datos.nitEmpresa).toBe('NIT 900995955-2');
    expect(datos.nombreCompleto).toBe('Laura Sofía Mendoza Ruiz');
    expect(datos.grupoSanguineo).toBe('A+');
    expect(datos.direccion).toBe('Calle 30 # 18-45');
    expect(datos.contactoEmergenciaNombre).toBe('Carlos Mendoza');
    expect(datos.eps).toBe('SURA EPS');
    expect(datos.fondoPensiones).toBe('Porvenir');
    expect(datos.tallaCamisa).toBe('S');
    expect(datos.tallaPantalon).toBe('30');
    expect(datos.tallaCalzado).toBe('37');
    expect(datos.estudios).toHaveLength(1);
    expect(datos.experiencias).toHaveLength(1);
    expect(datos.autorizaHabeasData).toBe(true);
    expect(datos.declaraVeracidad).toBe(true);
  });

  it('aplica overrides del formulario en vivo antes de guardar el candidato', () => {
    const datos = construirDatosPdfFichaLaboral(CANDIDATO_BASE, EMPRESA_MOCK, {
      grupoSanguineo: 'O-',
      tallaCamisa: 'M',
      eps: 'EPS Sanitas',
      autorizaHabeasData: false,
      declaraVeracidad: false
    });

    expect(datos.grupoSanguineo).toBe('O-');
    expect(datos.tallaCamisa).toBe('M');
    expect(datos.eps).toBe('EPS Sanitas');
    expect(datos.autorizaHabeasData).toBe(false);
    expect(datos.declaraVeracidad).toBe(false);
  });

  it('genera el PDF vectorial de la Ficha Laboral sin errores y dispara descarga con nombre sanitizado', async () => {
    saveMock.mockClear();

    const datos = construirDatosPdfFichaLaboral(CANDIDATO_BASE, EMPRESA_MOCK);
    const ok = await generarPdfFichaLaboralVectorial(datos, 'Ficha_Laboral_Prueba.pdf');

    expect(ok).toBe(true);
    expect(saveMock).toHaveBeenCalledWith('Ficha_Laboral_Prueba.pdf');
  });
});
