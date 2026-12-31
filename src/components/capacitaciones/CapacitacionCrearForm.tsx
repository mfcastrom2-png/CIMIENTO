import React, { useMemo, useState } from 'react';
import {
  Capacitacion,
  Cargo,
  Empleado,
  PreguntaExamen,
  RegistroParticipanteCapacitacion
} from '../../types';
import {
  esEmpleadoActivoParaCapacitacion,
  normalizarTexto,
  obtenerCargoIdEmpleado,
  sincronizarParticipantesAsignados
} from '../../utils/capacitacionesUtils';
import {
  CheckCircle2,
  Loader2,
  PenTool,
  Plus,
  Search,
  Settings,
  Trash2,
  Users
} from 'lucide-react';

interface CapacitacionCrearFormProps {
  codigoSugerido: string;
  entidadDefault: string;
  cargos: Cargo[];
  empleados: Empleado[];
  tiposCapacitacion: string[];
  guardando: boolean;
  creadoPor?: string;
  onGuardar: (nueva: Capacitacion) => Promise<boolean>;
  onCancelar: () => void;
  onAbrirConfigTipos: () => void;
}

const crearPreguntaVacia = (puntos = 100): PreguntaExamen => ({
  id: `preg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  enunciado: '',
  opciones: ['', '', '', ''],
  opcionCorrectaIndice: 0,
  explicacionRespuesta: '',
  puntos
});

export const CapacitacionCrearForm: React.FC<CapacitacionCrearFormProps> = ({
  codigoSugerido,
  entidadDefault,
  cargos,
  empleados,
  tiposCapacitacion,
  guardando,
  creadoPor,
  onGuardar,
  onCancelar,
  onAbrirConfigTipos
}) => {
  const [codigo, setCodigo] = useState(codigoSugerido);
  const [titulo, setTitulo] = useState('');
  const [objetivo, setObjetivo] = useState('');
  const [tipo, setTipo] = useState(tiposCapacitacion[0] || 'SST (Seguridad y Salud en el Trabajo)');
  const [facilitador, setFacilitador] = useState('');
  const [entidadFacilitadora, setEntidadFacilitadora] = useState(entidadDefault);
  const [duracionHoras, setDuracionHoras] = useState(2);
  const [modalidad, setModalidad] = useState<Capacitacion['modalidad']>('Presencial');
  const [fechaProgramada, setFechaProgramada] = useState(() => new Date().toISOString().slice(0, 10));
  const [horaInicio, setHoraInicio] = useState('08:00 AM');
  const [lugarOEnlace, setLugarOEnlace] = useState('');
  const [cargosAsignados, setCargosAsignados] = useState<string[]>(['TODOS']);
  const [empleadosAsignados, setEmpleadosAsignados] = useState<string[]>([]);
  const [busquedaEmp, setBusquedaEmp] = useState('');

  const [requiereExamen, setRequiereExamen] = useState(false);
  const [notaMinima, setNotaMinima] = useState(80);
  const [tiempoLimite, setTiempoLimite] = useState(20);
  const [instruccionesExamen, setInstruccionesExamen] = useState('');
  const [preguntas, setPreguntas] = useState<PreguntaExamen[]>([]);

  const [errorForm, setErrorForm] = useState<string | null>(null);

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

  const cantidadConvocadosEstimada = useMemo(() => {
    const setIds = new Set<string>();
    empleadosActivos.forEach(emp => {
      const cid = obtenerCargoIdEmpleado(emp);
      if (
        cargosAsignados.includes('TODOS') ||
        (cid && cargosAsignados.includes(cid)) ||
        empleadosAsignados.includes(emp.id)
      ) {
        setIds.add(emp.id);
      }
    });
    return setIds.size;
  }, [empleadosActivos, cargosAsignados, empleadosAsignados]);

  const handleToggleCargo = (cargoId: string) => {
    if (cargoId === 'TODOS') {
      setCargosAsignados(prev => (prev.includes('TODOS') ? [] : ['TODOS']));
      return;
    }
    setCargosAsignados(prev => {
      const sinTodos = prev.filter(x => x !== 'TODOS');
      return sinTodos.includes(cargoId)
        ? sinTodos.filter(x => x !== cargoId)
        : [...sinTodos, cargoId];
    });
  };

  const handleToggleEmpleado = (empId: string) => {
    setEmpleadosAsignados(prev =>
      prev.includes(empId) ? prev.filter(x => x !== empId) : [...prev, empId]
    );
  };

  const handleToggleExamen = (activo: boolean) => {
    setRequiereExamen(activo);
    if (activo && preguntas.length === 0) {
      setPreguntas([crearPreguntaVacia(100)]);
    }
  };

  const handleAgregarPregunta = () => {
    setPreguntas(prev => [...prev, crearPreguntaVacia(25)]);
  };

  const handleEliminarPregunta = (idx: number) => {
    setPreguntas(prev => prev.filter((_, i) => i !== idx));
  };

  const handleActualizarPregunta = <K extends keyof PreguntaExamen>(
    idx: number,
    campo: K,
    valor: PreguntaExamen[K]
  ) => {
    setPreguntas(prev => {
      const copia = [...prev];
      copia[idx] = { ...copia[idx], [campo]: valor };
      return copia;
    });
  };

  const handleActualizarOpcion = (pIdx: number, oIdx: number, texto: string) => {
    setPreguntas(prev => {
      const copia = [...prev];
      const opciones = [...copia[pIdx].opciones];
      opciones[oIdx] = texto;
      copia[pIdx] = { ...copia[pIdx], opciones };
      return copia;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm(null);

    if (!codigo.trim() || !titulo.trim() || !objetivo.trim() || !facilitador.trim()) {
      setErrorForm('Por favor completa código, título, objetivo y facilitador.');
      return;
    }

    if (cargosAsignados.length === 0 && empleadosAsignados.length === 0) {
      setErrorForm('Asigna al menos un cargo destinatario o un colaborador específico.');
      return;
    }

    if (requiereExamen) {
      if (preguntas.length === 0) {
        setErrorForm('Agrega al menos una pregunta para el examen o desactiva la evaluación escrita.');
        return;
      }
      const incompleta = preguntas.find(
        p => !p.enunciado.trim() || p.opciones.some(op => !op.trim())
      );
      if (incompleta) {
        setErrorForm('Todas las preguntas deben tener enunciado y sus 4 opciones completas.');
        return;
      }
    }

    const nowId = Date.now();
    const base: Capacitacion = {
      id: `cap_${nowId}`,
      codigo: codigo.trim(),
      titulo: titulo.trim(),
      objetivo: objetivo.trim(),
      tipo,
      facilitador: facilitador.trim(),
      entidadFacilitadora: entidadFacilitadora.trim(),
      duracionHoras: Math.max(1, duracionHoras),
      modalidad,
      fechaProgramada,
      horaInicio: horaInicio.trim(),
      lugarOEnlace: lugarOEnlace.trim(),
      cargosAsignados,
      empleadosAsignados,
      requiereExamen,
      estado: 'Programada',
      examenConocimiento: {
        id: `ex_${nowId}`,
        titulo: `Evaluación de Conocimiento: ${titulo.trim()}`,
        instrucciones:
          instruccionesExamen.trim() ||
          `Evaluación técnica. Nota mínima de aprobación: ${notaMinima}%.`,
        notaMinimaAprobatoria: notaMinima,
        tiempoLimiteMinutos: tiempoLimite,
        preguntas: requiereExamen ? preguntas : []
      },
      participantes: [] as RegistroParticipanteCapacitacion[],
      creadoPor: creadoPor || undefined,
      actualizadoPor: creadoPor || undefined,
      updatedAt: new Date().toISOString()
    };

    const { capacitacion: listaFinal } = sincronizarParticipantesAsignados(base, empleados, cargos);
    const ok = await onGuardar(listaFinal);
    if (ok) {
      setTitulo('');
      setObjetivo('');
      setFacilitador('');
      setLugarOEnlace('');
      setEmpleadosAsignados([]);
      setPreguntas([]);
      setRequiereExamen(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-xl border border-[#8FA7D6] p-6 shadow-sm space-y-6"
    >
      <div className="border-b border-[#8FA7D6] pb-4">
        <h3 className="font-bold text-base text-[#18235C] flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#00FF00]" />
          Programar Nueva Capacitación
        </h3>
        <p className="text-xs text-[#282829] mt-0.5">
          Configura los datos de la sesión, asigna por cargos y/o colaboradores específicos, y define si requiere evaluación escrita para certificar.
        </p>
      </div>

      {errorForm && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
          {errorForm}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block font-bold text-[#18235C] mb-1">Código Oficial *</label>
          <input
            type="text"
            value={codigo}
            onChange={e => setCodigo(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C] font-mono font-bold"
            required
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-bold text-[#18235C]">Tipo de Capacitación *</label>
            <button
              type="button"
              onClick={onAbrirConfigTipos}
              className="text-[11px] font-bold text-[#18235C] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Settings className="w-3 h-3 text-[#18235C]" />
              <span>Modificar Tipos</span>
            </button>
          </div>
          <select
            value={tipo}
            onChange={e => setTipo(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C] font-bold"
          >
            {tiposCapacitacion.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block font-bold text-[#18235C] mb-1">Título de la Capacitación *</label>
          <input
            type="text"
            value={titulo}
            onChange={e => setTitulo(e.target.value)}
            placeholder="Ejemplo: Inducción de Seguridad y Salud en el Trabajo"
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C] font-medium"
            required
          />
        </div>

        <div className="md:col-span-2">
          <label className="block font-bold text-[#18235C] mb-1">Objetivo de Aprendizaje *</label>
          <textarea
            rows={2}
            value={objetivo}
            onChange={e => setObjetivo(e.target.value)}
            placeholder="Describe las competencias, conocimientos y habilidades que adquirirá el colaborador..."
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C]"
            required
          />
        </div>

        <div>
          <label className="block font-bold text-[#18235C] mb-1">Facilitador / Instructor *</label>
          <input
            type="text"
            value={facilitador}
            onChange={e => setFacilitador(e.target.value)}
            placeholder="Nombre del facilitador o especialista..."
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C]"
            required
          />
        </div>

        <div>
          <label className="block font-bold text-[#18235C] mb-1">Entidad Facilitadora</label>
          <input
            type="text"
            value={entidadFacilitadora}
            onChange={e => setEntidadFacilitadora(e.target.value)}
            placeholder="Nombre de la empresa, ARL o proveedor externo"
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C]"
          />
        </div>

        <div>
          <label className="block font-bold text-[#18235C] mb-1">Fecha Programada *</label>
          <input
            type="date"
            value={fechaProgramada}
            onChange={e => setFechaProgramada(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C]"
            required
          />
        </div>

        <div>
          <label className="block font-bold text-[#18235C] mb-1">Hora y Duración (Horas)</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={horaInicio}
              onChange={e => setHoraInicio(e.target.value)}
              placeholder="08:00 AM"
              className="px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C]"
            />
            <input
              type="number"
              min={1}
              max={100}
              value={duracionHoras}
              onChange={e => setDuracionHoras(Math.max(1, parseInt(e.target.value, 10) || 1))}
              className="px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C]"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-[#18235C] mb-1">Modalidad</label>
          <select
            value={modalidad}
            onChange={e => setModalidad(e.target.value as Capacitacion['modalidad'])}
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C]"
          >
            <option value="Presencial">Presencial</option>
            <option value="Virtual sincrónica">Virtual sincrónica</option>
            <option value="Asincrónica">Asincrónica</option>
            <option value="Mixta">Mixta</option>
          </select>
        </div>

        <div>
          <label className="block font-bold text-[#18235C] mb-1">Ubicación / Enlace de Sesión</label>
          <input
            type="text"
            value={lugarOEnlace}
            onChange={e => setLugarOEnlace(e.target.value)}
            placeholder="Sala de capacitación o enlace virtual..."
            className="w-full px-3 py-2 bg-slate-50 rounded-lg border border-[#8FA7D6] text-[#18235C]"
          />
        </div>

        {/* Asignación por Cargos */}
        <div className="md:col-span-2 p-4 bg-slate-50 rounded-xl border border-[#8FA7D6] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <label className="font-bold text-[#18235C] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>Población Convocada</span>
              </label>
              <p className="text-[11px] text-[#282829]">
                Selecciona cargos completos y/o colaboradores específicos. Solo se convocan colaboradores activos.
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-white border border-[#8FA7D6] text-[11px] font-bold text-[#18235C] self-start sm:self-auto">
              Convocados estimados: {cantidadConvocadosEstimada}
            </span>
          </div>

          <div>
            <div className="text-[11px] font-bold text-[#18235C] mb-2">Por Cargos:</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleToggleCargo('TODOS')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  cargosAsignados.includes('TODOS')
                    ? 'bg-[#18235C] text-white border-[#18235C]'
                    : 'bg-white text-[#282829] border-[#8FA7D6]'
                }`}
              >
                TODOS LOS CARGOS
              </button>
              {cargos.map(c => {
                const seleccionado = cargosAsignados.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={cargosAsignados.includes('TODOS')}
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

          {/* Asignación Nominal */}
          <div className="pt-3 border-t border-[#8FA7D6]/40 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-[#18235C]">
                Por Colaboradores Específicos (opcional, {empleadosAsignados.length} seleccionados):
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#282829]" />
                <input
                  type="text"
                  value={busquedaEmp}
                  onChange={e => setBusquedaEmp(e.target.value)}
                  placeholder="Filtrar colaborador..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-[#8FA7D6] rounded-lg bg-white w-52"
                />
              </div>
            </div>

            <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pr-1">
              {empleadosFiltrados.length === 0 ? (
                <div className="col-span-full text-center text-xs text-[#282829] py-3">
                  No hay colaboradores activos disponibles.
                </div>
              ) : (
                empleadosFiltrados.map(emp => {
                  const marcado = empleadosAsignados.includes(emp.id);
                  const cargoNombre = cargos.find(c => c.id === obtenerCargoIdEmpleado(emp))?.nombre || emp.laboral?.cargoNombre || 'Sin cargo';
                  return (
                    <label
                      key={emp.id}
                      className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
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

        {/* Evaluación de Conocimiento (Opcional) */}
        <div className="md:col-span-2 p-5 bg-[#18235C]/5 rounded-xl border border-[#18235C]/20 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#18235C]/20 pb-3">
            <div>
              <label className="flex items-center gap-2 font-bold text-xs text-[#18235C] cursor-pointer">
                <input
                  type="checkbox"
                  checked={requiereExamen}
                  onChange={e => handleToggleExamen(e.target.checked)}
                  className="w-4 h-4 cursor-pointer"
                />
                <PenTool className="w-3.5 h-3.5" />
                <span>Incluir Evaluación de Conocimiento (opcional)</span>
              </label>
              <p className="text-[11px] text-[#282829] mt-0.5">
                Si no la activas, la capacitación se acreditará únicamente con la confirmación de asistencia.
              </p>
            </div>

            {requiereExamen && (
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-[#18235C]">Nota Mín.:</span>
                  <input
                    type="number"
                    min={50}
                    max={100}
                    value={notaMinima}
                    onChange={e => setNotaMinima(Math.min(100, Math.max(50, parseInt(e.target.value, 10) || 80)))}
                    className="w-16 px-2 py-1 bg-white border border-[#8FA7D6] rounded text-xs font-bold text-center"
                  />
                  <span className="text-xs text-[#282829]">%</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-[#18235C]">Tiempo:</span>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={tiempoLimite}
                    onChange={e => setTiempoLimite(Math.min(120, Math.max(5, parseInt(e.target.value, 10) || 20)))}
                    className="w-16 px-2 py-1 bg-white border border-[#8FA7D6] rounded text-xs font-bold text-center"
                  />
                  <span className="text-xs text-[#282829]">min</span>
                </div>
              </div>
            )}
          </div>

          {requiereExamen && (
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[#18235C] mb-1">
                  Instrucciones del Examen (opcional)
                </label>
                <input
                  type="text"
                  value={instruccionesExamen}
                  onChange={e => setInstruccionesExamen(e.target.value)}
                  placeholder="Lee cada enunciado con atención y selecciona la respuesta correcta..."
                  className="w-full px-3 py-1.5 bg-white border border-[#8FA7D6] rounded-lg text-xs"
                />
              </div>

              {preguntas.map((preg, pIdx) => (
                <div key={preg.id} className="p-4 bg-white rounded-xl border border-[#8FA7D6] space-y-3">
                  <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                    <span className="font-bold text-xs text-[#18235C]">Pregunta #{pIdx + 1}</span>
                    <button
                      type="button"
                      onClick={() => handleEliminarPregunta(pIdx)}
                      className="text-rose-600 hover:text-rose-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#18235C] mb-1">Enunciado *</label>
                    <input
                      type="text"
                      value={preg.enunciado}
                      onChange={e => handleActualizarPregunta(pIdx, 'enunciado', e.target.value)}
                      placeholder="Escribe la pregunta técnica o normativa..."
                      className="w-full px-3 py-1.5 bg-slate-50 border border-[#8FA7D6] rounded-lg text-xs"
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-[#18235C]">
                      Opciones de Respuesta (marca la opción correcta):
                    </label>
                    {preg.opciones.map((opc, oIdx) => (
                      <div key={oIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`crear_correcta_${preg.id}`}
                          checked={preg.opcionCorrectaIndice === oIdx}
                          onChange={() => handleActualizarPregunta(pIdx, 'opcionCorrectaIndice', oIdx)}
                          className="cursor-pointer"
                        />
                        <input
                          type="text"
                          value={opc}
                          onChange={e => handleActualizarOpcion(pIdx, oIdx, e.target.value)}
                          placeholder={`Opción ${String.fromCharCode(65 + oIdx)}`}
                          className={`flex-1 px-3 py-1.5 rounded-lg border text-xs ${
                            preg.opcionCorrectaIndice === oIdx
                              ? 'bg-emerald-50 border-emerald-300 font-semibold text-emerald-900'
                              : 'bg-white border-[#8FA7D6]'
                          }`}
                          required
                        />
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#18235C] mb-1">
                      Explicación Técnica / Justificación (opcional)
                    </label>
                    <input
                      type="text"
                      value={preg.explicacionRespuesta}
                      onChange={e => handleActualizarPregunta(pIdx, 'explicacionRespuesta', e.target.value)}
                      placeholder="Se mostrará al colaborador en la retroalimentación..."
                      className="w-full px-3 py-1.5 bg-slate-50 border border-[#8FA7D6] rounded-lg text-xs"
                    />
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={handleAgregarPregunta}
                className="w-full py-2 border-2 border-dashed border-[#18235C]/40 hover:border-[#18235C] text-[#18235C] rounded-xl text-xs font-bold flex items-center justify-center gap-2 bg-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar Otra Pregunta</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-[#8FA7D6]">
        <button
          type="button"
          onClick={onCancelar}
          disabled={guardando}
          className="px-4 py-2 text-xs font-semibold text-[#282829] hover:text-[#18235C] cursor-pointer disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={guardando}
          className="px-5 py-2.5 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {guardando ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Guardando en la nube...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4 text-[#00FF00]" />
              <span>Guardar y Publicar Capacitación</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
};
