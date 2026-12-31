import './style.css';
import catalogoMetadatos from 'virtual:catalogo-ejercicios';
import { compilarCodigoUsuario } from './lib/codigo.js';
import { codigoResuelto, estadoAutoMarca, huellaCodigo } from './lib/progreso.js';
import { hachARuta, rutaAHach } from './lib/ruta.js';
import { resaltar } from './lib/resaltado.js';
import {
  insertarTab,
  quitarTab,
  autoIndentar,
  alternarComentario,
  moverLinea,
  duplicarLinea,
  autocerrar,
  saltarPar,
  borrarPar,
  lineaColumna,
  numeracionLineas,
} from './lib/teclas-editor.js';
import {
  borradoresIniciales,
  parsearBorradores,
  codigoActivo,
  actualizarCodigoActivo,
  agregarBorrador,
  duplicarBorrador,
  renombrarBorrador,
  eliminarBorrador,
  activarBorrador,
  numeroSiguienteRespuesta,
} from './lib/borradores.js';
import {
  plantillaRespuesta,
  paramsDeSoluciones,
  cursorDePlantilla,
} from './lib/plantilla-respuesta.js';
import {
  claveResultado,
  guardarResultado,
  olvidarResultado,
  resultadosDe,
} from './lib/resultados.js';

/* ============================================================
   REFERENCIAS DOM
   ============================================================ */
const selectorCategoria = document.getElementById('selector-categoria');
const selectorDificultad = document.getElementById('selector-dificultad');
const buscador = document.getElementById('buscador-ejercicios');
const selectorEjercicios = document.getElementById('selector-ejercicios');
const contenedorResultado = document.getElementById('resultado');
const contadorProgreso = document.getElementById('contador-progreso');
const totalEjerciciosEl = document.getElementById('total-ejercicios');
const seccionProgreso = document.getElementById('resumen-progreso');

/* ============================================================
   MÓDULOS
   Estructura: ./exercises/<origen>/<año>/NN-nombre/index.js
   Los ejercicios y su código se cargan solo al abrirlos.
   ============================================================ */
const cargadoresEjercicios = import.meta.glob('./exercises/**/index.js');
const cargadoresCodigo = import.meta.glob('./exercises/**/soluciones.js', {
  query: '?raw',
  import: 'default',
});

const cacheEjercicios = new Map();
const cacheCodigo = new Map();

function cargarEjercicio(ruta) {
  if (!cargadoresEjercicios[ruta]) return Promise.resolve(null);
  if (!cacheEjercicios.has(ruta)) {
    cacheEjercicios.set(ruta, cargadoresEjercicios[ruta]());
  }
  return cacheEjercicios.get(ruta);
}

function cargarCodigo(ruta) {
  const rutaCodigo = ruta.replace(/index\.js$/, 'soluciones.js');
  const cargador = cargadoresCodigo[rutaCodigo];
  if (!cargador) return Promise.resolve('');
  if (!cacheCodigo.has(rutaCodigo)) {
    cacheCodigo.set(rutaCodigo, cargador());
  }
  return cacheCodigo.get(rutaCodigo);
}

/* ============================================================
   LISTENERS CON LIMPIEZA (necesario para la recarga en caliente)
   ============================================================ */
const controlador = new AbortController();
const { signal } = controlador;

/* ============================================================
   UTILIDADES
   ============================================================ */
const escapar = (valor) =>
  String(valor ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const normalizar = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toUpperCase()
    .trim();

const DIFICULTADES = { FACIL: 'FÁCIL', MEDIO: 'MEDIO', DIFICIL: 'DIFÍCIL' };

const formatearTags = (tags) => {
  if (Array.isArray(tags)) return tags.length ? tags.join(', ') : 'General';
  return tags ? String(tags) : 'General';
};

function formatearArgumento(arg) {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return arg.stack || `${arg.name}: ${arg.message}`;
  if (typeof arg === 'function') return `[Function ${arg.name || 'anónima'}]`;
  if (typeof arg === 'bigint') return `${arg}n`;
  if (arg !== null && typeof arg === 'object') {
    const vistos = new WeakSet();
    try {
      return JSON.stringify(
        arg,
        (_clave, valor) => {
          if (typeof valor === 'bigint') return `${valor}n`;
          if (typeof valor === 'function') return '[Function]';
          if (valor instanceof Map) return { Map: [...valor] };
          if (valor instanceof Set) return { Set: [...valor] };
          if (valor !== null && typeof valor === 'object') {
            if (vistos.has(valor)) return '[Circular]';
            vistos.add(valor);
          }
          return valor;
        },
        2
      );
    } catch {
      return String(arg);
    }
  }
  return String(arg);
}

/* ============================================================
   VERSIÓN (única fuente de verdad: package.json vía Vite)
   ============================================================ */
function actualizarVersion() {
  const etiqueta = document.querySelector('.main-header .version');
  if (!etiqueta || typeof __APP_VERSION__ === 'undefined') return;
  etiqueta.textContent = `V${String(__APP_VERSION__).replace(/\.0$/, '')}`;
}

/* ============================================================
   ALMACENAMIENTO SEGURO
   ============================================================ */
const PREFIJO_CLAVE = 'jsLogicLab:';
const CLAVE_COMPLETADOS = `${PREFIJO_CLAVE}retosCompletados`;
const CLAVE_ACTIVO = `${PREFIJO_CLAVE}ejercicioActivo`;
const CLAVE_OPCIONES = `${PREFIJO_CLAVE}opcionesEjercicios`;
const CLAVE_CODIGO = `${PREFIJO_CLAVE}codigo`;
const CLAVE_BORRADORES = `${PREFIJO_CLAVE}borradores`;
const CLAVE_DESMARCADOS = `${PREFIJO_CLAVE}desmarcadosAuto`;

/** Código escrito en el editor, guardado por ejercicio. */
const claveCodigo = (ruta) => `${CLAVE_CODIGO}:${ruta}`;
/** Varias respuestas (borradores) por ejercicio. */
const claveBorradores = (ruta) => `${CLAVE_BORRADORES}:${ruta}`;

const leerTexto = (clave) => {
  try { return localStorage.getItem(clave); } catch { return null; }
};
const guardarTexto = (clave, valor) => {
  try { localStorage.setItem(clave, valor); } catch { /* sin almacenamiento */ }
};
const borrarClave = (clave) => {
  try { localStorage.removeItem(clave); } catch { /* sin almacenamiento */ }
};

// Migra los datos de las primeras versiones a las claves con prefijo.
const CLAVES_ANTIGUAS = [
  [CLAVE_COMPLETADOS, 'retosCompletados'],
  [CLAVE_ACTIVO, 'ejercicioActivo'],
  [CLAVE_OPCIONES, 'opcionesEjercicios'],
];

function migrarClaves() {
  for (const [nueva, antigua] of CLAVES_ANTIGUAS) {
    if (leerTexto(nueva) !== null) continue;
    const valor = leerTexto(antigua);
    if (valor === null) continue;
    guardarTexto(nueva, valor);
    borrarClave(antigua);
  }
}

migrarClaves();

const migrarRuta = (ruta) =>
  typeof ruta === 'string' && ruta.endsWith('.js') && !ruta.endsWith('/index.js')
    ? ruta.replace(/\.js$/, '/index.js')
    : ruta;

function cargarCompletados() {
  try {
    const datos = JSON.parse(leerTexto(CLAVE_COMPLETADOS));
    if (!Array.isArray(datos)) return new Set();
    return new Set(datos.filter((r) => typeof r === 'string').map(migrarRuta));
  } catch {
    return new Set();
  }
}

/**
 * Desmarcas hechas a mano: { [ruta]: huellaDelCodigo }.
 * Mientras la huella no cambie, el marcaje automático no la repone.
 * Huella `null` = pendiente de calcular (la desmarca acaba de ocurrir).
 */
function cargarDesmarcados() {
  try {
    const datos = JSON.parse(leerTexto(CLAVE_DESMARCADOS));
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return {};
    return Object.fromEntries(
      Object.entries(datos).filter(
        ([ruta, huella]) =>
          typeof ruta === 'string' && (huella === null || typeof huella === 'string')
      )
    );
  } catch {
    return {};
  }
}

const desmarcadosAuto = cargarDesmarcados();

function guardarDesmarcados() {
  guardarTexto(CLAVE_DESMARCADOS, JSON.stringify(desmarcadosAuto));
}

/** Huella del código actual de un ejercicio (editor + soluciones.js). */
async function huellaDeCodigo(ruta) {
  const soluciones = await cargarCodigo(ruta).catch(() => '');
  const editor = leerCodigoDe(ruta, borradoresDeArranque(ruta, soluciones));
  return huellaCodigo(`${editor} ${soluciones}`);
}

// Opciones por ejercicio: { [ruta]: { solo: string|null, colapsadas: string[] } }
function cargarOpciones() {
  try {
    const datos = JSON.parse(leerTexto(CLAVE_OPCIONES));
    return datos && typeof datos === 'object' && !Array.isArray(datos) ? datos : {};
  } catch {
    return {};
  }
}

const opciones = cargarOpciones();

function opcionesDe(ruta) {
  const actual = opciones[ruta];
  if (!actual || typeof actual !== 'object') {
    opciones[ruta] = { solo: null, colapsadas: [] };
  } else {
    if (typeof actual.solo !== 'string') actual.solo = null;
    if (!Array.isArray(actual.colapsadas)) actual.colapsadas = [];
  }
  return opciones[ruta];
}

const guardarOpciones = () => guardarTexto(CLAVE_OPCIONES, JSON.stringify(opciones));

/* ---------- Código del usuario (editor) ---------- */

/** Borradores (varias respuestas) de un ejercicio; siembra desde la clave antigua. */
function leerBorradoresDe(ruta) {
  return parsearBorradores(leerTexto(claveBorradores(ruta)), leerTexto(claveCodigo(ruta)) ?? '');
}

/**
 * Guarda el estado de borradores y mantiene la clave antigua en espejo
 * del código activo (fallback de huella/migración).
 */
function guardarBorradoresDe(ruta, datos) {
  guardarTexto(claveBorradores(ruta), JSON.stringify(datos));
  const activo = codigoActivo(datos);
  if (activo) guardarTexto(claveCodigo(ruta), activo);
  else borrarClave(claveCodigo(ruta));
}

function guardarCodigoDe(ruta, texto) {
  if (!ruta) return;
  guardarBorradoresDe(ruta, actualizarCodigoActivo(leerBorradoresDe(ruta), texto));
}

/** ¿Nunca se guardó nada de respuestas para esta ruta? */
function sinRespuestasGuardadas(ruta) {
  return !leerTexto(claveBorradores(ruta)) && !leerTexto(claveCodigo(ruta));
}

/**
 * Estado de respuestas con el que se abre un ejercicio: si nunca se
 * guardó nada para esa ruta, siembra la Respuesta 1 con el esqueleto
 * `export function solucion1(…)` (parametrizado con la primera
 * solución de fábrica) para poder escribir de inmediato.
 * Solo vive en memoria hasta que el usuario edita o limpia.
 */
function borradoresDeArranque(ruta, fuenteSoluciones) {
  if (!sinRespuestasGuardadas(ruta)) return leerBorradoresDe(ruta);
  return borradoresIniciales(
    plantillaRespuesta({ numero: 1, params: paramsDeSoluciones(fuenteSoluciones) })
  );
}

/**
 * Devuelve el código del editor para un ejercicio (borrador activo).
 * Si la vista actual corresponde a ese ejercicio, lee del textarea (lo más fresco);
 * en caso contrario, del estado `datos` (o de lo guardado en localStorage).
 */
function leerCodigoDe(ruta, datos = leerBorradoresDe(ruta)) {
  if (ruta && ruta === rutaRenderizada) {
    const area = contenedorResultado.querySelector('.editor-codigo');
    if (area instanceof HTMLTextAreaElement) return area.value;
  }
  return codigoActivo(datos);
}

/* ============================================================
   ESTADO
   ============================================================ */
const completados = cargarCompletados();
let catalogo = [];
let catalogoPorRuta = new Map();
let rutaActivaGlobal = '';
let rutaRenderizada = '';
let ultimaEjecucion = 0;
let temporizadorCodigo = 0;
/** Resultados de respuestas ejecutadas (solo sesión): clave → { huella, resumen }. */
const resultadosSesion = new Map();
/** Claves de bloques de resultados abiertos (solo sesión). */
const respuestasAbiertas = new Set();
/** Marcas de arranque (ejercicios resueltos de fábrica); nunca rechaza. */
let marcasPendientes = Promise.resolve();

/* ============================================================
   CAPTURA DE CONSOLA (siempre se restaura)
   ============================================================ */
const consolaOriginal = {
  log: console.log,
  info: console.info,
  debug: console.debug,
  warn: console.warn,
  error: console.error,
};

const MAX_ENTRADAS_TERMINAL = 1000;

function capturarConsola(registro) {
  for (const nivel of Object.keys(consolaOriginal)) {
    console[nivel] = (...args) => {
      if (registro.length < MAX_ENTRADAS_TERMINAL) {
        registro.push({
          nivel,
          origen: globalThis.__origenLog ?? 'usuario', // sin marca = código del usuario
          meta: globalThis.__metaLog ?? null,
          texto: args.map(formatearArgumento).join(' '),
        });
      }
      consolaOriginal[nivel](...args);
    };
  }
}

function restaurarConsola() {
  Object.assign(console, consolaOriginal);
}

/* ============================================================
   CATÁLOGO
   ============================================================ */
function construirCatalogo() {
  const sinCargador = catalogoMetadatos.filter(
    ({ ruta }) => typeof cargadoresEjercicios[ruta] !== 'function'
  );
  if (sinCargador.length) {
    console.warn(
      `[catálogo] ${sinCargador.length} ejercicio(s) sin cargador:`,
      sinCargador.map(({ ruta }) => ruta).join(', ')
    );
  }

  return catalogoMetadatos
    .filter(({ ruta }) => typeof cargadoresEjercicios[ruta] === 'function')
    .map(({ ruta, numero, dificultad: dificultadCruda, tags, enunciado, resuelto }) => {
      const segmentos = ruta
        .replace('./exercises/', '')
        .replace(/\/index\.js$/, '')
        .split('/');
      const nombreReto = segmentos.pop();
      const categoria = segmentos.length ? segmentos.join(' ➔ ') : 'GENERAL';
      const dificultad = DIFICULTADES[normalizar(dificultadCruda)] ?? 'MEDIO';
      const nombreLegible = nombreReto.replaceAll('-', ' ');

      return {
        rutaReal: ruta,
        resuelto: resuelto === true,
        categoria: categoria.toUpperCase(),
        dificultad,
        dificultadClave: normalizar(dificultad),
        nombreFormateado: nombreLegible.toUpperCase(),
        numeroCarpeta: nombreReto.match(/^\d+/)?.[0] ?? '--',
        textoBusqueda: normalizar(
          `${nombreLegible} ${numero ?? ''} ${categoria} ${dificultad} ${formatearTags(tags)} ${enunciado}`
        ),
      };
    })
    .sort((a, b) => a.rutaReal.localeCompare(b.rutaReal, 'es', { numeric: true }));
}

/* ============================================================
   INTERFAZ
   ============================================================ */
function restaurarVistaVacia() {
  ultimaEjecucion++;
  rutaRenderizada = '';
  restaurarConsola();
  contenedorResultado.innerHTML = `
    <div class="placeholder-box">
      <p>Selecciona un ejercicio del panel superior para inicializar el entorno de pruebas.</p>
    </div>`;
}

function mostrarErrorGlobal(titulo, mensaje) {
  contenedorResultado.innerHTML = `
    <div class="error-box">
      <h3>${escapar(titulo)}</h3>
      <code>${escapar(mensaje)}</code>
    </div>`;
}

function contarCompletados() {
  let cuenta = 0;
  for (const ruta of completados) if (catalogoPorRuta.has(ruta)) cuenta++;
  return cuenta;
}

const ORDEN_DIFICULTADES = ['FÁCIL', 'MEDIO', 'DIFÍCIL'];
const ICONO_DIFICULTAD = { 'FÁCIL': '🟢', 'MEDIO': '🟡', 'DIFÍCIL': '🔴' };

/** Tarjeta con el repaso del progreso: barra global y desglose por dificultad. */
function actualizarResumenProgreso() {
  if (!seccionProgreso) return;

  const total = catalogo.length;
  const hechos = contarCompletados();
  const porcentaje = total ? Math.round((hechos / total) * 100) : 0;

  const cuenta = new Map(ORDEN_DIFICULTADES.map((d) => [d, { ok: 0, total: 0 }]));
  for (const ejercicio of catalogo) {
    const registro = cuenta.get(ejercicio.dificultad) ?? { ok: 0, total: 0 };
    registro.total++;
    if (completados.has(ejercicio.rutaReal)) registro.ok++;
    cuenta.set(ejercicio.dificultad, registro);
  }

  const chips = ORDEN_DIFICULTADES.filter((d) => cuenta.get(d)?.total)
    .map((dificultad) => {
      const { ok, total: totalDificultad } = cuenta.get(dificultad);
      return `<span class="progreso-chip ${normalizar(dificultad).toLowerCase()}">${
        ICONO_DIFICULTAD[dificultad] ?? '●'
      } ${escapar(dificultad)} <strong>${ok}/${totalDificultad}</strong></span>`;
    })
    .join('');

  const relleno = seccionProgreso.querySelector('.progreso-relleno');
  const etiqueta = seccionProgreso.querySelector('.progreso-porcentaje');
  const barra = seccionProgreso.querySelector('.progreso-barra');
  const contenedorChips = seccionProgreso.querySelector('.progreso-chips');

  if (relleno instanceof HTMLElement) relleno.style.width = `${porcentaje}%`;
  if (etiqueta) etiqueta.textContent = `${porcentaje}%`;
  if (barra) barra.setAttribute('aria-valuenow', String(porcentaje));
  if (contenedorChips instanceof HTMLElement) contenedorChips.innerHTML = chips;
}

function actualizarContadorInterfaz() {
  const total = catalogo.length;
  const validos = contarCompletados();
  contadorProgreso.innerHTML = `<span class="dot-green">●</span> Completados: <strong>${validos}/${total}</strong>`;
  if (totalEjerciciosEl) totalEjerciciosEl.textContent = String(total);
  actualizarResumenProgreso();
}

function poblarCategorias() {
  const previa = selectorCategoria.value;
  const categorias = [...new Set(catalogo.map((e) => e.categoria))].sort();
  selectorCategoria.replaceChildren(new Option('⚡ Todas las fuentes', 'TODOS'));
  categorias.forEach((cat) => selectorCategoria.append(new Option(cat, cat)));
  if (previa === 'TODOS' || categorias.includes(previa)) selectorCategoria.value = previa;
}

function actualizarListaEjercicios() {
  const categoria = selectorCategoria.value;
  const dificultad = normalizar(selectorDificultad.value);
  const texto = normalizar(buscador.value);

  const lista = [new Option('-- Elige un reto de la lista --', '')];

  catalogo
    .filter(
      (e) =>
        (categoria === 'TODOS' || e.categoria === categoria) &&
        (dificultad === 'TODOS' || e.dificultadClave === dificultad) &&
        e.textoBusqueda.includes(texto)
    )
    .forEach((e) => {
      const check = completados.has(e.rutaReal) ? '✅' : '⬜';
      lista.push(new Option(`${check} ${e.nombreFormateado} (${e.dificultad})`, e.rutaReal));
    });

  selectorEjercicios.replaceChildren(...lista);

  selectorEjercicios.value = rutaActivaGlobal;
  if (selectorEjercicios.value !== rutaActivaGlobal) selectorEjercicios.value = '';
}

function actualizarBotonCompletado() {
  const boton = contenedorResultado.querySelector('[data-accion="completar"]');
  if (!boton) return;
  const resuelto = completados.has(rutaActivaGlobal);
  boton.textContent = resuelto ? '✓ Completado' : 'Marcar Resuelto';
  boton.classList.toggle('active', resuelto);
}

function renderLineaTerminal({ nivel, origen, meta, texto }) {
  // Lo que escribes tú en soluciones.js
  if (origen === 'usuario') {
    return `<div class="t-log ${nivel}"><span class="t-log-tag">${escapar(nivel)}</span><span class="t-log-texto">${escapar(texto)}</span></div>`;
  }

  switch (meta?.tipo) {
    case 'solucion':
      return `
        <div class="t-solucion ${escapar(meta.estado)}">
          <span class="t-sol-nombre">${escapar(meta.nombre)}</span>
          <span class="t-sol-meta">
            <span class="t-sol-aciertos">${escapar(meta.aciertos)}</span>
            <span>⏱ ${escapar(meta.tiempo)}</span>
            ${meta.nota ? `<span class="t-sol-nota ${escapar(meta.rendimiento)}">${escapar(meta.nota)}</span>` : ''}
          </span>
        </div>`;
    case 'caso':
      return `
        <div class="t-caso ${escapar(meta.estado)}">
          <span class="t-icono">${escapar(meta.icono)}</span>
          <span class="t-llamada">${escapar(meta.llamada)}</span>
          ${meta.resultado ? `<span class="t-flecha">→</span><span class="t-resultado">${escapar(meta.resultado)}</span>` : ''}
        </div>`;
    case 'detalle':
      return `<div class="t-detalle"><span class="t-etiqueta">${escapar(meta.etiqueta)}</span><span class="t-valor">${escapar(meta.valor)}</span></div>`;
    default:
      return `<div class="t-info">${escapar(texto)}</div>`;
  }
}

function resumirEjecucion(registro, error) {
  if (error) {
    return {
      estado: 'Error',
      claseEstado: 'status-error',
      detalle: 'Ejecución interrumpida',
      claseDetalle: 'error',
    };
  }

  const soluciones = registro.filter((linea) => linea.meta?.tipo === 'solucion');
  const casos = registro.filter(
    (linea) => linea.meta?.tipo === 'caso' && linea.meta.estado !== 'demo'
  );
  const aciertos = casos.filter(
    (linea) => linea.meta.estado === 'ok' || linea.meta.estado === 'libre'
  ).length;
  const fallos = casos.filter(
    (linea) => linea.meta.estado === 'fallo' || linea.meta.estado === 'error'
  ).length;
  const pendientes = casos.filter((linea) => linea.meta.estado === 'pendiente').length;

  let estado;
  let claseEstado;
  if (!soluciones.length) {
    estado = 'Sin soluciones';
    claseEstado = 'status-error';
  } else if (fallos > 0) {
    estado = 'Con fallos';
    claseEstado = 'status-error';
  } else if (pendientes > 0) {
    estado = 'Pendiente';
    claseEstado = 'status-pendiente';
  } else {
    estado = 'Completed';
    claseEstado = 'status-ok';
  }

  const detalle = casos.length
    ? `${aciertos}/${casos.length} casos · ${soluciones.length} ${
        soluciones.length === 1 ? 'solución' : 'soluciones'
      }`
    : `${soluciones.length} ${soluciones.length === 1 ? 'solución' : 'soluciones'} · sin casos`;

  return {
    estado,
    claseEstado,
    detalle,
    claseDetalle:
      !soluciones.length || fallos > 0 ? 'error' : pendientes > 0 ? 'warn' : 'ok',
  };
}

/* ============================================================
   SECCIÓN DE RESULTADOS: un bloque por respuesta ejecutada
   ============================================================ */

/** Cabecera + código de una respuesta ejecutada (chip, badge y acordeón). */
function htmlBloqueRespuesta(bloque) {
  const { estado, pasados, total, tiempo, libre } = bloque.resumen;
  const chip = estado === 'ok' ? 'ok' : estado === 'pendiente' ? 'pendiente' : 'fallo';
  const icono = chip === 'ok' ? '✓' : chip === 'pendiente' ? '⏳' : '✗';
  const marcador = libre ? 'modo libre' : `${pasados}/${total} casos`;
  const reloj = tiempo && tiempo !== '—' ? ` · ${tiempo}` : '';
  const marca = bloque.desactualizado
    ? '<span class="resp-modificada" title="El código cambió desde la última ejecución">modificado</span>'
    : '';
  const abierta = respuestasAbiertas.has(bloque.clave);

  return `
    <details class="resp-bloque" data-clave="${escapar(bloque.clave)}"${abierta ? ' open' : ''}>
      <summary class="resp-header">
        <span class="sol-chevron"></span>
        <h4 class="resp-nombre">${escapar(bloque.nombre)}</h4>
        <span class="resp-resumen ${chip}">${icono} ${marcador}${reloj}</span>
        ${marca}
      </summary>
      <div class="resp-cuerpo">
        <div class="codigo-caja">
          <button type="button" class="btn-copiar" data-accion="copiar">Copiar</button>
          <pre><code class="hljs">${resaltar(bloque.codigo)}</code></pre>
        </div>
      </div>
    </details>`;
}

/** Contenido del grupo de respuestas ejecutadas (o su estado vacío). */
function htmlRespuestas(resultados) {
  if (!resultados.length) {
    return '<p class="sol-vacio">Ejecuta tu respuesta y aparecerá aquí con su resultado; se mantiene visible mientras ejecutas otras.</p>';
  }
  return resultados.map(htmlBloqueRespuesta).join('');
}

/** Regenera solo el grupo de respuestas (sin re-ejecutar). */
function refrescarGrupoRespuestas() {
  if (!resultadosSesion.size || !rutaRenderizada) return;
  const grupo = contenedorResultado.querySelector('.grupo-respuestas');
  if (!(grupo instanceof HTMLElement)) return;
  const borradores = leerBorradoresDe(rutaRenderizada);
  grupo.innerHTML = htmlRespuestas(resultadosDe(resultadosSesion, rutaRenderizada, borradores));
}

/** Pie del editor: estado del código detectado. */
function htmlEstadoEditor(editor) {
  return editor.error
    ? `<span class="editor-estado editor-estado-error">⚠️ ${escapar(editor.error)}</span>`
    : editor.vacio
      ? '<span class="editor-estado editor-estado-vacio">Escribe una función para probarla contra los casos</span>'
      : `<span class="editor-estado editor-estado-ok">✓ ${editor.funciones} ${
          editor.funciones === 1 ? 'función detectada' : 'funciones detectadas'
        } · guardado en este navegador</span>`;
}

/** Reescribe el pie del editor con el estado de `codigo` (sin re-ejecutar). */
function refrescarEstadoEditor(codigo) {
  const destino = contenedorResultado.querySelector('.editor-estado');
  if (!destino) return;
  const compilado = compilarCodigoUsuario(codigo);
  destino.outerHTML = htmlEstadoEditor({
    error: compilado.error,
    vacio: compilado.vacio,
    funciones: compilado.soluciones.length,
  });
}

/** Contenido de `.output-content`: grupo de respuestas + grupo de fábrica, o el error. */
function htmlCuerpoResultados({ error, resultados, salidaHTML, barraSalida = '' }) {
  const grupoFabrica = salidaHTML
    ? `<div class="grupo-fabrica">
        <h4 class="grupo-titulo">Soluciones de fábrica</h4>
        ${barraSalida}
        ${salidaHTML}
      </div>`
    : '';

  return error
    ? `<div class="error-box"><h3>EXECUTION ERROR</h3><code>${escapar(error?.message ?? error)}</code></div>`
    : `<div class="grupo-respuestas">${htmlRespuestas(resultados)}</div>${grupoFabrica}`;
}

/** Cursor al final de la terminal (siempre presente). */
const HTML_CURSOR_TERMINAL =
  '<div class="t-cursor"><span class="prompt">›</span><span class="cursor-terminal"> </span></div>';

/** Líneas de la corrida + cursor de `.fake-console`. */
function htmlTerminal(registro) {
  const lineas = registro.map(renderLineaTerminal).join('');
  return `${lineas || '<div class="t-info">No se registraron logs.</div>'}
            ${HTML_CURSOR_TERMINAL}`;
}

function construirVista({ ejercicio, modulo, salidaHTML, barraSalida = '', resultados = [], error, registro, tiempo, editor, borradores }) {
  const datosBorradores = borradores ?? borradoresIniciales(editor.fuente);
  const indiceActivo = datosBorradores.borradores.findIndex((b) => b.id === datosBorradores.activo);
  const resuelto = completados.has(ejercicio.rutaReal);
  const numero = modulo.numero ?? ejercicio.numeroCarpeta;
  const resumen = resumirEjecucion(registro, error);

  const cuerpoSalida = htmlCuerpoResultados({ error, resultados, salidaHTML, barraSalida });
  const estadoEditor = htmlEstadoEditor(editor);

  return `
    <div class="workspace-grid">
      <div class="panel-izquierdo">
        <div class="card-bloque">
          <div class="card-header-internal">
            <h2 class="title-consigna">● CONSIGNA / ENUNCIADO</h2>
            <div class="header-actions-right">
              <button type="button" data-accion="completar" class="btn-solved-header ${resuelto ? 'active' : ''}">
                ${resuelto ? '✓ Completado' : 'Marcar Resuelto'}
              </button>
              <span class="badge-exercise">Ejercicio ${escapar(numero)}</span>
            </div>
          </div>
          <p class="enunciado-text-style">${escapar(modulo.enunciado || 'Sin descripción proporcionada.')}</p>
          <div class="card-footer-tags">
            <span>● Dificultad: <strong class="diff-style">${escapar(ejercicio.dificultad)}</strong></span>
            <span class="tags-style">Tags: ${escapar(formatearTags(modulo.tags))}</span>
          </div>
        </div>

        <div class="card-bloque card-editor">
          <div class="card-header-internal">
            <h2 class="title-editor">● TU CÓDIGO</h2>
            <div class="header-actions-right">
              <select class="editor-borrador" aria-label="Respuesta activa del editor">
                ${datosBorradores.borradores
                  .map(
                    (b) =>
                      `<option value="${escapar(b.id)}"${b.id === datosBorradores.activo ? ' selected' : ''}>${escapar(b.nombre)}</option>`
                  )
                  .join('')}
              </select>
              <span class="editor-borrador-acciones">
                <button type="button" data-accion="borrador-nueva" class="btn-solved-header btn-borrador" title="Nueva respuesta (vacía)">＋</button>
                <button type="button" data-accion="borrador-duplicar" class="btn-solved-header btn-borrador" title="Duplicar la respuesta activa">⧉</button>
                <button type="button" data-accion="borrador-renombrar" class="btn-solved-header btn-borrador" title="Renombrar la respuesta">✎</button>
                <button type="button" data-accion="borrador-eliminar" class="btn-solved-header btn-borrador" title="Borrar la respuesta activa"${datosBorradores.borradores.length < 2 ? ' disabled' : ''}>🗑</button>
              </span>
              <button type="button" data-accion="limpiar-editor" class="btn-solved-header">Limpiar</button>
              <button
                type="button"
                data-accion="pantalla-completa"
                class="btn-solved-header btn-editor-full"
                aria-pressed="false"
                title="Pantalla completa del editor (Esc para salir)"
              >⛶</button>
              <span class="badge-dom">Editor local</span>
            </div>
          </div>
          <label class="sr-only" for="editor-codigo">Escribe tu solución para este ejercicio</label>
          <div class="editor-caja">
            <div class="editor-gutter" aria-hidden="true"></div>
            <div class="editor-capas">
              <pre class="editor-resalte" aria-hidden="true"><code class="hljs"></code></pre>
              <textarea
                id="editor-codigo"
                class="editor-codigo"
                spellcheck="false"
                autocomplete="off"
                autocapitalize="off"
                placeholder="// Escribe aquí tu solución, por ejemplo:&#10;// export function solucion1(n) { ... }&#10;//&#10;// Se compila y se ejecuta contra los mismos casos que el resto."
              >${escapar(editor.fuente)}</textarea>
            </div>
          </div>
          <div class="editor-pie">
            ${estadoEditor}
            <span class="editor-borrador-ind">Respuesta ${indiceActivo + 1}/${datosBorradores.borradores.length}</span>
            <span class="editor-pos">Ln 1, Col 1</span>
            <span class="editor-atajo">Tab → sangría · Ctrl/Cmd + Enter → ejecutar</span>
          </div>
        </div>

        <div class="card-bloque">
          <div class="card-header-internal">
            <h2 class="title-html">● RESULTADOS DE EJECUCIÓN</h2>
            <span class="badge-dom">Test Output</span>
          </div>
          <div class="output-content">${cuerpoSalida}</div>
          <div class="card-footer-status">
            <span class="status-lbl ${resumen.claseEstado}">Status: ${escapar(resumen.estado)}</span>
            <span class="sync-lbl ${resumen.claseDetalle}">${escapar(resumen.detalle)}</span>
          </div>
        </div>
      </div>

      <div class="panel-derecho">
        <div class="terminal-box">
          <div class="terminal-header">
            <span class="terminal-title">● TERMINAL</span>
            <div class="terminal-actions-group">
              <button type="button" data-accion="ejecutar" class="btn-terminal-run">⚡ Ejecutar código</button>
              <span class="timer-tag">${tiempo}MS</span>
            </div>
          </div>
          <div
            class="fake-console"
            role="log"
            aria-live="polite"
            aria-atomic="false"
            aria-label="Registro de ejecución"
          >
            ${htmlTerminal(registro)}
          </div>
        </div>
      </div>
    </div>`;
}

/* ============================================================
   EJECUCIÓN
   ============================================================ */

/**
 * Actualiza solo las salidas de la corrida (resultados, terminal, timer,
 * status, pie del editor y botón de completar) sin reemplazar el contenedor:
 * el <textarea> conserva su pila de deshacer nativa.
 */
function actualizarSalidasEjecucion({ cuerpoSalida, resumen, lineasConsola, tiempo, editor }) {
  const salida = contenedorResultado.querySelector('.output-content');
  if (salida) salida.innerHTML = cuerpoSalida;

  const consola = contenedorResultado.querySelector('.fake-console');
  if (consola) {
    consola.innerHTML = `${
      lineasConsola || '<div class="t-info">No se registraron logs.</div>'
    }${HTML_CURSOR_TERMINAL}`;
  }

  const reloj = contenedorResultado.querySelector('.timer-tag');
  if (reloj) reloj.textContent = `${tiempo}MS`;

  const estado = contenedorResultado.querySelector('.status-lbl');
  if (estado) {
    estado.className = `status-lbl ${resumen.claseEstado}`;
    estado.textContent = `Status: ${resumen.estado}`;
  }

  const detalle = contenedorResultado.querySelector('.sync-lbl');
  if (detalle) {
    detalle.className = `sync-lbl ${resumen.claseDetalle}`;
    detalle.textContent = resumen.detalle;
  }

  const estadoEditor = contenedorResultado.querySelector('.editor-estado');
  if (estadoEditor) estadoEditor.outerHTML = htmlEstadoEditor(editor);

  actualizarBotonCompletado();
}

async function ejecutarEjercicio(ruta) {
  if (!ruta) return;

  const ejercicio = catalogoPorRuta.get(ruta);

  if (!ejercicio) {
    restaurarVistaVacia();
    return;
  }

  const idEjecucion = ++ultimaEjecucion;

  // Las marcas de arranque actualizan la lista: esperamos para no mezclarlas
  await marcasPendientes;
  if (idEjecucion !== ultimaEjecucion) return;

  let modulo;
  let codigo = '';
  try {
    [modulo, codigo] = await Promise.all([
      cargarEjercicio(ruta),
      cargarCodigo(ruta).catch(() => ''),
    ]);
  } catch (e) {
    if (idEjecucion !== ultimaEjecucion) return;
    mostrarErrorGlobal(
      'ERROR AL CARGAR',
      `No se pudo cargar "${ejercicio.nombreFormateado}": ${e?.message ?? e}`
    );
    return;
  }

  if (idEjecucion !== ultimaEjecucion) return;

  if (!modulo || typeof modulo.ejecutar !== 'function') {
    mostrarErrorGlobal('EJERCICIO INVÁLIDO', `"${ejercicio.nombreFormateado}" no exporta una función "ejecutar".`);
    return;
  }

  const registro = [];
  const opcionesEjercicio = opcionesDe(ruta);
  const datosBorradores = borradoresDeArranque(ruta, codigo);
  const fuenteUsuario = leerCodigoDe(ruta, datosBorradores);
  const codigoUsuario = compilarCodigoUsuario(fuenteUsuario);
  if (fuenteUsuario !== codigoActivo(datosBorradores)) guardarCodigoDe(ruta, fuenteUsuario);
  let salida;
  let error = null;
  let tiempo = '0.00';

  console.clear();
  capturarConsola(registro);
  const t0 = performance.now();

  try {
    salida = await modulo.ejecutar({
      solo: opcionesEjercicio.solo,
      colapsadas: opcionesEjercicio.colapsadas,
      codigo,
      codigoUsuario: {
        fuente: fuenteUsuario,
        soluciones: codigoUsuario.soluciones,
        error: codigoUsuario.error,
      },
      estructurado: true,
    });
  } catch (e) {
    error = e;
  } finally {
    tiempo = (performance.now() - t0).toFixed(2);
    if (idEjecucion === ultimaEjecucion) restaurarConsola();
  }

  if (idEjecucion !== ultimaEjecucion) return;

  // La respuesta de esta ejecución queda guardada en la sección de resultados
  // (se actualiza en su sitio si ya existía; la primera vez se añade al final)
  if (salida && typeof salida === 'object' && salida.resumenUsuario) {
    const clave = claveResultado(ruta, datosBorradores.activo);
    guardarResultado(resultadosSesion, clave, {
      huella: huellaCodigo(fuenteUsuario),
      resumen: salida.resumenUsuario,
    });
    respuestasAbiertas.add(clave);
  }

  // Si pasa alguna solución (la tuya o la de fábrica), el ejercicio queda resuelto solo.
  if (codigoResuelto(registro)) marcarResuelto(ruta, huellaCodigo(`${fuenteUsuario} ${codigo}`));

  const salidaHTML =
    salida === undefined || salida === null
      ? 'El ejercicio no retornó ningún texto específico.'
      : typeof salida === 'object'
        ? salida.fabricaHtml ?? ''
        : String(salida);
  const barraSalida = salida && typeof salida === 'object' ? (salida.barra ?? '') : '';

  const resumen = resumirEjecucion(registro, error);

  // Si se vuelve a ejecutar el mismo ejercicio, conserva el scroll y el foco.
  const mismoEjercicio = ruta === rutaRenderizada;

  // Actualización parcial: NO se toca el contenedor, así que el <textarea> y su
  // pila de deshacer nativa sobreviven (Ctrl+Z sigue funcionando tras ejecutar).
  if (mismoEjercicio && contenedorResultado.querySelector('.card-editor')) {
    actualizarSalidasEjecucion({
      cuerpoSalida: htmlCuerpoResultados({
        error,
        resultados: resultadosDe(resultadosSesion, ruta, datosBorradores),
        salidaHTML,
        barraSalida,
      }),
      resumen,
      lineasConsola: registro.map(renderLineaTerminal).join(''),
      tiempo,
      editor: {
        fuente: fuenteUsuario,
        error: codigoUsuario.error,
        vacio: codigoUsuario.vacio,
        funciones: codigoUsuario.soluciones.length,
      },
    });
    rutaRenderizada = ruta;
    return;
  }

  const scrollY = window.scrollY;
  const elementoActivo = document.activeElement;
  const focoPrevio =
    elementoActivo instanceof HTMLElement && elementoActivo.dataset.accion
      ? {
          accion: elementoActivo.dataset.accion,
          solucion: elementoActivo.dataset.solucion ?? null,
        }
      : null;
  const cursorEditor =
    mismoEjercicio &&
    elementoActivo instanceof HTMLTextAreaElement &&
    elementoActivo.classList.contains('editor-codigo')
      ? { inicio: elementoActivo.selectionStart, fin: elementoActivo.selectionEnd }
      : null;
  const focoSelectorBorrador =
    mismoEjercicio &&
    elementoActivo instanceof HTMLSelectElement &&
    elementoActivo.classList.contains('editor-borrador');

  contenedorResultado.innerHTML = construirVista({
    ejercicio,
    modulo,
    salidaHTML,
    error,
    registro,
    tiempo,
    editor: {
      fuente: fuenteUsuario,
      error: codigoUsuario.error,
      vacio: codigoUsuario.vacio,
      funciones: codigoUsuario.soluciones.length,
    },
    borradores: datosBorradores,
    barraSalida,
    resultados: resultadosDe(resultadosSesion, ruta, datosBorradores),
  });

  engancharEditor();
  rutaRenderizada = ruta;
  if (mismoEjercicio) window.scrollTo(0, scrollY);

  if (cursorEditor) {
    const area = contenedorResultado.querySelector('.editor-codigo');
    if (area instanceof HTMLTextAreaElement) {
      area.focus({ preventScroll: true });
      try {
        area.setSelectionRange(cursorEditor.inicio, cursorEditor.fin);
      } catch { /* selección no soportada */ }
    }
  } else if (focoPrevio) {
    const destino = [...contenedorResultado.querySelectorAll('[data-accion]')].find(
      (elemento) =>
        elemento.dataset.accion === focoPrevio.accion &&
        (elemento.dataset.solucion ?? null) === focoPrevio.solucion
    );
    destino?.focus({ preventScroll: true });
  } else if (focoSelectorBorrador) {
    contenedorResultado
      .querySelector('.editor-borrador')
      ?.focus({ preventScroll: true });
  } else if (ruta && sinRespuestasGuardadas(ruta)) {
    // Ejercicio nunca editado: el cursor cae dentro del esqueleto,
    // listo para escribir sin hacer clic.
    const area = contenedorResultado.querySelector('.editor-codigo');
    if (area instanceof HTMLTextAreaElement) enfocarEnPlantilla(area);
  }
}

async function copiarCodigo(boton) {
  const texto = boton.closest('.codigo-caja')?.querySelector('code')?.textContent ?? '';
  try {
    await navigator.clipboard.writeText(texto);
    boton.textContent = '✓ Copiado';
  } catch {
    boton.textContent = 'No se pudo copiar';
  }
  setTimeout(() => { boton.textContent = 'Copiar'; }, 1500);
}

function guardarCompletados() {
  guardarTexto(CLAVE_COMPLETADOS, JSON.stringify([...completados]));
  actualizarContadorInterfaz();
  actualizarListaEjercicios();
  actualizarBotonCompletado();
}

function toggleRetoCompletado(ruta) {
  if (completados.has(ruta)) {
    // Desmarca manual: el automático no la repone hasta que cambie el código
    completados.delete(ruta);
    pausarAutoMarca(ruta);
  } else {
    completados.add(ruta);
    delete desmarcadosAuto[ruta];
    guardarDesmarcados();
  }
  guardarCompletados();
}

/** Registra la desmarca manual y calcula la huella del código en ese momento. */
function pausarAutoMarca(ruta) {
  if (!ruta) return;
  desmarcadosAuto[ruta] = null; // pendiente: bloquea ya mismo
  guardarDesmarcados();
  huellaDeCodigo(ruta).then((huella) => {
    if (desmarcadosAuto[ruta] === null) {
      desmarcadosAuto[ruta] = huella;
      guardarDesmarcados();
    }
  });
}

/** Marca resuelto solo si aún no lo estaba y no hay una desmarca manual vigente. */
function marcarResuelto(ruta, huella = '') {
  if (!ruta || completados.has(ruta)) return false;

  const decision = estadoAutoMarca(desmarcadosAuto, ruta, huella);
  if (decision === 'bloquear') return false; // desmarca manual aún vigente
  if (decision === 'reanudar') {
    delete desmarcadosAuto[ruta]; // el código cambió: se reanuda el auto-marcaje
    guardarDesmarcados();
  }

  completados.add(ruta);
  guardarCompletados();
  return true;
}

/* ============================================================
   NAVEGACIÓN: selección de ejercicio y enlaces profundos (#/...)
   ============================================================ */

/** Quita los filtros que dejarían fuera el ejercicio elegido. */
function asegurarVisible(ejercicio) {
  if (selectorCategoria.value !== 'TODOS' && selectorCategoria.value !== ejercicio.categoria) {
    selectorCategoria.value = ejercicio.categoria;
  }
  if (
    selectorDificultad.value !== 'TODOS' &&
    normalizar(selectorDificultad.value) !== ejercicio.dificultadClave
  ) {
    selectorDificultad.value = 'TODOS';
  }
  if (!ejercicio.textoBusqueda.includes(normalizar(buscador.value))) buscador.value = '';
}

/** Refleja la ruta activa en la barra de direcciones como #/origen/año/nn-nombre. */
function sincronizarHash(ruta, modo = 'empujar') {
  const hach = rutaAHach(ruta);
  if ((location.hash || '') === hach) return;
  const url = `${location.pathname}${location.search}${hach}`;
  try {
    if (modo === 'reemplazar') history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  } catch { /* sin historial disponible */ }
}

/** Selecciona, guarda y ejecuta un ejercicio, manteniendo el hash al día. */
function seleccionarEjercicio(ruta, { empujar = true } = {}) {
  if (!catalogoPorRuta.has(ruta)) return false;

  asegurarVisible(catalogoPorRuta.get(ruta));
  rutaActivaGlobal = ruta;
  guardarTexto(CLAVE_ACTIVO, ruta);
  actualizarListaEjercicios();
  ejecutarEjercicio(ruta);
  sincronizarHash(ruta, empujar ? 'empujar' : 'reemplazar');
  return true;
}

// Navegación con el botón atrás/adelante del navegador
window.addEventListener(
  'hashchange',
  () => {
    const ruta = hachARuta(location.hash);
    if (!ruta) {
      // Hash vacío o inválido: devolvemos la vista al ejercicio activo
      if (rutaActivaGlobal) sincronizarHash(rutaActivaGlobal, 'reemplazar');
      return;
    }
    if (ruta === rutaActivaGlobal) return;
    if (!seleccionarEjercicio(ruta, { empujar: false })) {
      sincronizarHash(rutaActivaGlobal, 'reemplazar');
    }
  },
  { signal }
);

/* ============================================================
   EDITOR "TU CÓDIGO": resaltado en vivo, gutter y Ln/Col
   ============================================================ */

/** Repinta el overlay (resaltado + numeración) y el indicador Ln/Col. */
function refrescarEditor(area) {
  const capas = area.parentElement;
  const code = capas?.querySelector('.editor-resalte code');
  if (code) {
    // Un espacio final evita que la última línea vacía se colapse
    const texto = area.value;
    const pintar = texto === '' || texto.endsWith('\n') ? `${texto} ` : texto;
    code.innerHTML = resaltar(pintar);
  }

  const gutter = capas?.parentElement?.querySelector('.editor-gutter');
  if (gutter) {
    gutter.innerHTML = numeracionLineas(area.value)
      .map((numero) => `<span>${numero}</span>`)
      .join('');
  }

  ajustarAlturaEditor(area);
  actualizarPosEditor(area);
  sincronizarScroll(area);
}

/**
 * El textarea crece (y encoge) con su contenido para que el cursor nunca
 * se quede fuera de la caja. El <pre> y el gutter le siguen porque viven
 * del mismo contenedor. En pantalla completa la altura la fija el CSS,
 * así que solo se limpia la altura en línea.
 */
function ajustarAlturaEditor(area) {
  if (area.closest('.card-editor.fullscreen')) {
    area.style.height = '';
    return;
  }
  area.style.height = 'auto';
  area.style.height = `${area.scrollHeight}px`;
  // Si el contenido sigue desbordando es porque una barra de scroll
  // horizontal (líneas largas) se ha comido parte del alto: se le suma
  // lo que falta para que no aparezca una barra vertical fantasma.
  const desborda = area.scrollHeight - area.clientHeight;
  if (desborda > 0) area.style.height = `${area.offsetHeight + desborda}px`;
}

/** El textarea manda: el <pre> y el gutter le siguen en ambos ejes. */
function sincronizarScroll(area) {
  const capas = area.parentElement;
  const pre = capas?.querySelector('.editor-resalte');
  if (pre) {
    pre.scrollTop = area.scrollTop;
    pre.scrollLeft = area.scrollLeft;
  }
  const gutter = capas?.parentElement?.querySelector('.editor-gutter');
  if (gutter) gutter.scrollTop = area.scrollTop;
}

function actualizarPosEditor(area) {
  const destino = contenedorResultado.querySelector('.editor-pos');
  if (!destino) return;
  const { linea, columna } = lineaColumna(area.value, area.selectionStart);
  destino.textContent = `Ln ${linea}, Col ${columna}`;
}

/** Aplica un cambio devuelto por teclas-editor.js sin romper el deshacer nativo. */
function aplicarEnEditor(area, cambio) {
  if (!cambio) return;
  if (cambio.texto === area.value) {
    // Solo cambia el cursor: no tocar el texto conserva la pila de deshacer
    try {
      area.setSelectionRange(cambio.inicio, cambio.fin);
    } catch { /* selección no soportada */ }
    return;
  }
  let aplicado = false;
  try {
    area.select(); // selecciona todo…
    // …y lo reemplaza en un solo paso deshacible (dispara `input` nativo)
    aplicado = document.execCommand('insertText', false, cambio.texto);
  } catch { aplicado = false; }
  if (!aplicado) {
    area.value = cambio.texto; // fallback (sin deshacer)
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }
  try {
    area.setSelectionRange(cambio.inicio, cambio.fin);
  } catch { /* selección no soportada */ }
  actualizarPosEditor(area); // el cursor volvió a moverse: refresca Ln/Col
}

/* ---------- Borradores: varias respuestas por ejercicio ---------- */

/** Sincroniza select, botón de borrar e indicador del pie con el estado. */
function refrescarSelectorBorradores(datos) {
  const select = contenedorResultado.querySelector('.editor-borrador');
  if (select instanceof HTMLSelectElement) {
    select.innerHTML = datos.borradores
      .map(
        (b) =>
          `<option value="${escapar(b.id)}"${b.id === datos.activo ? ' selected' : ''}>${escapar(b.nombre)}</option>`
      )
      .join('');
  }
  const borrar = contenedorResultado.querySelector('[data-accion="borrador-eliminar"]');
  if (borrar instanceof HTMLButtonElement) borrar.disabled = datos.borradores.length < 2;

  const indicador = contenedorResultado.querySelector('.editor-borrador-ind');
  if (indicador) {
    const indice = datos.borradores.findIndex((b) => b.id === datos.activo);
    indicador.textContent = `Respuesta ${indice + 1}/${datos.borradores.length}`;
  }
}

/**
 * Guarda el textarea en el borrador activo, aplica `transform` sobre el
 * estado y refresca editor + selector si el código activo cambió.
 */
function aplicarBorradores(transform) {
  const ruta = rutaActivaGlobal;
  const area = contenedorResultado.querySelector('.editor-codigo');
  if (!ruta || !(area instanceof HTMLTextAreaElement)) return;

  clearTimeout(temporizadorCodigo);
  const datos = transform(actualizarCodigoActivo(leerBorradoresDe(ruta), area.value));
  guardarBorradoresDe(ruta, datos);

  const codigo = codigoActivo(datos);
  if (codigo !== area.value) {
    area.value = codigo;
    refrescarEditor(area);
  }
  refrescarSelectorBorradores(datos);
  refrescarGrupoRespuestas(); // renombrar/borrar se refleja en los bloques
}

/** Engancha el editor recién renderizado (overlay + indicadores). */
function engancharEditor() {
  const area = contenedorResultado.querySelector('.editor-codigo');
  if (area instanceof HTMLTextAreaElement) refrescarEditor(area);
}

/**
 * Enfoca el editor y deja el cursor al final de la línea del cuerpo
 * del esqueleto, para poder escribir de inmediato.
 */
function enfocarEnPlantilla(area) {
  const cursor = cursorDePlantilla(area.value);
  if (cursor < 0) return;
  area.focus({ preventScroll: true });
  try {
    area.setSelectionRange(cursor, cursor);
  } catch { /* selección no soportada */ }
  actualizarPosEditor(area);
}

function salirPantallaCompleta(tarjeta) {
  tarjeta.classList.remove('fullscreen');
  const boton = tarjeta.querySelector('[data-accion="pantalla-completa"]');
  if (boton instanceof HTMLButtonElement) {
    boton.textContent = '⛶';
    boton.setAttribute('aria-pressed', 'false');
  }
  const area = tarjeta.querySelector('.editor-codigo');
  if (area instanceof HTMLTextAreaElement) {
    refrescarEditor(area);
    area.focus({ preventScroll: true });
  }
}

/**
 * Atajos propios del editor. Devuelve `true` si el evento se consumió
 * (ya llamado preventDefault) y `false` para dejarlo al navegador.
 */
function manejarTeclasEditor(evento, area) {
  const { value, selectionStart: inicio, selectionEnd: fin } = area;
  const combinado = evento.ctrlKey || evento.metaKey;

  // Tab / Shift+Tab → sangría de 2 espacios (o en bloque)
  if (evento.key === 'Tab') {
    evento.preventDefault();
    aplicarEnEditor(area, evento.shiftKey ? quitarTab(value, inicio, fin) : insertarTab(value, inicio, fin));
    return true;
  }

  // Enter → conserva la sangría (sin auto-cierra de llaves: decisión deliberada)
  if (evento.key === 'Enter' && !combinado && !evento.altKey && !evento.shiftKey) {
    evento.preventDefault();
    aplicarEnEditor(area, autoIndentar(value, inicio, fin));
    return true;
  }

  // Ctrl/Cmd + / → comenta/descomenta la selección
  if (combinado && evento.key === '/') {
    evento.preventDefault();
    aplicarEnEditor(area, alternarComentario(value, inicio, fin));
    return true;
  }

  // Alt + ↑/↓ mover línea · Shift + Alt + ↑/↓ duplicar
  if (evento.altKey && !combinado && (evento.key === 'ArrowUp' || evento.key === 'ArrowDown')) {
    evento.preventDefault();
    const desplazamiento = evento.key === 'ArrowUp' ? -1 : 1;
    aplicarEnEditor(
      area,
      evento.shiftKey
        ? duplicarLinea(value, inicio, fin)
        : moverLinea(value, inicio, fin, desplazamiento)
    );
    return true;
  }

  // Retroceso que borra un par vacío
  if (evento.key === 'Backspace' && !combinado && !evento.altKey) {
    const cambio = borrarPar(value, inicio, fin);
    if (!cambio) return false;
    evento.preventDefault();
    aplicarEnEditor(area, cambio);
    return true;
  }

  // Auto-cierre: saltar el cierre que ya está o insertar el par
  if (!combinado && !evento.altKey && evento.key.length === 1) {
    const salto = saltarPar(value, inicio, fin, evento.key);
    if (salto) {
      evento.preventDefault();
      aplicarEnEditor(area, salto);
      return true;
    }
    const par = autocerrar(value, inicio, fin, evento.key);
    if (par) {
      evento.preventDefault();
      aplicarEnEditor(area, par);
      return true;
    }
  }

  return false;
}

/* ============================================================
   ATAJOS DE TECLADO
   ============================================================ */
const esEditable = (elemento) =>
  elemento instanceof HTMLElement &&
  (elemento.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(elemento.tagName));

document.addEventListener(
  'keydown',
  (evento) => {
    const combinado = evento.ctrlKey || evento.metaKey;

    // Esc → salir del modo pantalla completa del editor
    if (evento.key === 'Escape') {
      const tarjeta = contenedorResultado.querySelector('.card-editor.fullscreen');
      if (tarjeta) {
        evento.preventDefault();
        salirPantallaCompleta(tarjeta);
        return;
      }
    }

    // Atajos propios del editor (Tab, Enter con sangría, Ctrl+/, Alt+flechas…)
    if (
      evento.target instanceof HTMLTextAreaElement &&
      evento.target.classList.contains('editor-codigo') &&
      manejarTeclasEditor(evento, evento.target)
    ) {
      return;
    }

    // Ctrl/Cmd + Enter → ejecutar el ejercicio activo
    if (combinado && evento.key === 'Enter') {
      if (!rutaActivaGlobal) return;
      evento.preventDefault();
      clearTimeout(temporizadorCodigo);
      const area = contenedorResultado.querySelector('.editor-codigo');
      if (area instanceof HTMLTextAreaElement) guardarCodigoDe(rutaActivaGlobal, area.value);
      ejecutarEjercicio(rutaActivaGlobal);
      return;
    }

    // Ctrl/Cmd + K → enfocar el buscador
    if (combinado && evento.key.toLowerCase() === 'k') {
      evento.preventDefault();
      buscador.focus();
      buscador.select();
      return;
    }

    // "/" → enfocar el buscador (salvo que se esté escribiendo en algún campo)
    if (evento.key === '/' && !combinado && !evento.altKey && !esEditable(evento.target)) {
      evento.preventDefault();
      buscador.focus();
      buscador.select();
    }
  },
  { signal }
);

/* ============================================================
   EVENTOS (delegación; se limpian solos con el AbortController)
   ============================================================ */
contenedorResultado.addEventListener(
  'click',
  (evento) => {
    const boton = evento.target.closest('[data-accion]');
    if (!boton || !rutaActivaGlobal) return;

    const accion = boton.dataset.accion;

    if (accion === 'completar') toggleRetoCompletado(rutaActivaGlobal);
    if (accion === 'ejecutar') ejecutarEjercicio(rutaActivaGlobal);
    if (accion === 'copiar') copiarCodigo(boton);

    // --- Borradores (varias respuestas por ejercicio) ---

    if (accion === 'borrador-nueva') {
      const ruta = rutaActivaGlobal;
      // Los parámetros salen de la primera solución de fábrica: como el
      // ejercicio está abierto, soluciones.js ya está en caché y el .then
      // corre en el siguiente microtask (sin parpadeo).
      cargarCodigo(ruta)
        .catch(() => '')
        .then((fuente) => {
          if (rutaActivaGlobal !== ruta) return;
          const params = paramsDeSoluciones(fuente);
          aplicarBorradores((d) =>
            agregarBorrador(d, plantillaRespuesta({ numero: numeroSiguienteRespuesta(d), params }))
          );
          const area = contenedorResultado.querySelector('.editor-codigo');
          if (area instanceof HTMLTextAreaElement) enfocarEnPlantilla(area);
          refrescarEstadoEditor(codigoActivo(leerBorradoresDe(ruta)));
        });
    }

    if (accion === 'borrador-duplicar') aplicarBorradores(duplicarBorrador);

    if (accion === 'borrador-renombrar') {
      const datos = leerBorradoresDe(rutaActivaGlobal);
      const actual = datos.borradores.find((b) => b.id === datos.activo);
      const nombre = window.prompt('Nombre de la respuesta:', actual?.nombre ?? '');
      if (nombre !== null) aplicarBorradores((d) => renombrarBorrador(d, d.activo, nombre));
    }

    if (accion === 'borrador-eliminar') {
      const datos = leerBorradoresDe(rutaActivaGlobal);
      if (datos.borradores.length < 2) return;
      const actual = datos.borradores.find((b) => b.id === datos.activo);
      if (!window.confirm(`¿Borrar la respuesta "${actual?.nombre ?? ''}"?`)) return;
      const clave = claveResultado(rutaActivaGlobal, datos.activo);
      olvidarResultado(resultadosSesion, clave);
      respuestasAbiertas.delete(clave);
      aplicarBorradores((d) => eliminarBorrador(d, d.activo));
    }

    if (accion === 'limpiar-editor') {
      const area = contenedorResultado.querySelector('.editor-codigo');
      if (!(area instanceof HTMLTextAreaElement) || !area.value) return;
      if (!window.confirm('¿Borrar el código de esta respuesta?')) return;
      const datos = leerBorradoresDe(rutaActivaGlobal);
      const clave = claveResultado(rutaActivaGlobal, datos.activo);
      olvidarResultado(resultadosSesion, clave);
      respuestasAbiertas.delete(clave);
      area.select();
      const ok = document.execCommand('delete');
      if (!ok) area.value = '';
      refrescarEditor(area); // idempotente
      guardarCodigoDe(rutaActivaGlobal, '');
      ejecutarEjercicio(rutaActivaGlobal);
    }

    if (accion === 'pantalla-completa') {
      const tarjeta = boton.closest('.card-editor');
      if (!tarjeta) return;
      if (tarjeta.classList.contains('fullscreen')) {
        salirPantallaCompleta(tarjeta);
      } else {
        tarjeta.classList.add('fullscreen');
        boton.textContent = '✕';
        boton.setAttribute('aria-pressed', 'true');
        const area = tarjeta.querySelector('.editor-codigo');
        if (area instanceof HTMLTextAreaElement) {
          refrescarEditor(area);
          area.focus({ preventScroll: true });
        }
      }
    }

    if (accion === 'solo') {
      evento.preventDefault(); // el botón vive dentro de <summary>: no plegar el bloque
      const op = opcionesDe(rutaActivaGlobal);
      const nombre = boton.dataset.solucion || null;
      op.solo = op.solo === nombre ? null : nombre;
      guardarOpciones();
      ejecutarEjercicio(rutaActivaGlobal);
    }
  },
  { signal }
);

// Recuerda qué bloques de solución están plegados
contenedorResultado.addEventListener(
  'toggle',
  (evento) => {
    const detalle = evento.target;
    if (!(detalle instanceof HTMLDetailsElement) || !rutaActivaGlobal) return;

    // Bloques de respuestas ejecutadas: recuerda cuáles están abiertos (sesión)
    if (detalle.classList.contains('resp-bloque')) {
      const clave = detalle.dataset.clave;
      if (clave) {
        if (detalle.open) respuestasAbiertas.add(clave);
        else respuestasAbiertas.delete(clave);
      }
      return;
    }

    if (!detalle.classList.contains('sol-bloque')) return;

    // "colapsadas" guarda los cerrados (un solo acordeón: el nombre de la función)
    const op = opcionesDe(rutaActivaGlobal);
    const lista = new Set(op.colapsadas);
    if (detalle.open) lista.delete(detalle.dataset.nombre);
    else lista.add(detalle.dataset.nombre);

    op.colapsadas = [...lista];
    guardarOpciones();
  },
  { capture: true, signal } // "toggle" no burbujea
);

selectorCategoria.addEventListener('change', actualizarListaEjercicios, { signal });
selectorDificultad.addEventListener('change', actualizarListaEjercicios, { signal });
buscador.addEventListener('input', actualizarListaEjercicios, { signal });

// Guarda lo que escribes en el editor (con una pequeña pausa)
contenedorResultado.addEventListener(
  'input',
  (evento) => {
    const area = evento.target;
    if (!(area instanceof HTMLTextAreaElement) || !area.classList.contains('editor-codigo')) return;
    refrescarEditor(area);
    const ruta = rutaActivaGlobal;
    if (!ruta) return;
    clearTimeout(temporizadorCodigo);
    temporizadorCodigo = setTimeout(() => {
      guardarCodigoDe(ruta, area.value);
      refrescarGrupoRespuestas(); // el bloque de esta respuesta muestra el código nuevo (y "modificado")
    }, 300);
  },
  { signal }
);

// Cambiar de respuesta (borrador) en el selector del editor
contenedorResultado.addEventListener(
  'change',
  (evento) => {
    const select = evento.target;
    if (!(select instanceof HTMLSelectElement) || !select.classList.contains('editor-borrador')) return;
    aplicarBorradores((d) => activarBorrador(d, select.value));
  },
  { signal }
);

// El overlay y el gutter siguen el scroll del textarea (scroll no burbujea)
contenedorResultado.addEventListener(
  'scroll',
  (evento) => {
    const area = evento.target;
    if (area instanceof HTMLTextAreaElement && area.classList.contains('editor-codigo')) {
      sincronizarScroll(area);
    }
  },
  { capture: true, signal }
);

// Ln/Col al mover el cursor con el teclado o el ratón
contenedorResultado.addEventListener(
  'keyup',
  (evento) => {
    const area = evento.target;
    if (area instanceof HTMLTextAreaElement && area.classList.contains('editor-codigo')) {
      actualizarPosEditor(area);
    }
  },
  { signal }
);
contenedorResultado.addEventListener(
  'click',
  (evento) => {
    const area = evento.target;
    if (area instanceof HTMLTextAreaElement && area.classList.contains('editor-codigo')) {
      actualizarPosEditor(area);
    }
  },
  { signal }
);

// El salto de línea cambia con el breakpoint de 900px (la fuente pasa a 16px):
// al redimensionar la ventana volvemos a medir el editor activo
window.addEventListener(
  'resize',
  () => {
    const area = contenedorResultado.querySelector('.editor-codigo');
    if (area instanceof HTMLTextAreaElement) ajustarAlturaEditor(area);
  },
  { signal }
);

// Con la fuente monoespaciada cargada cambian los anchos de línea (y con
// ellos la barra horizontal): re-medimos por si acaso
document.fonts?.ready.then(() => {
  const area = contenedorResultado.querySelector('.editor-codigo');
  if (area instanceof HTMLTextAreaElement) ajustarAlturaEditor(area);
});

selectorEjercicios.addEventListener(
  'change',
  (evento) => {
    const ruta = evento.target.value;
    if (!ruta) {
      borrarClave(CLAVE_ACTIVO);
      rutaActivaGlobal = '';
      restaurarVistaVacia();
      sincronizarHash('');
      return;
    }
    seleccionarEjercicio(ruta);
  },
  { signal }
);

/* ============================================================
   MARCAJE DE ARRANQUE
   El catálogo horneado por Vite trae `resuelto` (las soluciones
   de soluciones.js evaluadas al compilar): esos ejercicios se
   marcan sin abrirlos, en cualquier navegador.
   ============================================================ */
async function marcarResueltosDeFabrica() {
  const pendientes = catalogo.filter((e) => e.resuelto && !completados.has(e.rutaReal));

  for (const { rutaReal } of pendientes) {
    try {
      // Solo a las desmarcas manuales les hace falta comprobar la huella
      if (rutaReal in desmarcadosAuto) marcarResuelto(rutaReal, await huellaDeCodigo(rutaReal));
      else marcarResuelto(rutaReal);
    } catch {
      /* un fallo al marcar nunca debe frenar el arranque */
    }
  }
}

/* ============================================================
   INICIO
   ============================================================ */
function inicializarLaboratorio() {
  actualizarVersion();
  catalogo = construirCatalogo();
  catalogoPorRuta = new Map(catalogo.map((e) => [e.rutaReal, e]));

  poblarCategorias();
  actualizarContadorInterfaz();
  actualizarListaEjercicios();

  // Los que ya vienen resueltos se marcan sin esperar a que se abran
  marcasPendientes = marcarResueltosDeFabrica().catch(() => {});

  // Prioridad: enlace profundo (#/origen/año/nn-nombre) > último ejercicio guardado
  const rutaDesdeHach = hachARuta(location.hash);
  const rutaGuardada = migrarRuta(leerTexto(CLAVE_ACTIVO));
  const rutaInicial = catalogoPorRuta.has(rutaDesdeHach)
    ? rutaDesdeHach
    : catalogoPorRuta.has(rutaGuardada)
      ? rutaGuardada
      : '';

  if (rutaInicial) {
    seleccionarEjercicio(rutaInicial, { empujar: false });
  } else {
    restaurarVistaVacia();
    if (location.hash) sincronizarHash('', 'reemplazar'); // hash que no corresponde a ningún ejercicio
  }
}

try {
  inicializarLaboratorio();
} catch (error) {
  console.error('Error al inicializar el laboratorio:', error);
  mostrarErrorGlobal('ERROR DE INICIALIZACIÓN', error.message);
}

/* ============================================================
   RECARGA EN CALIENTE: al guardar soluciones.js o index.js se
   vuelve a ejecutar el ejercicio activo sin recargar la página
   ============================================================ */
if (import.meta.hot) {
  import.meta.hot.accept();
  import.meta.hot.dispose(() => {
    controlador.abort(); // quita todos los listeners de esta versión
    clearTimeout(temporizadorCodigo);
    // Guarda lo que quedó pendiente de escribir en el editor
    const area = document.querySelector('.editor-codigo');
    if (area instanceof HTMLTextAreaElement && rutaActivaGlobal) {
      guardarCodigoDe(rutaActivaGlobal, area.value);
    }
    ultimaEjecucion++;
    cacheEjercicios.clear();
    cacheCodigo.clear();
    restaurarConsola();
  });
}