// Firmas de los archivos de la app, para que una actualización baje SOLO lo que cambió.
//
// El problema: el service worker guardaba cada versión en su propia caché y, al instalarla,
// se bajaba los 86 archivos del SHELL (1,6 MB) aunque hubiera cambiado uno solo. En un
// teléfono con datos eso son varios segundos de espera cada vez que se publica algo.
//
// La idea: aquí se calcula una firma corta del contenido de cada archivo y se guarda en
// sw-firmas.json. Al instalar, el service worker compara las firmas nuevas con las de la
// versión anterior: lo que no cambió lo copia de la caché vieja y solo baja el resto.
//
// La firma no es criptográfica y no hace falta que lo sea: solo tiene que cambiar cuando
// cambia el archivo. Es FNV-1a, que cabe en diez líneas y no trae dependencias.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Firma corta y estable del contenido de un archivo (FNV-1a de 32 bits, en base 36). */
export function firmar(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** { 'js/app.js': 'k3f1z2', … } para todos los archivos de la lista. */
export function firmasDe(root, archivos) {
  const out = {};
  for (const f of archivos) {
    if (f === './') continue;
    try { out[f] = firmar(readFileSync(join(root, f))); } catch { /* ya lo avisa la revisión del SHELL */ }
  }
  return out;
}

/**
 * Qué hacer con cada archivo al instalar una versión nueva.
 * Se copia de la caché anterior lo que tenga la MISMA firma en las dos; lo demás se baja.
 * Sin firmas viejas o nuevas (primera instalación, archivo sin firma) se baja, que es lo seguro.
 */
export function reparto(shell, viejas, nuevas) {
  const copiar = [], bajar = [];
  for (const f of shell) {
    if (f === './') { bajar.push(f); continue; }          // la portada siempre fresca
    const v = viejas && viejas[f], n = nuevas && nuevas[f];
    if (v && n && v === n) copiar.push(f); else bajar.push(f);
  }
  return { copiar, bajar };
}
