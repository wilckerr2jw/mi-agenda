// Modo demostración (v10.14): que la congregación inventada cubra cada módulo,
// que las fechas caigan donde deben y que no se cuele ningún dato real.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const D = await import('../js/demo.js');
const { COLS } = await import('../js/store.js');

const HOY = '2026-11-30';
const sem = D.sembrar(HOY);

test('siembra todas las colecciones que la app conoce, y ninguna de más', () => {
  const faltan = COLS.filter(c => !(c in sem));
  assert.deepEqual(faltan, [], `sin sembrar: ${faltan}`);
  const sobran = Object.keys(sem).filter(k => !COLS.includes(k));
  assert.deepEqual(sobran, [], `colecciones que no existen: ${sobran}`);
});

test('cada módulo tiene con qué enseñarse', () => {
  const vacias = ['people', 'groups', 'depts', 'tasks', 'events', 'meetings', 'entries', 'notes',
    'limpieza', 'asistencia', 'programa', 'profile'].filter(c => !sem[c].length);
  assert.deepEqual(vacias, [], `se verían vacíos: ${vacias}`);
});

test('todo lo sembrado lleva id, y no se repite ninguno', () => {
  Object.entries(sem).forEach(([col, lista]) => {
    lista.forEach((x, i) => assert.ok(x.id, `${col}[${i}] sin id`));
    const ids = lista.map(x => x.id);
    assert.equal(new Set(ids).size, ids.length, `ids repetidos en ${col}`);
  });
});

// ───── Las fechas, colocadas alrededor de hoy ─────

test('siempre hay una tarea vencida, una de hoy y una por venir', () => {
  const act = sem.tasks.filter(t => t.status !== 'hecha');
  assert.ok(act.some(t => t.due < HOY), 'ninguna vencida');
  assert.ok(act.some(t => t.due === HOY), 'ninguna para hoy');
  assert.ok(act.some(t => t.due > HOY), 'ninguna por venir');
});

test('las reuniones de la semana caen en su día, no en cualquiera', () => {
  const dia = iso => new Date(`${iso}T12:00:00`).getDay();
  const sem_ = sem.events.find(e => e.id === 'e-sem');
  const fin = sem.events.find(e => e.id === 'e-fin');
  assert.equal(dia(sem_.date), 2, 'la de entre semana debería caer en martes');
  assert.equal(dia(fin.date), 0, 'la del fin de semana debería caer en domingo');
  assert.ok(fin.date >= HOY, 'la del fin de semana no debería quedar en el pasado');
});

test('el informe trae tres meses, con su categoría', () => {
  const meses = new Set(sem.entries.map(e => e.date.slice(0, 7)));
  assert.equal(meses.size, 3);
  assert.ok(sem.entries.every(e => e.minutes > 0 && e.category), 'algún registro sin minutos o sin categoría');
});

test('el servicio no cae siempre en el mismo día de la semana', () => {
  // Si cayera, la gráfica «Por día de la semana» enseñaría una sola barra
  const dias = new Set(sem.entries.map(e => new Date(`${e.date}T12:00:00`).getDay()));
  assert.ok(dias.size >= 4, `solo ${dias.size} días distintos de la semana`);
});

test('hay más de una categoría de servicio, para que «Por tipo» tenga tramos', () => {
  assert.ok(new Set(sem.entries.map(e => e.category)).size >= 3);
});

test('la semilla se mueve con la fecha: dos días distintos no dan lo mismo', () => {
  const otra = D.sembrar('2027-03-15');
  assert.notEqual(otra.tasks[0].due, sem.tasks[0].due);
  assert.equal(otra.tasks.length, sem.tasks.length);
});

// ───── Que sea de verdad inventada ─────

test('la congregación está marcada como de prueba', () => {
  const c = sem.profile[0].congre;
  assert.match(c.name, /demostraci/i);
  assert.equal(c.number, '00000');
});

test('nadie queda sin grupo ni con un grupo que no existe', () => {
  const ids = new Set(sem.groups.map(g => g.id));
  sem.people.forEach(p => {
    assert.equal(p.groupIds.length, 1, `${p.name} sin grupo`);
    assert.ok(ids.has(p.groupIds[0]), `${p.name} en un grupo que no existe`);
  });
});

test('los departamentos apuntan a personas y a padres que existen', () => {
  const personas = new Set(sem.people.map(p => p.id));
  const deptos = new Set(sem.depts.map(d => d.id));
  sem.depts.forEach(d => {
    (d.headIds || []).forEach(h => assert.ok(personas.has(h), `${d.name}: encargado inexistente ${h}`));
    if (d.parentId) assert.ok(deptos.has(d.parentId), `${d.name}: padre inexistente ${d.parentId}`);
  });
});

test('las tareas apuntan a personas y departamentos que existen', () => {
  const personas = new Set(sem.people.map(p => p.id));
  const deptos = new Set(sem.depts.map(d => d.id));
  sem.tasks.forEach(t => {
    if (t.personId) assert.ok(personas.has(t.personId), `${t.title}: persona inexistente`);
    if (t.deptId) assert.ok(deptos.has(t.deptId), `${t.title}: departamento inexistente`);
  });
});

test('el programa y la limpieza apuntan a gente y grupos que existen', () => {
  const personas = new Set(sem.people.map(p => p.id));
  const grupos = new Set(sem.groups.map(g => g.id));
  sem.programa.forEach(p => p.parts.forEach(x => assert.ok(personas.has(x.by), `programa: ${x.by} no existe`)));
  sem.limpieza.forEach(l => assert.ok(grupos.has(l.groupId), `limpieza: ${l.groupId} no existe`));
});

test('las llaves del modo demo no son las de los datos de verdad', () => {
  assert.notEqual(D.LLAVE_DATOS, 'miagenda.datos.v1');
  assert.match(D.LLAVE_DATOS, /demo/);
});
