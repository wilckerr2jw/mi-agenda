// Módulo Manual (v10.15): leer el índice de «Pastoreen el rebaño de Dios» y sugerir referencias.
//
// Los ejemplos de aquí están INVENTADOS a propósito: imitan la forma del índice del libro
// (entradas, subentradas, rangos, apéndices, líneas partidas) pero no son su contenido.
// El manual es confidencial y no entra en el repositorio.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const I = await import('../modulos/manual/indice.js');
const G = await import('../modulos/manual/sugerir.js');

// ───────────────────────── Leer el índice ─────────────────────────

test('entrada sencilla: tema y referencia', () => {
  const [e] = I.leerIndice(['Molinos de viento 7:12']);
  assert.equal(e.t, 'Molinos de viento');
  assert.deepEqual(e.refs, [{ c: '7', p: ['12'] }]);
});

test('rangos, listas y varios capítulos', () => {
  const [e] = I.leerIndice(['Cetrería 7:6-9, 38, 48; 8:7, 8']);
  assert.deepEqual(e.refs, [{ c: '7', p: ['6-9', '38', '48'] }, { c: '8', p: ['7', '8'] }]);
  assert.equal(I.textoRef(e.refs), 'sfg 7:6-9, 38, 48; 8:7, 8');
});

test('párrafo con subpunto, y capítulo sin párrafo', () => {
  assert.deepEqual(I.leerIndice(['Alforjas 17:6.2'])[0].refs, [{ c: '17', p: ['6.2'] }]);
  assert.deepEqual(I.leerIndice(['Hidalguía 12'])[0].refs, [{ c: '12', p: [] }]);
});

test('los apéndices son A, B y C', () => {
  assert.deepEqual(I.leerIndice(['Yelmos A:11'])[0].refs, [{ c: 'A', p: ['11'] }]);
  assert.deepEqual(I.leerIndice(['Lanzas C'])[0].refs, [{ c: 'C', p: [] }]);
});

test('la subentrada hereda el tema que la engloba', () => {
  const e = I.leerIndice(['Caballerías 3:4', 'escuderos 3:9', 'Posadas 5:1']);
  assert.equal(e[1].padre, 'Caballerías');
  assert.equal(I.textoDe(e[1]), 'Caballerías escuderos');
  assert.equal(e[2].padre, '', 'una entrada principal no debería heredar padre');
});

test('lo que manda es la primera letra, no la comilla', () => {
  const e = I.leerIndice(['Ventas 2:1', '“no vender” 3:5', '“Vendido” 4:2']);
  assert.equal(e[1].padre, 'Ventas', '«“no vender”» es subentrada');
  assert.equal(e[2].padre, '', '«“Vendido”» es principal');
});

test('junta las líneas que el PDF partió, con guion y sin él', () => {
  const e = I.leerIndice(['quienes no se asocian desde hace mu-', 'chos años 6:16, 17']);
  assert.equal(e[0].t, 'quienes no se asocian desde hace muchos años');
  const f = I.leerIndice(['Un título muy largo que no cabe', '9:3, 4']);
  assert.equal(f[0].t, 'Un título muy largo que no cabe');
  assert.deepEqual(f[0].refs, [{ c: '9', p: ['3', '4'] }]);
});

test('junta cuando la línea se corta en una coma', () => {
  const e = I.leerIndice(['Escudos 5:24,', '25, 26']);
  assert.deepEqual(e[0].refs, [{ c: '5', p: ['24', '25', '26'] }]);
});

test('las remisiones «(vea …)» no son temas', () => {
  const e = I.leerIndice(['Yelmos 2:1', '(vea “Cascos”)', 'Cascos 2:2']);
  assert.deepEqual(e.map(x => x.t), ['Yelmos', 'Cascos']);
});

test('los encabezados de página y las letras divisorias se tiran', () => {
  ['Índice alfabético', 'A', 'Ñ', '  ', '142'].forEach(l => assert.ok(I.esAdorno(l), `debería ser adorno: «${l}»`));
  assert.ok(!I.esAdorno('Alforjas 17:6.2'));
});

test('los títulos que solo agrupan se guardan si alguien cuelga de ellos', () => {
  const e = I.leerIndice(['Caballerías', 'escuderos 3:9']);
  assert.equal(e.length, 2);
  assert.deepEqual(e[0].refs, []);
  // pero un título suelto sin hijos ni referencia no sirve de nada
  assert.deepEqual(I.leerIndice(['Caballerías', 'Posadas 5:1']).map(x => x.t), ['Posadas']);
});

// ───────────────────────── Los capítulos ─────────────────────────

test('lee los títulos de los capítulos, aunque se partan en dos líneas', () => {
  const c = I.leerCapitulos([
    'CAPÍTULO 4. LAS POSADAS',
    'Índice',
    'CAPÍTULO 5. NOMBRAMIENTOS Y BAJAS DE ESCUDEROS Y',
    'MOZOS DE CUADRA',
    'Índice',
  ]);
  assert.equal(c.length, 2);
  assert.equal(c[0].t, 'Las posadas');
  assert.equal(c[1].t, 'Nombramientos y bajas de escuderos y mozos de cuadra');
  assert.deepEqual(c[1].refs, [{ c: '5', p: [] }]);
});

test('acepta la errata «CÁPITULO» que trae el libro en un capítulo', () => {
  assert.equal(I.leerCapitulos(['CÁPITULO 7. CÓMO DESFACER ENTUERTOS'])[0].refs[0].c, '7');
});

test('no confunde los mini-índices de cada capítulo con capítulos', () => {
  const c = I.leerCapitulos(['Qué tratar 3, 4', 'Molinos de viento Capítulo 8', 'Cuándo tenerlas 2']);
  assert.deepEqual(c, []);
});

test('el índice alfabético se recorta: los mini-índices quedan fuera', () => {
  const lineas = [
    'CAPÍTULO 1. LOS MOLINOS', 'Índice', 'Cuándo tenerlas 2', 'Qué tratar 3, 4',
    'Índice alfabético',          // ← la mención suelta del sumario del principio
    'CAPÍTULO 2. LAS POSADAS', 'Índice', 'Dónde dormir 5',
    'Índice alfabético', 'Alforjas 3:1',
    'Índice alfabético', 'Yelmos 4:2',
  ];
  const t = I.leerIndice(I.trozoIndice(lineas));
  assert.deepEqual(t.map(x => x.t), ['Alforjas', 'Yelmos'], 'se coló algo de los mini-índices');
});

// ───────────────────────── Sugerir ─────────────────────────

const IDX = I.leerManual([
  'CAPÍTULO 4. LAS POSADAS',
  'CAPÍTULO 8. CÓMO DESFACER UN ENTUERTO',
  'Índice alfabético', 'Molinos de viento 7:12',
  'Índice alfabético',
  'Alforjas 3:1',
  'Posadas 4:5, 9',
  'bodas 4:29, 30',
  'Cuentas', 'supervisión 1:14', 'gastos del castillo 13:5',
  'Limpieza de las cuadras 13:8, 9',
]);

const refs = t => G.sugerir(t, IDX).map(x => I.textoRef(x.e.refs));

test('da con el tema aunque escribas alrededor', () => {
  assert.equal(refs('Programa de limpieza de las cuadras')[0], 'sfg 13:8, 9');
  assert.equal(refs('Hay que revisar los molinos de viento otra vez')[0], 'sfg 7:12');
});

test('el singular encuentra el plural, y al revés', () => {
  assert.ok(refs('boda').includes('sfg 4:29, 30'), 'boda → bodas');
  assert.ok(refs('alforja').includes('sfg 3:1'), 'alforja → alforjas');
  assert.ok(refs('alforjas').includes('sfg 3:1'), 'alforjas → Alforjas');
});

test('si el punto cubre el tema que engloba, salen sus subentradas', () => {
  assert.ok(refs('Cuentas del castillo').length, 'debería sugerir algo de «Cuentas»');
});

test('los capítulos también se sugieren', () => {
  assert.ok(refs('Cómo desfacer un entuerto').includes('sfg 8'));
});

test('cuando no hay nada que ver, no inventa', () => {
  assert.deepEqual(refs('Comprar un aire acondicionado nuevo'), []);
  assert.deepEqual(refs(''), []);
  assert.deepEqual(G.sugerir('molinos', []), [], 'sin índice no hay sugerencias');
});

test('no repite dos veces la misma referencia', () => {
  const r = refs('posadas');
  assert.equal(new Set(r).size, r.length);
});

test('las palabras de relleno no arrastran sugerencias', () => {
  // «punto», «tratar», «asunto» salen en casi toda agenda: solas no deberían valer
  assert.deepEqual(G.palabras('Punto para tratar este asunto'), []);
});

test('la raíz quita los plurales corrientes y respeta las palabras cortas', () => {
  assert.equal(G.raiz('bodas'), 'boda');
  assert.equal(G.raiz('reuniones'), 'reunion');
  assert.equal(G.raiz('nombramientos'), 'nombramiento');
  assert.equal(G.raiz('precursor'), 'precursor');
  assert.equal(G.raiz('mes'), 'mes', 'una palabra corta no se toca');
});

// ───────────────────────── El apéndice de la sucursal (plano) ─────────────────────────

test('el apéndice no tiene capítulos: sus referencias son párrafos sueltos', () => {
  const e = I.leerManual([
    'Apéndice a Pastoreen el rebaño de Dios',
    'Índice',
    'Introducción 1',
    'Cetrería y halcones 2-8',
    'Torneos 10, 11',
    'Uso de yelmos de terceros para gestionar las actividades',
    'y los pertrechos de la hueste 6-8',
    'INTRODUCCIÓN',
    'Esto ya es el cuerpo y no debería leerse 99',
  ], 'sfga');
  assert.deepEqual(e.map(x => x.t), ['Introducción', 'Cetrería y halcones', 'Torneos',
    'Uso de yelmos de terceros para gestionar las actividades y los pertrechos de la hueste']);
  assert.deepEqual(e[1].refs, [{ c: '', p: ['2-8'] }]);
  assert.deepEqual(e[2].refs, [{ c: '', p: ['10', '11'] }]);
  assert.equal(I.textoRef(e[2].refs, 'sfga'), 'sfga 10, 11');
});

test('el apéndice no se lee con las reglas del libro grande', () => {
  // Si se leyera como «capítulo:párrafo», «Torneos 10, 11» daría el capítulo 10, que no existe
  const e = I.leerManual(['Índice', 'Torneos 10, 11', 'INTRODUCCIÓN'], 'sfga');
  assert.equal(e[0].refs[0].c, '');
});
