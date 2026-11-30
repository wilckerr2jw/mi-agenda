// El otro manual (v10.18). «Organizados para hacer la voluntad de Jehová» viene armado de
// otra forma que «Pastoreen», y su PDF además trae las letras acentuadas rotas.
//
// Los ejemplos están INVENTADOS: imitan la FORMA del libro, no su contenido.
import './setup.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const I = await import('../modulos/manual/indice.js');
const L = await import('../modulos/manual/leer-pdf.js');

// ───────────── El PDF trae los acentos sueltos ─────────────
// Dibuja la vocal y encima, como un glifo aparte, el acento. Sin recomponer, ni el índice
// se encuentra ni las búsquedas aciertan: no habría una sola palabra con tilde.

test('pega cada acento a su vocal', () => {
  assert.equal(L.recomponer('Jehova´'), 'Jehová');
  assert.equal(L.recomponer('informacio´n'), 'información');
  assert.equal(L.recomponer('pequen˜as'), 'pequeñas');
  assert.equal(L.recomponer('Mu¨ller'), 'Müller');
});

test('repone la i sin punto, que es la que va debajo del acento', () => {
  assert.equal(L.recomponer('mayorı´a'), 'mayoría');
  assert.equal(L.recomponer('polı´ticas'), 'políticas');
  assert.equal(L.recomponer('dı˙a'), 'dia');      // la i con su punto aparte
});

test('lo que ya venía bien no se toca', () => {
  assert.equal(L.recomponer('Pastoreen el rebaño de Dios'), 'Pastoreen el rebaño de Dios');
  assert.equal(L.recomponer('cap. 13, párrs. 8, 9'), 'cap. 13, párrs. 8, 9');
});

test('el acento puede venir con un espacio colado en medio', () => {
  assert.equal(L.recomponer('Do´ nde'), 'Dó nde');   // el espacio sobra, pero el acento ya pega
  assert.equal(L.recomponer('bautice´ :'), 'bauticé :');
});

// ───────────── Su índice lleva dos puntos ─────────────

test('el tema y la referencia van separados por dos puntos', () => {
  const [e] = I.leerIndice(['Cetrería: 14:21-28, 34-37']);
  assert.equal(e.t, 'Cetrería');
  assert.deepEqual(e.refs, [{ c: '14', p: ['21-28', '34-37'] }]);
});

test('y sigue entendiendo el otro libro, que no los lleva', () => {
  const [e] = I.leerIndice(['Cetrería 14:21-28']);
  assert.equal(e.t, 'Cetrería');
  assert.deepEqual(e.refs, [{ c: '14', p: ['21-28'] }]);
});

test('las referencias a páginas no son capítulos: se quitan', () => {
  const [e] = I.leerIndice(['Escuderos que quieren armarse: 8:18; págs. 208-212']);
  assert.deepEqual(e.refs, [{ c: '8', p: ['18'] }]);
  assert.equal(e.t, 'Escuderos que quieren armarse');
});

test('reconoce el índice se llame como se llame', () => {
  ['Índice alfabético', 'Índice por temas 213', 'INDICE POR TEMAS 215', 'POR TEMAS']
    .forEach(l => assert.ok(I.esAdorno(l), `debería ser cabecera: «${l}»`));
  assert.ok(!I.esAdorno('Índice'), 'el «Índice» suelto de cada capítulo no es la cabecera');
});

test('«(Vea también …)» tampoco es un tema', () => {
  const e = I.leerIndice(['Posadas: 7:22', '(Vea también “Mesones”; “Ventas”)', 'Mesones: 7:23']);
  assert.deepEqual(e.map(x => x.t), ['Posadas', 'Mesones']);
});

// ───────────── Sus capítulos llevan el título debajo ─────────────

test('«CAPÍTULO 1» a secas, con el título en los renglones de abajo', () => {
  const c = I.leerCapitulos([
    'CAPITULO 1',
    'Organizados para armar',
    'la mesnada',
    'POR todo el reino hay mesnadas de muchas clases, y cada una',
  ], 'od');
  assert.equal(c.length, 1);
  assert.equal(c[0].t, 'Organizados para armar la mesnada');
  assert.deepEqual(c[0].refs, [{ c: '1', p: [] }]);
});

test('el título se para donde empieza el cuerpo, no se lo traga', () => {
  const c = I.leerCapitulos(['CAPITULO 4', 'Las posadas', 'EL HIDALGO llegó de noche, cansado y con hambre, y pidió'], 'od');
  assert.equal(c[0].t, 'Las posadas');
});

test('y el otro libro, con el título en la misma línea, sigue igual', () => {
  const c = I.leerCapitulos(['CAPÍTULO 4. LAS POSADAS'], 'sfg');
  assert.equal(c[0].t, 'Las posadas');
});

// ───────────── El recorte del índice, con capítulos de las dos formas ─────────────

test('el índice se recorta igual aunque los capítulos sean «CAPÍTULO 1» a secas', () => {
  const lineas = [
    'Índice por temas 213',          // ← la mención del sumario del principio
    'CAPITULO 1', 'Las posadas', 'Dónde dormir: 5',
    'CAPITULO 2', 'Los mesones', 'Qué comer: 7',
    'POR TEMAS', 'Alforjas: 3:1',
    'INDICE POR TEMAS 215', 'Yelmos: 4:2',
  ];
  const t = I.leerIndice(I.trozoIndice(lineas));
  assert.deepEqual(t.map(x => x.t), ['Alforjas', 'Yelmos'], 'se coló algo del cuerpo del libro');
});

test('los apéndices no se confunden con capítulos al juntarlos', () => {
  assert.equal(I.textoRef([{ c: '13', p: [] }, { c: 'C', p: [] }], 'sfg'), 'Sfg cap. 13; ap. C');
  assert.equal(I.textoRef([{ c: '5', p: [] }, { c: '6', p: [] }], 'od'), 'Od cap. 5, 6');
});
