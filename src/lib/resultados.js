/* ============================================================
   RESULTADOS POR RESPUESTA (solo sesión)
   Almacén en memoria de lo que devolvió cada borrador al
   ejecutarse, en orden de primera ejecución. Lógica pura: el
   Map lo aporta el llamante (se pierde al recargar la página).
   ============================================================ */

import { huellaCodigo } from './progreso.js';

/** Clave única de un resultado: ruta + borrador (los ids son por ejercicio). */
export const claveResultado = (ruta, id) => `${ruta}:${id}`;

/**
 * Guarda (o actualiza) el resultado de una respuesta.
 * `Map.set` sobre una clave existente **conserva su posición**:
 * re-ejecutar actualiza en su sitio; la primera ejecución añade al final.
 */
export function guardarResultado(store, clave, dato) {
  store.set(clave, dato);
}

/** Olvida el resultado (borrador borrado o código limpiado). */
export function olvidarResultado(store, clave) {
  store.delete(clave);
}

/**
 * Bloques a mostrar para `ruta`, en orden de primera ejecución:
 * - solo borradores que siguen existiendo (los borrados desaparecen),
 * - con su nombre actual (renombrar se refleja sin tocar el store),
 * - sin código vacío,
 * - `desactualizado: true` si el código cambió desde la última ejecución.
 *
 * @param {Map} store
 * @param {string} ruta
 * @param {{activo: string, borradores: Array<{id: string, nombre: string, codigo: string}>}} borradores
 * @returns {Array<{clave: string, id: string, nombre: string, codigo: string, resumen: object, desactualizado: boolean}>}
 */
export function resultadosDe(store, ruta, borradores) {
  const porId = new Map(borradores.borradores.map((b) => [b.id, b]));
  const prefijo = `${ruta}:`;
  const bloques = [];

  for (const [clave, dato] of store) {
    if (!clave.startsWith(prefijo)) continue;
    const id = clave.slice(prefijo.length);
    const borrador = porId.get(id);
    if (!borrador || !borrador.codigo.trim()) continue;

    bloques.push({
      clave,
      id,
      nombre: borrador.nombre,
      codigo: borrador.codigo,
      resumen: dato.resumen,
      desactualizado: huellaCodigo(borrador.codigo) !== dato.huella,
    });
  }
  return bloques;
}
