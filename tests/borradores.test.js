import { test } from 'node:test';
import assert from 'node:assert/strict';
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
} from '../src/lib/borradores.js';

test('borradoresIniciales: siembra un único borrador activo', () => {
  const d = borradoresIniciales('hola()');
  assert.equal(d.activo, 'b1');
  assert.deepEqual(d.borradores, [{ id: 'b1', nombre: 'Respuesta 1', codigo: 'hola()' }]);
});

test('parsearBorradores: sin nada guardado usa el código legado', () => {
  const d = parsearBorradores(null, 'viejo()');
  assert.equal(d.borradores.length, 1);
  assert.equal(codigoActivo(d), 'viejo()');
});

test('parsearBorradores: JSON roto cae a la semilla', () => {
  const d = parsearBorradores('{ esto no es json', 'viejo()');
  assert.equal(d.borradores.length, 1);
  assert.equal(codigoActivo(d), 'viejo()');
});

test('parsearBorradores: estructura inválida cae a la semilla', () => {
  assert.equal(parsearBorradores(JSON.stringify({ activo: 'b1', borradores: [] })).borradores.length, 1);
  assert.equal(parsearBorradores(JSON.stringify([{ id: 'b1' }])).borradores.length, 1);
  assert.equal(parsearBorradores(JSON.stringify({ activo: 7, borradores: [{ id: 'b1', nombre: 'x', codigo: '' }] })).borradores.length, 1);
});

test('parsearBorradores: conserva los borradores válidos tal cual', () => {
  const guardado = {
    activo: 'b3',
    borradores: [
      { id: 'b1', nombre: 'Respuesta 1', codigo: 'a' },
      { id: 'b3', nombre: 'Respuesta 2', codigo: 'c' },
    ],
  };
  const d = parsearBorradores(JSON.stringify(guardado), 'ignorado');
  assert.equal(d.activo, 'b3');
  assert.equal(d.borradores.length, 2);
  assert.equal(codigoActivo(d), 'c');
});

test('parsearBorradores: un activo colgado apunta al primer borrador', () => {
  const d = parsearBorradores(
    JSON.stringify({
      activo: 'b99',
      borradores: [{ id: 'b1', nombre: 'Respuesta 1', codigo: 'x' }],
    })
  );
  assert.equal(d.activo, 'b1');
});

test('actualizarCodigoActivo: solo toca al borrador activo', () => {
  const d = {
    activo: 'b2',
    borradores: [
      { id: 'b1', nombre: 'Respuesta 1', codigo: 'a' },
      { id: 'b2', nombre: 'Respuesta 2', codigo: 'b' },
    ],
  };
  const n = actualizarCodigoActivo(d, 'nuevo');
  assert.equal(codigoActivo(n), 'nuevo');
  assert.equal(n.borradores[0].codigo, 'a');
  assert.equal(d.borradores[1].codigo, 'b'); // el original queda intacto
});

test('agregarBorrador: id único, nombre siguiente y queda activo', () => {
  let d = borradoresIniciales('a');
  d = agregarBorrador(d, 'b');
  assert.deepEqual(
    d.borradores.map((b) => [b.id, b.nombre]),
    [['b1', 'Respuesta 1'], ['b2', 'Respuesta 2']]
  );
  assert.equal(d.activo, 'b2');
  assert.equal(codigoActivo(d), 'b');
  d = agregarBorrador(d, 'c');
  assert.deepEqual(
    d.borradores.map((b) => [b.id, b.nombre]),
    [['b1', 'Respuesta 1'], ['b2', 'Respuesta 2'], ['b3', 'Respuesta 3']]
  );
  assert.equal(d.activo, 'b3');
  assert.equal(codigoActivo(d), 'c');
});

test('duplicarBorrador: copia el código activo con nombre nuevo', () => {
  let d = borradoresIniciales('código');
  d = duplicarBorrador(d);
  assert.equal(d.activo, 'b2');
  assert.equal(codigoActivo(d), 'código');
  assert.equal(d.borradores[0].codigo, 'código');
  assert.equal(d.borradores[1].nombre, 'Respuesta 2');
});

test('renombrarBorrador: aplica el nombre con espacios recortados', () => {
  const d = borradoresIniciales();
  const n = renombrarBorrador(d, 'b1', '  Enfoque recursivo  ');
  assert.equal(n.borradores[0].nombre, 'Enfoque recursivo');
});

test('renombrarBorrador: nombre vacío o id desconocido no cambia nada', () => {
  const d = borradoresIniciales();
  assert.equal(renombrarBorrador(d, 'b1', '   '), d);
  assert.equal(renombrarBorrador(d, 'b9', 'nuevo'), d);
});

test('eliminarBorrador: nunca borra el último', () => {
  const d = borradoresIniciales();
  assert.equal(eliminarBorrador(d, 'b1'), d);
});

test('eliminarBorrador: al borrar el activo activa el anterior', () => {
  let d = borradoresIniciales('a');
  d = agregarBorrador(d, 'b');
  d = agregarBorrador(d, 'c'); // activo: b3
  const n = eliminarBorrador(d, 'b3');
  assert.deepEqual(n.borradores.map((b) => b.id), ['b1', 'b2']);
  assert.equal(n.activo, 'b2');
});

test('eliminarBorrador: si era el primero activa el siguiente', () => {
  let d = borradoresIniciales('a');
  d = agregarBorrador(d, 'b');
  const n = eliminarBorrador(d, 'b1');
  assert.deepEqual(n.borradores.map((b) => b.id), ['b2']);
  assert.equal(n.activo, 'b2');
});

test('eliminarBorrador: id desconocido no cambia nada', () => {
  const d = borradoresIniciales();
  assert.equal(eliminarBorrador(d, 'b9'), d);
});

test('activarBorrador: cambia el activo y ignora ids desconocidos', () => {
  let d = borradoresIniciales('a');
  d = agregarBorrador(d, 'b'); // activo: b2
  const n = activarBorrador(d, 'b1');
  assert.equal(n.activo, 'b1');
  assert.equal(activarBorrador(d, 'b9'), d); // id desconocido → sin cambios
  assert.equal(activarBorrador(n, 'b1'), n); // ya activo → sin cambios
});

test('numeroSiguienteRespuesta: sigue al nombre "Respuesta N" sugerido', () => {
  let d = borradoresIniciales('a');
  assert.equal(numeroSiguienteRespuesta(d), 2);

  d = agregarBorrador(d, 'b');
  assert.equal(d.borradores[1].nombre, 'Respuesta 2'); // el esqueleto usará el 2
  assert.equal(numeroSiguienteRespuesta(d), 3);

  d = agregarBorrador(d, 'c');
  assert.equal(d.borradores[2].nombre, 'Respuesta 3');
  assert.equal(numeroSiguienteRespuesta(d), 4);
});

test('numeroSiguienteRespuesta: los renombres no cuentan, un "Respuesta N" manual sí', () => {
  let d = borradoresIniciales('a');
  d = agregarBorrador(d, 'b'); // "Respuesta 2"

  d = renombrarBorrador(d, 'b2', 'Enfoque recursivo');
  assert.equal(numeroSiguienteRespuesta(d), 2); // solo cuenta "Respuesta 1"

  d = renombrarBorrador(d, 'b1', 'Respuesta 7');
  assert.equal(numeroSiguienteRespuesta(d), 8);
});
