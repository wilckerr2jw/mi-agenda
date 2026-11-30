// Lee el ÍNDICE ALFABÉTICO de «Pastoreen el rebaño de Dios» (sfg) y de su apéndice (sfga),
// y lo convierte en una lista de temas con su referencia.
//
// Por qué el índice alfabético y no el libro entero: ahí ya está hecho el trabajo de decir
// de qué trata cada párrafo, y con la referencia exacta. Son unas 390 entradas contra
// 154 páginas de texto corrido. Además así NO se guarda el contenido del libro: solo los
// títulos del índice, que es lo justo para poder sugerir dónde mirar.
//
// Cómo viene en el PDF:
//
//   Arrepentimiento 7:6-9, 38, 48; 8:7, 8      ← entrada principal (empieza en mayúscula)
//   Asambleas 4:22-24
//   campos multilingües 16:15, 16              ← subentrada de la anterior (empieza en minúscula)
//   Asuntos legales 12                          ← solo capítulo, sin párrafo
//   Comité de ancianos                          ← título que solo agrupa; no lleva referencia
//     documentos 17:6.1                         ← el párrafo puede tener subpunto (6.1)
//     restricciones
//       (vea “Restricciones”)                   ← remisión a otra entrada
//   Voyerismo A:11                              ← los apéndices son A, B y C
//   publicadores que no se asocian ... hace mu-  ← las líneas largas se parten, a veces con guion
//   chos años 6:16, 17

// Un grupo de referencias: el capítulo (o el apéndice) y sus párrafos.
// Los párrafos pueden ser sueltos (38), rangos (6-9) o con subpunto (6.1).
const CAP = String.raw`(?:\d{1,2}|[A-C])`;
const PAR = String.raw`\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?`;
// La cola de una línea del índice: uno o más grupos separados por «;»
const COLA = new RegExp(String.raw`^(.*?)\s*:?\s(${CAP}(?::\s*${PAR}(?:\s*,\s*${PAR})*)?(?:\s*;\s*${CAP}(?::\s*${PAR}(?:\s*,\s*${PAR})*)?)*)$`);
const SOLO_REF = new RegExp(String.raw`^${CAP}(?::|\s|$)`);
const REMISION = /^\(\s*ve[ar](\s+tambi[ée]n)?\s+[“"»«]?/i;
// Cómo se llama el índice en cada libro: «Índice alfabético» o «Índice por temas».
// En uno de ellos la palabra «Índice» va en un renglón aparte y solo queda «POR TEMAS».
const ES_CABECERA = /^(?:[i\u00ed]ndice\s+(?:alfab\w*|por\s+temas)|por\s+temas)\b/i;

const limpiar = s => String(s || '').replace(/\s+/g, ' ').trim();
// «…: 8:18; págs. 208-212» → las páginas no son capítulos ni párrafos; se quitan y ya
const sinPaginas = l => limpiar(String(l).replace(/[;,]?\s*p[áa]gs?\.\s*[\d,\s-]+/gi, ''));

/** ¿Esta línea es puro adorno del PDF (encabezado de página, letra divisoria, número suelto)? */
export function esAdorno(l) {
  const t = limpiar(l);
  if (!t) return true;
  if (ES_CABECERA.test(t)) return true;
  if (/^[A-ZÑÁÉÍÓÚ]$/.test(t)) return true;         // las letras A, B, C… que separan el índice
  if (/^\d{1,3}$/.test(t)) return true;             // número de página suelto
  return false;
}

/**
 * Junta las líneas que el PDF partió. Una entrada del índice termina en su referencia;
 * si no la lleva, o si termina en coma o punto y coma, es que sigue en la línea de abajo.
 */
export function unir(lineas) {
  const out = [];
  for (const cruda of lineas) {
    const l = limpiar(cruda);
    if (esAdorno(l)) continue;
    const previa = out.length ? out[out.length - 1] : '';
    const parteGuion = /[-–]$/.test(previa);                       // «…hace mu-» + «chos años»
    const parteComa = /[,;]$/.test(previa);                        // «…5:24,» + «25»
    const siguePorque = parteGuion || parteComa
      || (previa && !COLA.test(previa) && SOLO_REF.test(l) && !REMISION.test(l));
    if (siguePorque) out[out.length - 1] = parteGuion ? previa.slice(0, -1) + l : `${previa} ${l}`;
    else out.push(l);
  }
  return out;
}

/** «7:6-9, 38, 48; 8:7, 8» → [{ c: '7', p: ['6-9','38','48'] }, { c: '8', p: ['7','8'] }] */
export function partirRefs(cola) {
  return limpiar(cola).split(';').map(g => {
    const t = limpiar(g);
    const i = t.indexOf(':');
    if (i < 0) return { c: t, p: [] };                              // solo capítulo o apéndice
    const c = limpiar(t.slice(0, i));
    const p = t.slice(i + 1).split(',').map(x => limpiar(x).replace(/\s*[-–]\s*/, '-')).filter(Boolean);
    return { c, p };
  }).filter(r => r.c);
}

/** Lo contrario: de vuelta al texto que se enseña («sfg 7:6-9, 38») */
// Se escribe como la propia app escribe las referencias a mano («Sfg cap. 13, párrs. 8, 9»),
// porque js/agenda.js → formatRef ya sabe ordenar justo ese formato. Así lo que pone el módulo
// y lo que escribe uno a mano salen iguales en la agenda y en el mensaje que se envía.
const parrafos = p => (p.length === 1 && !/[-–,]/.test(p[0]) ? `párr. ${p[0]}` : `párrs. ${p.join(', ')}`);
export function textoRef(refs, obra = 'sfg') {
  const nombre = obra.charAt(0).toUpperCase() + obra.slice(1);
  // Varios capítulos seguidos sin párrafos se juntan: «cap. 5, 6» en vez de «cap. 5; cap. 6»
  // Solo se juntan capitulos de numero: un apendice (A, B, C) tiene que decir que lo es
  const soloCaps = refs.length > 1 && refs.every(r => /^\d+$/.test(r.c) && !r.p.length);
  if (soloCaps) return `${nombre} cap. ${refs.map(r => r.c).join(', ')}`;
  const partes = refs.map(r => {
    if (!r.c) return r.p.length ? parrafos(r.p) : '';                 // obra sin capítulos (el apéndice)
    const cap = /^[A-C]$/.test(r.c) ? `ap. ${r.c}` : `cap. ${r.c}`;   // A, B y C son los apéndices del libro
    return r.p.length ? `${cap}, ${parrafos(r.p)}` : cap;
  }).filter(Boolean);
  return `${nombre} ${partes.join('; ')}`.trim();
}

/**
 * Lee las líneas del índice alfabético y devuelve las entradas.
 * Cada una: { t } el tema, { padre } el tema que la engloba (si es subentrada),
 * { refs } sus referencias y { obra } de qué libro salió.
 * Las entradas que solo agrupan (sin referencia) se conservan: sirven de padre.
 */
export function leerIndice(lineas, obra = 'sfg') {
  const entradas = [];
  let padre = '';
  for (const cruda of unir(lineas)) {
    if (REMISION.test(cruda)) continue;                             // «(vea “Restricciones”)»
    const l = sinPaginas(cruda);
    if (!l) continue;
    const m = COLA.exec(l);
    const t = limpiar(m ? m[1] : l);
    if (!t || t.length < 3) continue;
    const refs = m ? partirRefs(m[2]) : [];
    // En el PDF la sangría se pierde, pero el índice es constante: las entradas principales
    // empiezan en mayúscula y las subentradas en minúscula. Es lo único fiable que queda.
    // Ojo con las entradas entrecomilladas: «“Ejemplar”» es principal y «“no visitar”» no.
    // Lo que manda es la primera LETRA, no la comilla.
    const letra = t.replace(/^[“”"«»¿(¡\s]+/, '').charAt(0);
    const principal = letra === letra.toLocaleUpperCase('es') && letra !== letra.toLocaleLowerCase('es');
    if (principal) padre = t;
    entradas.push({ t, padre: principal ? '' : padre, refs, obra });
  }
  return entradas.filter(e => e.refs.length || entradas.some(x => x.padre === e.t));
}

/** Texto por el que se busca una entrada: el tema y, si es subentrada, también el de su padre */
export const textoDe = e => limpiar(`${e.padre ? `${e.padre} ` : ''}${e.t}`);

// Los títulos de los capítulos. El índice alfabético no los recoge («Cómo ayudar a alguien a
// volver a la congregación» es el capítulo 8 y no aparece como entrada), así que se sacan
// aparte: son 17 temas grandes, los que más se repiten en una agenda de ancianos.
// En el libro, cada capítulo abre con «CAPÍTULO 7. CÓMO LLEVAR A ALGUIEN AL ARREPENTIMIENTO»,
// en mayúsculas. Se pide esa forma exacta: si no, se cuelan los encabezados de página y las
// líneas de los mini-índices de cada capítulo, que también acaban en números.
// Se acepta «CÁPITULO» además de «CAPÍTULO»: el capítulo 7 del libro viene con esa errata.
const CAPITULO = /^C[AÁ]P[IÍ]TULO\s+(\d{1,2})\.\s+(.+)$/;
// El otro libro pone «CAPÍTULO 1» a secas y el título en los renglones de debajo, en
// minúsculas. Se cogen hasta tres, parando en el encabezado de página (empieza por número).
const CAPITULO_SOLO = /^C[AÁ]P[IÍ]TULO\s+(\d{1,2})$/;
const todoMayusculas = l => /[A-ZÑÁÉÍÓÚ]/.test(l) && l === l.toLocaleUpperCase('es');
export function leerCapitulos(lineas, obra = 'sfg') {
  const limpias = lineas.map(limpiar);
  const vistos = new Map();
  for (let i = 0; i < limpias.length; i++) {
    const solo = CAPITULO_SOLO.exec(limpias[i]);
    if (solo) {
      // El titulo va en los renglones de debajo, en letra grande: son cortos y sin comas.
      // El cuerpo del capitulo empieza justo despues, con lineas largas; ahi se para.
      const partes = [];
      for (let j = i + 1; j < limpias.length && partes.length < 3; j++) {
        const l = limpias[j];
        if (!l || /^\d/.test(l) || todoMayusculas(l) || l.length > 45 || /[,;:]/.test(l)) break;
        partes.push(l);
      }
      const t = limpiar(partes.join(' '));
      if (t.length > 4 && !vistos.has(solo[1])) vistos.set(solo[1], { t, padre: '', refs: [{ c: solo[1], p: [] }], obra, cap: true });
      continue;
    }
    const m = CAPITULO.exec(limpias[i]);
    if (!m) continue;
    // Los títulos largos se parten en dos líneas, y la de abajo también va en mayúsculas
    let t = limpiar(m[2]);
    for (let j = i + 1; j < limpias.length && todoMayusculas(limpias[j]); j++) t += ` ${limpias[j]}`;
    t = limpiar(t).replace(/\s*\d+\s*$/, '');
    // En el PDF el título sale en mayúsculas; se deja con mayúscula solo al principio
    const bonito = t === t.toLocaleUpperCase('es') ? t.charAt(0) + t.slice(1).toLocaleLowerCase('es') : t;
    if (bonito.length > 4 && !vistos.has(m[1])) vistos.set(m[1], { t: bonito, padre: '', refs: [{ c: m[1], p: [] }], obra, cap: true });
  }
  return [...vistos.values()];
}

/**
 * Recorta la parte del PDF que es el índice alfabético. Hace falta porque cada capítulo trae
 * su propio mini-índice («Qué tratar 3, 4»), que tiene la misma pinta y colaría como entrada.
 * El índice alfabético se reconoce porque su encabezado se repite en cada una de sus páginas;
 * la mención suelta del sumario del principio, no. Se busca el grupo más largo de encabezados
 * seguidos y se toma desde el primero de ese grupo hasta el final.
 */
export function trozoIndice(lineas) {
  const limpias = lineas.map(limpiar);
  const esCabecera = l => ES_CABECERA.test(l);
  // El índice alfabético es lo último del libro: después de él ya no empieza ningún capítulo.
  // Así que se busca el último «CAPÍTULO N.» y se empieza en la primera cabecera posterior.
  // Eso deja fuera la mención suelta del sumario del principio, que es la que estorbaba.
  let ultimoCap = -1;
  limpias.forEach((l, i) => { if (CAPITULO.test(l) || CAPITULO_SOLO.test(l)) ultimoCap = i; });
  for (let i = ultimoCap + 1; i < limpias.length; i++) if (esCabecera(limpias[i])) return lineas.slice(i);
  // Sin capítulos (por ejemplo, si solo se subieron las páginas del índice): desde la primera
  const i = limpias.findIndex(esCabecera);
  return i < 0 ? lineas : lineas.slice(i);
}

// ───────────────────────── El apéndice de la sucursal (sfga) ─────────────────────────
// No tiene capítulos ni índice alfabético: es un documento corto con los párrafos numerados
// del tirón, y al principio un índice de secciones («Elecciones 12, 13»). Así que las
// referencias son números de PÁRRAFO sueltos, no «capítulo:párrafo».
const PLANO = /^(.*?)\s(\d{1,3}(?:\s*[-–]\s*\d{1,3})?(?:\s*,\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?)*)$/;
const esTitulo = l => l.length > 4 && /[A-ZÑÁÉÍÓÚ]/.test(l) && l === l.toLocaleUpperCase('es');

export function leerIndicePlano(lineas, obra = 'sfga') {
  const limpias = lineas.map(limpiar);
  const i = limpias.findIndex(l => /^índice$/i.test(l));
  if (i < 0) return [];
  const out = [];
  let colgando = '';                            // lo que quedó de una línea partida
  for (let j = i + 1; j < limpias.length; j++) {
    const l = limpias[j];
    if (esTitulo(l)) break;                     // ya empezó el cuerpo del documento
    const m = PLANO.exec(colgando ? `${colgando} ${l}` : l);
    if (!m) { colgando = colgando ? `${colgando} ${l}` : l; continue; }
    colgando = '';
    const t = limpiar(m[1]);
    if (t.length < 4) continue;
    const p = m[2].split(',').map(x => limpiar(x).replace(/\s*[-–]\s*/, '-')).filter(Boolean);
    out.push({ t, padre: '', refs: [{ c: '', p }], obra });
  }
  return out;
}

/** Todo el manual en una lista: los títulos de los capítulos y el índice. */
export function leerManual(lineas, obra = 'sfg', { plano = false } = {}) {
  if (plano) return leerIndicePlano(lineas, obra);
  return [...leerCapitulos(lineas, obra), ...leerIndice(trozoIndice(lineas), obra)];
}
