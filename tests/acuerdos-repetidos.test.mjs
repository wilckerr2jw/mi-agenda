// Acuerdos repetidos y descartados (v10.19).
//
// Al pegar un acta dos veces, o cuando un punto viene arrastrado de la reunión anterior,
// el mismo acuerdo salía dos y tres veces en la lista, cada uno con su «Crear tarea».
// Y lo que no era un acuerdo (un encabezado, una nota suelta) no se podía quitar sin
// borrarlo de las notas.
//
// Los nombres de aquí están inventados.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const M = await import('../js/model.js');
const { data } = await import('../js/store.js');

const reunion = (notes, extra = {}) => ({ id: 'm1', date: '2026-12-05', notes, ...extra });
const limpiar = () => { data.meetings.length = 0; data.people.length = 0; data.tasks.length = 0; };
const titulos = m => M.parseAgreements(m).map(a => a.title);

// ───────────── Repetidos ─────────────

test('el mismo acuerdo escrito dos veces sale una sola vez', () => {
  limpiar();
  const m = reunion([
    '- Rafael revisará las tarjetas del grupo 2',
    '- Marina: hablar con la familia Donoso',
    '- Rafael revisará las tarjetas del grupo 2',
  ].join('\n'));
  assert.equal(M.parseAgreements(m).length, 2);
});

test('da igual cómo esté escrito: mayúsculas, tildes o espacios de más', () => {
  limpiar();
  const m = reunion([
    '- Rafael revisará las tarjetas del grupo 2',
    '-   RAFAEL  REVISARA LAS TARJETAS DEL GRUPO 2 ',
  ].join('\n'));
  assert.equal(M.parseAgreements(m).length, 1);
});

test('dos acuerdos parecidos pero distintos NO se juntan', () => {
  limpiar();
  const m = reunion([
    '- Rafael revisará las tarjetas del grupo 2',
    '- Rafael revisará las tarjetas del grupo 3',
  ].join('\n'));
  assert.equal(M.parseAgreements(m).length, 2);
});

test('al juntar dos repetidos no se pierden sus detalles', () => {
  limpiar();
  const m = reunion([
    'Acuerdos:',
    'Rafael revisará las tarjetas',
    '  - antes del día 15',
    'Rafael revisará las tarjetas',
    '  - empezando por el grupo 2',
  ].join('\n'));
  const [a] = M.parseAgreements(m);
  assert.equal(M.parseAgreements(m).length, 1);
  assert.deepEqual(a.details, ['antes del día 15', 'empezando por el grupo 2']);
});

// ───────────── Descartados ─────────────

test('un acuerdo descartado deja de salir, y los demás siguen', () => {
  limpiar();
  const texto = '- Rafael revisará las tarjetas del grupo 2\n- Marina: hablar con la familia Donoso';
  const antes = M.parseAgreements(reunion(texto));
  assert.equal(antes.length, 2);
  const m = reunion(texto, { acuerdosFuera: [antes[0].key] });
  assert.deepEqual(titulos(m), [antes[1].title]);
});

test('descartarlo NO toca las notas: el texto sigue entero', () => {
  limpiar();
  const texto = '- Rafael revisará las tarjetas del grupo 2\n- Marina: hablar con la familia Donoso';
  const antes = M.parseAgreements(reunion(texto));
  const m = reunion(texto, { acuerdosFuera: [antes[0].key] });
  assert.equal(m.notes, texto);
  assert.equal(M.parseAgreements(m, { todos: true }).length, 2, 'se tienen que poder devolver');
});

test('cuenta los que descartaste, no los repetidos', () => {
  limpiar();
  const texto = [
    '- Rafael revisará las tarjetas del grupo 2',
    '- Rafael revisará las tarjetas del grupo 2',
    '- Marina: hablar con la familia Donoso',
  ].join('\n');
  // El repetido se junta sin decir nada: es el mismo acuerdo, no hay nada que devolver
  assert.equal(M.acuerdosEscondidos(reunion(texto)), 0);
  const clave = M.parseAgreements(reunion(texto))[1].key;
  assert.equal(M.acuerdosEscondidos(reunion(texto, { acuerdosFuera: [clave] })), 1);
});

test('una clave de un texto que ya borraste no se anuncia', () => {
  limpiar();
  const m = reunion('- Marina: hablar con la familia Donoso', { acuerdosFuera: ['algo que ya no esta en las notas'] });
  assert.equal(M.acuerdosEscondidos(m), 0);
  assert.equal(M.parseAgreements(m).length, 1);
});

test('sin nada escondido, no se anuncia nada', () => {
  limpiar();
  assert.equal(M.acuerdosEscondidos(reunion('- Marina: hablar con la familia Donoso')), 0);
});

test('una reunión sin la lista de descartados se porta como siempre', () => {
  limpiar();
  assert.deepEqual(M.acuerdosFuera({}), []);
  assert.deepEqual(M.acuerdosFuera({ acuerdosFuera: 'roto' }), [], 'un dato dañado no debe tumbar nada');
  assert.equal(M.parseAgreements(reunion('- Marina: hablar con la familia Donoso')).length, 1);
});

// ───────────── Que la tarea siga pegada a su acuerdo ─────────────

test('el acuerdo que ya tiene tarea la conserva al quitar el repetido', () => {
  limpiar();
  const texto = '- Rafael revisará las tarjetas del grupo 2\n- Rafael revisará las tarjetas del grupo 2';
  const clave = M.parseAgreements(reunion(texto))[0].key;
  data.tasks.push({ id: 't1', title: 'Revisar tarjetas', meetingId: 'm1', fromAgreement: clave, status: 'pendiente' });
  try {
    const r = M.parseAgreements(reunion(texto));
    assert.equal(r.length, 1);
    assert.equal(r[0].task?.id, 't1');
  } finally { limpiar(); }
});

// ───────────── El título de un punto no es una persona ─────────────
// Salían ofrecidos como gente nueva («Agregar a Personas: Evaluación de Nombramientos»),
// y bastaba un toque sin querer para llenar Personas de basura.

const sujeto = texto => M.parseAgreements(reunion(`- ${texto}`))[0]?.subjectName || '';

test('un título en mayúsculas no se toma por un nombre', () => {
  limpiar();
  ['Evaluación de Nombramientos de candidatos',
    'Conductor de la Atalaya a partir de enero',
    'Cambio de Horarios de las Reuniones',
    'Distribución de Territorios del grupo 2',
    'Resolución de Horarios para la congregación',
  ].forEach(t => assert.equal(sujeto(t), '', `se leyó como persona: «${t}»`));
});

test('ni cuando lleva dos puntos delante', () => {
  limpiar();
  assert.equal(sujeto('Evaluación de Nombramientos: de candidatos SM y ancianos'), '');
  assert.equal(sujeto('Seguimiento: visitar a los que faltaron'), '');
});

test('pero un nombre de verdad se sigue reconociendo', () => {
  limpiar();
  assert.equal(sujeto('Rafael Quintero necesita ayuda con el territorio'), 'Rafael Quintero');
  assert.equal(sujeto('Marina Donoso: está pasando por una situación difícil'), 'Marina Donoso');
});

test('con un infinitivo detrás, el nombre es quien lo hace (como siempre)', () => {
  limpiar();
  const [a] = M.parseAgreements(reunion('- Marina Donoso: hablar con la familia Quintero'));
  assert.equal(a.subjectName, '', 'no es a quien se atiende');
  assert.deepEqual(a.responsibles, ['Marina Donoso']);
});

test('no se ofrecen responsables con el nombre vacío', () => {
  limpiar();
  const todos = M.parseAgreements(reunion([
    '- Cambio de horarios de Reuniones: preguntar a la congregación el nuevo cambio',
    '- Marina: hablar con la familia Donoso',
  ].join('\n')));
  todos.forEach(a => (a.responsibles || []).forEach(r => assert.ok(String(r).trim(), `responsable vacío en «${a.title}»`)));
});

test('un cargo con dos puntos tampoco es una persona', () => {
  limpiar();
  assert.equal(sujeto('Conductor de la Atalaya: Rafael a partir de enero'), '');
  assert.equal(sujeto('Secretario: revisar el archivo de la congregación'), '');
  assert.equal(sujeto('Superintendente de servicio: preparar la reunión'), '');
});
