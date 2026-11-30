// El núcleo necesita algo que vive en un módulo: al escribir un punto en la agenda de una
// reunión, sugerir la referencia del manual. Como un módulo puede no estar —o estar apagado—,
// se le da la vuelta igual que con js/lectores.js: aquí solo hay un enchufe.
//
// Quien sepa sugerir se apunta con `registrarSugeridor`. Si no hay nadie, `sugerirRef`
// devuelve una lista vacía y la app sigue exactamente igual que antes.

let fn = null;

/** Apunta quién sabe sugerir referencias. Devuelve cómo desapuntarse. */
export function registrarSugeridor(f) {
  fn = typeof f === 'function' ? f : null;
  return () => { if (fn === f) fn = null; };
}

export const haySugeridor = () => !!fn;

/**
 * Referencias sugeridas para un texto. Cada una: { ref } el texto de la referencia
 * («sfg 13:8, 9»), { tema } de qué trata y { puntos } cuánto encaja.
 * Nunca lanza: si el módulo falla, es como si no hubiera sugerencias.
 */
export function sugerirRef(texto) {
  if (!fn || !String(texto || '').trim()) return [];
  try {
    const out = fn(String(texto));
    return Array.isArray(out) ? out.filter(x => x && x.ref) : [];
  } catch (e) {
    console.warn('El sugeridor de referencias falló; se sigue sin él.', e);
    return [];
  }
}
