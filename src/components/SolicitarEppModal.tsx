import React, { useState } from 'react';
import { Empleado, ItemInventarioEPP, SolicitudEntregaEPP } from '../types';
import {
  HardHat,
  X,
  Send,
  AlertCircle,
  CheckCircle2,
  Package,
  Info
} from 'lucide-react';

interface ColaboradorBasicoEpp {
  id: string;
  nombre: string;
  documento?: string;
  cargoNombre?: string;
}

interface SolicitarEppModalProps {
  empleado: Empleado;
  inventarioEpp: ItemInventarioEPP[];
  empleadosDisponibles?: ColaboradorBasicoEpp[];
  puedeAsignarOtro?: boolean;
  onClose: () => void;
  onCrearSolicitud: (nueva: SolicitudEntregaEPP) => void;
}

export const SolicitarEppModal: React.FC<SolicitarEppModalProps> = ({
  empleado,
  inventarioEpp,
  empleadosDisponibles = [],
  puedeAsignarOtro = false,
  onClose,
  onCrearSolicitud
}) => {
  const [selectedEppId, setSelectedEppId] = useState<string>(inventarioEpp[0]?.id || '');
  const [selectedColaboradorId, setSelectedColaboradorId] = useState<string>(empleado?.id || '');
  const [usarManual, setUsarManual] = useState(false);
  const [nombreManual, setNombreManual] = useState('');
  const [cargoManual, setCargoManual] = useState('');
  const [motivo, setMotivo] = useState<SolicitudEntregaEPP['motivo']>('Dotación Periódica Obligatoria');
  const [talla, setTalla] = useState<string>('');
  const [cantidad, setCantidad] = useState<number>(1);
  const [observaciones, setObservaciones] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const selectedEpp = inventarioEpp.find(item => item.id === selectedEppId);
  const opcionesColaboradores: ColaboradorBasicoEpp[] = (() => {
    const map = new Map<string, ColaboradorBasicoEpp>();
    if (empleado?.id) {
      map.set(empleado.id, {
        id: empleado.id,
        nombre: empleado.nombre,
        documento: empleado.documento || empleado.codigo,
        cargoNombre: empleado.laboral?.cargoNombre || 'Colaborador / Operaciones'
      });
    }
    empleadosDisponibles.forEach(c => {
      if (c?.id && c?.nombre && !map.has(c.id)) {
        map.set(c.id, c);
      }
    });
    return Array.from(map.values());
  })();

  const colaboradorSeleccionado =
    opcionesColaboradores.find(c => c.id === selectedColaboradorId) ||
    opcionesColaboradores[0];

  // Set default size when EPP changes
  const handleEppChange = (eppId: string) => {
    setSelectedEppId(eppId);
    const item = inventarioEpp.find(i => i.id === eppId);
    if (item && item.tallasDisponibles && item.tallasDisponibles.length > 0) {
      setTalla(item.tallasDisponibles[0]);
    } else {
      setTalla('Única');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEpp) {
      setError('Por favor seleccione un elemento de protección del catálogo.');
      return;
    }

    const nombreDestino = usarManual
      ? nombreManual.trim()
      : (colaboradorSeleccionado?.nombre || empleado.nombre);
    if (!nombreDestino) {
      setError('Por favor indique el nombre del colaborador beneficiario.');
      return;
    }

    const idDestino = usarManual
      ? `ext-${Date.now()}`
      : (colaboradorSeleccionado?.id || empleado.id);
    const cargoDestino = usarManual
      ? (cargoManual.trim() || 'Colaborador / Operaciones')
      : (colaboradorSeleccionado?.cargoNombre || 'Colaborador / Operaciones');

    const nuevaSolicitud: SolicitudEntregaEPP = {
      id: `sol-epp-${Date.now()}`,
      empleadoId: idDestino,
      empleadoNombre: nombreDestino,
      cargoNombre: cargoDestino,
      eppId: selectedEpp.id,
      eppCodigo: selectedEpp.codigo,
      eppNombre: selectedEpp.nombre,
      eppCategoria: selectedEpp.categoria,
      talla: talla || (selectedEpp.tallasDisponibles?.[0] || 'Única'),
      cantidad: cantidad > 0 ? cantidad : 1,
      fechaSolicitud: new Date().toISOString().slice(0, 10),
      motivo,
      observacionesEmpleado: observaciones.trim() || 'Solicitud tramitada vía módulo de EPPs.',
      estado: 'Pendiente',
      firmaConformidadTrabajador: false
    };

    onCrearSolicitud(nuevaSolicitud);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl border border-[#8FA7D6] max-w-lg w-full overflow-hidden">
        {/* Header */}
        <div className="bg-[#FFFFFF] border-b border-[#8FA7D6] px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#18235C] text-white flex items-center justify-center">
              <HardHat className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold tracking-tight font-bold text-sm text-[#18235C]">
                Solicitar Elemento de Protección Personal (EPP)
              </h3>
              <p className="text-[10px] text-[#282829]">
                Colaborador: {empleado.nombre} • Cód/CC: {empleado.documento || empleado.codigo}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-[#282829] hover:text-[#18235C] rounded-lg hover:bg-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 bg-[#F3E3DE] border border-[#A8503E]/30 rounded-lg text-[#A8503E] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Beneficiario (selector habilitado para gestores de EPP) */}
          {puedeAsignarOtro && (
            <div className="p-3 bg-slate-50 border border-[#8FA7D6]/60 rounded-lg space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block font-semibold text-[#18235C]">
                  Colaborador Beneficiario *
                </label>
                <button
                  type="button"
                  onClick={() => setUsarManual(prev => !prev)}
                  className="text-[10px] font-bold text-[#18235C] underline cursor-pointer"
                >
                  {usarManual ? 'Elegir de la lista' : 'Ingresar otro colaborador'}
                </button>
              </div>
              {!usarManual ? (
                <select
                  value={selectedColaboradorId}
                  onChange={e => setSelectedColaboradorId(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#8FA7D6] rounded-lg text-xs text-[#18235C] focus:outline-none focus:ring-2 focus:ring-[#18235C]"
                >
                  {opcionesColaboradores.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}{c.documento ? ` — CC: ${c.documento}` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Nombre completo del colaborador *"
                    value={nombreManual}
                    onChange={e => setNombreManual(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#8FA7D6] rounded-lg text-xs text-[#18235C] focus:outline-none focus:ring-2 focus:ring-[#18235C]"
                  />
                  <input
                    type="text"
                    placeholder="Cargo / Área (opcional)"
                    value={cargoManual}
                    onChange={e => setCargoManual(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#8FA7D6] rounded-lg text-xs text-[#18235C] focus:outline-none focus:ring-2 focus:ring-[#18235C]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Select EPP */}
          <div>
            <label className="block font-semibold text-[#18235C] mb-1">
              Elemento Requerido (Catálogo de Inventario SST) *
            </label>
            <select
              value={selectedEppId}
              onChange={e => handleEppChange(e.target.value)}
              className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg text-xs text-[#18235C] focus:outline-none focus:ring-2 focus:ring-[#18235C]"
            >
              {inventarioEpp.map(item => (
                <option key={item.id} value={item.id}>
                  [{item.codigo}] {item.nombre} — {item.categoria} (Stock: {item.stockActual} {item.unidad})
                </option>
              ))}
            </select>
          </div>

          {/* Selected EPP Card Info */}
          {selectedEpp && (
            <div className="p-3 bg-[#FFFFFF] rounded-lg border border-[#8FA7D6] space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#18235C]">{selectedEpp.categoria}</span>
                <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                  selectedEpp.stockActual > selectedEpp.stockMinimo
                    ? 'bg-[#8FA7D6/20] text-[#18235C]'
                    : 'bg-[#F5EAD4] text-[#B5842A]'
                }`}>
                  Disponibles en Almacén: {selectedEpp.stockActual} {selectedEpp.unidad}
                </span>
              </div>
              <p className="text-[#282829]">{selectedEpp.descripcion}</p>
              <div className="text-[10px] text-[#8DA096]">
                Normativa técnica: <span className="font-mono text-[#18235C]">{selectedEpp.normaTecnica}</span>
              </div>
            </div>
          )}

          {/* Talla y Cantidad */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#18235C] mb-1">
                Talla o Especificación *
              </label>
              {selectedEpp && selectedEpp.tallasDisponibles && selectedEpp.tallasDisponibles.length > 1 ? (
                <select
                  value={talla || selectedEpp.tallasDisponibles[0]}
                  onChange={e => setTalla(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg text-xs text-[#18235C] focus:outline-none focus:ring-2 focus:ring-[#18235C]"
                >
                  {selectedEpp.tallasDisponibles.map(t => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={talla || selectedEpp?.tallasDisponibles?.[0] || 'Ajustable'}
                  onChange={e => setTalla(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg text-xs text-[#18235C]"
                />
              )}
            </div>

            <div>
              <label className="block font-semibold text-[#18235C] mb-1">
                Cantidad Solicitada *
              </label>
              <input
                type="number"
                min="1"
                max="5"
                value={cantidad}
                onChange={e => setCantidad(parseInt(e.target.value) || 1)}
                className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg text-xs text-[#18235C] focus:outline-none focus:ring-2 focus:ring-[#18235C]"
              />
            </div>
          </div>

          {/* Motivo de la Solicitud */}
          <div>
            <label className="block font-semibold text-[#18235C] mb-1">
              Motivo de la Solicitud *
            </label>
            <select
              value={motivo}
              onChange={e => setMotivo(e.target.value as any)}
              className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg text-xs text-[#18235C] focus:outline-none focus:ring-2 focus:ring-[#18235C]"
            >
              <option value="Dotación Periódica Obligatoria">Dotación Periódica Obligatoria (CST Art. 230)</option>
              <option value="Desgaste Normal / Fin Vida Útil">Desgaste Normal / Fin de Vida Útil Recomendada</option>
              <option value="Deterioro / Accidente Operativo">Deterioro / Daño Ocurrido en Operación</option>
              <option value="Pérdida o Extravío Reportado">Pérdida o Extravío Justificado</option>
              <option value="Nuevo Ingreso o Cambio de Cargo">Nuevo Requerimiento por Actividad / Riesgo</option>
            </select>
          </div>

          {/* Observaciones */}
          <div>
            <label className="block font-semibold text-[#18235C] mb-1">
              Observaciones o Justificación Detallada
            </label>
            <textarea
              rows={3}
              value={observaciones}
              onChange={e => setObservaciones(e.target.value)}
              placeholder="Describa el estado actual del equipo anterior o la necesidad específica de campo..."
              className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#8FA7D6] rounded-lg text-xs text-[#18235C] focus:outline-none focus:ring-2 focus:ring-[#18235C]"
            />
          </div>

          {/* Compliance Notice */}
          <div className="flex items-start gap-2 p-2.5 bg-[#FFFFFF] rounded-lg border border-[#8FA7D6] text-[11px] text-[#282829]">
            <Info className="w-3.5 h-3.5 text-[#18235C] shrink-0 mt-0.5" />
            <span>
              Su solicitud será radicada en el módulo de SG-SST para alistamiento en almacén y citación para entrega oficial.
            </span>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#8FA7D6]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white border border-[#8FA7D6] rounded-lg text-xs font-semibold text-[#282829] hover:bg-[#FFFFFF]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-[#18235C] hover:bg-[#101740] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Radicar Solicitud de EPP</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
