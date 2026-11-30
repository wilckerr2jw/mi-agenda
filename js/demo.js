// Modo demostración: la app trabaja con una congregación inventada, para probar cada módulo
// sin tocar tus datos de verdad.
//
// Cómo se mantiene aparte (esto es lo importante):
//   · El interruptor vive en localStorage («miagenda.demo»), y store.js lo lee AL CARGAR.
//     Con él encendido, `isCloud` nace en falso: la app entera trabaja como en modo local,
//     así que nada —ni guardar, ni compartir, ni listar cuentas— llega a Firestore. No hay
//     que acordarse de bloquear cada llamada, porque no se abre la conexión siquiera.
//   · Los datos de prueba van a su propia llave («miagenda.datos.demo»). Los tuyos se quedan
//     intactos en la suya; al apagar el modo demo vuelven como estaban.
//   · Encender y apagar recargan la página a propósito: así no queda ni un dato del otro lado
//     en memoria.
//
// La semilla (`sembrar`) es una función pura: recibe la fecha de hoy y devuelve las colecciones.
// Así se puede probar sin navegador, y se ve de un vistazo qué módulo queda cubierto y cuál no.

import * as store from './store.js';

export const LLAVE = 'miagenda.demo';
export const LLAVE_DATOS = 'miagenda.datos.demo';

export const encendido = () => store.enDemo;

// ───────────────────────── La congregación inventada ─────────────────────────
// Nombres y datos todos inventados. Nunca pongas aquí gente de tu congregación:
// esto viaja en el código, que es público.

const CONGRE = { name: 'Congregación Demostración', number: '00000', circuit: 'Circuito de prueba', midweek: 'Martes 7:00 p. m.', weekend: 'Domingo 9:30 a. m.', address: 'Salón del Reino, calle de ejemplo' };

const PERSONAS = [
  { n: 'Wilmer Araujo', priv: ['anciano'], g: 0, tel: '0412-0000001', rol: 'Superintendente de servicio' },
  { n: 'Dalia Araujo', priv: ['precursor regular'], g: 0, tel: '0412-0000002' },
  { n: 'Sergio Peña', priv: ['siervo ministerial'], g: 0, tel: '0414-0000003' },
  { n: 'Noemí Peña', priv: ['publicador'], g: 0 },
  { n: 'Gustavo Linares', priv: ['anciano'], g: 1, tel: '0424-0000004', rol: 'Secretario' },
  { n: 'Betania Linares', priv: ['precursor auxiliar'], g: 1 },
  { n: 'Iván Quiroz', priv: ['publicador'], g: 1, tel: '0416-0000005' },
  { n: 'Marlene Quiroz', priv: ['publicador'], g: 1 },
  { n: 'Óscar Benítez', priv: ['siervo ministerial'], g: 2, tel: '0412-0000006' },
  { n: 'Rebeca Salas', priv: ['publicador'], g: 2 },
  { n: 'Tomás Rangel', priv: ['publicador'], g: 2 },
];

const GRUPOS = ['Grupo 1 · Centro', 'Grupo 2 · La Colina', 'Grupo 3 · El Mirador'];

const DEPTOS = [
  { id: 'd-comite', name: 'Comité de Servicio', sk: 'comite', order: 0, ic: 'shield' },
  { id: 'd-serv', name: 'Superintendente de servicio', order: 1, ic: 'globe', head: 0 },
  { id: 'd-terr', name: 'Territorios', parentId: 'd-serv', order: 1, ic: 'map', head: 2 },
  { id: 'd-lit', name: 'Literatura', order: 2, ic: 'book', head: 8 },
  { id: 'd-cuentas', name: 'Cuentas', order: 3, ic: 'abacus', head: 4 },
  { id: 'd-salon', name: 'Mantenimiento del Salón', order: 4, ic: 'hammer', head: 2 },
  { id: 'd-grupos', name: 'Grupos para el servicio del campo', sk: 'grupos', order: 5, ic: 'users' },
];

// Cada tarea: [título, tipo, a cuántos días vence (negativo = ya venció), estado, persona, extras]
const TAREAS = [
  ['Llevar la revista a la familia Rangel', 'visita', -6, 'pendiente', 10, { priority: 'alta' }],
  ['Llamar a los que faltaron a la reunión', 'llamada', -1, 'seguimiento', null, { log: [{ d: 'ayer', t: 'Hablé con dos; falta el resto.' }] }],
  ['Estudio con Rebeca', 'estudio', 0, 'pendiente', 9, {}],
  ['Preparar la parte de Nuestra vida cristiana', 'capacitacion', 2, 'pendiente', null, {}],
  ['Revisar las tarjetas S-21 del grupo', 'otro', 5, 'pendiente', null, { deptId: 'd-serv' }],
  ['Entregar el informe de la congregación', 'otro', 9, 'pendiente', null, { repeat: 'mensual', deptId: 'd-cuentas' }],
  ['Acompañar a Tomás en el servicio', 'visita', 12, 'pendiente', 10, { priority: 'baja' }],
  ['Pedir presupuesto para la pintura del Salón', 'otro', -14, 'hecha', null, { deptId: 'd-salon' }],
];

const NOTAS = [
  { t: 'Ideas para la visita del superintendente', b: 'Revisar el territorio pendiente.\nPreguntar por los estudios del grupo 3.' },
  { t: 'Puntos del discurso', b: 'Introducción con la pregunta del párrafo 4.' },
  { t: 'Compras del Salón', b: 'Bombillos, detergente, bolsas.' },
];

const PARTES_SEMANA = ['presi', 'ora1', 'tesoros', 'perlas', 'lectura', 'maestros', 'vida1', 'estudio', 'lector', 'ora2'];

// ───────────────────────── La semilla ─────────────────────────

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Devuelve las colecciones de la congregación inventada, con las fechas colocadas
 * alrededor de `hoy` para que siempre haya algo vencido, algo de hoy y algo por venir.
 * Función pura: no toca el almacenamiento ni la pantalla.
 */
export function sembrar(hoy) {
  const base = new Date(`${hoy}T12:00:00`);
  const mas = n => { const d = new Date(base); d.setDate(d.getDate() + n); return iso(d); };
  const mes = n => { const d = new Date(base.getFullYear(), base.getMonth() + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

  const groups = GRUPOS.map((name, i) => ({ id: `g-${i}`, name }));
  const people = PERSONAS.map((p, i) => ({
    id: `p-${i}`, name: p.n, privileges: p.priv, groupIds: [`g-${p.g}`],
    ...(p.tel ? { phone: p.tel } : {}), ...(p.rol ? { role: p.rol } : {}),
    lastContact: mas(-(3 + i * 2)),
  }));
  // Un par de estudios bíblicos en marcha, para que «Seguimiento» tenga qué enseñar
  people[9].study = { active: true, pub: 'lff', lesson: '7', every: 7 };
  people[10].study = { active: true, pub: 'lff', lesson: '3', every: 7 };

  const depts = DEPTOS.map(d => {
    const { head, ...resto } = d;
    return { ...resto, headIds: head == null ? [] : [`p-${head}`] };
  });

  const tasks = TAREAS.map(([title, kind, dias, status, quien, extra], i) => ({
    id: `t-${i}`, title, kind, due: mas(dias), status,
    personId: quien == null ? '' : `p-${quien}`,
    companionId: '', responsibles: [], responsibleIds: [], mine: true, notes: '',
    priority: 'normal', log: [], ...extra,
    ...(extra.log ? { log: extra.log.map(l => ({ ...l, d: mas(-1) })) } : {}),
    ...(status === 'hecha' ? { doneAt: mas(dias) } : {}),
  }));

  const events = [
    { id: 'e-sem', title: 'Reunión de entre semana', cat: 'reunion', date: mas(-((base.getDay() + 5) % 7)), time: '19:00', endTime: '20:45', repeat: 'weekly' },
    { id: 'e-fin', title: 'Reunión del fin de semana', cat: 'reunion', date: mas((7 - base.getDay()) % 7), time: '09:30', endTime: '11:15', repeat: 'weekly' },
    { id: 'e-serv', title: 'Servicio del campo con el grupo', cat: 'servicio', date: mas(1), time: '09:00', endTime: '11:30', repeat: 'weekly' },
    { id: 'e-texto', title: 'Texto diario', cat: 'personal', date: mas(-30), time: '07:00', repeat: 'daily', routine: true },
    { id: 'e-lect', title: 'Lectura de la Biblia', cat: 'personal', date: mas(-30), time: '21:00', repeat: 'daily', routine: true },
    { id: 'e-fam', title: 'Adoración en familia', cat: 'personal', date: mas(2), time: '19:00', endTime: '20:00', repeat: 'weekly' },
  ];

  const meetings = [{
    id: 'm-1', title: 'Reunión de ancianos', date: mas(-4), time: '19:30', place: 'Salón del Reino',
    attendees: ['p-0', 'p-4'],
    agenda: [
      { id: 'a-1', t: 'Revisión del territorio', kind: 'informar', by: 'Sergio Peña', min: 10, ref: '' },
      { id: 'a-2', t: 'Programa de limpieza del trimestre', kind: 'decidir', by: 'Óscar Benítez', min: 15, ref: '' },
      { id: 'a-3', t: 'Visita del superintendente de circuito', kind: 'informar', by: '', min: 10, ref: '' },
    ],
    notes: '- Sergio Peña reparte el territorio nuevo antes del 15.\n- Óscar Benítez pide el presupuesto de la pintura.',
  }];

  // Tres meses de informe, para que las gráficas y «Tu año de servicio» tengan forma
  const entries = [];
  [0, 1, 2].forEach(m => {
    const ym = mes(-m);
    // Días escogidos para que NO caigan todos en el mismo día de la semana: si no,
    // la gráfica «Por día de la semana» enseña una sola barra y no sirve de ejemplo.
    [2, 6, 11, 19, 24].forEach((dia, j) => {
      entries.push({
        id: `r-${m}-${j}`, date: `${ym}-${String(dia).padStart(2, '0')}`,
        minutes: [90, 120, 75, 150, 60][j], category: ['campo', 'informal', 'publica', 'campo', 'telefonica'][j],
        studyNames: j % 2 ? ['Rebeca Salas'] : ['Rebeca Salas', 'Tomás Rangel'],
      });
    });
  });

  const notes = NOTAS.map((n, i) => ({ id: `n-${i}`, title: n.t, body: n.b, date: mas(-(2 + i * 3)) }));

  // Congregación: limpieza, asistencia y el programa de las reuniones
  const limpieza = [0, 1, 2, 3].map(i => ({
    id: `lp-${i}`, date: mas(i * 7 - 7), tipo: i % 2 ? 'ligera' : 'semanal', groupId: `g-${i % 3}`, notes: '',
  }));
  const asistencia = [];
  [0, 1, 2, 3].forEach(i => {
    asistencia.push({ id: `as-s-${i}`, date: mas(-7 * (i + 1)), kind: 'semana', presencial: 48 + i, online: 6 });
    asistencia.push({ id: `as-f-${i}`, date: mas(-7 * (i + 1) + 2), kind: 'finde', presencial: 61 + i, online: 9 });
  });
  const programa = [0, 1].map(i => ({
    id: `pr-${i}`, date: mas(7 * i), kind: 'semana', lectura: '',
    parts: PARTES_SEMANA.map((k, j) => ({ k, by: `p-${(j + i) % people.length}` })),
  }));

  const profile = [{
    id: 'me', myName: 'Wilmer Araujo', congre: CONGRE,
    goalEnabled: true, goalMonthly: 20, profileType: 'anciano',
  }];

  return { people, groups, depts, tasks, events, meetings, entries, notes, limpieza, asistencia, programa, profile,
    weeks: [], mecas: [], visitas: [], tablero: [] };
}

// ───────────────────────── Encender y apagar ─────────────────────────

const hoy = () => iso(new Date());

/** Llena la llave de los datos de prueba (sin tocar los tuyos). */
export function rellenar() {
  try { localStorage.setItem(LLAVE_DATOS, JSON.stringify(sembrar(hoy()))); return true; }
  catch { return false; }
}

/** Enciende el modo demo y recarga. Si aún no hay datos de prueba, los siembra. */
export function encender() {
  try {
    if (!localStorage.getItem(LLAVE_DATOS)) rellenar();
    localStorage.setItem(LLAVE, '1');
  } catch { return false; }
  location.reload();
  return true;
}

/** Apaga el modo demo y recarga: tus datos vuelven como estaban. */
export function apagar() {
  try { localStorage.removeItem(LLAVE); } catch { /* sin almacenamiento */ }
  location.reload();
}

/** Deja la congregación de prueba como recién sembrada (solo dentro del modo demo). */
export function reiniciar() {
  if (!encendido()) return false;
  rellenar();
  location.reload();
  return true;
}

/** Borra los datos de prueba del teléfono. No toca los tuyos. */
export function borrar() {
  try { localStorage.removeItem(LLAVE_DATOS); localStorage.removeItem(LLAVE); } catch { /* sin almacenamiento */ }
}
