import React, { useMemo, useState } from 'react';
import {
  Capacitacion,
  Cargo,
  Empleado,
  PreguntaExamen
} from '../../types';
import {
  esEmpleadoActivoParaCapacitacion,
  normalizarCapacitacion,
  normalizarTexto,
  obtenerCargoIdEmpleado,
  sincronizarParticipantesAsignados
} from '../../utils/capacitacionesUtils';
import {
  CheckCircle2,
  Edit,
  Loader2,
  PenTool,
  Plus,
  Search,
  Settings,
  Trash2,
  Users,
  X
} from 'lucide-react';

interface CapacitacionEditarModalProps {
  capacitacion: Capacitacion;
  cargos: Cargo[];
  empleados: Empleado[];
  tiposCapacitacion: string[];
  guardando: boolean;
  errorGuardado?: string | null;
  onClose: () => void;
  onGuardar: (actualizada: Capacitacion) => Promise<void>;
  onAbrirConfigTipos: () => void;
}

export const CapacitacionEditarModal: React.FC<CapacitacionEditarModalProps> = ({
  capacitacion,
  cargos,
  empleados,
  tiposCapacitacion,
  guardando,
  errorGuardado,
  onClose,
  onGuardar,
  onAbrirConfigTipos
}) => {
  const [form, setForm] = useState<Capacitacion>(() => normalizarCapacitacion(capacitacion));
  const [busquedaEmp, setBusquedaEmp] = useState('');
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [seccionActiva, setSeccionActiva] = useState<'general' | 'asignacion' | 'examen'>('general');

  const empleadosActivos = useMemo(
    () => empleados.filter(esEmpleadoActivoParaCapacitacion),
    [empleados]
  );

  const empleadosFiltrados = useMemo(() => {
    const q = normalizarTexto(busquedaEmp);
    if (!q) return empleadosActivos;
    return empleadosActivos.filter(emp => {
      const cargoNombre = cargos.find(c => c.id === obtenerCargoIdEmpleado(emp))?.nombre || emp.laboral?.cargoNombre || '';
      return (
        normalizarTexto(emp.nombre).includes(q) ||
        normalizarTexto(emp.documento).includes(q) ||
        normalizarTexto(cargoNombre).includes(q)
      );
    });
  }, [empleadosActivos, cargos, busquedaEmp]);

  const requiereExamen = form.requiereExamen !== false;
  const preguntas = form.examenConocimiento?.preguntas || [];
  const empleadosAsignados = form.empleadosAsignados || [];

  const handleToggleCargo = (cargoId: string) => {
    setForm(prev => {
      if (cargoId === 'TODOS') {
        return {
          ...prev,
          cargosAsignados: prev.cargosAsignados.includes('TODOS') ? [] : ['TODOS']
        };
      }
      const sinTodos = prev.cargosAsignados.filter(x => x !== 'TODOS');
      const nuevos = sinTodos.includes(cargoId)
        ? sinTodos.filter(x => x !== cargoId)
        : [...sinTodos, cargoId];
      return { ...prev, cargosAsignados: nuevos };
    });
  };

  const handleToggleEmpleado = (empId: string) => {
    setForm(prev => {
      const actual = prev.empleadosAsignados || [];
      const nuevos = actual.includes(empId)
        ? actual.filter(x => x !== empId)
        : [...actual, empId];
      return { ...prev, empleadosAsignados: nuevos };
    });
  };

  const handleToggleRequiereExamen = (valor: boolean) => {
    setForm(prev => {
      const actualPreguntas = prev.examenConocimiento?.preguntas || [];
      const nuevasPreguntas = valor && actualPreguntas.length === 0
        ? [{
            id: `preg_${Date.now()}`,
            enunciado: '',
            opciones: ['', '', '', ''],
            opcionCorrectaIndice: 0,
            explicacionRespuesta: '',
            puntos: 100
          }]
        : actualPreguntas;

      return {
        ...prev,
        requiereExamen: valor,
        examenConocimiento: {
          ...prev.examenConocimiento,
          preguntas: nuevasPreguntas
        }
      };
    });
  };

  const handleAgregarPregunta = () => {
    const nuevaPregunta: PreguntaExamen = {
      id: `preg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      enunciado: '',
      opciones: ['', '', '', ''],
      opcionCorrectaIndice: 0,
      explicacionRespuesta: '',
      puntos: 25
    };
    setForm(prev => ({
      ...prev,
      requiereExamen: true,
      examenConocimiento: {
        ...prev.examenConocimiento,
        preguntas: [...(prev.examenConocimiento?.preguntas || []), nuevaPregunta]
      }
    }));
  };

  const handleEliminarPregunta = (pIdx: number) => {
    setForm(prev => ({
      ...prev,
      examenConocimiento: {
        ...prev.examenConocimiento,
        preguntas: (prev.examenConocimiento?.preguntas || []).filter((_, idx) => idx !== pIdx)
      }
    }));
  };

  const handleActualizarPregunta = <K extends keyof PreguntaExamen>(
    pIdx: number,
    campo: K,
    valor: PreguntaExamen[K]
  ) => {
    setForm(prev => {
      const lista = [...(prev.examenConocimiento?.preguntas || [])];
      lista[pIdx] = { ...lista[pIdx], [campo]: valor };
      return {
        ...prev,
        examenConocimiento: {
          ...prev.examenConocimiento,
          preguntas: lista
        }
      };
    });
  };

  const handleActualizarOpcion = (pIdx: number, oIdx: number, texto: string) => {
    setForm(prev => {
      const lista = [...(prev.examenConocimiento?.preguntas || [])];
      const opciones = [...lista[pIdx].opciones];
      opciones[oIdx] = texto;
      lista[pIdx] = { ...lista[pIdx], opciones };
      return {
        ...prev,
        examenConocimiento: {
          ...prev.examenConocimiento,
          preguntas: lista
        }
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorLocal(null);

    if (!form.codigo.trim() || !form.titulo.trim() || !form.objetivo.trim() || !form.facilitador.trim()) {
      setErrorLocal('Completa código, título, objetivo y facilitador.');
      setSeccionActiva('general');
      return;
    }

    if (form.cargosAsignados.length === 0 && (form.empleadosAsignados?.length || 0) === 0) {
      setErrorLocal('Asigna al menos un cargo o un colaborador específico.');
      setSeccionActiva('asignacion');
      return;
    }

    if (requiereExamen) {
      if (preguntas.length === 0) {
        setErrorLocal('Agrega al menos una pregunta o desactiva la opción "Requiere evaluación escrita".');
        setSeccionActiva('examen');
        return;
      }
      const preguntaIncompleta = preguntas.find(
        p => !p.enunciado.trim() || p.opciones.some(op => !op.trim())
      );
      if (preguntaIncompleta) {
        setErrorLocal('Todas las preguntas deben tener enunciado y todas sus opciones diligenciadas.');
        setSeccionActiva('examen');
        return;
      }
    }

    const baseLimpia: Capacitacion = {
      ...form,
      codigo: form.codigo.trim(),
      titulo: form.titulo.trim(),
      objetivo: form.objetivo.trim(),
      facilitador: form.facilitador.trim(),
      entidadFacilitadora: (form.entidadFacilitadora || '').trim(),
      horaInicio: (form.horaInicio || '').trim(),
      lugarOEnlace: (form.lugarOEnlace || '').trim(),
      requiereExamen,
      examenConocimiento: {
        ...form.examenConocimiento,
        titulo: form.examenConocimiento.titulo || `Evaluación de Conocimiento: ${form.titulo.trim()}`,
        instrucciones:
          form.examenConocimiento.instrucciones ||
          `Evaluación técnica. Nota mínima de aprobación: ${form.examenConocimiento.notaMinimaAprobatoria}%.`,
        preguntas: requiereExamen ? preguntas : []
      }
    };

    // Fusionar nuevos colaboradores activos asignados preservando historial existente
    const { capacitacion: sincronizada } = sincronizarParticipantesAsignados(
      baseLimpia,
      empleados,
      cargos
    );

    await onGuardar(sincronizada);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18235C]/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-[#8FA7D6] max-w-3xl w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-[#8FA7D6] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#18235C] font-serif flex items-center gap-2">
              <Edit className="w-4 h-4 text-[#18235C]" />
              Editar Capacitación: {form.codigo}
            </h3>
            <p className="text-[11px] text-[#282829]">
              Actualiza datos generales, cargos/colaboradores asignados y evaluación sin perder asistencias registradas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="p-1.5 rounded-lg text-[#282829] hover:text-[#18235C] hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navegación interna del editor */}
        <div className="flex gap-2 border-b border-[#8FA7D6]/40 pb-2 text-xs font-bold overflow-x-auto">
          <button
            type="button"
            onClick={() => setSeccionActiva('general')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
              seccionActiva === 'general'
                ? 'bg-[#18235C] text-white'
                : 'bg-slate-100 text-[#282829] hover:bg-slate-200'
            }`}
          >
            1. Datos Generales
          </button>
          <button
            type="button"
            onClick={() => setSeccionActiva('asignacion')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 ${
              seccionActiva === 'asignacion'
                ? 'bg-[#18235C] text-white'
                : 'bg-slate-100 text-[#282829] hover:bg-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              2. Población Asignada ({form.cargosAsignados.includes('TODOS') ? 'Todos' : form.cargosAsignados.length} cargos / {empleadosAsignados.length} indiv.)
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSeccionActiva('examen')}
            className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 ${
              seccionActiva === 'examen'
                ? 'bg-[#18235C] text-white'
                : 'bg-slate-100 text-[#282829] hover:bg-slate-200'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>3. Evaluación ({requiereExamen ? `${preguntas.length} preg.` : 'Solo asistencia'})</span>
          </button>
        </div>

        {(errorLocal || errorGuardado) && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
            {errorLocal || errorGuardado}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {seccionActiva === 'general' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Código *</label>
                  <input
                    type="text"
                    value={form.codigo}
                    onChange={e => setForm({ ...form, codigo: e.target.value })}
                    className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg font-mono font-bold text-[#18235C]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Estado</label>
                  <select
                    value={form.estado}
                    onChange={e => setForm({ ...form, estado: e.target.value as Capacitacion['estado'] })}
                    className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg font-bold text-[#18235C]"
                  >
                    <option value="Programada">Programada</option>
                    <option value="En ejecución">En ejecución</option>
                    <option value="Finalizada">Finalizada</option>
                    <option value="Cancelada">Cancelada</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Modalidad</label>
                  <select
                    value={form.modalidad}
                    onChange={e => setForm({ ...form, modalidad: e.target.value as Capacitacion['modalidad'] })}
                    className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg"
                  >
                    <option value="Presencial">Presencial</option>
                    <option value="Virtual sincrónica">Virtual sincrónica</option>
                    <option value="Asincrónica">Asincrónica</option>
                    <option value="Mixta">Mixta</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#18235C] mb-1">Título del Curso *</label>
                <input
                  type="text"
                  value={form.titulo}
                  onChange={e => setForm({ ...form, titulo: e.target.value })}
                  className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg font-semibold text-[#18235C]"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-[#18235C] mb-1">Objetivo de Aprendizaje *</label>
                <textarea
                  rows={2}
                  value={form.objetivo}
                  onChange={e => setForm({ ...form, objetivo: e.target.value })}
                  className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-[#18235C]">Tipo / Eje Temático</label>
                    <button
                      type="button"
                      onClick={onAbrirConfigTipos}
                      className="text-[10px] text-[#18235C] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Settings className="w-3 h-3" />
                      <span>Configurar</span>
                    </button>
                  </div>
                  <select
                    value={form.tipo}
                    onChange={e => setForm({ ...form, tipo: e.target.value })}
                    className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg font-bold text-[#18235C]"
                  >
                    {!tiposCapacitacion.includes(form.tipo) && form.tipo && (
                      <option value={form.tipo}>{form.tipo}</option>
                    )}
                    {tiposCapacitacion.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Facilitador / Instructor *</label>
                  <input
                    type="text"
                    value={form.facilitador}
                    onChange={e => setForm({ ...form, facilitador: e.target.value })}
                    className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Entidad Facilitadora</label>
                  <input
                    type="text"
                    value={form.entidadFacilitadora || ''}
                    onChange={e => setForm({ ...form, entidadFacilitadora: e.target.value })}
                    className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Fecha Programada *</label>
                  <input
                    type="date"
                    value={form.fechaProgramada}
                    onChange={e => setForm({ ...form, fechaProgramada: e.target.value })}
                    className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Hora y Duración (Horas)</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={form.horaInicio}
                      onChange={e => setForm({ ...form, horaInicio: e.target.value })}
                      placeholder="08:00 AM"
                      className="px-3 py-2 border border-[#8FA7D6] rounded-lg"
                    />
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={form.duracionHoras}
                      onChange={e => setForm({ ...form, duracionHoras: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                      className="px-3 py-2 border border-[#8FA7D6] rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-[#18235C] mb-1">Ubicación / Enlace de Sesión</label>
                  <input
                    type="text"
                    value={form.lugarOEnlace}
                    onChange={e => setForm({ ...form, lugarOEnlace: e.target.value })}
                    placeholder="Sala, dirección o enlace virtual"
                    className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {seccionActiva === 'asignacion' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6]">
                <label className="block font-bold text-[#18235C] mb-1">
                  Asignación por Cargos:
                </label>
                <p className="text-[11px] text-[#282829] mb-3">
                  Al guardar, se incorporarán automáticamente los colaboradores activos de los cargos marcados sin borrar registros previos.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleCargo('TODOS')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      form.cargosAsignados.includes('TODOS')
                        ? 'bg-[#18235C] text-white border-[#18235C]'
                        : 'bg-white text-[#282829] border-[#8FA7D6]'
                    }`}
                  >
                    TODOS LOS CARGOS
                  </button>
                  {cargos.map(c => {
                    const seleccionado = form.cargosAsignados.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={form.cargosAsignados.includes('TODOS')}
                        onClick={() => handleToggleCargo(c.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                          seleccionado
                            ? 'bg-[#18235C] text-white border-[#18235C]'
                            : 'bg-white text-[#282829] border-[#8FA7D6] hover:bg-slate-100'
                        }`}
                      >
                        {c.nombre}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="block font-bold text-[#18235C]">
                      Asignación Individual de Colaboradores ({empleadosAsignados.length}):
                    </label>
                    <p className="text-[11px] text-[#282829]">
                      Útil para incluir personas específicas aunque su cargo no esté marcado.
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#282829]" />
                    <input
                      type="text"
                      value={busquedaEmp}
                      onChange={e => setBusquedaEmp(e.target.value)}
                      placeholder="Buscar colaborador..."
                      className="pl-8 pr-3 py-1.5 text-xs border border-[#8FA7D6] rounded-lg bg-white w-52"
                    />
                  </div>
                </div>

                <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
                  {empleadosFiltrados.length === 0 ? (
                    <div className="col-span-full text-center text-xs text-[#282829] py-4">
                      No se encontraron colaboradores activos.
                    </div>
                  ) : (
                    empleadosFiltrados.map(emp => {
                      const marcado = empleadosAsignados.includes(emp.id);
                      const cargoNombre = cargos.find(c => c.id === obtenerCargoIdEmpleado(emp))?.nombre || emp.laboral?.cargoNombre || 'Sin cargo';
                      return (
                        <label
                          key={emp.id}
                          className={`flex items-start gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                            marcado
                              ? 'bg-[#18235C]/5 border-[#18235C] text-[#18235C]'
                              : 'bg-white border-[#8FA7D6]/60 text-[#282829] hover:bg-slate-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() => handleToggleEmpleado(emp.id)}
                            className="mt-0.5 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-xs truncate">{emp.nombre}</div>
                            <div className="text-[10px] text-[#282829]/80 truncate">
                              {cargoNombre} • CC: {emp.documento || '—'}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {seccionActiva === 'examen' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-[#8FA7D6] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label className="flex items-center gap-2 font-bold text-[#18235C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requiereExamen}
                      onChange={e => handleToggleRequiereExamen(e.target.checked)}
                      className="w-4 h-4 cursor-pointer"
                    />
                    <span>Exigir evaluación de conocimiento para certificar</span>
                  </label>
                  <p className="text-[11px] text-[#282829] mt-0.5">
                    Si se desactiva, la constancia se habilitará únicamente con la confirmación de asistencia.
                  </p>
                </div>

                {requiereExamen && (
                  <div className="flex items-center gap-3 shrink-0">
                    <label className="flex items-center gap-1.5 font-bold text-[#18235C]">
                      <span>Nota mín.:</span>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        value={form.examenConocimiento?.notaMinimaAprobatoria ?? 80}
                        onChange={e =>
                          setForm({
                            ...form,
                            examenConocimiento: {
                              ...form.examenConocimiento,
                              notaMinimaAprobatoria: Math.min(100, Math.max(50, parseInt(e.target.value, 10) || 80))
                            }
                          })
                        }
                        className="w-16 px-2 py-1 border border-[#8FA7D6] rounded bg-white text-center font-bold"
                      />
                      <span>%</span>
                    </label>

                    <label className="flex items-center gap-1.5 font-bold text-[#18235C]">
                      <span>Tiempo:</span>
                      <input
                        type="number"
                        min={5}
                        max={120}
                        value={form.examenConocimiento?.tiempoLimiteMinutos ?? 20}
                        onChange={e =>
                          setForm({
                            ...form,
                            examenConocimiento: {
                              ...form.examenConocimiento,
                              tiempoLimiteMinutos: Math.min(120, Math.max(5, parseInt(e.target.value, 10) || 20))
                            }
                          })
                        }
                        className="w-16 px-2 py-1 border border-[#8FA7D6] rounded bg-white text-center font-bold"
                      />
                      <span>min</span>
                    </label>
                  </div>
                )}
              </div>

              {requiereExamen && (
                <div className="space-y-3">
                  <div>
                    <label className="block font-bold text-[#18235C] mb-1">Instrucciones del Examen</label>
                    <input
                      type="text"
                      value={form.examenConocimiento?.instrucciones || ''}
                      onChange={e =>
                        setForm({
                          ...form,
                          examenConocimiento: {
                            ...form.examenConocimiento,
                            instrucciones: e.target.value
                          }
                        })
                      }
                      className="w-full px-3 py-2 border border-[#8FA7D6] rounded-lg"
                    />
                  </div>

                  {preguntas.map((preg, pIdx) => (
                    <div key={preg.id} className="p-4 bg-white rounded-xl border border-[#8FA7D6] space-y-2.5">
                      <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                        <span className="font-bold text-[#18235C]">Pregunta #{pIdx + 1}</span>
                        <button
                          type="button"
                          onClick={() => handleEliminarPregunta(pIdx)}
                          className="text-rose-600 hover:text-rose-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Quitar</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        value={preg.enunciado}
                        onChange={e => handleActualizarPregunta(pIdx, 'enunciado', e.target.value)}
                        placeholder="Enunciado de la pregunta..."
                        className="w-full px-3 py-1.5 bg-slate-50 border border-[#8FA7D6] rounded-lg"
                      />

                      <div className="space-y-1.5">
                        {preg.opciones.map((opc, oIdx) => (
                          <div key={oIdx} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`edit_correcta_${preg.id}`}
                              checked={preg.opcionCorrectaIndice === oIdx}
                              onChange={() => handleActualizarPregunta(pIdx, 'opcionCorrectaIndice', oIdx)}
                              className="cursor-pointer"
                            />
                            <input
                              type="text"
                              value={opc}
                              onChange={e => handleActualizarOpcion(pIdx, oIdx, e.target.value)}
                              placeholder={`Opción ${String.fromCharCode(65 + oIdx)}`}
                              className={`flex-1 px-3 py-1.5 rounded-lg border ${
                                preg.opcionCorrectaIndice === oIdx
                                  ? 'bg-emerald-50 border-emerald-300 font-semibold text-emerald-900'
                                  : 'bg-white border-[#8FA7D6]'
                              }`}
                            />
                          </div>
                        ))}
                      </div>

                      <input
                        type="text"
                        value={preg.explicacionRespuesta}
                        onChange={e => handleActualizarPregunta(pIdx, 'explicacionRespuesta', e.target.value)}
                        placeholder="Explicación o justificación técnica (opcional)..."
                        className="w-full px-3 py-1.5 bg-slate-50 border border-[#8FA7D6] rounded-lg"
                      />
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={handleAgregarPregunta}
                    className="w-full py-2 border-2 border-dashed border-[#18235C]/40 hover:border-[#18235C] text-[#18235C] rounded-xl font-bold flex items-center justify-center gap-2 bg-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Agregar Pregunta al Examen</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#8FA7D6]">
            <button
              type="button"
              onClick={onClose}
              disabled={guardando}
              className="px-4 py-2 border border-[#8FA7D6] text-[#282829] rounded-lg font-semibold hover:bg-slate-100 cursor-pointer disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="px-5 py-2 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
            >
              {guardando ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#00FF00]" />
                  <span>Guardar Cambios</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
