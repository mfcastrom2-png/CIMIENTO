import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  construirCodigoCertificado,
  estaEmpleadoAsignado,
  generarSiguienteCodigo,
  limpiarValorFirestore,
  normalizarDocumento,
  obtenerAniosDisponibles,
  participanteCompletoCapacitacion,
  requiereExamenCapacitacion,
  resolverEmpleadoActual,
  sincronizarParticipantesAsignados
} from '../src/utils/capacitacionesUtils';
import { Capacitacion, Cargo, Empleado, UsuarioSistema } from '../src/types';

const cargosBase: Cargo[] = [
  { id: 'cargo-ing', nombre: 'Ingeniero de Campo', nivel: 'Profesional', salarioBase: 4000000, reportaA: null, ficha: {} } as unknown as Cargo,
  { id: 'cargo-adm', nombre: 'Analista Administrativo', nivel: 'Asistencial', salarioBase: 2500000, reportaA: null, ficha: {} } as unknown as Cargo
];

const crearEmpleado = (overrides: Partial<Empleado> = {}): Empleado => ({
  id: 'emp-1',
  nombre: 'Carlos Pérez',
  documento: '1.020.304.050',
  email: 'carlos@empresa.co',
  telefono: '3001234567',
  cargoId: 'cargo-ing',
  formacion: 'Ingeniería',
  experiencia: '3 años',
  contrato: { tipo: 'Término Indefinido', inicio: '2024-01-10', fin: '', salario: '4000000' },
  familia: [],
  activo: true,
  estadoLaboral: 'activo',
  ...overrides
});

const crearCap = (overrides: Partial<Capacitacion> = {}): Capacitacion => ({
  id: 'cap-1',
  codigo: 'CAP-001',
  titulo: 'Seguridad Vial',
  objetivo: 'Prevenir accidentes de tránsito',
  tipo: 'SST (Seguridad y Salud en el Trabajo)',
  facilitador: 'Ana Gómez',
  duracionHoras: 2,
  modalidad: 'Presencial',
  fechaProgramada: '2026-05-15',
  horaInicio: '08:00 AM',
  lugarOEnlace: 'Sala Principal',
  cargosAsignados: ['cargo-ing'],
  estado: 'Programada',
  requiereExamen: true,
  examenConocimiento: {
    id: 'ex-1',
    titulo: 'Examen Seguridad Vial',
    instrucciones: 'Responde todas las preguntas',
    notaMinimaAprobatoria: 80,
    tiempoLimiteMinutos: 15,
    preguntas: [
      {
        id: 'p1',
        enunciado: '¿Cuál es el límite en zona escolar?',
        opciones: ['30 km/h', '60 km/h', '80 km/h', '100 km/h'],
        opcionCorrectaIndice: 0,
        explicacionRespuesta: 'Normativa vial vigente.',
        puntos: 100
      }
    ]
  },
  participantes: [],
  ...overrides
});

describe('Módulo de Capacitaciones — Helpers y Lógica de Asignación', () => {
  it('normaliza documentos quitando prefijos, puntos, espacios y guiones', () => {
    expect(normalizarDocumento('C.C. 1.020.304-050')).toBe('1020304050');
    expect(normalizarDocumento('  cc 98 765 432 ')).toBe('98765432');
    expect(normalizarDocumento('')).toBe('');
  });

  it('resuelve empleadoActual por empleadoId, correo corporativo/personal y documento normalizado', () => {
    const emp1 = crearEmpleado({
      id: 'emp-1',
      documento: '1.020.304.050',
      email: 'uno@empresa.co',
      contacto: { correoCorporativo: 'corp@empresa.co', correoPersonal: 'pers@gmail.com' } as any,
      persona: { numeroDocumento: '1020304050' } as any
    });
    const emp2 = crearEmpleado({ id: 'emp-2', documento: '99.888.777', email: 'dos@empresa.co' });
    const lista = [emp1, emp2];

    const uPorId = { id: 'u1', empleadoId: 'emp-2', email: 'x@y.co', documento: '', rol: 'empleado' } as UsuarioSistema;
    expect(resolverEmpleadoActual({ empleados: lista, currentUser: uPorId, userRole: 'empleado' })?.id).toBe('emp-2');

    const uPorCorp = { id: 'u2', email: 'CORP@empresa.co', documento: '', rol: 'empleado' } as UsuarioSistema;
    expect(resolverEmpleadoActual({ empleados: lista, currentUser: uPorCorp, userRole: 'empleado' })?.id).toBe('emp-1');

    const uPorPers = { id: 'u3', email: 'pers@gmail.com', documento: '', rol: 'empleado' } as UsuarioSistema;
    expect(resolverEmpleadoActual({ empleados: lista, currentUser: uPorPers, userRole: 'empleado' })?.id).toBe('emp-1');

    const uPorDoc = { id: 'u4', email: 'otro@empresa.co', documento: 'C.C. 1020304050', rol: 'empleado' } as UsuarioSistema;
    expect(resolverEmpleadoActual({ empleados: lista, currentUser: uPorDoc, userRole: 'empleado' })?.id).toBe('emp-1');
  });

  it('no cae en empleados[0] cuando una cuenta de empleado no tiene ficha vinculada', () => {
    const emp1 = crearEmpleado({ id: 'emp-1', documento: '111', email: 'uno@empresa.co' });
    const uHuerfano = { id: 'uid-nuevo', email: 'nuevo@empresa.co', documento: '99999999', rol: 'empleado' } as UsuarioSistema;
    const res = resolverEmpleadoActual({
      empleados: [emp1],
      currentUser: uHuerfano,
      currentEmpleadoId: 'uid-nuevo',
      userRole: 'empleado'
    });
    expect(res).toBeNull();
  });

  it('detecta asignación por participantes explícitos, empleadosAsignados, TODOS, cargoId, laboral.cargoId y nombre de cargo', () => {
    const empAdm = crearEmpleado({ id: 'emp-adm', cargoId: 'cargo-adm' });
    const empLaboral = crearEmpleado({
      id: 'emp-lab',
      cargoId: '',
      laboral: { cargoId: 'cargo-ing', cargoNombre: 'Ingeniero de Campo' } as any
    });
    const empPorNombre = crearEmpleado({
      id: 'emp-nom',
      cargoId: 'cargo-desconocido',
      laboral: { cargoNombre: 'ingeniero de campo' } as any
    });

    const cap = crearCap({
      cargosAsignados: ['cargo-ing'],
      empleadosAsignados: ['emp-extra'],
      participantes: [
        { empleadoId: 'emp-adm', cargoId: 'cargo-adm', asistenciaConfirmada: false, evaluacionPresentada: false }
      ]
    });

    expect(estaEmpleadoAsignado(cap, empAdm, cargosBase)).toBe(true); // está en participantes
    expect(estaEmpleadoAsignado(cap, crearEmpleado({ id: 'emp-extra', cargoId: 'otro' }), cargosBase)).toBe(true); // asignación nominal
    expect(estaEmpleadoAsignado(cap, empLaboral, cargosBase)).toBe(true); // laboral.cargoId
    expect(estaEmpleadoAsignado(cap, empPorNombre, cargosBase)).toBe(true); // nombre normalizado
    expect(estaEmpleadoAsignado(crearCap({ cargosAsignados: ['TODOS'] }), empAdm, cargosBase)).toBe(true); // TODOS
    expect(estaEmpleadoAsignado(cap, crearEmpleado({ id: 'emp-otro', cargoId: 'cargo-adm' }), cargosBase)).toBe(false);
  });

  it('sincroniza participantes activos sin borrar historial y excluye retirados/inactivos/pre-selección', () => {
    const empActivo = crearEmpleado({ id: 'emp-1', cargoId: 'cargo-ing', activo: true, estadoLaboral: 'activo' });
    const empNuevo = crearEmpleado({ id: 'emp-2', cargoId: 'cargo-ing', activo: true, estadoLaboral: 'activo' });
    const empRetirado = crearEmpleado({ id: 'emp-3', cargoId: 'cargo-ing', activo: true, estadoLaboral: 'retirado' });
    const empPre = crearEmpleado({ id: 'emp-4', cargoId: 'cargo-ing', activo: true, estadoLaboral: 'Pre-selección' });
    const empInactivo = crearEmpleado({ id: 'emp-5', cargoId: 'cargo-ing', activo: false, estadoLaboral: 'inactivo' });

    const cap = crearCap({
      participantes: [
        {
          empleadoId: 'emp-1',
          cargoId: 'cargo-ing',
          asistenciaConfirmada: true,
          fechaAsistencia: '2026-05-15 08:10',
          evaluacionPresentada: true,
          calificacionObtenida: 100,
          aprobada: true,
          codigoCertificado: 'CERT-CAP-001-1020304050'
        }
      ]
    });

    const { capacitacion, cambio } = sincronizarParticipantesAsignados(
      cap,
      [empActivo, empNuevo, empRetirado, empPre, empInactivo],
      cargosBase
    );

    expect(cambio).toBe(true);
    expect(capacitacion.participantes.map(p => p.empleadoId)).toEqual(['emp-1', 'emp-2']);
    expect(capacitacion.participantes[0].codigoCertificado).toBe('CERT-CAP-001-1020304050');
    expect(capacitacion.participantes[0].asistenciaConfirmada).toBe(true);
    expect(capacitacion.participantes[1].asistenciaConfirmada).toBe(false);
  });

  it('limpiarValorFirestore elimina undefined recursivamente preservando falsy válidos', () => {
    const limpio = limpiarValorFirestore({
      a: 0,
      b: false,
      c: '',
      d: undefined,
      nested: { ok: true, quitar: undefined },
      arr: [{ x: 1, y: undefined }, undefined]
    });

    expect(limpio).toEqual({
      a: 0,
      b: false,
      c: '',
      nested: { ok: true },
      arr: [{ x: 1 }]
    });
    expect('d' in limpio).toBe(false);
  });

  it('maneja capacitaciones solo con asistencia sin exigir examen escrito', () => {
    const capAsistencia = crearCap({
      requiereExamen: false,
      examenConocimiento: {
        id: 'ex-vacio',
        titulo: 'Sin examen',
        instrucciones: '',
        notaMinimaAprobatoria: 80,
        preguntas: []
      }
    });

    expect(requiereExamenCapacitacion(capAsistencia)).toBe(false);
    expect(
      participanteCompletoCapacitacion(capAsistencia, {
        empleadoId: 'emp-1',
        cargoId: 'cargo-ing',
        asistenciaConfirmada: true,
        evaluacionPresentada: false
      })
    ).toBe(true);
    expect(
      participanteCompletoCapacitacion(capAsistencia, {
        empleadoId: 'emp-1',
        cargoId: 'cargo-ing',
        asistenciaConfirmada: false,
        evaluacionPresentada: false
      })
    ).toBe(false);
  });

  it('calcula años disponibles, siguiente código y código de certificado', () => {
    const anios = obtenerAniosDisponibles([
      crearCap({ fechaProgramada: '2025-03-01' }),
      crearCap({ fechaProgramada: '2027-11-20' })
    ]);
    expect(anios).toContain(2025);
    expect(anios).toContain(2027);
    expect(anios).toContain(new Date().getFullYear());

    expect(generarSiguienteCodigo([])).toBe('CAP-001');
    expect(generarSiguienteCodigo([crearCap({ codigo: 'CAP-009' })])).toBe('CAP-010');
    expect(construirCodigoCertificado('CAP-001', 'C.C. 1.020.304')).toBe('CERT-CAP-001-1020304');
  });

  it('cumple contratos de producción en CapacitacionesView, Firebase y firestore.rules', () => {
    const viewPath = path.resolve(process.cwd(), 'src/components/CapacitacionesView.tsx');
    const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
    const firebasePath = path.resolve(process.cwd(), 'src/lib/firebase.ts');

    const view = fs.readFileSync(viewPath, 'utf-8');
    const rules = fs.readFileSync(rulesPath, 'utf-8');
    const fb = fs.readFileSync(firebasePath, 'utf-8');

    expect(view).not.toContain('CAPACITACIONES_INICIALES');
    expect(view).not.toContain("replace('CAP-2026-'");
    expect(view).not.toContain('Auditoría SST 2026');
    expect(view).not.toContain('window.alert');
    expect(view).not.toContain('window.confirm');
    expect(view).not.toContain('window.open');
    expect(view).toContain("rolSistema === 'responsable_sst'");
    expect(view).toContain('actualizarParticipantesCapacitacionFB');
    expect(view).toContain('obtenerCapacitacionesConEstadoFB');
    expect(view).toContain('obtenerTiposCapacitacionFB');

    expect(fb).toContain('export const actualizarParticipantesCapacitacionFB');
    expect(fb).toContain('await updateDoc(docRef, {');
    expect(rules).toContain('match /configuracion_capacitaciones/{docId}');
  });
});
