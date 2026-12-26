import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  construirDatosPdfFichaEmpleado,
  generarPdfFichaEmpleadoVectorial
} from '../src/utils/fichaEmpleadoPdfGenerator';
import {
  AreaOrganizacion,
  Cargo,
  CentroTrabajo,
  ConfiguracionEmpresa,
  Empleado,
  ProcesoOrganizacion
} from '../src/types';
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

const CARGOS_MOCK: Cargo[] = [
  { id: 'c_ing', nombre: 'Ingeniero de Proyectos' } as Cargo
];

const AREAS_MOCK: AreaOrganizacion[] = [
  { id: 'ar_ops', nombre: 'Operaciones y Proyectos' } as AreaOrganizacion
];

const PROCESOS_MOCK: ProcesoOrganizacion[] = [
  { id: 'pr_ing', nombre: 'Ejecución de Obras' } as ProcesoOrganizacion
];

const CENTROS_MOCK: CentroTrabajo[] = [
  {
    id: 'ct_ctg',
    nombre: 'Sede Principal Cartagena',
    claseRiesgoARL: 'III',
    departamento: 'Bolívar',
    ciudad: 'Cartagena',
    direccion: 'Villa Rubia Mz F Lote 4'
  }
];

const JEFE_MOCK: Empleado = {
  id: 'emp_jefe',
  nombre: 'Andrés Herrera',
  documento: '73100200',
  email: 'andres@bgroup.com.co',
  telefono: '3001112233',
  cargoId: 'c_dir',
  formacion: 'Ingeniero Civil',
  experiencia: '10 años',
  contrato: { tipo: 'Indefinido', inicio: '2020-01-01', fin: '', salario: '$6.000.000' },
  familia: [],
  activo: true
};

const EMPLEADO_COMPLETO: Empleado = {
  id: 'emp_1',
  codigo: '1047444555',
  nombre: 'Laura Sofía Mendoza Ruiz',
  documento: '1047444555',
  tipoDocumento: 'CC',
  email: 'laura.mendoza@bgroup.com.co',
  telefono: '3105556677',
  cargoId: 'c_ing',
  areaId: 'ar_ops',
  formacion: 'Ingeniera Electrónica',
  experiencia: '4 años en telecomunicaciones',
  salarioBase: 3800000,
  contrato: { tipo: 'Término fijo', inicio: '2025-03-01', fin: '2027-02-28', salario: '$3.800.000' },
  familia: [
    { nombre: 'Mateo Mendoza', parentesco: 'Hijo', nacimiento: '2021-05-10' }
  ],
  activo: true,
  estadoLaboral: 'Activo',
  persona: {
    tipoDocumento: 'CC',
    numeroDocumento: '1047444555',
    primerNombre: 'Laura',
    segundoNombre: 'Sofía',
    primerApellido: 'Mendoza',
    segundoApellido: 'Ruiz',
    fechaNacimiento: '1995-04-12',
    lugarNacimiento: 'Cartagena',
    nacionalidad: 'Colombiana',
    genero: 'Femenino',
    estadoCivil: 'Casado(a)',
    grupoSanguineo: 'O+'
  },
  contacto: {
    direccion: 'Calle 30 # 18-45',
    barrio: 'Manga',
    departamento: 'Bolívar',
    ciudad: 'Cartagena de Indias',
    celular: '3105556677',
    correoPersonal: 'laura@correo.com',
    correoCorporativo: 'laura.mendoza@bgroup.com.co',
    contactoEmergenciaNombre: 'Carlos Mendoza',
    contactoEmergenciaParentesco: 'Padre',
    contactoEmergenciaTelefono: '3112223344'
  },
  laboral: {
    codigoInterno: '1047444555',
    fechaIngreso: '2025-03-01',
    fechaInicioLaboral: '2025-03-01',
    areaId: 'ar_ops',
    cargoId: 'c_ing',
    jefeInmediatoId: 'emp_jefe',
    centroCostos: 'CC-2025-01',
    tipoContrato: 'Término fijo',
    fechaInicioContrato: '2025-03-01',
    fechaTerminacionContrato: '2027-02-28',
    jornadaLaboral: 'Tiempo completo',
    modalidadTrabajo: 'Híbrida',
    lugarTrabajo: 'Cartagena',
    nivelJerarquico: 'Profesional',
    estado: 'Activo'
  },
  compensacion: {
    salarioBasico: 3800000,
    tipoSalario: 'Ordinario',
    periodicidadPago: 'Quincenal',
    auxilioTransporte: false,
    bonificaciones: 250000,
    formaPago: 'Transferencia bancaria',
    banco: 'Bancolombia',
    tipoCuenta: 'Ahorros',
    numeroCuenta: '12345678901',
    historialVigencias: [
      {
        id: 'vig_1',
        salarioAnterior: 3500000,
        nuevoSalario: 3800000,
        tipoSalario: 'Ordinario',
        fechaVigencia: '2026-01-01',
        fechaRegistro: '2026-01-01',
        motivoCambio: 'Ajuste salarial anual',
        aplicaAuxilioTransporte: false
      }
    ]
  },
  seguridadSocial: {
    eps: 'SURA EPS',
    fondoPensiones: 'Porvenir',
    fondoCesantias: 'Porvenir Cesantías',
    arl: 'Positiva',
    nivelRiesgoArl: 'III (2.436%)',
    cajaCompensacion: 'Comfenalco',
    fechaAfiliacion: '2025-03-01',
    estadoAfiliacion: 'Activa'
  },
  saldoInicial: {
    id: 'saldo-1047444555',
    documento: '1047444555',
    nombreCompleto: 'Laura Sofía Mendoza Ruiz',
    fechaCorteSaldos: '2025-12-31',
    vacacionesDiasPendientes: 12,
    vacacionesValorAcumuladoCOP: 1520000,
    cesantiasSaldoAcumuladoCOP: 3166667,
    interesesCesantiasAcumuladoCOP: 380000,
    primaServiciosBaseSemestreCOP: 3800000,
    diasTrabajadosSemestrePrima: 180,
    primaServiciosValorAcumuladoCOP: 1900000,
    ingresosLaboralesAcumuladosAnoCOP: 38000000,
    saludAportesAcumuladosAnoCOP: 1520000,
    pensionAportesAcumuladosAnoCOP: 1520000,
    fspAportesAcumuladosAnoCOP: 0,
    retencionFuenteAcumuladaAnoCOP: 0,
    cesantiasPagadasAnoCOP: 0,
    prestamoEmpresaSaldoCOP: 0,
    prestamoEmpresaCuotaMensualCOP: 0,
    libranzaSaldoCOP: 0,
    libranzaCuotaMensualCOP: 0,
    embargoJudicialSaldoCOP: 0,
    otrasDeduccionesFijasMensualCOP: 0,
    fechaRegistro: '2026-01-05'
  },
  estudios: [
    {
      id: 'est_1',
      nivelEducativo: 'Profesional',
      programa: 'Ingeniería Electrónica',
      tituloObtenido: 'Ingeniera Electrónica',
      institucion: 'Universidad de Cartagena',
      fechaInicio: '2014-01-20',
      fechaFin: '2019-11-30',
      estado: 'Graduado'
    }
  ],
  experiencias: [
    {
      id: 'exp_1',
      empresa: 'Redes del Caribe S.A.S.',
      cargo: 'Ingeniera Junior',
      fechaIngreso: '2020-02-01',
      fechaRetiro: '2024-12-31',
      funcionesPrincipales: 'Diseño y supervisión de proyectos de fibra óptica.'
    }
  ],
  dotacion: {
    camisa: 'M',
    pantalon: '30',
    calzado: '38'
  },
  sst: {
    conceptoAptitudVigente: 'Apto',
    restriccionesActivas: 'Ninguna',
    examenesOcupacionales: [
      {
        id: 'ex_1',
        fecha: '2025-02-25',
        tipoExamen: 'Ingreso',
        entidadIps: 'IPS Salud Laboral',
        conceptoAptitud: 'Apto',
        fechaProximoExamen: '2026-02-25',
        confidencialMedico: true
      }
    ]
  },
  documentos: [
    {
      id: 'doc_1',
      tipoDocumento: 'Contrato Laboral',
      nombreArchivo: 'Contrato_Escaneado_Firmado.pdf',
      fechaCarga: '2025-03-01',
      urlArchivo: 'https://drive.google.com/file/d/abc123/view',
      estado: 'Vigente',
      modalidadContrato: 'escaneado'
    },
    {
      id: 'doc_2',
      tipoDocumento: 'Afiliación EPS',
      nombreArchivo: 'soporte_ss.pdf',
      fechaCarga: '2025-03-02',
      urlArchivo: '#',
      estado: 'Vigente'
    }
  ],
  historialLaboral: [
    {
      id: 'ev_1',
      fechaHora: '2025-03-01T08:00:00.000Z',
      usuario: 'Admin GH',
      accion: 'CREACION',
      titulo: 'Creación del Expediente',
      motivo: 'Ingreso inicial a la compañía'
    }
  ],
  vinculacion: {
    etapaActual: 'vinculado_activo',
    fechaRegistroCandidato: '2025-02-20',
    notificaciones: [],
    contratoDigital: {
      id: 'cd_1',
      codigoContrato: 'CL-2025-001',
      tipoContrato: 'Término fijo',
      cargoNombre: 'Ingeniero de Proyectos',
      areaNombre: 'Operaciones y Proyectos',
      procesoId: 'pr_ing',
      centroTrabajoId: 'ct_ctg',
      salarioBasico: 3800000,
      tipoSalario: 'Ordinario',
      aplicaAuxilioTransporte: false,
      fechaInicio: '2025-03-01',
      periodoPruebaDias: 60,
      jornadaLaboral: 'Tiempo completo',
      modalidadTrabajo: 'Híbrida',
      lugarTrabajo: 'Cartagena',
      estado: 'Formalizado'
    }
  }
};

describe('Ficha de Empleado Imprimible (PDF Vectorial)', () => {
  beforeEach(() => {
    saveMock.mockClear();
  });

  it('construye datos completos resolviendo cargo, área, proceso, centro de trabajo y jefe inmediato', () => {
    const datos = construirDatosPdfFichaEmpleado(EMPLEADO_COMPLETO, EMPRESA_MOCK, {
      cargos: CARGOS_MOCK,
      areas: AREAS_MOCK,
      procesos: PROCESOS_MOCK,
      centrosTrabajo: CENTROS_MOCK,
      empleados: [JEFE_MOCK, EMPLEADO_COMPLETO]
    });

    expect(datos.codigoFicha).toBe('FE-1047444555');
    expect(datos.cargoNombre).toBe('Ingeniero de Proyectos');
    expect(datos.areaNombre).toBe('Operaciones y Proyectos');
    expect(datos.procesoNombre).toBe('Ejecución de Obras');
    expect(datos.centroTrabajoNombre).toBe('Sede Principal Cartagena');
    expect(datos.jefeInmediatoNombre).toBe('Andrés Herrera');
    expect(datos.salarioBasico).toBe(3800000);
    expect(datos.familia).toHaveLength(1);
    expect(datos.estudios).toHaveLength(1);
    expect(datos.experiencias).toHaveLength(1);
    expect(datos.documentos).toHaveLength(2);
    expect(datos.incluirSSTConfidencial).toBe(true);
    expect(datos.incluirCompensacion).toBe(true);
  });

  it('genera y guarda el PDF imprimible completo de múltiples páginas con QR y firmas', async () => {
    const datos = construirDatosPdfFichaEmpleado(EMPLEADO_COMPLETO, EMPRESA_MOCK, {
      cargos: CARGOS_MOCK,
      areas: AREAS_MOCK,
      procesos: PROCESOS_MOCK,
      centrosTrabajo: CENTROS_MOCK,
      empleados: [JEFE_MOCK, EMPLEADO_COMPLETO]
    });

    const ok = await generarPdfFichaEmpleadoVectorial(datos);
    expect(ok).toBe(true);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveMock).toHaveBeenCalledWith('Ficha_Empleado_1047444555.pdf');
  });

  it('respeta las banderas de confidencialidad médica y salarial al generar el PDF', async () => {
    const datos = construirDatosPdfFichaEmpleado(EMPLEADO_COMPLETO, EMPRESA_MOCK, {
      incluirSSTConfidencial: false,
      incluirCompensacion: false
    });

    expect(datos.incluirSSTConfidencial).toBe(false);
    expect(datos.incluirCompensacion).toBe(false);

    const ok = await generarPdfFichaEmpleadoVectorial(datos, 'Ficha_Restringida.pdf');
    expect(ok).toBe(true);
    expect(saveMock).toHaveBeenCalledWith('Ficha_Restringida.pdf');
  });
});
