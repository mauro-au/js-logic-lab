import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  plantillaRespuesta,
  paramsDeSoluciones,
  cursorDePlantilla,
} from '../src/lib/plantilla-respuesta.js';

/* ---------- plantillaRespuesta ---------- */

test('plantillaRespuesta: esqueleto por defecto con el comentario Idea', () => {
  assert.equal(
    plantillaRespuesta(),
    [
      '/** Idea: describe tu estrategia. Tiempo: O(?)  Espacio: O(?) */',
      'export function solucion1(entrada) {',
      '  ',
      '}',
      '',
    ].join('\n')
  );
});

test('plantillaRespuesta: usa el número de la respuesta y los params dados', () => {
  const codigo = plantillaRespuesta({ numero: 3, params: 'limite, paso' });
  assert.match(codigo, /^\/\*\* Idea/);
  assert.match(codigo, /export function solucion3\(limite, paso\) \{\n {2}\n\}/);
});

test('plantillaRespuesta: número o params inválidos caen al valor seguro', () => {
  assert.match(plantillaRespuesta({ numero: 0 }), /export function solucion1\(entrada\)/);
  assert.match(plantillaRespuesta({ numero: 2.5 }), /export function solucion1\(entrada\)/);
  assert.match(plantillaRespuesta({ params: '{ a, b }' }), /solucion1\(entrada\)/);
  assert.match(plantillaRespuesta({ params: '' }), /solucion1\(entrada\)/);
});

test('plantillaRespuesta: compila como JS válido (función que retorna undefined)', () => {
  const fuente = plantillaRespuesta({ numero: 2, params: 'n' });
  const fabrica = new Function(`${fuente.replace(/^export\s+/m, '')};return solucion2;`);
  const fn = fabrica();
  assert.equal(typeof fn, 'function');
  assert.equal(fn(1), undefined);
});

/* ---------- paramsDeSoluciones ---------- */

test('paramsDeSoluciones: lee la firma de la primera solución exportada', () => {
  const fuente = [
    '// Solución 1: if / else if (el caso de 15 va primero)',
    'export function fizzBuzzIf(limite) {',
    '  return limite;',
    '}',
    '',
    'export function fizzBuzzConcatenando(tope) { return tope; }',
  ].join('\n');
  assert.equal(paramsDeSoluciones(fuente), 'limite');
});

test('paramsDeSoluciones: acepta const con función flecha y defaults', () => {
  assert.equal(paramsDeSoluciones('export const ordenar = (lista, desc = false) => lista;'), 'lista, desc');
  assert.equal(paramsDeSoluciones('export async function cuenta(n) { return n; }'), 'n');
});

test('paramsDeSoluciones: si no se puede leer limpio, usa entrada', () => {
  assert.equal(paramsDeSoluciones(''), 'entrada');
  assert.equal(paramsDeSoluciones('   '), 'entrada');
  assert.equal(paramsDeSoluciones(null), 'entrada');
  assert.equal(paramsDeSoluciones('function sinExportar(n) { return n; }'), 'entrada');
  assert.equal(paramsDeSoluciones('export function f() {}'), 'entrada');
  assert.equal(paramsDeSoluciones('export function f({ a, b }) { return a; }'), 'entrada');
  assert.equal(paramsDeSoluciones('export function f(...args) { return args; }'), 'entrada');
  assert.equal(paramsDeSoluciones('export const g = (a = [1, 2]) => a;'), 'entrada');
});

/* ---------- cursorDePlantilla ---------- */

test('cursorDePlantilla: al final de la línea del cuerpo', () => {
  const codigo = plantillaRespuesta({ numero: 2, params: 'n' });
  const cursor = cursorDePlantilla(codigo);

  assert.equal(codigo.slice(0, cursor).split('\n').pop(), '  '); // indentación
  assert.equal(codigo[cursor], '\n'); // justo antes del cierre
  assert.equal(codigo.slice(cursor + 1), '}\n');
});

test('cursorDePlantilla: -1 cuando no hay estructura de función', () => {
  assert.equal(cursorDePlantilla(''), -1);
  assert.equal(cursorDePlantilla('hola'), -1);
  assert.equal(cursorDePlantilla(null), -1);
});
