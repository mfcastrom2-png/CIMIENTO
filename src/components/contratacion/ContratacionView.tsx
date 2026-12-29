import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  History,
  Info,
  Loader2,
  PenTool,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  Ban
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import {
  AreaOrganizacion,
  CambiosEstructuradosOtrosi,
  Cargo,
  ConfiguracionEmpresa,
  Empleado,
  EstadoOtrosi,
  OtrosiContrato,
  PlantillaContratoLaboral,
  Role,
  TipoModificacionOtrosi,
  TipoPlantillaContrato,
  UsuarioSistema
} from '../../types';
import { JORNADAS_LABORALES, MODALIDADES_TRABAJO, TIPOS_CONTRATO_COLOMBIA } from '../../data/colombiaData';
import { uid } from '../../data/initialData';
import {
  db,
  eliminarOtrosiContratoFB,
  guardarOtrosiContratoFB,
  guardarPlantillaContratoFB,
  obtenerOtrosiContratosFB,
  obtenerPlantillasContratoFB
} from '../../lib/firebase';
import { esPerfilSoloLectura } from '../../utils/soloLecturaUtils';
import { sanitizePreviewHtml } from '../../utils/htmlSanitizer';
import {
  aplicarOtrosiAlExpediente,
  CATALOGO_VARIABLES_CONTRATO,
  construirMapaVariablesEjemplo,
  construirSnapshotDatosOtrosi,
  ETIQUETAS_TIPO_MODIFICACION,
  ETIQUETAS_TIPO_PLANTILLA,
  evaluarAlertasLegalesContrato,
  evaluarAlertasLegalesOtrosi,
  extraerVariablesUsadas,
  formatearMonedaCOP,
  generarBorradorOtrosiHtml,
  generarCodigoOtrosi,
  generarPlantillaBasePorTipo,
  obtenerPlantillasBasePorDefecto,
  obtenerSiguienteConsecutivoOtrosi,
  renderizarPlantillaConDatos
} from '../../utils/contratacionUtils';
import {
  generarPdfDocumentoLegalHtml,
  generarPdfOtrosiVectorial
} from '../../utils/otrosiPdfGenerator';
import { RichTextLegalEditor } from './RichTextLegalEditor';
import { ModalFirmaOtrosi } from './ModalFirmaOtrosi';

interface ContratacionViewProps {
  empleados: Empleado[];
  cargos: Cargo[];
  areas: AreaOrganizacion[];
  empresa?: ConfiguracionEmpresa;
  currentUser?: UsuarioSistema | null;
  userRole: Role;
  onUpdateEmpleado: (empleado: Empleado) => Promise<void> | void;
}

const TIPOS_PLANTILLA: TipoPlantillaContrato[] = ['fijo', 'indefinido', 'obra_labor'];
const TODOS_TIPOS_MODIFICACION: TipoModificacionOtrosi[] = [
  'salario',
  'cargo',
  'jornada',
  'modalidad',
  'lugar_trabajo',
  'prorroga',
  'tipo_contrato',
  'clausula_especial'
];

export const ContratacionView: React.FC<ContratacionViewProps> = ({
  empleados,
  cargos,
  areas,
  empresa,
  currentUser,
  userRole,
  onUpdateEmpleado
}) => {
  const esSoloLectura = esPerfilSoloLectura(currentUser);
  const esAdmin =
    !esSoloLectura &&
    (currentUser?.rol === 'superadmin' || currentUser?.rol === 'admin_gh') &&
    userRole !== 'empleado';
  const esVistaColaborador = !esSoloLectura && !esAdmin;

  const [tabActivo, setTabActivo] = useState<'plantillas' | 'generar' | 'historial'>(
    esVistaColaborador ? 'historial' : 'plantillas'
  );
  const [cargando, setCargando] = useState(true);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error' | 'info'; texto: string } | null>(null);

  // Estado de plantillas de contrato
  const [plantillas, setPlantillas] = useState<Record<TipoPlantillaContrato, PlantillaContratoLaboral>>(
    () => obtenerPlantillasBasePorDefecto()
  );
  const [tipoPlantillaActiva, setTipoPlantillaActiva] = useState<TipoPlantillaContrato>('fijo');
  const [tituloPlantilla, setTituloPlantilla] = useState('');
  const [htmlPlantilla, setHtmlPlantilla] = useState('');
  const [modoMovilPlantilla, setModoMovilPlantilla] = useState<'editor' | 'preview'>('editor');
  const [guardandoPlantilla, setGuardandoPlantilla] = useState(false);

  // Estado de Otrosí
  const [otrosies, setOtrosies] = useState<OtrosiContrato[]>([]);
  const [otrosiEnEdicionId, setOtrosiEnEdicionId] = useState<string | null>(null);
  const [empleadoSeleccionadoId, setEmpleadoSeleccionadoId] = useState<string>('');
  const [fechaVigencia, setFechaVigencia] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [ciudadFirma, setCiudadFirma] = useState<string>(empresa?.contacto?.ciudad || 'Bogotá D.C.');
  const [motivoOtrosi, setMotivoOtrosi] = useState<string>('');
  const [tiposModificacion, setTiposModificacion] = useState<TipoModificacionOtrosi[]>(['salario']);
  const [cambios, setCambios] = useState<CambiosEstructuradosOtrosi>({});
  const [htmlOtrosi, setHtmlOtrosi] = useState<string>('');
  const [htmlOtrosiModificadoManual, setHtmlOtrosiModificadoManual] = useState(false);
  const [guardandoOtrosi, setGuardandoOtrosi] = useState(false);

  // Filtros de historial
  const [busquedaHistorial, setBusquedaHistorial] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<'todos' | EstadoOtrosi>('todos');
  const [otrosiEnModalFirma, setOtrosiEnModalFirma] = useState<OtrosiContrato | null>(null);

  const empleadosActivos = useMemo(() => {
    return empleados.filter(
      e => e.activo !== false && e.estadoLaboral !== 'retirado' && e.estadoLaboral !== 'Retirado'
    );
  }, [empleados]);

  const empleadoPropio = useMemo(() => {
    if (!currentUser) return null;
    return (
      empleados.find(e => currentUser.empleadoId && e.id === currentUser.empleadoId) ||
      empleados.find(e => currentUser.documento && e.documento === currentUser.documento) ||
      null
    );
  }, [empleados, currentUser]);

  // Carga inicial desde Firestore
  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      setCargando(true);
      try {
        const [plantillasRemotas, otrosiesRes] = await Promise.all([
          obtenerPlantillasContratoFB(),
          obtenerOtrosiContratosFB(
            esVistaColaborador && empleadoPropio?.id
              ? { empleadoIdSoloPropio: empleadoPropio.id }
              : undefined
          )
        ]);
        if (!activo) return;
        const base = obtenerPlantillasBasePorDefecto();
        setPlantillas(prev => ({
          fijo: plantillasRemotas.fijo || prev.fijo || base.fijo,
          indefinido: plantillasRemotas.indefinido || prev.indefinido || base.indefinido,
          obra_labor: plantillasRemotas.obra_labor || prev.obra_labor || base.obra_labor
        }));
        if (otrosiesRes.ok) {
          setOtrosies(prev => {
            if (otrosiesRes.items.length === 0 && prev.length > 0) return prev;
            const map = new Map<string, OtrosiContrato>();
            otrosiesRes.items.forEach(item => map.set(item.id, item));
            prev.forEach(item => {
              if (!map.has(item.id)) map.set(item.id, item);
            });
            return Array.from(map.values()).sort((a, b) =>
              (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
            );
          });
        }
      } catch (err) {
        console.warn('Error cargando módulo de contratación:', err);
      } finally {
        if (activo) setCargando(false);
      }
    };
    cargar();
    return () => {
      activo = false;
    };
  }, [esVistaColaborador, empleadoPropio?.id]);

  // Sincronizar editor al cambiar de tipo de plantilla
  useEffect(() => {
    const p = plantillas[tipoPlantillaActiva];
    if (p) {
      setTituloPlantilla(p.titulo);
      setHtmlPlantilla(p.contenidoHtml);
    }
  }, [tipoPlantillaActiva, plantillas]);

  // Preseleccionar primer empleado activo para el generador de Otrosí
  useEffect(() => {
    if (!empleadoSeleccionadoId && empleadosActivos.length > 0 && !esVistaColaborador) {
      setEmpleadoSeleccionadoId(empleadosActivos[0].id);
    }
  }, [empleadosActivos, empleadoSeleccionadoId, esVistaColaborador]);

  const empleadoSeleccionado = useMemo(
    () => empleados.find(e => e.id === empleadoSeleccionadoId) || null,
    [empleados, empleadoSeleccionadoId]
  );

  const snapshotActual = useMemo(() => {
    if (!empleadoSeleccionado) return null;
    const cargoObj = cargos.find(c => c.id === empleadoSeleccionado.cargoId);
    const areaObj = areas.find(a => a.id === (empleadoSeleccionado.areaId || empleadoSeleccionado.laboral?.areaId));
    return construirSnapshotDatosOtrosi(
      empleadoSeleccionado,
      empresa,
      cargoObj?.nombre,
      areaObj?.nombre
    );
  }, [empleadoSeleccionado, empresa, cargos, areas]);

  // Regenerar borrador automático del Otrosí cuando cambien datos (si no ha sido editado a mano o está vacío)
  useEffect(() => {
    if (!snapshotActual || otrosiEnEdicionId || htmlOtrosiModificadoManual) return;
    const consecutivo = obtenerSiguienteConsecutivoOtrosi(otrosies);
    const codigo = generarCodigoOtrosi(consecutivo);
    const borrador = generarBorradorOtrosiHtml({
      codigoOtrosi: codigo,
      snapshot: snapshotActual,
      tiposModificacion,
      cambios,
      fechaVigencia,
      ciudadFirma,
      motivo: motivoOtrosi
    });
    setHtmlOtrosi(borrador);
  }, [snapshotActual, tiposModificacion, cambios, fechaVigencia, ciudadFirma, motivoOtrosi, otrosiEnEdicionId, htmlOtrosiModificadoManual, otrosies]);

  const mostrarAviso = (tipo: 'ok' | 'error' | 'info', texto: string) => {
    setAviso({ tipo, texto });
    window.setTimeout(() => {
      setAviso(prev => (prev?.texto === texto ? null : prev));
    }, 5500);
  };

  // Vista previa de plantilla con datos de ejemplo
  const htmlPreviewPlantilla = useMemo(() => {
    const vars = construirMapaVariablesEjemplo(empresa);
    const tipoLabel = ETIQUETAS_TIPO_PLANTILLA[tipoPlantillaActiva].label;
    return renderizarPlantillaConDatos(htmlPlantilla, {
      ...vars,
      tipo_contrato: tipoLabel
    });
  }, [htmlPlantilla, empresa, tipoPlantillaActiva]);

  const alertasPlantilla = useMemo(() => {
    return evaluarAlertasLegalesContrato({
      tipoContrato: ETIQUETAS_TIPO_PLANTILLA[tipoPlantillaActiva].label,
      salarioBasico: 0,
      duracionMeses: tipoPlantillaActiva === 'fijo' ? 12 : undefined,
      periodoPruebaDias: 60
    });
  }, [tipoPlantillaActiva]);

  const alertasOtrosi = useMemo(() => {
    if (!snapshotActual) return [];
    return evaluarAlertasLegalesOtrosi({
      snapshot: snapshotActual,
      tiposModificacion,
      cambios
    });
  }, [snapshotActual, tiposModificacion, cambios]);

  const handleGuardarPlantilla = async () => {
    if (!esAdmin || esSoloLectura) return;
    setGuardandoPlantilla(true);
    try {
      const actual = plantillas[tipoPlantillaActiva];
      const limpio = sanitizePreviewHtml(htmlPlantilla);
      const actualizada: PlantillaContratoLaboral = {
        ...actual,
        titulo: tituloPlantilla.trim() || actual.titulo,
        contenidoHtml: limpio,
        variablesUsadas: extraerVariablesUsadas(limpio),
        version: (actual.version || 1) + 1,
        activa: true,
        updatedAt: new Date().toISOString(),
        actualizadoPor: currentUser?.nombre || currentUser?.email || 'Administrador GH'
      };
      await guardarPlantillaContratoFB(actualizada, currentUser);
      setPlantillas(prev => ({ ...prev, [tipoPlantillaActiva]: actualizada }));
      mostrarAviso(
        'ok',
        `Plantilla de ${ETIQUETAS_TIPO_PLANTILLA[tipoPlantillaActiva].label} guardada (versión ${actualizada.version}). Aplicará solo a nuevos procesos en vinculación.`
      );
    } catch (err: any) {
      mostrarAviso('error', err?.message || 'No se pudo guardar la plantilla en la nube.');
    } finally {
      setGuardandoPlantilla(false);
    }
  };

  const handleRestablecerPlantilla = () => {
    if (!esAdmin || esSoloLectura) return;
    const base = generarPlantillaBasePorTipo(tipoPlantillaActiva);
    setTituloPlantilla(base.titulo);
    setHtmlPlantilla(base.contenidoHtml);
    mostrarAviso('info', 'Se cargó la base legal sugerida (CST / Ley 2466 de 2025). Pulsa "Guardar plantilla" para aplicarla.');
  };

  const handlePreviewPdfPlantilla = async () => {
    await generarPdfDocumentoLegalHtml({
      titulo: tituloPlantilla || plantillas[tipoPlantillaActiva].titulo,
      subtitulo: `Plantilla ${ETIQUETAS_TIPO_PLANTILLA[tipoPlantillaActiva].label} · v${plantillas[tipoPlantillaActiva].version}`,
      codigoDocumento: `PLT-${tipoPlantillaActiva.toUpperCase()}-V${plantillas[tipoPlantillaActiva].version}`,
      contenidoHtml: htmlPreviewPlantilla,
      empresa,
      nombreArchivo: `Plantilla_Contrato_${tipoPlantillaActiva}_v${plantillas[tipoPlantillaActiva].version}`
    });
  };

  const toggleTipoModificacion = (tipo: TipoModificacionOtrosi) => {
    setHtmlOtrosiModificadoManual(false);
    setTiposModificacion(prev => {
      if (prev.includes(tipo)) {
        return prev.length > 1 ? prev.filter(t => t !== tipo) : prev;
      }
      return [...prev, tipo];
    });
  };

  const handleRegenerarTextoOtrosi = () => {
    if (!snapshotActual) return;
    const consecutivo = otrosiEnEdicionId
      ? otrosies.find(o => o.id === otrosiEnEdicionId)?.numeroOtrosi || obtenerSiguienteConsecutivoOtrosi(otrosies)
      : obtenerSiguienteConsecutivoOtrosi(otrosies);
    const codigo = generarCodigoOtrosi(consecutivo);
    const nuevoHtml = generarBorradorOtrosiHtml({
      codigoOtrosi: codigo,
      snapshot: snapshotActual,
      tiposModificacion,
      cambios,
      fechaVigencia,
      ciudadFirma,
      motivo: motivoOtrosi
    });
    setHtmlOtrosi(nuevoHtml);
    setHtmlOtrosiModificadoManual(false);
    mostrarAviso('info', 'Texto del Otrosí actualizado con los campos estructurados.');
  };

  const limpiarFormularioOtrosi = () => {
    setOtrosiEnEdicionId(null);
    setMotivoOtrosi('');
    setTiposModificacion(['salario']);
    setCambios({});
    setFechaVigencia(new Date().toISOString().slice(0, 10));
    setHtmlOtrosiModificadoManual(false);
  };

  const construirObjetoOtrosi = (estadoDestino: EstadoOtrosi): OtrosiContrato | null => {
    if (!empleadoSeleccionado || !snapshotActual) return null;
    const existente = otrosiEnEdicionId ? otrosies.find(o => o.id === otrosiEnEdicionId) : null;
    const numeroOtrosi = existente?.numeroOtrosi || obtenerSiguienteConsecutivoOtrosi(otrosies);
    const codigoOtrosi = existente?.codigoOtrosi || generarCodigoOtrosi(numeroOtrosi);
    const ahora = new Date().toISOString();

    return {
      id: existente?.id || uid(),
      codigoOtrosi,
      numeroOtrosi,
      empleadoId: empleadoSeleccionado.id,
      empleadoNombre: empleadoSeleccionado.nombre,
      empleadoDocumento: empleadoSeleccionado.documento,
      codigoContratoBase: snapshotActual.codigoContratoBase,
      fechaEmision: existente?.fechaEmision || ahora.slice(0, 10),
      fechaVigencia,
      ciudadFirma: ciudadFirma.trim() || empresa?.contacto?.ciudad || 'Bogotá D.C.',
      tiposModificacion,
      motivo: motivoOtrosi.trim(),
      cambios,
      snapshotDatos: snapshotActual,
      contenidoHtml: sanitizePreviewHtml(htmlOtrosi),
      estado: estadoDestino,
      firmaEmpleador: existente?.firmaEmpleador,
      firmaTrabajador: existente?.firmaTrabajador,
      hashSha256: existente?.hashSha256,
      aplicadoAlExpediente: existente?.aplicadoAlExpediente || false,
      fechaAplicacionExpediente: existente?.fechaAplicacionExpediente,
      creadoPor: existente?.creadoPor || currentUser?.nombre || 'Dirección de Gestión Humana',
      actualizadoPor: currentUser?.nombre || 'Dirección de Gestión Humana',
      createdAt: existente?.createdAt || ahora,
      updatedAt: ahora
    };
  };

  const handleGuardarOtrosiForm = async (estadoDestino: 'Borrador' | 'Pendiente de Firma', abrirFirma = false) => {
    if (!esAdmin || esSoloLectura) return;
    if (!empleadoSeleccionado || !snapshotActual) {
      mostrarAviso('error', 'Selecciona un colaborador activo para generar el Otrosí.');
      return;
    }
    if (tiposModificacion.length === 0) {
      mostrarAviso('error', 'Marca al menos un tipo de modificación.');
      return;
    }
    if (!fechaVigencia) {
      mostrarAviso('error', 'Indica la fecha de vigencia del Otrosí.');
      return;
    }
    if (tiposModificacion.includes('salario') && (!cambios.nuevoSalario || cambios.nuevoSalario <= 0)) {
      mostrarAviso('error', 'Ingresa el nuevo salario básico mensual antes de emitir el Otrosí.');
      return;
    }

    const docObj = construirObjetoOtrosi(estadoDestino);
    if (!docObj) return;

    setGuardandoOtrosi(true);
    try {
      await guardarOtrosiContratoFB(docObj, currentUser);
      setOtrosies(prev => {
        const resto = prev.filter(o => o.id !== docObj.id);
        return [docObj, ...resto];
      });
      if (abrirFirma) {
        setOtrosiEnModalFirma(docObj);
      } else {
        setTabActivo('historial');
      }
      limpiarFormularioOtrosi();
      mostrarAviso(
        'ok',
        estadoDestino === 'Borrador'
          ? `Borrador ${docObj.codigoOtrosi} guardado.`
          : `Otrosí ${docObj.codigoOtrosi} enviado a firma digital.`
      );
    } catch (err: any) {
      mostrarAviso('error', err?.message || 'No se pudo guardar el Otrosí en Firestore.');
    } finally {
      setGuardandoOtrosi(false);
    }
  };

  const handleGuardarDesdeModalFirma = async (
    actualizado: OtrosiContrato,
    opciones?: { soloFirmaTrabajador?: boolean }
  ) => {
    if (opciones?.soloFirmaTrabajador) {
      await updateDoc(doc(db, 'otrosi_contratos', actualizado.id), {
        firmaTrabajador: actualizado.firmaTrabajador,
        estado: actualizado.estado,
        hashSha256: actualizado.hashSha256 || '',
        updatedAt: actualizado.updatedAt
      });
    } else {
      await guardarOtrosiContratoFB(actualizado, currentUser);
    }
    setOtrosies(prev => prev.map(item => (item.id === actualizado.id ? actualizado : item)));
    setOtrosiEnModalFirma(actualizado);
  };

  const handleEditarBorrador = (item: OtrosiContrato) => {
    if (!esAdmin || item.estado !== 'Borrador') return;
    setOtrosiEnEdicionId(item.id);
    setEmpleadoSeleccionadoId(item.empleadoId);
    setFechaVigencia(item.fechaVigencia);
    setCiudadFirma(item.ciudadFirma);
    setMotivoOtrosi(item.motivo);
    setTiposModificacion(item.tiposModificacion);
    setCambios(item.cambios || {});
    setHtmlOtrosi(item.contenidoHtml);
    setHtmlOtrosiModificadoManual(true);
    setTabActivo('generar');
  };

  const handleAnularOtrosi = async (item: OtrosiContrato) => {
    if (!esAdmin || esSoloLectura || item.estado === 'Firmado' || item.estado === 'Anulado') return;
    const actualizado: OtrosiContrato = {
      ...item,
      estado: 'Anulado',
      motivoAnulacion: 'Anulado por administrador antes de firma bilateral.',
      updatedAt: new Date().toISOString(),
      actualizadoPor: currentUser?.nombre || 'Dirección de Gestión Humana'
    };
    try {
      await guardarOtrosiContratoFB(actualizado, currentUser);
      setOtrosies(prev => prev.map(o => (o.id === item.id ? actualizado : o)));
      mostrarAviso('info', `Otrosí ${item.codigoOtrosi} anulado.`);
    } catch (err: any) {
      mostrarAviso('error', err?.message || 'No se pudo anular el Otrosí.');
    }
  };

  const handleEliminarBorrador = async (item: OtrosiContrato) => {
    if (!esAdmin || esSoloLectura || item.estado !== 'Borrador') return;
    try {
      await eliminarOtrosiContratoFB(item.id, item.codigoOtrosi, currentUser);
      setOtrosies(prev => prev.filter(o => o.id !== item.id));
      mostrarAviso('info', `Borrador ${item.codigoOtrosi} eliminado.`);
    } catch (err: any) {
      mostrarAviso('error', err?.message || 'No se pudo eliminar el borrador.');
    }
  };

  const handleAplicarExpedienteDesdeTabla = async (item: OtrosiContrato) => {
    if (!esAdmin || esSoloLectura || item.estado !== 'Firmado' || item.aplicadoAlExpediente) return;
    const emp = empleados.find(e => e.id === item.empleadoId);
    if (!emp) {
      mostrarAviso('error', 'No se encontró el expediente del colaborador.');
      return;
    }
    try {
      const res = aplicarOtrosiAlExpediente(
        emp,
        item,
        currentUser?.nombre || 'Dirección de Gestión Humana'
      );
      await onUpdateEmpleado(res.empleadoActualizado);
      await guardarOtrosiContratoFB(res.otrosiActualizado, currentUser);
      setOtrosies(prev => prev.map(o => (o.id === item.id ? res.otrosiActualizado : o)));
      mostrarAviso(
        'ok',
        `Cambios del Otrosí ${item.codigoOtrosi} aplicados al expediente.`
      );
    } catch (err: any) {
      mostrarAviso('error', err?.message || 'No se pudo actualizar el expediente.');
    }
  };

  const otrosiesFiltrados = useMemo(() => {
    const q = busquedaHistorial.trim().toLowerCase();
    return otrosies.filter(item => {
      if (esVistaColaborador && empleadoPropio && item.empleadoId !== empleadoPropio.id) {
        return false;
      }
      if (filtroEstado !== 'todos' && item.estado !== filtroEstado) return false;
      if (!q) return true;
      return (
        item.codigoOtrosi.toLowerCase().includes(q) ||
        item.empleadoNombre.toLowerCase().includes(q) ||
        item.empleadoDocumento.toLowerCase().includes(q) ||
        item.codigoContratoBase.toLowerCase().includes(q) ||
        item.tiposModificacion.some(t => ETIQUETAS_TIPO_MODIFICACION[t].toLowerCase().includes(q))
      );
    });
  }, [otrosies, busquedaHistorial, filtroEstado, esVistaColaborador, empleadoPropio]);

  const metricas = useMemo(() => {
    const base = esVistaColaborador && empleadoPropio
      ? otrosies.filter(o => o.empleadoId === empleadoPropio.id)
      : otrosies;
    return {
      total: base.length,
      pendientes: base.filter(o => o.estado === 'Pendiente de Firma').length,
      firmados: base.filter(o => o.estado === 'Firmado').length,
      porAplicar: base.filter(o => o.estado === 'Firmado' && !o.aplicadoAlExpediente).length
    };
  }, [otrosies, esVistaColaborador, empleadoPropio]);

  const claseEstadoTexto = (estado: EstadoOtrosi) => {
    if (estado === 'Firmado') return 'text-emerald-700 font-semibold';
    if (estado === 'Pendiente de Firma') return 'text-amber-700 font-semibold';
    if (estado === 'Anulado') return 'text-rose-700 font-semibold';
    return 'text-slate-600 font-medium';
  };

  return (
    <div className="space-y-6">
      {/* Encabezado limpio y sin píldoras */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#18235C] tracking-tight">
              {esVistaColaborador ? 'Mis Otrosí y Documentos Contractuales' : 'Contratación Laboral y Otrosí'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              {esVistaColaborador
                ? 'Consulta, firma electrónicamente y descarga los Otrosí modificatorios asociados a tu contrato.'
                : 'Plantillas editables por tipo de contrato para vinculaciones en curso y generación de Otrosí con firma digital y PDF.'}
            </p>
          </div>
          {!esVistaColaborador && (
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums shrink-0">
              <span>{metricas.total} Otrosí</span>
              <span aria-hidden="true">·</span>
              <span className={metricas.pendientes > 0 ? 'text-amber-700 font-semibold' : ''}>
                {metricas.pendientes} por firmar
              </span>
              <span aria-hidden="true">·</span>
              <span>{metricas.firmados} firmados</span>
              {metricas.porAplicar > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 font-semibold">
                    {metricas.porAplicar} por aplicar
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Pestañas de navegación */}
        {!esVistaColaborador && (
          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 -mx-5 sm:-mx-6 px-5 sm:px-6">
            <button
              type="button"
              onClick={() => setTabActivo('plantillas')}
              className={`min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                tabActivo === 'plantillas'
                  ? 'border-[#18235C] text-[#18235C]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Plantillas de Contrato</span>
            </button>
            <button
              type="button"
              onClick={() => setTabActivo('generar')}
              className={`min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                tabActivo === 'generar'
                  ? 'border-[#18235C] text-[#18235C]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <FilePlus2 className="w-4 h-4" />
              <span>{otrosiEnEdicionId ? 'Editar Otrosí' : 'Generar Otrosí'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTabActivo('historial')}
              className={`min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                tabActivo === 'historial'
                  ? 'border-[#18235C] text-[#18235C]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-4 h-4" />
              <span>Historial de Otrosí ({otrosies.length})</span>
            </button>
          </div>
        )}
      </div>

      {/* Aviso discreto */}
      {aviso && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            aviso.tipo === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : aviso.tipo === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {aviso.tipo === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : aviso.tipo === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0" />
            )}
            <span>{aviso.texto}</span>
          </div>
          <button
            type="button"
            onClick={() => setAviso(null)}
            className="text-current/70 hover:text-current font-semibold cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {cargando ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#18235C]" />
          <span>Cargando plantillas y registros contractuales...</span>
        </div>
      ) : (
        <>
          {/* ================= PESTAÑA 1: PLANTILLAS DE CONTRATO ================= */}
          {tabActivo === 'plantillas' && !esVistaColaborador && (
            <div className="space-y-4">
              {/* Selector segmentado por tipo + acciones */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                  {TIPOS_PLANTILLA.map(tipo => (
                    <button
                      key={tipo}
                      type="button"
                      onClick={() => setTipoPlantillaActiva(tipo)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        tipoPlantillaActiva === tipo
                          ? 'bg-white text-[#18235C] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {ETIQUETAS_TIPO_PLANTILLA[tipo].label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePreviewPdfPlantilla}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Vista Previa PDF</span>
                  </button>
                  {esAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={handleRestablecerPlantilla}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restablecer Base Legal</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleGuardarPlantilla}
                        disabled={guardandoPlantilla}
                        className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        {guardandoPlantilla ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Guardar Plantilla</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Metadatos limpios de la plantilla */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium text-slate-700">
                    Versión {plantillas[tipoPlantillaActiva].version}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{ETIQUETAS_TIPO_PLANTILLA[tipoPlantillaActiva].norma}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Actualizada {plantillas[tipoPlantillaActiva].updatedAt.slice(0, 10)}
                  </span>
                </div>
                <span className="text-slate-600">
                  Los cambios aplican solo a vinculaciones nuevas o sin firmar.
                </span>
              </div>

              {/* Título editable */}
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <label className="block text-xs font-semibold text-[#18235C] mb-1.5">
                  Título oficial de la plantilla
                </label>
                <input
                  type="text"
                  value={tituloPlantilla}
                  readOnly={!esAdmin}
                  onChange={e => setTituloPlantilla(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#18235C] disabled:bg-slate-50"
                />
              </div>

              {/* Alternador móvil Editor / Vista previa */}
              <div className="flex lg:hidden items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setModoMovilPlantilla('editor')}
                  className={`flex-1 min-h-[40px] rounded-md text-xs font-semibold ${
                    modoMovilPlantilla === 'editor' ? 'bg-white text-[#18235C] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Editor
                </button>
                <button
                  type="button"
                  onClick={() => setModoMovilPlantilla('preview')}
                  className={`flex-1 min-h-[40px] rounded-md text-xs font-semibold ${
                    modoMovilPlantilla === 'preview' ? 'bg-white text-[#18235C] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Vista Previa
                </button>
              </div>

              {/* Vista dividida Editor + Hoja Carta */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                <div className={`${modoMovilPlantilla === 'preview' ? 'hidden lg:flex' : 'flex'} flex-col gap-3`}>
                  <RichTextLegalEditor
                    value={htmlPlantilla}
                    onChange={setHtmlPlantilla}
                    variables={CATALOGO_VARIABLES_CONTRATO}
                    readOnly={!esAdmin}
                    minHeightClass="min-h-[460px]"
                    ariaLabel="Editor de plantilla de contrato laboral"
                  />
                </div>

                <div className={`${modoMovilPlantilla === 'editor' ? 'hidden lg:flex' : 'flex'} flex-col`}>
                  <div className="bg-white border border-slate-200 rounded-xl flex-1 flex flex-col overflow-hidden">
                    <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between text-xs text-slate-600">
                      <span className="font-semibold text-[#18235C]">Vista previa en hoja carta</span>
                      <span>Datos de ejemplo</span>
                    </div>
                    <div className="p-6 sm:p-8 flex-1 overflow-y-auto max-h-[600px] bg-white">
                      <div
                        className="text-[13.5px] leading-[1.65] text-slate-800 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-[#18235C] [&_h2]:mb-3 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:text-[#18235C] [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6"
                        dangerouslySetInnerHTML={{ __html: htmlPreviewPlantilla }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Recordatorios legales discretos */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[#18235C]">
                  Recordatorios normativos (CST y Ley 2466 de 2025)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600">
                  {alertasPlantilla.map((a, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <div className="font-semibold text-slate-800">
                        {a.titulo} <span className="font-normal text-slate-500">· {a.norma}</span>
                      </div>
                      <p>{a.descripcion}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ================= PESTAÑA 2: GENERAR OTROSÍ ================= */}
          {tabActivo === 'generar' && !esVistaColaborador && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Columna izquierda: Configuración y cambios estructurados */}
              <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#18235C]">
                    {otrosiEnEdicionId ? 'Editar Borrador de Otrosí' : 'Datos del Otrosí'}
                  </h2>
                  {otrosiEnEdicionId && (
                    <button
                      type="button"
                      onClick={limpiarFormularioOtrosi}
                      className="text-xs font-medium text-slate-600 hover:text-[#18235C] cursor-pointer"
                    >
                      Nuevo Otrosí
                    </button>
                  )}
                </div>

                {/* Selección de empleado */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Colaborador activo</label>
                  <select
                    value={empleadoSeleccionadoId}
                    onChange={e => {
                      setEmpleadoSeleccionadoId(e.target.value);
                      setHtmlOtrosiModificadoManual(false);
                      setCambios({});
                    }}
                    disabled={Boolean(otrosiEnEdicionId) || !esAdmin}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-900 bg-white focus:outline-none focus:border-[#18235C] disabled:bg-slate-50"
                  >
                    <option value="">Selecciona un colaborador...</option>
                    {empleadosActivos.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nombre} · {emp.documento}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Resumen de datos precargados */}
                {snapshotActual && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1.5">
                    <div className="font-semibold text-[#18235C]">
                      {snapshotActual.empleadorRazonSocial} · NIT {snapshotActual.empleadorNit}
                    </div>
                    <div className="text-slate-600">
                      Contrato base: <span className="font-mono text-slate-800">{snapshotActual.codigoContratoBase}</span> · {snapshotActual.empleadoTipoContratoActual}
                    </div>
                    <div className="text-slate-600 tabular-nums">
                      Cargo actual: <span className="text-slate-800 font-medium">{snapshotActual.empleadoCargoActual}</span> · Salario: <span className="text-slate-800 font-medium">{formatearMonedaCOP(snapshotActual.empleadoSalarioActual)}</span>
                    </div>
                    <div className="text-slate-600">
                      Jornada: {snapshotActual.empleadoJornadaActual} · {snapshotActual.empleadoModalidadActual}
                    </div>
                  </div>
                )}

                {/* Fecha de vigencia, ciudad y motivo */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Vigencia desde</label>
                    <input
                      type="date"
                      value={fechaVigencia}
                      disabled={!esAdmin}
                      onChange={e => setFechaVigencia(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs tabular-nums focus:outline-none focus:border-[#18235C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ciudad de firma</label>
                    <input
                      type="text"
                      value={ciudadFirma}
                      disabled={!esAdmin}
                      onChange={e => setCiudadFirma(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#18235C]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Motivo / Justificación</label>
                  <input
                    type="text"
                    value={motivoOtrosi}
                    disabled={!esAdmin}
                    onChange={e => setMotivoOtrosi(e.target.value)}
                    placeholder="Ej. Ajuste salarial anual, ascenso de cargo o cambio de modalidad"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#18235C]"
                  />
                </div>

                {/* Selección de cláusulas a modificar */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-slate-700">
                    Apartes del contrato a modificar
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {TODOS_TIPOS_MODIFICACION.map(tipo => {
                      const activo = tiposModificacion.includes(tipo);
                      return (
                        <button
                          key={tipo}
                          type="button"
                          disabled={!esAdmin}
                          onClick={() => toggleTipoModificacion(tipo)}
                          className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-left text-xs font-medium transition-colors cursor-pointer ${
                            activo
                              ? 'bg-[#18235C] border-[#18235C] text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-[#8FA7D6]'
                          }`}
                        >
                          {ETIQUETAS_TIPO_MODIFICACION[tipo]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Campos estructurados dinámicos */}
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  {tiposModificacion.includes('salario') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Nuevo salario (COP)</label>
                        <input
                          type="number"
                          min={0}
                          disabled={!esAdmin}
                          value={cambios.nuevoSalario ?? ''}
                          onChange={e =>
                            setCambios(prev => ({
                              ...prev,
                              nuevoSalario: e.target.value ? Number(e.target.value) : undefined
                            }))
                          }
                          placeholder={snapshotActual ? String(snapshotActual.empleadoSalarioActual) : '0'}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs tabular-nums focus:outline-none focus:border-[#18235C]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de salario</label>
                        <select
                          disabled={!esAdmin}
                          value={cambios.nuevoTipoSalario || snapshotActual?.empleadoTipoSalarioActual || 'Ordinario'}
                          onChange={e => setCambios(prev => ({ ...prev, nuevoTipoSalario: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#18235C]"
                        >
                          <option value="Ordinario">Ordinario</option>
                          <option value="Integral">Integral</option>
                          <option value="Por comisión">Por comisión</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {tiposModificacion.includes('cargo') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Nuevo cargo</label>
                        <select
                          disabled={!esAdmin}
                          value={cambios.nuevoCargoId || ''}
                          onChange={e => {
                            const cargoSel = cargos.find(c => c.id === e.target.value);
                            const areaSel = areas.find(a => a.id === cargoSel?.areaId);
                            setCambios(prev => ({
                              ...prev,
                              nuevoCargoId: cargoSel?.id,
                              nuevoCargoNombre: cargoSel?.nombre,
                              nuevaAreaId: areaSel?.id || prev.nuevaAreaId,
                              nuevaAreaNombre: areaSel?.nombre || prev.nuevaAreaNombre
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#18235C]"
                        >
                          <option value="">Selecciona cargo...</option>
                          {cargos.map(c => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Nueva área</label>
                        <select
                          disabled={!esAdmin}
                          value={cambios.nuevaAreaId || ''}
                          onChange={e => {
                            const areaSel = areas.find(a => a.id === e.target.value);
                            setCambios(prev => ({
                              ...prev,
                              nuevaAreaId: areaSel?.id,
                              nuevaAreaNombre: areaSel?.nombre
                            }));
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#18235C]"
                        >
                          <option value="">Selecciona área...</option>
                          {areas.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.nombre}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {tiposModificacion.includes('jornada') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nueva jornada laboral</label>
                      <select
                        disabled={!esAdmin}
                        value={cambios.nuevaJornada || ''}
                        onChange={e => setCambios(prev => ({ ...prev, nuevaJornada: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#18235C]"
                      >
                        <option value="">Selecciona jornada...</option>
                        {JORNADAS_LABORALES.map(j => (
                          <option key={j} value={j}>{j}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {tiposModificacion.includes('modalidad') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nueva modalidad de trabajo</label>
                      <select
                        disabled={!esAdmin}
                        value={cambios.nuevaModalidad || ''}
                        onChange={e => setCambios(prev => ({ ...prev, nuevaModalidad: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#18235C]"
                      >
                        <option value="">Selecciona modalidad...</option>
                        {MODALIDADES_TRABAJO.map(m => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {tiposModificacion.includes('lugar_trabajo') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nuevo lugar o sede de trabajo</label>
                      <input
                        type="text"
                        disabled={!esAdmin}
                        value={cambios.nuevoLugarTrabajo || ''}
                        onChange={e => setCambios(prev => ({ ...prev, nuevoLugarTrabajo: e.target.value }))}
                        placeholder="Ej. Sede Norte, Medellín"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#18235C]"
                      />
                    </div>
                  )}

                  {tiposModificacion.includes('tipo_contrato') && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Nuevo tipo de contrato</label>
                      <select
                        disabled={!esAdmin}
                        value={cambios.nuevoTipoContrato || ''}
                        onChange={e => setCambios(prev => ({ ...prev, nuevoTipoContrato: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#18235C]"
                      >
                        <option value="">Selecciona tipo...</option>
                        {TIPOS_CONTRATO_COLOMBIA.map(t => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {tiposModificacion.includes('prorroga') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Nueva fecha de terminación</label>
                        <input
                          type="date"
                          disabled={!esAdmin}
                          value={cambios.nuevaFechaFin || ''}
                          onChange={e => setCambios(prev => ({ ...prev, nuevaFechaFin: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs tabular-nums focus:outline-none focus:border-[#18235C]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Meses de prórroga</label>
                        <input
                          type="number"
                          min={1}
                          max={48}
                          disabled={!esAdmin}
                          value={cambios.duracionProrrogaMeses ?? ''}
                          onChange={e =>
                            setCambios(prev => ({
                              ...prev,
                              duracionProrrogaMeses: e.target.value ? Number(e.target.value) : undefined
                            }))
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs tabular-nums focus:outline-none focus:border-[#18235C]"
                        />
                      </div>
                    </div>
                  )}

                  {tiposModificacion.includes('clausula_especial') && (
                    <div className="space-y-2">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Título de la cláusula especial</label>
                        <input
                          type="text"
                          disabled={!esAdmin}
                          value={cambios.clausulaEspecialTitulo || ''}
                          onChange={e => setCambios(prev => ({ ...prev, clausulaEspecialTitulo: e.target.value }))}
                          placeholder="Ej. Auxilio de conectividad / Horario flexible"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#18235C]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Redacción base</label>
                        <textarea
                          rows={3}
                          disabled={!esAdmin}
                          value={cambios.clausulaEspecialTexto || ''}
                          onChange={e => setCambios(prev => ({ ...prev, clausulaEspecialTexto: e.target.value }))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#18235C]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Alertas preventivas CST / Ley 2466 */}
                {alertasOtrosi.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    {alertasOtrosi.map((a, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-lg border text-xs space-y-0.5 ${
                          a.nivel === 'danger'
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : a.nivel === 'warning'
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="font-semibold">
                          {a.titulo} <span className="font-normal opacity-80">· {a.norma}</span>
                        </div>
                        <p className="opacity-90">{a.descripcion}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Columna derecha: Editor visual del Otrosí + Acciones */}
              <div className="xl:col-span-7 space-y-3">
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-[#18235C]">Texto legal del Otrosí</span>
                    {htmlOtrosiModificadoManual && (
                      <span className="ml-2 text-amber-700">· Editado manualmente</span>
                    )}
                  </div>
                  {esAdmin && (
                    <button
                      type="button"
                      onClick={handleRegenerarTextoOtrosi}
                      className="text-xs font-semibold text-[#18235C] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Regenerar redacción</span>
                    </button>
                  )}
                </div>

                <RichTextLegalEditor
                  value={htmlOtrosi}
                  onChange={html => {
                    setHtmlOtrosi(html);
                    setHtmlOtrosiModificadoManual(true);
                  }}
                  readOnly={!esAdmin}
                  minHeightClass="min-h-[460px]"
                  ariaLabel="Editor visual del documento Otrosí"
                />

                {esAdmin && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={guardandoOtrosi || !empleadoSeleccionado}
                      onClick={() => handleGuardarOtrosiForm('Borrador', false)}
                      className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      Guardar Borrador
                    </button>
                    <button
                      type="button"
                      disabled={guardandoOtrosi || !empleadoSeleccionado}
                      onClick={() => handleGuardarOtrosiForm('Pendiente de Firma', false)}
                      className="min-h-[40px] px-4 py-2 rounded-lg border border-[#8FA7D6] bg-white hover:bg-slate-50 text-[#18235C] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Enviar a Firma del Colaborador</span>
                    </button>
                    <button
                      type="button"
                      disabled={guardandoOtrosi || !empleadoSeleccionado}
                      onClick={() => handleGuardarOtrosiForm('Pendiente de Firma', true)}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#18235C] hover:bg-[#101740] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>Emitir y Firmar Ahora</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= PESTAÑA 3: HISTORIAL DE OTROSÍ ================= */}
          {(tabActivo === 'historial' || esVistaColaborador) && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={busquedaHistorial}
                    onChange={e => setBusquedaHistorial(e.target.value)}
                    placeholder="Buscar por código, nombre, documento o modificación..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#18235C]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['todos', 'Borrador', 'Pendiente de Firma', 'Firmado', 'Anulado'] as const).map(est => (
                    <button
                      key={est}
                      type="button"
                      onClick={() => setFiltroEstado(est)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                        filtroEstado === est ? 'bg-white text-[#18235C] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {est === 'todos' ? 'Todos' : est}
                    </button>
                  ))}
                </div>
              </div>

              {otrosiesFiltrados.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-700">
                    {esVistaColaborador
                      ? 'No tienes Otrosí registrados en tu expediente.'
                      : 'Aún no hay Otrosí que coincidan con los filtros.'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {esVistaColaborador
                      ? 'Cuando Gestión Humana emita una modificación contractual, aparecerá aquí para tu lectura, firma digital y descarga.'
                      : 'Crea el primer Otrosí desde la pestaña "Generar Otrosí" para documentar cambios salariales, de cargo, jornada o prórrogas.'}
                  </p>
                  {esAdmin && (
                    <button
                      type="button"
                      onClick={() => setTabActivo('generar')}
                      className="px-4 py-2 rounded-lg bg-[#18235C] text-white text-xs font-semibold cursor-pointer"
                    >
                      Generar primer Otrosí
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="px-4 py-3 font-semibold">Código</th>
                        <th className="px-4 py-3 font-semibold">Colaborador</th>
                        <th className="px-4 py-3 font-semibold">Modificaciones</th>
                        <th className="px-4 py-3 font-semibold">Vigencia</th>
                        <th className="px-4 py-3 font-semibold">Estado</th>
                        <th className="px-4 py-3 font-semibold">Expediente</th>
                        <th className="px-4 py-3 font-semibold text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {otrosiesFiltrados.map(item => {
                        const empItem = empleados.find(e => e.id === item.empleadoId);
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono tabular-nums text-[#18235C] font-semibold whitespace-nowrap">
                              {item.codigoOtrosi}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{item.empleadoNombre}</div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                {item.empleadoDocumento} · {item.codigoContratoBase}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-700 max-w-[260px]">
                              {item.tiposModificacion.map(t => ETIQUETAS_TIPO_MODIFICACION[t]).join(' · ')}
                            </td>
                            <td className="px-4 py-3 tabular-nums text-slate-700 whitespace-nowrap">
                              {item.fechaVigencia}
                            </td>
                            <td className={`px-4 py-3 whitespace-nowrap ${claseEstadoTexto(item.estado)}`}>
                              {item.estado}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                              {item.aplicadoAlExpediente
                                ? 'Actualizado'
                                : item.estado === 'Firmado'
                                ? 'Pendiente aplicar'
                                : 'Sin aplicar'}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setOtrosiEnModalFirma(item)}
                                  title={item.estado === 'Pendiente de Firma' ? 'Ver y firmar' : 'Ver documento'}
                                  className="p-1.5 rounded-md hover:bg-slate-200/70 text-[#18235C] cursor-pointer"
                                >
                                  {item.estado === 'Pendiente de Firma' && !esSoloLectura ? (
                                    <PenTool className="w-4 h-4" />
                                  ) : (
                                    <Eye className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => generarPdfOtrosiVectorial(item, empresa)}
                                  title="Descargar PDF oficial"
                                  className="p-1.5 rounded-md hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                                >
                                  <Download className="w-4 h-4" />
                                </button>
                                {esAdmin && item.estado === 'Borrador' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleEditarBorrador(item)}
                                      title="Editar borrador"
                                      className="p-1.5 rounded-md hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleEliminarBorrador(item)}
                                      title="Eliminar borrador"
                                      className="p-1.5 rounded-md hover:bg-rose-50 text-rose-600 cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                                {esAdmin && item.estado === 'Firmado' && !item.aplicadoAlExpediente && empItem && (
                                  <button
                                    type="button"
                                    onClick={() => handleAplicarExpedienteDesdeTabla(item)}
                                    title="Aplicar cambios al expediente"
                                    className="px-2 py-1 rounded-md bg-[#18235C] text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Aplicar
                                  </button>
                                )}
                                {esAdmin && item.estado === 'Pendiente de Firma' && (
                                  <button
                                    type="button"
                                    onClick={() => handleAnularOtrosi(item)}
                                    title="Anular Otrosí"
                                    className="p-1.5 rounded-md hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  >
                                    <Ban className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {otrosiEnModalFirma && (
        <ModalFirmaOtrosi
          otrosi={otrosiEnModalFirma}
          empleado={empleados.find(e => e.id === otrosiEnModalFirma.empleadoId)}
          empresa={empresa}
          currentUser={currentUser}
          esAdmin={esAdmin}
          esSoloLectura={esSoloLectura}
          onClose={() => setOtrosiEnModalFirma(null)}
          onGuardarOtrosi={handleGuardarDesdeModalFirma}
          onActualizarEmpleado={async empAct => {
            await onUpdateEmpleado(empAct);
          }}
        />
      )}
    </div>
  );
};
