import React, { useEffect, useMemo, useState } from 'react';
import {
  Capacitacion,
  Cargo,
  Empleado,
  RegistroParticipanteCapacitacion
} from '../../types';
import {
  esEmpleadoActivoParaCapacitacion,
  normalizarTexto,
  obtenerCalificacionParticipante,
  obtenerCargoIdEmpleado,
  participanteEstaAprobado,
  requiereExamenCapacitacion
} from '../../utils/capacitacionesUtils';
import {
  Loader2,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserPlus,
  X
} from 'lucide-react';

interface CapacitacionParticipantesModalProps {
  capacitacion: Capacitacion;
  empleados: Empleado[];
  cargos: Cargo[];
  guardando: boolean;
  onClose: () => void;
  onToggleAsistencia: (capId: string, empId: string) => Promise<void>;
  onGuardarCalificacion: (capId: string, empId: string, calificacion: number | null) => Promise<void>;
  onAgregarParticipante: (capId: string, empId: string) => Promise<void>;
  onRemoverParticipante: (capId: string, empId: string) => Promise<void>;
  onSincronizarConvocados: (capId: string) => Promise<void>;
}

export const CapacitacionParticipantesModal: React.FC<CapacitacionParticipantesModalProps> = ({
  capacitacion,
  empleados,
  cargos,
  guardando,
  onClose,
  onToggleAsistencia,
  onGuardarCalificacion,
  onAgregarParticipante,
  onRemoverParticipante,
  onSincronizarConvocados
}) => {
  const [busqueda, setBusqueda] = useState('');
  const [nuevoEmpleadoId, setNuevoEmpleadoId] = useState('');
  const [notasDraft, setNotasDraft] = useState<Record<string, string>>({});
  const [confirmandoRemoverId, setConfirmandoRemoverId] = useState<string | null>(null);
  const [errorNota, setErrorNota] = useState<string | null>(null);

  const conExamen = requiereExamenCapacitacion(capacitacion);

  // Sincronizar los borradores de notas cuando cambia la capacitación o sus participantes
  useEffect(() => {
    const mapa: Record<string, string> = {};
    (capacitacion.participantes || []).forEach(p => {
      const cal = obtenerCalificacionParticipante(p);
      mapa[p.empleadoId] = typeof cal === 'number' ? String(cal) : '';
    });
    setNotasDraft(mapa);
  }, [capacitacion.id, capacitacion.participantes]);

  const idsEnLista = useMemo(
    () => new Set((capacitacion.participantes || []).map(p => p.empleadoId)),
    [capacitacion.participantes]
  );

  const empleadosDisponibles = useMemo(
    () => empleados.filter(e => esEmpleadoActivoParaCapacitacion(e) && !idsEnLista.has(e.id)),
    [empleados, idsEnLista]
  );

  const participantesFiltrados = useMemo(() => {
    const q = normalizarTexto(busqueda);
    const lista = capacitacion.participantes || [];
    if (!q) return lista;
    return lista.filter(p => {
      const emp = empleados.find(e => e.id === p.empleadoId);
      const cargoNombre = cargos.find(c => c.id === (p.cargoId || obtenerCargoIdEmpleado(emp)))?.nombre || '';
      return (
        normalizarTexto(emp?.nombre).includes(q) ||
        normalizarTexto(emp?.documento).includes(q) ||
        normalizarTexto(cargoNombre).includes(q)
      );
    });
  }, [capacitacion.participantes, empleados, cargos, busqueda]);

  const handleGuardarNota = async (p: RegistroParticipanteCapacitacion) => {
    setErrorNota(null);
    const raw = (notasDraft[p.empleadoId] ?? '').trim();
    if (raw === '') {
      await onGuardarCalificacion(capacitacion.id, p.empleadoId, null);
      return;
    }
    const numero = Number(raw);
    if (!Number.isFinite(numero) || numero < 0 || numero > 100) {
      setErrorNota('La calificación debe ser un número entre 0 y 100.');
      return;
    }
    await onGuardarCalificacion(capacitacion.id, p.empleadoId, Math.round(numero));
  };

  const handleAgregar = async () => {
    if (!nuevoEmpleadoId) return;
    await onAgregarParticipante(capacitacion.id, nuevoEmpleadoId);
    setNuevoEmpleadoId('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18235C]/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-[#8FA7D6] max-w-4xl w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-start border-b border-[#8FA7D6] pb-3 gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-[#18235C] text-white text-[10px] font-bold font-mono">
                {capacitacion.codigo}
              </span>
              <span className="text-xs font-semibold text-[#282829]">
                Gestión de Asistencia y Calificaciones ({capacitacion.participantes.length} convocados)
              </span>
            </div>
            <h3 className="text-base font-bold text-[#18235C] mt-1 font-serif">
              {capacitacion.titulo}
            </h3>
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

        {/* Barra de acciones: buscar, agregar manual, sincronizar cargos */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center bg-slate-50 p-3 rounded-xl border border-[#8FA7D6]/60">
          <div className="relative md:col-span-4">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#282829]" />
            <input
              type="text"
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              placeholder="Buscar colaborador o documento..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#8FA7D6] rounded-lg bg-white"
            />
          </div>

          <div className="flex gap-1.5 md:col-span-5">
            <select
              value={nuevoEmpleadoId}
              onChange={e => setNuevoEmpleadoId(e.target.value)}
              disabled={guardando || empleadosDisponibles.length === 0}
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-[#8FA7D6] rounded-lg bg-white text-[#18235C]"
            >
              <option value="">
                {empleadosDisponibles.length === 0
                  ? 'Todos los activos ya están convocados'
                  : 'Seleccionar colaborador para inscribir...'}
              </option>
              {empleadosDisponibles.map(emp => (
                <option key={emp.id} value={emp.id}>
                  {emp.nombre} — CC: {emp.documento || '—'}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAgregar}
              disabled={guardando || !nuevoEmpleadoId}
              className="px-2.5 py-1.5 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#00FF00]" />
              <span>Inscribir</span>
            </button>
          </div>

          <div className="md:col-span-3 flex justify-end">
            <button
              type="button"
              onClick={() => onSincronizarConvocados(capacitacion.id)}
              disabled={guardando}
              className="w-full md:w-auto px-2.5 py-1.5 bg-white hover:bg-slate-100 text-[#18235C] border border-[#8FA7D6] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Incorpora nuevos colaboradores activos que pertenezcan a los cargos asignados"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${guardando ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
            </button>
          </div>
        </div>

        {errorNota && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
            {errorNota}
          </div>
        )}

        <div className="border border-[#8FA7D6] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[640px]">
            <thead className="bg-[#18235C] text-white text-[11px]">
              <tr>
                <th className="p-2.5">Colaborador</th>
                <th className="p-2.5">Cargo</th>
                <th className="p-2.5 text-center">Asistencia</th>
                {conExamen && <th className="p-2.5 text-center">Calificación (%)</th>}
                <th className="p-2.5 text-center">Estado</th>
                <th className="p-2.5 text-right">Quitar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#8FA7D6]/40">
              {participantesFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={conExamen ? 6 : 5} className="p-6 text-center text-[#282829]">
                    No hay participantes registrados que coincidan con el filtro.
                  </td>
                </tr>
              ) : (
                participantesFiltrados.map(p => {
                  const emp = empleados.find(e => e.id === p.empleadoId);
                  const cargo = cargos.find(c => c.id === (p.cargoId || obtenerCargoIdEmpleado(emp)));
                  const aprobado = participanteEstaAprobado(p);
                  const notaActual = obtenerCalificacionParticipante(p);
                  const notaDraft = notasDraft[p.empleadoId] ?? '';
                  const cambioPendiente =
                    (notaDraft.trim() === '' && typeof notaActual === 'number') ||
                    (notaDraft.trim() !== '' && Number(notaDraft) !== notaActual);
                  const puedeRemover = !p.evaluacionPresentada && !aprobado;

                  return (
                    <tr key={p.empleadoId} className="hover:bg-slate-50">
                      <td className="p-2.5">
                        <div className="font-bold text-[#18235C]">{emp?.nombre || p.empleadoId}</div>
                        <div className="text-[10px] text-[#282829]">
                          CC: {emp?.documento || '—'}
                          {p.fechaAsistencia && ` • Asistió: ${p.fechaAsistencia}`}
                        </div>
                      </td>
                      <td className="p-2.5 text-[#282829]">{cargo?.nombre || emp?.laboral?.cargoNombre || '—'}</td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          disabled={guardando}
                          onClick={() => onToggleAsistencia(capacitacion.id, p.empleadoId)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                            p.asistenciaConfirmada
                              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {p.asistenciaConfirmada ? '✓ Asistió' : 'Pendiente'}
                        </button>
                      </td>
                      {conExamen && (
                        <td className="p-2.5">
                          <div className="flex items-center justify-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={notaDraft}
                              placeholder="0-100"
                              onChange={e =>
                                setNotasDraft(prev => ({ ...prev, [p.empleadoId]: e.target.value }))
                              }
                              className="w-16 px-1.5 py-1 border border-[#8FA7D6] rounded text-center text-xs font-bold bg-white"
                            />
                            <button
                              type="button"
                              disabled={guardando || !cambioPendiente}
                              onClick={() => handleGuardarNota(p)}
                              className={`p-1.5 rounded-lg border text-xs cursor-pointer transition-colors disabled:opacity-40 ${
                                cambioPendiente
                                  ? 'bg-[#18235C] text-white border-[#18235C]'
                                  : 'bg-slate-100 text-[#282829] border-[#8FA7D6]'
                              }`}
                              title="Guardar calificación"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                      <td className="p-2.5 text-center">
                        {!conExamen ? (
                          p.asistenciaConfirmada ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                              Acreditado
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#282829]/60">Pendiente</span>
                          )
                        ) : aprobado ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            Aprobado
                          </span>
                        ) : p.evaluacionPresentada ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                            No Aprobó
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#282829]/60">Sin Evaluar</span>
                        )}
                      </td>
                      <td className="p-2.5 text-right">
                        {confirmandoRemoverId === p.empleadoId ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={guardando}
                              onClick={async () => {
                                await onRemoverParticipante(capacitacion.id, p.empleadoId);
                                setConfirmandoRemoverId(null);
                              }}
                              className="px-2 py-0.5 bg-rose-600 text-white rounded text-[10px] font-bold cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmandoRemoverId(null)}
                              className="px-1.5 py-0.5 bg-slate-200 text-[#282829] rounded text-[10px] cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={guardando || !puedeRemover}
                            onClick={() => setConfirmandoRemoverId(p.empleadoId)}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            title={
                              puedeRemover
                                ? 'Retirar participante no evaluado'
                                : 'No se puede retirar un participante ya evaluado o certificado'
                            }
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[#8FA7D6]">
          <div className="text-[11px] text-[#282829] flex items-center gap-1.5">
            {guardando && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#18235C]" />}
            <span>
              {guardando ? 'Sincronizando cambios en la nube...' : 'Cada cambio se guarda automáticamente en la base de datos.'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[#18235C] text-white text-xs font-bold rounded-lg cursor-pointer hover:bg-[#101740]"
          >
            Listo / Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
