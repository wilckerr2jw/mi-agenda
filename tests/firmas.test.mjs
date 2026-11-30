// Firmas de los archivos (v10.16): que una actualización baje solo lo que cambió.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const { firmar, firmasDe, reparto } = await import('../herramientas/firmas.mjs');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const b = s => new TextEncoder().encode(s);

test('la firma cambia si cambia el contenido, y no si no cambia', () => {
  assert.equal(firmar(b('hola')), firmar(b('hola')));
  assert.notEqual(firmar(b('hola')), firmar(b('hola ')));
  assert.notEqual(firmar(b('hola')), firmar(b('adios')));
});

test('la firma es corta y sirve de nombre', () => {
  assert.match(firmar(b('lo que sea')), /^[0-9a-z]{1,7}$/);
});

test('un byte distinto en medio de un archivo grande se nota', () => {
  const a = 'x'.repeat(50000);
  assert.notEqual(firmar(b(a)), firmar(b(`${a.slice(0, 25000)}y${a.slice(25001)}`)));
});

// ───── El reparto: qué se copia y qué se baja ─────

const SHELL = ['./', 'index.html', 'js/app.js', 'css/styles.css'];

test('lo que no cambió se copia; lo que cambió se baja', () => {
  const viejas = { 'index.html': 'a', 'js/app.js': 'b', 'css/styles.css': 'c' };
  const nuevas = { 'index.html': 'a', 'js/app.js': 'B', 'css/styles.css': 'c' };
  const { copiar, bajar } = reparto(SHELL, viejas, nuevas);
  assert.deepEqual(copiar, ['index.html', 'css/styles.css']);
  assert.deepEqual(bajar, ['./', 'js/app.js']);
});

test('la portada siempre se baja, aunque no haya cambiado', () => {
  const f = { 'index.html': 'a', 'js/app.js': 'b', 'css/styles.css': 'c' };
  assert.ok(reparto(SHELL, f, f).bajar.includes('./'));
});

test('sin versión anterior se baja todo (primera instalación)', () => {
  const nuevas = { 'index.html': 'a', 'js/app.js': 'b', 'css/styles.css': 'c' };
  assert.deepEqual(reparto(SHELL, null, nuevas).copiar, []);
  assert.equal(reparto(SHELL, null, nuevas).bajar.length, SHELL.length);
});

test('sin firmas nuevas se baja todo: nunca se arriesga a servir algo viejo', () => {
  const viejas = { 'index.html': 'a', 'js/app.js': 'b', 'css/styles.css': 'c' };
  assert.deepEqual(reparto(SHELL, viejas, null).copiar, []);
});

test('un archivo nuevo, que la versión anterior no tenía, se baja', () => {
  const { copiar, bajar } = reparto(['js/nuevo.js'], { 'js/app.js': 'a' }, { 'js/nuevo.js': 'z' });
  assert.deepEqual(copiar, []);
  assert.deepEqual(bajar, ['js/nuevo.js']);
});

// ───── Contra los archivos de verdad ─────

test('sw-firmas.json existe y está al día con los archivos del SHELL', () => {
  const p = join(root, 'sw-firmas.json');
  assert.ok(existsSync(p), 'falta sw-firmas.json: córrelo con node herramientas/version.mjs');
  const guardadas = JSON.parse(readFileSync(p, 'utf8'));
  const shell = [...readFileSync(join(root, 'sw.js'), 'utf8')
    .match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
  const ahora = firmasDe(root, shell);
  const distintos = Object.keys(ahora).filter(f => ahora[f] !== guardadas[f]);
  assert.deepEqual(distintos, [], `firmas viejas; vuelve a correr node herramientas/version.mjs`);
  const faltan = shell.filter(f => f !== './' && !(f in guardadas));
  assert.deepEqual(faltan, [], 'hay archivos del SHELL sin firma');
});

test('una versión que solo toca un archivo copia casi todo', () => {
  const shell = [...readFileSync(join(root, 'sw.js'), 'utf8')
    .match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
  const viejas = JSON.parse(readFileSync(join(root, 'sw-firmas.json'), 'utf8'));
  const nuevas = { ...viejas, 'js/app.js': 'otra' };
  const { copiar, bajar } = reparto(shell, viejas, nuevas);
  assert.ok(copiar.length > shell.length - 5, `solo se copiarían ${copiar.length} de ${shell.length}`);
  assert.ok(bajar.includes('js/app.js'));
});
