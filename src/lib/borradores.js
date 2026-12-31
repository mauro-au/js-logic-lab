/* ============================================================
   BORRADORES: varias respuestas por ejercicio, guardadas en el
   navegador. Lógica pura (sin DOM ni localStorage) — se prueba
   con `node --test`.

   Estado: { activo: 'b1', borradores: [{ id, nombre, codigo }] }
   Siempre hay al menos un borrador; los ids son incrementales
   por ejercicio (b1, b2, …).
   ============================================================ */

/** Estado con un único borrador (la semilla de un ejercicio nuevo). */
export function borradoresIniciales(codigo = '') {
  return { activo: 'b1', borradores: [{ id: 'b1', nombre: 'Respuesta 1', codigo }] };
}

/**
 * Parsea el JSON guardado. Si no hay nada o está roto, siembra con
 * `codigoLegado` (el código de la clave antigua, un solo string).
 */
export function parsearBorradores(crudo, codigoLegado = '') {
  if (typeof crudo === 'string' && crudo) {
    try {
      const datos = JSON.parse(crudo);
      if (
        datos &&
        typeof datos === 'object' &&
        !Array.isArray(datos) &&
        typeof datos.activo === 'string' &&
        Array.isArray(datos.borradores) &&
        datos.borradores.length > 0 &&
        datos.borradores.every(
          (b) =>
            b &&
            typeof b === 'object' &&
            typeof b.id === 'string' &&
            typeof b.nombre === 'string' &&
            typeof b.codigo === 'string'
        )
      ) {
        // Si el activo apunta a un borrador que ya no existe, el primero manda
        const activo = datos.borradores.some((b) => b.id === datos.activo)
          ? datos.activo
          : datos.borradores[0].id;
        return { activo, borradores: datos.borradores };
      }
    } catch { /* JSON roto: cae a la semilla */ }
  }
  return borradoresIniciales(typeof codigoLegado === 'string' ? codigoLegado : '');
}

/** Código del borrador activo (nunca indefinido). */
export function codigoActivo(datos) {
  return datos.borradores.find((b) => b.id === datos.activo)?.codigo ?? '';
}

/** Sustituye el código del borrador activo (los demás no se tocan). */
export function actualizarCodigoActivo(datos, codigo) {
  return {
    ...datos,
    borradores: datos.borradores.map((b) =>
      b.id === datos.activo ? { ...b, codigo } : b
    ),
  };
}

/** Siguiente id libre (b1, b2, … sin reutilizar los borrados). */
function siguienteId(datos) {
  const max = datos.borradores.reduce((m, b) => {
    const n = Number(/^b(\d+)$/.exec(b.id)?.[1] ?? 0);
    return n > m ? n : m;
  }, 0);
  return `b${max + 1}`;
}

/**
 * Número que le toca a la próxima respuesta: el mayor N de los
 * nombres "Respuesta N" + 1. Lo comparten el nombre del selector y
 * el número de la función del esqueleto (`solucionN`).
 */
export function numeroSiguienteRespuesta(datos) {
  const max = datos.borradores.reduce((m, b) => {
    const n = Number(/^Respuesta (\d+)$/.exec(b.nombre)?.[1] ?? 0);
    return n > m ? n : m;
  }, 0);
  return max + 1;
}

/** Nombre libre "Respuesta N". */
const nombreSugerido = (datos) => `Respuesta ${numeroSiguienteRespuesta(datos)}`;

/** Añade un borrador (vacío por defecto) y lo deja como activo. */
export function agregarBorrador(datos, codigo = '') {
  const borrador = { id: siguienteId(datos), nombre: nombreSugerido(datos), codigo };
  return { activo: borrador.id, borradores: [...datos.borradores, borrador] };
}

/** Copia el borrador activo como respuesta nueva y la activa. */
export function duplicarBorrador(datos) {
  const actual = datos.borradores.find((b) => b.id === datos.activo);
  if (!actual) return datos;
  const copia = { id: siguienteId(datos), nombre: nombreSugerido(datos), codigo: actual.codigo };
  return { activo: copia.id, borradores: [...datos.borradores, copia] };
}

/** Renombra un borrador; un nombre vacío (o solo espacios) no cambia nada. */
export function renombrarBorrador(datos, id, nombre) {
  const limpio = String(nombre ?? '').trim();
  if (!limpio) return datos;
  let tocado = false;
  const borradores = datos.borradores.map((b) => {
    if (b.id !== id || b.nombre === limpio) return b;
    tocado = true;
    return { ...b, nombre: limpio };
  });
  return tocado ? { ...datos, borradores } : datos;
}

/**
 * Borra un borrador: nunca el último; si era el activo, activa el
 * que queda justo antes (o el primero si era el primero).
 */
export function eliminarBorrador(datos, id) {
  const indice = datos.borradores.findIndex((b) => b.id === id);
  if (indice === -1 || datos.borradores.length <= 1) return datos;

  const borradores = datos.borradores.filter((b) => b.id !== id);
  const activo =
    datos.activo === id ? borradores[Math.min(indice, borradores.length - 1)].id : datos.activo;
  return { activo, borradores };
}

/** Cambia el borrador activo (id desconocido → sin cambios). */
export function activarBorrador(datos, id) {
  if (id === datos.activo || !datos.borradores.some((b) => b.id === id)) return datos;
  return { ...datos, activo: id };
}
