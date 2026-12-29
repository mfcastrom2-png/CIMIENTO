/**
 * Utilidades de integridad para sincronización de colecciones.
 * Evitan que recargas parciales, errores transitorios o respuestas vacías
 * borren o sobrescriban registros ya cargados en memoria o caché local.
 */

/**
 * Fusiona registros remotos con el estado previo preservando los elementos existentes
 * cuyos IDs no vienen en la respuesta remota (ej. paginación o cambios pendientes).
 * Cuando un mismo ID existe en ambas fuentes, prevalece la versión remota más reciente.
 */
export function fusionarColeccionPorId<T extends { id?: string }>(
  remotos: T[],
  previos: T[]
): T[] {
  const mapa = new Map<string, T>();
  const orden: string[] = [];

  for (const item of remotos || []) {
    if (!item || !item.id) continue;
    if (!mapa.has(item.id)) {
      orden.push(item.id);
    }
    mapa.set(item.id, item);
  }

  for (const item of previos || []) {
    if (!item || !item.id) continue;
    if (!mapa.has(item.id)) {
      orden.push(item.id);
      mapa.set(item.id, item);
    }
  }

  return orden.map(id => mapa.get(id)!);
}

/**
 * Determina si una respuesta remota puede actualizar el estado local de forma segura.
 * Rechaza sobrescribir datos ya cargados cuando la lectura falló o vino vacía inesperadamente.
 */
export function debeAplicarActualizacionRemota<T>(
  cargaOk: boolean,
  itemsRemotos: T[],
  cantidadPrevia: number,
  ambienteLimpioExplicitamente = false
): boolean {
  if (!cargaOk) return false;
  if (itemsRemotos.length > 0) return true;
  if (cantidadPrevia === 0) return true;
  return ambienteLimpioExplicitamente;
}
