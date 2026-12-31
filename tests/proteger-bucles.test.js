import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compilarCodigoUsuario, protegerBucles } from '../src/lib/codigo.js';

/** El código transformado debe seguir siendo JavaScript válido. */
function compila(codigo) {
  assert.doesNotThrow(() => new Function(codigo), `no compila: ${codigo}`);
}

/* ---------- Transformación ---------- */

test('while inyecta la comprobación en la condición', () => {
  const out = protegerBucles('function f(){ while(true){ x++ } }');
  assert.match(out, /while\(__glChequear\(\), true\)/);
  compila(out);
});

test('do…while también se protege por su condición', () => {
  const out = protegerBucles('function f(){ do { x++ } while (x < 10); }');
  assert.match(out, /while \(__glChequear\(\), x < 10\)/);
  compila(out);
});

test('for con incremento lleva la comprobación al incremento', () => {
  const out = protegerBucles('function f(){ for(let i=0;i<10;i++){ g(i) } }');
  assert.match(out, /i<10;__glChequear\(\), i\+\+\)/);
  compila(out);
});

test('for (;;) crea el slot de incremento con la comprobación', () => {
  const out = protegerBucles('function f(){ for(;;){ x++ } }');
  assert.match(out, /for\(;;__glChequear\(\)\)/);
  compila(out);
});

test('for…of envuelve el iterable', () => {
  const out = protegerBucles('function f(){ for(const x of arr){ g(x) } }');
  assert.match(out, /of __glIter\( arr\)/);
  compila(out);
});

test('for await envuelve el iterable de forma asíncrona', () => {
  const out = protegerBucles('async function f(){ for await (const x of s){ g(x) } }');
  assert.match(out, /of __glIterAsync\( s\)/);
  compila(out);
});

test('for…in con cuerpo en bloque comprueba tras la llave', () => {
  const out = protegerBucles('function f(){ for(const k in obj){ g(k) } }');
  assert.match(out, /\{__glChequear\(\); {2}g\(k\)/);
  compila(out);
});

test('for…in sin llaves queda intacto (cuerpos de una sentencia)', () => {
  const fuente = 'function f(){ for(const k in obj) g(k); }';
  assert.equal(protegerBucles(fuente), fuente);
});

test('los bucles anidados reciben cada uno su comprobación', () => {
  const out = protegerBucles('function f(){ while(a){ while(b){ for(;;){ c() } } } }');
  assert.equal(out.match(/__glChequear/g).length, 3);
  compila(out);
});

test('no toca strings, comentarios ni regex', () => {
  const fuente =
    'function f(){ const a = "while(true)"; const b = `for(;;)`; // while(true)\n' +
    '  /* for (;;) */ const c = /while/; return a + b + c; }';
  assert.equal(protegerBucles(fuente), fuente);
});

test('no toca accesos a propiedad ni claves de objeto', () => {
  const fuente =
    'function f(){ const o = { while: 1, for: 2 }; return o.while(1) + o.for(2); }';
  assert.equal(protegerBucles(fuente), fuente);
});

/* ---------- Comportamiento ---------- */

test('un while(true) lanza el error explicativo en vez de colgarse', () => {
  const r = compilarCodigoUsuario('function f(){ while(true){} }', { limiteMs: 1 });
  assert.equal(r.error, null);
  assert.throws(() => r.soluciones[0].fn(), /bucle infinito/i);
});

test('un for(;;) también se detecta', () => {
  const r = compilarCodigoUsuario('function f(){ for(;;){} }', { limiteMs: 1 });
  assert.equal(r.error, null);
  assert.throws(() => r.soluciones[0].fn(), /bucle infinito/i);
});

test('un do…while(true) también se detecta', () => {
  const r = compilarCodigoUsuario('function f(){ do {} while (true); }', { limiteMs: 1 });
  assert.equal(r.error, null);
  assert.throws(() => r.soluciones[0].fn(), /bucle infinito/i);
});

test('un for…of sobre un iterador infinito se detecta', () => {
  const fuente =
    'function f(){ const infinito = { [Symbol.iterator]: () => ({ next: () => ({ value: 1, done: false }) }) };' +
    ' for (const x of infinito) { } }';
  const r = compilarCodigoUsuario(fuente, { limiteMs: 1 });
  assert.equal(r.error, null);
  assert.throws(() => r.soluciones[0].fn(), /bucle infinito/i);
});

test('un bucle infinito en el cuerpo superior se reporta al compilar', () => {
  const r = compilarCodigoUsuario('while(true){}\nfunction f(){ return 1; }', { limiteMs: 1 });
  assert.equal(r.soluciones.length, 0);
  assert.match(r.error, /bucle infinito/i);
});

test('sin bucles, el límite más exigente no molesta', () => {
  const r = compilarCodigoUsuario('function f(n){ return n * 2; }', { limiteMs: 1 });
  assert.equal(r.error, null);
  assert.equal(r.soluciones[0].fn(21), 42);
});

test('cada llamada recibe presupuesto propio (el benchmark repite sin falsos positivos)', () => {
  const r = compilarCodigoUsuario('function f(n){ let s = 0; for (let i = 0; i < n; i++) s += i; return s; }', {
    limiteMs: 50,
  });
  assert.equal(r.error, null);
  for (let v = 0; v < 200; v++) assert.equal(r.soluciones[0].fn(50), 1225);
});

test('el envoltorio devuelve el mismo valor que la función original', () => {
  const r = compilarCodigoUsuario('export function doble(n){ return n * 2; }');
  assert.equal(r.error, null);
  assert.equal(r.soluciones[0].fn(4), 8);
  assert.equal(r.soluciones[0].nombre, 'doble');
});
