// 📖 Manual · módulo aparte (no cambia ningún archivo de la app)
//
// Para activarlo:  una línea en index.html →  <script type="module" src="modulos/manual/manual.js"></script>
// Para quitarlo:   se borra esa línea y la carpeta modulos/manual. La app queda como estaba.
//
// Qué hace:
//   Subes el PDF de «Pastoreen el rebaño de Dios» (sfg) y de su apéndice (sfga). La app lee
//   su ÍNDICE ALFABÉTICO y los títulos de los capítulos, y los guarda como una lista de temas
//   con su referencia. Después, al escribir un punto en la agenda de una reunión, te sugiere
//   debajo qué referencia le toca.
//
// DÓNDE SE GUARDA, Y POR QUÉ AHÍ:
//   El libro dice de sí mismo que está protegido por los derechos de autor, que su contenido
//   es confidencial y que hay que borrar todas las copias si uno deja de ser anciano. Por eso:
//     · El PDF no se guarda en ningún sitio: se lee y se suelta.
//     · Lo que queda es SOLO el índice (los títulos y sus números de capítulo y párrafo),
//       nunca el texto del libro.
//     · Y queda en ESTE teléfono (localStorage), no en la nube ni en tu cuenta. Si usas la app
//       en otro aparato, allí lo subes otra vez. Es un paso de más a cambio de que no haya
//       copias sueltas por ahí.
//     · Hay un botón para borrarlo, y se borra de verdad.

import { registrarModulo, refrescar } from '../_nucleo.js';
import * as S from '../../js/sheets.js';
import { esc, toast } from '../../js/util.js';
import { leerPdfLargo } from './leer-pdf.js';
import { leerManual, textoRef, textoDe } from './indice.js';
import { sugerir } from './sugerir.js';
import { registrarSugeridor } from '../../js/sugerencias.js';

const ID = 'manual';
const NOMBRE = 'Manual de los ancianos';
const ICONO = 'book';
const FEATURE = 'general.manual';
const LLAVE = 'miagenda.manual.v1';

// Las obras que sabe reconocer, por lo que dice su propia portada.
// Añadir un manual nuevo es una línea aquí:
//   · n      cómo se llama, para enseñarlo
//   · es     cómo se reconoce en las primeras páginas del PDF
//   · plano  true si no tiene capítulos (párrafos numerados del tirón, como el apéndice)
// El código de la clave («sfg», «od») es el que sale en la referencia: «Sfg cap. 13…».
const OBRAS = {
  sfg: {
    n: 'Pastoreen el rebaño de Dios',
    es: t => /pastoreen\s+el\s+reba/i.test(t) && !/ap\w+ndice\s+a\s+.?pastoreen/i.test(t),
  },
  sfga: {
    n: 'Apéndice de tu sucursal',
    es: t => /ap\w+ndice\s+a\s+.?pastoreen/i.test(t),
    plano: true,
  },
  od: {
    n: 'Organizados para hacer la voluntad de Jehová',
    es: t => /organizados\s+para\s+hac\w*\s+la\s+voluntad/i.test(t) || /\bod-S\d*\b/i.test(t),
  },
};

// ───────────────────────── Lo guardado ─────────────────────────

function guardado() {
  try { return JSON.parse(localStorage.getItem(LLAVE) || '{}') || {}; } catch { return {}; }
}
function escribir(d) {
  try { localStorage.setItem(LLAVE, JSON.stringify(d)); return true; }
  catch { toast('No cupo en este teléfono. Prueba a borrar el manual anterior.'); return false; }
}
const obras = () => Object.entries(guardado()).filter(([, v]) => v && Array.isArray(v.entradas));
const todas = () => obras().flatMap(([, v]) => v.entradas);
export const hayManual = () => todas().length > 0;

function borrar(clave) {
  const d = guardado();
  if (clave) delete d[clave]; else Object.keys(d).forEach(k => delete d[k]);
  escribir(d);
  toast(clave ? 'Borrado de este teléfono' : 'Manual borrado de este teléfono');
  abrir();
  refrescar();
}

// ───────────────────────── Leer el PDF ─────────────────────────

function cualObra(lineas) {
  const cabeza = lineas.slice(0, 120).join('\n');
  for (const [k, o] of Object.entries(OBRAS)) if (o.es(cabeza)) return k;
  return '';
}

async function procesar(file) {
  const caja = document.querySelector('.mn-estado');
  const decir = m => { if (caja) caja.textContent = m; else toast(m); };
  try {
    decir('Leyendo el PDF…');
    const { lineas } = await leerPdfLargo(file, decir);
    const clave = cualObra(lineas);
    if (!clave) {
      decir('');
      return toast('No reconocí este archivo como «Pastoreen el rebaño de Dios» ni como su apéndice.');
    }
    decir('Buscando el índice…');
    const entradas = leerManual(lineas, clave, { plano: !!OBRAS[clave].plano });
    const conRef = entradas.filter(e => e.refs.length);
    if (conRef.length < 10) {
      decir('');
      return toast('Leí el archivo pero casi no encontré índice. ¿Es el PDF completo?');
    }
    const d = guardado();
    d[clave] = { entradas, cuando: new Date().toISOString(), nombre: String(file.name || '').slice(0, 80) };
    if (!escribir(d)) return;
    decir('');
    toast(`${OBRAS[clave].n}: ${conRef.length} temas listos`);
    abrir();
    refrescar();
  } catch (e) {
    decir('');
    toast(e?.mensaje || 'No pude leer ese archivo.');
    console.warn(e);
  }
}

function elegirArchivo() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.pdf';
  inp.hidden = true;
  const quitar = () => inp.remove();
  inp.onchange = () => { const f = inp.files?.[0]; quitar(); if (f) procesar(f); };
  inp.oncancel = quitar;
  document.body.appendChild(inp);
  inp.click();
}

// ───────────────────────── Sugerir ─────────────────────────

/** Lo que ve el resto de la app: texto → referencias sugeridas */
export function referenciasPara(texto) {
  const idx = todas();
  if (!idx.length) return [];
  return sugerir(texto, idx).map(x => ({
    ref: textoRef(x.e.refs, x.e.obra),
    tema: textoDe(x.e),
    puntos: x.puntos,
  }));
}
registrarSugeridor(referenciasPara);

// ───────────────────────── Pantalla ─────────────────────────

const cuandoTexto = iso => { try { return new Date(iso).toLocaleDateString('es'); } catch { return ''; } };

function abrir() {
  const puestas = obras();
  const total = puestas.reduce((a, [, v]) => a + v.entradas.filter(e => e.refs.length).length, 0);
  S.open({
    title: NOMBRE,
    body: `
      <p class="hint">Sube el PDF del manual y la app guarda <b>solo su índice</b>: los temas con su capítulo y párrafo. Después, al escribir un punto en la agenda de una reunión, te sugiere la referencia.</p>
      ${puestas.length ? `<div class="stack">${puestas.map(([k, v]) => `<div class="card mini mn-obra">
          <strong>${esc(OBRAS[k]?.n || k)}</strong>
          <span class="meta">${v.entradas.filter(e => e.refs.length).length} temas · desde ${esc(v.nombre || 'un PDF')}${v.cuando ? ` · ${esc(cuandoTexto(v.cuando))}` : ''}</span>
          <button type="button" class="link sm" data-mn="borrar" data-k="${esc(k)}">Borrar de este teléfono</button>
        </div>`).join('')}</div>`
        : '<p class="hint">Todavía no has subido ninguno.</p>'}
      <p class="hint mn-estado" aria-live="polite"></p>
      <div class="quick"><button type="button" class="btn primary" data-mn="elegir">📄 Subir un PDF del manual</button></div>
      ${total ? `<div class="f mn-probar"><label for="mn-q">Probar</label>
        <input id="mn-q" data-mn-q maxlength="120" placeholder="Escribe un punto, ej. limpieza del Salón" autocomplete="off">
        <div class="mn-res" aria-live="polite"></div></div>` : ''}
      <p class="hint pad">⚠️ El manual es confidencial y está protegido por los derechos de autor. Por eso <b>no se guarda el PDF</b> ni viaja a la nube: solo queda el índice, y solo en este teléfono. Si dejas de ser anciano, bórralo con el botón de arriba.</p>`,
    actions: puestas.length ? `<button type="button" class="btn ghost danger" data-mn="borrar-todo">Borrar todo</button>` : '',
  });
}

function pintarPrueba(q) {
  const caja = document.querySelector('.mn-res');
  if (!caja) return;
  const r = referenciasPara(q);
  caja.innerHTML = !q.trim() ? ''
    : r.length ? r.map(x => `<span class="mn-chip"><b>${esc(x.ref)}</b> ${esc(x.tema)}</span>`).join('')
      : '<span class="hint">Sin sugerencia para eso.</span>';
}

// ───────────────────────── Toques ─────────────────────────
// Solo se atienden estas acciones: si se cancelara cualquier cosa con data-mn se podrían
// romper casillas y <details> de otras partes de la app (ya pasó una vez con Papeles).
const ACCIONES = new Set(['elegir', 'borrar', 'borrar-todo']);

document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-mn]');
  if (!b || !ACCIONES.has(b.dataset.mn)) return;
  e.preventDefault();
  if (b.dataset.mn === 'elegir') return elegirArchivo();
  if (b.dataset.mn === 'borrar') return borrar(b.dataset.k);
  if (b.dataset.mn === 'borrar-todo') return borrar('');
});

document.addEventListener('input', e => { if (e.target.matches?.('[data-mn-q]')) pintarPrueba(e.target.value); });

registrarModulo({
  id: ID,
  nombre: NOMBRE,
  icono: ICONO,
  feature: FEATURE,
  css: new URL('./manual.css', import.meta.url).href,
  abrir,
  seccion: 'congregacion',
  resumenSeccion() {
    const n = todas().filter(e => e.refs.length).length;
    return n ? `${n} temas para sugerir referencias` : 'Sin subir';
  },
});
