/* ============================================================
   Análisis del código fuente: extracción de las funciones
   exportadas y compilación del código del usuario.
   Sin dependencias: lo importa también el arranque de la app.
   ============================================================ */

const esComentario = (src, i) => src[i] === '/' && (src[i + 1] === '/' || src[i + 1] === '*');

// Si en i empieza un string, comentario, plantilla o regex, retorna dónde termina; si no, retorna i
function saltar(src, i, previo) {
  const c = src[i];
  const d = src[i + 1];

  if (c === '/' && d === '/') {
    const f = src.indexOf('\n', i);
    return f === -1 ? src.length : f;
  }
  if (c === '/' && d === '*') {
    const f = src.indexOf('*/', i + 2);
    return f === -1 ? src.length : f + 2;
  }
  if (c === '"' || c === "'") {
    let j = i + 1;
    while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
    return j + 1;
  }
  if (c === '`') {
    let j = i + 1;
    while (j < src.length && src[j] !== '`') {
      if (src[j] === '\\') j += 2;
      else if (src[j] === '$' && src[j + 1] === '{') j = cerrarLlave(src, j + 2);
      else j++;
    }
    return j + 1;
  }
  if (c === '/' && (previo === '' || '(,=:[!&|?{};+-*%<>~^'.includes(previo))) {
    let j = i + 1;
    let clase = false;
    while (j < src.length && src[j] !== '\n') {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === '[') clase = true;
      else if (src[j] === ']') clase = false;
      else if (src[j] === '/' && !clase) return j + 1;
      j++;
    }
  }
  return i;
}

// Recorre hasta la llave que cierra una interpolación ${ ... }
function cerrarLlave(src, i) {
  let prof = 1;
  let previo = '';
  while (i < src.length) {
    const salto = saltar(src, i, previo);
    if (salto !== i) {
      if (!esComentario(src, i)) previo = ')';
      i = salto;
      continue;
    }
    const c = src[i];
    if (c === '{') prof++;
    else if (c === '}' && --prof === 0) return i + 1;
    if (!/\s/.test(c)) previo = c;
    i++;
  }
  return src.length;
}

// ¿La expresión sigue después de un cierre? (=> , .método , operadores)
function continua(src, i) {
  let j = i;
  while (j < src.length && /\s/.test(src[j])) j++;
  if (src.startsWith('=>', j)) return true;
  return '.?(+*%&|<>'.includes(src[j] ?? '') && !esComentario(src, j);
}

// Retorna el índice donde termina la declaración, o -1 si no logra determinarlo
function finDeclaracion(src, i, esFuncion) {
  let prof = 0;
  let previo = '';

  while (i < src.length) {
    const salto = saltar(src, i, previo);
    if (salto !== i) {
      if (!esComentario(src, i)) previo = ')';
      i = salto;
      continue;
    }

    const c = src[i];
    if ('([{'.includes(c)) {
      prof++;
    } else if (')]}'.includes(c)) {
      prof--;
      if (prof < 0) return -1;
      if (prof === 0) {
        if (esFuncion && c === '}') return i + 1;
        if (!esFuncion && !continua(src, i + 1)) return src[i + 1] === ';' ? i + 2 : i + 1;
      }
    } else if (c === ';' && prof === 0 && !esFuncion) {
      return i + 1;
    } else if (c === '\n' && prof === 0 && !esFuncion && previo && !'=,+-*/%&|?:<>.('.includes(previo)) {
      return i;
    }

    if (!/\s/.test(c)) previo = c;
    i++;
  }
  return -1;
}

// Incluye los comentarios que están pegados encima de la declaración (sin línea en blanco)
function inicioConComentarios(src, inicio) {
  let pos = inicio;
  while (pos > 0) {
    const finLinea = pos - 1;
    const inicioLinea = src.lastIndexOf('\n', finLinea - 1) + 1;
    const linea = src.slice(inicioLinea, finLinea).trim();

    if (linea.startsWith('//')) {
      pos = inicioLinea;
    } else if (linea.endsWith('*/')) {
      const ini = src.lastIndexOf('/*', finLinea);
      if (ini === -1) break;
      pos = src.lastIndexOf('\n', ini - 1) + 1;
    } else {
      break;
    }
  }
  return pos;
}

/* ============================================================
   Compilación del código que escribe el usuario en el editor
   ============================================================ */

/** Nombre con el que aparece el código del usuario en la terminal y en la tarjeta. */
export const NOMBRE_USUARIO = 'TU CÓDIGO';

// Declaraciones de nivel superior (con o sin "export" / "default")
const RE_DECLARACION_TOPLEVEL =
  /^[ \t]*(?:export\s+)?(?:default\s+)?(?:(?:async\s+)?function\s*\*?\s*([\w$]+)|(?:const|let|var)\s+([\w$]+))/gm;

// "export"/"export default" previos a una declaración: se eliminan para poder compilar con new Function
const RE_EXPORT =
  /\bexport\s+(?:default\s+)?(?=(?:async\s+)?(?:function|const|let|var|class)\b)/g;

/**
 * Compila el código del editor del usuario y devuelve sus funciones de
 * nivel superior como soluciones ejecutables.
 * - Si el código exporta funciones (`export function ...`), solo esas cuentan.
 * - Si no exporta nada, todas las funciones declaradas son candidatas.
 * @returns {{ soluciones: Array<{nombre: string, fn: Function}>, error: string|null, vacio: boolean }}
 */
export function compilarCodigoUsuario(fuente, { limiteMs = LIMITE_MS } = {}) {
  const src = String(fuente ?? '').replace(/\r\n/g, '\n');
  if (!src.trim()) return { soluciones: [], error: null, vacio: true };

  const exportadas = extraerSoluciones(src);
  const nombres = exportadas.size
    ? [...exportadas.keys()]
    : [...new Set([...src.matchAll(RE_DECLARACION_TOPLEVEL)].map((m) => m[1] ?? m[2]).filter(Boolean))];

  if (!nombres.length) {
    return {
      soluciones: [],
      error:
        'No se detectó ninguna función. Escribe tu solución como "function miSolucion() { ... }" o usa "export function ...".',
      vacio: false,
    };
  }

  const cuerpo = src
    .replace(RE_EXPORT, '')
    .replace(/^[ \t]*export\s*\{[^}]*\};?[ \t]*$/gm, '')
    .replace(/\bexport\s+default\s+/g, '');

  const retorno = `;return { ${nombres
    .map((n) => `${n}: typeof ${n} !== 'undefined' ? ${n} : undefined`)
    .join(', ')}, __glEntrar, __glSalir };`;

  // El presupuesto se arma al entrar en el cuerpo y se libera antes del
  // return: si el cuerpo superior lanza, no hay soluciones que proteger.
  const construir = (codigo) =>
    new Function(
      '__glLimiteMs',
      `${PREAMBULO_GUARDIA}\n__glEntrar();\n${codigo}\n__glSalir();\n${retorno}`
    );

  let fabrica;
  try {
    fabrica = construir(protegerBucles(cuerpo));
  } catch {
    // Mejor no romper código válido: si la transformación no compila,
    // se reintenta sin ella (comportamiento de siempre, sin protección)
    try {
      fabrica = construir(cuerpo);
    } catch (e) {
      return { soluciones: [], error: `Error de sintaxis: ${e?.message ?? e}`, vacio: false };
    }
  }

  let registro;
  try {
    registro = fabrica(limiteMs);
  } catch (e) {
    return { soluciones: [], error: `Error al ejecutar tu código: ${e?.message ?? e}`, vacio: false };
  }

  const soluciones = nombres
    .filter((n) => typeof registro?.[n] === 'function')
    .map((n) => ({ nombre: n, fn: envolverConGuardia(registro, n) }));

  if (!soluciones.length) {
    return { soluciones: [], error: 'El código no definió ninguna función utilizable.', vacio: false };
  }

  return { soluciones, error: null, vacio: false };
}

/**
 * Envuelve una solución para que cada llamada reciba su propio presupuesto
 * de tiempo (así el benchmark, que repite la llamada miles de veces, no
 * dispara falsos positivos). Sin preamble no hay nada que envolver.
 */
function envolverConGuardia(registro, nombre) {
  const fn = registro[nombre];
  const entrar = registro.__glEntrar;
  const salir = registro.__glSalir;
  if (typeof entrar !== 'function' || typeof salir !== 'function') return fn;

  return (...args) => {
    entrar();
    try {
      return fn(...args);
    } finally {
      salir();
    }
  };
}

/**
 * Retorna un Map nombre -> código fuente de cada export de la fuente.
 * Reconoce: export function x, export async function x, export const x = ...
 */
export function extraerSoluciones(fuente) {
  const mapa = new Map();
  if (typeof fuente !== 'string' || !fuente) return mapa;

  const src = fuente.replaceAll('\r\n', '\n');
  const re = /^export\s+(?:(?:async\s+)?function\s*\*?\s*([\w$]+)|(?:const|let|var)\s+([\w$]+))/gm;

  let m;
  while ((m = re.exec(src))) {
    const nombre = m[1] ?? m[2];
    const esFuncion = m[1] !== undefined;
    const fin = finDeclaracion(src, m.index + m[0].length, esFuncion);
    if (fin === -1) continue; // sin resultado: el ejecutor usará fn.toString()

    const ini = inicioConComentarios(src, m.index);
    mapa.set(nombre, src.slice(ini, fin).trimEnd());
    re.lastIndex = fin;
  }
  return mapa;
}

/* ============================================================
   Protección contra bucles infinitos
   Se inyecta una comprobación en cada bucle del código del usuario:
   si una llamada se pasa del límite de tiempo, lanza un error
   explicativo en lugar de congelar la página.
   ============================================================ */

/** ms de ejecución seguida que se toleran por llamada externa. */
const LIMITE_MS = 2000;

// Se inyecta arriba del cuerpo compilado. El límite entra como parámetro
// (__glLimiteMs) de new Function para que los tests puedan pasar uno menor.
const PREAMBULO_GUARDIA = `
let __glProf = 0;
let __glLimite = Infinity;
function __glEntrar() { if (__glProf++ === 0) __glLimite = performance.now() + __glLimiteMs; }
function __glSalir() { if (--__glProf === 0) __glLimite = Infinity; }
function __glChequear() {
  if (performance.now() > __glLimite) {
    throw new Error(
      'Posible bucle infinito: tu código lleva ' + __glLimiteMs + ' ms ejecutándose sin parar ' +
      'y se detuvo para evitar que la página se congele. Revisa la condición de tus bucles ' +
      '(while/for): lo más probable es que nunca se cumple — falta actualizar el contador ' +
      'o la variable de la condición.'
    );
  }
}
function __glEnvolver(it) {
  const env = { next: function () { __glChequear(); return it.next.apply(it, arguments); } };
  if (typeof it.return === 'function') env.return = function () { return it.return.apply(it, arguments); };
  if (typeof it.throw === 'function') env.throw = function () { return it.throw.apply(it, arguments); };
  return env;
}
function __glIter(iterable) {
  return { [Symbol.iterator]: function () { return __glEnvolver(iterable[Symbol.iterator]()); } };
}
function __glIterAsync(iterable) {
  return {
    [Symbol.asyncIterator]: function () {
      const it = typeof iterable[Symbol.asyncIterator] === 'function'
        ? iterable[Symbol.asyncIterator]()
        : iterable[Symbol.iterator]();
      return __glEnvolver(it);
    },
  };
}
`;

const esIdent = (c) => c !== undefined && /[\w$]/.test(c);

/** ¿Empieza en `i` la palabra `palabra` como token completo? */
function esPalabra(src, i, palabra) {
  if (!src.startsWith(palabra, i)) return false;
  return !esIdent(src[i - 1]) && !esIdent(src[i + palabra.length]);
}

/** Avanza sobre espacios y comentarios; devuelve la nueva posición. */
function saltarTrivia(src, i) {
  let j = i;
  for (;;) {
    if (j < src.length && /\s/.test(src[j])) {
      j++;
      continue;
    }
    if (esComentario(src, j)) {
      const fin = saltar(src, j, '');
      if (fin > j) {
        j = fin;
        continue;
      }
    }
    return j;
  }
}

/** Cierra el "(" que empieza en `i`; -1 si no se encuentra. */
function cerrarParentesis(src, i) {
  let prof = 0;
  let previo = '';
  let j = i;
  while (j < src.length) {
    const salto = saltar(src, j, previo);
    if (salto !== j) {
      if (!esComentario(src, j)) previo = ')';
      j = salto;
      continue;
    }
    const c = src[j];
    if (c === '(') prof++;
    else if (c === ')' && --prof === 0) return j;
    if (!/\s/.test(c)) previo = c;
    j++;
  }
  return -1;
}

/** ¿Contiene [ini, fin) solo espacios y comentarios? */
function esSoloTrivia(src, ini, fin) {
  let j = ini;
  while (j < fin) {
    if (/\s/.test(src[j])) {
      j++;
      continue;
    }
    if (esComentario(src, j)) {
      const cierre = saltar(src, j, '');
      if (cierre > j) {
        j = cierre;
        continue;
      }
    }
    return false;
  }
  return true;
}

/** Posiciones de ";" de nivel superior dentro de [ini, fin). */
function puntosComaNivel0(src, ini, fin) {
  const posiciones = [];
  let prof = 0;
  let previo = '';
  let j = ini;
  while (j < fin) {
    const salto = saltar(src, j, previo);
    if (salto !== j) {
      if (!esComentario(src, j)) previo = ')';
      j = salto;
      if (j >= fin) break;
      continue;
    }
    const c = src[j];
    if ('([{'.includes(c)) prof++;
    else if (')]}'.includes(c)) prof--;
    else if (c === ';' && prof === 0) posiciones.push(j);
    if (!/\s/.test(c)) previo = c;
    j++;
  }
  return posiciones;
}

/** Primera ocurrencia de `palabra` (of/in) a nivel superior del header. */
function palabraNivel0(src, ini, fin, palabra) {
  let prof = 0;
  let previo = '';
  let j = ini;
  while (j < fin) {
    const salto = saltar(src, j, previo);
    if (salto !== j) {
      if (!esComentario(src, j)) previo = ')';
      j = salto;
      if (j >= fin) break;
      continue;
    }
    const c = src[j];
    if ('([{'.includes(c)) prof++;
    else if (')]}'.includes(c)) prof--;
    else if (prof === 0 && previo !== '.' && esPalabra(src, j, palabra)) return j;
    if (!/\s/.test(c)) previo = c;
    j++;
  }
  return -1;
}

/**
 * Inyecta `__glChequear()` en cada bucle del código:
 * - `while (…)` y `do…while` → `while (__glChequear(), cond)`
 * - `for` con dos ";" → comprobación en el slot de incremento
 * - `for…of` / `for await` → envuelve el iterable con __glIter(__IterAsync)
 * - `for…in` con cuerpo en bloque → comprobación tras la "{"
 * Descarta accesos a propiedad (.while) y claves de objeto; nunca toca
 * fines de sentencia (así no se corre el riesgo de cortar un "else").
 */
export function protegerBucles(src) {
  const ediciones = [];
  let previo = '';
  let i = 0;

  while (i < src.length) {
    const salto = saltar(src, i, previo);
    if (salto !== i) {
      if (!esComentario(src, i)) previo = ')';
      i = salto;
      continue;
    }

    const c = src[i];
    const esWhile = c === 'w' && esPalabra(src, i, 'while');
    const esFor = c === 'f' && esPalabra(src, i, 'for');

    if ((esWhile || esFor) && previo !== '.') {
      let tras = saltarTrivia(src, i + (esWhile ? 5 : 3));
      let esAwait = false;
      if (esFor && esPalabra(src, tras, 'await')) {
        esAwait = true;
        tras = saltarTrivia(src, tras + 5);
      }

      if (src[tras] === '(') {
        const cierra = cerrarParentesis(src, tras);
        const ini = tras + 1;

        if (esWhile) {
          // Cabecera vacía: no es un while real (p. ej. un método "while(){}")
          if (cierra !== -1 && !esSoloTrivia(src, ini, cierra)) {
            ediciones.push({ pos: ini, texto: '__glChequear(), ' });
          }
        } else if (cierra !== -1) {
          const semis = puntosComaNivel0(src, ini, cierra);

          if (semis.length === 2) {
            // for (init; cond; inc) → la comprobación vive en el incremento
            const vacio = esSoloTrivia(src, semis[1] + 1, cierra);
            ediciones.push({
              pos: semis[1] + 1,
              texto: vacio ? '__glChequear()' : '__glChequear(), ',
            });
          } else if (semis.length === 0) {
            // for…of / for…in / for await
            const posOf = palabraNivel0(src, ini, cierra, 'of');
            const posIn = palabraNivel0(src, ini, cierra, 'in');
            const hayOf = posOf !== -1 && (posIn === -1 || posOf < posIn);
            const hayIn = posIn !== -1 && !hayOf;

            if (hayOf && !esDeclaracionDeFor(src, ini, posOf)) {
              ediciones.push({ pos: posOf + 2, texto: esAwait ? ' __glIterAsync(' : ' __glIter(' });
              ediciones.push({ pos: cierra, texto: ')' });
            } else if (hayIn) {
              const cuerpo = saltarTrivia(src, cierra + 1);
              if (src[cuerpo] === '{') ediciones.push({ pos: cuerpo + 1, texto: '__glChequear(); ' });
            }
          }
        }
      }
    }

    if (!/\s/.test(c)) previo = c;
    i++;
  }

  if (!ediciones.length) return src;

  ediciones.sort((a, b) => a.pos - b.pos);
  let salida = '';
  let cursor = 0;
  for (const { pos, texto } of ediciones) {
    salida += src.slice(cursor, pos) + texto;
    cursor = pos;
  }
  return salida + src.slice(cursor);
}

/**
 * Un "of" precedido por "(" es la variable de bucle (p. ej. "for (of in obj)"),
 * no el operador: ahí no se envuelve el iterable.
 */
function esDeclaracionDeFor(src, ini, posOf) {
  let k = posOf - 1;
  while (k >= ini && /\s/.test(src[k])) k--;
  return src[k] === '(';
}