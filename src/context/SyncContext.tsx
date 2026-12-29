import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  AreaOrganizacion,
  Cargo,
  Empleado,
  EvaluacionDesempeno,
  Solicitud,
  ItemInventarioEPP,
  SolicitudEntregaEPP,
  UsuarioSistema,
  ProcesoOrganizacion,
  ConfiguracionEmpresa,
  EstadoSolicitud
} from '../types';
import {
  initialAreas,
  initialProcesos,
  initialCargos,
  initialEmpleados,
  initialSolicitudes,
  initialEvaluaciones,
  initialEmpresa
} from '../data/initialData';
import { INITIAL_INVENTARIO_EPP, INITIAL_SOLICITUDES_ENTREGA_EPP } from '../data/eppData';
import { INITIAL_USUARIOS_SISTEMA, obtenerPermisosPorDefecto } from '../data/usuariosYVotacionesData';
import {
  db,
  suscribirColeccion,
  obtenerColeccionDirecta,
  obtenerColeccionDirectaConEstado,
  obtenerColeccionPaginada,
  guardarEmpleadoFB,
  eliminarEmpleadoFB,
  guardarCargoFB,
  eliminarCargoFB,
  guardarAreaFB,
  eliminarAreaFB,
  guardarProcesoFB,
  eliminarProcesoFB,
  guardarSolicitudGeneralFB,
  guardarEvaluacionFB,
  guardarInventarioEppLoteFB,
  guardarSolicitudesEppLoteFB,
  guardarUsuarioFB,
  registrarUsuarioEnAuth,
  sincronizarIndiceAccesoColaboradoresLoteFB,
  guardarEmpresaFB,
  obtenerEmpresaFB,
  registrarEventoAuditoria
} from '../lib/firebase';
import { useAuth } from './AuthContext';
import { esPerfilSoloLectura, lanzarErrorSoloLectura } from '../utils/soloLecturaUtils';
import { tienePermisoDelegadoEntregaEpp } from '../utils/eppAuthUtils';
import { generarPasswordTemporalSeguro } from '../utils/accesoColaboradorUtils';
import {
  fusionarSolicitudesUnicas,
  normalizarEmailSolicitud,
  ordenarSolicitudesRecientes,
  puedeAprobarSolicitudesGenerales
} from '../utils/solicitudesUtils';
import {
  debeAplicarActualizacionRemota,
  fusionarColeccionPorId
} from '../utils/syncIntegrityUtils';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';

/**
 * Normaliza el código de empleado para que sea de forma inmutable
 * y unívoca el mismo número de documento de identidad del trabajador.
 */
export const normalizarCodigoEmpleado = (e: Empleado): Empleado => {
  const docIdentidad = (e.documento || e.persona?.numeroDocumento || e.codigo || e.codigoInterno || e.id || '').trim();
  return {
    ...e,
    documento: e.documento || docIdentidad,
    codigo: docIdentidad,
    codigoInterno: docIdentidad,
    laboral: e.laboral
      ? {
          ...e.laboral,
          codigoInterno: docIdentidad
        }
      : undefined
  };
};

export const normalizarListaEmpleados = (lista: Empleado[]): Empleado[] => {
  return (lista || []).map(normalizarCodigoEmpleado);
};

interface SyncContextType {
  areas: AreaOrganizacion[];
  procesos: ProcesoOrganizacion[];
  cargos: Cargo[];
  empleados: Empleado[];
  solicitudes: Solicitud[];
  evaluaciones: EvaluacionDesempeno[];
  inventarioEpp: ItemInventarioEPP[];
  solicitudesEpp: SolicitudEntregaEPP[];
  usuariosList: UsuarioSistema[];
  cloudSynced: boolean;
  cloudError: string | null;
  esLimpio: boolean;
  setEsLimpio: (val: boolean) => void;
  // Estado de Consultas Paginadas Bajo Demanda en la Nube
  cargandoNube: boolean;
  hayMasEmpleadosNube: boolean;
  cargandoMasEmpleados: boolean;
  cargarMasEmpleadosNube: () => Promise<void>;
  hayMasSolicitudesNube: boolean;
  cargandoMasSolicitudes: boolean;
  cargarMasSolicitudesNube: () => Promise<void>;
  // Acciones CRUD con Trazabilidad de Auditoría Inmutable
  handleAddEmpleado: (
    empleado: Empleado,
    opciones?: { crearUsuario?: boolean; passwordTemporal?: string }
  ) => Promise<{ usuarioCreado?: UsuarioSistema; passwordTemporal?: string; resultadoEnvio?: any } | void>;
  handleUpdateEmpleado: (empleado: Empleado) => Promise<void>;
  handleDeleteEmpleado: (id: string) => Promise<void>;
  handleEmpleadosImportados: (nuevos: Empleado[]) => void;
  handleAddCargo: (cargo: Cargo) => Promise<void>;
  handleUpdateCargo: (cargo: Cargo) => Promise<void>;
  handleDeleteCargo: (id: string) => Promise<void>;
  handleAddArea: (area: AreaOrganizacion) => Promise<void>;
  handleUpdateArea: (area: AreaOrganizacion) => Promise<void>;
  handleDeleteArea: (id: string) => Promise<void>;
  handleAddProceso: (proceso: ProcesoOrganizacion) => Promise<void>;
  handleUpdateProceso: (proceso: ProcesoOrganizacion) => Promise<void>;
  handleDeleteProceso: (id: string) => Promise<void>;
  handleAddSolicitud: (nuevaSolicitud: Solicitud) => Promise<void>;
  handleUpdateEstadoSolicitud: (id: string, nuevoEstado: EstadoSolicitud, comentario: string) => Promise<void>;
  handleSaveEvaluacion: (evaluacion: EvaluacionDesempeno) => Promise<void>;
  handleDeleteEvaluacion: (evaluacionId: string) => void;
  handleActualizarInventarioEpp: (nuevos: ItemInventarioEPP[]) => Promise<void>;
  handleActualizarSolicitudesEpp: (nuevas: SolicitudEntregaEPP[]) => Promise<void>;
  handleActualizarUsuarios: (nuevos: UsuarioSistema[]) => void;
  handleDatosLimpiados: () => void;
  handleLimpiarEpp: () => void;
  handleLimpiarCapacitaciones: () => void;
  handleLimpiarEstructura: () => void;
  handleCatalogoCargado: () => void;
  recargarDatosBajoDemanda: () => Promise<void>;
  empresa: ConfiguracionEmpresa;
  handleUpdateEmpresa: (empresa: ConfiguracionEmpresa) => Promise<void>;
}

export const SyncContext = createContext<SyncContextType | undefined>(undefined);

export const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, fbUser, authReady } = useAuth();

  const isProduction = import.meta.env.PROD || import.meta.env.MODE === 'production';
  const shouldOmitMocks = isProduction || localStorage.getItem('bgroup_datos_limpios') === 'true';

  const [esLimpio, setEsLimpio] = useState<boolean>(() => {
    return localStorage.getItem('bgroup_datos_limpios') === 'true';
  });

  const [empresa, setEmpresa] = useState<ConfiguracionEmpresa>(() => {
    try {
      const cached = localStorage.getItem('bgroup_empresa_config');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.razonSocial) return parsed;
      }
    } catch {}
    return initialEmpresa;
  });

  const [areas, setAreas] = useState<AreaOrganizacion[]>(() => {
    try {
      const guardadas = localStorage.getItem('bgroup_areas');
      if (guardadas) {
        const parsed = JSON.parse(guardadas);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter(a => a && a.id && a.nombre && a.nombre.trim() !== '');
          if (valid.length > 0) return valid;
        }
      }
    } catch {}
    return shouldOmitMocks ? [] : initialAreas;
  });
  const [procesos, setProcesos] = useState<ProcesoOrganizacion[]>(() => {
    try {
      const guardadas = localStorage.getItem('bgroup_procesos');
      if (guardadas) {
        const parsed = JSON.parse(guardadas);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter(p => p && p.id && p.nombre && p.nombre.trim() !== '');
          if (valid.length > 0) return valid;
        }
      }
    } catch {}
    return shouldOmitMocks ? [] : initialProcesos;
  });
  const [cargos, setCargos] = useState<Cargo[]>(() => shouldOmitMocks ? [] : initialCargos);
  const [empleados, setEmpleados] = useState<Empleado[]>(() => {
    try {
      const cached = localStorage.getItem('bgroup_empleados_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return normalizarListaEmpleados(parsed);
      }
    } catch {}
    return shouldOmitMocks ? [] : normalizarListaEmpleados(initialEmpleados);
  });
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>(() => {
    try {
      const cached = localStorage.getItem('bgroup_solicitudes_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return ordenarSolicitudesRecientes(parsed);
      }
    } catch {}
    return shouldOmitMocks ? [] : initialSolicitudes;
  });
  const [evaluaciones, setEvaluaciones] = useState<EvaluacionDesempeno[]>(() => {
    return shouldOmitMocks ? [] : initialEvaluaciones;
  });
  const [inventarioEpp, setInventarioEpp] = useState<ItemInventarioEPP[]>(() => shouldOmitMocks ? [] : INITIAL_INVENTARIO_EPP);
  const [solicitudesEpp, setSolicitudesEpp] = useState<SolicitudEntregaEPP[]>(() => {
    return shouldOmitMocks ? [] : INITIAL_SOLICITUDES_ENTREGA_EPP;
  });
  const [usuariosList, setUsuariosList] = useState<UsuarioSistema[]>(() => {
    try {
      const eliminadosRaw = localStorage.getItem('bgroup_usuarios_eliminados');
      const eliminadosSet = new Set(eliminadosRaw ? (JSON.parse(eliminadosRaw) as string[]).map(x => String(x).toLowerCase()) : []);
      const cached = localStorage.getItem('bgroup_usuarios_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.filter(u => !eliminadosSet.has(u.id.toLowerCase()) && !eliminadosSet.has((u.email || '').toLowerCase()));
        }
      }
      return (shouldOmitMocks ? [] : INITIAL_USUARIOS_SISTEMA).filter(
        u => !eliminadosSet.has(u.id.toLowerCase()) && !eliminadosSet.has((u.email || '').toLowerCase())
      );
    } catch {}
    return shouldOmitMocks ? [] : INITIAL_USUARIOS_SISTEMA;
  });
  const [cloudSynced, setCloudSynced] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cargandoNube, setCargandoNube] = useState<boolean>(false);

  // Estados de cursores para paginación bajo demanda en la nube
  const [cursorUltimoEmpleado, setCursorUltimoEmpleado] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hayMasEmpleadosNube, setHayMasEmpleadosNube] = useState<boolean>(false);
  const [cargandoMasEmpleados, setCargandoMasEmpleados] = useState<boolean>(false);

  const [cursorUltimaSolicitud, setCursorUltimaSolicitud] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hayMasSolicitudesNube, setHayMasSolicitudesNube] = useState<boolean>(false);
  const [cargandoMasSolicitudes, setCargandoMasSolicitudes] = useState<boolean>(false);
  const indiceAccesoSincronizadoRef = useRef<boolean>(false);

  // Recarga bajo demanda con consultas paginadas o acotadas según el rol del usuario autenticado
  const recargarDatosBajoDemanda = useCallback(async () => {
    if (!fbUser || !currentUser) return;
    setCargandoNube(true);
    setCloudError(null);
    try {
      const esAdminFull = currentUser.rol === 'superadmin' || currentUser.rol === 'admin_gh';
      const esConsultaGlobal = esAdminFull || currentUser.rol === 'asesor_externo';
      const esSST = currentUser.rol === 'responsable_sst';
      const esDelegadoEpp = !esConsultaGlobal && !esSST && tienePermisoDelegadoEntregaEpp(currentUser);
      const empId = currentUser.empleadoId;
      const emailLower = (currentUser.email || fbUser.email || '').trim().toLowerCase();
      const tieneEmailVerificado = Boolean(
        fbUser.emailVerified ||
        fbUser.providerData?.some(p => p.providerId === 'google.com')
      );

      let empItems: Empleado[] = [];
      let ultimoEmpDoc: QueryDocumentSnapshot<DocumentData> | null = null;
      let hayMasEmp = false;
      let solItems: Solicitud[] = [];
      let ultimoSolDoc: QueryDocumentSnapshot<DocumentData> | null = null;
      let hayMasSol = false;
      let evalData: EvaluacionDesempeno[] = [];
      let solEppData: SolicitudEntregaEPP[] = [];
      let usrData: UsuarioSistema[] = [];

      let empCargaOk = false;
      let evalCargaOk = false;
      let usrCargaOk = false;
      let solCargaOk = false;
      let solEppCargaOk = false;

      const [carRes, eppRes, procRes, areaRes] = await Promise.all([
        obtenerColeccionDirectaConEstado<Cargo>('cargos'),
        obtenerColeccionDirectaConEstado<ItemInventarioEPP>('inventario_epp'),
        obtenerColeccionDirectaConEstado<ProcesoOrganizacion>('procesos'),
        obtenerColeccionDirectaConEstado<AreaOrganizacion>('areas')
      ]);

      const carData = carRes.items;
      const eppData = eppRes.items;
      const procData = procRes.items;
      const areaData = areaRes.items;

      if (esConsultaGlobal) {
        const [resEmp, solRes, evRes, solEppRes, usrRes] = await Promise.all([
          obtenerColeccionPaginada<Empleado>('empleados', 25, null),
          obtenerColeccionDirectaConEstado<Solicitud>('solicitudes'),
          obtenerColeccionDirectaConEstado<EvaluacionDesempeno>('evaluaciones'),
          obtenerColeccionDirectaConEstado<SolicitudEntregaEPP>('solicitudes_epp'),
          obtenerColeccionDirectaConEstado<UsuarioSistema>('usuarios')
        ]);
        empItems = resEmp.items;
        empCargaOk = resEmp.items.length > 0 || !resEmp.hayMas;
        ultimoEmpDoc = resEmp.ultimoDoc;
        hayMasEmp = resEmp.hayMas;
        solItems = ordenarSolicitudesRecientes(solRes.items);
        solCargaOk = solRes.ok;
        ultimoSolDoc = null;
        hayMasSol = false;
        evalData = evRes.items;
        evalCargaOk = evRes.ok;
        solEppData = solEppRes.items;
        solEppCargaOk = solEppRes.ok;
        usrData = usrRes.items;
        usrCargaOk = usrRes.ok;
      } else {
        // Consultas acotadas por titularidad para colaboradores y perfiles operativos (cumpliendo RBAC y Habeas Data)
        if (empId) {
          try {
            const empSnap = await getDoc(doc(db, 'empleados', empId));
            if (empSnap.exists()) {
              empItems = [{ ...(empSnap.data() as Empleado), id: empSnap.id }];
            }
          } catch {}
        } else if (tieneEmailVerificado && emailLower) {
          try {
            const empQ = query(collection(db, 'empleados'), where('email', '==', emailLower), limit(1));
            const empSnap = await getDocs(empQ);
            if (!empSnap.empty) {
              empItems = empSnap.docs.map(d => ({ ...(d.data() as Empleado), id: d.id }));
            }
          } catch {}
        }

        const empIdResuelto = empId || empItems[0]?.id;
        const listasSolEmpleado: Solicitud[][] = [];

        if (empIdResuelto) {
          try {
            const solSnap = await getDocs(
              query(collection(db, 'solicitudes'), where('empleadoId', '==', empIdResuelto), limit(100))
            );
            listasSolEmpleado.push(solSnap.docs.map(d => ({ ...(d.data() as Solicitud), id: d.id })));
          } catch {}
        }

        if (tieneEmailVerificado && emailLower) {
          try {
            const solEmailSnap = await getDocs(
              query(collection(db, 'solicitudes'), where('empleadoEmail', '==', emailLower), limit(100))
            );
            listasSolEmpleado.push(solEmailSnap.docs.map(d => ({ ...(d.data() as Solicitud), id: d.id })));
          } catch {}
        }

        if (listasSolEmpleado.length > 0) {
          solItems = fusionarSolicitudesUnicas(listasSolEmpleado);
          solCargaOk = true;
        }

        if (empIdResuelto && !esSST) {
          try {
            const evSnap = await getDocs(
              query(collection(db, 'evaluaciones'), where('empleadoId', '==', empIdResuelto), limit(25))
            );
            evalData = evSnap.docs.map(d => ({ ...(d.data() as EvaluacionDesempeno), id: d.id }));
          } catch {}

          if (!esDelegadoEpp) {
            try {
              const eppSolSnap = await getDocs(
                query(collection(db, 'solicitudes_epp'), where('empleadoId', '==', empIdResuelto), limit(25))
              );
              solEppData = eppSolSnap.docs.map(d => ({ ...(d.data() as SolicitudEntregaEPP), id: d.id }));
            } catch {}
          }
        }

        if (esSST) {
          const [evRes, solEppRes] = await Promise.all([
            obtenerColeccionDirectaConEstado<EvaluacionDesempeno>('evaluaciones'),
            obtenerColeccionDirectaConEstado<SolicitudEntregaEPP>('solicitudes_epp')
          ]);
          evalData = evRes.items;
          evalCargaOk = evRes.ok;
          solEppData = solEppRes.items;
          solEppCargaOk = solEppRes.ok;
        } else if (esDelegadoEpp) {
          const solEppRes = await obtenerColeccionDirectaConEstado<SolicitudEntregaEPP>('solicitudes_epp');
          solEppData = solEppRes.items;
          solEppCargaOk = solEppRes.ok;
        } else if (empIdResuelto) {
          solEppCargaOk = solEppData.length > 0;
        }

        if (empItems.length > 0) empCargaOk = true;
        if (evalData.length > 0) evalCargaOk = true;
        usrData = [currentUser];
        usrCargaOk = true;
      }

      if (empItems.length > 0) {
        const norm = normalizarListaEmpleados(empItems);
        setEmpleados(prev => {
          // Fusión segura: preserva páginas adicionales ya cargadas o ediciones locales no sobrescritas
          const fusionados = esConsultaGlobal ? fusionarColeccionPorId(norm, prev) : norm;
          if (esConsultaGlobal) {
            try {
              localStorage.setItem('bgroup_empleados_cache', JSON.stringify(fusionados));
            } catch {}
          }
          return fusionados;
        });
      } else if (esConsultaGlobal && !empCargaOk) {
        try {
          const cached = localStorage.getItem('bgroup_empleados_cache');
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed) && parsed.length > 0) {
              setEmpleados(prev => (prev.length > 0 ? prev : normalizarListaEmpleados(parsed)));
            }
          }
        } catch {}
      }
      setCursorUltimoEmpleado(ultimoEmpDoc);
      setHayMasEmpleadosNube(hayMasEmp);
      const resSol = { items: solItems, ultimoDoc: ultimoSolDoc, hayMas: hayMasSol };

      if (carRes.ok && carData.length > 0) {
        const seenId = new Set<string>();
        const seenNombre = new Set<string>();
        const uniqueCargos = carData.filter(c => {
          if (!c || !c.id || seenId.has(c.id)) return false;
          const nomKey = c.nombre?.trim().toLowerCase();
          if (nomKey && seenNombre.has(nomKey)) return false;
          seenId.add(c.id);
          if (nomKey) seenNombre.add(nomKey);
          return true;
        });
        setCargos(prev => fusionarColeccionPorId(uniqueCargos, prev));
      } else {
        // Si no hay cargos en Firestore o hubo fallo transitorio, conservar los ya cargados
        setCargos(prev => {
          const list = prev.length > 0 ? prev : (shouldOmitMocks ? [] : initialCargos);
          const seenId = new Set<string>();
          const seenNombre = new Set<string>();
          return list.filter(c => {
            if (!c || !c.id || seenId.has(c.id)) return false;
            const nomKey = c.nombre?.trim().toLowerCase();
            if (nomKey && seenNombre.has(nomKey)) return false;
            seenId.add(c.id);
            if (nomKey) seenNombre.add(nomKey);
            return true;
          });
        });
      }

      let uniqueProc: ProcesoOrganizacion[] = [];
      if (procRes.ok && procData.length > 0) {
        const seenP = new Set<string>();
        const filteredProc = procData.filter(p => {
          if (!p || !p.id || !p.nombre || !p.nombre.trim() || seenP.has(p.id)) return false;
          seenP.add(p.id);
          return true;
        });
        if (filteredProc.length > 0) {
          uniqueProc = filteredProc;
          setProcesos(prev => {
            const fusionados = fusionarColeccionPorId(filteredProc, prev);
            try {
              localStorage.setItem('bgroup_procesos', JSON.stringify(fusionados));
            } catch {}
            return fusionados;
          });
        }
      } else {
        // Nunca sobrescribir procesos personalizados con valores de ejemplo ante una lectura vacía o fallida
        setProcesos(prev => {
          uniqueProc = prev;
          return prev;
        });
      }

      const validProcIds = new Set(uniqueProc.map(p => p.id));
      const procMapByName = new Map(uniqueProc.map(p => [p.nombre.trim().toLowerCase(), p]));

      if (areaRes.ok && areaData.length > 0) {
        const seenA = new Set<string>();
        const uniqueArea = areaData
          .filter(a => {
            if (!a || !a.id || !a.nombre || !a.nombre.trim() || seenA.has(a.id)) return false;
            seenA.add(a.id);
            return true;
          })
          .map(a => {
            let pId = a.procesoId;
            let pNom = a.procesoNombre;
            if (!pId || !validProcIds.has(pId)) {
              if (pNom && procMapByName.has(pNom.trim().toLowerCase())) {
                const found = procMapByName.get(pNom.trim().toLowerCase())!;
                pId = found.id;
                pNom = found.nombre;
              } else if (uniqueProc[0]) {
                pId = uniqueProc[0].id;
                pNom = uniqueProc[0].nombre;
              }
            }
            return {
              ...a,
              procesoId: pId,
              procesoNombre: pNom
            };
          });
        setAreas(prev => {
          const fusionadas = fusionarColeccionPorId(uniqueArea, prev);
          try {
            localStorage.setItem('bgroup_areas', JSON.stringify(fusionadas));
          } catch {}
          return fusionadas;
        });
      }

      if (solCargaOk) {
        if (esConsultaGlobal) {
          setSolicitudes(prev => {
            if (!debeAplicarActualizacionRemota(solCargaOk, resSol.items, prev.length, esLimpio)) {
              return prev;
            }
            const fusionadas = fusionarSolicitudesUnicas([resSol.items, prev]);
            try {
              if (fusionadas.length > 0) {
                localStorage.setItem('bgroup_solicitudes_cache', JSON.stringify(fusionadas));
              }
            } catch {}
            return fusionadas;
          });
        } else if (resSol.items.length > 0) {
          setSolicitudes(prev => fusionarSolicitudesUnicas([resSol.items, prev]));
        }
        setCursorUltimaSolicitud(resSol.ultimoDoc);
        setHayMasSolicitudesNube(resSol.hayMas);
      }

      if (evalCargaOk) {
        setEvaluaciones(prev =>
          debeAplicarActualizacionRemota(evalCargaOk, evalData, prev.length, esLimpio)
            ? fusionarColeccionPorId(evalData, prev)
            : prev
        );
      }
      if (eppRes.ok) {
        setInventarioEpp(prev =>
          debeAplicarActualizacionRemota(eppRes.ok, eppData, prev.length, esLimpio)
            ? fusionarColeccionPorId(eppData, prev)
            : prev
        );
      }
      if (solEppCargaOk && solEppData.length > 0) {
        setSolicitudesEpp(prev => fusionarColeccionPorId(solEppData, prev));
      }
      if (usrCargaOk && usrData && usrData.length > 0) {
        const usrNormalizados = usrData.map(u => {
          const rolU = u.rol || 'empleado';
          const permsRaw = (Array.isArray(u.permisos) && u.permisos.length > 0)
            ? u.permisos
            : obtenerPermisosPorDefecto(rolU);
          return {
            ...u,
            rol: rolU,
            permisos: rolU === 'empleado' ? permsRaw.filter(p => p !== 'documentos') : permsRaw
          };
        });
        setUsuariosList(prev =>
          esConsultaGlobal ? fusionarColeccionPorId(usrNormalizados, prev) : usrNormalizados
        );
        // Solo cachear el directorio global cuando el usuario tiene permisos globales
        if (esConsultaGlobal) {
          try {
            localStorage.setItem('bgroup_usuarios_cache', JSON.stringify(usrNormalizados));
          } catch {}
        }

        if (esAdminFull && !indiceAccesoSincronizadoRef.current) {
          indiceAccesoSincronizadoRef.current = true;
          sincronizarIndiceAccesoColaboradoresLoteFB(usrNormalizados, empItems).catch(() => {});
        }
      }

      // Verificación de configuración de la empresa bajo demanda (sin listener continuo)
      try {
        const empresaData = await obtenerEmpresaFB();
        if (empresaData && empresaData.razonSocial) {
          setEmpresa(empresaData);
          try {
            localStorage.setItem('bgroup_empresa_config', JSON.stringify(empresaData));
          } catch {}
        }
        const configSnap = await getDoc(doc(db, 'configuracion_empresa', 'general'));
        if (configSnap.exists()) {
          const configData = configSnap.data();
          if (configData.datosLimpios) {
            localStorage.setItem('bgroup_datos_limpios', 'true');
            setEsLimpio(true);
          }
        }
      } catch (err) {
        console.debug('Configuración empresa verificada.');
      }

      setCloudSynced(true);
      setCloudError(null);
    } catch (err: any) {
      console.warn('Advertencia en sincronización bajo demanda:', err);
      setCloudSynced(false);
      const isOffline = err?.code === 'unavailable' || err?.message?.includes('Could not reach Cloud Firestore') || err?.message?.includes('offline');
      if (isOffline) {
        setCloudError('Modo local/offline activo: Trabajando con los datos en memoria del navegador. Se reconectará automáticamente cuando mejore el canal con Cloud Firestore.');
      } else {
        const codeStr = err?.code ? `[${err.code}] ` : '';
        setCloudError(`${codeStr}${err?.message || 'Error de conexión con Cloud Firestore backend'}`);
      }
    } finally {
      setCargandoNube(false);
    }
  }, [fbUser, currentUser]);

  // Carga de la siguiente página de empleados con cursores (limit(25), startAfter(cursor))
  const cargarMasEmpleadosNube = async () => {
    if (!fbUser || !cursorUltimoEmpleado || cargandoMasEmpleados) return;
    setCargandoMasEmpleados(true);
    try {
      const res = await obtenerColeccionPaginada<Empleado>('empleados', 25, cursorUltimoEmpleado);
      if (res.items.length > 0) {
        setEmpleados(prev => {
          const idsExistentes = new Set(prev.map(p => p.id));
          const nuevos = res.items.filter(item => !idsExistentes.has(item.id));
          return [...prev, ...nuevos];
        });
        setCursorUltimoEmpleado(res.ultimoDoc);
        setHayMasEmpleadosNube(res.hayMas);
      } else {
        setHayMasEmpleadosNube(false);
      }
    } catch (err) {
      console.warn('Error al cargar página paginada de empleados:', err);
    } finally {
      setCargandoMasEmpleados(false);
    }
  };

  // Carga de la siguiente página de solicitudes con cursores
  const cargarMasSolicitudesNube = async () => {
    if (!fbUser || !cursorUltimaSolicitud || cargandoMasSolicitudes) return;
    setCargandoMasSolicitudes(true);
    try {
      const res = await obtenerColeccionPaginada<Solicitud>('solicitudes', 25, cursorUltimaSolicitud);
      if (res.items.length > 0) {
        setSolicitudes(prev => {
          const idsExistentes = new Set(prev.map(s => s.id));
          const nuevos = res.items.filter(item => !idsExistentes.has(item.id));
          return [...prev, ...nuevos];
        });
        setCursorUltimaSolicitud(res.ultimoDoc);
        setHayMasSolicitudesNube(res.hayMas);
      } else {
        setHayMasSolicitudesNube(false);
      }
    } catch (err) {
      console.warn('Error al cargar página paginada de solicitudes:', err);
    } finally {
      setCargandoMasSolicitudes(false);
    }
  };

  // Carga inicial y refresco bajo demanda sin listeners onSnapshot permanentes
  useEffect(() => {
    // Carga pública temprana de la configuración institucional (logo, lema) para Login y Verificador
    obtenerEmpresaFB().then(empresaData => {
      if (empresaData && empresaData.razonSocial) {
        setEmpresa(empresaData);
        try {
          localStorage.setItem('bgroup_empresa_config', JSON.stringify(empresaData));
        } catch {}
      }
    }).catch(() => {
      // Uso de caché local o valores predeterminados
    });

    if (!authReady || !fbUser || !currentUser) {
      setCloudSynced(false);
      return;
    }

    setCloudSynced(true);
    recargarDatosBajoDemanda();

    // Refresco manual o al volver a enfocar la ventana
    const handleFocus = () => {
      recargarDatosBajoDemanda();
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [authReady, fbUser, currentUser, recargarDatosBajoDemanda]);

  // Handlers con Trazabilidad Inmutable y bloqueo estricto para perfiles de Solo Lectura
  const handleAddEmpleado = async (
    empleadoRaw: Empleado,
    opciones?: { crearUsuario?: boolean; passwordTemporal?: string }
  ) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('crear colaborador');
    }
    const emailNormalizado = (
      empleadoRaw.email ||
      empleadoRaw.contacto?.correoCorporativo ||
      empleadoRaw.contacto?.correoPersonal ||
      ''
    ).trim().toLowerCase();

    const empleado = normalizarCodigoEmpleado({
      ...empleadoRaw,
      email: emailNormalizado
    });

    setEmpleados(prev => {
      const updated = [...prev.filter(e => e.id !== empleado.id), empleado];
      try {
        localStorage.setItem('bgroup_empleados_cache', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await guardarEmpleadoFB(empleado, currentUser);
    } catch (err) {
      console.warn('Error al guardar empleado en Firestore:', err);
    }

    let usuarioCreado: UsuarioSistema | undefined;
    let resultadoEnvio: any;
    const passwordAsignado = (opciones?.passwordTemporal || '').trim() || generarPasswordTemporalSeguro();

    if (opciones?.crearUsuario && (emailNormalizado || empleado.persona?.numeroDocumento)) {
      const emailFinal = (emailNormalizado || `${empleado.documento || empleado.codigo}@bgroup.com.co`).trim().toLowerCase();
      const nuevoUsuario: UsuarioSistema = {
        id: `usr-${empleado.id}`,
        nombre: empleado.nombre,
        documento: empleado.documento,
        email: emailFinal,
        rol: 'empleado',
        cargoNombre: empleado.laboral?.cargoNombre || 'Colaborador',
        estado: 'activo',
        ultimoAcceso: 'Nunca',
        fechaCreacion: new Date().toISOString().slice(0, 10),
        dobleFactorHabilitado: false,
        permisos: obtenerPermisosPorDefecto('empleado'),
        empleadoId: empleado.id,
        requiereCambioPassword: true
      };

      const authRes = await registrarUsuarioEnAuth(emailFinal, passwordAsignado, empleado.nombre);
      if (authRes.success && authRes.uid) {
        nuevoUsuario.id = authRes.uid;
        try {
          await guardarUsuarioFB(nuevoUsuario);
          setUsuariosList(prev => [
            ...prev.filter(u => u.id !== nuevoUsuario.id && (u.email || '').trim().toLowerCase() !== emailFinal),
            nuevoUsuario
          ]);
          usuarioCreado = nuevoUsuario;
          resultadoEnvio = {
            success: true,
            uid: authRes.uid,
            method: 'firebase_auth',
            esEnlaceRestablecimiento: false,
            message: authRes.created
              ? `Cuenta creada y activada en Firebase Authentication para ${emailFinal}. El colaborador ya puede iniciar sesión con la contraseña asignada.`
              : `Cuenta verificada en Firebase Authentication para ${emailFinal}. El colaborador puede iniciar sesión con la contraseña asignada.`
          };
        } catch (errSave: any) {
          console.warn('Error al guardar perfil de usuario en Firestore:', errSave);
          resultadoEnvio = {
            success: false,
            method: 'error_auth',
            errorDetalle: errSave?.code || errSave?.message,
            message: `La cuenta Auth se creó (${authRes.uid}), pero falló el guardado del perfil en Firestore: ${errSave?.message || 'Error de permisos'}.`
          };
          usuarioCreado = nuevoUsuario;
        }
      } else {
        // Si falló el registro en Firebase Auth, guardar el perfil pendiente para gestión en UsuariosView pero informar el error real
        try {
          await guardarUsuarioFB(nuevoUsuario);
          setUsuariosList(prev => [
            ...prev.filter(u => u.id !== nuevoUsuario.id && (u.email || '').trim().toLowerCase() !== emailFinal),
            nuevoUsuario
          ]);
        } catch (errSave: any) {
          console.warn('Error al guardar perfil pendiente en Firestore:', errSave);
        }
        usuarioCreado = nuevoUsuario;
        resultadoEnvio = {
          success: false,
          method: 'error_auth',
          errorDetalle: authRes.code || 'auth-error',
          message: authRes.message || 'No fue posible crear la cuenta en Firebase Authentication con la contraseña asignada.'
        };
      }
    }

    return {
      usuarioCreado,
      passwordTemporal: passwordAsignado,
      resultadoEnvio
    };
  };

  const handleUpdateEmpleado = async (empleadoRaw: Empleado) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('actualizar colaborador');
    }
    const empleado = normalizarCodigoEmpleado(empleadoRaw);
    setEmpleados(prev => {
      const updated = prev.map(e => e.id === empleado.id ? empleado : e);
      try {
        localStorage.setItem('bgroup_empleados_cache', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await guardarEmpleadoFB(empleado, currentUser);
    } catch (err) {
      console.warn('Error al actualizar empleado en Firestore:', err);
    }
  };

  const handleDeleteEmpleado = async (id: string) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('eliminar colaborador');
    }
    const victima = empleados.find(e => e.id === id);
    if (fbUser) {
      await eliminarEmpleadoFB(id, victima?.nombre, currentUser);
    } else {
      try {
        await eliminarEmpleadoFB(id, victima?.nombre, currentUser);
      } catch (err) {
        console.warn('Error al eliminar empleado en Firestore:', err);
      }
    }
    setEmpleados(prev => {
      const updated = prev.filter(e => e.id !== id);
      try {
        localStorage.setItem('bgroup_empleados_cache', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleEmpleadosImportados = (nuevos: Empleado[]) => {
    if (esPerfilSoloLectura(currentUser)) return;
    setEmpleados(prev => [...prev, ...nuevos]);
  };

  const handleUpdateEmpresa = async (nuevaEmpresa: ConfiguracionEmpresa) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('actualizar empresa');
    }
    setEmpresa(nuevaEmpresa);
    try {
      localStorage.setItem('bgroup_empresa_config', JSON.stringify(nuevaEmpresa));
    } catch {}
    try {
      await guardarEmpresaFB(nuevaEmpresa, currentUser);
    } catch (err) {
      console.warn('Error al guardar datos de la empresa en Firestore:', err);
    }
  };

  const handleAddCargo = async (cargo: Cargo) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('crear cargo');
    }
    setCargos(prev => {
      const filtered = prev.filter(c => c.id !== cargo.id);
      return [...filtered, cargo];
    });
    try {
      await guardarCargoFB(cargo, currentUser);
    } catch (err) {
      console.warn('Error al guardar cargo en Firestore:', err);
    }
  };

  const handleUpdateCargo = async (cargo: Cargo) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('actualizar cargo');
    }
    setCargos(prev => prev.map(c => c.id === cargo.id ? cargo : c));
    try {
      await guardarCargoFB(cargo, currentUser);
    } catch (err) {
      console.warn('Error al actualizar cargo en Firestore:', err);
    }
  };

  const handleDeleteCargo = async (id: string) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('eliminar cargo');
    }
    const victima = cargos.find(c => c.id === id);
    setCargos(prev => prev.filter(c => c.id !== id));
    try {
      await eliminarCargoFB(id, victima?.nombre, currentUser);
    } catch (err) {
      console.warn('Error al eliminar cargo en Firestore:', err);
    }
  };

  const handleAddArea = async (area: AreaOrganizacion) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('crear área');
    }
    setAreas(prev => {
      const idx = prev.findIndex(a => a.id === area.id);
      const updated = idx >= 0 ? prev.map(a => a.id === area.id ? area : a) : [...prev, area];
      try {
        localStorage.setItem('bgroup_areas', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await guardarAreaFB(area, currentUser);
    } catch (err) {
      console.warn('Error al guardar área en Firestore:', err);
      throw err;
    }
  };

  const handleUpdateArea = async (area: AreaOrganizacion) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('actualizar área');
    }
    setAreas(prev => {
      const updated = prev.map(a => a.id === area.id ? area : a);
      try {
        localStorage.setItem('bgroup_areas', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await guardarAreaFB(area, currentUser);
    } catch (err) {
      console.warn('Error al actualizar área en Firestore:', err);
      throw err;
    }
  };

  const handleDeleteArea = async (id: string) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('eliminar área');
    }
    const victima = areas.find(a => a.id === id);
    setAreas(prev => {
      const updated = prev.filter(a => a.id !== id);
      try {
        localStorage.setItem('bgroup_areas', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await eliminarAreaFB(id, victima?.nombre, currentUser);
    } catch (err) {
      console.warn('Error al eliminar área en Firestore:', err);
      throw err;
    }
  };

  const handleAddProceso = async (proceso: ProcesoOrganizacion) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('crear proceso');
    }
    setProcesos(prev => {
      const idx = prev.findIndex(p => p.id === proceso.id);
      const updated = idx >= 0 ? prev.map(p => p.id === proceso.id ? proceso : p) : [...prev, proceso];
      try {
        localStorage.setItem('bgroup_procesos', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await guardarProcesoFB(proceso, currentUser);
    } catch (err) {
      console.warn('Error al guardar proceso en Firestore:', err);
      throw err;
    }
  };

  const handleUpdateProceso = async (proceso: ProcesoOrganizacion) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('actualizar proceso');
    }
    setProcesos(prev => {
      const updated = prev.map(p => p.id === proceso.id ? proceso : p);
      try {
        localStorage.setItem('bgroup_procesos', JSON.stringify(updated));
      } catch {}
      return updated;
    });
    try {
      await guardarProcesoFB(proceso, currentUser);
    } catch (err) {
      console.warn('Error al actualizar proceso en Firestore:', err);
      throw err;
    }
  };

  const handleDeleteProceso = async (id: string) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('eliminar proceso');
    }
    const victima = procesos.find(p => p.id === id);
    const restantes = procesos.filter(p => p.id !== id);
    setProcesos(restantes);
    try {
      localStorage.setItem('bgroup_procesos', JSON.stringify(restantes));
    } catch {}

    // Reasignar áreas vinculadas al proceso eliminado para prevenir áreas huérfanas
    setAreas(prev => {
      const fallbackProc = restantes[0];
      const updatedAreas = prev.map(a => {
        if (a.procesoId === id) {
          return {
            ...a,
            procesoId: fallbackProc?.id,
            procesoNombre: fallbackProc?.nombre
          };
        }
        return a;
      });
      try {
        localStorage.setItem('bgroup_areas', JSON.stringify(updatedAreas));
      } catch {}
      return updatedAreas;
    });

    try {
      await eliminarProcesoFB(id, victima?.nombre, currentUser);
    } catch (err) {
      console.warn('Error al eliminar proceso en Firestore:', err);
      throw err;
    }
  };

  const handleAddSolicitud = async (nuevaSolicitud: Solicitud) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('radicar solicitud');
    }
    if (!fbUser) {
      throw new Error('Su sesión de autenticación no está activa. Por favor cierre sesión e ingrese nuevamente para radicar la solicitud.');
    }
    const emailNormalizado = normalizarEmailSolicitud(
      nuevaSolicitud.empleadoEmail || currentUser?.email || fbUser?.email
    );
    const solicitudNormalizada: Solicitud = {
      ...nuevaSolicitud,
      empleadoEmail: emailNormalizado,
      estado: nuevaSolicitud.estado || 'Radicada',
      fechaCreacion: nuevaSolicitud.fechaCreacion || new Date().toISOString().slice(0, 10)
    };

    try {
      await guardarSolicitudGeneralFB(solicitudNormalizada);
    } catch (err: any) {
      console.error('Error al guardar solicitud en Firestore:', {
        code: err?.code,
        message: err?.message,
        uid: fbUser?.uid,
        rol: currentUser?.rol,
        estado: solicitudNormalizada.estado,
        solicitudId: solicitudNormalizada.id
      });
      const detalle = err?.code === 'permission-denied'
        ? 'No tiene permisos en la base de datos para radicar esta solicitud.'
        : err?.message || 'Error de conexión con la base de datos.';
      throw new Error(`No se pudo guardar la solicitud en la nube. ${detalle}`);
    }

    setSolicitudes(prev => {
      const next = fusionarSolicitudesUnicas([[solicitudNormalizada], prev]);
      if (currentUser?.rol === 'superadmin' || currentUser?.rol === 'admin_gh') {
        try {
          localStorage.setItem('bgroup_solicitudes_cache', JSON.stringify(next));
        } catch {}
      }
      return next;
    });

    try {
      await registrarEventoAuditoria(
        'CREACION',
        'solicitudes',
        `Nueva solicitud radicada: ${solicitudNormalizada.tipo} para empleado ${solicitudNormalizada.empleadoId}`,
        currentUser,
        solicitudNormalizada.id
      );
    } catch (err) {
      console.warn('Advertencia al registrar auditoría de solicitud:', err);
    }
  };

  const handleUpdateEstadoSolicitud = async (id: string, nuevoEstado: EstadoSolicitud, comentario: string) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('aprobar o rechazar solicitudes');
    }
    // Protección RBAC estricta coherente con firestore.rules (isAdmin)
    if (!puedeAprobarSolicitudesGenerales(currentUser)) {
      console.warn('[Seguridad RBAC] Intento no autorizado de cambiar estado de solicitud bloqueado:', currentUser?.email);
      throw new Error('No tiene permisos para aprobar o rechazar solicitudes laborales.');
    }

    let solicitudModificada = solicitudes.find(s => s.id === id);
    if (!solicitudModificada) {
      try {
        const snap = await getDoc(doc(db, 'solicitudes', id));
        if (snap.exists()) {
          solicitudModificada = { ...(snap.data() as Solicitud), id: snap.id };
        }
      } catch (err) {
        console.warn('No se pudo recuperar la solicitud desde Firestore:', err);
      }
    }
    if (!solicitudModificada) {
      throw new Error('La solicitud seleccionada no se encontró en la base de datos. Actualice la lista e intente nuevamente.');
    }

    const nuevoEventoHistorial = {
      fecha: new Date().toISOString().replace('T', ' ').slice(0, 16),
      usuarioNombre: currentUser?.nombre || 'Administrador GH',
      estadoAnterior: solicitudModificada.estado,
      estadoNuevo: nuevoEstado,
      comentario
    };

    const actualizada: Solicitud = {
      ...solicitudModificada,
      estado: nuevoEstado,
      decisorId: currentUser?.id || null,
      comentario,
      fechaDecision: new Date().toISOString().slice(0, 10),
      historialRespuestas: [...(solicitudModificada.historialRespuestas || []), nuevoEventoHistorial]
    };

    const estadoPrevio = solicitudes;
    setSolicitudes(prev => {
      const existe = prev.some(s => s.id === id);
      const next = existe ? prev.map(s => (s.id === id ? actualizada : s)) : fusionarSolicitudesUnicas([[actualizada], prev]);
      if (currentUser?.rol === 'superadmin' || currentUser?.rol === 'admin_gh') {
        try {
          localStorage.setItem('bgroup_solicitudes_cache', JSON.stringify(next));
        } catch {}
      }
      return next;
    });

    try {
      await guardarSolicitudGeneralFB(actualizada);
    } catch (err: any) {
      setSolicitudes(estadoPrevio);
      console.error('Error al actualizar solicitud en Firestore:', err);
      const detalle = err?.code === 'permission-denied'
        ? 'No tiene permisos en la base de datos para cambiar el estado de esta solicitud.'
        : err?.message || 'Error de conexión con la base de datos.';
      throw new Error(`No se pudo actualizar la solicitud en la nube. ${detalle}`);
    }

    try {
      await registrarEventoAuditoria(
        'ACTUALIZACION',
        'solicitudes',
        `Solicitud ${actualizada.tipo} #${id} cambiada a ${nuevoEstado} por ${currentUser?.nombre || 'Administrador'}`,
        currentUser,
        id
      );
    } catch (err) {
      console.warn('Advertencia al registrar auditoría de actualización:', err);
    }
  };

  const handleSaveEvaluacion = async (evaluacion: EvaluacionDesempeno) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('guardar evaluación');
    }
    setEvaluaciones(prev => {
      const exists = prev.some(e => e.id === evaluacion.id);
      if (exists) {
        return prev.map(e => e.id === evaluacion.id ? evaluacion : e);
      }
      return [evaluacion, ...prev];
    });

    try {
      await guardarEvaluacionFB(evaluacion);
      await registrarEventoAuditoria(
        'ACTUALIZACION',
        'evaluaciones',
        `Evaluación de desempeño registrada para empleado ${evaluacion.empleadoId} (Puntaje: ${evaluacion.puntajeFinal} pts)`,
        currentUser,
        evaluacion.id
      );
    } catch (err) {
      console.warn('Error al guardar evaluación en Firestore:', err);
    }
  };

  const handleDeleteEvaluacion = (evaluacionId: string) => {
    if (esPerfilSoloLectura(currentUser)) return;
    setEvaluaciones(prev => prev.filter(e => e.id !== evaluacionId));
  };

  const handleActualizarInventarioEpp = async (nuevos: ItemInventarioEPP[]) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('actualizar inventario EPP');
    }
    setInventarioEpp(nuevos);
    guardarInventarioEppLoteFB(nuevos).catch(err => {
      console.warn('Error al persistir lote de inventario EPP:', err);
    });
  };

  const handleActualizarSolicitudesEpp = async (nuevas: SolicitudEntregaEPP[]) => {
    if (esPerfilSoloLectura(currentUser)) {
      lanzarErrorSoloLectura('actualizar solicitudes EPP');
    }
    setSolicitudesEpp(nuevas);
    guardarSolicitudesEppLoteFB(nuevas).catch(err => {
      console.warn('Error al persistir lote de solicitudes EPP:', err);
    });
  };

  const handleActualizarUsuarios = (nuevos: UsuarioSistema[]) => {
    if (esPerfilSoloLectura(currentUser)) return;
    setUsuariosList(nuevos);
    try {
      localStorage.setItem('bgroup_usuarios_cache', JSON.stringify(nuevos));
    } catch {}
  };

  const handleDatosLimpiados = () => {
    if (esPerfilSoloLectura(currentUser) || currentUser?.rol !== 'superadmin') return;
    localStorage.setItem('bgroup_datos_limpios', 'true');
    localStorage.removeItem('bgroup_solicitudes_cache');
    localStorage.removeItem('bgroup_vacaciones_controles');
    localStorage.removeItem('bgroup_vacaciones_solicitudes');
    localStorage.removeItem('bgroup_votaciones');
    localStorage.removeItem('bgroup_novedades_nomina');
    setEsLimpio(true);
    setEmpleados([]);
    setSolicitudes([]);
    setEvaluaciones([]);
    setSolicitudesEpp([]);
    setInventarioEpp(prev => prev.map(item => ({ ...item, stockActual: 0 })));
    setCargos(initialCargos);

    registrarEventoAuditoria(
      'PURGA_DATOS',
      'sistema',
      'Purga de datos de prueba para pase a producción ejecutada por el Superadministrador',
      currentUser
    );
  };

  const handleLimpiarEpp = () => {
    if (esPerfilSoloLectura(currentUser) || currentUser?.rol !== 'superadmin') return;
    setSolicitudesEpp([]);
    setInventarioEpp(prev => prev.map(item => ({ ...item, stockActual: 0 })));
  };

  const handleLimpiarCapacitaciones = () => {
    if (esPerfilSoloLectura(currentUser) || currentUser?.rol !== 'superadmin') return;
    window.dispatchEvent(new Event('storage'));
  };

  const handleLimpiarEstructura = () => {
    if (esPerfilSoloLectura(currentUser) || currentUser?.rol !== 'superadmin') return;
    setCargos(initialCargos);
  };

  const handleCatalogoCargado = () => {
    if (esPerfilSoloLectura(currentUser) || currentUser?.rol !== 'superadmin') return;
    setInventarioEpp(INITIAL_INVENTARIO_EPP.map(item => ({
      ...item,
      stockActual: 0
    })));
  };

  return (
    <SyncContext.Provider
      value={{
        areas,
        procesos,
        cargos,
        empleados,
        solicitudes,
        evaluaciones,
        inventarioEpp,
        solicitudesEpp,
        usuariosList,
        cloudSynced,
        cloudError,
        esLimpio,
        setEsLimpio,
        handleAddEmpleado,
        handleUpdateEmpleado,
        handleDeleteEmpleado,
        handleEmpleadosImportados,
        handleAddCargo,
        handleUpdateCargo,
        handleDeleteCargo,
        handleAddArea,
        handleUpdateArea,
        handleDeleteArea,
        handleAddProceso,
        handleUpdateProceso,
        handleDeleteProceso,
        handleAddSolicitud,
        handleUpdateEstadoSolicitud,
        handleSaveEvaluacion,
        handleDeleteEvaluacion,
        handleActualizarInventarioEpp,
        handleActualizarSolicitudesEpp,
        handleActualizarUsuarios,
        handleDatosLimpiados,
        handleLimpiarEpp,
        handleLimpiarCapacitaciones,
        handleLimpiarEstructura,
        handleCatalogoCargado,
        recargarDatosBajoDemanda,
        empresa,
        handleUpdateEmpresa,
        cargandoNube,
        hayMasEmpleadosNube,
        cargandoMasEmpleados,
        cargarMasEmpleadosNube,
        hayMasSolicitudesNube,
        cargandoMasSolicitudes,
        cargarMasSolicitudesNube
      }}
    >
      {children}
    </SyncContext.Provider>
  );
};

export const useCompanySync = (): SyncContextType => {
  const context = useContext(SyncContext);
  if (!context) {
    throw new Error('useCompanySync debe ser usado dentro de un SyncProvider');
  }
  return context;
};

export const useCompanySyncOptional = (): SyncContextType | undefined => {
  return useContext(SyncContext);
};
