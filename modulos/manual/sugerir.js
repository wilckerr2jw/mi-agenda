// Dado lo que escribiste en un punto de la agenda, busca en el índice del manual
// qué referencia debería llevar. Lógica pura: ni pantalla ni almacenamiento.
//
// La idea es modesta a propósito: no «entiende» el punto, compara palabras. Pero el índice
// alfabético del libro ya está escrito con las palabras que uno usa («nombramiento»,
// «territorio», «limpieza»), así que con comparar bien suele bastar. Y cuando no está seguro
// no inventa: devuelve menos, o nada.

import { textoDe } from './indice.js';

// Palabras que no dicen nada por sí solas: si puntuaran, cualquier punto se parecería a todo
const VACIAS = new Set([
  'a', 'al', 'ante', 'con', 'contra', 'de', 'del', 'desde', 'en', 'entre', 'hacia', 'hasta',
  'para', 'por', 'segun', 'sin', 'sobre', 'tras', 'y', 'e', 'o', 'u', 'ni', 'que', 'se', 'su',
  'sus', 'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo', 'le', 'les', 'es', 'son',
  'ser', 'esta', 'este', 'esto', 'estos', 'estas', 'ese', 'esa', 'eso', 'mas', 'muy', 'ya',
  'nuestro', 'nuestra', 'nuestros', 'nuestras', 'cada', 'como', 'cuando', 'donde', 'si', 'no',
  'que', 'quien', 'quiere', 'debe', 'deben', 'puede', 'pueden', 'hay',
  // Ruido propio de una agenda de ancianos: verbos de «qué vamos a hacer con esto».
  // Palabras como «reunión» o «congregación» NO van aquí aunque se repitan: salen en medio
  // índice, y de eso ya se encarga el peso por rareza, que es más fino que una lista.
  'punto', 'puntos', 'tema', 'temas', 'asunto', 'asuntos',
  'revisar', 'tratar', 'hablar', 'ver', 'hacer', 'analizar', 'considerar',
]);

// Raíz tosca para que «boda» encuentre «Bodas» y «reuniones» encuentre «reunión».
// No es un lematizador: solo quita los plurales corrientes del español, que es el 90 % del
// problema. Si se queda corta, lo peor que pasa es que no sugiera; nunca que invente.
export function raiz(p) {
  if (p.length > 5 && /(ciones|siones)$/.test(p)) return p.slice(0, -2);
  if (p.length > 5 && /es$/.test(p)) return p.slice(0, -2);
  if (p.length > 4 && /s$/.test(p)) return p.slice(0, -1);
  return p;
}

const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const palabras = txt => sinTildes(String(txt || '').toLowerCase())
  .replace(/[^a-z0-9ñ\s]/g, ' ').split(/\s+/)
  .filter(p => p.length > 2 && !VACIAS.has(p)).map(raiz);

// Una palabra que sale en medio índice no distingue nada; una que sale en dos entradas, mucho.
// Es la idea de siempre: cuanto más rara, más vale.
function pesos(indice) {
  const n = indice.length || 1;
  const cuenta = new Map();
  indice.forEach(e => new Set(palabras(textoDe(e))).forEach(p => cuenta.set(p, (cuenta.get(p) || 0) + 1)));
  return p => Math.log(1 + n / (1 + (cuenta.get(p) || 0)));
}

// Una entrada preparada para buscar: su texto en palabras, y las mismas sin repetir
const preparar = indice => indice.map(e => ({ e, ps: new Set(palabras(textoDe(e))), pp: new Set(palabras(e.padre)), txt: ` ${sinTildes(textoDe(e).toLowerCase())} ` }));

/**
 * Devuelve las entradas del índice que mejor encajan con `texto`, de la mejor a la peor.
 * Cada una: { e } la entrada, { puntos } cuánto encaja y { porque } las palabras que coincidieron.
 * Solo devuelve las que superan el listón: más vale no sugerir que sugerir cualquier cosa.
 */
export function sugerir(texto, indice, { max = 4, listón = 0.55 } = {}) {
  const busco = palabras(texto);
  if (!busco.length || !indice.length) return [];
  const peso = pesos(indice);
  const pide = new Set(busco);
  const totalBusco = [...pide].reduce((a, p) => a + peso(p), 0) || 1;
  const frase = ` ${sinTildes(String(texto).toLowerCase()).replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim()} `;

  const out = [];
  for (const { e, ps, pp, txt } of preparar(indice)) {
    if (!e.refs.length) continue;                     // los títulos que solo agrupan no se sugieren
    const porque = [...pide].filter(p => ps.has(p));
    if (!porque.length) continue;
    const acierto = porque.reduce((a, p) => a + peso(p), 0);
    const totalEntrada = [...ps].reduce((a, p) => a + peso(p), 0) || 1;
    // Se miran las dos caras: cuánto del TEMA cubre lo que escribiste (lo que más importa,
    // porque el tema es la frase corta y exacta) y cuánto de lo que escribiste cae en el tema.
    // Mirar solo la segunda castigaba los puntos con palabras de más, que son casi todos.
    let puntos = 0.65 * (acierto / totalEntrada) + 0.35 * (acierto / totalBusco);
    // Si el tema entero aparece tal cual dentro de lo que escribiste, es casi seguro el bueno
    if (frase.includes(txt.trim().length > 4 ? txt : `${txt} `)) puntos += 0.35;
    // Si lo que escribiste cubre el tema que la engloba («Cuentas…», «Salones del Reino…»),
    // la subentrada cuenta: el punto va de eso aunque no hayas escrito el detalle.
    if (pp.size) {
      const tp = [...pp].reduce((a, p) => a + peso(p), 0) || 1;
      puntos += 0.25 * ([...pp].filter(p => pide.has(p)).reduce((a, p) => a + peso(p), 0) / tp);
    }
    if (puntos >= listón) out.push({ e, puntos: Number(puntos.toFixed(3)), porque });
  }
  out.sort((a, b) => b.puntos - a.puntos || textoDe(a.e).length - textoDe(b.e).length);
  // No se enseñan dos veces las mismas páginas del libro
  const vistas = new Set();
  const unicas = out.filter(x => {
    const k = `${x.e.obra}|${JSON.stringify(x.e.refs)}`;
    if (vistas.has(k)) return false;
    vistas.add(k); return true;
  });
  // Con varios manuales cargados se reserva un sitio para lo mejor de CADA uno: la gracia de
  // tener el genérico además del específico es que se complementen, no que uno tape al otro.
  const mejorDeCada = [], resto = [];
  const yaHay = new Set();
  for (const x of unicas) {
    if (yaHay.has(x.e.obra)) resto.push(x); else { yaHay.add(x.e.obra); mejorDeCada.push(x); }
  }
  return [...mejorDeCada.slice(0, max), ...resto].slice(0, max).sort((a, b) => b.puntos - a.puntos);
}
