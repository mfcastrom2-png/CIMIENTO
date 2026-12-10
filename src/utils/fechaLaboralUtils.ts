import { Empleado, EstudioAcademicoEmpleado } from '../types';

/**
 * Resuelve de forma unificada la Fecha de Inicio de Labores del colaborador.
 * Esta es la única fuente de verdad consumida por Expediente Digital, Nómina,
 * Vacaciones, Certificados Laborales, Contratos Digitales/PDF, Liquidación y SST.
 *
 * Orden de prioridad (para compatibilidad con registros históricos y recién unificados):
 * 1. vinculacion.contratoDigital.fechaInicio (fecha pactada formalmente en contratación)
 * 2. contrato.inicio (contrato laboral vigente)
 * 3. laboral.fechaInicioLaboral
 * 4. laboral.fechaInicioContrato
 * 5. laboral.fechaIngreso
 * 6. saldoInicial.fechaIngreso
 */
export function obtenerFechaInicioLabores(
  empleado?: Partial<Empleado> | null,
  fallback: string = ''
): string {
  if (!empleado) return fallback;

  const candidatos = [
    empleado.vinculacion?.contratoDigital?.fechaInicio,
    empleado.contrato?.inicio,
    empleado.laboral?.fechaInicioLaboral,
    empleado.laboral?.fechaInicioContrato,
    empleado.laboral?.fechaIngreso,
    empleado.saldoInicial?.fechaIngreso
  ];

  for (const fecha of candidatos) {
    if (typeof fecha === 'string') {
      const limpia = fecha.trim();
      if (limpia && limpia !== '—' && limpia !== 'N/A') {
        return limpia;
      }
    }
  }

  return fallback;
}

/**
 * Construye el parche sincronizado de fechas para todos los campos históricos
 * y vigentes de un empleado cuando se guarda la Fecha de Inicio de Labores única.
 */
export function construirCamposFechaInicioUnificada(
  fechaInicioLabores: string,
  empleadoExistente?: Partial<Empleado> | null
) {
  const fecha = (fechaInicioLabores || '').trim() || new Date().toISOString().slice(0, 10);

  return {
    fechaInicioLabores: fecha,
    contratoInicio: fecha,
    laboralFechas: {
      fechaIngreso: fecha,
      fechaInicioLaboral: fecha,
      fechaInicioContrato: fecha
    },
    contratoDigital: empleadoExistente?.vinculacion?.contratoDigital
      ? {
          ...empleadoExistente.vinculacion.contratoDigital,
          fechaInicio: fecha
        }
      : undefined
  };
}

/**
 * Normaliza la lista de estudios académicos garantizando ID único y sincronización
 * bidireccional entre `tituloObtenido` y `programa` para evitar bloqueos de validación
 * o pérdida de registros al editar/guardar expedientes.
 */
export function normalizarEstudiosEmpleado(
  estudios?: Array<Partial<EstudioAcademicoEmpleado>> | null,
  generarId: () => string = () => `est-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
): EstudioAcademicoEmpleado[] {
  if (!Array.isArray(estudios)) return [];

  const idsUsados = new Set<string>();

  return estudios.map(est => {
    const titulo = (est.tituloObtenido || est.programa || '').trim();
    const programa = (est.programa || est.tituloObtenido || '').trim();
    let idUnico = est.id && typeof est.id === 'string' && est.id.trim() ? est.id.trim() : generarId();
    while (idsUsados.has(idUnico)) {
      idUnico = generarId();
    }
    idsUsados.add(idUnico);

    return {
      id: idUnico,
      nivelEducativo: est.nivelEducativo || 'Técnico',
      programa,
      tituloObtenido: titulo,
      institucion: (est.institucion || '').trim(),
      ciudad: est.ciudad,
      fechaInicio: est.fechaInicio || '',
      fechaFin: est.fechaFin || '',
      fechaGraduacion: est.fechaGraduacion || '',
      estado: est.estado || 'Graduado',
      tarjetaProfesional: est.tarjetaProfesional,
      soporteUrl: est.soporteUrl
    };
  });
}
