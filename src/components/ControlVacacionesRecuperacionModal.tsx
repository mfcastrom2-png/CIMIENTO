import React, { useEffect, useState } from 'react';
import {
  ControlVacacionesEmpleado,
  Empleado,
  Solicitud,
  SolicitudVacacionDetalle,
  SaldoInicialEmpleadoNomina
} from '../types';
import {
  escanearFuentesVacacionesFB,
  guardarVacacionesLoteFB
} from '../lib/firebase';
import {
  deduplicarSolicitudesVacaciones,
  esSolicitudVacacionMock,
  extraerEventosVacacionesAuditoria,
  extraerSolicitudesDesdeHistorialLaboral,
  fusionarControlesVacaciones,
  fusionarHistorialVacaciones,
  reconstruirControlDesdeSaldoInicial,
  EventoAuditoriaResumenVacaciones
} from '../utils/vacacionesUtils';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSearch,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X
} from 'lucide-react';

interface PropuestaSaldoRecuperado {
  empleadoId: string;
  empleadoNombre: string;
  documento: string;
  fechaCorte: string;
  diasCausadosAlCorte: number;
  pendientesReportados: number;
  diasDisfrutadosReconstruidos: number;
  control: ControlVacacionesEmpleado;
}

interface ControlVacacionesRecuperacionModalProps {
  open: boolean;
  onClose: () => void;
  empleados: Empleado[];
  controlesActuales: ControlVacacionesEmpleado[];
  solicitudesActuales: SolicitudVacacionDetalle[];
  solicitudesGenerales: Solicitud[];
  calcularDiasLaboradosFn: (fechaIngreso: string, fechaCorte?: string) => number;
  parseSalarioNumericoFn: (salario: number | string | undefined) => number;
  onAplicarRestauracion: (
    solicitudesRestauradas: SolicitudVacacionDetalle[],
    controlesRestaurados: ControlVacacionesEmpleado[],
    resumenMensaje: string
  ) => void;
}

export function ControlVacacionesRecuperacionModal({
  open,
  onClose,
  empleados,
  controlesActuales,
  solicitudesActuales,
  solicitudesGenerales,
  calcularDiasLaboradosFn,
  parseSalarioNumericoFn,
  onAplicarRestauracion
}: ControlVacacionesRecuperacionModalProps) {
  const [escaneando, setEscaneando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [erroresFuentes, setErroresFuentes] = useState<string[]>([]);

  const [conteos, setConteos] = useState({
    vacacionesNube: 0,
    controlesNube: 0,
    solicitudesGen: 0,
    saldosIniciales: 0,
    historialLaboral: 0,
    auditoria: 0,
    locales: 0
  });

  const [solicitudesRecuperables, setSolicitudesRecuperables] = useState<SolicitudVacacionDetalle[]>([]);
  const [saldosRecuperables, setSaldosRecuperables] = useState<PropuestaSaldoRecuperado[]>([]);
  const [controlesNubeRaw, setControlesNubeRaw] = useState<ControlVacacionesEmpleado[]>([]);
  const [eventosAuditoria, setEventosAuditoria] = useState<EventoAuditoriaResumenVacaciones[]>([]);
  const [incluirHistorialLaboral, setIncluirHistorialLaboral] = useState(true);
  const [incluirSaldosIniciales, setIncluirSaldosIniciales] = useState(true);
  const [solicitudesHistorialLab, setSolicitudesHistorialLab] = useState<SolicitudVacacionDetalle[]>([]);

  const ejecutarEscaneo = async () => {
    setEscaneando(true);
    setErrorMsg(null);
    setErroresFuentes([]);

    try {
      const res = await escanearFuentesVacacionesFB();
      setErroresFuentes(res.erroresPorFuente);

      // Locales aún presentes en este navegador (sin demos)
      let localesValidas: SolicitudVacacionDetalle[] = [];
      if (typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem('bgroup_vacaciones_solicitudes');
          const parsed = raw ? JSON.parse(raw) : [];
          if (Array.isArray(parsed)) {
            localesValidas = deduplicarSolicitudesVacaciones(parsed).filter(
              s => s?.id && !esSolicitudVacacionMock(s.id)
            );
          }
        } catch {}
      }

      // Historial laboral de los expedientes
      const desdeHistorialLab = extraerSolicitudesDesdeHistorialLaboral(empleados);
      setSolicitudesHistorialLab(desdeHistorialLab);

      // Auditoría (solo lectura)
      const audVac = extraerEventosVacacionesAuditoria(res.eventosAuditoria);
      setEventosAuditoria(audVac);

      // Combinar fuentes de solicitudes reales (sin incluir historial laboral opcional aún)
      const baseGenerales = [...res.solicitudesGeneralesVac, ...solicitudesGenerales];
      const fusionadasBase = fusionarHistorialVacaciones(
        [...solicitudesActuales.filter(s => !esSolicitudVacacionMock(s.id)), ...localesValidas],
        res.vacacionesSolicitudes,
        baseGenerales,
        empleados
      );

      setSolicitudesRecuperables(fusionadasBase);
      setControlesNubeRaw(res.vacacionesControles);

      // Mapear saldos iniciales desde /saldos_iniciales y emp.saldoInicial
      const saldosPorDoc = new Map<string, SaldoInicialEmpleadoNomina>();
      res.saldosIniciales.forEach(s => {
        const key = (s.documento || '').replace(/\D/g, '');
        if (key) saldosPorDoc.set(key, s);
      });
      empleados.forEach(emp => {
        if (emp.saldoInicial) {
          const key = (emp.documento || '').replace(/\D/g, '');
          if (key && !saldosPorDoc.has(key)) {
            saldosPorDoc.set(key, emp.saldoInicial);
          }
        }
      });

      const propuestas: PropuestaSaldoRecuperado[] = [];
      for (const emp of empleados) {
        const docLimpio = (emp.documento || '').replace(/\D/g, '');
        const saldo = saldosPorDoc.get(docLimpio) ||
          res.saldosIniciales.find(s => s.empleadoId && s.empleadoId === emp.id);
        if (!saldo || saldo.vacacionesDiasPendientes === undefined || saldo.vacacionesDiasPendientes === null) {
          continue;
        }
        const ctrlBase = controlesActuales.find(c => c.empleadoId === emp.id);
        if (!ctrlBase) continue;
        const salarioNum = parseSalarioNumericoFn(emp.contrato?.salario);
        const rec = reconstruirControlDesdeSaldoInicial(
          ctrlBase,
          saldo,
          salarioNum,
          calcularDiasLaboradosFn
        );
        propuestas.push({
          empleadoId: emp.id,
          empleadoNombre: emp.nombre,
          documento: emp.documento,
          fechaCorte: rec.fechaCorte,
          diasCausadosAlCorte: rec.diasCausadosAlCorte,
          pendientesReportados: rec.pendientesReportados,
          diasDisfrutadosReconstruidos: rec.diasDisfrutadosReconstruidos,
          control: rec.control
        });
      }
      setSaldosRecuperables(propuestas);

      setConteos({
        vacacionesNube: res.vacacionesSolicitudes.length,
        controlesNube: res.vacacionesControles.length,
        solicitudesGen: res.solicitudesGeneralesVac.length,
        saldosIniciales: propuestas.length,
        historialLaboral: desdeHistorialLab.length,
        auditoria: audVac.length,
        locales: localesValidas.length
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo completar el escaneo de la base de datos.');
    } finally {
      setEscaneando(false);
    }
  };

  useEffect(() => {
    if (open) {
      ejecutarEscaneo();
    }
  }, [open]);

  if (!open) return null;

  const solicitudesFinalesARestaurar = deduplicarSolicitudesVacaciones([
    ...solicitudesRecuperables,
    ...(incluirHistorialLaboral ? solicitudesHistorialLab : [])
  ]);

  const controlesFinalesARestaurar = (() => {
    let base = fusionarControlesVacaciones(controlesActuales, controlesNubeRaw);
    if (incluirSaldosIniciales && saldosRecuperables.length > 0) {
      const map = new Map(base.map(c => [c.empleadoId, c]));
      for (const prop of saldosRecuperables) {
        const existing = map.get(prop.empleadoId);
        // No sobrescribir si ya existe un saldo disfrutado mayor cargado desde la nube
        if (!existing || prop.diasDisfrutadosReconstruidos >= existing.diasDisfrutadosAcumulados) {
          map.set(prop.empleadoId, prop.control);
        }
      }
      base = Array.from(map.values());
    }
    return base;
  })();

  const hayAlgoParaRestaurar =
    solicitudesFinalesARestaurar.length > 0 ||
    controlesNubeRaw.length > 0 ||
    (incluirSaldosIniciales && saldosRecuperables.length > 0);

  const handleConfirmarRestauracion = async () => {
    setGuardando(true);
    setErrorMsg(null);
    try {
      const controlesParaSubir = incluirSaldosIniciales
        ? controlesFinalesARestaurar.filter(
            c =>
              controlesNubeRaw.some(n => n.empleadoId === c.empleadoId) ||
              saldosRecuperables.some(p => p.empleadoId === c.empleadoId)
          )
        : controlesNubeRaw;

      await guardarVacacionesLoteFB(solicitudesFinalesARestaurar, controlesParaSubir);

      onAplicarRestauracion(
        solicitudesFinalesARestaurar,
        controlesFinalesARestaurar,
        `Restauración completada: ${solicitudesFinalesARestaurar.length} solicitud(es) y ${controlesParaSubir.length} saldo(s) respaldados en la nube.`
      );
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar la restauración en Cloud Firestore.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#18235C]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-[#8FA7D6]/40 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#18235C] text-white px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[#00FF00] text-[11px] font-semibold uppercase tracking-wide">
              <Database className="w-3.5 h-3.5" />
              Auditoría y Recuperación de Vacaciones
            </div>
            <h3 className="text-base sm:text-lg font-bold mt-0.5">
              Revisar y Restaurar Historial desde la Base de Datos
            </h3>
            <p className="text-xs text-white/75 mt-0.5">
              Escanea únicamente datos reales existentes en Cloud Firestore y en este navegador. No genera ni inventa registros ficticios.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Cerrar ventana"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {escaneando ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-[#18235C]">
              <Loader2 className="w-8 h-8 animate-spin" />
              <p className="font-semibold text-sm">Escaneando fuentes reales en Cloud Firestore…</p>
              <p className="text-xs text-[#282829]/60">
                Consultando vacaciones, solicitudes, saldos iniciales, bitácoras laborales y auditoría.
              </p>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {erroresFuentes.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    No se pudieron leer las siguientes fuentes: <strong>{erroresFuentes.join(', ')}</strong>. Verifica tu sesión de administrador.
                  </span>
                </div>
              )}

              {/* Resumen de conteos reales */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {[
                  { label: 'Nube (/vacaciones)', val: conteos.vacacionesNube },
                  { label: 'Saldos nube', val: conteos.controlesNube },
                  { label: 'Solicitudes (/solicitudes)', val: conteos.solicitudesGen },
                  { label: 'Saldos iniciales', val: conteos.saldosIniciales },
                  { label: 'Bitácora laboral', val: conteos.historialLaboral },
                  { label: 'Auditoría', val: conteos.auditoria }
                ].map(item => (
                  <div
                    key={item.label}
                    className={`p-3 rounded-xl border text-center ${
                      item.val > 0
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="text-lg font-bold tabular-nums">{item.val}</div>
                    <div className="text-[10px] font-medium leading-tight mt-0.5">{item.label}</div>
                  </div>
                ))}
              </div>

              {/* Solicitudes recuperables */}
              <div className="border border-[#8FA7D6]/30 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 border-b border-[#8FA7D6]/20 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#18235C] flex items-center gap-1.5">
                    <History className="w-4 h-4" />
                    Solicitudes y Periodos Recuperables ({solicitudesFinalesARestaurar.length})
                  </span>
                  {solicitudesHistorialLab.length > 0 && (
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#18235C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={incluirHistorialLaboral}
                        onChange={e => setIncluirHistorialLaboral(e.target.checked)}
                        className="rounded border-[#8FA7D6]"
                      />
                      Incluir {solicitudesHistorialLab.length} evento(s) de bitácora laboral
                    </label>
                  )}
                </div>
                {solicitudesFinalesARestaurar.length === 0 ? (
                  <div className="p-4 text-center text-[#282829]/65">
                    No se encontraron solicitudes detalladas reales en la nube ni en este navegador.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                    {solicitudesFinalesARestaurar.map(sol => (
                      <div key={sol.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-[#18235C] truncate">{sol.empleadoNombre}</div>
                          <div className="text-[11px] text-[#282829]/65 tabular-nums">
                            {sol.id} · {sol.fechaInicio} → {sol.fechaFin} ({sol.diasHabiles} d háb.) · Periodo {sol.periodoCorrespondiente}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#8FA7D6]/15 text-[#18235C] border border-[#8FA7D6]/30">
                          {sol.estado}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Reconstrucción desde saldos iniciales */}
              {saldosRecuperables.length > 0 && (
                <div className="border border-[#8FA7D6]/30 rounded-xl overflow-hidden">
                  <div className="bg-slate-50 px-4 py-2.5 border-b border-[#8FA7D6]/20 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#18235C] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      Saldos Reconstruibles desde Cortes Iniciales ({saldosRecuperables.length})
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#18235C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={incluirSaldosIniciales}
                        onChange={e => setIncluirSaldosIniciales(e.target.checked)}
                        className="rounded border-[#8FA7D6]"
                      />
                      Aplicar saldos reconstruidos
                    </label>
                  </div>
                  <div className="max-h-44 overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-[#18235C] font-semibold border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2">Colaborador</th>
                          <th className="px-3 py-2">Corte</th>
                          <th className="px-3 py-2 text-right">Causados al corte</th>
                          <th className="px-3 py-2 text-right">Pend. reportados</th>
                          <th className="px-3 py-2 text-right">Disfrutados calc.</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {saldosRecuperables.map(item => (
                          <tr key={item.empleadoId}>
                            <td className="px-3 py-2 font-semibold text-[#18235C]">{item.empleadoNombre}</td>
                            <td className="px-3 py-2">{item.fechaCorte}</td>
                            <td className="px-3 py-2 text-right">{item.diasCausadosAlCorte} d</td>
                            <td className="px-3 py-2 text-right">{item.pendientesReportados} d</td>
                            <td className="px-3 py-2 text-right font-bold text-emerald-700">
                              {item.diasDisfrutadosReconstruidos} d
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Trazabilidad en auditoría (solo lectura) */}
              <div className="border border-[#8FA7D6]/30 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 border-b border-[#8FA7D6]/20 font-bold text-[#18235C] flex items-center gap-1.5">
                  <FileSearch className="w-4 h-4" />
                  Registros encontrados en Auditoría (solo lectura, {eventosAuditoria.length})
                </div>
                {eventosAuditoria.length === 0 ? (
                  <div className="p-4 text-center text-[#282829]/65">
                    No se encontraron eventos previos de vacaciones en la bitácora de auditoría.
                  </div>
                ) : (
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                    {eventosAuditoria.map(ev => (
                      <div key={ev.id} className="px-4 py-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-[#18235C]">{ev.accion} · {ev.entidadId}</span>
                          <span className="text-[#282829]/55 tabular-nums">{(ev.timestamp || '').replace('T', ' ').slice(0, 16)}</span>
                        </div>
                        <p className="text-[11px] text-[#282829]/80 mt-0.5">{ev.detalle}</p>
                        <p className="text-[10px] text-[#282829]/50">Por: {ev.usuarioNombre}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!hayAlgoParaRestaurar && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    No se hallaron periodos detallados respaldados en la nube
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Antes de esta actualización, los periodos y saldos editados directamente en el cuadro de vacaciones solo se guardaban en la memoria local del navegador. Si esa memoria fue limpiada o se cambió de navegador/URL y no existen registros en <strong>/solicitudes</strong> ni en <strong>/saldos_iniciales</strong>, deberán registrarse manualmente desde <strong>Matriz de Saldos → Editar</strong> o <strong>+ Nueva Solicitud</strong>, donde ahora sí quedarán guardados permanentemente en Cloud Firestore.
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-[#8FA7D6]/20 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={ejecutarEscaneo}
            disabled={escaneando || guardando}
            className="px-3 py-2 text-xs font-semibold text-[#18235C] bg-white hover:bg-slate-100 border border-[#8FA7D6]/40 rounded-lg flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${escaneando ? 'animate-spin' : ''}`} />
            Volver a escanear
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={guardando}
              className="px-3.5 py-2 text-xs font-semibold text-[#282829] bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={handleConfirmarRestauracion}
              disabled={escaneando || guardando || !hayAlgoParaRestaurar}
              className="px-4 py-2 text-xs font-bold text-white bg-[#18235C] hover:bg-[#18235C]/90 rounded-lg flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {guardando ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : hayAlgoParaRestaurar ? (
                <RotateCcw className="w-3.5 h-3.5 text-[#00FF00]" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              {guardando ? 'Restaurando en la nube…' : 'Restaurar y Respaldar en la Nube'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
