// Saca el texto de un PDF largo, para el módulo Manual.
//
// ¿Y por qué no se usa el lector de Papeles (modulos/papeles/lector.js)? Por dos razones,
// y las dos importantes:
//   · Aquel para en la página 12, porque está hecho para hojas sueltas (el S-147, el S-21).
//     El índice alfabético del manual empieza en la 142.
//   · Y si una página no trae texto, la lee letra por letra (OCR). La portada del manual es
//     una imagen, así que un libro de 154 páginas arrancaría con eso puesto. Aquí no hace
//     falta: el manual es un PDF digital. Si no trae texto, es que no es el archivo.
// Además así el módulo Manual no depende de que el módulo Papeles esté instalado.

const vendor = new URL('../../vendor/', import.meta.url).href;
const PDF_URL = vendor + 'pdf/pdf.min.mjs';
const PDF_WORKER = vendor + 'pdf/pdf.worker.min.mjs';

const MAX_PAGINAS = 500;

export class ErrorLectura extends Error {}

// Algunos PDF (este manual, por ejemplo) no traen las letras acentuadas: dibujan la vocal y
// ENCIMA, como un glifo aparte, el acento —volviendo atrás en la coordenada x— y de paso
// cuelan un espacio en medio. Así salía «nú meros» y «có mo», y entonces ni el índice se
// encuentra ni las búsquedas por palabras aciertan.
const SUELTOS = { '´': '́', '˜': '̃', '¨': '̈', 'ˇ': '̌', '˘': '̆' };
const esAcento = t => t.length === 1 && t in SUELTOS;

/** Pega cada acento suelto a su vocal y repone la i sin punto. */
export function recomponer(t) {
  return String(t)
    .replace(/ı/g, 'i')                        // «ı» sin punto (va siempre bajo un acento)
    .replace(/˙/g, '')                         // el punto de la i, que viene aparte
    .replace(/([A-Za-zÑñ])\s?([´˜¨ˇ˘])/g, (m, l, a) => l + SUELTOS[a])
    .normalize('NFC');
}

// El hueco a partir del cual dos letras son dos palabras. Medido en estos PDF: dentro de una
// palabra el hueco es 0 o negativo (las letras se tocan) y entre palabras, 2 o más.
const HUECO = 1.2;

// Junta en renglones los trocitos que devuelve pdf.js: los que están a la misma altura son la
// misma línea. Los espacios se deducen del hueco y NO de los espacios que manda el PDF, que
// en algunos están puestos donde va el acento. El acento no cuenta como avance: se dibuja
// encima de la vocal, así que si contara partiría la palabra en dos.
export function renglones(items) {
  const filas = [];
  items.filter(i => i.t.trim()).sort((a, b) => a.y - b.y || a.x - b.x).forEach(i => {
    let f = filas.find(x => Math.abs(x.y - i.y) <= Math.max(4, i.h * 0.55));
    if (!f) { f = { y: i.y, items: [] }; filas.push(f); }
    f.items.push(i);
  });
  return filas.sort((a, b) => a.y - b.y).map(f => {
    const its = f.items.sort((a, b) => a.x - b.x);
    let txt = '', fin = null;
    for (const i of its) {
      const acento = esAcento(i.t);
      if (fin !== null && !acento && i.x - fin > HUECO && !/\s$/.test(txt) && !/^\s/.test(i.t)) txt += ' ';
      txt += i.t;
      if (!acento) fin = i.x + i.w;
    }
    const linea = recomponer(txt).replace(/\s+/g, ' ').trim();
    // Un acento que quedó a otra altura que su vocal forma él solo un renglón: es basura
    return /^[´˜¨ˇ˘˙\s]+$/.test(linea) ? '' : linea;
  }).filter(Boolean);
}

/**
 * Devuelve las líneas del PDF, de la primera página a la última.
 * `paso` recibe avisos para enseñar por dónde va (son muchas páginas).
 */
export async function leerPdfLargo(file, paso) {
  if (!file) throw new ErrorLectura('No elegiste ningún archivo.');
  if (!/pdf/i.test(file.type) && !/\.pdf$/i.test(file.name || '')) {
    throw new ErrorLectura('El manual tiene que ser un PDF.');
  }
  const pdfjs = await import(PDF_URL);
  pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER;
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  } catch {
    throw new ErrorLectura('Ese archivo no se pudo abrir como PDF.');
  }
  const total = Math.min(doc.numPages, MAX_PAGINAS);
  const lineas = [];
  let conTexto = 0;
  for (let p = 1; p <= total; p++) {
    if (p % 10 === 1 || p === total) paso?.(`Leyendo la página ${p} de ${total}…`);
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const vp = page.getViewport({ scale: 1 });
    const items = tc.items.map(i => ({
      t: i.str, x: i.transform[4], y: vp.height - i.transform[5],
      w: i.width, h: Math.abs(i.transform[3]) || 10,
    }));
    if (items.filter(i => i.t.trim()).length > 8) conTexto++;
    lineas.push(...renglones(items));
    // La portada y alguna página suelta pueden ser imágenes; no pasa nada. Pero si NINGUNA
    // trae texto, es un escaneo y aquí no se va a sacar nada: mejor decirlo que tardar media
    // hora leyendo letra por letra un libro entero.
    if (p === Math.min(20, total) && !conTexto) {
      throw new ErrorLectura('Este PDF parece escaneado (son imágenes, no texto). Hace falta el PDF original del manual.');
    }
  }
  return { lineas, paginas: total };
}
