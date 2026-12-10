import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  claveResultado,
  guardarResultado,
  olvidarResultado,
  resultadosDe,
} from '../src/lib/resultados.js';
import { huellaCodigo } from '../src/lib/progreso.js';

const RUTA = './exercises/mouredev/2023/58-hola-mundo/index.js';
const OTRA_RUTA = './exercises/mouredev/2022/02-anagrama/index.js';

const estado = (...borradores) => ({
  activo: borradores[0].id,
  borradores,
});

const b = (id, nombre, codigo) => ({ id, nombre, codigo });

const guardar = (store, ruta, id, codigo, resumen = { pasados: 1, total: 1, tiempo: '1.00 ms', estado: 'ok' }) =>
  guardarResultado(store, claveResultado(ruta, id), { huella: huellaCodigo(codigo), resumen });

test('claveResultado combina ruta y borrador', () => {
  assert.equal(claveResultado(RUTA, 'b2'), `${RUTA}:b2`);
});

test('resultadosDe devuelve el bloque con nombre, resumen y huella actual', () => {
  const store = new Map();
  guardar(store, RUTA, 'b1', 'function hola() {}');

  const bloques = resultadosDe(store, RUTA, estado(b('b1', 'Respuesta 1', 'function hola() {}')));
  assert.equal(bloques.length, 1);
  assert.equal(bloques[0].nombre, 'Respuesta 1');
  assert.equal(bloques[0].resumen.estado, 'ok');
  assert.equal(bloques[0].desactualizado, false);
});

test('re-ejecutar actualiza en su sitio sin mover ni duplicar', () => {
  const store = new Map();
  guardar(store, RUTA, 'b1', 'a');
  guardar(store, RUTA, 'b2', 'b');
  guardar(store, RUTA, 'b1', 'a2', { pasados: 3, total: 3, tiempo: '2.00 ms', estado: 'ok' });

  const borradores = estado(b('b1', 'Respuesta 1', 'a2'), b('b2', 'Respuesta 2', 'b'));
  const orden = resultadosDe(store, RUTA, borradores).map((r) => r.id);
  assert.deepEqual(orden, ['b1', 'b2']); // b1 se ejecutó primero: sigue arriba
  const b1 = resultadosDe(store, RUTA, borradores)[0];
  assert.equal(b1.resumen.pasados, 3); // con el resumen nuevo
});

test('resultadosDe solo muestra los de la ruta actual', () => {
  const store = new Map();
  guardar(store, RUTA, 'b1', 'x');
  guardar(store, OTRA_RUTA, 'b1', 'y');

  const bloques = resultadosDe(store, RUTA, estado(b('b1', 'Respuesta 1', 'x')));
  assert.equal(bloques.length, 1);
  assert.equal(bloques[0].clave, claveResultado(RUTA, 'b1'));
});

test('un borrador borrado desaparece de los resultados', () => {
  const store = new Map();
  guardar(store, RUTA, 'b1', 'x');
  guardar(store, RUTA, 'b2', 'y');

  // solo queda b1: b2 se borró
  const bloques = resultadosDe(store, RUTA, estado(b('b1', 'Respuesta 1', 'x')));
  assert.deepEqual(bloques.map((r) => r.id), ['b1']);
});

test('renombrar el borrador se refleja sin tocar el store', () => {
  const store = new Map();
  guardar(store, RUTA, 'b1', 'x');

  const bloques = resultadosDe(store, RUTA, estado(b('b1', 'Enfoque recursivo', 'x')));
  assert.equal(bloques[0].nombre, 'Enfoque recursivo');
});

test('un borrador con código vacío no muestra bloque', () => {
  const store = new Map();
  guardar(store, RUTA, 'b1', 'x');

  assert.deepEqual(resultadosDe(store, RUTA, estado(b('b1', 'Respuesta 1', '   '))), []);
  assert.deepEqual(resultadosDe(store, RUTA, estado(b('b1', 'Respuesta 1', ''))), []);
});

test('si el código cambió tras la última ejecución queda desactualizado', () => {
  const store = new Map();
  guardar(store, RUTA, 'b1', 'código viejo');

  const igual = resultadosDe(store, RUTA, estado(b('b1', 'Respuesta 1', 'código viejo')));
  assert.equal(igual[0].desactualizado, false);

  const cambiado = resultadosDe(store, RUTA, estado(b('b1', 'Respuesta 1', 'código nuevo')));
  assert.equal(cambiado[0].desactualizado, true);
});

test('olvidarResultado elimina la entrada', () => {
  const store = new Map();
  guardar(store, RUTA, 'b1', 'x');
  olvidarResultado(store, claveResultado(RUTA, 'b1'));

  assert.equal(store.size, 0);
  assert.deepEqual(resultadosDe(store, RUTA, estado(b('b1', 'Respuesta 1', 'x'))), []);
});

test('resultadosDe funciona con un store vacío', () => {
  assert.deepEqual(resultadosDe(new Map(), RUTA, estado(b('b1', 'Respuesta 1', 'x'))), []);
});
