import {
  Capacitacion,
  Cargo,
  Empleado,
  RegistroParticipanteCapacitacion,
  Role,
  UsuarioSistema
} from '../types';

export const TIPOS_CAPACITACION_DEFAULT: string[] = [
  'SST (Seguridad y Salud en el Trabajo)',
  'Técnica y Operativa',
  'Normativa y Cumplimiento Legal',
  'Habilidades Blandas y Liderazgo',
  'Gestión Operativa y Calidad',
  'Medio Ambiente y Sostenibilidad'
];

export const normalizarTexto = (valor?: string | null): string => {
  if (!valor) return '';
  return valor
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
};

export const normalizarDocumento = (doc?: string | null): string => {
  if (!doc) return '';
  return doc
    .toString()
    .trim()
    .toUpperCase()
    .replace(/^(CC|C\.C\.?|CE|C\.E\.?|TI|T\.I\.?|NIT|PAS|PPT)\s*/i, '')
    .replace(/[^A-Z0-9]/g, '');
};

export const obtenerCargoIdEmpleado = (emp?: Partial<Empleado> | null): string => {
  if (!emp) return '';
  return emp.cargoId || emp.laboral?.cargoId || '';
};

export const obtenerCargoNombreEmpleado = (
  emp?: Partial<Empleado> | null,
  cargos: Cargo[] = []
): string => {
  if (!emp) return '';
  const cargoId = obtenerCargoIdEmpleado(emp);
  if (cargoId) {
    const encontrado = cargos.find(c => c.id === cargoId);
    if (encontrado?.nombre) return encontrado.nombre;
  }
  return emp.laboral?.cargoNombre || '';
};

export const esEmpleadoActivoParaCapacitacion = (emp?: Partial<Empleado> | null): boolean => {
  if (!emp) return false;
  if (emp.activo === false) return false;
  const estadoNorm = normalizarTexto(emp.estadoLaboral);
  if (
    estadoNorm === 'retirado' ||
    estadoNorm === 'inactivo' ||
    estadoNorm === 'pre-seleccion' ||
    estadoNorm === 'preseleccion' ||
    estadoNorm === 'pre_seleccion'
  ) {
    return false;
  }
  return true;
};

const correosDeEmpleado = (emp: Empleado): string[] => {
  return [
    emp.email,
    emp.contacto?.correoCorporativo,
    emp.contacto?.correoPersonal
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(v => v.trim().toLowerCase());
};

const documentosDeEmpleado = (emp: Empleado): string[] => {
  return [
    emp.documento,
    emp.persona?.numeroDocumento
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(v => normalizarDocumento(v))
    .filter(Boolean);
};

export interface ResolverEmpleadoParams {
  empleados: Empleado[];
  currentUser?: UsuarioSistema | null;
  selectedEmpleadoId?: string;
  currentEmpleadoId?: string;
  userRole: Role;
}

export const buscarEmpleadoDeUsuario = (
  empleados: Empleado[],
  currentUser?: UsuarioSistema | null
): Empleado | null => {
  if (!currentUser || empleados.length === 0) return null;

  // 1. Coincidencia directa por empleadoId vinculado
  if (currentUser.empleadoId) {
    const porIdVinculado = empleados.find(e => e.id === currentUser.empleadoId);
    if (porIdVinculado) return porIdVinculado;
  }

  // 2. Coincidencia por correo electrónico (principal, corporativo o personal)
  const emailUsuario = currentUser.email?.trim().toLowerCase();
  if (emailUsuario) {
    const porCorreo = empleados.find(e => correosDeEmpleado(e).includes(emailUsuario));
    if (porCorreo) return porCorreo;
  }

  // 3. Coincidencia por documento normalizado (sin puntos, espacios ni prefijos)
  const docUsuario = normalizarDocumento(currentUser.documento);
  if (docUsuario) {
    const porDoc = empleados.find(e => documentosDeEmpleado(e).includes(docUsuario));
    if (porDoc) return porDoc;
  }

  // 4. Coincidencia directa si el ID del usuario coincide con el ID de un empleado
  if (currentUser.id) {
    const porIdUsuario = empleados.find(e => e.id === currentUser.id);
    if (porIdUsuario) return porIdUsuario;
  }

  return null;
};

export const resolverEmpleadoActual = ({
  empleados,
  currentUser,
  selectedEmpleadoId,
  currentEmpleadoId,
  userRole
}: ResolverEmpleadoParams): Empleado | null => {
  const esVistaEmpleado = userRole === 'empleado' || currentUser?.rol === 'empleado';

  if (esVistaEmpleado) {
    const matchUsuario = buscarEmpleadoDeUsuario(empleados, currentUser);
    if (matchUsuario) return matchUsuario;
    if (currentEmpleadoId && currentEmpleadoId !== currentUser?.id) {
      const porCurrentId = empleados.find(e => e.id === currentEmpleadoId);
      if (porCurrentId) return porCurrentId;
    }
    return null;
  }

  if (selectedEmpleadoId) {
    const seleccionado = empleados.find(e => e.id === selectedEmpleadoId);
    if (seleccionado) return seleccionado;
  }

  const matchUsuario = buscarEmpleadoDeUsuario(empleados, currentUser);
  if (matchUsuario) return matchUsuario;

  if (currentEmpleadoId) {
    const porCurrentId = empleados.find(e => e.id === currentEmpleadoId);
    if (porCurrentId) return porCurrentId;
  }

  return empleados[0] || null;
};

export const estaEmpleadoAsignado = (
  cap: Capacitacion,
  empleado?: Empleado | null,
  cargos: Cargo[] = []
): boolean => {
  if (!cap || !empleado) return false;

  // 1. Incluido explícitamente en participantes (preserva asignaciones manuales o históricas)
  if (Array.isArray(cap.participantes) && cap.participantes.some(p => p.empleadoId === empleado.id)) {
    return true;
  }

  // 2. Asignación nominal directa al colaborador
  if (Array.isArray(cap.empleadosAsignados) && cap.empleadosAsignados.includes(empleado.id)) {
    return true;
  }

  const cargosAsignados = Array.isArray(cap.cargosAsignados) ? cap.cargosAsignados : [];
  if (cargosAsignados.length === 0) return false;

  // 3. Asignación global para toda la organización
  if (cargosAsignados.includes('TODOS')) return true;

  // 4. Coincidencia por ID de cargo (campo raíz o laboral)
  const cargoIdEmp = obtenerCargoIdEmpleado(empleado);
  if (cargoIdEmp && cargosAsignados.includes(cargoIdEmp)) return true;

  // 5. Coincidencia defensiva por nombre de cargo normalizado
  const cargoNombreEmp = normalizarTexto(obtenerCargoNombreEmpleado(empleado, cargos));
  if (cargoNombreEmp) {
    const nombresAsignados = cargosAsignados.map(cid => {
      const cargoRef = cargos.find(c => c.id === cid);
      return normalizarTexto(cargoRef?.nombre || cid);
    });
    if (nombresAsignados.includes(cargoNombreEmp)) return true;
  }

  return false;
};

export const sincronizarParticipantesAsignados = (
  cap: Capacitacion,
  empleados: Empleado[],
  cargos: Cargo[] = []
): { capacitacion: Capacitacion; cambio: boolean } => {
  const participantesActuales = Array.isArray(cap.participantes) ? [...cap.participantes] : [];
  const existentesIds = new Set(participantesActuales.map(p => p.empleadoId));
  let cambio = false;

  empleados.forEach(emp => {
    if (!esEmpleadoActivoParaCapacitacion(emp)) return;
    if (existentesIds.has(emp.id)) return;
    if (estaEmpleadoAsignado(cap, emp, cargos)) {
      participantesActuales.push({
        empleadoId: emp.id,
        cargoId: obtenerCargoIdEmpleado(emp),
        asistenciaConfirmada: false,
        evaluacionPresentada: false
      });
      existentesIds.add(emp.id);
      cambio = true;
    }
  });

  if (!cambio) {
    return { capacitacion: cap, cambio: false };
  }

  return {
    capacitacion: { ...cap, participantes: participantesActuales },
    cambio: true
  };
};

export const obtenerRegistroParticipante = (
  cap: Capacitacion,
  empleadoId?: string | null
): RegistroParticipanteCapacitacion | undefined => {
  if (!empleadoId || !Array.isArray(cap.participantes)) return undefined;
  return cap.participantes.find(p => p.empleadoId === empleadoId);
};

export const participanteEstaAprobado = (p?: RegistroParticipanteCapacitacion | null): boolean => {
  return Boolean(p?.aprobada || p?.aprobado);
};

export const obtenerCalificacionParticipante = (
  p?: RegistroParticipanteCapacitacion | null
): number | undefined => {
  if (!p) return undefined;
  if (typeof p.calificacionObtenida === 'number') return p.calificacionObtenida;
  if (typeof p.puntajeObtenido === 'number') return p.puntajeObtenido;
  return undefined;
};

export const requiereExamenCapacitacion = (cap: Capacitacion): boolean => {
  if (cap.requiereExamen === false) return false;
  const preguntas = cap.examenConocimiento?.preguntas;
  return Array.isArray(preguntas) && preguntas.length > 0;
};

export const participanteCompletoCapacitacion = (
  cap: Capacitacion,
  p?: RegistroParticipanteCapacitacion | null
): boolean => {
  if (!p) return false;
  if (!requiereExamenCapacitacion(cap)) {
    return Boolean(p.asistenciaConfirmada || participanteEstaAprobado(p));
  }
  return participanteEstaAprobado(p);
};

export const obtenerAnioFecha = (fecha?: string | null): number | null => {
  if (!fecha) return null;
  const match = fecha.match(/^(\d{4})-/);
  if (!match) return null;
  const anio = parseInt(match[1], 10);
  return Number.isFinite(anio) ? anio : null;
};

export const obtenerAniosDisponibles = (capacitaciones: Capacitacion[]): number[] => {
  const anios = new Set<number>([new Date().getFullYear()]);
  capacitaciones.forEach(c => {
    const anio = obtenerAnioFecha(c.fechaProgramada);
    if (anio) anios.add(anio);
  });
  return Array.from(anios).sort((a, b) => b - a);
};

export const obtenerTrimestre = (fecha?: string | null): 'T1' | 'T2' | 'T3' | 'T4' => {
  if (!fecha) return 'T1';
  const parts = fecha.split('-');
  const mes = parseInt(parts[1], 10);
  if (mes >= 1 && mes <= 3) return 'T1';
  if (mes >= 4 && mes <= 6) return 'T2';
  if (mes >= 7 && mes <= 9) return 'T3';
  return 'T4';
};

export const generarSiguienteCodigo = (lista: Capacitacion[]): string => {
  if (!lista || lista.length === 0) return 'CAP-001';
  let maxNum = 0;
  let prefijo = 'CAP-';
  lista.forEach(c => {
    if (!c.codigo) return;
    const match = c.codigo.match(/^(.*?)(\d+)$/);
    if (match) {
      const n = parseInt(match[2], 10);
      if (n >= maxNum) {
        maxNum = n;
        if (match[1]) prefijo = match[1];
      }
    }
  });
  return `${prefijo}${String(maxNum + 1).padStart(3, '0')}`;
};

export const calcularIndicadoresCapacitacion = (cap: Capacitacion) => {
  const participantes = Array.isArray(cap.participantes) ? cap.participantes : [];
  const trimestre = obtenerTrimestre(cap.fechaProgramada);
  const convocados = participantes.length;
  const asistentes = participantes.filter(p => p.asistenciaConfirmada).length;
  const evaluados = participantes.filter(p => p.evaluacionPresentada).length;
  const aprobados = participantes.filter(p => participanteEstaAprobado(p)).length;
  const pctCobertura = convocados > 0 ? Math.round((asistentes / convocados) * 100) : 0;
  const pctAprobacion = evaluados > 0 ? Math.round((aprobados / evaluados) * 100) : 0;
  const notasValidas = participantes
    .filter(p => p.evaluacionPresentada)
    .map(p => obtenerCalificacionParticipante(p))
    .filter((n): n is number => typeof n === 'number');
  const calificacionPromedio =
    notasValidas.length > 0
      ? Math.round(notasValidas.reduce((acc, n) => acc + n, 0) / notasValidas.length)
      : 0;

  return {
    trimestre,
    convocados,
    asistentes,
    pctCobertura,
    evaluados,
    aprobados,
    pctAprobacion,
    calificacionPromedio
  };
};

export const normalizarCapacitacion = (cap: Capacitacion): Capacitacion => {
  const preguntas = Array.isArray(cap.examenConocimiento?.preguntas)
    ? cap.examenConocimiento.preguntas
    : [];
  return {
    ...cap,
    cargosAsignados: Array.isArray(cap.cargosAsignados) ? cap.cargosAsignados : [],
    empleadosAsignados: Array.isArray(cap.empleadosAsignados) ? cap.empleadosAsignados : [],
    participantes: Array.isArray(cap.participantes) ? cap.participantes : [],
    requiereExamen: cap.requiereExamen !== undefined ? cap.requiereExamen : preguntas.length > 0,
    examenConocimiento: {
      id: cap.examenConocimiento?.id || `ex_${cap.id}`,
      titulo: cap.examenConocimiento?.titulo || `Evaluación de Conocimiento: ${cap.titulo || ''}`,
      instrucciones:
        cap.examenConocimiento?.instrucciones ||
        `Evaluación técnica. Nota mínima de aprobación: ${cap.examenConocimiento?.notaMinimaAprobatoria ?? 80}%.`,
      notaMinimaAprobatoria: cap.examenConocimiento?.notaMinimaAprobatoria ?? 80,
      tiempoLimiteMinutos: cap.examenConocimiento?.tiempoLimiteMinutos ?? 20,
      preguntas
    }
  };
};

export const limpiarValorFirestore = <T>(valor: T): T => {
  if (valor === undefined) return null as unknown as T;
  if (valor === null || typeof valor !== 'object') return valor;
  if (valor instanceof Date) return valor.toISOString() as unknown as T;
  if (Array.isArray(valor)) {
    return valor
      .filter(item => item !== undefined)
      .map(item => limpiarValorFirestore(item)) as unknown as T;
  }
  const limpio: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
    if (v !== undefined) {
      limpio[k] = limpiarValorFirestore(v);
    }
  }
  return limpio as T;
};

export const construirCodigoCertificado = (codigoCap: string, documentoOId: string): string => {
  const codLimpio = (codigoCap || 'CAP').trim().replace(/\s+/g, '-');
  const docLimpio = normalizarDocumento(documentoOId) || documentoOId || 'COLAB';
  return `CERT-${codLimpio}-${docLimpio}`;
};
