import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  PenTool,
  RotateCcw,
  ShieldCheck,
  X
} from 'lucide-react';
import {
  ConfiguracionEmpresa,
  Empleado,
  FirmaDigitalOtrosi,
  OtrosiContrato,
  UsuarioSistema
} from '../../types';
import { sanitizePreviewHtml } from '../../utils/htmlSanitizer';
import { generarHashSha256 } from '../../services/vinculacionService';
import { registrarCertificadoEmitido } from '../../services/verificacionCertificadosService';
import { generarPdfOtrosiVectorial } from '../../utils/otrosiPdfGenerator';
import {
  aplicarOtrosiAlExpediente,
  ETIQUETAS_TIPO_MODIFICACION
} from '../../utils/contratacionUtils';
import { CodigoQRVerificacion } from '../CodigoQRVerificacion';

interface ModalFirmaOtrosiProps {
  otrosi: OtrosiContrato;
  empleado?: Empleado;
  empresa?: ConfiguracionEmpresa;
  currentUser?: UsuarioSistema | null;
  esAdmin: boolean;
  esSoloLectura: boolean;
  onClose: () => void;
  onGuardarOtrosi: (otrosiActualizado: OtrosiContrato, opciones?: { soloFirmaTrabajador?: boolean }) => Promise<void>;
  onActualizarEmpleado?: (empleadoActualizado: Empleado) => Promise<void>;
}

interface StrokePoint {
  x: number;
  y: number;
}

const LOGICAL_W = 600;
const LOGICAL_H = 160;

export const ModalFirmaOtrosi: React.FC<ModalFirmaOtrosiProps> = ({
  otrosi,
  empleado,
  empresa,
  currentUser,
  esAdmin,
  esSoloLectura,
  onClose,
  onGuardarOtrosi,
  onActualizarEmpleado
}) => {
  const [ladoActivo, setLadoActivo] = useState<'empleador' | 'trabajador'>(
    esAdmin && !otrosi.firmaEmpleador ? 'empleador' : 'trabajador'
  );
  const [firmaEmpleadorLocal, setFirmaEmpleadorLocal] = useState<FirmaDigitalOtrosi | undefined>(
    otrosi.firmaEmpleador
  );
  const [firmaTrabajadorLocal, setFirmaTrabajadorLocal] = useState<FirmaDigitalOtrosi | undefined>(
    otrosi.firmaTrabajador
  );
  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [descargandoPdf, setDescargandoPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mensajeExito, setMensajeExito] = useState<string | null>(null);
  const [trazosCount, setTrazosCount] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<StrokePoint[][]>([]);
  const currentStrokeRef = useRef<StrokePoint[]>([]);
  const drawingRef = useRef(false);

  const redibujarCanvas = useCallback((trazos: StrokePoint[][], enCurso?: StrokePoint[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(LOGICAL_W * dpr);
    const h = Math.round(LOGICAL_H * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Línea base de firma
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(24, LOGICAL_H - 34);
    ctx.lineTo(LOGICAL_W - 24, LOGICAL_H - 34);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#18235C';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const todos = enCurso && enCurso.length > 0 ? [...trazos, enCurso] : trazos;
    for (const stroke of todos) {
      if (stroke.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i].x, stroke[i].y);
      }
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    redibujarCanvas(strokesRef.current);
  }, [ladoActivo, redibujarCanvas]);

  const obtenerPunto = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((e.clientY - rect.top) / rect.height) * LOGICAL_H
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (esSoloLectura) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = obtenerPunto(e);
    currentStrokeRef.current = [pt];
    redibujarCanvas(strokesRef.current, currentStrokeRef.current);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const pt = obtenerPunto(e);
    currentStrokeRef.current.push(pt);
    redibujarCanvas(strokesRef.current, currentStrokeRef.current);
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (currentStrokeRef.current.length > 0) {
      strokesRef.current = [...strokesRef.current, currentStrokeRef.current];
      currentStrokeRef.current = [];
      setTrazosCount(strokesRef.current.length);
      redibujarCanvas(strokesRef.current);
    }
  };

  const limpiarLienzo = () => {
    strokesRef.current = [];
    currentStrokeRef.current = [];
    setTrazosCount(0);
    redibujarCanvas([]);
  };

  const puedeFirmarLadoActivo = (() => {
    if (esSoloLectura) return false;
    if (otrosi.estado === 'Anulado') return false;
    if (ladoActivo === 'empleador') {
      return esAdmin && !firmaEmpleadorLocal;
    }
    return !firmaTrabajadorLocal && (otrosi.estado === 'Pendiente de Firma' || esAdmin);
  })();

  const handleRegistrarFirma = async () => {
    setError(null);
    setMensajeExito(null);

    if (!aceptaTerminos) {
      setError('Confirma la aceptación expresa de las cláusulas de este Otrosí antes de firmar.');
      return;
    }
    if (strokesRef.current.length === 0 || !canvasRef.current) {
      setError('Traza tu firma en el recuadro antes de confirmar.');
      return;
    }

    setGuardando(true);
    try {
      const firmaUrl = canvasRef.current.toDataURL('image/png');
      const ahora = new Date().toISOString();
      const snap = otrosi.snapshotDatos;

      const nuevaFirmaEmpleador =
        ladoActivo === 'empleador'
          ? {
              nombre: snap.empleadorRepLegal || currentUser?.nombre || 'Representante Legal',
              documento: snap.empleadorRepDoc || currentUser?.documento || '—',
              cargo: empresa?.representanteLegal?.cargo || 'Representante Legal',
              firmaUrl,
              fechaHora: ahora
            }
          : firmaEmpleadorLocal;

      const nuevaFirmaTrabajador =
        ladoActivo === 'trabajador'
          ? {
              nombre: snap.empleadoNombre,
              documento: `${snap.empleadoTipoDocumento} ${snap.empleadoDocumento}`,
              cargo: snap.empleadoCargoActual,
              firmaUrl,
              fechaHora: ahora
            }
          : firmaTrabajadorLocal;

      const ambasFirmadas = Boolean(nuevaFirmaEmpleador && nuevaFirmaTrabajador);
      const nuevoEstado = ambasFirmadas ? 'Firmado' : 'Pendiente de Firma';

      const cadenaHash = `${otrosi.codigoOtrosi}|${otrosi.codigoContratoBase}|${snap.empleadoDocumento}|${otrosi.fechaVigencia}|${nuevaFirmaEmpleador?.fechaHora || ''}|${nuevaFirmaTrabajador?.fechaHora || ''}`;
      const hash = await generarHashSha256(cadenaHash);

      let otrosiActualizado: OtrosiContrato = {
        ...otrosi,
        firmaEmpleador: nuevaFirmaEmpleador,
        firmaTrabajador: nuevaFirmaTrabajador,
        estado: nuevoEstado,
        hashSha256: hash,
        updatedAt: ahora
      };

      const esFirmaExclusivaTrabajador = !esAdmin && ladoActivo === 'trabajador';

      if (esFirmaExclusivaTrabajador) {
        await onGuardarOtrosi(otrosiActualizado, { soloFirmaTrabajador: true });
      } else {
        if (ambasFirmadas) {
          registrarCertificadoEmitido({
            codigoVerificacion: otrosi.codigoOtrosi,
            tipoDocumento: 'Otrosí Contractual',
            titularNombre: snap.empleadoNombre,
            titularDocumento: snap.empleadoDocumento,
            titularCargo: otrosi.cambios.nuevoCargoNombre || snap.empleadoCargoActual,
            fechaEmision: new Date().toLocaleDateString('es-CO', {
              year: 'numeric',
              month: 'long',
              day: 'numeric'
            }),
            fechaRegistroISO: ahora,
            emisorRazonSocial: snap.empleadorRazonSocial,
            emisorNit: snap.empleadorNit,
            firmanteNombre: snap.empleadorRepLegal,
            firmanteCargo: 'Representante Legal',
            hashIntegridad: hash,
            estado: 'VIGENTE_AUTENTICO'
          }).catch(() => {});
        }

        if (ambasFirmadas && !otrosiActualizado.aplicadoAlExpediente && empleado && onActualizarEmpleado) {
          const res = aplicarOtrosiAlExpediente(
            empleado,
            otrosiActualizado,
            currentUser?.nombre || 'Dirección de Gestión Humana'
          );
          await onActualizarEmpleado(res.empleadoActualizado);
          otrosiActualizado = res.otrosiActualizado;
        }

        await onGuardarOtrosi(otrosiActualizado);
      }

      setFirmaEmpleadorLocal(nuevaFirmaEmpleador);
      setFirmaTrabajadorLocal(nuevaFirmaTrabajador);
      limpiarLienzo();
      setAceptaTerminos(false);
      setMensajeExito(
        ambasFirmadas
          ? esFirmaExclusivaTrabajador
            ? 'Otrosí firmado. Gestión Humana finalizará la actualización automática del expediente.'
            : 'Otrosí firmado por ambas partes, certificado con SHA-256 y aplicado al expediente del colaborador.'
          : 'Firma registrada. El documento quedó pendiente de la segunda firma.'
      );
    } catch (err: any) {
      console.error('Error al firmar Otrosí:', err);
      setError(err?.message || 'No se pudo registrar la firma digital. Intenta nuevamente.');
    } finally {
      setGuardando(false);
    }
  };

  const handleDescargarPdf = async () => {
    setDescargandoPdf(true);
    try {
      const actual: OtrosiContrato = {
        ...otrosi,
        firmaEmpleador: firmaEmpleadorLocal,
        firmaTrabajador: firmaTrabajadorLocal,
        estado:
          firmaEmpleadorLocal && firmaTrabajadorLocal
            ? 'Firmado'
            : otrosi.estado
      };
      await generarPdfOtrosiVectorial(actual, empresa);
    } finally {
      setDescargandoPdf(false);
    }
  };

  const handleAplicarManual = async () => {
    if (!esAdmin || esSoloLectura || !empleado || !onActualizarEmpleado) return;
    if (otrosi.aplicadoAlExpediente || !(firmaEmpleadorLocal && firmaTrabajadorLocal)) return;
    setGuardando(true);
    setError(null);
    try {
      const base: OtrosiContrato = {
        ...otrosi,
        firmaEmpleador: firmaEmpleadorLocal,
        firmaTrabajador: firmaTrabajadorLocal,
        estado: 'Firmado'
      };
      const res = aplicarOtrosiAlExpediente(
        empleado,
        base,
        currentUser?.nombre || 'Dirección de Gestión Humana'
      );
      await onActualizarEmpleado(res.empleadoActualizado);
      await onGuardarOtrosi(res.otrosiActualizado);
      setMensajeExito(
        `Expediente actualizado automáticamente (${res.cambiosAplicados.length > 0 ? res.cambiosAplicados.join(' · ') : 'documento archivado'}).`
      );
    } catch (err: any) {
      setError(err?.message || 'No fue posible aplicar el Otrosí al expediente.');
    } finally {
      setGuardando(false);
    }
  };

  const ambasFirmasCompletas = Boolean(firmaEmpleadorLocal && firmaTrabajadorLocal);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#101740]/65 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Cabecera */}
        <div className="bg-[#18235C] text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold truncate">
              Otrosí {otrosi.codigoOtrosi}
            </h3>
            <p className="text-xs text-[#C7D4EC] truncate">
              {otrosi.empleadoNombre} · Contrato base {otrosi.codigoContratoBase} · Vigencia {otrosi.fechaVigencia}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDescargarPdf}
              disabled={descargandoPdf}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {descargandoPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Descargar PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="min-w-[38px] min-h-[38px] rounded-lg text-white/80 hover:text-white hover:bg-white/15 flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Contenido desplazable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {mensajeExito && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{mensajeExito}</span>
            </div>
          )}

          {esAdmin && ambasFirmasCompletas && !otrosi.aplicadoAlExpediente && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>
                Este Otrosí ya tiene ambas firmas y está pendiente de reflejar los cambios en el expediente laboral.
              </span>
              <button
                type="button"
                onClick={handleAplicarManual}
                disabled={guardando || esSoloLectura}
                className="px-3 py-1.5 rounded-lg bg-[#18235C] text-white font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                Aplicar al expediente ahora
              </button>
            </div>
          )}

          {/* Hoja carta con el texto legal */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 text-xs text-slate-600">
              <span>
                {otrosi.tiposModificacion.map(t => ETIQUETAS_TIPO_MODIFICACION[t]).join(' · ')}
              </span>
              <span className="tabular-nums font-mono text-[11px] text-slate-500">
                Emisión {otrosi.fechaEmision} · {otrosi.ciudadFirma}
              </span>
            </div>

            <div
              className="text-[13.5px] leading-[1.65] text-slate-800 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-[#18235C] [&_h2]:mb-3 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-[#18235C] [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6"
              dangerouslySetInnerHTML={{ __html: sanitizePreviewHtml(otrosi.contenidoHtml) }}
            />

            {/* Tarjetas de estado de firma */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200">
              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#18235C]">Por el Empleador</span>
                  <span className={firmaEmpleadorLocal ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                    {firmaEmpleadorLocal ? 'Firmado' : 'Pendiente'}
                  </span>
                </div>
                {firmaEmpleadorLocal ? (
                  <img
                    src={firmaEmpleadorLocal.firmaUrl}
                    alt="Firma del empleador"
                    className="h-16 w-full object-contain bg-white border border-slate-200 rounded"
                  />
                ) : (
                  <div className="h-16 flex items-center justify-center bg-white border border-dashed border-slate-300 rounded text-xs text-slate-400">
                    Sin firma registrada
                  </div>
                )}
                <div className="text-[11px] text-slate-600">
                  <div className="font-semibold text-slate-800">{firmaEmpleadorLocal?.nombre || otrosi.snapshotDatos.empleadorRepLegal}</div>
                  <div>{firmaEmpleadorLocal?.documento || otrosi.snapshotDatos.empleadorRepDoc}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#18235C]">Por la Persona Trabajadora</span>
                  <span className={firmaTrabajadorLocal ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                    {firmaTrabajadorLocal ? 'Firmado' : 'Pendiente'}
                  </span>
                </div>
                {firmaTrabajadorLocal ? (
                  <img
                    src={firmaTrabajadorLocal.firmaUrl}
                    alt="Firma del trabajador"
                    className="h-16 w-full object-contain bg-white border border-slate-200 rounded"
                  />
                ) : (
                  <div className="h-16 flex items-center justify-center bg-white border border-dashed border-slate-300 rounded text-xs text-slate-400">
                    Sin firma registrada
                  </div>
                )}
                <div className="text-[11px] text-slate-600">
                  <div className="font-semibold text-slate-800">{firmaTrabajadorLocal?.nombre || otrosi.snapshotDatos.empleadoNombre}</div>
                  <div>{firmaTrabajadorLocal?.documento || `${otrosi.snapshotDatos.empleadoTipoDocumento} ${otrosi.snapshotDatos.empleadoDocumento}`}</div>
                </div>
              </div>
            </div>

            {/* Bloque QR de autenticidad */}
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="shrink-0">
                <CodigoQRVerificacion
                  codigoVerificacion={otrosi.codigoOtrosi}
                  tipoDocumento="Otrosí Contractual"
                  titularNombre={otrosi.snapshotDatos.empleadoNombre}
                  titularDocumento={otrosi.snapshotDatos.empleadoDocumento}
                  hashSha256={otrosi.hashSha256}
                  size={74}
                />
              </div>
              <div className="text-xs text-slate-600 space-y-1 min-w-0">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#18235C]" />
                  <span>Validez electrónica Ley 527 de 1999</span>
                </div>
                <p className="font-mono text-[11px] text-slate-500 break-all">
                  {otrosi.hashSha256 ? `SHA-256: ${otrosi.hashSha256}` : 'El sello SHA-256 se calcula al registrar la firma digital.'}
                </p>
              </div>
            </div>
          </div>

          {/* Panel interactivo de firma */}
          {!esSoloLectura && !ambasFirmasCompletas && otrosi.estado !== 'Anulado' && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#18235C]">
                  <PenTool className="w-4 h-4" />
                  <span>Estampar Firma Digital</span>
                </div>

                {esAdmin && (
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setLadoActivo('empleador');
                        limpiarLienzo();
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                        ladoActivo === 'empleador' ? 'bg-white text-[#18235C] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Empleador {firmaEmpleadorLocal ? '✓' : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLadoActivo('trabajador');
                        limpiarLienzo();
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                        ladoActivo === 'trabajador' ? 'bg-white text-[#18235C] shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Trabajador {firmaTrabajadorLocal ? '✓' : ''}
                    </button>
                  </div>
                )}
              </div>

              {puedeFirmarLadoActivo ? (
                <>
                  <div className="border border-slate-300 rounded-lg overflow-hidden bg-white">
                    <canvas
                      ref={canvasRef}
                      onPointerDown={handlePointerDown}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      className="w-full h-36 sm:h-40 touch-none cursor-crosshair block"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Traza tu firma con el mouse o con el dedo ({trazosCount} trazo{trazosCount === 1 ? '' : 's'})</span>
                    <button
                      type="button"
                      onClick={limpiarLienzo}
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-[#18235C] font-medium cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Limpiar</span>
                    </button>
                  </div>

                  <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={aceptaTerminos}
                      onChange={e => setAceptaTerminos(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#18235C]"
                    />
                    <span>
                      Declaro haber leído íntegramente este Otrosí y acepto suscribirlo electrónicamente conforme a la Ley 527 de 1999 y al Código Sustantivo del Trabajo.
                    </span>
                  </label>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={handleRegistrarFirma}
                      disabled={guardando}
                      className="min-h-[40px] px-5 py-2 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {guardando && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>
                        {ladoActivo === 'empleador' ? 'Registrar Firma del Empleador' : 'Registrar Firma del Trabajador'}
                      </span>
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-600">
                  Este lado ya cuenta con firma registrada o aún no está habilitado para firma.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
