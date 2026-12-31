/* ============================================================
   PLANTILLA DE RESPUESTA: esqueleto con el que nace cada
   respuesta nueva en el editor. Formato:

     // Idea: describe tu estrategia. Tiempo: O(?)  Espacio: O(?)
     // export function solucion2(limite) {
     //   ← aquí va el cursor, listo para escribir
     // }

   El número coincide con "Respuesta N" del selector y los
   parámetros salen de la primera solución de fábrica
   (soluciones.js). Lógica pura (sin DOM) — se prueba con
   `node --test`.
   ============================================================ */

import { extraerSoluciones } from './codigo.js';

/** Parámetros usados cuando no se pueden leer de soluciones.js. */
const PARAMS_POR_DEFECTO = 'entrada';

// export function f(a, b)  |  export const f = (a, b) => …
const RE_FUNCION = /export\s+(?:async\s+)?function\s*\*?\s*[\w$]+\s*\(([^)]*)\)/;
const RE_CONST = /export\s+(?:const|let|var)\s+[\w$]+\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/;

const ES_IDENTIFICADOR = /^[A-Za-z_$][\w$]*$/;

/**
 * Deja la lista de parámetros como identificadores simples separados
 * por coma. Si hay destructuring, rest, comillas raras o lo que sea
 * que no sepamos escribir tal cual, vuelve a `entrada`.
 */
function limpiarParams(texto) {
  const crudo = String(texto ?? '').trim();
  if (!crudo) return PARAMS_POR_DEFECTO;

  const partes = crudo.split(',').map((parte) => parte.replace(/\s*=.*$/, '').trim());
  if (partes.length && partes.every((parte) => ES_IDENTIFICADOR.test(parte))) {
    return partes.join(', ');
  }
  return PARAMS_POR_DEFECTO;
}

/**
 * Parámetros de la primera función exportada de `soluciones.js`.
 * @param {string} fuente código de soluciones.js (puede ser '')
 * @returns {string} por ejemplo "limite" o "a, b"; nunca vacío
 */
export function paramsDeSoluciones(fuente) {
  if (typeof fuente !== 'string' || !fuente.trim()) return PARAMS_POR_DEFECTO;

  for (const fragmento of extraerSoluciones(fuente).values()) {
    const coincidencia = RE_FUNCION.exec(fragmento) ?? RE_CONST.exec(fragmento);
    if (!coincidencia) continue;
    const params = limpiarParams(coincidencia[1]);
    if (params !== PARAMS_POR_DEFECTO) return params;
  }
  return PARAMS_POR_DEFECTO;
}

/**
 * Esqueleto de una respuesta nueva (cuerpo vacío, para escribir
 * encima de inmediato).
 * @param {{numero?: number, params?: string}} [opciones]
 * @returns {string}
 */
export function plantillaRespuesta({ numero = 1, params } = {}) {
  const n = Number.isInteger(numero) && numero > 0 ? numero : 1;
  const lista = limpiarParams(params ?? PARAMS_POR_DEFECTO);

  return [
    '/** Idea: describe tu estrategia. Tiempo: O(?)  Espacio: O(?) */',
    `export function solucion${n}(${lista}) {`,
    '  ',
    '}',
    '',
  ].join('\n');
}

/**
 * Posición del cursor dentro del esqueleto: al final de la línea del
 * cuerpo (la de la indentación), lista para escribir.
 * @param {string} codigo
 * @returns {number} índice en `codigo`, o -1 si no hay estructura de función
 */
export function cursorDePlantilla(codigo) {
  const src = String(codigo ?? '');
  const apertura = src.indexOf('{\n');
  if (apertura === -1) return -1;
  const finLinea = src.indexOf('\n', apertura + 2);
  return finLinea === -1 ? src.length : finLinea;
}
