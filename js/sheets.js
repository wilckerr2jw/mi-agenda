// Hojas que suben desde abajo: formularios, fichas, grupos, importación y ajustes.

import * as store from './store.js';
import { data, isCloud, account, session } from './store.js';
import { esc, ic, uid, today, toast, toastPlace, fmtTime, fmtShort, fmtLong, fmtMonth, relDays, initials, telLink, waLink, norm, dateOf, avatarHtml, addDays, shareText } from './util.js';
import * as M from './model.js';
import * as Theme from './theme.js';
import { readKeep } from './keep.js';
import { goalBlock } from './views.js';
import { micButton, stopDictation } from './voz.js';
import * as Bor from './borrador.js';
import { guideGroups, guideAudience } from './guide.js';
import * as A from './agenda.js';
import * as Lock from './lock.js';
import * as Nombres from './nombres.js';
import * as R from './reports.js';
import * as J from './junta.js';
import { hhmm } from './weekcal.js';
import * as N from './notify.js';
import * as Nat from './native.js';
import { saveFixMonth } from './corregir.js';
import * as As from './asistencia.js';
import * as Tb from './tablero.js';
import * as Lp from './limpieza.js';
import * as Pg from './programa.js';
import { updateBanner } from './pwa.js';
import * as Demo from './demo.js';
import { sugerirRef, haySugeridor } from './sugerencias.js';
import { shareBlock, itemSheet as sharedItemSheet } from './compartido.js';
import { newsHtml } from './adminhub.js';

// Permite que app.js reaccione a lo guardado (p. ej. saltar a esa fecha en el calendario)
export const hooks = { eventSaved: null, deptsChanged: null };

const root = document.getElementById('sheet-root');
let backFn = null;
let isOpen = false;

// ───────────── Mecánica de la hoja ─────────────

let opener = null;      // lo que tenías enfocado al abrir (al cerrar, el foco vuelve ahí)
let formSnap = null;    // cómo estaba el formulario al abrirse, para saber si cambiaste algo

// Valores del formulario (solo los campos que había al abrir; lo que se carga después no cuenta)
const formEls = f => [...f.elements].filter(el => el.name && !['file', 'submit', 'button'].includes(el.type) && !el.closest('#share-box'));
const formVals = (f, els = formEls(f)) => els.map(el => (el.type === 'checkbox' || el.type === 'radio') ? el.checked : el.value).join('\u0001');
function snapForm() {
  const f = root.querySelector('form#f[data-form]');
  if (!f) { formSnap = null; return; }
  const els = formEls(f);
  formSnap = { f, els, v: formVals(f, els) };
}
const isDirty = () => !!formSnap && formSnap.f.isConnected && !formSnap.f.querySelector('fieldset[disabled]') && formVals(formSnap.f, formSnap.els) !== formSnap.v;
const focusables = () => [...root.querySelectorAll('.sheet button, .sheet [href], .sheet input, .sheet select, .sheet textarea, .sheet summary, .sheet [tabindex]:not([tabindex="-1"])')]
  .filter(el => !el.disabled && !el.closest('[hidden]') && el.type !== 'hidden' && el.getClientRects().length);

export function open({ title, body, actions = '', back = null, focus = null }) {
  backFn = back;
  if (!root.contains(document.activeElement) && document.activeElement !== document.body) opener = document.activeElement;
  root.innerHTML = `<div class="scrim"><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <header class="sheet-h"><h2 id="sheet-title" tabindex="-1">${esc(title)}</h2><button class="icon-btn" data-a="sheet-close" aria-label="Cerrar">${ic('x')}</button></header>
    <div class="sheet-b">${body}</div>
    ${actions ? `<footer class="sheet-f">${actions}</footer>` : ''}
  </section></div>`;
  document.body.classList.add('lock');
  if (!isOpen) { isOpen = true; history.pushState({ sheet: 1 }, ''); }   // el botón "atrás" cierra la hoja
  const f = focus && root.querySelector(focus);
  (f || root.querySelector('#sheet-title'))?.focus({ preventScroll: !f });
  formSnap = null;
  setTimeout(() => { if (!formSnap) snapForm(); }, 0);   // después de que la hoja termina de llenar sus campos
  toastPlace();
}

export function close(fromPop = false) {
  stopDictation();
  Bor.clear();   // cerraste o guardaste: ya no hace falta el borrador
  root.innerHTML = '';
  formSnap = null;
  document.body.classList.remove('lock');
  backFn = null;
  if (isOpen) {
    isOpen = false;
    if (!fromPop && history.state?.sheet) history.back();
  }
  const o = opener; opener = null;
  if (o?.isConnected && !o.closest('[hidden]')) o.focus({ preventScroll: true });
  else document.querySelector('#view h1')?.focus?.({ preventScroll: true });
  toastPlace();
}

// «¿Descartar cambios?»: aparece dentro de la hoja; «Descartar» sigue con lo que ibas a hacer
function askDiscard(go) {
  const sheet = root.querySelector('.sheet');
  if (!sheet || sheet.querySelector('.discard')) return;
  const box = document.createElement('div');
  box.className = 'discard';
  box.innerHTML = `<div class="discard-card" role="alertdialog" aria-modal="true" aria-labelledby="discard-t" aria-describedby="discard-d">
    <h3 id="discard-t">¿Descartar cambios?</h3><p id="discard-d" class="hint">Lo que cambiaste en este formulario no se ha guardado.</p>
    <div class="discard-btns"><button type="button" class="btn ghost" data-discard="no">Seguir editando</button><button type="button" class="btn primary danger-bg" data-discard="yes">Descartar</button></div></div>`;
  sheet.append(box);
  const back = sheet.querySelector('[data-discard="no"]');
  back.focus();
  box.addEventListener('click', e => {
    e.stopPropagation();
    const a = e.target.closest('[data-discard]')?.dataset.discard;
    if (a === 'no') { box.remove(); root.querySelector('#sheet-title')?.focus(); }
    else if (a === 'yes') { formSnap = null; box.remove(); go(); }
  });
}

// Cierra, o vuelve a la hoja anterior si esta se abrió desde otra.
// ask = true cuando lo pide la persona (✕, Esc, tocar fuera): si cambió algo sin guardar, pregunta antes.
export function closeOrBack(ask = false) {
  const go = () => { if (backFn) { const b = backFn; backFn = null; b(); } else close(); };
  if (!ask) { formSnap = null; return go(); }   // al guardar o borrar no se pregunta
  if (root.querySelector('.discard')) { root.querySelector('[data-discard="no"]')?.click(); return; }
  if (isDirty()) return askDiscard(go);
  go();
}

window.addEventListener('popstate', () => {
  if (!isOpen) return;
  if (isDirty()) { history.pushState({ sheet: 1 }, ''); askDiscard(() => close()); return; }   // «atrás» del teléfono con cambios sin guardar
  close(true);
});
window.addEventListener('keydown', e => {
  if (!isOpen || !root.firstElementChild) return;
  if (e.key === 'Escape') { e.preventDefault(); closeOrBack(true); return; }
  if (e.key !== 'Tab') return;   // el foco no sale de la hoja abierta
  const disc = root.querySelector('.discard');
  const list = disc ? [...disc.querySelectorAll('button')] : focusables();
  if (!list.length) return;
  const first = list[0], last = list[list.length - 1], cur = document.activeElement;
  const inside = disc ? disc.contains(cur) : root.contains(cur);
  if (!inside || (e.shiftKey && (cur === first || cur?.id === 'sheet-title'))) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
});

// ───────────── Ayudas para formularios ─────────────

const fld = (label, input, id) => `<div class="f"><label for="${esc(id)}">${label}</label>${input}</div>`;
const options = (obj, sel) => Object.entries(obj)
  .map(([k, v]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(typeof v === 'string' ? v : v.n)}</option>`).join('');
const foot = (col, id, label = 'Guardar') =>
  `${id ? `<button type="button" class="btn ghost danger" data-a="delete" data-col="${esc(col)}" data-id="${esc(id)}">Eliminar</button>` : ''}
   <button type="submit" form="f" class="btn primary">${label}</button>`;
const formTag = (kind, id) => `<form id="f" data-form="${kind}" data-id="${esc(id || '')}" autocomplete="off">`;

// Círculo de foto que se puede tocar para cambiarla (toca la etiqueta → abre el selector de archivos, sin JS extra)
const avatarPicker = (field, fallback, photo) => `<div class="avatar-pick">
  <label class="avatar xl photo-btn" for="${field}File"><span id="${field}Preview">${photo ? `<img src="${esc(photo)}" alt="">` : fallback}</span></label>
  <input type="file" accept="image/*" id="${field}File" data-photo-for="${field}" hidden>
  <input type="hidden" id="${field}" name="${field}" value="${esc(photo || '')}">
  <button type="button" class="link" data-a="photo-clear" data-target="${field}" data-fallback="${esc(fallback)}">Quitar foto</button>
</div>`;

// Restaura las iniciales/ícono cuando se quita la foto
export function clearPhoto(field, fallback) {
  const hidden = document.getElementById(field);
  const preview = document.getElementById(field + 'Preview');
  if (hidden) hidden.value = '';
  if (preview) preview.innerHTML = fallback;
}

const sortedPeople = () => [...data.people].sort((a, b) => a.name.localeCompare(b.name, 'es'));
const sortedGroups = () => [...data.groups].sort((a, b) => a.name.localeCompare(b.name, 'es'));

const peopleSelect = (id, sel, emptyLabel) =>
  `<select id="${esc(id)}" name="${esc(id)}"><option value="">${emptyLabel}</option>${sortedPeople().map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;

// Lista de casillas para elegir varios grupos o personas a la vez (participantes de una reunión, etc.)
const pickList = (title, items, name, chosen, label) => items.length
  ? `<p class="hint pick-h">${title}</p><div class="checklist">${items.map(x => `<label class="check"><input type="checkbox" name="${name}" value="${esc(x.id)}" ${chosen.includes(x.id) ? 'checked' : ''}> <span>${label(x)}</span></label>`).join('')}</div>` : '';

// "Tipo": la lista fija + tus tipos propios + «✏️ Nuevo tipo…» (lo que escribas ahí queda en la lista)
// known = todos los tipos fijos (aunque el perfil oculte algunos), para no mostrarlos como «escritos a mano»
function typeSelect(id, builtIns, current, col, known = builtIns) {
  const custom = M.customTypes(col, id, known);
  return `<select id="${esc(id)}" name="${esc(id)}" data-otro="${esc(id)}-otro">${options(builtIns, current)}${custom.map(c => `<option value="${esc(c)}" ${c === current ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__otro">✏️ Nuevo tipo…</option></select>`;
}
const typeOtro = (id, ph) =>
  `<div class="f" id="${esc(id)}-otro" hidden><label for="${esc(id)}-otro-in">Nombre del nuevo tipo <span class="hint">(quedará en la lista)</span></label><input id="${esc(id)}-otro-in" name="${esc(id)}Otro" maxlength="60" placeholder="${ph}"></div>`;

// Guarda un tipo escrito a mano en tu lista, para que aparezca siempre como una opción más
function rememberType(col, value, builtIns) {
  if (!value || builtIns[value]) return;
  const list = M.savedTypes(col);
  if (list.some(x => norm(x) === norm(value))) return;
  store.upsert('profile', { ...M.profile(), id: 'me', [M.CUSTOM_TYPE_FIELD[col]]: [...list, value] });
  toast(`«${value}» se agregó a tu lista de tipos`);
}

// ───────────── Evento ─────────────

// Campos que se copian al duplicar un evento o al cambiar solo un día
const EVENT_COPY = ['title', 'category', 'date', 'time', 'endTime', 'place', 'notes', 'theme', 'color', 'repeat', 'days', 'companionId', 'companionGroupIds', 'companionPersonIds'];
const copyOf = e => Object.fromEntries(EVENT_COPY.filter(k => e[k] !== undefined).map(k => [k, Array.isArray(e[k]) ? [...e[k]] : e[k]]));

export function eventSheet(id, preset = {}, back) {
  const e = id ? store.get('events', id) : null;
  const src = !e && preset.copyOf ? store.get('events', preset.copyOf) : null;
  const v = e || (src ? copyOf(src) : null) || { title: '', category: preset.category || 'reunion', date: preset.date || today(), prep: preset.category === 'asignacion' ? 3 : 0, time: preset.time || '', endTime: preset.endTime || '', place: '', notes: '', repeat: 'none', companionId: '', companionGroupIds: [], companionPersonIds: [] };
  // Si se abrió tocando una ocurrencia puntual de un evento que se repite, se puede cancelar solo esa semana.
  const occDate = preset.occDate || '';
  const skipped = e && occDate ? (e.skipDates || []).includes(occDate) : false;
  const showSkip = e && M.isRepeating(e) && occDate && occDate !== e.date;
  const isAncianos = v.category === 'ancianos';
  const EF = M.eventFields(v.category);
  const sh = !!v.sharedId, owner = !sh || store.isSharedOwner(v);
  const others = sh ? (v.members || []).filter(u => u !== account.user?.uid).map(u => v.memberNames?.[u] || 'otra cuenta') : [];
  open({
    title: e ? (M.isAssignment(e) ? 'Editar asignación' : 'Editar evento') : src ? 'Duplicar evento' : v.category === 'asignacion' ? 'Nueva asignación' : 'Nuevo evento', back, focus: e ? null : '#title',
    body: `${sh ? `<p class="shared-note">👥 ${owner ? `Lo compartes con <b>${esc(others.join(', '))}</b>` : `Te lo compartió <b>${esc(v.ownerName || 'otra cuenta')}</b>`}. ${owner ? 'Solo tú puedes cambiarlo o borrarlo; los demás lo ven y marcan su ✓.' : 'Solo quien lo creó puede cambiarlo. Si algo está mal, avísale. Puedes quitarlo de tu agenda: a los demás no se les borra.'}${v.updatedByName && v.updatedBy !== account.user?.uid ? ` <span class="hint">Último cambio: ${esc(v.updatedByName)}.</span>` : ''}</p>` : ''}
      ${formTag('event', e?.id)}${owner ? '' : '<fieldset disabled class="ro">'}
      ${fld('Título', `<input id="title" name="title" required maxlength="120" value="${esc(v.title)}" placeholder="Ej. Reunión de entre semana">`, 'title')}
      ${fld('Tipo', typeSelect('category', M.eventCats(v.category), v.category, 'events', M.CATEGORIAS), 'category')}
      ${typeOtro('category', 'Ej. Reunión de circuito')}
      <div id="asg-box" class="asg-box" ${v.category === 'asignacion' ? '' : 'hidden'}>
        ${fld('¿Qué asignación es?', `<select id="asg" name="asg">${M.ASG_TYPES.map(x => `<option ${x === (v.asg || M.ASG_TYPES[0]) ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`, 'asg')}
        ${fld('Avisarme para prepararla', `<select id="prep" name="prep">${M.PREP_DAYS.map(([n, t]) => `<option value="${n}" ${n === (Number(v.prep) || 0) ? 'selected' : ''}>${t}</option>`).join('')}</select>`, 'prep')}
        <p class="hint">Escribe el tema o la referencia en «Tema sugerido». Te aparece en Hoy y en el resumen de la mañana desde que empieza el tiempo de preparación.</p>
      </div>
      ${fld('Fecha', `<input id="date" name="date" type="date" required value="${esc(v.date)}">`, 'date')}
      <div class="two">
        ${fld('Empieza', `<input id="time" name="time" type="time" value="${esc(v.time || '')}">`, 'time')}
        ${fld('Termina', `<input id="endTime" name="endTime" type="time" value="${esc(v.endTime || '')}">`, 'endTime')}
      </div>
      ${fld('Lugar', `<input id="place" name="place" maxlength="120" value="${esc(v.place || '')}" placeholder="Salón, dirección o enlace">`, 'place')}
      <div class="f"><span class="lbl">Color <span class="hint">(como en tu calendario impreso)</span></span>
        <div class="colorpick" role="radiogroup" aria-label="Color del evento">${M.EVENT_COLORS.map(([c, n]) => `<label title="${n}"><input type="radio" name="color" value="${c}" ${(v.color || '') === c ? 'checked' : ''}><span style="--sw:${c || M.catOf(v.category).c}" class="${c ? '' : 'auto'}">${c ? '' : 'A'}</span><em>${n}</em></label>`).join('')}</div></div>
      <div class="f" id="theme-box" ${EF.theme || v.theme ? '' : 'hidden'}><label for="theme" id="theme-lbl">${esc(EF.themeLabel)} <span class="hint">(opcional)</span></label>
        <input id="theme" name="theme" maxlength="200" value="${esc(v.theme || '')}" placeholder="${esc(EF.themePh)}"></div>
      ${owner ? '' : '<div hidden>'}
      <div class="f" id="companion-single" ${isAncianos || !(EF.companion || v.companionId) ? 'hidden' : ''}>
        <label for="companionId" id="companion-lbl">${esc(EF.companionLabel)}</label>
        ${peopleSelect('companionId', v.companionId, 'Nadie')}
      </div>
      <div class="f" id="companion-group" ${isAncianos ? '' : 'hidden'}>
        <span class="lbl">Quiénes participan</span>
        ${pickList('Grupos', sortedGroups(), 'companionGroupIds', v.companionGroupIds || [], g => esc(g.name))}
        <p class="hint pick-h">Personas</p>${personPick('companionPersonIds', sortedPeople(), v.companionPersonIds || [], null, 'checkbox', { lazy: true })}
      </div>
      ${owner ? '' : '</div>'}
      ${fld('Repetición', `<select id="repeat" name="repeat">${options(M.REPEATS, v.repeat || 'none')}</select>`, 'repeat')}
      <div class="f" id="repeat-days" ${v.repeat === 'days' ? '' : 'hidden'}><span class="lbl">¿Qué días?</span>
        <div class="daypick">${M.REPEAT_DAYS.map(([n, t]) => `<label><input type="checkbox" name="days" value="${n}" ${(v.days || []).includes(n) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>
      <div class="f" id="routine-box" ${M.isRepeating(v) ? '' : 'hidden'}>
        <label class="check"><input type="checkbox" id="routine" name="routine" ${M.isRoutine(v) ? 'checked' : ''} ${typeof v.routine === 'boolean' ? 'data-set="1"' : ''}> 🔔 Es una rutina: pregúntame si ya la hice</label>
        <p class="hint">Si no la marcas como hecha, te llega «¿Ya lo hiciste?» media hora después de que termina y un último aviso a las 9:00 p. m. (texto diario, lectura, estudio…).</p>
      </div>
      ${fld('Notas', `<textarea id="notes" name="notes" rows="3">${esc(v.notes || '')}</textarea>`, 'notes')}
      ${owner ? '' : '</fieldset>'}
      ${isCloud && owner && M.featureOn('agenda.compartir') ? `<div class="f" id="share-box"><span class="lbl">Compartir con <span class="hint">(otras cuentas de la app)</span></span><p class="hint">Cargando cuentas…</p></div>` : ''}
    </form>
    ${src ? '<p class="hint pad-top">Es una copia: cambia lo que haga falta y guarda. El original no se toca.</p>' : ''}
    ${showSkip && !skipped && owner ? `<button type="button" class="btn pad-top" data-a="occ-edit" data-id="${esc(e.id)}" data-date="${esc(occDate)}">✏️ Cambiar solo el ${fmtShort(occDate)}</button>` : ''}
    ${showSkip && owner ? `<button type="button" class="btn ghost pad-top" data-a="${skipped ? 'unskip-occ' : 'skip-occ'}" data-id="${esc(e.id)}" data-date="${esc(occDate)}">${skipped ? `Restaurar el ${fmtShort(occDate)}` : `Cancelar solo el ${fmtShort(occDate)}`}</button>` : ''}
    ${e ? `<button type="button" class="btn ghost pad-top" data-a="ev-dup" data-id="${esc(e.id)}">⧉ Duplicar evento</button>` : ''}`,
    actions: owner ? foot('events', e?.id)
      : `<button type="button" class="btn ghost danger" data-a="delete" data-col="events" data-id="${esc(e.id)}">Quitar de mi agenda</button>`,
  });
  if (src || preset.category) { const c = document.getElementById('category'); if (c) c.dataset.manual = '1'; }   // el tipo ya viene elegido
  if (isCloud && owner && M.featureOn('agenda.compartir')) loadShareBox(v);
}

// «Es una rutina»: mientras no la toques, se marca sola según la repetición, el tipo y el nombre del evento
export function routineAuto(form) {
  const box = document.getElementById('routine-box'), cb = form?.querySelector('#routine');
  if (!box || !cb) return;
  const val = n => form.querySelector(`[name="${n}"]`)?.value || '';
  const repeat = val('repeat') || 'none';
  box.hidden = repeat === 'none';
  if (cb.dataset.set) return;
  const prev = form.dataset.id ? store.get('events', form.dataset.id) : null;
  cb.checked = M.routineDefault({ repeat, category: val('category'), title: val('title'), doneLog: prev?.doneLog, congreAuto: prev?.congreAuto });
}

// «Tipo» según el título (evento nuevo): mientras no lo elijas tú, «Visita de pastoreo» → Pastoreo, etc.
const CAT_WORDS = [
  ['pastoreo', /pastoreo/],
  ['familia', /adoracion (en|de la) familia|noche de adoracion/],
  ['ancianos', /ancianos/],
  ['asignacion', /asignacion|discurso|lectura de la biblia (en|de) (la )?reunion/],
  ['estudio', /estudio|lectura|texto diario|texto del dia|examinando las escrituras/],
  ['predicacion', /predicacion|predicar|servicio/],
  ['reunion', /reunion/],
];
export function categoryAuto(form) {
  const sel = form?.querySelector('#category');
  if (!sel || sel.dataset.manual || form.dataset.id) return;
  const t = norm(form.querySelector('#title')?.value || '');
  const hit = CAT_WORDS.find(([k, re]) => re.test(t) && [...sel.options].some(o => o.value === k));
  if (!hit || sel.value === hit[0]) return;
  sel.value = hit[0];
  sel.dataset.autoing = '1';   // que el cambio no cuente como elegido a mano
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  delete sel.dataset.autoing;
}

// Cambiar solo un día de un evento que se repite: ese día se salta en la serie y se crea un evento suelto
// para esa fecha (si la serie está compartida, la copia también se comparte con las mismas personas).
export function occEdit(id, date) {
  const e = store.get('events', id);
  if (!e) return;
  const copy = { ...copyOf(e), id: uid(), date, repeat: 'none', days: [], skipDates: [], exceptionOf: e.sharedId || e.id };
  store.upsert('events', { ...e, skipDates: [...new Set([...(e.skipDates || []), date])].sort() });
  let newId = copy.id;
  if (e.sharedId && isCloud) {
    const others = (e.members || []).filter(u => u !== account.user?.uid);
    const made = store.shareEvent(copy, others, e.memberNames || {});
    if (made) newId = made.id;
  } else store.upsert('events', copy);
  toast(`Ahora cambia lo que quieras del ${fmtShort(date)}; las demás fechas siguen igual`);
  setTimeout(() => eventSheet(newId), 50);
}

// ───── Mover o cambiar la duración en la vista Semana (arrastrando) ─────
let pendingMove = null, afterMove = null;
const weekdayOf = iso => new Date(`${iso}T12:00:00`).getDay();
const diffD = (a, b) => Math.round((new Date(`${a}T12:00:00`) - new Date(`${b}T12:00:00`)) / 86400000);
export function calMove(c, redraw) {
  afterMove = redraw;
  const time = hhmm(c.start);
  if (c.kind === 'meeting') {
    const m = store.get('meetings', c.id);
    if (!m) return;
    store.upsert('meetings', { ...m, date: c.toDate, time });
    return toast(`Reunión movida al ${fmtShort(c.toDate)}, ${fmtTime12(time)}`, 'Deshacer', () => store.upsert('meetings', m));
  }
  const e = store.get('events', c.id);
  if (!e) return;
  const end = e.endTime || c.resized ? hhmm(c.end) : '';
  if (!M.isRepeating(e)) {
    store.upsert('events', { ...e, date: c.toDate, time, endTime: end });
    return toast(c.resized ? 'Duración cambiada' : `Movido al ${fmtShort(c.toDate)}, ${fmtTime12(time)}`, 'Deshacer', () => store.upsert('events', e));
  }
  pendingMove = { c, time, end };
  const dayChanged = c.toDate !== c.fromDate;
  open({
    title: c.resized ? 'Cambiar la duración' : 'Mover evento',
    body: `<p><b>${esc(e.title)}</b> se repite (${esc(M.repeatText(e))}). ¿Qué quieres cambiar?</p>
      <p class="hint">Nuevo horario: ${dayChanged ? `${fmtShort(c.toDate)}, ` : ''}${fmtTime12(time)}${end ? ` – ${fmtTime12(end)}` : ''}</p>
      <div class="stack pad">
        <button type="button" class="btn primary" data-a="cal-move-one">Solo el ${fmtShort(c.occ)}</button>
        <button type="button" class="btn" data-a="cal-move-all">Todas las fechas</button>
      </div>`,
    actions: '<button type="button" class="btn ghost" data-a="cal-move-cancel">Cancelar</button>',
  });
}
const fmtTime12 = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`; };
export function calMoveCancel() { pendingMove = null; close(); afterMove?.(); }
export function calMoveApply(all) {
  const pm = pendingMove; pendingMove = null;
  close();
  if (!pm) return;
  const { c, time, end } = pm;
  const e = store.get('events', c.id);
  if (!e) return afterMove?.();
  if (all) {
    const delta = diffD(c.toDate, c.fromDate);
    const next = { ...e, time, endTime: end };
    if (delta) {
      if (e.repeat === 'days') { const from = weekdayOf(c.fromDate), to = weekdayOf(c.toDate); next.days = [...new Set((e.days || []).map(d => (d === from ? to : d)))]; }
      else if (e.repeat !== 'daily') next.date = addDays(e.date, delta);
    }
    store.upsert('events', next);
    toast('Cambiado en todas las fechas', 'Deshacer', () => store.upsert('events', e));
  } else {
    const copy = { ...copyOf(e), id: uid(), date: c.toDate, time, endTime: end, repeat: 'none', days: [], skipDates: [], exceptionOf: e.sharedId || e.id };
    store.upsert('events', { ...e, skipDates: [...new Set([...(e.skipDates || []), c.occ])].sort() });
    let made = copy;
    if (e.sharedId && isCloud) made = store.shareEvent(copy, (e.members || []).filter(u => u !== account.user?.uid), e.memberNames || {}) || copy;
    else store.upsert('events', copy);
    toast(`Solo el ${fmtShort(c.occ)} cambió`, 'Deshacer', () => { store.remove('events', made.id); store.upsert('events', e); });
  }
  afterMove?.();
}

// ───── Plantillas de semana: guarda tu semana y aplícala a otra con un toque ─────
let tplCtx = { start: '', span: 7 };
export function weekTemplates(start, span) {
  const monday = M.mondayOf(start);
  tplCtx = { start: monday, span: 7 };
  const list = M.profile().weekTemplates || [];
  open({
    title: 'Plantillas de semana',
    body: `<p class="hint">Guarda cómo es una semana (sus eventos, con día y hora) y aplícala a otra semana cuando la necesites: por ejemplo tu «semana normal», una semana de asamblea o la visita del superintendente. Al aplicar solo se agrega lo que falta; no se repite lo que ya está.</p>
      ${list.length ? `<div class="mini-list">${list.map(t => `<div class="mini-row"><span class="grow"><strong>${esc(t.name)}</strong><span class="meta">${t.items.length} eventos</span></span>
        <span class="ag-btns"><button type="button" class="btn small primary" data-a="wk-tpl-apply" data-id="${esc(t.id)}">Aplicar a la semana del ${fmtShort(monday)}</button><button type="button" class="icon-btn" data-a="wk-tpl-del" data-id="${esc(t.id)}" aria-label="Borrar plantilla">${ic('x', 'sm')}</button></span></div>`).join('')}</div>` : '<p class="hint">Aún no tienes plantillas.</p>'}
      <h3 class="sub-h">Guardar la semana del ${fmtShort(monday)}</h3>
      <div class="log-add"><input id="wk-tpl-name" maxlength="60" placeholder="Nombre (ej. Semana normal)" aria-label="Nombre de la plantilla"><button type="button" class="btn" data-a="wk-tpl-save">Guardar</button></div>`,
    actions: '<button type="button" class="btn primary" data-a="sheet-close">Listo</button>',
  });
}
const weekItems = monday => Array.from({ length: 7 }, (_, d) => ({ d, iso: addDays(monday, d) }))
  .flatMap(({ d, iso }) => M.agendaFor(iso).events.map(e => ({ d, title: e.title, category: e.category, time: e.time || '', endTime: e.endTime || '', place: e.place || '', notes: e.notes || '', theme: e.theme || '', color: e.color || '' })));
export function weekTemplateSave() {
  const input = document.getElementById('wk-tpl-name');
  const name = (input?.value || '').trim();
  if (!name) return input?.focus();
  const items = weekItems(tplCtx.start);
  if (!items.length) return toast('Esta semana no tiene eventos para guardar');
  const list = (M.profile().weekTemplates || []).filter(t => norm(t.name) !== norm(name));
  store.upsert('profile', { ...M.profile(), id: 'me', weekTemplates: [...list, { id: uid(), name, items }] });
  toast(`Plantilla «${name}» guardada (${items.length} eventos)`);
  weekTemplates(tplCtx.start);
}
export function weekTemplateApply(id) {
  const t = (M.profile().weekTemplates || []).find(x => x.id === id);
  if (!t) return;
  const created = [];
  t.items.forEach(it => {
    const date = addDays(tplCtx.start, it.d);
    const exists = M.agendaFor(date).events.some(e => norm(e.title) === norm(it.title) && (e.time || '') === it.time);
    if (exists) return;
    const { d, ...rest } = it;
    created.push(store.upsert('events', { ...rest, id: uid(), date, repeat: 'none', days: [], skipDates: [], companionId: '', companionGroupIds: [], companionPersonIds: [] }));
  });
  close();
  toast(created.length ? `${created.length} eventos agregados a la semana del ${fmtShort(tplCtx.start)}` : 'Esa semana ya tiene todo lo de la plantilla',
    created.length ? 'Deshacer' : undefined, () => created.forEach(e => store.remove('events', e.id)), 9000);
}
export function weekTemplateDelete(id) {
  store.upsert('profile', { ...M.profile(), id: 'me', weekTemplates: (M.profile().weekTemplates || []).filter(x => x.id !== id) });
  weekTemplates(tplCtx.start);
}

// ───── Compartir varios eventos a la vez ─────
let bulkShareIds = [], bulkShareDone = null;
export async function bulkShareSheet(ids, done) {
  bulkShareIds = ids.filter(id => { const e = store.get('events', id); return e && (!e.sharedId || store.isSharedOwner(e)); });
  bulkShareDone = done;
  const skipped = ids.length - bulkShareIds.length;
  if (!bulkShareIds.length) return toast('Esos eventos te los compartieron; solo quien los creó puede compartirlos con otros');
  open({
    title: `Compartir ${bulkShareIds.length} ${bulkShareIds.length === 1 ? 'evento' : 'eventos'}`,
    body: `<p class="hint">Marca con quién. Si alguno ya estaba compartido, se suman estas personas.${skipped ? ` Se omiten ${skipped} que te compartieron otros.` : ''}</p><div id="bulk-share-list"><p class="hint">Cargando cuentas…</p></div>`,
    actions: `<button type="button" class="btn ghost" data-a="sheet-close">Cancelar</button><button type="button" class="btn primary" data-a="bulk-share-go">Compartir</button>`,
  });
  let list = [];
  try { list = await store.listMembers(); } catch (err) { console.warn(err); }
  const box = document.getElementById('bulk-share-list');
  if (!box) return;
  box.innerHTML = list.length ? `<div class="stack">${list.map(m => `<label class="check"><input type="checkbox" name="bulkShare" value="${esc(m.uid)}" data-name="${esc(m.name)}"> ${esc(m.name)}</label>`).join('')}</div>`
    : '<p class="hint">Aún no hay otras cuentas aprobadas (o no han abierto la app desde la versión 4.1).</p>';
}
export function bulkShareGo() {
  const boxes = [...document.querySelectorAll('input[name="bulkShare"]')];
  const chosen = boxes.filter(b => b.checked).map(b => b.value);
  if (!chosen.length) return toast('Marca al menos una persona');
  const names = Object.fromEntries(boxes.map(b => [b.value, b.dataset.name || '']));
  let n = 0;
  bulkShareIds.forEach(id => {
    const e = store.get('events', id);
    if (!e) return;
    const before = (e.members || []).filter(u => u !== account.user?.uid);
    const all = [...new Set([...before, ...chosen])];
    if (e.sharedId && all.length === before.length) return;
    store.shareEvent(e, all, { ...(e.memberNames || {}), ...names });
    n++;
  });
  close();
  toast(n ? `${n} ${n === 1 ? 'evento compartido' : 'eventos compartidos'} con ${chosen.map(u => names[u]).join(', ')}` : 'Ya estaban compartidos con esas personas');
  bulkShareDone?.();
}

// Lista de cuentas para compartir (solo nombres). Las ya elegidas salen marcadas.
async function loadShareBox(v) {
  const box = document.getElementById('share-box');
  let list = [], fail = '';
  try { list = await store.listMembers(); } catch (err) { console.warn(err); fail = err?.code || 'error'; }
  if (!box.isConnected) return;
  if (fail) {
    box.innerHTML = `<span class="lbl">Compartir con</span><p class="hint warn">${fail === 'permission-denied'
      ? 'Todavía no se publicaron las reglas nuevas de la base de datos. En la computadora ejecuta <code>firebase deploy --only firestore</code> y luego pide a las otras cuentas que cierren y vuelvan a abrir la app.'
      : 'No se pudo cargar la lista de cuentas. Revisa tu conexión e inténtalo de nuevo.'}</p>`;
    return;
  }
  const chosen = new Set(v.members || []);
  box.innerHTML = `<span class="lbl">Compartir con <span class="hint">(otras cuentas de la app)</span></span>
    ${list.length ? `<div class="stack">${list.map(m => `<label class="check"><input type="checkbox" name="shareWith" value="${esc(m.uid)}" data-name="${esc(m.name)}" ${chosen.has(m.uid) ? 'checked' : ''}> ${esc(m.name)}</label>`).join('')}</div>
      <input type="hidden" name="shareLoaded" value="1">
      <p class="hint">Le aparecerá en su Agenda y podrá cambiarlo; si tiene los avisos activos, le llega un aviso.</p>`
      : '<p class="hint">Aún no hay otras cuentas aprobadas (o no han abierto la app desde esta versión).</p>'}`;
}

function saveEvent(id, r, form) {
  const category = M.resolveType(r.category, r.categoryOtro, M.CATEGORIAS);
  if (category === null) { toast('Escribe el tipo de evento'); return; }
  rememberType('events', category, M.CATEGORIAS);
  const prev = id ? store.get('events', id) : {};
  const companionGroupIds = new FormData(form).getAll('companionGroupIds');
  const companionPersonIds = new FormData(form).getAll('companionPersonIds');
  const days = new FormData(form).getAll('days').map(Number);
  if (r.repeat === 'days' && !days.length) { toast('Marca al menos un día'); return; }
  const item = { ...prev, id: id || uid(), title: r.title, category, date: r.date, time: r.time, endTime: r.endTime, place: r.place, companionId: r.companionId, companionGroupIds, companionPersonIds, repeat: r.repeat, days: r.repeat === 'days' ? days : [], color: r.color || '', notes: r.notes, theme: (r.theme || '').trim(), skipDates: prev.skipDates || [] };
  if (category === 'asignacion') { item.asg = r.asg || ''; item.prep = Number(r.prep) || 0; }
  const fd = new FormData(form);
  // Rutina («pregúntame si ya la hice»): se guarda solo si la elegiste o si es distinta de lo que la app decidiría sola
  if (M.isRepeating(item)) {
    const want = fd.has('routine');
    const box = form.querySelector('#routine');
    if (typeof prev.routine === 'boolean' || box?.dataset.set || want !== M.routineDefault({ ...item, routine: undefined })) item.routine = want;
    else delete item.routine;
  }
  if (isCloud && fd.get('shareLoaded') && (!prev.sharedId || store.isSharedOwner(prev))) {
    const chosen = fd.getAll('shareWith');
    const names = Object.fromEntries([...form.querySelectorAll('input[name="shareWith"]')].map(i => [i.value, i.dataset.name || '']));
    const before = (prev.members || []).filter(u => u !== account.user?.uid).sort().join();
    if (!prev.sharedId && !chosen.length) store.upsert('events', item);
    else if (prev.sharedId && chosen.slice().sort().join() === before) store.upsert('events', item);
    else {
      store.shareEvent(item, chosen, names);
      toast(chosen.length ? `Compartido con ${chosen.map(u => names[u]).join(', ')}` : 'Ya no se comparte: quedó solo en tu agenda');
    }
  } else store.upsert('events', item);
  hooks.eventSaved?.(r.date);
  closeOrBack();
}

// Cancela o restaura una sola ocurrencia de un evento que se repite
export function toggleSkipOccurrence(id, date) {
  const e = store.get('events', id);
  if (!e) return;
  store.upsert('events', { ...e, skipDates: M.toggleSkip(e, date) });
  closeOrBack();
}

// ───────────── Responsables de una tarea (casillas) ─────────────
// «Yo» + tus Personas como casillas, y un campo para quienes aún no están en Personas.
// Se guarda: responsibleIds (de Personas), responsibles (nombres, para mostrar) y mine (si te toca a ti).

// Separa los nombres de un acuerdo en: tú, personas de tu lista y nombres que aún no están guardados
function splitResponsibles(v) {
  const ids = new Set(v.responsibleIds || []);
  const others = [];
  (v.responsibles || []).forEach(n => {
    const hit = M.resolveName(n);
    if (hit?.isMe) return;
    if (hit?.id) ids.add(hit.id); else if (!others.some(o => norm(o) === norm(n))) others.push(n);
  });
  return { me: M.isMineTask(v), ids: [...ids], others };
}

function responsiblesHtml(st) {
  const meName = M.profile().myName || data.people.find(p => p.isMe)?.name || '';
  const people = sortedPeople().filter(p => !p.isMe)
    .sort((a, b) => (st.ids.includes(b.id) ? 1 : 0) - (st.ids.includes(a.id) ? 1 : 0));   // los marcados primero
  return `<div class="checklist resp">
      <label class="check"><input type="checkbox" name="respMe" ${st.me ? 'checked' : ''}> <span><b>Yo</b>${meName ? ` <span class="hint">${esc(meName)}</span>` : ''}</span></label>
    </div>
    ${people.length ? personPick('respPerson', people, st.ids, null, 'checkbox', { lazy: true }) : ''}
    <input id="respOther" name="respOther" maxlength="160" value="${esc(st.others.join(', '))}" placeholder="Otros que no están en Personas (separa con coma)" aria-label="Otros responsables">
    ${st.others.length ? `<p class="hint resp-add">Agregar a Personas: ${st.others.map(n => `<button type="button" class="link sm" data-a="resp-add-person" data-name="${esc(n)}">+ ${esc(n)}</button>`).join('')}</p>` : ''}
    <p class="hint">Si no marcas a nadie, la tarea es tuya. Si marcas a otros y no a ti, la supervisas.</p>`;
}

// Estado actual de las casillas (para redibujarlas sin perder lo marcado)
function readResponsibles(form) {
  const fd = new FormData(form);
  return {
    me: fd.get('respMe') === 'on',
    ids: fd.getAll('respPerson'),
    others: String(fd.get('respOther') || '').split(',').map(x => x.trim()).filter(Boolean),
  };
}

// Guarda en Personas a un responsable escrito a mano y lo deja marcado
export function responsibleAddPerson(name) {
  const form = document.getElementById('f');
  const box = document.getElementById('resp-box');
  if (!form || !box || !name) return;
  const st = readResponsibles(form);
  let p = data.people.find(x => norm(x.name) === norm(name));
  if (!p) p = store.upsert('people', { id: uid(), name, role: '', phone: '', address: '', notes: '', groupIds: [] });
  st.ids = [...new Set([...st.ids, p.id])];
  st.others = st.others.filter(o => norm(o) !== norm(name));
  box.innerHTML = responsiblesHtml(st);
  refreshPersonSelects(form);
  toast(`${name} se agregó a Personas`);
}

// Guarda en Personas a la persona a atender que venía de un acuerdo y la deja elegida
export function subjectAddPerson(name) {
  const form = document.getElementById('f');
  if (!form || !name) return;
  let p = data.people.find(x => norm(x.name) === norm(name));
  if (!p) p = store.upsert('people', { id: uid(), name, role: '', phone: '', address: '', notes: '', groupIds: [] });
  refreshPersonSelects(form, p.id);
  document.getElementById('subject-add')?.remove();
  toast(`${name} se agregó a Personas`);
}

// Vuelve a llenar las listas de personas del formulario (tras agregar a alguien)
function refreshPersonSelects(form, selectPersonId) {
  ['personId', 'companionId'].forEach(id => {
    const sel = form.querySelector(`#${id}`);
    if (!sel) return;
    const cur = id === 'personId' && selectPersonId ? selectPersonId : sel.value;
    sel.outerHTML = peopleSelect(id, cur, id === 'personId' ? 'Sin persona' : 'Nadie');
  });
}

// ───────────── Tarea (con seguimiento) ─────────────

export function taskSheet(id, preset = {}, back) {
  const t = id ? store.get('tasks', id) : null;
  if (t?.assignedFrom) return assignedSheet(id, back);
  if (t?.sharedItemId) return sharedItemSheet(t.sharedItemId, back || null);   // 👥 compartida por otra cuenta: se ve y se comenta
  const v = t || { title: preset.title || '', kind: preset.kind || 'visita', personId: preset.personId || '', companionId: '', due: preset.due || '', dueTime: '', status: 'pendiente', notes: preset.notes || '', log: [], meetingId: preset.meetingId || '', fromAgreement: preset.fromAgreement || '', responsibles: preset.responsibles || [], responsibleIds: preset.responsibleIds || [], mine: preset.mine !== false, repeat: preset.repeat || '', repeatEvery: '', repeatUntil: '', repeatTimes: '', deptId: preset.deptId || '' };
  const meeting = v.meetingId ? store.get('meetings', v.meetingId) : null;
  const meetings = [...data.meetings].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const meetingSelect = `<select id="meetingId" name="meetingId"><option value="">Ninguna</option>${meetings.map(m => `<option value="${esc(m.id)}" ${m.id === v.meetingId ? 'selected' : ''}>${esc(m.title)} — ${fmtShort(m.date)}</option>`).join('')}</select>`;

  const log = t ? `<section class="log"><h3 class="sub-h">Seguimiento</h3>
      ${(t.log || []).length
        ? `<ul>${[...t.log].reverse().map(logLine).join('')}</ul>`
        : '<p class="hint">Aún no hay anotaciones. Registra aquí cada avance.</p>'}
      <div class="log-add"><input id="log-text" maxlength="240" placeholder="Anota un avance" aria-label="Nuevo seguimiento"><button type="button" class="btn" data-a="log-add" data-id="${esc(t.id)}">Agregar</button></div>
    </section>` : '<p class="hint">Guarda la tarea para empezar a anotar seguimientos.</p>';

  open({
    title: t ? 'Editar tarea' : 'Nueva tarea', back, focus: t ? null : '#title',
    body: `${formTag('task', t?.id)}
      <input type="hidden" name="fromAgreement" value="${esc(v.fromAgreement || '')}">
      ${fld('¿Qué hay que hacer?', `<input id="title" name="title" required maxlength="140" value="${esc(v.title)}" placeholder="Ej. Visitar a la hermana Rosa">`, 'title')}
      <div class="two">
        ${fld('Tipo', typeSelect('kind', M.KINDS, v.kind, 'tasks'), 'kind')}
        ${fld('Estado', `<select id="status" name="status">${options(M.STATUS, v.status)}</select>`, 'status')}
      </div>
      ${typeOtro('kind', 'Ej. Estudio con la familia')}
      <div class="f"><span class="lbl">Prioridad</span><div class="seg four three prio-pick" role="radiogroup" aria-label="Prioridad">${Object.entries(M.PRIORITIES).map(([k, n]) => `<label><input type="radio" name="priority" value="${esc(k)}" ${k === M.taskPrio(v) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
        <p class="hint">Las de baja prioridad quedan al final de la lista.</p></div>
      ${fld('Persona a atender', peopleSelect('personId', v.personId, 'Sin persona'), 'personId')}
      ${!t && preset.subjectName && !v.personId ? `<p class="hint" id="subject-add">${esc(preset.subjectName)} no está en tus Personas. <button type="button" class="link sm" data-a="subject-add-person" data-name="${esc(preset.subjectName)}">Agregarla y elegirla</button></p>` : ''}
      ${fld('Persona que me acompaña', peopleSelect('companionId', v.companionId, 'Nadie'), 'companionId')}
      <div class="f"><span class="lbl">Responsables</span><div id="resp-box">${responsiblesHtml(splitResponsibles(v))}</div></div>
      ${isCloud ? `<div class="f" id="send-box">${sendBoxHtml(v, preset.sendTo)}</div>` : ''}
      ${deptChoice(v)}
      <div class="two">
        ${fld('Fecha límite', `<input id="due" name="due" type="date" value="${esc(v.due || '')}">`, 'due')}
        ${fld('Hora', `<input id="dueTime" name="dueTime" type="time" value="${esc(v.dueTime || '')}">`, 'dueTime')}
      </div>
      ${fld('🔁 Repetir', `<select id="repeat" name="repeat">${options(M.TASK_REPEATS, v.repeat || '')}</select>`, 'repeat')}
      <div id="repeat-box" ${v.repeat ? '' : 'hidden'}>
        <div id="repeat-every" ${v.repeat === 'dias' ? '' : 'hidden'}>${fld('¿Cada cuántos días?', `<input id="repeatEvery" name="repeatEvery" type="number" min="1" max="365" value="${esc(v.repeatEvery || 10)}">`, 'repeatEvery')}</div>
        ${fld('🔚 Hasta cuándo', `<select id="repeatEnd" name="repeatEnd">${options(M.REPEAT_ENDS, M.repeatEnd(v))}</select>`, 'repeatEnd')}
        <div id="repeat-until" ${M.repeatEnd(v) === 'fecha' ? '' : 'hidden'}>${fld('Última fecha', `<input id="repeatUntil" name="repeatUntil" type="date" value="${esc(v.repeatUntil || '')}">`, 'repeatUntil')}</div>
        <div id="repeat-times" ${M.repeatEnd(v) === 'veces' ? '' : 'hidden'}>${fld('¿Cuántas veces más? (contando esta)', `<input id="repeatTimes" name="repeatTimes" type="number" min="1" max="99" value="${esc(v.repeatTimes || 2)}">`, 'repeatTimes')}</div>
      </div>
      <p class="hint" id="repeat-hint" ${v.repeat ? '' : 'hidden'}>${v.repeat ? `${esc(M.repeatLabel(v.repeat, v.due, v))}. Al marcarla como hecha se crea la siguiente.` : ''}</p>
      ${t && t.repeat && !t.repeatDone && t.status !== 'hecha' ? `<p class="hint"><button type="button" class="link sm" data-a="skip-task" data-id="${esc(t.id)}">⏭ Esta vez no: saltar a la siguiente</button></p>` : ''}
      ${repHist(t)}
      ${fld('Notas', `<textarea id="notes" name="notes" rows="3">${esc(v.notes || '')}</textarea>${micButton('notes')}`, 'notes')}
      ${meetings.length ? fld('Viene de la reunión…', meetingSelect, 'meetingId') : ''}
      ${v.fromAgreement && meeting ? `<p class="hint">Sale de un acuerdo de «${esc(meeting.title)}».</p>` : ''}
    </form>${log}${t ? shareBlock('tasks', t) : ''}`,
    actions: foot('tasks', t?.id),
  });
  // Al marcar responsables, se actualiza a quién se le puede enviar
  const f = document.getElementById('f');
  // Departamento: si no lo has elegido, se propone el único donde los responsables son encargados
  const deptSel = f?.querySelector('#deptId');
  if (deptSel) {
    let touched = !!v.deptId || !!v.deptNone;
    const hint = f.querySelector('#dept-guess');
    deptSel.addEventListener('change', () => { touched = true; if (hint) hint.hidden = true; });
    f.addEventListener('change', e => {
      if (touched || (e.target.name !== 'respPerson' && e.target.name !== 'respMe')) return;
      const g = M.guessDept(readResponsibles(f).ids);
      deptSel.value = g ? g.id : '';
      if (hint) { hint.hidden = !g; hint.textContent = g ? `Se eligió «${g.name}» porque el responsable lo atiende. Puedes cambiarlo.` : ''; }
    });
  }
  if (f && isCloud && !v.assignedId) f.addEventListener('change', e => { if (e.target.name === 'respPerson' || e.target.name === 'respMe') { const box = document.getElementById('send-box'); const cur = f.querySelector('#sendTo')?.value || ''; if (box) box.innerHTML = sendBoxHtml({ ...v, responsibleIds: readResponsibles(f).ids }, cur); } });
  if (isCloud && !store.cachedMembers()) store.listMembers().catch(() => {});
}

// «Mover a…»: elegir otro departamento para una tarea (al tocar ⠿ sin arrastrar, o con el teclado)
export function taskMoveSheet(id) {
  const t = store.get('tasks', id);
  if (!t) return;
  const cur = M.taskDeptOf(t).d?.id || '';
  const btn = (k, name, depth = 0, icon = '') => `<button type="button" class="move-opt ${k === cur ? 'is-cur' : ''}" data-a="task-move" data-id="${esc(id)}" data-v="${esc(k)}" ${k === cur ? 'aria-current="true"' : ''} style="--d:${Math.min(depth, 4)}">${icon ? `<span class="org-ic">${ic(icon, 'sm')}</span>` : ''}<span>${esc(name)}</span>${k === cur ? '<small>Está aquí</small>' : ''}</button>`;
  open({
    title: 'Mover a otro departamento',
    body: `<p class="hint">«${esc(t.title)}»</p>
      <div class="move-list">${M.taskDeptChoices().map(x => btn(x.d.id, x.d.name || 'Departamento', x.depth, x.d.ic || 'flag')).join('')}${btn('', 'Sin departamento')}</div>
      <p class="hint">También puedes arrastrar la tarea por su ⠿ hasta el departamento.</p>`,
  });
}

// Departamento que ejecuta la tarea (para agruparlas en Tareas). Sin departamentos, solo se conserva el que tenía.
function deptChoice(v) {
  const choices = M.taskDeptChoices();
  const cur = M.taskDept(v);
  if (!choices.length && !cur) return `<input type="hidden" name="deptId" value="${esc(v.deptId || '')}">`;
  const extra = cur && !choices.some(x => x.d.id === cur.id) ? `<option value="${esc(cur.id)}" selected>${esc(cur.name)}</option>` : '';
  // Sin elegir: se muestra ya puesto el de su responsable (al guardar queda fijo); si la pasaste a «Sin departamento», se respeta
  const guess = !v.deptId && !v.deptNone ? M.guessDept(v.responsibleIds) : null;
  const sel = v.deptId || guess?.id || '';
  const opts = choices.map(x => `<option value="${esc(x.d.id)}" ${x.d.id === sel ? 'selected' : ''}>${'\u2003'.repeat(Math.min(x.depth, 4))}${esc(x.d.name || 'Departamento')}</option>`).join('');
  return `${fld('🏢 Departamento que la ejecuta', `<select id="deptId" name="deptId"><option value="">Sin departamento</option>${extra}${opts}</select>`, 'deptId')}
      <p class="hint" id="dept-guess" ${guess ? '' : 'hidden'}>${guess ? `Se eligió «${esc(guess.name)}» porque el responsable lo atiende. Puedes cambiarlo.` : ''}</p>`;
}

// Devuelve la tarea con lo escrito en el formulario, o null si falta escribir el tipo
// Lo marcado en «Responsables» → lo que se guarda en la tarea
function responsiblesFrom(form) {
  const st = readResponsibles(form);
  const names = [...st.ids.map(id => M.person(id)?.name).filter(Boolean), ...st.others];
  const meName = M.profile().myName || data.people.find(p => p.isMe)?.name || 'Yo';
  return {
    responsibleIds: st.ids,
    responsibles: st.me && names.length ? [meName, ...names] : names,
    mine: st.me || !names.length,   // sin nadie marcado, la tarea es tuya
  };
}

function collectTask(form, id) {
  const r = formValues(form);
  const kind = M.resolveType(r.kind, r.kindOtro, M.KINDS);
  if (kind === null) return null;
  const prev = id ? store.get('tasks', id) : null;
  const t = { ...(prev || {}), id: id || uid(), title: r.title, kind, personId: r.personId, companionId: r.companionId, due: r.due, dueTime: r.due ? r.dueTime : '', status: r.status, notes: r.notes, meetingId: r.meetingId || '', fromAgreement: r.meetingId ? (r.fromAgreement || '') : '', ...responsiblesFrom(form), deptId: r.deptId ?? prev?.deptId ?? '', deptNone: form.querySelector('select#deptId') ? !r.deptId && !!M.guessDept(readResponsibles(form).ids) : !!prev?.deptNone, priority: r.priority || prev?.priority || 'normal', log: prev?.log || [], repeat: r.repeat || '' };
  t.doneAt = t.status === 'hecha' ? (prev?.doneAt || today()) : '';
  // Cada cuánto y hasta cuándo se repite (lo que no aplique se guarda vacío, para no dejar restos)
  const fin = t.repeat ? (r.repeatEnd || '') : '';
  t.repeatEvery = t.repeat === 'dias' ? Math.min(365, Math.max(1, Number(r.repeatEvery) || 10)) : '';
  t.repeatUntil = fin === 'fecha' ? (r.repeatUntil || '') : '';
  t.repeatTimes = fin === 'veces' ? Math.min(99, Math.max(1, Number(r.repeatTimes) || 1)) : '';
  return t;
}

// «La has hecho 7 veces · 5 a tiempo, 2 tarde · desde junio», siguiendo la cadena hacia atrás
function repHist(t) {
  if (!t || !t.repeat) return '';
  const txt = M.repeatHistoryText(M.repeatHistory(t));
  return txt ? `<p class="hint rep-hist">🔁 ${esc(txt)}</p>` : '';
}

function saveTask(id, form) {
  const t = collectTask(form, id);
  if (!t) { toast('Escribe el tipo de tarea'); return; }
  // Enviarla a la app de la otra persona (tendrá que aceptarla)
  const sendTo = String(new FormData(form).get('sendTo') || '');
  if (sendTo && !t.assignedId) {
    const p = data.people.find(x => x.accountUid === sendTo);
    Object.assign(t, { assignedId: store.newAssignedId(), assignTo: sendTo, assignToName: p?.name || p?.accountName || '', assignState: 'nueva' });
    toast(`Se le envió a ${p?.name || 'la otra cuenta'}: le llega para aceptarla`);
  }
  rememberType('tasks', t.kind, M.KINDS);
  const prev = id ? store.get('tasks', id) : null;
  const again = t.status === 'hecha' && prev?.status !== 'hecha' ? M.repeatNext(t, uid()) : null;
  if (again) t.repeatDone = true;
  // Si aquí la vuelves a abrir, deja de estar saltada y la siguiente que nació de ella sobra
  const sobra = prev?.status === 'hecha' && t.status !== 'hecha' ? M.repeatChild(prev) : null;
  if (prev?.status === 'hecha' && t.status !== 'hecha') { delete t.skipped; if (sobra) t.repeatDone = false; }
  store.upsert('tasks', t);
  if (sobra) { store.remove('tasks', sobra.id); toast(`Vuelve a estar pendiente. Se quitó la del ${fmtShort(sobra.due)}`); }
  if (again) { store.upsert('tasks', again); toast(`Hecha. La próxima queda para el ${fmtShort(again.due)}`); }
  closeOrBack();
}

// Agrega una línea de seguimiento sin perder lo que se estaba editando
export function addLog(id) {
  const form = document.getElementById('f');
  const input = document.getElementById('log-text');
  const text = input.value.trim();
  if (!form || !text) { input.focus(); return; }
  const t = collectTask(form, id);
  if (!t) { toast('Escribe el tipo de tarea'); return; }
  t.log = [...t.log, { d: today(), t: text }];
  if (t.status === 'pendiente') t.status = 'seguimiento';
  const saved = store.upsert('tasks', t);
  if (saved.personId) {
    const p = M.person(saved.personId);
    if (p) store.upsert('people', { ...p, lastContact: today() });
  }
  const b = backFn;
  taskSheet(id, {}, b);
  toast('Seguimiento anotado');
}

// ───────────── Persona ─────────────

export function personSheet(id, back) {
  const p = id ? store.get('people', id) : null;
  const v = p || { name: '', role: '', phone: '', address: '', notes: '', groupIds: [], photo: '' };
  const groups = sortedGroups();
  const mine = v.groupIds || [];
  open({
    title: p ? 'Editar persona' : 'Nueva persona', back, focus: p ? null : '#name',
    body: `${formTag('person', p?.id)}
      ${avatarPicker('photo', esc(initials(v.name || '?')), v.photo)}
      ${fld('Nombre', `<input id="name" name="name" required maxlength="100" value="${esc(v.name)}" autocapitalize="words">`, 'name')}
      <label class="check"><input type="checkbox" id="isMe" name="isMe" ${v.isMe ? 'checked' : ''}> Esta persona soy yo</label>
      ${fld('Hermano o hermana', `<select id="sex" name="sex">
        <option value="" ${!v.sex ? 'selected' : ''}>Sin indicar</option>
        <option value="h" ${v.sex === 'h' ? 'selected' : ''}>Hermano</option>
        <option value="m" ${v.sex === 'm' ? 'selected' : ''}>Hermana</option>
      </select><span class="hint">${M.isElder(v) || M.isMinisterial(v) ? 'Por sus privilegios, la app ya lo toma como hermano.' : 'Sirve para sugerir solo a quien le puede tocar cada parte del programa.'}</span>`, 'sex')}
      ${fld('Relación', `<input id="role" name="role" list="role-list" maxlength="60" value="${esc(v.role || '')}" placeholder="Ej. Estudiante bíblico"><datalist id="role-list">${M.ROLES.map(r => `<option value="${r}">`).join('')}</datalist>`, 'role')}
      <div class="f"><span class="lbl">Privilegios y responsabilidades <span class="hint">(toca para elegir)</span></span>
        <details class="priv-pick">
          <summary id="priv-sum">${privSummary(v.privileges || [])}</summary>
          <div class="pchips" id="priv-box">${privChipsHtml(v.privileges || [])}</div>
          <div class="log-add"><input id="priv-new" maxlength="60" placeholder="Otro privilegio (ej. Superintendente de ciudad)" aria-label="Otro privilegio"><button type="button" class="btn" data-a="priv-add">Agregar</button></div>
        </details>
      </div>
      ${fld('Grupos', `${groups.length ? `<div class="checklist">${groups.map(g => `<label class="check"><input type="checkbox" name="group" value="${esc(g.id)}" ${mine.includes(g.id) ? 'checked' : ''}> ${esc(g.name)}</label>`).join('')}</div>` : ''}<input id="newGroup" name="newGroup" maxlength="60" placeholder="${groups.length ? 'Agregar a un grupo nuevo' : 'Ej. Siervos ministeriales'}">`, 'newGroup')}
      ${isCloud && !v.isMe && M.featureOn('tareas.asignar') ? `<div class="f" id="acct-box"><label for="accountUid">📲 Cuenta en la app <span class="hint">(para enviarle tareas)</span></label>${accountSelect(v)}<p class="hint" id="acct-hint">${esc(accountHint(v))}</p></div>` : ''}
      ${fld('También escrito como', `<input id="aliases" name="aliases" maxlength="120" value="${esc(v.aliases || '')}" placeholder="Apodos u otras formas, separadas por coma">`, 'aliases')}
      ${fld('Teléfono', `<input id="phone" name="phone" type="tel" maxlength="30" value="${esc(v.phone || '')}" placeholder="0414-1234567">`, 'phone')}
      ${fld('Dirección o referencia', `<input id="address" name="address" maxlength="160" value="${esc(v.address || '')}">`, 'address')}
      ${fld('Notas', `<textarea id="notes" name="notes" rows="3">${esc(v.notes || '')}</textarea><span class="hint">Mejor notas breves: evita guardar datos muy delicados.</span>`, 'notes')}
    </form>`,
    actions: foot('people', p?.id),
  });
  if (isCloud && !v.isMe && !store.cachedMembers()) store.listMembers().then(() => { const box = document.getElementById('acct-box'); if (box && box.isConnected) { box.querySelector('#accountUid').outerHTML = accountSelect(v); document.getElementById('acct-hint').textContent = accountHint(v); } }).catch(() => {});
}

// ───── Cuenta en la app de una persona (para enviarle tareas) ─────
// La app sugiere la cuenta cuyo nombre se parece al de la persona (por ejemplo «Yovanna de Rubio» ↔ «Yovanna Rubio»)
const nameTokens = t => norm(t).split(/\s+/).filter(w => w && !['de', 'del', 'la', 'las', 'los', 'y'].includes(w));
function sameName(a, b) {
  const x = nameTokens(a), y = nameTokens(b);
  if (!x.length || !y.length || x[0] !== y[0]) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.every(w => long.includes(w));
}
export const suggestAccount = p => (store.cachedMembers() || []).find(m => sameName(m.name, p.name) || nameTokens(p.aliases || '').length && String(p.aliases || '').split(',').some(a => sameName(m.name, a)));
function accountSelect(v) {
  const list = store.cachedMembers();
  const cur = v.accountUid || '';
  const sug = !cur && v.name ? suggestAccount(v) : null;
  if (!list) return `<select id="accountUid" name="accountUid">${cur ? `<option value="${esc(cur)}" selected>${esc(v.accountName || 'Cuenta vinculada')}</option>` : ''}<option value="">Cargando cuentas…</option></select>`;
  const taken = new Set(data.people.filter(p => p.accountUid && p.id !== v.id).map(p => p.accountUid));
  return `<select id="accountUid" name="accountUid"><option value="">Sin cuenta</option>${list.filter(m => !taken.has(m.uid) || m.uid === cur)
    .map(m => `<option value="${esc(m.uid)}" ${m.uid === cur || (!cur && m.uid === sug?.uid) ? 'selected' : ''}>${esc(m.name)}${m.uid === sug?.uid ? ' (sugerida)' : ''}</option>`).join('')}</select>`;
}
function accountHint(v) {
  if (v.accountUid) return 'Al asignarle una tarea puedes enviársela a su app. Ella la acepta o la rechaza.';
  const sug = v.name ? suggestAccount(v) : null;
  return sug ? `Parece que usa la app como «${sug.name}». Si es ella, guarda para vincularla.` : 'Si también usa la app, elige su cuenta.';
}
function accountFields(r, prev) {
  if (r.accountUid === undefined) return {};
  const m = (store.cachedMembers() || []).find(x => x.uid === r.accountUid);
  return { accountUid: r.accountUid || '', accountName: r.accountUid ? (m?.name || prev.accountName || '') : '' };
}

// ───── Enviar una tarea a la app de su responsable ─────
const ASSIGN_STATE = { nueva: '⏳ Esperando que la acepte', aceptada: '✓ La aceptó', rechazada: '✗ La rechazó' };
function sendBoxHtml(v, pre = '') {
  if (v.assignedFrom || (!v.assignedId && !M.featureOn('tareas.asignar'))) return '';
  if (v.assignedId) {
    return `<span class="lbl">📲 Enviada a su app</span>
      <p class="assign-state ${esc(v.assignState || 'nueva')}"><b>${esc(v.assignToName || 'Otra cuenta')}</b> · ${esc(ASSIGN_STATE[v.assignState || 'nueva'])}</p>
      <p class="hint">Lo que cambies aquí (título, fecha, notas) le llega a su app. Ella solo puede anotar avances y marcarla hecha.${v.assignState === 'rechazada' ? ' Como la rechazó, puedes hacerla tú o asignarla a otra persona.' : ''}</p>
      <button type="button" class="btn small ghost" data-a="assign-stop" data-id="${esc(v.id || '')}">Dejar de enviársela</button>`;
  }
  const ids = new Set(v.responsibleIds || []);
  (v.responsibles || []).forEach(n => { const h = M.resolveName(n); if (h?.id) ids.add(h.id); });
  const withAcct = [...ids].map(id => M.person(id)).filter(p => p?.accountUid);
  if (!withAcct.length) {
    const linkable = [...ids].map(id => M.person(id)).filter(p => p && !p.isMe);
    return linkable.length ? `<p class="hint">📲 Para enviarle la tarea a su app, en su ficha de Personas elige su «Cuenta en la app».</p>` : '';
  }
  return `<label for="sendTo" class="lbl">📲 Enviarla a su app</label>
    <select id="sendTo" name="sendTo"><option value="">No, solo en mi agenda</option>${withAcct.map(p => `<option value="${esc(p.accountUid)}" ${p.accountUid === pre ? 'selected' : ''}>Enviársela a ${esc(p.name)}</option>`).join('')}</select>
    <p class="hint">Le llega para aceptarla o rechazarla. Tú ves sus avances y cuando la termine.</p>`;
}
export function assignStop(id) {
  store.assignedStop(id);
  toast('Ya no se le envía. La tarea sigue en tu agenda.');
  taskSheet(id, {}, backFn);
}

// ───── Tarea que te asignaron (en tu app) ─────
// Solo puedes anotar avances y marcarla hecha; lo demás lo cambia quien te la asignó.
function logLine(l) {
  const other = l.by && l.by !== store.myUid();
  return `<li><time>${fmtShort(l.d)}</time><span>${other ? `<b>${esc(l.byName || '')}:</b> ` : ''}${esc(l.t)}</span></li>`;
}
function assignedSheet(id, back) {
  const t = store.get('tasks', id);
  if (!t) return;
  const due = M.dueInfo(t);
  const done = t.status === 'hecha';
  open({
    title: 'Tarea asignada', back,
    body: `<p class="shared-note">📥 Te la asignó <b>${esc(t.fromName)}</b>. Puedes anotar tus avances y marcarla hecha; el título, la fecha y las notas los cambia ${esc(t.fromName)}.</p>
      <h3 class="as-title">${M.taskPrio(t) === 'alta' ? '<span class="prio-tag">Alta</span> ' : ''}${esc(t.title)}</h3>
      <p class="hint">${t.due ? `📅 ${esc(fmtShort(t.due))}${t.dueTime ? `, ${esc(fmtTime(t.dueTime))}` : ''}${due.cls === 'late' ? ' · <b class="late">atrasada</b>' : ''}` : 'Sin fecha límite'}${M.taskPrio(t) === 'baja' ? ' · ⬇ Baja prioridad' : ''}</p>
      ${t.notes ? `<p class="as-notes">${esc(t.notes).replace(/\n/g, '<br>')}</p>` : ''}
      <section class="log"><h3 class="sub-h">Seguimiento</h3>
        ${(t.log || []).length ? `<ul>${[...t.log].reverse().map(logLine).join('')}</ul>` : '<p class="hint">Aún no hay avances. Lo que anotes aquí lo ve quien te la asignó.</p>'}
        <div class="log-add"><input id="log-text" maxlength="240" placeholder="Anota un avance" aria-label="Nuevo avance"><button type="button" class="btn" data-a="as-log" data-id="${esc(t.id)}">Agregar</button></div>
      </section>`,
    actions: `<button type="button" class="btn ghost danger" data-a="as-reject" data-id="${esc(t.assignedFrom)}">No la puedo hacer</button><button type="button" class="btn primary" data-a="as-toggle" data-id="${esc(t.id)}">${done ? 'Volver a pendiente' : '✓ Marcar hecha'}</button>`,
  });
}
export function assignedToggle(id) {
  const t = store.get('tasks', id);
  if (!t) return;
  const done = t.status === 'hecha';
  store.upsert('tasks', { ...t, status: done ? ((t.log || []).length ? 'seguimiento' : 'pendiente') : 'hecha', doneAt: done ? '' : today() });
  toast(done ? 'Vuelve a estar pendiente' : `¡Hecha! ${t.fromName} lo verá`);
  closeOrBack();
}
export function assignedLog(id) {
  const t = store.get('tasks', id);
  const input = document.getElementById('log-text');
  const text = (input?.value || '').trim();
  if (!t || !text) { input?.focus(); return; }
  store.upsert('tasks', { ...t, log: [...(t.log || []), { d: today(), t: text }] });
  const b = backFn;
  setTimeout(() => assignedSheet(id, b), 50);
  toast(`Avance anotado. ${t.fromName} lo verá.`);
}
// Tareas nuevas que te asignaron: aceptarlas o rechazarlas
export function assignedInboxSheet() {
  const list = store.assignedNew();
  if (!list.length) { toast('No tienes tareas nuevas por aceptar'); return close(); }
  open({
    title: '📥 Tareas nuevas para ti',
    body: `<p class="hint">Si la aceptas, entra en tus Tareas: puedes anotar avances y marcarla hecha, y quien te la envió lo ve. Si la rechazas, se le avisa.</p>
      <div class="stack">${list.map(d => `<div class="card mini as-new">
        <strong>${esc(d.title)}</strong>
        <span class="meta">De <b>${esc(d.ownerName || 'otra cuenta')}</b>${d.due ? ` · para el ${esc(fmtShort(d.due))}` : ''}${d.priority === 'alta' ? ' · 🔴 Prioridad alta' : ''}</span>
        ${d.notes ? `<span class="meta">${esc(String(d.notes).slice(0, 220))}${String(d.notes).length > 220 ? '…' : ''}</span>` : ''}
        <div class="quick pad-top"><button class="btn small primary" data-a="as-accept" data-id="${esc(d.id)}">✓ Aceptar</button><button class="btn small ghost" data-a="as-reject" data-id="${esc(d.id)}">Rechazar</button></div>
      </div>`).join('')}</div>`,
  });
}
export function assignedAnswer(id, accept) {
  const d = store.assignedNew().find(x => x.id === id) || null;
  store.assignedRespond(id, accept);
  toast(accept ? `Aceptada: ya está en tus Tareas${d ? `. ${d.ownerName} lo verá` : ''}` : 'Rechazada: se le avisa a quien te la envió');
  if (store.assignedNew().length) assignedInboxSheet(); else close();
}


// Casillas de privilegios con forma de etiqueta (las marcadas se ven resaltadas)
function privChipsHtml(selected, extra = []) {
  const list = [...new Set([...M.allPrivileges(), ...selected, ...extra])];
  return list.map(x => `<label class="pchip"><input type="checkbox" name="priv" value="${esc(x)}" ${selected.some(s => norm(s) === norm(x)) ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('');
}

// Resumen de lo marcado, visible aunque la lista esté plegada
const privSummary = list => list.length ? `<span class="pchips">${list.map(x => `<span class="chip static priv">${esc(x)}</span>`).join('')}</span><span class="hint">Cambiar</span>` : '<span class="hint">Ninguno · toca para elegir</span>';
export function privilegeChanged() {
  const form = document.getElementById('f');
  const sum = document.getElementById('priv-sum');
  if (form && sum) sum.innerHTML = privSummary(new FormData(form).getAll('priv'));
}

// Agrega un privilegio escrito a mano (queda marcado; al guardar se suma a tu lista)
export function privilegeAdd() {
  const input = document.getElementById('priv-new');
  const box = document.getElementById('priv-box');
  const form = document.getElementById('f');
  const name = (input?.value || '').trim();
  if (!name || !box || !form) { input?.focus(); return; }
  const selected = [...new Set([...new FormData(form).getAll('priv'), name])];
  box.innerHTML = privChipsHtml(selected, [name]);
  input.value = '';
  privilegeChanged();
}

function savePerson(id, r, form) {
  const prev = id ? store.get('people', id) : {};
  const gids = new FormData(form).getAll('group');
  const newName = (r.newGroup || '').trim();
  if (newName) {   // grupo nuevo escrito aquí mismo (si ya existe con ese nombre, se reutiliza)
    const found = data.groups.find(g => norm(g.name) === norm(newName));
    const gid = found ? found.id : store.upsert('groups', { id: uid(), name: newName, notes: '' }).id;
    if (!gids.includes(gid)) gids.push(gid);
  }
  const isMe = r.isMe === 'on';
  if (isMe) {   // solo una persona puede estar marcada como «tú»
    data.people.filter(p => p.isMe && p.id !== id).forEach(p => store.upsert('people', { ...p, isMe: false }, { explicit: true }));
  }
  // lastContact no se toca: se actualiza solo al anotar seguimientos en sus tareas
  const groupLeftAt = M.updateGroupMembership(prev.groupIds || [], gids, prev.groupLeftAt);
  const privileges = new FormData(form).getAll('priv');
  // Los privilegios nuevos quedan en tu lista para las demás personas
  const known = [...M.PRIVILEGES, ...M.savedTypes('privileges')].map(norm);
  const fresh = privileges.filter(x => !known.includes(norm(x)));
  if (fresh.length) store.upsert('profile', { ...M.profile(), id: 'me', customPrivileges: [...M.savedTypes('privileges'), ...fresh] });
  const saved = store.upsert('people', { ...prev, id: id || uid(), name: r.name, role: r.role, sex: r.sex === 'h' || r.sex === 'm' ? r.sex : '', phone: r.phone, address: r.address, notes: r.notes, groupIds: gids, groupLeftAt, isMe, photo: r.photo, aliases: r.aliases || '', privileges, ...accountFields(r, prev) }, { explicit: true });
  if (backFn) closeOrBack(); else personDetail(saved.id);   // al crear, se muestra su ficha
}

export function personDetail(id, back = null) {
  const p = store.get('people', id);
  if (!p) return close();
  const groups = M.groupsOf(p);
  const tasks = M.sortActive(data.tasks.filter(t => t.personId === id && t.status !== 'hecha'));
  const doneCount = data.tasks.filter(t => t.personId === id && t.status === 'hecha').length;
  const linkedNotes = data.notes.filter(n => n.personId === id);
  open({
    title: p.name, back,
    body: `<div class="pd-head">${avatarHtml(p.photo, esc(initials(p.name)), 'big')}
        <div><p class="meta">${esc(p.role || 'Sin relación indicada')}</p>
        ${p.lastContact ? `<p class="meta">Último contacto ${relDays(p.lastContact)}</p>` : ''}</div></div>
      ${(p.privileges || []).length ? `<div class="tagrow">${p.privileges.map(x => `<span class="chip static priv">${esc(x)}</span>`).join('')}</div>` : ''}
      ${groups.length ? `<div class="tagrow">${groups.map(g => `<span class="chip static">${esc(g.name)}</span>`).join('')}</div>` : ''}
      ${p.phone ? `<div class="quick"><a class="btn small" href="${telLink(p.phone)}">${ic('phone', 'sm')} Llamar</a><a class="btn small" href="${waLink(p.phone)}" target="_blank" rel="noopener">${ic('chat', 'sm')} WhatsApp</a></div>` : ''}
      ${p.address ? `<p class="meta pad">${ic('pin', 'sm')}${esc(p.address)}</p>` : ''}
      <div class="quick">
        <button class="btn small" data-a="new-task-for" data-id="${esc(id)}">Nueva tarea</button>
        ${p.isMe ? '' : `<button class="btn small" data-a="visit-new" data-id="${esc(id)}">＋ Anotar visita</button>`}
      </div>
      ${M.deptsOfPerson(id).length ? `<div class="tagrow">${M.deptsOfPerson(id).map(({ d, head }) => `<button class="chip dept-chip" data-a="dept" data-id="${esc(d.id)}">${head ? '★ ' : ''}${esc(d.name)}</button>`).join('')}</div>` : ''}
      ${p.isMe ? '' : followHtml(p)}
      <h3 class="sub-h">Tareas abiertas</h3>
      ${tasks.length ? `<div class="stack">${tasks.map(t => `<button class="card mini" data-a="task-in-sheet" data-id="${esc(t.id)}" data-bk="person" data-bid="${esc(id)}"><strong>${esc(t.title)}</strong><span class="meta">${esc(M.kindLabel(t.kind))}${t.due ? `, ${fmtShort(t.due)}` : ''}</span></button>`).join('')}</div>` : '<p class="hint">No hay tareas abiertas para esta persona.</p>'}
      ${doneCount ? `<p class="hint pad">${doneCount} ${doneCount === 1 ? 'tarea completada' : 'tareas completadas'}.</p>` : ''}
      ${p.notes ? `<h3 class="sub-h">Notas</h3><p class="prose">${esc(p.notes)}</p>` : ''}
      ${linkedNotes.length ? `<h3 class="sub-h">Notas de la agenda vinculadas</h3><div class="stack">${linkedNotes.map(n => `<button class="card mini" data-a="note-in-sheet" data-id="${esc(n.id)}" data-bk="person" data-bid="${esc(id)}"><strong>${esc(n.title || 'Sin título')}</strong><span class="meta">${M.noteDate(n) ? fmtShort(M.noteDate(n)) : ''}</span></button>`).join('')}</div>` : ''}`,
    actions: `<button type="button" class="btn ghost" data-a="person-merge" data-id="${esc(id)}" title="Unir con una ficha repetida">🔗 Unir</button><button type="button" class="btn ghost" data-a="edit-person" data-id="${esc(id)}">Editar</button><button type="button" class="btn primary" data-a="sheet-close">Listo</button>`,
  });
}

// ───── Unir dos fichas de la misma persona ─────
// Todo lo de la ficha repetida (departamentos, tareas, notas, reuniones, eventos, visitas…) pasa a esta; luego se borra la repetida.
export function mergeSheet(pid) {
  const p = store.get('people', pid);
  if (!p) return;
  const b = backFn;
  const others = sortedPeople().filter(x => x.id !== pid);
  open({ title: `Unir con ${p.name}`, back: () => personDetail(pid, b),
    body: `<p class="hint">Elige la <b>ficha repetida</b>. Todo lo suyo (departamentos, tareas, notas, reuniones, visitas, grupos y privilegios) pasa a <b>${esc(p.name)}</b> y la repetida se borra. Se queda el nombre «${esc(p.name)}».</p>
      <form id="merge-f">${personPick('mergeFrom', others, [], null, 'radio')}</form>`,
    actions: `<button type="button" class="btn primary" data-a="person-merge-go" data-id="${esc(pid)}">Unir</button>` });
}
export function mergePeople(intoId) {
  const from = document.querySelector('#merge-f input[name="mergeFrom"]:checked')?.value;
  if (!from) return toast('Elige la ficha repetida');
  const a = store.get('people', intoId), z = store.get('people', from);
  if (!a || !z) return;
  const sw = id => (id === from ? intoId : id);
  const swList = l => [...new Set((l || []).map(sw))];
  // Departamentos
  (data.depts || []).forEach(d => {
    const H = M.deptHeadIds(d), A = d.helperIds || [];
    if (!H.includes(from) && !A.includes(from)) return;
    const headIds = swList(H), helperIds = swList(A).filter(x => !headIds.includes(x));
    const helperRoles = { ...(d.helperRoles || {}) }; if (helperRoles[from]) { helperRoles[intoId] = helperRoles[intoId] || helperRoles[from]; delete helperRoles[from]; }
    const since = { ...(d.since || {}) }; if (since[from]) { since[intoId] = [since[intoId], since[from]].filter(Boolean).sort()[0]; delete since[from]; }
    store.upsert('depts', { ...d, headIds, headId: null, helperIds, helperRoles, since, history: (d.history || []).map(h => (h.pid === from ? { ...h, pid: intoId } : h)) });
  });
  data.tasks.filter(t => t.personId === from || t.companionId === from || (t.responsibleIds || []).includes(from))
    .forEach(t => store.upsert('tasks', { ...t, personId: sw(t.personId), companionId: sw(t.companionId), responsibleIds: swList(t.responsibleIds) }));
  data.notes.filter(n => n.personId === from).forEach(n => store.upsert('notes', { ...n, personId: intoId }));
  data.meetings.filter(m => (m.attendeeIds || []).includes(from)).forEach(m => store.upsert('meetings', { ...m, attendeeIds: swList(m.attendeeIds) }));
  data.events.filter(e => !e.sharedId && (e.companionId === from || (e.companionPersonIds || []).includes(from)))
    .forEach(e => store.upsert('events', { ...e, companionId: sw(e.companionId), companionPersonIds: swList(e.companionPersonIds) }));
  const pick = k => a[k] || z[k] || '';
  store.upsert('people', { ...z, ...a, phone: pick('phone'), address: pick('address'), photo: pick('photo'), role: pick('role'), notes: [a.notes, z.notes].filter(Boolean).join('\n'),
    privileges: [...new Set([...(a.privileges || []), ...(z.privileges || [])])], groupIds: [...new Set([...(a.groupIds || []), ...(z.groupIds || [])])],
    aliases: [a.aliases, z.aliases, z.name].filter(Boolean).join(', '), visits: [...(a.visits || []), ...(z.visits || [])].sort((x, y) => y.date.localeCompare(x.date)),
    study: a.study || z.study, lastContact: [a.lastContact, z.lastContact].filter(Boolean).sort().pop() || '', isMe: !!(a.isMe || z.isMe) });
  store.remove('people', from);
  toast(`Unidas: ${z.name} → ${a.name}`);
  personDetail(intoId);
}

// ───── Seguimiento en la ficha: curso bíblico, revisitas, pastoreo e historial de visitas ─────
const agoText = days => (days == null ? 'nunca' : days === 0 ? 'hoy' : days === 1 ? 'ayer' : days < 60 ? `hace ${days} días` : `hace ${Math.round(days / 30)} meses`);
function followHtml(p) {
  const out = [];
  if (M.isStudent(p)) {
    const st = M.studyStatus(p);
    out.push(`<div class="follow-card ${st.late ? 'late' : ''}"><div class="grow"><b>📖 Curso bíblico</b>
      <span class="meta">${p.study?.pub ? esc(p.study.pub) : 'Publicación sin indicar'}${p.study?.lesson ? ` · lección ${esc(p.study.lesson)}` : ''}</span>
      <span class="meta">Última vez: ${agoText(st.days)}${st.next ? ` · próxima: ${relDays(st.next)}` : ''} (cada ${M.studyEvery(p)} días)</span></div>
      <div class="fc-btns"><button class="btn small primary" data-a="visit-new" data-id="${esc(p.id)}" data-v="estudio">Estudiamos</button><button class="btn small ghost" data-a="study-edit" data-id="${esc(p.id)}">Ajustar</button></div></div>`);
  } else if (M.isInterested(p)) {
    const st = M.revisitStatus(p);
    out.push(`<div class="follow-card ${st.late ? 'late' : ''}"><div class="grow"><b>🚪 Revisitas</b><span class="meta">Última: ${agoText(st.days)}</span></div>
      <div class="fc-btns"><button class="btn small primary" data-a="visit-new" data-id="${esc(p.id)}" data-v="revisita">La visité</button><button class="btn small ghost" data-a="study-edit" data-id="${esc(p.id)}">Empezar curso</button></div></div>`);
  }
  if (M.canShepherd() && M.isShepherdable(p)) {
    const st = M.pastoreoStatus(p);
    out.push(`<div class="follow-card ${st.late ? 'late' : ''}"><div class="grow"><b>🐑 Pastoreo</b><span class="meta">Última visita: ${agoText(st.days)}${st.late ? ` · más de ${M.pastoreoMonths()} meses` : ''}</span></div>
      ${M.helpedByName(p) ? `<span class="meta">🤝 Lo ayuda: ${esc(M.helpedByName(p))}</span>` : ''}
      <div class="fc-btns"><button class="btn small primary" data-a="visit-new" data-id="${esc(p.id)}" data-v="pastoreo">Lo visité</button><button class="btn small ghost" data-a="helped-edit" data-id="${esc(p.id)}">Quién lo ayuda</button></div></div>`);
  }
  const vs = M.visitsOf(p).slice(0, 6);
  if (vs.length) out.push(`<h3 class="sub-h">Visitas</h3><div class="stack">${vs.map(v => `<div class="card mini visit-row"><span class="grow"><strong>${esc(M.VISIT_KINDS[v.kind] || v.kind)} · ${esc(fmtShort(v.date))}</strong>${v.lesson || v.note ? `<span class="meta">${v.lesson ? `Lección ${esc(v.lesson)}` : ''}${v.lesson && v.note ? ' · ' : ''}${esc(v.note || '')}</span>` : ''}${(v.withIds || []).length ? `<span class="meta">👥 Con ${esc(v.withIds.map(M.personName).filter(Boolean).join(', '))}</span>` : ''}</span><button class="icon-btn" data-a="visit-del" data-id="${esc(p.id)}" data-v="${esc(v.id)}" aria-label="Borrar visita">${ic('x', 'sm')}</button></div>`).join('')}</div>
    ${(p.visits || []).length > 6 ? `<p class="hint pad">Y ${(p.visits || []).length - 6} visitas más antiguas.</p>` : ''}`);
  return out.join('');
}

// Anciano que ayuda a un hermano (p. ej. a cada siervo ministerial le toca un anciano)
export function helpedSheet(pid) {
  const p = store.get('people', pid);
  if (!p) return;
  const b = backFn;
  open({ title: `Quién ayuda a ${p.name}`, back: () => personDetail(pid, b),
    body: `<form id="f" data-form="helped" data-id="${esc(pid)}">${personPick('helpedById', M.elders().filter(x => x.id !== pid), p.helpedById ? [p.helpedById] : [], null, 'radio')}
      ${fld('…o escribe su nombre', `<input id="helpedByName" name="helpedByName" maxlength="80" value="${esc(p.helpedById ? '' : p.helpedByName || '')}">`, 'helpedByName')}
      <label class="check"><input type="checkbox" name="clear"> Nadie</label></form>`,
    actions: '<button type="submit" form="f" class="btn primary">Guardar</button>' });
}
function saveHelped(pid, r) {
  const p = store.get('people', pid);
  if (!p) return close();
  store.upsert('people', { ...p, helpedById: r.clear ? '' : (r.helpedById || ''), helpedByName: r.clear || r.helpedById ? '' : (r.helpedByName || '') });
  closeOrBack();
}

// Guarda una visita en la ficha (y actualiza «último contacto»)
export function addVisit(p, v) {
  const visits = [{ id: uid(), ...v }, ...(p.visits || [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200);
  const extra = {};
  if (v.kind === 'estudio') extra.study = { every: 7, ...(p.study || {}), active: true, ...(v.lesson ? { lesson: v.lesson } : {}) };
  store.upsert('people', { ...p, visits, ...extra, lastContact: !p.lastContact || v.date > p.lastContact ? v.date : p.lastContact });
}

export function visitSheet(pid, kind) {
  const p = store.get('people', pid);
  if (!p) return;
  const b = backFn;
  const kinds = M.visitKinds();
  const k = kind && kinds[kind] ? kind : M.isStudent(p) ? 'estudio' : M.isShepherdable(p) && M.canShepherd() ? 'pastoreo' : 'revisita';
  open({
    title: `Visita a ${p.name}`, back: () => personDetail(pid, b),
    body: `${formTag('visit', pid)}
      ${fld('¿Qué fue?', `<select id="kind" name="kind">${options(kinds, k)}</select>`, 'kind')}
      ${fld('Fecha', `<input id="date" name="date" type="date" required value="${today()}" max="${today()}">`, 'date')}
      <div id="visit-lesson" ${k === 'estudio' ? '' : 'hidden'}>${fld('Lección o capítulo que vieron', `<input id="lesson" name="lesson" maxlength="60" value="${esc(p.study?.lesson || '')}" placeholder="Ej. 12">`, 'lesson')}</div>
      <div id="visit-with" ${k === 'pastoreo' ? '' : 'hidden'}><div class="f"><span class="lbl">¿Con quién fuiste? <span class="hint">(ancianos o siervos ministeriales)</span></span>
        ${personPick('withIds', data.people.filter(x => x.id !== pid && !x.isMe && (M.isElder(x) || M.isMinisterial(x))), p.helpedById ? [p.helpedById].filter(id => !data.people.find(x => x.id === id)?.isMe) : [])}</div></div>
      ${fld('Nota <span class="hint">(opcional)</span>', `<textarea id="note" name="note" rows="2" maxlength="400" placeholder="Qué vieron, qué quedó pendiente…"></textarea>`, 'note')}
    </form>`,
    actions: '<button type="submit" form="f" class="btn primary">Guardar visita</button>',
  });
}
function saveVisit(pid, r) {
  const p = store.get('people', pid);
  if (!p) return close();
  const withIds = r.kind === 'pastoreo' ? new FormData(document.getElementById('f')).getAll('withIds') : [];
  addVisit(p, { date: r.date || today(), kind: r.kind, lesson: r.kind === 'estudio' ? (r.lesson || '') : '', note: r.note || '', withIds });
  toast('Visita anotada');
  closeOrBack();
}
export function visitDelete(pid, vid) {
  const p = store.get('people', pid);
  if (!p) return;
  const prev = p.visits || [];
  store.upsert('people', { ...p, visits: prev.filter(v => v.id !== vid) });
  toast('Visita borrada', 'Deshacer', () => { const q = store.get('people', pid); if (q) store.upsert('people', { ...q, visits: prev }); personDetail(pid, backFn); });
  personDetail(pid, backFn);
}

// Datos del curso bíblico (publicación, lección, frecuencia) o empezar / terminar el curso
export function studySheet(pid) {
  const p = store.get('people', pid);
  if (!p) return;
  const b = backFn;
  const s = { every: 7, pub: '', lesson: '', ...(p.study || {}) };
  const active = M.isStudent(p) || !p.study;
  open({
    title: `Curso bíblico · ${p.name}`, back: () => personDetail(pid, b),
    body: `${formTag('study', pid)}
      <label class="check"><input type="checkbox" name="active" ${active ? 'checked' : ''}> Le doy un curso bíblico</label>
      ${fld('Publicación', `<input id="pub" name="pub" maxlength="80" value="${esc(s.pub)}" placeholder="Ej. ¡Disfrute de la vida para siempre!">`, 'pub')}
      ${fld('Lección actual', `<input id="lesson" name="lesson" maxlength="60" value="${esc(s.lesson)}" placeholder="Ej. 12">`, 'lesson')}
      ${fld('¿Cada cuánto estudian?', `<select id="every" name="every">${[[7, 'Cada semana'], [14, 'Cada 2 semanas'], [30, 'Cada mes']].map(([n, t]) => `<option value="${n}" ${n === Number(s.every) ? 'selected' : ''}>${t}</option>`).join('')}</select>`, 'every')}
      <p class="hint">Si pasa ese tiempo sin anotar un estudio, la app te lo recuerda. Los cursos que anotas al registrar tu tiempo cuentan solos.</p>
    </form>`,
    actions: '<button type="submit" form="f" class="btn primary">Guardar</button>',
  });
}
function saveStudy(pid, r, form) {
  const p = store.get('people', pid);
  if (!p) return close();
  const active = !!new FormData(form).get('active');
  store.upsert('people', { ...p, study: { active, pub: r.pub || '', lesson: r.lesson || '', every: Number(r.every) || 7 } });
  toast(active ? 'Curso bíblico guardado' : 'Curso marcado como terminado');
  closeOrBack();
}

// Lista de personas con 🔍 para buscar escribiendo el nombre. Los elegidos van primero.
// roles = { id: 'función' } → a cada elegido se le puede escribir su función (solo en ayudantes)
// lazy = la lista completa no se muestra: solo los elegidos, y al escribir aparecen los que coinciden
export function personPick(name, people, chosen, roles = null, type = 'checkbox', { lazy = false } = {}) {
  const on = new Set(chosen);
  const list = [...people].sort((a, b) => (on.has(b.id) ? 1 : 0) - (on.has(a.id) ? 1 : 0) || a.name.localeCompare(b.name, 'es'));
  return `<div class="psel ${lazy ? 'lazy' : ''}" data-psel="${name}" ${lazy ? 'data-lazy="1"' : ''}>
    <div class="psel-q">${ic('search', 'sm')}<input type="search" data-psel-q placeholder="${lazy ? 'Escribe un nombre para buscar…' : 'Buscar por nombre…'}" aria-label="Buscar hermano" autocomplete="off"></div>
    <div class="checklist psel-list">${list.map(p => `<label class="check psel-row" data-id="${esc(p.id)}" data-n="${esc(norm(p.name + ' ' + (p.role || '') + ' ' + (p.aliases || '')))}" ${lazy && !on.has(p.id) ? 'hidden' : ''}><input type="${type}" name="${name}" value="${esc(p.id)}" ${on.has(p.id) ? 'checked' : ''}> <span class="psel-name">${esc(p.name)}${p.role ? ` <span class="hint">${esc(p.role)}</span>` : ''}</span>${roles ? `<input class="psel-role" name="role_${esc(p.id)}" maxlength="60" value="${esc(roles[p.id] || '')}" placeholder="Función (opcional)" aria-label="Función de ${esc(p.name)}">` : ''}</label>`).join('')}
      <p class="hint psel-empty" ${lazy && !on.size ? '' : 'hidden'}>${lazy ? 'Escribe parte del nombre y marca a los que participan.' : 'Nadie con ese nombre. Escríbelo abajo en «Otros nombres».'}</p></div>
  </div>`;
}

// ───────────── Congregación: departamentos del organigrama ─────────────
export function deptSheet(id, preset = {}) {
  const d = id ? store.get('depts', id) : null;
  const v = d || { name: '', ic: 'flag', parentId: preset.parentId || '', headIds: [], headNames: '', helperIds: [], helperNames: '', notes: '' };
  const heads = M.deptHeadIds(v);
  const people = sortedPeople();
  const hasHelpers = !!((v.helperIds || []).length || v.helperNames);
  const who = p => esc(p.name) + (p.role ? ` <span class="hint">${esc(p.role)}</span>` : '');
  const block = id ? new Set([id, ...M.deptDescendants(id)]) : new Set();
  const parents = [...(data.depts || [])].filter(x => !block.has(x.id)).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const kids = id ? (data.depts || []).filter(x => x.parentId === id).length : 0;
  open({
    title: d ? d.name : 'Nuevo departamento', focus: d ? null : '#name',
    body: `${formTag('dept', d?.id)}
      ${fld('Nombre', `<input id="name" name="name" required maxlength="80" value="${esc(v.name)}" placeholder="Ej. Audio y video">`, 'name')}
      ${fld('Depende de', `<select id="parentId" name="parentId"><option value="">Nadie (arriba de todo)</option>${parents.map(x => `<option value="${esc(x.id)}" ${x.id === v.parentId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`, 'parentId')}
      ${v.info ? `<p class="hint">ℹ️ ${esc(v.info)}</p>` : ''}
      ${M.deptRule(v) ? `<p class="hint">👤 ${esc(M.deptRule(v).note ? `${M.deptRule(v).note}. ` : '')}${M.deptRule(v).who === 'anc' ? 'Responsable: un anciano.' : 'Responsable: anciano o siervo ministerial.'} Los demás hermanos pueden ir como ayudantes.</p><p class="warn-box" id="dept-warn" ${M.deptWarnings(v).length ? '' : 'hidden'}>⚠️ ${esc(M.deptWarnings(v).join(' '))}</p>` : ''}
      ${M.isGroupBox(v) ? '<p class="hint">Los grupos para el servicio del campo pertenecen a la congregación: no llevan responsable. Cada grupo de abajo tiene su superintendente y su auxiliar.</p>' : ''}
      ${M.canAutoHeads(v) ? `<label class="check"><input type="checkbox" id="auto-heads" name="autoHeads" ${M.autoHeads(v) ? 'checked' : ''}> ${M.isComite(v) ? 'Llenar solo con el coordinador, el secretario y el superintendente de servicio' : 'Llenar solo con todos los ancianos (el coordinador primero)'}</label>
        <p class="hint" id="auto-heads-list" ${M.autoHeads(v) ? '' : 'hidden'}>★ ${esc(M.deptHeadsLabeled(v).join(', ') || '—')}. Si cambias a alguno en su departamento o en Personas, aquí se actualiza solo.</p>` : ''}
      <div class="f" id="heads-box" ${M.isGroupBox(v) || M.autoHeads(v) ? 'hidden' : ''}><span class="lbl">★ Responsables <span class="hint">(uno o más)</span></span>
        ${people.length ? personPick('headIds', people, heads, null, 'checkbox', { lazy: true }) : ''}
        <input id="headNames" name="headNames" maxlength="200" value="${esc(v.headNames ?? v.headName ?? '')}" placeholder="Otros nombres que no están en Personas (separa con comas)" aria-label="Otros responsables"></div>
      <label class="check" ${M.isGroupBox(v) ? 'hidden' : ''}><input type="checkbox" id="has-helpers" name="hasHelpers" ${hasHelpers ? 'checked' : ''}> Este departamento tiene ayudantes</label>
      <div class="f" id="helpers-box" ${hasHelpers ? '' : 'hidden'}><span class="lbl">Ayudantes <span class="hint">(a cada uno le puedes poner su función, si la tiene)</span></span>
        ${people.length ? personPick('helperIds', people.filter(p => !heads.includes(p.id)), v.helperIds || [], v.helperRoles || {}, 'checkbox', { lazy: true }) : '<p class="hint">Agrega personas en la pestaña Personas para marcarlas aquí.</p>'}
        <input id="helperNames" name="helperNames" maxlength="300" value="${esc(v.helperNames || '')}" placeholder="Otros nombres (separa con comas)" aria-label="Otros ayudantes">
        <div class="two pad-top">${fld('🎓 Revisar cómo van el', `<input id="reviewAt" name="reviewAt" type="date" value="${esc(v.reviewAt || '')}">`, 'reviewAt')}
          ${fld('Qué revisar <span class="hint">(opcional)</span>', `<input id="reviewNote" name="reviewNote" maxlength="120" value="${esc(v.reviewNote || '')}" placeholder="Ej. si ya maneja el sonido solo">`, 'reviewNote')}</div>
        <p class="hint">Ese día te aparece en Hoy y en el resumen de la mañana.</p></div>
      <div class="f"><span class="lbl">Icono</span><div class="iconpick">${M.DEPT_ICONS.map(x => `<label><input type="radio" name="ic" value="${x}" ${x === (v.ic || 'flag') ? 'checked' : ''}><span>${ic(x)}</span></label>`).join('')}</div></div>
      ${fld('Notas <span class="hint">(opcional)</span>', `<textarea id="notes" name="notes" rows="2" maxlength="400">${esc(v.notes || '')}</textarea>`, 'notes')}
    </form>
    ${d ? `<div class="stack pad-top">${M.isGroupBox(d) ? '' : `<button type="button" class="btn" data-a="dept-send" data-id="${esc(d.id)}">📤 Enviar a ${M.deptHeads(d).length > 1 ? 'los responsables' : 'el responsable'} por WhatsApp</button>`}
      <button type="button" class="btn ghost" data-a="dept-new" data-id="${esc(d.id)}">＋ Agregar un departamento debajo</button></div>` : ''}
    ${d && !M.isGroupBox(d) ? deptTasksHtml(d) : ''}
    ${d && (d.history || []).length ? `<h3 class="sub-h">🕓 Historial</h3><ul class="dept-hist">${[...d.history].reverse().slice(0, 10).map(h => `<li><span class="hint">${esc(fmtShort(h.d))}</span> ${h.op === '+' ? 'Entró' : 'Salió'} <b>${esc(M.personName(h.pid) || h.n || '—')}</b> como ${h.as === 'resp' ? 'responsable' : 'ayudante'}</li>`).join('')}</ul>` : ''}
    ${kids ? `<p class="hint pad-top">Tiene ${kids} ${kids === 1 ? 'departamento' : 'departamentos'} debajo. Si lo eliminas, esos suben un nivel.</p>` : ''}`,
    actions: foot('depts', d?.id),
  });
  // Revisa en vivo quién está marcado como responsable
  const f = document.getElementById('f'), box = document.getElementById('dept-warn');
  if (f && box) f.addEventListener('change', () => {
    const w = M.deptWarnings({ ...v, name: f.querySelector('#name')?.value || v.name }, [...f.querySelectorAll('input[name="headIds"]:checked')].map(x => x.value));
    box.hidden = !w.length; box.textContent = w.length ? `⚠️ ${w.join(' ')}` : '';
  });
}
// Tareas del departamento: las pendientes, asignar una nueva y las sugeridas
function deptTasksHtml(d) {
  const list = M.tasksOfDept(d.id);
  const sug = M.deptSuggestions(d).filter(s => !s.taken);
  const heads = M.deptHeads(d);
  const t0 = today();
  return `<h3 class="sub-h">📋 Tareas${list.length ? ` pendientes <span class="hint">${list.length}</span>` : ''}</h3>
    ${list.length ? `<div class="stack">${list.map(t => `<button type="button" class="card mini" data-a="dept-task" data-id="${esc(t.id)}" data-dept="${esc(d.id)}">
      <strong>${esc(t.title)}</strong>
      <span class="meta">${(t.responsibles || []).length ? `${esc(t.responsibles.join(', '))}` : ''}${t.due ? `${(t.responsibles || []).length ? ' · ' : ''}${t.due < t0 ? `<b class="late">venció el ${esc(fmtShort(t.due))}</b>` : `para el ${esc(fmtShort(t.due))}`}` : ''}${t.status === 'seguimiento' ? ' · En seguimiento' : ''}</span>
    </button>`).join('')}</div>` : ''}
    <button type="button" class="btn pad-top" data-a="dept-assign" data-id="${esc(d.id)}">＋ Asignar una tarea${heads.length ? ` a ${esc(heads.join(', '))}` : ''}</button>
    ${sug.length ? `<p class="hint pad-top">💡 Sugeridas para este departamento. Tócala para revisarla y guardarla:</p>
      <div class="stack">${sug.map(s => `<button type="button" class="card mini" data-a="dept-assign" data-id="${esc(d.id)}" data-v="${s.i}">
        <strong>＋ ${esc(s.t)}</strong><span class="meta">${s.r ? `${esc(M.TASK_REPEATS[s.r])} · ` : ''}la primera vence en ${s.d} días</span></button>`).join('')}</div>` : ''}`;
}
// Abre una tarea nueva para el departamento (vacía o con una sugerida); al guardar vuelve al departamento
export function deptAssign(id, i = '') {
  const d = store.get('depts', id);
  if (!d) return;
  const s = i === '' ? null : M.deptSuggestions(d)[Number(i)];
  const pre = M.deptTaskPreset(d, s);
  const linked = pre.responsibleIds.map(x => M.person(x)).filter(p => p?.accountUid);
  taskSheet(null, { ...pre, sendTo: linked.length === 1 ? linked[0].accountUid : '' }, () => deptSheet(id));
}

// ───── Asignar varias tareas sugeridas a la vez (todos los departamentos) ─────
export function deptSuggestSheet() {
  const me = data.people.find(p => p.isMe);
  const groups = [];
  const walk = list => list.forEach(n => { const sug = M.deptSuggestions(n.d).filter(s => !s.taken); if (sug.length) groups.push({ d: n.d, sug }); walk(n.children); });
  walk(M.deptTree());
  const sup = new Set(M.mySupervisedDepts());
  groups.sort((a, b) => (sup.has(b.d.id) ? 1 : 0) - (sup.has(a.d.id) ? 1 : 0));
  open({
    title: '💡 Tareas sugeridas',
    body: groups.length ? `<form id="f" onsubmit="return false">
      <p class="hint">Marca las que quieres asignar. Cada una se crea para el responsable de su departamento, con su repetición y su fecha. Después puedes cambiar cualquier detalle en la tarea.${sup.size ? ' Primero salen los departamentos que supervisas (👁).' : ''}</p>
      ${groups.map(g => { const heads = [...(M.deptHeadIds(g.d).includes(me?.id) ? ['Tú'] : []), ...M.deptHeads(g.d).filter(n => n !== me?.name)]; return `<h3 class="sub-h">${sup.has(g.d.id) ? '👁 ' : ''}${esc(g.d.name)} <span class="hint">${heads.length ? `★ ${esc(heads.join(', '))}` : 'sin responsable'}</span></h3>
        <div class="checklist">${g.sug.map(s => `<label class="check"><input type="checkbox" name="sug" value="${esc(g.d.id)}|${s.i}"> <span>${esc(s.t)} <span class="hint">${s.r ? `${esc(M.TASK_REPEATS[s.r])} · ` : ''}en ${s.d} días</span></span></label>`).join('')}</div>`; }).join('')}
    </form>` : '<p class="hint">No hay sugerencias pendientes: todos tus departamentos ya tienen sus tareas sugeridas, o aún no hay departamentos en el organigrama.</p>',
    actions: groups.length ? `<button class="btn primary" data-a="dept-suggest-save">Asignar las marcadas</button>` : '',
  });
}
export function deptSuggestSave() {
  const form = document.getElementById('f');
  if (!form) return;
  const picked = new FormData(form).getAll('sug');
  if (!picked.length) { toast('Marca al menos una tarea'); return; }
  let n = 0;
  picked.forEach(v => {
    const [id, i] = String(v).split('|');
    const d = store.get('depts', id);
    const s = d && M.deptSuggestions(d)[Number(i)];
    if (!s || s.taken) return;
    store.upsert('tasks', { id: uid(), ...M.deptTaskPreset(d, s), personId: '', companionId: '', dueTime: '', status: 'pendiente', notes: '', log: [], meetingId: '', fromAgreement: '', doneAt: '' });
    n++;
  });
  close();
  toast(n === 1 ? 'Se asignó 1 tarea' : `Se asignaron ${n} tareas`);
}
function saveDept(id, r, form) {
  const prev = id ? store.get('depts', id) : {};
  const fd = new FormData(form);
  const headIds = fd.getAll('headIds');
  const withHelpers = !!fd.get('hasHelpers');
  const helperIds = withHelpers ? fd.getAll('helperIds').filter(x => !headIds.includes(x)) : [];
  const helperRoles = Object.fromEntries(helperIds.map(h => [h, String(fd.get(`role_${h}`) || '').trim()]).filter(([, t]) => t));
  if (!withHelpers) r.helperNames = '';
  const siblings = (data.depts || []).filter(x => (x.parentId || '') === (r.parentId || '') && x.id !== id);
  const auto = M.canAutoHeads({ ...prev, name: r.name }) ? { autoHeads: !!fd.get('autoHeads') } : {};
  store.upsert('depts', M.withHistory(id ? prev : null, { ...prev, ...auto, id: id || uid(), name: r.name, ic: r.ic || 'flag', parentId: r.parentId || '', headIds, headNames: r.headNames || '', headId: null, headName: null, helperIds, helperRoles, helperNames: r.helperNames || '', notes: r.notes || '',
    reviewAt: r.reviewAt || '', reviewNote: (r.reviewNote || '').trim(),
    order: prev.order ?? (siblings.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0) + 1) }));
  const w = M.deptWarnings({ ...prev, name: r.name }, headIds);
  if (w.length) toast(`Guardado, pero revisa: ${w[0]}`);
  closeOrBack();
}
// Si se elimina uno, los que dependían de él pasan a depender de su «padre»
// ───── Ordenar el organigrama: subir, bajar, sacar un nivel o meter dentro del de arriba ─────
function renumber(list) { list.forEach((d, i) => { if (Number(d.order) !== i + 1) store.upsert('depts', { ...store.get('depts', d.id), order: i + 1 }); }); }
export function deptMove(id, dir) {
  const { list, parent } = M.deptSiblings(id);
  const i = list.findIndex(d => d.id === id);
  if (i < 0) return;
  const d = list[i];
  if (dir === 'up' || dir === 'down') {
    const j = dir === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= list.length) return;
    const l = [...list]; [l[i], l[j]] = [l[j], l[i]];
    return renumber(l);
  }
  if (dir === 'in') {   // queda debajo del que está justo arriba (p. ej. el auxiliar debajo del encargado)
    const host = list[i - 1];
    if (!host) return toast('No hay un departamento arriba para meterlo dentro');
    const kids = (data.depts || []).filter(x => x.parentId === host.id);
    store.upsert('depts', { ...d, parentId: host.id, order: kids.reduce((m, x) => Math.max(m, Number(x.order) || 0), 0) + 1 });
    renumber(list.filter(x => x.id !== id));
    return toast(`Ahora depende de «${host.name}»`);
  }
  if (dir === 'out') {  // sube un nivel: queda justo después del que lo tenía
    if (!parent) return toast('Ya está en el primer nivel');
    const up = M.deptSiblings(parent.id);
    const l = [...up.list]; l.splice(l.findIndex(x => x.id === parent.id) + 1, 0, d);
    store.upsert('depts', { ...d, parentId: up.parent?.id || '' });
    renumber(l);
    renumber(list.filter(x => x.id !== id));
    return toast(`Ahora depende de «${up.parent?.name || 'nadie (arriba de todo)'}»`);
  }
}

// ───── Pegar acuerdos: la app reconoce departamentos y hermanos ─────
// Cada línea «Departamento: Nombre - Nombre, Nombre» se convierte en una propuesta que revisas antes de aplicar.
// Si la línea está debajo de un título que dice «capacitación», se propone como ayudantes «en capacitación».
const STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'e', 'a', 'al', 'para', 'en', 'sfh', 'siervo', 'spte', 'superintendente', 'auxiliares']);
const toks = t => norm(t).replace(/[^a-z0-9ñ ]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !STOP.has(w));
const lev = (a, b) => { const m = a.length, n = b.length; if (!m || !n) return m || n; let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; };
function matchDept(label) {
  const L = toks(label);
  if (!L.length) return null;
  const aux = /auxiliar/i.test(label);
  let best = null, bestScore = 0;
  (data.depts || []).forEach(d => {
    const D = toks(d.name);
    const hit = L.filter(w => D.some(x => x === w || (w.length > 4 && (x.startsWith(w) || w.startsWith(x))))).length;
    let score = hit / L.length - (D.length - hit) * 0.02;
    if (aux !== /auxiliar/i.test(d.name)) score -= 0.3;   // «coordinador auxiliar» es el auxiliar, no el coordinador
    if (score > bestScore) { bestScore = score; best = d; }
  });
  return bestScore >= 0.5 ? best : null;
}
function matchPerson(name) {
  const n = norm(name).trim();
  if (!n) return null;
  const all = data.people.map(p => ({ p, keys: [p.name, ...String(p.aliases || '').split(',')].map(x => norm(x).trim()).filter(Boolean) }));
  let hit = all.find(x => x.keys.includes(n));
  if (!hit && n.split(' ').length >= 2) hit = all.find(x => x.keys.some(k => k.includes(n) || (k.split(' ').length >= 2 && n.includes(k))));
  if (!hit) { let best = null, bs = 0; all.forEach(x => x.keys.forEach(k => { const r = 1 - lev(k, n) / Math.max(k.length, n.length); if (r > bs) { bs = r; best = x; } })); if (bs >= 0.84) hit = best; }
  return hit ? hit.p : null;
}
const cleanName = t => t.replace(/[*°]/g, '').replace(/^\s*(coordinador|coordinadora|siervo|auxiliar|responsable|encargado)\s+/i, '').trim().replace(/\s+/g, ' ').replace(/(^|\s)(\p{L})/gu, (m, s, c) => s + c.toUpperCase());
function parseAgreementsText(text) {
  let ctx = '';
  const out = [];
  String(text || '').split(/\n/).forEach(raw => {
    const line = raw.replace(/^\s*[°•*\-–]+\s*/, '').trim();
    if (!line) return;
    const i = line.indexOf(':');
    if (i < 0 || i > 70) { if (line.length < 60 && !/[.;]$/.test(line)) ctx = line; return; }
    const label = line.slice(0, i).trim(), rest = line.slice(i + 1).trim();
    if (!rest) { ctx = label; return; }
    if (/^(acuerdos?|miscel[aá]neos?|micelaneo|notas?|varios|otros|pendientes?)\b/i.test(label)) { ctx = label; return; }
    // Solo cuenta como nombre lo que empieza con mayúscula (así «hacer lista de inactivos» no se toma por una persona)
    const frags = rest.split(/\s[-–]\s|\s?[-–]\s|\s[-–]|,|;|\s+y\s+|\//).map(x => x.replace(/[*°.]/g, '').trim().replace(/^(coordinador|coordinadora|siervo|auxiliar|responsable|encargado)\s+/i, ''));
    const names = frags.filter(x => x && (matchPerson(x) || /(^|\s)\p{Lu}/u.test(x)) && x.split(/\s+/).length <= 5 && !/\d{2}/.test(x)).map(cleanName);
    if (!names.length) return;
    const training = /capacita/i.test(ctx) || /capacita/i.test(label);
    out.push({ label: label.replace(/\s*\(.*?\)\s*/g, ' ').trim(), dept: matchDept(label), names: names.map(n => ({ n, p: /^(yo|wilc?ker rubio)$/i.test(n) ? data.people.find(x => x.isMe) || matchPerson(n) : matchPerson(n) })), as: training ? 'train' : 'resp' });
  });
  return out;
}
let pasteRows = [];
export function pasteSheet() {
  open({ title: 'Pegar acuerdos',
    body: `<p class="hint">Pega el texto de la junta tal cual. Cada línea con la forma <b>«Departamento: Nombre - Nombre»</b> se convierte en una propuesta. Lo que esté debajo de un título con «capacitación» va como ayudantes en capacitación. Nada se guarda hasta que revises y toques Aplicar.</p>
      <textarea id="paste-txt" rows="10" placeholder="Coordinador auxiliar: Nombre Apellido - Nombre Apellido\nSecretario auxiliar: Nombre Apellido\n\nCapacitación de varones:\nAudio y video: Nombre - Nombre"></textarea>`,
    actions: '<button type="button" class="btn primary" data-a="paste-read">Revisar</button>' });
}
export function pasteRead() {
  pasteRows = parseAgreementsText(document.getElementById('paste-txt')?.value || '');
  if (!pasteRows.length) return toast('No encontré líneas «Departamento: nombres»');
  const deptOpts = sel => `<option value="__new">➕ Crear departamento nuevo</option><option value="__skip">— No aplicar esta línea</option>${[...(data.depts || [])].sort((a, b) => a.name.localeCompare(b.name, 'es')).map(d => `<option value="${esc(d.id)}" ${sel === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}`;
  open({ title: 'Revisar antes de aplicar', back: pasteSheet,
    body: `<p class="hint">✓ = ya está en Personas · ＋ = se agrega como persona nueva. Cambia el departamento o el papel si hace falta.</p>
      <form id="paste-f"><div class="stack">${pasteRows.map((r, i) => `<div class="card paste-row">
        <p class="paste-lbl">«${esc(r.label)}»</p>
        <select name="d${i}" aria-label="Departamento">${deptOpts(r.dept?.id || '__new')}</select>
        <select name="a${i}" aria-label="Papel"><option value="resp" ${r.as === 'resp' ? 'selected' : ''}>★ Responsables</option><option value="ayud">Ayudantes</option><option value="train" ${r.as === 'train' ? 'selected' : ''}>Ayudantes en capacitación</option></select>
        <div class="chips">${r.names.map(x => `<span class="chip static ${x.p ? 'ok' : 'new'}">${x.p ? '✓' : '＋'} ${esc(x.p ? x.p.name : x.n)}</span>`).join('')}</div></div>`).join('')}</div></form>`,
    actions: '<button type="button" class="btn primary" data-a="paste-apply">Aplicar al organigrama</button>' });
}
export function pasteApply() {
  const f = document.getElementById('paste-f');
  if (!f) return;
  const fd = new FormData(f);
  let depts = 0, created = 0;
  pasteRows.forEach((r, i) => {
    const target = fd.get(`d${i}`), as = fd.get(`a${i}`);
    if (target === '__skip') return;
    const ids = r.names.map(x => { if (x.p) return x.p.id; const p = data.people.find(q => norm(q.name) === norm(x.n)) || store.upsert('people', { id: uid(), name: x.n, role: '', privileges: [], groupIds: [], phone: '', notes: '' }); if (!x.p) created++; x.p = p; return p.id; });
    let d = target === '__new' ? null : store.get('depts', target);
    if (!d) d = store.upsert('depts', { id: uid(), name: r.label.replace(/^\p{L}/u, c => c.toUpperCase()), ic: 'flag', parentId: '', headIds: [], helperIds: [], order: (data.depts || []).filter(x => !x.parentId).length + 1 });
    const heads = new Set(M.deptHeadIds(d)), helps = new Set(d.helperIds || []); const roles = { ...(d.helperRoles || {}) };
    ids.forEach(id => { if (as === 'resp') { heads.add(id); helps.delete(id); } else if (!heads.has(id)) { helps.add(id); if (as === 'train' && !roles[id]) roles[id] = 'en capacitación'; } });
    store.upsert('depts', M.withHistory(d, { ...d, headIds: [...heads], headId: null, helperIds: [...helps], helperRoles: roles }));
    depts++;
  });
  close();
  toast(`Listo: ${depts} departamentos actualizados${created ? ` y ${created} personas nuevas` : ''}`);
  hooks.deptsChanged?.();
}

// ───── Enviar a cada responsable lo suyo (WhatsApp) ─────
// Arma un mensaje con el departamento, sus ayudantes, la nota y los acuerdos recientes que lo mencionan.
export function deptSend(id) {
  const d = store.get('depts', id);
  if (!d) return;
  const heads = M.deptHeadIds(d).map(pid => data.people.find(p => p.id === pid)).filter(Boolean);
  const helpers = M.deptHelpers(d);
  const words = [d.name, ...heads.map(p => p.name)].map(norm);
  const since = addDays(today(), -60);
  const agreements = data.meetings.filter(m => m.date >= since).sort((a, b) => b.date.localeCompare(a.date))
    .flatMap(m => String(m.notes || '').split('\n').map(l => l.replace(/^\s*[-•*]\s*/, '').trim()).filter(l => l && words.some(w => w.length > 3 && norm(l).includes(w))).map(l => `• ${l}`)).slice(0, 8);
  const cg = M.profile().congre || {};
  const msg = n => [
    `Hola${n ? `, ${n.split(' ')[0]}` : ''}. Te comparto lo de tu responsabilidad${cg.name ? ` en la congregación ${cg.name}` : ''}:`,
    '', `🏛 *${d.name}*`,
    heads.length ? `★ Responsable${heads.length > 1 ? 's' : ''}: ${heads.map(p => p.name).join(', ')}` : '',
    helpers.length ? `🤝 Ayudantes: ${helpers.join(', ')}` : '',
    d.reviewAt ? `🎓 Revisaremos cómo van el ${fmtShort(d.reviewAt)}${d.reviewNote ? ` (${d.reviewNote})` : ''}` : '',
    d.notes ? `📝 ${d.notes}` : '',
    agreements.length ? `\nAcuerdos recientes:\n${agreements.join('\n')}` : '',
    '', 'Gracias por tu buen trabajo.',
  ].filter(x => x !== '').join('\n');
  const withPhone = heads.filter(p => p.phone);
  if (withPhone.length === 1 && heads.length === 1) { window.open(`${waLink(withPhone[0].phone)}?text=${encodeURIComponent(msg(withPhone[0].name))}`, '_blank'); return; }
  if (withPhone.length) {
    open({ title: 'Enviar a cada responsable', back: () => deptSheet(id),
      body: `<p class="hint">Toca a cada uno para abrir WhatsApp con su mensaje.</p><div class="stack">${heads.map(p => p.phone
        ? `<a class="btn" href="${waLink(p.phone)}?text=${encodeURIComponent(msg(p.name))}" target="_blank" rel="noopener">💬 ${esc(p.name)}</a>`
        : `<button class="btn ghost" data-a="dept-send-share" data-id="${esc(id)}" data-v="${esc(p.id)}">📤 ${esc(p.name)} <small>(sin teléfono: compartir)</small></button>`).join('')}</div>` });
    return;
  }
  shareOut(d.name, msg(heads.length === 1 ? heads[0].name : ''));
}
export function deptSendShare(id, pid) {
  const d = store.get('depts', id); const p = data.people.find(x => x.id === pid);
  if (!d) return;
  deptSend.last = pid;
  shareOut(d.name, `Hola${p ? `, ${p.name.split(' ')[0]}` : ''}. Te comparto lo de tu responsabilidad: *${d.name}*.${M.deptHelpers(d).length ? `\nAyudantes: ${M.deptHelpers(d).join(', ')}` : ''}${d.notes ? `\n${d.notes}` : ''}`);
}

// Datos de la congregación (salen arriba del organigrama y en la imagen)
export function congreSheet() {
  const c = M.profile().congre || {};
  open({
    title: 'Datos de la congregación', focus: '#cname',
    body: `${formTag('congre')}
      <div class="two">${fld('Nombre', `<input id="cname" name="name" maxlength="60" value="${esc(c.name || '')}" placeholder="Ej. Central">`, 'cname')}
        ${fld('Número', `<input id="cnum" name="number" maxlength="12" inputmode="numeric" value="${esc(c.number || '')}">`, 'cnum')}</div>
      ${fld('Circuito', `<input id="circ" name="circuit" maxlength="60" value="${esc(c.circuit || '')}">`, 'circ')}
      ${meetPick('midweek', 'Reunión de entre semana', c, [1, 2, 3, 4, 5])}
      ${meetPick('weekend', 'Reunión del fin de semana', c, [6, 0])}
      ${fld('Dirección del Salón', `<input id="addr" name="address" maxlength="120" value="${esc(c.address || '')}">`, 'addr')}
      <label class="check"><input type="checkbox" name="autoMeetings" ${c.autoMeetings === false ? '' : 'checked'}> 📅 Poner estas reuniones en mi agenda cada semana</label>
      <p class="hint">Si cambias el día o la hora, tu agenda se actualiza sola (se usan tus eventos de reunión si ya los tienes).</p>
    </form>`,
    actions: '<button type="submit" form="f" class="btn primary">Guardar</button>',
  });
}
// Día y hora de cada reunión (se guarda también el texto «Miércoles 6:30 p. m.» para el organigrama y la imagen)
const WDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
function parseMeet(txt) {   // lee lo que se había escrito a mano: «Miércoles 6:30 p. m.»
  const n = norm(txt || '');
  const d = WDAYS.findIndex(w => n.includes(norm(w).slice(0, 3)));
  const m = n.match(/(\d{1,2})(?::(\d{2}))?\s*(a|p)?/);
  let t = '';
  if (m) { let h = Number(m[1]) % 12; if (m[3] === 'p' || (!m[3] && h < 7)) h += 12; t = `${String(h).padStart(2, '0')}:${m[2] || '00'}`; }
  return { d: d >= 0 ? String(d) : '', t };
}
function meetPick(k, label, c, days) {
  const old = parseMeet(c[k]);
  const d = c[`${k}Day`] ?? old.d, t = c[`${k}Time`] || old.t;
  return `<div class="f"><span class="lbl">${label}</span><div class="two">
    <select name="${esc(k)}Day" aria-label="Día de la ${label.toLowerCase()}"><option value="">Día…</option>${days.map(i => `<option value="${i}" ${String(d) === String(i) ? 'selected' : ''}>${WDAYS[i]}</option>`).join('')}<option disabled>──</option>${[0, 1, 2, 3, 4, 5, 6].filter(i => !days.includes(i)).map(i => `<option value="${i}" ${String(d) === String(i) ? 'selected' : ''}>${WDAYS[i]}</option>`).join('')}</select>
    <input type="time" name="${esc(k)}Time" value="${esc(t)}" aria-label="Hora de la ${label.toLowerCase()}"></div></div>`;
}
const meetText = (d, t) => (d !== '' && d != null ? WDAYS[Number(d)] : '') + (t ? ` ${fmtTime(t)}` : '');
// Las reuniones de la congregación como eventos semanales de la agenda (sin duplicar los que ya tenías)
function syncMeetings(c) {
  const DEF = { midweek: { t: 'Reunión de entre semana', re: /entre\s*semana|vida y ministerio/i }, weekend: { t: 'Reunión del fin de semana', re: /fin de semana|p[uú]blica|atalaya/i } };
  let n = 0;
  Object.entries(DEF).forEach(([k, d]) => {
    const day = c[`${k}Day`], time = c[`${k}Time`];
    if (day === '' || day == null || !time) return;
    const ev = data.events.find(e => e.congreAuto === k)
      || data.events.find(e => !e.sharedId && e.repeat === 'weekly' && d.re.test(e.title || '') && (e.category === 'reunion' || !e.category));
    let date = ev?.date || today();   // se corre al día de la semana elegido (sin perder el historial del evento)
    while (new Date(`${date}T12:00:00`).getDay() !== Number(day)) date = addDays(date, 1);
    const next = { ...(ev || { id: uid(), title: d.t, category: 'reunion', notes: '', companionId: '' }), date, time, repeat: 'weekly', congreAuto: k, place: ev?.place || c.address || '' };
    if (!ev || ev.date !== next.date || ev.time !== next.time || ev.congreAuto !== k || ev.repeat !== 'weekly' || (!ev.place && next.place)) { store.upsert('events', next); n++; }
  });
  if (n) setTimeout(() => toast('Tu agenda ya tiene las reuniones con el día y la hora nuevos'), 900);
}
function saveCongre(r) {
  const cur = M.profile();
  const congre = { ...(cur.congre || {}), name: r.name || '', number: r.number || '', circuit: r.circuit || '', address: r.address || '',
    midweekDay: r.midweekDay ?? '', midweekTime: r.midweekTime || '', weekendDay: r.weekendDay ?? '', weekendTime: r.weekendTime || '' };
  congre.midweek = meetText(congre.midweekDay, congre.midweekTime).trim();
  congre.weekend = meetText(congre.weekendDay, congre.weekendTime).trim();
  congre.autoMeetings = !!r.autoMeetings;
  store.upsert('profile', { ...cur, id: 'me', congre }, { explicit: true });
  if (congre.autoMeetings) syncMeetings(congre);
  toast('Datos guardados');
  close();
}

// Los sugeridos que borras quedan anotados para que «Sugeridos» no los vuelva a traer.
export function deptRemove(id) { deptRemoveMany([id]); close(); }
export function deptRemoveMany(ids) {
  const gone = new Set(ids);
  const before = (data.depts || []).map(d => ({ ...d }));
  const items = before.filter(d => gone.has(d.id));
  if (!items.length) return 0;
  const byId = new Map(before.map(d => [d.id, d]));
  const upTo = pid => { let p = pid; while (p && gone.has(p)) p = byId.get(p)?.parentId || ''; return p || ''; };
  before.filter(d => !gone.has(d.id) && gone.has(d.parentId)).forEach(k => store.upsert('depts', { ...k, parentId: upTo(k.parentId) }));
  items.forEach(d => store.remove('depts', d.id));
  const keys = items.map(d => d.sk || M.DEPT_SUGGESTED.find(s => norm(s.n) === norm(d.name))?.k).filter(Boolean);
  if (keys.length) store.patchProfile(v => ({ deptSkipped: [...new Set([...(v.deptSkipped || []), ...keys])] }));
  toast(items.length === 1 ? 'Departamento eliminado' : `${items.length} departamentos eliminados`, 'Deshacer', () => {
    before.forEach(d => { const cur = store.get('depts', d.id); if (!cur || cur.parentId !== d.parentId) store.restore('depts', d); });
    if (keys.length) store.patchProfile(v => ({ deptSkipped: (v.deptSkipped || []).filter(k => !keys.includes(k)) }));
    hooks.deptsChanged?.();
  });
  return items.length;
}
export function deptRestoreSkipped() {
  store.patchProfile({ deptSkipped: [] });
  setTimeout(deptLoadSuggested, 0);
}
// Carga la lista sugerida: agrega los que falten y acomoda los de la lista anterior (nombre y lugar nuevos),
// sin tocar sus responsables ni ayudantes. Los departamentos que creaste tú no se mueven.
export function deptLoadSuggested() {
  const byName = new Map((data.depts || []).map(d => [norm(d.name), d]));
  const bySk = new Map((data.depts || []).filter(d => d.sk).map(d => [d.sk, d]));
  const skipped = new Set(M.profile().deptSkipped || []);
  const idOf = {};
  const parentOf = k => { let s = M.DEPT_SUGGESTED.find(x => x.k === k); while (s?.p && !idOf[s.p]) s = M.DEPT_SUGGESTED.find(x => x.k === s.p); return s?.p ? idOf[s.p] : ''; };
  let added = 0, fixed = 0;
  M.DEPT_SUGGESTED.forEach((s, i) => {
    const hit = bySk.get(s.k) || [s.n, ...(s.old || [])].map(n => byName.get(norm(n))).find(Boolean);
    const parentId = parentOf(s.k);
    if (hit) {
      idOf[s.k] = hit.id;
      const isOld = norm(hit.name) === norm(s.n) || (s.old || []).some(o => norm(o) === norm(hit.name));
      const renamed = isOld || !hit.sk ? s.n : hit.name;   // si ya lo renombraste tú, se respeta
      if (hit.name !== renamed || (hit.parentId || '') !== parentId || (s.info && !hit.info) || hit.sk !== s.k) {
        store.upsert('depts', { ...hit, name: renamed, parentId: hit.sk ? hit.parentId : parentId, sk: s.k, info: hit.info || s.info || '', order: hit.order ?? i + 1 });
        fixed++;
      }
      return;
    }
    if (skipped.has(s.k)) return;   // lo quitaste antes: no se vuelve a traer
    const id = uid();
    idOf[s.k] = id;
    store.upsert('depts', { id, sk: s.k, name: s.n, ic: s.ic, parentId, headIds: [], headNames: '', helperIds: [], helperNames: '', notes: '', info: s.info || '', order: i + 1 });
    added++;
  });
  toast(added || fixed ? `Listo: ${added} nuevos${fixed ? ` y ${fixed} acomodados` : ''}. Toca cada uno para poner a sus responsables` : 'Ya tenías todos los departamentos sugeridos');
}

// Estas tres conservan la hoja anterior (p. ej. el grupo desde el que se abrió la ficha)
export function editPerson(id) { const b = backFn; personSheet(id, () => personDetail(id, b)); }
export function newTaskFor(id) { const b = backFn; taskSheet(null, { personId: id }, () => personDetail(id, b)); }

// ───────────── Grupo ─────────────

export function groupSheet(id, back) {
  const g = id ? store.get('groups', id) : null;
  const v = g || { name: '', notes: '' };
  const people = sortedPeople();
  open({
    title: g ? 'Editar grupo' : 'Nuevo grupo', back, focus: g ? null : '#name',
    body: `${formTag('group', g?.id)}
      ${fld('Nombre del grupo', `<input id="name" name="name" required maxlength="80" value="${esc(v.name)}" placeholder="Ej. Ancianos de la congregación">`, 'name')}
      ${fld('Notas', `<textarea id="notes" name="notes" rows="2">${esc(v.notes || '')}</textarea>`, 'notes')}
      <div class="f"><span class="lbl">Personas del grupo</span>
        ${people.length
          ? `<div class="checklist">${people.map(p => `<label class="check"><input type="checkbox" name="member" value="${esc(p.id)}" ${g && (p.groupIds || []).includes(g.id) ? 'checked' : ''}> <span>${esc(p.name)}${p.role ? ` <span class="hint">${esc(p.role)}</span>` : ''}</span></label>`).join('')}</div>`
          : '<p class="hint">Aún no has agregado personas. Créalas en la pestaña Personas y luego súmalas aquí.</p>'}
      </div>
    </form>`,
    actions: foot('groups', g?.id),
  });
}

function saveGroup(id, form) {
  const r = formValues(form);
  const members = new FormData(form).getAll('member');
  const g = store.upsert('groups', { ...(id ? store.get('groups', id) : {}), id: id || uid(), name: r.name, notes: r.notes });
  [...data.people].forEach(p => {
    const has = (p.groupIds || []).includes(g.id), want = members.includes(p.id);
    if (has !== want) {
      const ids = p.groupIds || [];
      const nextIds = want ? [...ids, g.id] : ids.filter(x => x !== g.id);
      const groupLeftAt = M.updateGroupMembership(ids, nextIds, p.groupLeftAt);
      store.upsert('people', { ...p, groupIds: nextIds, groupLeftAt });
    }
  });
  if (backFn) closeOrBack(); else groupDetail(g.id);
}

export function groupDetail(id, back = null) {
  const g = store.get('groups', id);
  if (!g) return close();
  const members = sortedPeople().filter(p => (p.groupIds || []).includes(id));
  const former = M.formerMembers(id);
  open({
    title: g.name, back,
    body: `${g.notes ? `<p class="prose">${esc(g.notes)}</p>` : ''}
      <h3 class="sub-h">${members.length} ${members.length === 1 ? 'persona' : 'personas'}</h3>
      ${members.length
        ? `<div class="stack">${members.map(p => `<button class="card mini" data-a="person-in-sheet" data-id="${esc(p.id)}" data-bk="group" data-bid="${esc(id)}"><strong>${esc(p.name)}</strong>${p.role ? `<span class="meta">${esc(p.role)}</span>` : ''}</button>`).join('')}</div>`
        : '<p class="hint">Este grupo aún no tiene personas. Toca «Editar» para sumarlas.</p>'}
      ${former.length ? `<h3 class="sub-h">Ya no forman parte</h3><div class="stack">${former.map(f => `<button class="card mini" data-a="person-in-sheet" data-id="${esc(f.person.id)}" data-bk="group" data-bid="${esc(id)}"><strong>${esc(f.person.name)}</strong><span class="meta">Desde ${fmtShort(f.leftAt)}</span></button>`).join('')}</div>` : ''}`,
    actions: `<button type="button" class="btn ghost" data-a="edit-group" data-id="${esc(id)}">Editar</button><button type="button" class="btn primary" data-a="sheet-close">Listo</button>`,
  });
}

// ───────────── Nota ─────────────

export function noteSheet(id, back) {
  const n = id ? store.get('notes', id) : null;
  if (n?.sharedItemId) return sharedItemSheet(n.sharedItemId, back || null);   // 👥 compartida por otra cuenta
  // Fecha por defecto: la que ya tenga la nota, o si es una nota vieja sin fecha, cuándo se creó; para una nota nueva, hoy.
  const date = n ? (n.date || (n.createdAt ? dateOf(n.createdAt) : today())) : today();
  const v = { title: '', body: '', tag: '', pinned: false, meetingId: '', personId: '', ...n, date };
  const tags = [...new Set(data.notes.map(x => x.tag).filter(Boolean))];
  const meetingsSelect = `<select id="meetingId" name="meetingId"><option value="">Ninguna</option>${[...data.meetings].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(m => `<option value="${esc(m.id)}" ${m.id === v.meetingId ? 'selected' : ''}>${esc(m.title)} — ${fmtShort(m.date)}</option>`).join('')}</select>`;
  open({
    title: n ? 'Editar nota' : 'Nueva nota', back, focus: n ? null : '#title',
    body: `${formTag('note', n?.id)}
      ${fld('Título', `<input id="title" name="title" maxlength="120" value="${esc(v.title)}">`, 'title')}
      <div class="two">
        ${fld('Fecha', `<input id="date" name="date" type="date" value="${esc(v.date)}">`, 'date')}
        ${fld('Etiqueta', `<input id="tag" name="tag" list="tag-list" maxlength="40" value="${esc(v.tag || '')}" placeholder="Ej. Ideas"><datalist id="tag-list">${tags.map(t => `<option value="${esc(t)}">`).join('')}</datalist>`, 'tag')}
      </div>
      ${fld('Contenido', `<textarea id="body" name="body" rows="10">${esc(v.body || '')}</textarea>${micButton('body')}`, 'body')}
      <label class="check"><input type="checkbox" name="pinned" ${v.pinned ? 'checked' : ''}> Fijar arriba</label>
      ${data.meetings.length ? fld('Vincular a una reunión', meetingsSelect, 'meetingId') : ''}
      ${fld('Vincular a una persona', peopleSelect('personId', v.personId, 'Nadie'), 'personId')}
    </form>
    ${n ? shareBlock('notes', n) : ''}
    ${n && isCloud && session.isAdmin ? `<button type="button" class="btn ghost pad-top" data-a="send-note" data-id="${esc(n.id)}">📤 Enviar una copia a otra cuenta</button>` : ''}`,
    actions: foot('notes', n?.id),
  });
}

function saveNote(id, r) {
  if (!r.title && !r.body) { toast('Escribe un título o el contenido'); return; }
  const prev = id ? store.get('notes', id) : {};
  store.upsert('notes', { ...prev, id: id || uid(), title: r.title, body: r.body, tag: r.tag, pinned: r.pinned === 'on', date: r.date, meetingId: r.meetingId, personId: r.personId });
  closeOrBack();
}

// ───────────── Mi Informe: perfil, categorías y registro de tiempo ─────────────

// Categorías personalizadas que se están editando en Mi perfil (mientras la hoja está abierta).
// Las que ya tienen registros no se borran: se archivan, para que esos registros sigan mostrando su nombre.
let catDraft = [];
let catEditIdx = -1;        // posición de la categoría que se está editando (-1 = agregando una nueva)
let catIconManual = false;  // si el usuario eligió el icono a mano, ya no se sugiere por el nombre

function catDraftHtml() {
  const rows = catDraft.map((c, i) => c.archived ? '' : `<div class="mini-row">
      <button type="button" class="cat-row" data-a="cat-edit" data-i="${i}" aria-label="Editar ${esc(c.n)}">${ic(c.ic || 'clip')}<span>${esc(c.n)}${c.credito ? ' <span class="hint">(crédito)</span>' : ''}</span></button>
      <button type="button" class="icon-btn" data-a="cat-remove" data-i="${i}" aria-label="Quitar ${esc(c.n)}">${ic('x', 'sm')}</button></div>`).join('');
  return rows ? `<div class="mini-list">${rows}</div>` : '<p class="hint">Aún no agregaste categorías propias.</p>';
}

const iconPickerHtml = sel => `<div class="icon-pick" role="radiogroup" aria-label="Icono de la categoría">${M.CAT_ICONS.map(([k, n]) =>
  `<label class="icon-opt" title="${esc(n)}"><input type="radio" name="catIcon" value="${esc(k)}" ${k === sel ? 'checked' : ''}><span>${ic(k)}</span><small>${esc(n)}</small></label>`).join('')}</div>`;

export function profileSheet() {
  const v = M.profile();
  catDraft = v.customCats ? v.customCats.map(c => ({ ...c })) : [];
  catEditIdx = -1; catIconManual = false;
  // Tus nombramientos salen de tu ficha «soy yo» en Personas y de Congregación (una sola fuente)
  const meP = data.people.find(p => p.isMe);
  const fromMe = meP ? [...String(meP.role || '').split(','), ...(meP.privileges || [])].map(x => x.trim()).filter(x => M.PUBLISHER_ROLES.some(r => norm(r) === norm(x))).map(x => M.PUBLISHER_ROLES.find(r => norm(r) === norm(x))) : [];
  // …y los cargos que atiendes en el organigrama (coordinador, secretario, superintendente de servicio)
  const fromOrg = meP ? [['coord', 'Coordinador del cuerpo de ancianos'], ['secre', 'Secretario'], ['serv', 'Superintendente de servicio']].filter(([k]) => M.headsOf(k).some(pp => pp.id === meP.id)).map(x => x[1]) : [];
  const roles = [...new Set([...M.profileRoles(v), ...fromMe, ...fromOrg])];
  const extra = roles.filter(r => !M.PUBLISHER_ROLES.includes(r)).join(', ');
  const myDepts = meP ? M.deptsOfPerson(meP.id) : [];
  const otherPriv = meP ? (meP.privileges || []).filter(x => !M.PUBLISHER_ROLES.some(r => norm(r) === norm(x)) && !/^var[oó]n bautizado/i.test(x)) : [];
  const typeInfo = isCloud && M.templates()[session.type] ? M.typeName(session.type) : '';
  open({
    title: 'Mi perfil',
    body: `${formTag('profile', 'me')}
      ${avatarPicker('photo', ic('clock'), v.photo || data.people.find(p => p.isMe)?.photo || '')}
      <div class="two">
        ${fld('Tu nombre', `<input id="myName" name="myName" maxlength="80" value="${esc(v.myName || '')}" placeholder="Ej. Antonio Rojas" autocomplete="name">`, 'myName')}
        ${fld('Cómo te escriben', `<input id="myAliases" name="myAliases" maxlength="120" value="${esc(v.myAliases || '')}" placeholder="Ej. Tony, Antonio J.">`, 'myAliases')}
      </div>
      <p class="hint">Así la app reconoce en los acuerdos de las reuniones cuáles te tocan a ti, aunque tu nombre esté mal escrito.</p>
      ${typeInfo ? `<p class="hint">Tipo de perfil: <b>${esc(typeInfo)}</b> (lo asigna el administrador).</p>` : ''}
      <div class="f"><span class="lbl">Sirvo como… <span class="hint">(puedes marcar varias)</span></span>
        <div class="checklist">${M.PUBLISHER_ROLES.map(r => `<label class="check"><input type="checkbox" name="roles" value="${esc(r)}" ${roles.includes(r) ? 'checked' : ''}> <span>${esc(r)}</span></label>`).join('')}</div>
        <input id="roleOtro" name="roleOtro" maxlength="80" value="${esc(extra)}" placeholder="Otro (escríbelo; separa varios con coma)" aria-label="Otro servicio">
      </div>
      ${meP && (myDepts.length || otherPriv.length) ? `<div class="f"><span class="lbl">🏛 En Congregación</span>
        <div class="chips wrap">${myDepts.map(x => `<button type="button" class="chip" data-a="dept" data-id="${esc(x.d.id)}">${x.head ? '★ ' : ''}${esc(x.d.name)}</button>`).join('')}${otherPriv.map(x => `<span class="chip static">${esc(x)}</span>`).join('')}</div>
        <p class="hint">Salen solos del organigrama y de tu ficha en Personas. Para cambiarlos, hazlo allá: aquí se actualizan.</p></div>` : ''}
      ${!meP ? '<p class="hint">Marca tu ficha en Personas con «Soy yo» para que aquí salgan tus responsabilidades de Congregación.</p>' : ''}
      <label class="check"><input type="checkbox" id="goalEnabled" name="goalEnabled" ${v.goalEnabled ? 'checked' : ''}> Meta personal</label>
      <div class="two">
        ${fld('Meta mensual (h)', `<input id="goalMonthly" name="goalMonthly" type="number" min="0" inputmode="numeric" value="${esc(v.goalMonthly ?? '')}">`, 'goalMonthly')}
        ${fld('Meta anual (h)', `<input id="goalAnnual" name="goalAnnual" type="number" min="0" inputmode="numeric" value="${esc(v.goalAnnual ?? '')}">`, 'goalAnnual')}
      </div>
      <div class="f"><span class="lbl">Categorías propias de Mi Informe</span>
        <p class="hint">Además de las fijas (Servicio del Campo, LDC, Betel…), agrega las tuyas, por ejemplo «CEH», con su icono y si cuentan como tiempo de crédito. Toca una para editarla.</p>
        <div id="cats-box">${catDraftHtml()}</div>
        <div class="cat-editor">
          <input id="cat-name" maxlength="40" placeholder="Nombre de la categoría" aria-label="Nombre de la categoría">
          <label class="check"><input type="checkbox" id="cat-credito"> Es tiempo de crédito (como LDC o Betel)</label>
          <span class="hint">Icono</span>
          <div id="icon-box">${iconPickerHtml('clip')}</div>
          <div class="quick"><button type="button" class="btn" id="cat-save" data-a="cat-add">Agregar categoría</button><button type="button" class="btn ghost" id="cat-cancel" data-a="cat-cancel" hidden>Cancelar</button></div>
        </div>
        <input type="hidden" id="customCats" name="customCats" value="${esc(JSON.stringify(catDraft))}">
      </div>
    </form>`,
    actions: `<button type="submit" form="f" class="btn primary">Guardar</button>`,
  });
}

const selectedIcon = () => document.querySelector('input[name="catIcon"]:checked')?.value || 'clip';
function setIcon(k) {
  const r = document.querySelector(`input[name="catIcon"][value="${k}"]`);
  if (r) r.checked = true;
}

// Mientras se escribe el nombre, se sugiere un icono (CEH → médico, LDC → construcción…)
export function catNameInput(name) { if (!catIconManual) setIcon(M.suggestIcon(name)); }
export function catIconPicked() { catIconManual = true; }

// Agrega una categoría nueva, o guarda los cambios de la que se está editando (sin perder lo demás del formulario)
export function catAdd() {
  const input = document.getElementById('cat-name');
  const credito = document.getElementById('cat-credito');
  const n = (input?.value || '').trim();
  if (!n) { input?.focus(); return; }
  const item = { n, credito: !!credito?.checked, ic: selectedIcon() };
  if (catEditIdx >= 0 && catDraft[catEditIdx]) catDraft[catEditIdx] = { ...catDraft[catEditIdx], ...item };
  else catDraft = [...catDraft, { key: uid(), ...item }];
  catCancel();
  refreshCats();
}
export function catEdit(i) {
  const c = catDraft[Number(i)];
  if (!c) return;
  catEditIdx = Number(i); catIconManual = true;
  document.getElementById('cat-name').value = c.n;
  document.getElementById('cat-credito').checked = !!c.credito;
  setIcon(c.ic || 'clip');
  document.getElementById('cat-save').textContent = 'Guardar cambios';
  document.getElementById('cat-cancel').hidden = false;
  document.getElementById('cat-name').focus();
}
export function catCancel() {
  catEditIdx = -1; catIconManual = false;
  const input = document.getElementById('cat-name');
  if (input) input.value = '';
  const credito = document.getElementById('cat-credito');
  if (credito) credito.checked = false;
  setIcon('clip');
  const save = document.getElementById('cat-save');
  if (save) save.textContent = 'Agregar categoría';
  const cancel = document.getElementById('cat-cancel');
  if (cancel) cancel.hidden = true;
}
export function catRemove(i) {
  const idx = Number(i);
  const c = catDraft[idx];
  if (!c) return;
  const used = data.entries.some(e => e.category === c.key);
  catDraft = used ? catDraft.map((x, j) => (j === idx ? { ...x, archived: true } : x)) : catDraft.filter((_, j) => j !== idx);
  if (used) toast('Se ocultó; tus registros con esa categoría se conservan');
  if (catEditIdx === idx) catCancel();
  refreshCats();
}
function refreshCats() {
  const box = document.getElementById('cats-box');
  const hidden = document.getElementById('customCats');
  if (box) box.innerHTML = catDraftHtml();
  if (hidden) hidden.value = JSON.stringify(catDraft);
}

function saveProfile(r, form) {
  let customCats = [];
  try { customCats = JSON.parse(r.customCats || '[]'); } catch { customCats = []; }
  const checked = new FormData(form).getAll('roles');
  const typed = String(r.roleOtro || '').split(',').map(x => x.trim()).filter(Boolean);
  const roles = [...new Set([...checked, ...typed])];
  // Los nombramientos también quedan en tu ficha «soy yo» (así Congregación y Mi perfil dicen lo mismo)
  const meP = data.people.find(p => p.isMe);
  if (meP) {
    const isPriv = x => M.PRIVILEGES.some(pp => norm(pp) === norm(x));
    const managed = M.PUBLISHER_ROLES.filter(isPriv);
    const keep = (meP.privileges || []).filter(x => !managed.some(m => norm(m) === norm(x)));
    const privileges = [...keep, ...checked.filter(isPriv)];
    const role = !meP.role && checked.includes('Anciano') ? 'Anciano' : meP.role;
    if (JSON.stringify(privileges) !== JSON.stringify(meP.privileges || []) || role !== meP.role) store.upsert('people', { ...meP, privileges, role, name: meP.name || r.myName }, { explicit: true });
  }
  store.upsert('profile', { ...M.profile(), id: 'me', myName: r.myName || '', myAliases: r.myAliases || '', roles, role: roles.join(', '), photo: r.photo, goalEnabled: r.goalEnabled === 'on', goalMonthly: r.goalMonthly, goalAnnual: r.goalAnnual, customCats }, { explicit: true });
  closeOrBack();
}

// Elegir la categoría antes de registrar tiempo
export function catPickSheet(mid, back, from = '') {
  open({
    title: 'Mi Informe', back,
    body: `<div class="cat-list">${Object.entries(M.allServicioCats()).map(([k, c]) =>
      `<button type="button" class="cat-btn" style="--c:${esc(c.c)}" data-a="new-entry" data-cat="${esc(k)}" data-mid="${esc(mid || '')}"${from ? ` data-from="${esc(from)}"` : ''}>${ic(c.ic)}<span>${esc(c.n)}<small>${c.credito ? 'Tiempo de crédito' : 'Tiempo de servicio'}</small></span></button>`
    ).join('')}</div>`,
  });
}

// Nombres de curso bíblico del registro que se está editando (mientras la hoja está abierta)
let studyDraft = [];

function studiesListHtml() {
  return studyDraft.length
    ? `<div class="mini-list">${studyDraft.map((n, i) => `<div class="mini-row"><span>${esc(n)}</span><button type="button" class="icon-btn" data-a="study-remove" data-i="${i}" aria-label="Quitar ${esc(n)}">${ic('x', 'sm')}</button></div>`).join('')}</div>`
    : '<p class="hint">Aún no has agregado ningún curso bíblico a este registro.</p>';
}

// Campos adicionales del registro (cartas, publicaciones…): los que elegiste en Mi Informe → Campos adicionales
function extraFieldsHtml(ex = {}) {
  const fields = M.infoFields();
  if (!fields.length) return '';
  return `<div class="f"><span class="lbl">Otros datos <span class="hint">(opcional)</span></span>
    <div class="xf-grid">${fields.map(f => `<div class="xf"><span class="xf-n">${esc(f.ic)} ${esc(f.n)}</span>
      <span class="xf-in">${f.dec ? '' : `<button type="button" class="icon-btn" data-a="xf-adj" data-k="${esc(f.id)}" data-d="-1" aria-label="Quitar uno: ${esc(f.n)}">−</button>`}
      ${f.dec ? `<input name="x_${esc(f.id)}" type="text" inputmode="decimal" maxlength="10" value="${ex[f.id] ? esc(M.fmtExtra(f, ex[f.id])) : ''}" placeholder="0" aria-label="${esc(f.n)}">`
        : `<input name="x_${esc(f.id)}" type="number" min="0" step="1" inputmode="numeric" value="${ex[f.id] ? esc(String(ex[f.id])) : ''}" placeholder="0" aria-label="${esc(f.n)}">`}
      ${f.dec ? '' : `<button type="button" class="icon-btn" data-a="xf-adj" data-k="${esc(f.id)}" data-d="1" aria-label="Sumar uno: ${esc(f.n)}">+</button>`}</span></div>`).join('')}</div></div>`;
}
export function extraAdjust(k, d) {
  const input = document.querySelector(`#f input[name="x_${CSS.escape(k)}"]`);
  if (!input) return;
  input.value = String(Math.max(0, (parseInt(input.value, 10) || 0) + Number(d)));
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
function readExtras(r, prev = {}) {
  const out = { ...prev };   // lo de campos que ya no usas se conserva
  M.infoFields().forEach(f => {
    const raw = String(r[`x_${f.id}`] ?? '').replace(',', '.').trim();
    const n = f.dec ? Math.round((Number(raw) || 0) * 100) / 100 : Math.round(Number(raw) || 0);
    if (n > 0) out[f.id] = n; else delete out[f.id];
  });
  return out;
}

// Elegir los campos adicionales de Mi Informe
export function infoFieldsSheet(back) {
  const cur = M.infoFields();
  const on = new Set(cur.map(f => f.id));
  const custom = cur.filter(f => !M.INFO_PRESETS.some(p => p.id === f.id));
  const row = (f, checked) => `<label class="check xf-pick"><input type="checkbox" name="fid" value="${esc(f.id)}" data-n="${esc(f.n)}" data-ic="${esc(f.ic)}" ${f.dec ? 'data-dec="1"' : ''} ${checked ? 'checked' : ''}> ${esc(f.ic)} ${esc(f.n)}</label>`;
  open({
    title: '➕ Campos adicionales', back,
    body: `${formTag('infofields', 'me')}
      <p class="hint">Elige qué más quieres anotar junto con tu tiempo. Aparecen al registrar y se suman en los totales del mes y del año. Son solo para ti.</p>
      <div class="stack pad" id="xf-list">${M.INFO_PRESETS.map(f => row(f, on.has(f.id))).join('')}${custom.map(f => row(f, true)).join('')}</div>
      <div class="f"><label for="xf-new">Otro campo</label>
        <div class="log-add"><input id="xf-new" maxlength="30" placeholder="Ej. Tratados, Invitaciones"><button type="button" class="btn" data-a="xf-new">Agregar</button></div>
        <p class="hint">Si quitas un campo, lo que ya anotaste no se borra: vuelve a salir si lo activas otra vez.</p></div>
    </form>`,
    actions: '<button type="submit" form="f" class="btn primary">Guardar</button>',
  });
}
export function infoFieldNew() {
  const input = document.getElementById('xf-new'), list = document.getElementById('xf-list');
  const n = (input?.value || '').trim().replace(/\s+/g, ' ');
  if (!n) { input?.focus(); return; }
  if ([...list.querySelectorAll('input[name="fid"]')].some(i => norm(i.dataset.n) === norm(n))) { toast('Ese campo ya está en la lista'); return; }
  const id = `c_${uid().slice(0, 8)}`;
  list.insertAdjacentHTML('beforeend', `<label class="check xf-pick"><input type="checkbox" name="fid" value="${esc(id)}" data-n="${esc(n)}" data-ic="📌" checked> 📌 ${esc(n)}</label>`);
  input.value = '';
}
function saveInfoFields(form) {
  const infoFields = [...form.querySelectorAll('input[name="fid"]:checked')].map(i => ({ id: i.value, n: i.dataset.n, ic: i.dataset.ic || '📌', ...(i.dataset.dec ? { dec: true } : {}) }));
  store.upsert('profile', { ...M.profile(), id: 'me', infoFields }, { explicit: true });
  toast(infoFields.length ? `Listo: ${infoFields.map(f => f.n).join(', ')}` : 'Sin campos adicionales');
  closeOrBack();
}

export function entrySheet(id, preset = {}, back) {
  const e = id ? store.get('entries', id) : null;
  const catKey = e ? e.category : preset.cat;
  const cat = M.catServicioOf(catKey);
  // Nuevo registro dentro de un mes: hoy si es el mes en curso; si no, el día 1 de ese mes (y la fecha no se sale del mes)
  const date = e ? e.date : (preset.mid && preset.mid !== today().slice(0, 7) ? `${preset.mid}-01` : today());
  const [py, pm] = (preset.mid || '').split('-').map(Number);
  const range = !e && preset.mid ? ` min="${esc(preset.mid)}-01" max="${esc(preset.mid)}-${String(new Date(py, pm, 0).getDate()).padStart(2, '0')}"` : '';
  const minutes = e ? (e.minutes || 0) : 0;
  studyDraft = e?.studyNames ? [...e.studyNames] : [];
  const studentNames = sortedPeople().filter(p => norm(p.role || '').includes('estudiante')).map(p => p.name);
  open({
    title: e ? 'Editar registro' : 'Registrar tiempo', back,
    body: `${formTag('entry', e?.id)}
      <input type="hidden" name="category" value="${esc(catKey)}">
      <span class="cat-badge" style="--c:${esc(cat.c)}">${ic(cat.ic)}${esc(cat.n)}</span>
      <div class="time-wrap">
        <div class="time-btns">
          <button type="button" class="btn" data-a="adj" data-delta="60">+ 1h</button>
          <button type="button" class="btn" data-a="adj" data-delta="5">+ 5m</button>
        </div>
        <div class="time-big" id="minutes-display">${M.fmtHM(minutes)}</div>
        <div class="time-btns">
          <button type="button" class="btn ghost" data-a="adj" data-delta="-60">− 1h</button>
          <button type="button" class="btn ghost" data-a="adj" data-delta="-5">− 5m</button>
        </div>
        <input type="hidden" id="minutes" name="minutes" value="${minutes}">
      </div>
      ${fld('Fecha', `<input id="date" name="date" type="date" required value="${esc(date)}"${range}>`, 'date')}
      ${e?.adj ? '<p class="hint">✏️ Este registro lo creó «Corregir un mes» para ajustar el total. Puedes cambiarlo o borrarlo.</p>' : ''}
      <div class="f"><span class="lbl">Cursos bíblicos</span>
        <div id="studies-box">${studiesListHtml()}</div>
        ${e && !Array.isArray(e.studyNames) && Number(e.studies) > 0 ? `<p class="hint">Este registro es de antes y tiene <b>${Number(e.studies)}</b> ${Number(e.studies) === 1 ? 'curso' : 'cursos'} sin nombre: se siguen contando. Si agregas nombres, cuentan los nombres en su lugar.</p>` : ''}
        <div class="log-add">
          <input id="study-name" list="study-name-list" maxlength="80" placeholder="Nombre del estudiante" aria-label="Nombre del estudiante">
          <datalist id="study-name-list">${studentNames.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
          <button type="button" class="btn" data-a="study-add">Agregar</button>
        </div>
        <input type="hidden" id="studies" name="studies" value="${esc(JSON.stringify(studyDraft))}">
      </div>
      ${extraFieldsHtml(e?.extra || {})}
      ${fld('Notas', `<textarea id="notes" name="notes" rows="3">${esc(e?.notes || '')}</textarea>`, 'notes')}
    </form>`,
    actions: foot('entries', e?.id),
  });
}

// Agrega o quita un nombre de la lista de cursos bíblicos del registro, sin perder lo demás del formulario
export function studyAdd() {
  const input = document.getElementById('study-name');
  const name = (input?.value || '').trim();
  if (!name) { input?.focus(); return; }
  studyDraft = [...studyDraft, name];
  if (input) input.value = '';
  refreshStudies();
}
export function studyRemove(i) {
  studyDraft = studyDraft.filter((_, idx) => idx !== Number(i));
  refreshStudies();
}
function refreshStudies() {
  const box = document.getElementById('studies-box');
  const hidden = document.getElementById('studies');
  if (box) box.innerHTML = studiesListHtml();
  if (hidden) hidden.value = JSON.stringify(studyDraft);
}

// Suma o resta minutos al contador del registro que se está editando, sin perder lo demás del formulario
export function adjustMinutes(delta) {
  const input = document.getElementById('minutes');
  const display = document.getElementById('minutes-display');
  if (!input || !display) return;
  const next = Math.max(0, (parseInt(input.value, 10) || 0) + delta);
  input.value = next;
  display.textContent = M.fmtHM(next);
}

function saveEntry(id, r) {
  const prev = id ? store.get('entries', id) : {};
  let studyNames = [];
  try { studyNames = JSON.parse(r.studies || '[]'); } catch { studyNames = []; }
  const extra = readExtras(r, prev.extra || {});
  const item = { ...prev, id: id || uid(), category: r.category, date: r.date, minutes: parseInt(r.minutes, 10) || 0, studyNames, notes: r.notes, extra };
  // Registro viejo (solo con el número «studies»): si no le agregaste nombres, se queda como estaba y sus cursos siguen contando
  if (id && !Array.isArray(prev.studyNames) && !studyNames.length) delete item.studyNames;
  store.upsert('entries', item);
  // Los cursos anotados cuentan como visita de estudio en la ficha de cada estudiante
  studyNames.forEach(n => {
    const p = data.people.find(x => norm(x.name) === norm(n));
    if (p && !(p.visits || []).some(v => v.kind === 'estudio' && v.date === r.date)) addVisit(p, { date: r.date, kind: 'estudio', lesson: p.study?.lesson || '', note: '' });
  });
  closeOrBack();
}

// Totales de los campos adicionales (cuadritos: «12 ✉️ Cartas»)
export function extrasSumHtml(ex = {}, fields = M.infoFields()) {
  const withData = fields.filter(f => Number(ex[f.id]));
  if (!fields.length) return '';
  return withData.length ? `<div class="xf-sum">${withData.map(f => `<div class="xf-tile"><strong>${esc(M.fmtExtra(f, ex[f.id]))}</strong><span>${esc(f.ic)} ${esc(f.n)}</span></div>`).join('')}</div>`
    : `<p class="hint">${fields.map(f => `${esc(f.ic)} ${esc(f.n)}`).join(' · ')}: nada anotado este mes.</p>`;
}

// Ficha de un mes: totales, meta y lista de registros
export function monthSheet(mid, withCredit = false) {
  const [y, m] = mid.split('-').map(Number);
  const entries = M.entriesForMonth(mid);
  const t = M.monthTotals(mid, withCredit);
  const v = M.profile();
  const goal = goalBlock(mid, v, 'Tu meta');
  open({
    title: fmtMonth(y, m),
    body: `${goal}
      <div class="seg two"><button data-a="month" data-id="${esc(mid)}" data-credit="0" aria-pressed="${!withCredit}">Sin crédito</button><button data-a="month" data-id="${esc(mid)}" data-credit="1" aria-pressed="${withCredit}">Con crédito</button></div>
      <div class="stack pad">
        <div class="card mini"><strong>${M.fmtHM(t.minutes)} h</strong><span class="meta">Tiempo total</span></div>
        <div class="card mini"><strong>${t.studies}</strong><span class="meta">Cursos bíblicos</span></div>
      </div>
      ${extrasSumHtml(M.monthExtras(mid))}
      <h3 class="sub-h">Registros del mes</h3>
      ${entries.length ? `<div class="stack">${entries.map(e => {
        const c = M.catServicioOf(e.category);
        const names = (e.studyNames || []).join(', ');
        const xt = M.extrasText(e.extra || {});
        return `<button class="card mini entry-row" data-a="entry" data-id="${esc(e.id)}" data-mid="${esc(mid)}"><span class="dot" style="--c:${esc(c.c)}"></span><span class="grow"><strong>${esc(c.n)}</strong><span class="meta">${fmtShort(e.date)}${e.notes ? ` · ${esc(e.notes)}` : ''}${names ? ` · ${esc(names)}` : ''}${xt ? ` · ${esc(xt)}` : ''}</span></span><span>${M.fmtHM(e.minutes)}</span></button>`;
      }).join('')}</div>` : '<p class="hint">Sin registros todavía. Toca «Agregar» para anotar tu primer tiempo.</p>'}`,
    actions: `<button type="button" class="btn ghost" data-a="share-month" data-id="${esc(mid)}" data-credit="${withCredit ? 1 : 0}">Enviar</button><button type="button" class="btn ghost" data-a="fix-open" data-id="${esc(mid)}">✏️ Corregir</button><button type="button" class="btn primary" data-a="cat-pick" data-mid="${esc(mid)}">Agregar</button>`,
  });
}

// Arma un resumen de texto del mes y lo entrega al selector de compartir del teléfono
// (WhatsApp, correo, SMS…), o si no hay, abre un borrador de correo.
export function shareMonth(mid, withCredit) {
  const [y, m] = mid.split('-').map(Number);
  const t = M.monthTotals(mid, withCredit);
  const v = M.profile();
  const byCat = {};
  M.entriesForMonth(mid).forEach(e => {
    const c = M.catServicioOf(e.category);
    if (c.credito && !withCredit) return;
    byCat[c.n] = (byCat[c.n] || 0) + (Number(e.minutes) || 0);
  });
  const title = `Informe de servicio — ${fmtMonth(y, m)}`;
  const lines = [
    title,
    M.roleText(v) ? `Sirvo como: ${M.roleText(v)}` : '',
    `Tiempo total: ${M.fmtHM(t.minutes)} h${withCredit ? ' (con crédito)' : ''}`,
    `Cursos bíblicos: ${t.studies}`,
    '',
    ...Object.entries(byCat).map(([n, min]) => `• ${n}: ${M.fmtHM(min)} h`),
    ...(M.extrasText(M.monthExtras(mid)) ? ['', ...M.extrasText(M.monthExtras(mid), true).split('\n')] : []),
  ].filter((x, i, a) => x || (i > 0 && a[i - 1]));
  const text = lines.join('\n');
  shareText(text, { title, copied: '📋 Informe copiado. Pégalo en WhatsApp o en un correo con Ctrl+V' });
}

// ───────────── Mi semana: plan de horas por día y objetivos ─────────────

let planDraft = [0, 0, 0, 0, 0, 0, 0];

function planSummaryHtml() {
  const v = M.profile();
  const total = M.planWeekTotal(planDraft);
  const cur = today().slice(0, 7);
  const [y, m] = cur.split('-').map(Number);
  const days = new Date(y, m, 0).getDate();
  const proj = M.planForMonth(cur, planDraft);
  const goal = v.goalEnabled ? Number(v.goalMonthly) : 0;
  const need = goal > 0 ? goal * 60 * 7 / days : 0;   // horas por semana que pide la meta en este mes
  return `<div class="plan-sum">
      <div><span class="hint">Por semana</span><b>${M.fmtHM(total)} h</b></div>
      <div><span class="hint">En ${fmtMonth(y, m).split(' ')[0].toLowerCase()}</span><b>≈ ${M.fmtHM(proj)} h</b></div>
    </div>
    <p class="hint">Con 4 semanas justas serían ${M.fmtHM(total * 4)} h; el cálculo del mes suma cada día real del calendario (este mes tiene ${days} días, unas ${(days / 7).toFixed(1).replace('.', ',')} semanas).</p>
    ${goal > 0 ? `<p class="${proj >= goal * 60 ? 'hint ok-text' : 'err'}">${proj >= goal * 60
      ? `✓ Con este plan alcanzas tu meta de ${goal} h.`
      : `Tu meta de ${goal} h pide unas ${M.fmtHM(need)} h por semana este mes: te faltan ${M.fmtHM(goal * 60 - proj)} h.`}</p>` : ''}`;
}

export function weekPlanSheet() {
  planDraft = [...M.weekPlan()];
  open({
    title: 'Planear mi semana',
    body: `${formTag('weekplan', 'me')}
      <p class="hint">Indica cuánto tiempo piensas dedicar cada día. El plan se repite cada semana; cámbialo cuando quieras.</p>
      <div class="plan-days">${M.WEEKDAYS.map((n, i) => `<div class="plan-day">
        <span>${n}</span>
        <button type="button" class="icon-btn" data-a="plan-adj" data-d="${i}" data-delta="-30" aria-label="Quitar 30 minutos el ${n.toLowerCase()}">−</button>
        <b id="plan-${i}">${M.fmtHM(planDraft[i])}</b>
        <button type="button" class="icon-btn" data-a="plan-adj" data-d="${i}" data-delta="30" aria-label="Agregar 30 minutos el ${n.toLowerCase()}">+</button>
      </div>`).join('')}</div>
      <input type="hidden" id="weekPlan" name="weekPlan" value="${esc(JSON.stringify(planDraft))}">
      <div id="plan-summary">${planSummaryHtml()}</div>
    </form>`,
    actions: `<button type="submit" form="f" class="btn primary">Guardar plan</button>`,
  });
}

export function planAdjust(d, delta) {
  const i = Number(d);
  planDraft[i] = Math.max(0, Math.min(24 * 60, planDraft[i] + Number(delta)));
  const cell = document.getElementById(`plan-${i}`);
  if (cell) cell.textContent = M.fmtHM(planDraft[i]);
  const hidden = document.getElementById('weekPlan');
  if (hidden) hidden.value = JSON.stringify(planDraft);
  const box = document.getElementById('plan-summary');
  if (box) box.innerHTML = planSummaryHtml();
}

function saveWeekPlan(r) {
  let weekPlan = [0, 0, 0, 0, 0, 0, 0];
  try { const a = JSON.parse(r.weekPlan || '[]'); if (Array.isArray(a) && a.length === 7) weekPlan = a.map(n => Math.max(0, Number(n) || 0)); } catch { /* se deja vacío */ }
  store.upsert('profile', { ...M.profile(), id: 'me', weekPlan });
  closeOrBack();
  toast('Plan de la semana guardado');
}

// Objetivos de la semana actual (se guardan por semana, así quedan como historial)
function saveWeekGoals(goals) {
  const w = M.weekDoc();
  store.upsert('weeks', { ...w, goals });
}
export function weekGoalAdd() {
  const input = document.getElementById('wgoal-text');
  const t = (input?.value || '').trim();
  if (!t) { input?.focus(); return; }
  saveWeekGoals([...(M.weekDoc().goals || []), { t, done: false }]);
}
export function weekGoalToggle(i) {
  saveWeekGoals((M.weekDoc().goals || []).map((g, j) => (j === Number(i) ? { ...g, done: !g.done } : g)));
}
export function weekGoalRemove(i) {
  const prev = M.weekDoc().goals || [];
  saveWeekGoals(prev.filter((_, j) => j !== Number(i)));
  toast('Objetivo quitado', 'Deshacer', () => saveWeekGoals(prev));
}

// ───────────── Reunión importante ─────────────

// Aviso, dentro de una reunión ya guardada, de quién ha salido de los grupos participantes
// desde que ocurrió la reunión (así se sabe desde cuándo ya no forma parte).
function departedNotice(groupIds, meetingDate) {
  const departed = M.departedSince(groupIds, meetingDate);
  if (!departed.length) return '';
  return `<p class="hint pick-h">Ya no forman parte del grupo</p><div class="stack">${departed.map(d =>
    `<div class="card mini"><strong>${esc(d.person.name)}</strong><span class="meta">${esc(M.groupName(d.groupId))} — desde ${fmtShort(d.leftAt)}</span></div>`
  ).join('')}</div>`;
}

// ───────────── Selector de encargados: grupos y personas con casillas ─────────────
// Se despliega al tocarlo; el valor elegido queda en un campo oculto (id = key) como nombres separados por coma.
function pickerHtml(key, selected = [], { placeholder = 'Elegir encargados', single = false } = {}) {
  const sel = selected.map(norm);
  const meName = M.profile().myName || data.people.find(p => p.isMe)?.name || '';
  const box = (name, sub = '') => `<label class="check pp-opt" data-q="${esc(norm(name + ' ' + sub))}"><input type="${single ? 'radio' : 'checkbox'}" name="pp-${esc(key)}" value="${esc(name)}" ${sel.includes(norm(name)) ? 'checked' : ''}> <span>${esc(name)}${sub ? ` <span class="hint">${esc(sub)}</span>` : ''}</span></label>`;
  const groups = sortedGroups();
  const people = sortedPeople().filter(p => !p.isMe);
  const known = new Set([meName, ...groups.map(g => g.name), ...people.map(p => p.name)].map(norm));
  const others = selected.filter(n => !known.has(norm(n)));
  return `<details class="pp" data-pp="${esc(key)}">
    <summary>${pickerSummary(selected, placeholder)}</summary>
    <div class="pp-body">
      ${groups.length + people.length > 8 ? '<input class="pp-q" type="search" placeholder="Buscar" aria-label="Buscar">' : ''}
      <div class="checklist">
        ${single ? `<label class="check pp-opt" data-q=""><input type="radio" name="pp-${esc(key)}" value="" ${!selected.length ? 'checked' : ''}> <span class="hint">Sin asignar</span></label>` : ''}
        ${meName ? box(meName, 'Yo') : ''}
        ${groups.length ? `<p class="pp-h">Grupos</p>${groups.map(g => box(g.name, `${data.people.filter(p => (p.groupIds || []).includes(g.id)).length} personas`)).join('')}` : ''}
        ${people.length ? `<p class="pp-h">Personas</p>${people.map(p => box(p.name, (p.privileges || [])[0] || p.role || '')).join('')}` : ''}
      </div>
      <input class="pp-other" maxlength="120" value="${esc(others.join(', '))}" placeholder="Otro que no está en tu lista" aria-label="Otro encargado">
    </div>
    <input type="hidden" id="${esc(key)}" value="${esc(selected.join(', '))}">
  </details>`;
}
const pickerSummary = (names, placeholder) => names.length
  ? `<span class="pp-chips">${names.map(n => `<span class="chip static">${esc(n)}</span>`).join('')}</span>`
  : `<span class="hint">${esc(placeholder)}</span>`;

// Al marcar o escribir, actualiza el valor y el resumen del selector
export function pickerChanged(el) {
  const pp = el.closest('[data-pp]');
  if (!pp) return;
  const key = pp.dataset.pp;
  const names = [...pp.querySelectorAll(`input[name="pp-${key}"]:checked`)].map(x => x.value).filter(Boolean);
  const other = String(pp.querySelector('.pp-other')?.value || '').split(',').map(x => x.trim()).filter(Boolean);
  const all = [...new Set([...names, ...other])];
  pp.querySelector(`#${key}`).value = all.join(', ');
  pp.querySelector('summary').innerHTML = pickerSummary(all, pp.dataset.ph || 'Elegir encargados');
}
export function pickerFilter(el) {
  const q = norm(el.value);
  el.closest('[data-pp]')?.querySelectorAll('.pp-opt').forEach(o => { o.hidden = !!q && !o.dataset.q.includes(q); });
}
const setPicker = (key, names, opts) => { const pp = document.querySelector(`[data-pp="${key}"]`); if (pp) pp.outerHTML = pickerHtml(key, names, opts); };

// ───────────── Agenda de la reunión (puntos a tratar) ─────────────
let agendaDraft = [];
let agendaEditIdx = -1;
let agendaMax = 0;   // duración máxima de la reunión en minutos (0 = sin límite)
let agendaPrayers = { start: '', end: '' };   // quién hace la oración inicial y la final
let agendaShowTimes = false;                  // incluir la hora de cada punto en el mensaje
let agendaDeadline = 'auto';                  // fecha tope para recibir puntos: 'auto' (día antes), '' (ninguna) o AAAA-MM-DD
let agendaMode = '';                          // '' | 'pending' (temas anteriores) | 'merge' (unir) | 'assign' (asignar)
let agendaPick = new Set();                   // puntos marcados para unir

const minOptions = sel => [2, 3, 5, 10, 15, 20, 30, 45, 60].map(n => `<option value="${n}" ${n === sel ? 'selected' : ''}>${n} min</option>`).join('');

// Panel de temas anteriores: elegir cuáles y traerlos resumidos en un punto o uno por uno.
// Van sin marcar y diciendo de qué reunión y de cuándo vienen: con el tiempo esta lista
// junta pendientes de reuniones de otros años y de otros asuntos, y marcarlos todos de
// entrada metía en la agenda cosas que no tenían nada que ver.
function pendingPanelHtml(pend) {
  const deDonde = t => {
    const m = data.meetings.find(x => x.id === t.meetingId);
    return m ? `${m.title} · ${fmtShort(m.date)}` : '';
  };
  return `<div class="ag-panel">
    <p><b>Temas de reuniones anteriores</b> <span class="hint">(${pend.length}; marca los que quieras traer)</span></p>
    <div class="checklist">${pend.map(t => `<label class="check"><input type="checkbox" name="agPend" value="${esc(t.id)}"> <span>${esc(t.title)}${(t.responsibles || []).length ? ` <span class="hint">${esc(A.joinNames(t.responsibles))}</span>` : ''}<span class="pend-de">${esc(deDonde(t))}</span></span></label>`).join('')}</div>
    <div class="seg four" role="radiogroup" aria-label="Cómo traerlos">
      <label><input type="radio" name="agPendMode" value="one" checked><span>Resumidos en un punto</span></label>
      <label><input type="radio" name="agPendMode" value="each"><span>Uno por uno</span></label>
    </div>
    <input id="ag-pend-t" maxlength="120" value="Seguimiento de acuerdos de la reunión anterior" aria-label="Título del punto" placeholder="Ej. Seguimiento: visitas a los precursores">
    <div class="two">
      <select id="ag-pend-kind" aria-label="Tipo"><option value="seguimiento">Seguimiento</option><option value="informar">Informativo</option></select>
      <select id="ag-pend-min" aria-label="Minutos">${minOptions(5)}</select>
    </div>
    <label class="check"><input type="checkbox" id="ag-pend-subs"> Nombrar cada tema como subpunto <span class="hint">(si no, queda general)</span></label>
    <div class="quick"><button type="button" class="btn primary small" data-a="ag-pend-add">Agregar</button><button type="button" class="btn ghost small" data-a="ag-mode" data-v="">Cancelar</button></div>
  </div>`;
}

// Panel para asignar de una vez: oraciones y quién presenta cada punto (con su referencia)
function assignPanelHtml() {
  return `<div class="ag-panel">
    <p><b>Asignar</b> <span class="hint">· toca cada campo para marcar grupos o personas</span></p>
    <div class="ag-prayers">
      <div class="mini-f"><span>Oración inicial</span>${pickerHtml('ag-pr-start', A.splitNames(agendaPrayers.start), { placeholder: 'Elegir', single: true })}</div>
      <div class="mini-f"><span>Oración final</span>${pickerHtml('ag-pr-end', A.splitNames(agendaPrayers.end), { placeholder: 'Elegir', single: true })}</div>
    </div>
    ${A.sortByBlock(agendaDraft).map(x => `<div class="ag-assign">
      <strong>${x.conf ? '🔒 ' : ''}${esc(x.t)}</strong>
      <div class="two">
        ${pickerHtml(`asg-${x.id}`, A.splitNames(x.by), { placeholder: 'Lo presenta(n)' })}
        <input data-assign-ref="${esc(x.id)}" maxlength="160" value="${esc(x.ref || '')}" placeholder="Referencia" aria-label="Referencia de ${esc(x.t)}">
      </div></div>`).join('')}
    <div class="quick"><button type="button" class="btn primary small" data-a="ag-assign-save">Listo</button><button type="button" class="btn ghost small" data-a="ag-mode" data-v="">Cancelar</button></div>
  </div>`;
}

function agendaListHtml(m) {
  const pend = A.pendingFromPrevious(m || { id: '' }, agendaDraft);
  const total = A.agendaTotal(agendaDraft, true);
  const privMin = A.privateTotal(agendaDraft);
  const over = agendaMax && total > agendaMax ? total - agendaMax : 0;
  const time = document.getElementById('time')?.value || m?.time || '';
  const sch = A.schedule(agendaDraft, time, true);
  const rows = A.KIND_ORDER.map(k => {
    const idxs = agendaDraft.map((x, i) => ((x.kind || 'informar') === k ? i : -1)).filter(i => i >= 0);
    if (!idxs.length) return '';
    return `<p class="hint pick-h">${esc(A.AGENDA_KINDS[k].h)}</p><div class="mini-list">${idxs.map((i, j) => {
      const x = agendaDraft[i];
      const picking = agendaMode === 'merge';
      return `<div class="mini-row ag-row ${picking && agendaPick.has(x.id) ? 'picked' : ''}">
        ${picking ? `<label class="ag-pick"><input type="checkbox" data-a="ag-pick" data-id="${esc(x.id)}" ${agendaPick.has(x.id) ? 'checked' : ''} aria-label="Elegir ${esc(x.t)}"></label>` : ''}
        <span class="grow">${sch.items[x.id] ? `<span class="ag-time">${sch.items[x.id]}</span>` : ''}<strong>${x.conf ? '🔒 ' : ''}${esc(x.t)}</strong>
          ${(x.subs || []).length ? `<span class="ag-subs">${x.subs.map((sub, j) => `<span>${String.fromCharCode(97 + j)}) ${esc(sub)}</span>`).join('')}</span>` : ''}
          <span class="meta">${[x.by ? esc(A.joinNames(A.splitNames(x.by))) : '<i>sin asignar</i>', x.min ? `${x.min} min` : '', x.ref ? `📖 ${esc(A.formatRef(x.ref))}` : '<i>sin referencia</i>', x.notes ? 'con detalle' : ''].filter(Boolean).join(' · ')}</span>
          ${x.priv ? '<span class="tag sup">No se envía · solo en la app</span>' : (x.conf && (x.subs || []).length ? '<span class="tag sup">🔒 Los subpuntos no se envían</span>' : '')}</span>
        ${picking ? '' : `<span class="ag-btns">
          <button type="button" class="icon-btn" data-a="ag-move" data-i="${i}" data-d="-1" ${j === 0 ? 'disabled' : ''} aria-label="Subir">↑</button>
          <button type="button" class="icon-btn" data-a="ag-move" data-i="${i}" data-d="1" ${j === idxs.length - 1 ? 'disabled' : ''} aria-label="Bajar">↓</button>
          <button type="button" class="icon-btn" data-a="ag-edit" data-i="${i}" aria-label="Editar">✎</button>
          <button type="button" class="icon-btn" data-a="ag-del" data-i="${i}" aria-label="Quitar">${ic('x', 'sm')}</button>
        </span>`}</div>`;
    }).join('')}</div>`;
  }).join('');
  const tools = `<div class="ag-tools">
      ${pend.length ? `<button type="button" class="btn small ${agendaMode === 'pending' ? 'primary' : 'ghost'}" data-a="ag-mode" data-v="pending">↻ Temas anteriores (${pend.length})</button>` : ''}
      ${agendaDraft.length > 1 ? `<button type="button" class="btn small ${agendaMode === 'merge' ? 'primary' : 'ghost'}" data-a="ag-mode" data-v="merge">⇄ Unir puntos</button>` : ''}
      ${agendaDraft.length ? `<button type="button" class="btn small ${agendaMode === 'assign' ? 'primary' : 'ghost'}" data-a="ag-mode" data-v="assign">👥 Asignar</button>` : ''}
      <button type="button" class="btn small ${agendaMode === 'tpl' ? 'primary' : 'ghost'}" data-a="ag-mode" data-v="tpl">📑 Plantillas</button>
    </div>`;
  const panel = agendaMode === 'pending' && pend.length ? pendingPanelHtml(pend)
    : agendaMode === 'assign' ? assignPanelHtml()
    : agendaMode === 'tpl' ? templatesPanelHtml()
    : agendaMode === 'merge' ? `<div class="ag-panel"><p><b>Marca los puntos que quieres unir</b> <span class="hint">· el primero da el título; los demás quedan como subpuntos</span></p>
        <input id="ag-merge-t" maxlength="120" value="${esc(agendaDraft.find(x => agendaPick.has(x.id))?.t || '')}" placeholder="Título del punto unido">
        <div class="quick"><button type="button" class="btn primary small" data-a="ag-merge" ${agendaPick.size < 2 ? 'disabled' : ''}>Unir ${agendaPick.size || ''} ${agendaPick.size === 1 ? 'punto' : 'puntos'}</button><button type="button" class="btn ghost small" data-a="ag-mode" data-v="">Cancelar</button></div></div>` : '';
  const prayersLine = `Oraciones: ${agendaPrayers.start ? esc(agendaPrayers.start) : '<i>inicial sin asignar</i>'} / ${agendaPrayers.end ? esc(agendaPrayers.end) : '<i>final sin asignar</i>'}`;
  const totalSeg = sch.segments.reduce((a, g) => a + g.min, 0) || 1;
  const bar = agendaDraft.some(x => !x.priv) ? `<div class="ag-bar" aria-hidden="true">${sch.segments.map(g => `<i style="flex:${g.min};background:${g.kind === 'oracion' ? 'var(--line)' : A.KIND_COLORS[g.kind]}" title="${esc(g.t || 'Oración')} · ${g.min} min"></i>`).join('')}${agendaMax && agendaMax > totalSeg ? `<i style="flex:${agendaMax - totalSeg}" class="free"></i>` : ''}</div>
    <div class="ag-legend">${A.KIND_ORDER.filter(k => agendaDraft.some(x => !x.priv && (x.kind || 'informar') === k)).map(k => `<span><i style="background:${A.KIND_COLORS[k]}"></i>${esc(A.AGENDA_KINDS[k].n)}</span>`).join('')}${agendaMax && agendaMax > totalSeg ? '<span><i class="free"></i>Libre</span>' : ''}</div>` : '';
  return `${tools}${panel}${bar}
    ${rows || '<p class="hint">Agrega los puntos que te enviaron y los tuyos. La app los ordena por bloques: seguimiento, para decidir, informativos y asignaciones.</p>'}
    ${agendaDraft.length ? `<div class="ag-foot ${over ? 'over' : ''}"><span><b>${agendaDraft.length}</b> ${agendaDraft.length === 1 ? 'punto' : 'puntos'} · <b>${A.fmtMin(total)}</b> con las 2 oraciones${time && total ? ` · termina ≈ ${A.endTime(time, total)}` : ''}</span>
      <label class="ag-max">Duración máxima <select id="ag-max" aria-label="Duración máxima">${A.MAX_OPTIONS.map(n => `<option value="${n}" ${n === agendaMax ? 'selected' : ''}>${n ? A.fmtMin(n) : 'Sin límite'}</option>`).join('')}</select></label>
      ${over ? `<span class="ag-warn">Te pasas por ${A.fmtMin(over)}: acorta algún punto o déjalo para otra reunión.</span>` : (agendaMax ? `<span>Quedan ${A.fmtMin(agendaMax - total)} libres.</span>` : '')}
      ${privMin ? `<span class="hint">Además, ${A.fmtMin(privMin)} en puntos que no se envían.</span>` : ''}
      <span class="ag-pr">${prayersLine}</span>
      ${time ? `<label class="check ag-times"><input type="checkbox" id="ag-show-times" ${agendaShowTimes ? 'checked' : ''}> Incluir en el mensaje la hora de cada punto</label>` : ''}
      <label class="ag-max">Recibir puntos hasta
        <span class="ag-dl"><input type="date" id="ag-deadline" value="${esc(agendaDeadline === 'auto' ? A.deadlineOf({ date: document.getElementById('date')?.value || m?.date || '' }) : agendaDeadline)}" aria-label="Fecha tope para recibir puntos">
        ${agendaDeadline !== '' ? '<button type="button" class="link sm" data-a="ag-deadline-off">Quitar</button>' : ''}</span></label>
      <span class="quick"><button type="button" class="btn small primary" data-a="ag-share">Enviar agenda</button><button type="button" class="btn small" data-a="junta-start">▶ Modo junta</button><button type="button" class="btn small" data-a="ag-to-notes">Pasar a acuerdos</button></span></div>` : ''}`;
}

function agendaEditorHtml() {
  return `<details class="ag-editor" id="ag-editor"><summary id="ag-sum">+ Agregar punto</summary>
    <div class="ag-fields">
      <input id="ag-t" maxlength="120" placeholder="Punto a tratar (ej. Situación de los precursores)" aria-label="Punto a tratar">
      <div class="two ag-min-row"><span class="lbl">Minutos</span>
        <select id="ag-min" aria-label="Minutos">${[2, 3, 5, 10, 15, 20, 30, 45, 60].map(n => `<option value="${n}" ${n === 5 ? 'selected' : ''}>${n} min</option>`).join('')}</select>
      </div>
      <div class="f"><span class="lbl">Lo presenta(n)</span>${pickerHtml('ag-by', [])}</div>
      <div class="seg four" role="radiogroup" aria-label="Qué se espera">${A.KIND_ORDER.map(k => `<label><input type="radio" name="agKind" value="${esc(k)}" ${k === 'decidir' ? 'checked' : ''}><span>${esc(A.AGENDA_KINDS[k].n)}</span></label>`).join('')}</div>
      <input id="ag-ref" maxlength="160" placeholder="Referencia (ej. Sfg cap. 1, párrs. 4-6)" aria-label="Referencia">
      <div class="ag-sug" id="ag-sug" aria-live="polite" hidden></div>
      <textarea id="ag-subs" rows="2" placeholder="Subpuntos, uno por línea (ej. Auxiliar de La Atalaya)" aria-label="Subpuntos"></textarea>
      <label class="check"><input type="checkbox" id="ag-conf"> Confidencial <span class="hint">(al enviar solo salen el título, quién lo presenta y la referencia; los subpuntos no)</span></label>
      <label class="check"><input type="checkbox" id="ag-priv"> No incluir en la agenda que se envía <span class="hint">(queda solo en la app)</span></label>
      <textarea id="ag-notes" rows="2" placeholder="Detalle para ti (no se envía)" aria-label="Detalle"></textarea>
      <div class="quick"><button type="button" class="btn primary" id="ag-save" data-a="ag-add">Agregar punto</button><button type="button" class="btn ghost" data-a="ag-cancel">Cancelar</button></div>
    </div></details>
    <details class="ag-editor" id="ag-paste"><summary>⇣ Pegar varios puntos</summary>
      <div class="ag-fields">
        <p class="hint">Un punto por línea. Los subpuntos van debajo, con sangría o guion. Al final puedes poner entre corchetes el tipo y los minutos: <b>[decidir 30]</b>, <b>[informativo 10]</b>, <b>[privado 5]</b>.</p>
        <textarea id="ag-paste-text" rows="6" placeholder="Organigrama de la congregación [decidir 30]&#10;  - Auxiliar de La Atalaya&#10;Atención a los inactivos [decidir 20]"></textarea>
        <div class="quick"><button type="button" class="btn primary" data-a="ag-paste">Agregar puntos</button></div>
      </div></details>`;
}

export const refreshAgendaBox = () => refreshAgenda();

function refreshAgenda() {
  const form = document.getElementById('f');
  const box = document.getElementById('agenda-box');
  const hidden = document.getElementById('agenda');
  if (hidden) hidden.value = JSON.stringify(agendaDraft);
  if (box) box.innerHTML = agendaListHtml(form?.dataset.id ? store.get('meetings', form.dataset.id) : null);
}

export function agendaAdd() {
  const t = document.getElementById('ag-t');
  let title = (t?.value || '').trim();
  if (!title) { t?.focus(); return; }
  // Si se escribió «[decidir 10]» al final del título (como al pegar), se usa como tipo y minutos y se quita del título
  const tag = A.parsePasted(title)[0];
  if (tag && tag.t !== title) {
    title = tag.t;
    const k = document.querySelector(`input[name="agKind"][value="${tag.kind}"]`); if (k) k.checked = true;
    const min = document.getElementById('ag-min'); if (min && [...min.options].some(o => Number(o.value) === tag.min)) min.value = String(tag.min);
    if (tag.priv) document.getElementById('ag-priv').checked = true;
    if (tag.conf) document.getElementById('ag-conf').checked = true;
  }
  const item = {
    t: title, by: (document.getElementById('ag-by').value || '').trim(),
    min: Number(document.getElementById('ag-min').value) || 0,
    kind: document.querySelector('input[name="agKind"]:checked')?.value || 'informar',
    conf: document.getElementById('ag-conf').checked,
    priv: document.getElementById('ag-priv').checked,
    ref: A.formatRef(document.getElementById('ag-ref').value || ''),
    subs: String(document.getElementById('ag-subs').value || '').split(/\n/).map(x => x.replace(/^\s*([-•*]|[a-z]\))\s*/i, '').trim()).filter(Boolean),
    notes: (document.getElementById('ag-notes').value || '').trim(),
  };
  if (agendaEditIdx >= 0 && agendaDraft[agendaEditIdx]) agendaDraft[agendaEditIdx] = { ...agendaDraft[agendaEditIdx], ...item };
  else agendaDraft.push({ id: 'ag' + uid().slice(0, 10), ...item });
  agendaCancel(true);
  refreshAgenda();
  document.getElementById('ag-t')?.focus();
}
export function agendaCancel(keepOpen = false) {
  agendaEditIdx = -1;
  ['ag-t', 'ag-notes', 'ag-ref', 'ag-subs'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  setPicker('ag-by', []);
  const min = document.getElementById('ag-min'); if (min) min.value = '5';
  ['ag-conf', 'ag-priv'].forEach(id => { const el = document.getElementById(id); if (el) el.checked = false; });
  const k = document.querySelector('input[name="agKind"][value="decidir"]'); if (k) k.checked = true;
  const save = document.getElementById('ag-save'); if (save) save.textContent = 'Agregar punto';
  const ed = document.getElementById('ag-editor'); if (ed && keepOpen !== true) ed.open = false;
}
export function agendaEdit(i) {
  const x = agendaDraft[Number(i)];
  const ed = document.getElementById('ag-editor');
  if (!x || !ed) return;
  agendaEditIdx = Number(i);
  ed.open = true;
  document.getElementById('ag-t').value = x.t;
  setPicker('ag-by', A.splitNames(x.by));
  const min = document.getElementById('ag-min');
  if (![...min.options].some(o => Number(o.value) === Number(x.min))) min.insertAdjacentHTML('beforeend', `<option value="${Number(x.min) || 0}">${Number(x.min) || 0} min</option>`);
  min.value = String(Number(x.min) || 0);
  const k = document.querySelector(`input[name="agKind"][value="${x.kind || 'informar'}"]`); if (k) k.checked = true;
  document.getElementById('ag-conf').checked = !!x.conf;
  document.getElementById('ag-priv').checked = !!x.priv;
  document.getElementById('ag-ref').value = x.ref || '';
  document.getElementById('ag-subs').value = (x.subs || []).join('\n');
  document.getElementById('ag-notes').value = x.notes || '';
  document.getElementById('ag-save').textContent = 'Guardar cambios';
  ed.scrollIntoView({ block: 'nearest' });
  document.getElementById('ag-t').focus();
}
export function agendaPaste() {
  const box = document.getElementById('ag-paste-text');
  const items = A.parsePasted(box?.value);
  if (!items.length) { box?.focus(); return; }
  agendaDraft = [...agendaDraft, ...items];
  box.value = '';
  const ed = document.getElementById('ag-paste'); if (ed) ed.open = false;
  refreshAgenda();
  toast(`${items.length} ${items.length === 1 ? 'punto agregado' : 'puntos agregados'}. Toca ✎ para ponerle referencia y responsable`);
}
export function agendaSetShowTimes(v) {
  agendaShowTimes = !!v;
  const h = document.getElementById('agendaShowTimes'); if (h) h.value = agendaShowTimes ? '1' : '';
}

export function agendaSetDeadline(v) {
  agendaDeadline = v || '';
  const h = document.getElementById('agendaDeadline'); if (h) h.value = agendaDeadline;
  refreshAgenda();
}

export function agendaSetMax(v) {
  agendaMax = Number(v) || 0;
  const hidden = document.getElementById('agendaMax'); if (hidden) hidden.value = String(agendaMax);
  refreshAgenda();
}

export function agendaDelete(i) {
  const prev = [...agendaDraft];
  agendaDraft = agendaDraft.filter((_, j) => j !== Number(i));
  if (agendaEditIdx === Number(i)) agendaCancel();
  refreshAgenda();
  toast('Punto quitado', 'Deshacer', () => { agendaDraft = prev; refreshAgenda(); });
}
// Sube o baja un punto dentro de su bloque
export function agendaMove(i, d) {
  i = Number(i); d = Number(d);
  const k = agendaDraft[i]?.kind || 'informar';
  const same = agendaDraft.map((x, j) => ((x.kind || 'informar') === k ? j : -1)).filter(j => j >= 0);
  const pos = same.indexOf(i), other = same[pos + d];
  if (other === undefined) return;
  [agendaDraft[i], agendaDraft[other]] = [agendaDraft[other], agendaDraft[i]];
  refreshAgenda();
}
export function agendaSetMode(mode) {
  agendaMode = agendaMode === mode ? '' : (mode || '');
  agendaPick = new Set();
  refreshAgenda();
  document.querySelector('.ag-panel')?.scrollIntoView({ block: 'nearest' });
}
export function agendaTogglePick(id) {
  agendaPick.has(id) ? agendaPick.delete(id) : agendaPick.add(id);
  const t = document.getElementById('ag-merge-t');
  const keepTitle = t && t.value && agendaDraft.some(x => x.t === t.value) ? null : t?.value;   // si el usuario escribió un título, se respeta
  refreshAgenda();
  if (keepTitle) document.getElementById('ag-merge-t').value = keepTitle;
}
export function agendaMerge() {
  const list = agendaDraft.filter(x => agendaPick.has(x.id));
  if (list.length < 2) return toast('Marca al menos dos puntos');
  const title = (document.getElementById('ag-merge-t')?.value || '').trim();
  const prev = agendaDraft.map(x => ({ ...x }));
  const merged = A.mergeItems(list, title);
  const firstIdx = agendaDraft.findIndex(x => x.id === list[0].id);
  agendaDraft = agendaDraft.filter((x, i) => i === firstIdx || !agendaPick.has(x.id)).map(x => (x.id === merged.id ? merged : x));
  agendaMode = ''; agendaPick = new Set();
  refreshAgenda();
  toast(`${list.length} puntos unidos en uno`, 'Deshacer', () => { agendaDraft = prev; refreshAgenda(); });
}
export function agendaPendingAdd() {
  const ids = [...document.querySelectorAll('input[name="agPend"]:checked')].map(x => x.value);
  const tasks = ids.map(id => store.get('tasks', id)).filter(Boolean);
  if (!tasks.length) return toast('Marca al menos un tema');
  const mode = document.querySelector('input[name="agPendMode"]:checked')?.value || 'one';
  const kind = document.getElementById('ag-pend-kind')?.value || 'seguimiento';
  const min = Number(document.getElementById('ag-pend-min')?.value) || 5;
  if (mode === 'one') {
    agendaDraft.push(A.itemFromTasksMerged(tasks, { title: (document.getElementById('ag-pend-t')?.value || '').trim(), kind, min, withSubs: document.getElementById('ag-pend-subs')?.checked }));
  } else {
    agendaDraft.push(...tasks.map(t => ({ ...A.itemFromTask(t), kind })));
  }
  agendaMode = '';
  refreshAgenda();
  toast(mode === 'one' ? `${tasks.length} ${tasks.length === 1 ? 'tema resumido' : 'temas resumidos'} en un punto` : `${tasks.length} ${tasks.length === 1 ? 'tema agregado' : 'temas agregados'}`);
}
export function agendaAssignSave() {
  agendaPrayers = { start: (document.getElementById('ag-pr-start')?.value || '').trim(), end: (document.getElementById('ag-pr-end')?.value || '').trim() };
  const hp = document.getElementById('agendaPrayers'); if (hp) hp.value = JSON.stringify(agendaPrayers);
  agendaDraft = agendaDraft.map(x => ({
    ...x,
    by: (document.getElementById(`asg-${x.id}`)?.value ?? x.by ?? '').trim(),
    ref: A.formatRef(document.querySelector(`[data-assign-ref="${x.id}"]`)?.value ?? x.ref ?? ''),
  }));
  agendaMode = '';
  refreshAgenda();
  toast('Asignaciones guardadas en la agenda');
}

export function agendaPending() {
  const form = document.getElementById('f');
  const m = form?.dataset.id ? store.get('meetings', form.dataset.id) : { id: '', date: document.getElementById('date')?.value };
  const pend = A.pendingFromPrevious({ ...m, date: document.getElementById('date')?.value || m.date }, agendaDraft);
  agendaDraft = [...agendaDraft, ...pend.map(A.itemFromTask)];
  refreshAgenda();
  toast(`${pend.length} ${pend.length === 1 ? 'pendiente agregado' : 'pendientes agregados'} como seguimiento`);
}
// Reunión con lo que está escrito ahora en el formulario (aunque no se haya guardado)
function meetingFromForm() {
  const form = document.getElementById('f');
  const val = id => form?.querySelector(`#${id}`)?.value || '';
  const prev = form?.dataset.id ? store.get('meetings', form.dataset.id) : {};
  return { ...prev, title: val('title'), date: val('date'), time: val('time'), place: val('place'), notes: val('notes'), agendaMax, prayers: agendaPrayers, agendaShowTimes, agendaDeadline: agendaDeadline === 'auto' ? undefined : agendaDeadline };
}
// Comparte un texto (WhatsApp, correo…); si el teléfono no puede, lo copia o abre un correo
function shareOut(title, text) {
  shareText(text, { title });
}
// Guarda la reunión (con lo que esté escrito) y abre el modo junta a pantalla completa
export function juntaStart(id) {
  const form = document.getElementById('f');
  let mid = id;
  if (form && form.dataset.form === 'meeting') {
    if (!form.reportValidity()) return;
    mid = persistMeeting(form.dataset.id || null, formValues(form), form).id;
  }
  close();
  J.setOnClose(x => meetingSheet(x));
  J.startJunta(mid);
}

export function agendaShare() {
  const m = meetingFromForm();
  // Se anota que ya se envió (así el aviso del día antes no te lo recuerda)
  const id = document.getElementById('f')?.dataset.id;
  const saved = id && store.get('meetings', id);
  if (saved) store.upsert('meetings', { ...saved, agendaSentAt: new Date().toISOString() });
  shareOut(`Agenda — ${m.title || 'Reunión'}`, A.shareText(m, agendaDraft));
}

// ───── Plantillas de agenda (se guardan en tu perfil) ─────
function templatesPanelHtml() {
  const list = M.profile().agendaTemplates || [];
  return `<div class="ag-panel">
    <p><b>Plantillas</b> <span class="hint">· agendas que repites (por ejemplo, la junta mensual)</span></p>
    ${list.length ? `<div class="mini-list">${list.map(t => `<div class="mini-row"><span class="grow"><strong>${esc(t.name)}</strong><span class="meta">${t.items.length} ${t.items.length === 1 ? 'punto' : 'puntos'}${t.max ? ` · máx. ${A.fmtMin(t.max)}` : ''}</span></span>
        <span class="ag-btns"><button type="button" class="btn small" data-a="tpl-load" data-id="${esc(t.id)}">Cargar</button><button type="button" class="icon-btn" data-a="tpl-del" data-id="${esc(t.id)}" aria-label="Borrar plantilla">${ic('x', 'sm')}</button></span></div>`).join('')}</div>`
      : '<p class="hint">Aún no tienes plantillas.</p>'}
    ${agendaDraft.length ? `<div class="log-add"><input id="tpl-name" maxlength="60" placeholder="Nombre (ej. Junta mensual)" aria-label="Nombre de la plantilla"><button type="button" class="btn" data-a="tpl-save">Guardar esta agenda</button></div>
      <p class="hint">Se guardan los puntos, tipos, minutos, referencias y subpuntos; no los encargados ni lo que viene de tareas.</p>` : ''}
    <div class="quick"><button type="button" class="btn ghost small" data-a="ag-mode" data-v="">Cerrar</button></div>
  </div>`;
}
export function templateSave() {
  const input = document.getElementById('tpl-name');
  const name = (input?.value || '').trim();
  if (!name) { input?.focus(); return; }
  const items = agendaDraft.filter(x => !x.fromTaskId && !(x.fromTaskIds || []).length)
    .map(({ t, kind, min, ref, subs, conf, priv }) => ({ t, kind, min, ref: ref || '', subs: subs || [], conf: !!conf, priv: !!priv }));
  if (!items.length) return toast('Esta agenda solo tiene temas anteriores; agrega puntos propios');
  const list = (M.profile().agendaTemplates || []).filter(t => norm(t.name) !== norm(name));
  store.upsert('profile', { ...M.profile(), id: 'me', agendaTemplates: [...list, { id: uid(), name, items, max: agendaMax }] });
  toast(`Plantilla «${name}» guardada`);
  refreshAgenda();
}
export function templateLoad(id) {
  const t = (M.profile().agendaTemplates || []).find(x => x.id === id);
  if (!t) return;
  agendaDraft = [...agendaDraft, ...t.items.map(x => ({ ...x, id: 'ag' + uid().slice(0, 10), by: '', notes: '' }))];
  if (t.max && !agendaMax) { agendaMax = t.max; const h = document.getElementById('agendaMax'); if (h) h.value = String(agendaMax); }
  agendaMode = '';
  refreshAgenda();
  toast(`Plantilla «${t.name}» cargada: ahora usa «👥 Asignar»`);
}
export function templateDelete(id) {
  const prev = M.profile().agendaTemplates || [];
  store.upsert('profile', { ...M.profile(), id: 'me', agendaTemplates: prev.filter(x => x.id !== id) });
  toast('Plantilla borrada', 'Deshacer', () => { store.upsert('profile', { ...M.profile(), id: 'me', agendaTemplates: prev }); refreshAgenda(); });
  refreshAgenda();
}

// ───── Informe de supervisión ─────
export function supervisionSheet(meetingId = '', back = null) {
  const m = meetingId ? store.get('meetings', meetingId) : null;
  const rep = R.supervision(meetingId);
  open({
    title: 'Informe de supervisión', back,
    body: `<p class="hint">${m ? `Reunión «${esc(m.title)}» del ${fmtShort(m.date)}` : 'Abiertas de todas las reuniones y las hechas en los últimos 30 días'}</p>
      ${rep.total ? `<div class="sup-bar"><div class="goal-bar"><span class="fill"><i style="width:${rep.pct}%"></i></span></div><p><b>${rep.done}</b> de <b>${rep.total}</b> hechas · ${rep.pct} %</p></div>
      ${rep.groups.filter(g => g.rows.length).map(g => `<h3 class="sub-h">${g.e} ${esc(g.n)} <span class="hint">${g.rows.length}</span></h3>
        <div class="stack">${g.rows.map(r => `<button class="card mini sup-row ${esc(g.id)}" data-a="sup-task" data-id="${esc(r.t.id)}" data-mid="${esc(meetingId)}">
          <strong>${esc(r.t.title)}</strong>
          <span class="meta">${[r.who ? esc(r.who) : '', r.t.due && g.id !== 'done' ? `vence ${fmtShort(r.t.due)}` : '', !m && r.meeting ? esc(r.meeting.title) : ''].filter(Boolean).join(' · ')}</span>
          ${g.id === 'done' ? '' : `<span class="meta">${r.last ? `Última novedad ${fmtShort(r.last.d)}: ${esc(String(r.last.t).slice(0, 70))}` : `Sin novedades hace ${r.quiet} días`}</span>`}
        </button>`).join('')}</div>`).join('')}`
      : '<p class="hint pad">Todavía no hay tareas que hayan salido de reuniones.</p>'}`,
    actions: rep.total ? `<button type="button" class="btn ghost" data-a="sup-share" data-id="${esc(meetingId)}">Enviar</button><button type="button" class="btn primary" data-a="sheet-close">Listo</button>` : '',
  });
}
export function supervisionShare(meetingId = '') {
  const m = meetingId ? store.get('meetings', meetingId) : null;
  shareOut('Informe de supervisión', R.supervisionText(m ? m.title : 'tareas de las reuniones', R.supervision(meetingId)));
}

// ───── Participación ─────
export function participationSheet(months = 6) {
  const rep = R.participation(Number(months) || 6);
  open({
    title: 'Participación',
    body: `<div class="seg">${[3, 6, 12].map(n => `<button data-a="participation" data-v="${n}" aria-pressed="${Number(months) === n}">${n} meses</button>`).join('')}</div>
      <p class="hint">${rep.meetings} ${rep.meetings === 1 ? 'reunión' : 'reuniones'} en este período. Cuenta quién presentó puntos del orden del día y quién hizo las oraciones, para repartir mejor las asignaciones.</p>
      ${rep.list.length ? `<div class="part-table" role="table">
        <div class="part-row head" role="row"><span>Nombre</span><span>Puntos</span><span>Oraciones</span><span>Última vez</span></div>
        ${rep.list.map(e => `<div class="part-row" role="row"><span>${esc(e.name)}</span><span>${e.points}</span><span>${e.prayers}</span><span>${e.last ? fmtShort(e.last) : '—'}</span></div>`).join('')}
      </div>` : '<p class="hint pad">Aún no hay encargados asignados en las agendas de este período.</p>'}
      ${rep.absent.length ? `<h3 class="sub-h">Con privilegios y sin participar</h3><p class="hint">Tenlos en cuenta en la próxima junta.</p><div class="tagrow">${rep.absent.map(n => `<span class="chip static">${esc(n)}</span>`).join('')}</div>` : ''}`,
    actions: `<button type="button" class="btn primary" data-a="sheet-close">Listo</button>`,
  });
}
// Copia los puntos a «Acuerdos y notas» para completar qué se acordó en cada uno
export function agendaToNotes() {
  const notes = document.getElementById('notes');
  if (!notes) return;
  const lines = A.agreementLines({ notes: notes.value }, agendaDraft);
  if (!lines.length) return toast('Todos los puntos ya están en Acuerdos y notas');
  notes.value = (notes.value.trim() ? notes.value.trim() + '\n' : '') + lines.join('\n');
  refreshAgreements();
  notes.scrollIntoView({ block: 'center' });
  notes.focus();
  toast('Completa lo que se acordó en cada punto');
}

// Nueva reunión con el mismo título, hora, lugar y participantes (una semana después, o la fecha que elijas);
// los pendientes de esta aparecen luego en «↻ Temas anteriores»
export function meetingNext(id) {
  const m = store.get('meetings', id);
  if (!m) return;
  const next = store.upsert('meetings', { id: uid(), title: m.title, date: addDays(m.date > today() ? m.date : today(), 7), time: m.time || '', place: m.place || '',
    attendees: m.attendees || '', attendeeIds: m.attendeeIds || [], attendeeGroupIds: m.attendeeGroupIds || [], topics: '', notes: '', agenda: [], agendaMax: m.agendaMax || 0, prayers: {} });
  meetingSheet(next.id);
  toast('Próxima reunión creada: revisa la fecha y usa «↻ Temas anteriores»');
}

// Una reunión que ya pasó se abre para leerla, no para editarla: lo normal con una de hace
// meses es consultar qué se acordó, y entrar directo al formulario obligaba a recorrer todo
// el editor para leer cuatro líneas, con «Eliminar» esperando al lado de «Guardar».
export function meetingOpen(id, back) {
  const m = store.get('meetings', id);
  if (!m) return;
  if (m.date >= today()) return meetingSheet(id, back);   // las próximas se preparan, se editan
  meetingView(id, back);
}

// «✎ Editar» al lado de un bloque de la reunión pasada: abre el formulario con el cursor ya
// puesto en ese campo. El botón del pie sigue estando, pero queda al final de una hoja larga
// y desde el texto no se veía que aquello se pudiera cambiar.
const editarBtn = (id, campo) => `<button type="button" class="link sm" data-a="meeting-edit" data-id="${esc(id)}" data-f="${esc(campo)}">✎ Editar</button>`;

function meetingView(id, back) {
  const m = store.get('meetings', id);
  if (!m) return;
  const cuando = [fmtTime(m.time), m.place].filter(Boolean).join(' · ');
  const quien = M.attendeesText(m);
  const sch = A.schedule(m.agenda || [], m.time, true);
  const linked = data.tasks.filter(t => t.meetingId === m.id);
  const linkedNotes = data.notes.filter(n => n.meetingId === m.id);
  const punto = x => `<div class="mini-row ag-row"><span class="grow">
      ${sch.items[x.id] ? `<span class="ag-time">${sch.items[x.id]}</span>` : ''}<strong>${x.conf ? '🔒 ' : ''}${esc(x.t)}</strong>
      ${(x.subs || []).length ? `<span class="ag-subs">${x.subs.map((s, j) => `<span>${String.fromCharCode(97 + j)}) ${esc(s)}</span>`).join('')}</span>` : ''}
      <span class="meta">${[x.by ? esc(A.joinNames(A.splitNames(x.by))) : '', x.min ? `${x.min} min` : '', x.ref ? `📖 ${esc(A.formatRef(x.ref))}` : ''].filter(Boolean).join(' · ')}</span>
      ${x.notes ? `<span class="meta">${esc(x.notes)}</span>` : ''}
    </span></div>`;
  const bloques = A.KIND_ORDER.map(k => {
    const de = (m.agenda || []).filter(x => (x.kind || 'informar') === k);
    return de.length ? `<p class="hint pick-h">${A.AGENDA_KINDS[k].h}</p><div class="mini-list">${de.map(punto).join('')}</div>` : '';
  }).join('');
  open({
    // El título de la hoja es TEXTO: open() lo escapa. Antes llevaba el icono en HTML y
    // el nombre ya escapado, así que salía el <svg> escrito tal cual y los acentos dobles.
    title: m.title, back,
    body: `<div class="stack">
      <p class="hint">${esc(fmtLong(m.date))} de ${m.date.slice(0, 4)}${cuando ? ` · ${esc(cuando)}` : ''}</p>
      ${quien ? `<p class="meta">Con ${esc(quien)}</p>` : ''}
    </div>
    ${bloques ? `<section><h3 class="sub-h">Agenda</h3>${bloques}</section>` : ''}
    ${m.topics ? `<section><div class="sec-h sub"><h3 class="sub-h">Otros temas</h3>${editarBtn(m.id, '#topics')}</div><p class="prose">${esc(m.topics)}</p></section>` : ''}
    <section><div class="sec-h sub"><h3 class="sub-h">Acuerdos y notas</h3>${editarBtn(m.id, '#notes')}</div>
      ${m.notes ? `<p class="prose">${esc(m.notes)}</p>` : '<p class="hint">Todavía no hay acuerdos escritos. Toca «Editar» para anotarlos.</p>'}</section>
    <section id="agree-box">${agreementsHtml(m)}</section>
    <section><h3 class="sub-h">Tareas de esta reunión</h3>
      ${linked.length ? `<div class="stack">${linked.map(t => `<button class="card mini" data-a="task-in-sheet" data-id="${esc(t.id)}" data-bk="meeting" data-bid="${esc(m.id)}"><strong>${esc(t.title)}</strong><span class="meta">${esc(M.STATUS[t.status] || '')}</span></button>`).join('')}</div>` : '<p class="hint">Todavía no hay tareas.</p>'}
      ${linked.length ? `<button type="button" class="btn pad-top" data-a="supervision" data-id="${esc(m.id)}">📋 Informe de supervisión</button>` : ''}
      <button type="button" class="btn ghost pad-top" data-a="meeting-next" data-id="${esc(m.id)}">Preparar la próxima reunión a partir de esta</button></section>
    ${linkedNotes.length ? `<section><h3 class="sub-h">Notas de la agenda vinculadas</h3>
      <div class="stack">${linkedNotes.map(n => `<button class="card mini" data-a="note-in-sheet" data-id="${esc(n.id)}" data-bk="meeting" data-bid="${esc(m.id)}"><strong>${esc(n.title || 'Sin título')}</strong><span class="meta">${M.noteDate(n) ? fmtShort(M.noteDate(n)) : ''}</span></button>`).join('')}</div></section>` : ''}`,
    actions: `<button type="button" class="btn primary" data-a="meeting-edit" data-id="${esc(m.id)}">Editar</button>`,
  });
}

/**
 * El formulario de la reunión. `foco` dice en qué campo dejar el cursor: al venir desde el
 * «Editar» que está junto a «Acuerdos y notas», se abre ya en esa casilla y no hay que
 * recorrer toda la hoja para arreglar una línea.
 */
export function meetingSheet(id, back, foco = '') {
  const m = id ? store.get('meetings', id) : null;
  agendaDraft = (m?.agenda || []).map(x => ({ ...x }));
  agendaEditIdx = -1;
  agendaMax = Number(m?.agendaMax) || 0;
  agendaPrayers = { start: m?.prayers?.start || '', end: m?.prayers?.end || '' };
  agendaDeadline = m && typeof m.agendaDeadline === 'string' ? m.agendaDeadline : 'auto';
  agendaShowTimes = !!m?.agendaShowTimes;
  agendaMode = ''; agendaPick = new Set();
  const v = m || { title: '', date: today(), time: '', place: '', attendees: '', topics: '', notes: '' };
  const linked = m ? data.tasks.filter(t => t.meetingId === m.id) : [];
  const linkedNotes = m ? data.notes.filter(n => n.meetingId === m.id) : [];
  open({
    title: m ? 'Editar reunión' : 'Nueva reunión', back, focus: foco || (m ? null : '#title'),
    body: `${formTag('meeting', m?.id)}
      ${fld('Título', `<input id="title" name="title" required maxlength="120" value="${esc(v.title)}" placeholder="Ej. Reunión con el coordinador">`, 'title')}
      <div class="two">
        ${fld('Fecha', `<input id="date" name="date" type="date" required value="${esc(v.date)}">`, 'date')}
        ${fld('Hora', `<input id="time" name="time" type="time" value="${esc(v.time || '')}">`, 'time')}
      </div>
      ${fld('Lugar', `<input id="place" name="place" maxlength="120" value="${esc(v.place || '')}">`, 'place')}
      <div class="f"><span class="lbl">Participantes</span>
        ${pickList('Grupos', sortedGroups(), 'attGroup', v.attendeeGroupIds || [], g => esc(g.name))}
        <p class="hint pick-h">Personas</p>${personPick('attPerson', sortedPeople(), v.attendeeIds || [], null, 'checkbox', { lazy: true })}
        <input id="attendees" name="attendees" maxlength="200" value="${esc(v.attendees || '')}" placeholder="Otros participantes (escribe los nombres)" aria-label="Otros participantes">
        ${m ? departedNotice(v.attendeeGroupIds || [], v.date) : ''}
      </div>
      <div class="f"><span class="lbl">Agenda</span>
        <div id="agenda-box">${agendaListHtml(m)}</div>
        ${agendaEditorHtml()}
        <input type="hidden" id="agenda" name="agenda" value="${esc(JSON.stringify(agendaDraft))}">
        <input type="hidden" id="agendaMax" name="agendaMax" value="${agendaMax}">
        <input type="hidden" id="agendaShowTimes" name="agendaShowTimes" value="${agendaShowTimes ? '1' : ''}">
        <input type="hidden" id="agendaDeadline" name="agendaDeadline" value="${esc(agendaDeadline)}">
        <input type="hidden" id="agendaPrayers" name="agendaPrayers" value="${esc(JSON.stringify(agendaPrayers))}">
      </div>
      ${fld('Otros temas <span class="hint">(texto libre)</span>', `<textarea id="topics" name="topics" rows="3">${esc(v.topics || '')}</textarea>`, 'topics')}
      ${fld('Acuerdos y notas', `<textarea id="notes" name="notes" rows="6" data-agreements="1" placeholder="Un acuerdo por línea, empezando con un guion:&#10;- Juan visitará a la familia Pérez el viernes&#10;- Revisar el territorio antes del 15/10">${esc(v.notes || '')}</textarea>${micButton('notes', 'Cada acuerdo que digas se agrega en una línea nueva, listo para convertirlo en tarea.')}`, 'notes')}
    </form>
    ${m ? `<section id="agree-box">${agreementsHtml(m)}</section>` : ''}
    ${m ? `<section><h3 class="sub-h">Tareas de esta reunión</h3>
      ${linked.length ? `<div class="stack">${linked.map(t => `<button class="card mini" data-a="task-in-sheet" data-id="${esc(t.id)}" data-bk="meeting" data-bid="${esc(m.id)}"><strong>${esc(t.title)}</strong><span class="meta">${esc(M.STATUS[t.status] || '')}</span></button>`).join('')}</div>` : '<p class="hint">Todavía no hay tareas.</p>'}
      <button type="button" class="btn pad-top" data-a="task-from-meeting" data-id="${esc(m.id)}">Crear tarea de esta reunión</button>
      ${linked.length ? `<button type="button" class="btn pad-top" data-a="supervision" data-id="${esc(m.id)}">📋 Informe de supervisión</button>` : ''}
      <button type="button" class="btn ghost pad-top" data-a="meeting-next" data-id="${esc(m.id)}">Preparar la próxima reunión a partir de esta</button></section>
      <section><h3 class="sub-h">Notas de la agenda vinculadas</h3>
      ${linkedNotes.length ? `<div class="stack">${linkedNotes.map(n => `<button class="card mini" data-a="note-in-sheet" data-id="${esc(n.id)}" data-bk="meeting" data-bid="${esc(m.id)}"><strong>${esc(n.title || 'Sin título')}</strong><span class="meta">${M.noteDate(n) ? fmtShort(M.noteDate(n)) : ''}</span></button>`).join('')}</div>` : '<p class="hint">Ninguna nota vinculada todavía.</p>'}</section>` : ''}`,
    actions: foot('meetings', m?.id),
  });
}

// Acuerdos detectados en «Acuerdos y notas», con un botón para convertir cada uno en tarea
function agreementsHtml(m) {
  const list = M.parseAgreements(m);
  if (!list.length) return `<h3 class="sub-h">Acuerdos</h3><p class="hint">Escribe cada acuerdo en su propia línea (por ejemplo «Ana: los hermanos Pedro y Juan hablarán con ella») y aquí podrás convertirlo en tarea con un toque.</p>`;
  const pending = list.filter(a => !a.task).length;
  const escondidos = M.acuerdosEscondidos(m);
  const noMe = !M.myNames().length;
  return `<h3 class="sub-h">${list.length === 1 ? 'Encontré 1 acuerdo' : `Encontré ${list.length} acuerdos`}${pending && pending < list.length ? ` · ${pending} sin tarea` : ''}</h3>
    ${noMe ? `<p class="hint pad">Para saber cuáles te tocan a ti, escribe tu nombre en ${M.isModuleVisible('informe') ? '<button class="link" data-a="profile">Mi perfil</button>' : 'Mi perfil'}.</p>` : ''}
    <div class="stack">${list.map(a => a.task ? { ...a, mine: M.isMineTask(a.task), responsibles: a.task.responsibles || [] } : a).map((a, i) => `<div class="card mini agree ${a.task ? 'has-task' : ''}">
      <span class="grow"><strong>${esc(a.title)}</strong>
        <span class="meta">
          ${a.subjectName ? `<span class="nw">${ic('users', 'sm')}${esc(a.subjectName)}</span>${a.subjectKnown ? '' : `<button type="button" class="link sm" data-a="agree-person" data-name="${esc(a.subjectName)}">Agregar a Personas</button>`}` : ''}
          ${a.due ? `<span class="nw">${ic('calendar', 'sm')}${fmtShort(a.due)}</span>` : ''}
        </span>
        ${(a.details || []).map(d => `<span class="meta">• ${esc(d)}</span>`).join('')}
        ${a.responsibles.length ? `<span class="meta">Responsables: ${esc(a.responsibles.join(', '))}</span>` : ''}
        <span class="tag ${a.mine ? 'mine' : 'sup'}">${a.mine ? '👉 Te toca a ti' : '👁 Supervisas'}</span>
      </span>
      <span class="agree-btns">
        ${a.task
          ? `<button type="button" class="btn small ghost" data-a="task-in-sheet" data-id="${esc(a.task.id)}" data-bk="meeting" data-bid="${esc(m.id)}">✓ Ver tarea</button>`
          : `<button type="button" class="btn small" data-a="agree-task" data-id="${esc(m.id)}" data-i="${i}">Crear tarea</button>`}
        ${a.task ? '' : `<button type="button" class="icon-btn agree-off" data-a="agree-off" data-id="${esc(m.id)}" data-k="${esc(a.key)}" aria-label="Esto no es un acuerdo" title="Esto no es un acuerdo: quitarlo de la lista">${ic('x', 'sm')}</button>`}
      </span>
    </div>`).join('')}</div>
    ${escondidos ? `<p class="hint pad">${escondidos === 1 ? 'Quitaste 1 acuerdo de la lista' : `Quitaste ${escondidos} acuerdos de la lista`}. Tus notas no se tocaron. <button type="button" class="link sm" data-a="agree-on" data-id="${esc(m.id)}">Devolverlos</button></p>` : ''}`;
}

/** Quita un acuerdo de la lista. No toca tus notas: el texto se queda entero. */
export function agreementOff(id, key) {
  const m = store.get('meetings', id);
  if (!m || !key) return;
  const fuera = [...new Set([...M.acuerdosFuera(m), key])];
  store.upsert('meetings', { ...m, acuerdosFuera: fuera });
  refreshAgreements();
  toast('Quitado de la lista. Tus notas no se tocaron.', 'Deshacer', () => {
    const ahora = store.get('meetings', id);
    if (ahora) store.upsert('meetings', { ...ahora, acuerdosFuera: M.acuerdosFuera(ahora).filter(k => k !== key) });
    refreshAgreements();
  });
}

/** Devuelve a la lista todo lo que se había descartado en esta reunión. */
export function agreementOn(id) {
  const m = store.get('meetings', id);
  if (!m) return;
  store.upsert('meetings', { ...m, acuerdosFuera: [] });
  refreshAgreements();
}

// Guarda en Personas a alguien mencionado en un acuerdo, sin salir de la reunión
export function agreementPerson(name) {
  if (!name || data.people.some(p => norm(p.name) === norm(name))) return;
  store.upsert('people', { id: uid(), name, role: '', phone: '', address: '', notes: '', groupIds: [] });
  toast(`${name} se agregó a Personas`);
  refreshAgreements();
}

// Al escribir en «Acuerdos y notas», la lista de acuerdos se actualiza sola
export function refreshAgreements() {
  const form = document.getElementById('f');
  const box = document.getElementById('agree-box');
  if (!form || !box || form.dataset.form !== 'meeting' || !form.dataset.id) return;
  const m = store.get('meetings', form.dataset.id);
  if (m) box.innerHTML = agreementsHtml({ ...m, notes: form.querySelector('#notes')?.value || '', date: form.querySelector('#date')?.value || m.date });
}

// Crea la tarea de un acuerdo: primero guarda la reunión (para no perder lo escrito) y abre la tarea ya llena para revisarla
export function agreementTask(meetingId, i) {
  const form = document.getElementById('f');
  if (form && form.dataset.form === 'meeting' && form.dataset.id === meetingId) {
    if (!form.reportValidity()) return;
    persistMeeting(meetingId, formValues(form), form);
  }
  const m = store.get('meetings', meetingId);
  const a = m && M.parseAgreements(m)[Number(i)];
  if (!a) return;
  const notes = [a.text, ...(a.details || []).map(d => `• ${d}`), a.responsibles.length ? `Responsables: ${a.responsibles.join(', ')}` : ''].filter(Boolean).join('\n\n');
  taskSheet(null, { title: a.title, personId: a.personId, due: a.due, kind: a.kind, notes, meetingId, fromAgreement: a.key, responsibles: a.responsibles, mine: a.mine, subjectName: a.subjectKnown ? '' : a.subjectName }, () => meetingSheet(meetingId));
}

const parseJSON = (str, fallback) => { try { const v = JSON.parse(str); return Array.isArray(v) ? v : fallback; } catch { return fallback; } };

function persistMeeting(id, r, form) {
  const prev = id ? store.get('meetings', id) : {};
  return store.upsert('meetings', { ...prev, id: id || uid(), title: r.title, date: r.date, time: r.time, place: r.place, attendees: r.attendees, attendeeIds: new FormData(form).getAll('attPerson'), attendeeGroupIds: new FormData(form).getAll('attGroup'), topics: r.topics, notes: r.notes, agenda: parseJSON(r.agenda, prev.agenda || []), agendaMax: Number(r.agendaMax) || 0, agendaShowTimes: !!r.agendaShowTimes, ...(r.agendaDeadline === 'auto' ? {} : { agendaDeadline: r.agendaDeadline || '' }), prayers: (() => { try { return JSON.parse(r.agendaPrayers || '{}'); } catch { return prev.prayers || {}; } })() });
}

function saveMeeting(id, r, form) {
  const saved = persistMeeting(id, r, form);
  // Una reunión nueva con acuerdos se queda abierta para poder convertirlos en tareas
  if (!id && M.parseAgreements(saved).length) { meetingSheet(saved.id, backFn); toast('Reunión guardada. Ya puedes crear las tareas de sus acuerdos'); return; }
  closeOrBack();
}

// ───────────── Agregar rápido (botón + en Hoy) ─────────────

export function quickAdd() {
  const items = [
    ['event', 'calendar', 'Evento', 'Reunión, predicación, pastoreo'],
    ['task', 'tasks', 'Tarea', 'Visita, capacitación o seguimiento'],
    ['person', 'users', 'Persona', 'Alguien a quien acompañas'],
    ['group', 'users', 'Grupo', 'Reúne personas por rol o responsabilidad'],
    ['note', 'notebook', 'Nota', 'Ideas, apuntes y recordatorios'],
    ['meeting', 'clip', 'Reunión importante', 'Temas, acuerdos y pendientes'],
  ];
  open({
    title: '¿Qué quieres agregar?',
    body: `<div class="qa">${items.map(([k, i, n, d]) => `<button data-a="quick" data-v="${esc(k)}">${ic(i)}<span><strong>${n}</strong><span class="meta">${d}</span></span></button>`).join('')}</div>`,
  });
}

// ───────────── Importar de Google Keep ─────────────

let keepPending = null;

export function keepSheet() {
  keepPending = null;
  open({
    title: 'Importar de Google Keep',
    body: `<ol class="steps">
        <li>Entra a <b>takeout.google.com</b> y deja marcada solo la opción <b>Keep</b>.</li>
        <li>Elige el formato <b>.zip</b>, crea la exportación y descarga el archivo.</li>
        <li>Aquí abajo elige ese .zip (o los archivos .json de tus notas).</li>
      </ol>
      <label class="btn primary file pad-top">Elegir archivo<input type="file" id="keep-file" accept=".zip,.json,application/zip,application/json" multiple hidden></label>
      <div id="keep-result"></div>
      <p class="hint pad">Las notas de la papelera y las imágenes adjuntas no se importan. Si importas dos veces, no se duplican. Con un .zip muy grande es mejor hacerlo desde la computadora.</p>`,
  });
}

export async function keepFiles(files) {
  const box = document.getElementById('keep-result');
  if (!box) return;
  box.innerHTML = '<p class="hint pad">Leyendo…</p>';
  try {
    const { notes, skipped } = await readKeep(files);
    if (!notes.length) { box.innerHTML = '<p class="err pad">No encontré notas de Keep en ese archivo.</p>'; keepPending = null; return; }
    keepPending = notes.filter(n => !store.get('notes', n.id));
    const already = notes.length - keepPending.length;
    const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
    const extra = [
      already ? pl(already, 'ya estaba importada', 'ya estaban importadas') : '',
      skipped.trashed ? pl(skipped.trashed, 'en la papelera se omite', 'en la papelera se omiten') : '',
      skipped.attachments ? pl(skipped.attachments, 'tenía imágenes o adjuntos que no se importan', 'tenían imágenes o adjuntos que no se importan') : '',
    ].filter(Boolean).join('; ');
    box.innerHTML = `<p class="pad"><b>${notes.length}</b> ${notes.length === 1 ? 'nota encontrada' : 'notas encontradas'}${extra ? `. ${extra}.` : '.'}</p>
      ${keepPending.length ? `<button class="btn primary pad-top" data-a="keep-import">Importar ${keepPending.length} ${keepPending.length === 1 ? 'nota' : 'notas'}</button>` : '<p class="hint pad">No hay notas nuevas por importar.</p>'}`;
  } catch (e) {
    console.error(e);
    keepPending = null;
    box.innerHTML = '<p class="err pad">No se pudo leer el archivo. Verifica que sea el .zip de Google Takeout.</p>';
  }
}

export function keepImport() {
  const list = keepPending || [];
  list.forEach(n => store.restore('notes', n));   // se guardan tal cual, con sus fechas originales
  keepPending = null;
  close();
  toast(`${list.length} ${list.length === 1 ? 'nota importada' : 'notas importadas'}`);
}

// ───────────── Búsqueda global ─────────────

// Congregacion · Asistencia (el modulo recibe open/close para no importar este archivo)
export const asistenciaSheet = (id = '') => As.sheet(open, id);
export const asistenciaDel = id => As.del(id, close);
// Congregacion · Tablero, limpieza y programa (igual: reciben open/close)
export const tableroSheet = (id = '') => Tb.sheet(open, id);
export const tableroDel = id => Tb.del(id, close);
export const lpTurnoSheet = (id = '') => Lp.turnoSheet(open, id);
export const lpGenSheet = () => Lp.generarSheet(open);
export const lpMantSheet = (id = '') => Lp.mantSheet(open, id);
export const lpDel = id => Lp.del(id, close);
export const programaSheet = (id = '', kind = 'semana') => Pg.sheet(open, id, kind);
export const programaImport = () => Pg.importSheet(open);
export const programaImportSave = () => Pg.guardarImportado(close);
export const lpImport = () => Lp.importSheet(open);
export const lpImportSave = () => Lp.guardarImportado(close);
export const programaDel = id => Pg.del(id, close);

export function searchSheet() {
  open({
    title: 'Buscar', focus: '#gsearch',
    body: `<div class="search">${ic('search')}<input id="gsearch" type="search" placeholder="Buscar en eventos, tareas, personas, notas y reuniones" autocomplete="off" aria-label="Buscar en toda la app"></div>
      <div id="gresults">${renderSearchResults('')}</div>`,
  });
}

export function renderSearchResults(q) {
  if (!q || !q.trim()) return '<p class="hint pad">Escribe para buscar en toda la app.</p>';
  const r = M.globalSearch(q);
  const total = r.events.length + r.tasks.length + r.people.length + r.notes.length + r.meetings.length;
  if (!total) return `<p class="hint pad">Sin resultados para «${esc(q)}».</p>`;
  const section = (title, items, row) => items.length
    ? `<h3 class="sub-h">${title}</h3><div class="stack">${items.map(row).join('')}</div>` : '';
  return `
    ${section('Eventos', r.events, e => `<button class="card mini" data-a="event" data-id="${esc(e.id)}"><strong>${esc(e.title)}</strong><span class="meta">${fmtShort(e.date)}${e.place ? ` · ${esc(e.place)}` : ''}</span></button>`)}
    ${section('Tareas', r.tasks, t => `<button class="card mini" data-a="task" data-id="${esc(t.id)}"><strong>${esc(t.title)}</strong><span class="meta">${esc(M.STATUS[t.status] || '')}</span></button>`)}
    ${section('Personas', r.people, p => `<button class="card mini" data-a="person" data-id="${esc(p.id)}"><strong>${esc(p.name)}</strong>${p.role ? `<span class="meta">${esc(p.role)}</span>` : ''}</button>`)}
    ${section('Notas', r.notes, n => `<button class="card mini" data-a="note" data-id="${esc(n.id)}"><strong>${esc(n.title || 'Sin título')}</strong>${M.noteDate(n) ? `<span class="meta">${fmtShort(M.noteDate(n))}</span>` : ''}</button>`)}
    ${section('Reuniones', r.meetings, m => `<button class="card mini" data-a="meeting" data-id="${esc(m.id)}"><strong>${esc(m.title)}</strong><span class="meta">${fmtShort(m.date)}</span></button>`)}`;
}

// ───────────── Ajustes ─────────────

// ───────────── Ajustes: menú por temas; cada tema abre su propia pantalla ─────────────
let setSec = '';   // tema abierto ('' = el menú)
const SETTINGS_SECS = [
  { id: 'perfil', ic: '👤', n: 'Mi perfil', d: 'Tu nombre, foto y cuenta', k: 'nombre foto cuenta sesión correo perfil tipo meta' },
  { id: 'apariencia', ic: '🎨', n: 'Apariencia', d: 'Tema claro u oscuro, color y tamaño de letra', k: 'tema oscuro claro color letra tamaño' },
  { id: 'avisos', ic: '🔔', n: 'Avisos', d: 'Notificaciones en este teléfono', k: 'avisos notificaciones recordatorios prueba hora racha' },
  { id: 'privacidad', ic: '🔒', n: 'Privacidad', d: 'PIN y huella', k: 'pin huella bloqueo privacidad cara' },
  { id: 'medida', ic: '🧩', n: 'La app a mi medida', d: 'Secciones, accesos rápidos y tipos propios', k: 'secciones accesos rápidos tipos ocultar módulos compartidos' },
  { id: 'datos', ic: '💾', n: 'Mis datos', d: 'Respaldo, restaurar e importar', k: 'respaldo restaurar importar keep exportar datos cerrar sesión' },
  { id: 'novedades', ic: '📰', n: 'Novedades', d: 'Lo nuevo de la app (se actualiza sola, sin avisos)', k: 'novedades versión cambios nuevo actualización actualizar' },
  { id: 'nombres', ic: '👥', n: 'Nombres enlazados', d: 'Cómo se escriben en los papeles y a quién son', k: 'nombres enlazar alias apodos importar reconocer personas' },
  { id: 'ayuda', ic: '❓', n: 'Ayuda', d: 'Guía, recorrido e instalar en el teléfono', k: 'ayuda guía recorrido instalar' },
  { id: 'demo', ic: '🧪', n: 'Modo demostración', d: 'Probar la app con una congregación inventada', k: 'demo demostración prueba pruebas ficticio inventado ejemplo practicar enseñar' },
  { id: 'admin', ic: '🛡️', n: 'Administración', d: 'Aprobar cuentas, sus funciones y plantillas', k: 'administrar usuarios cuentas aprobar funciones permisos plantillas', admin: true },
];

export function settings(sec) {
  if (sec !== undefined) setSec = sec;
  if (setSec) return settingsSection(setSec);
  const list = SETTINGS_SECS.filter(x => !x.admin || session.isAdmin);
  open({
    title: 'Ajustes',
    body: `${updateBanner(true)}<input id="set-q" class="set-search" type="search" placeholder="¿Qué quieres cambiar? (ej. avisos, color, PIN)" aria-label="Buscar en ajustes" autocomplete="off">
      <div class="set-menu">${list.map(x => `<button type="button" class="set-item" data-a="set-sec" data-v="${esc(x.id)}" data-k="${esc(norm(x.n + ' ' + x.d + ' ' + x.k))}">
        <span class="set-ic" aria-hidden="true">${x.ic}</span><span class="grow"><strong>${esc(x.n)}</strong><span class="meta">${esc(x.d)}</span></span>${ic('right', 'sm')}</button>`).join('')}</div>
      <p class="hint set-none" hidden>No encontré ese ajuste. Prueba con otra palabra.</p>
      <p class="hint pad">${isCloud ? `Sesión: <b>${esc(account.user?.email || '')}</b> · ` : 'Modo local · '}Versión ${M.APP_VERSION}</p>`,
  });
}
export function settingsFilter(q) {
  const n = norm(q || '');
  let shown = 0;
  document.querySelectorAll('.set-item').forEach(b => { const ok = !n || b.dataset.k.includes(n); b.hidden = !ok; if (ok) shown++; });
  const none = document.querySelector('.set-none'); if (none) none.hidden = !!shown;
}
const settingsMenu = () => { setSec = ''; settings(); };

function settingsSection(id) {
  const sec = SETTINGS_SECS.find(x => x.id === id);
  if (!sec) { setSec = ''; return settings(); }
  const body = {
    perfil: () => `<p>${isCloud ? `Sesión iniciada como <b>${esc(account.user?.email || '')}</b>.` : 'Modo local: los datos están solo en este teléfono.'}</p>
      ${isCloud && M.templates()[session.type] ? `<p class="hint">Tu cuenta: <b>${esc(M.typeName(session.type))}</b> (lo asigna el administrador, con las secciones y funciones que puedes usar).</p>` : ''}
      ${M.profile().myName ? `<p class="hint">Tu nombre: <b>${esc(M.profile().myName)}</b></p>` : '<p class="hint warn">Aún no escribiste tu nombre: así otros te encuentran al compartir y la app sabe qué tareas te tocan.</p>'}
      <div class="stack pad"><button class="btn primary" data-a="profile">Editar mi perfil</button>
      ${isCloud ? '<button class="btn ghost danger" data-a="signout">Cerrar sesión</button>' : ''}</div>
      ${isCloud ? '' : '<p class="hint pad">Para sincronizar entre dispositivos, pega tu configuración de Firebase en <code>js/config.js</code>. Todo lo que guardes ahora se puede pasar después con «Restaurar respaldo».</p>'}`,
    demo: () => {
      const on = Demo.encendido();
      const sem = Demo.sembrar(today());
      const cuenta = `${sem.people.length} personas, ${sem.groups.length} grupos, ${sem.depts.length} departamentos, ${sem.tasks.length} tareas, ${sem.events.length} eventos, ${sem.entries.length} registros de informe`;
      return `<p>${on ? 'Estás en <b>modo demostración</b>: todo lo que ves es una congregación inventada.' : 'Prueba cada módulo con una congregación inventada, sin tocar nada de lo tuyo.'}</p>
      <p class="hint">Mientras está encendido, la app trabaja <b>solo en este teléfono</b>: no guarda nada en la nube, no comparte nada y nadie más lo ve. Tus datos de verdad se quedan como están y vuelven al apagarlo.</p>
      <div class="stack pad">${on
        ? `<button class="btn ghost" data-a="demo-reset">↻ Empezar la demostración de nuevo</button>
           <button class="btn primary" data-a="demo-off">Salir del modo demostración</button>`
        : '<button class="btn primary" data-a="demo-on">Entrar en modo demostración</button>'}</div>
      <p class="hint pad">Trae ${esc(cuenta)}, reuniones con acuerdos, notas, limpieza, asistencia y el programa de las reuniones.</p>
      <p class="hint pad">Al entrar y al salir la app se recarga, para que no quede ningún dato del otro lado.</p>`;
    },
    apariencia: () => {
      const t = Theme.pref();
      return `<p class="hint pick-h">Tema</p>
      <div class="seg">${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']].map(([k, n]) => `<button data-a="theme-set" data-v="${esc(k)}" aria-pressed="${t === k}">${n}</button>`).join('')}</div>
      <p class="hint pick-h">Color de la app</p>
      <div class="swatches" role="radiogroup" aria-label="Color de la app">${Theme.ACCENTS.map(x => `<button type="button" class="swatch" data-a="accent-set" data-v="${esc(x.id)}" style="--sw:${x.c}" aria-pressed="${Theme.accent() === x.id}" aria-label="${esc(x.n)}"><i></i><span>${esc(x.n)}</span></button>`).join('')}</div>
      <p class="hint pick-h">Tamaño de letra</p>
      <div class="seg">${Theme.SIZES.map(x => `<button data-a="size-set" data-v="${esc(x.id)}" aria-pressed="${Theme.size() === x.id}">${esc(x.n)}</button>`).join('')}</div>
      <p class="hint pad">El color de cada evento se elige dentro del evento.</p>`;
    },
    avisos: () => notifSettingsHtml(),
    nombres: () => {
      const l = Nombres.enlaces();
      return `<p class="hint">Cuando subes un PDF, una foto o un mensaje, los nombres no siempre vienen como los tienes en Personas. La app reconoce sola las abreviaturas («J. Pérez» → Jorge Pérez); aquí quedan los que enlazaste tú a mano.</p>
      ${l.length ? `<div class="stack pad">${l.map(x => `<div class="nb-row"><span><b>${esc(x.texto)}</b><small>es ${esc(x.persona.name)}</small></span><button type="button" class="link" data-a="nb-del" data-v="${esc(x.texto)}">Quitar</button></div>`).join('')}</div>`
      : '<p class="hint pad">Todavía no has enlazado ninguno. Cuando una importación no reconozca un nombre, te lo preguntará y lo recordará aquí.</p>'}`;
    },
    privacidad: () => Lock.isEnabled()
      ? `<p class="hint">La app pide tu PIN al abrirla${Lock.delay() ? ` y al volver después de ${Lock.delay()} min` : ' y cada vez que vuelves a ella'}.</p>
         <div class="stack pad"><label class="mini-f"><span>Pedir el PIN al volver después de</span><select id="pin-delay">${[0, 1, 5, 15, 30].map(n => `<option value="${n}" ${n === Lock.delay() ? 'selected' : ''}>${n ? `${n} min` : 'Siempre'}</option>`).join('')}</select></label>
         <label class="check" id="bio-row" hidden><input type="checkbox" id="bio-toggle" ${Lock.bioEnabled() ? 'checked' : ''}> Desbloquear también con la huella</label>
         <button class="btn" data-a="pin" data-v="change">Cambiar PIN</button><button class="btn ghost danger" data-a="pin" data-v="off">Quitar el PIN</button></div>
         <h3 class="sub-h">Secciones con PIN</h3>
         <p class="hint">Marca las que quieras proteger aparte: la app se abre normal y el PIN se pide al entrar en ellas. Útil para lo que no quieres que vea quien te pida el teléfono un momento.</p>
         <div class="stack pad">${M.MODULES.filter(m => M.moduleAllowed(m.id) && M.isModuleVisible(m.id)).map(m => `<label class="check"><input type="checkbox" data-a="lock-sec" data-v="${esc(m.id)}" ${Lock.sections().includes(m.id) ? 'checked' : ''}> ${esc(m.n)}</label>`).join('')}</div>`
      : `<p class="hint">Protege lo que guardas si alguien toma tu teléfono: la app pedirá un PIN al abrirla. Después podrás usar también la huella.</p><div class="stack pad"><button class="btn" data-a="pin" data-v="on">🔒 Activar bloqueo con PIN</button></div>`,
    medida: () => `<h3 class="sub-h">Accesos rápidos</h3>
      <p class="hint">Botones que aparecen en Hoy para lo que más usas.</p>
      <div class="stack pad">${M.QUICK_ACTIONS.filter(q => (!q.mod || M.isModuleVisible(q.mod)) && M.quickAllowed(q.id)).map(q => `<label class="check"><input type="checkbox" data-a="toggle-quick" data-v="${esc(q.id)}" ${M.quickActions().some(x => x.id === q.id) ? 'checked' : ''}> ${esc(q.n)}</label>`).join('')}</div>
      <h3 class="sub-h">Secciones visibles</h3>
      <p class="hint">Apaga las que no uses; siempre puedes volver a activarlas aquí. «Hoy» siempre está disponible.</p>
      <div class="stack pad">${M.MODULES.filter(m => M.moduleAllowed(m.id)).map(m => `<label class="check"><input type="checkbox" data-a="toggle-module" data-v="${esc(m.id)}" ${M.isModuleVisible(m.id) ? 'checked' : ''}> ${esc(m.n)}</label>`).join('')}</div>
      ${M.isModuleVisible('congregacion') ? `<h3 class="sub-h">Bloques de Congregación</h3>
      <p class="hint">Dentro de Congregación hay varios apartados. Apaga los que no uses: se quitan de la vista, pero lo que tengas guardado se queda.</p>
      <div class="stack pad">${M.FEATURES.congregacion.filter(f => M.featureOn(f.id)).map(f => `<label class="check"><input type="checkbox" data-a="toggle-feature" data-v="${esc(f.id)}" ${M.featureHidden(f.id) ? '' : 'checked'}> ${esc(f.n)}</label>`).join('')}</div>` : ''}
      ${typesSettingsHtml()}
      ${(M.profile().sharedHidden || []).length ? `<h3 class="sub-h">Eventos compartidos</h3><p class="hint">Quitaste ${M.profile().sharedHidden.length} de tu agenda.</p><div class="stack pad"><button class="btn" data-a="shared-unhide">Volver a mostrarlos</button></div>` : ''}`,
    datos: () => `<p class="hint">Haz un respaldo de vez en cuando: guarda una copia de todo en un archivo. En el teléfono, «Guardar en Google Drive» abre Compartir: elige <b>Drive</b> y toca Guardar.${(() => { try { const d = localStorage.getItem('miagenda.ultimoRespaldo'); return d ? ` Tu último respaldo desde este teléfono: <b>${esc(fmtShort(d))}</b>.` : ''; } catch { return ''; } })()}</p>
      <div class="stack">
        <button class="btn primary" data-a="backup-drive">☁️ Guardar respaldo en Google Drive</button>
        <button class="btn" data-a="export">Descargar respaldo</button>
        <label class="btn file">Restaurar respaldo<input type="file" id="import-file" hidden></label>
        <button class="btn" data-a="keep">Importar notas de Google Keep</button>
      </div>
      <h3 class="sub-h">📅 Google Calendar</h3>
      <p class="hint">${M.profile().gcal?.url ? '✓ Conectado: lo que cambias aquí aparece solo en tu calendario «Mi Agenda Teocrática».' : 'Conéctalo una vez y tu agenda se pasa sola: eventos con su repetición, tareas con fecha y reuniones. Lo que cambias o borras aquí se cambia o borra allá.'}</p>
      <div class="stack"><button class="btn ${M.profile().gcal?.url ? '' : 'primary'}" data-a="gcal-open">📅 ${M.profile().gcal?.url ? 'Google Calendar (conectado)' : 'Conectar con Google Calendar'}</button></div>
      <p class="hint pad-top">¿Otro calendario, o sin conectar? Pásalo con un archivo: <button class="link" data-a="ics-export">📅 Pasar mi agenda al calendario</button></p>
      <h3 class="sub-h">🛟 Copias automáticas</h3>
      ${isCloud ? `<p class="hint">Cada semana se guarda sola una copia de todo en tu cuenta (se conservan las últimas 4). Si algo se borra, lo recuperas desde aquí.</p>
      <div class="stack pad"><button class="btn" data-a="auto-backups">Ver copias automáticas</button></div>` : '<p class="hint">Disponibles solo con cuenta (modo nube).</p>'}`,
    ayuda: () => `${Nat.isNative ? `<h3 class="sub-h">App de Android</h3><p class="hint">Estás usando la app instalada${Nat.state.version ? ` (versión ${esc(Nat.state.version)})` : ''}. Las pantallas se actualizan solas; cuando haya una app nueva te aparecerá un aviso en Hoy.</p>
        <div class="stack pad"><button class="btn" data-a="apk-update">Descargar la última app</button></div>`
      : `<h3 class="sub-h">📲 App para Android</h3><p class="hint">Instala la app de Android: avisos exactos aunque no haya internet, con sus propios sonidos, y se abre como cualquier app.</p>
        <div class="stack pad"><a class="btn primary" href="${Nat.APK_URL}" download>Descargar la app (APK)</a><a class="btn ghost small" href="${Nat.APK_URL_GITHUB}">¿No descarga? Probar desde GitHub</a></div>
        <details class="howto"><summary>Cómo instalarla</summary><ol><li>Toca <b>Descargar la app</b> desde el teléfono Android.</li><li>Abre el archivo <b>agenda-teocratica.apk</b> que se descargó. Si el teléfono lo pide, permite «Instalar apps de este origen».</li><li>Toca <b>Instalar</b> y ábrela. Entra con tu mismo correo: verás todo lo tuyo.</li><li>Las actualizaciones: cuando haya una nueva, la app te lo dice en Hoy y la instalas igual, encima de la anterior (no se borra nada).</li></ol></details>`}
      <div class="stack"><button class="btn" data-a="tour">${ic('flag', 'sm')} Recorrido por la app</button>
        <button class="btn" data-a="guide">${ic('book', 'sm')} Guía rápida</button>
        ${session.isAdmin ? '<a class="btn ghost" href="guia.html" target="_blank" rel="noopener">Guía completa para compartir</a>' : ''}</div>
      <h3 class="sub-h">Instalar en el teléfono</h3>
      <p class="hint">Android (Chrome): menú ⋮ y «Instalar app». iPhone (Safari): botón Compartir y «Añadir a pantalla de inicio».</p>
      <p class="hint pad">Versión ${M.APP_VERSION}</p>`,
    novedades: () => newsHtml(),
    admin: () => `<div class="stack"><button class="btn primary" data-a="adm-hub" data-v="cuentas">🛡 Mi administración</button></div>
      <p class="hint pad-top">Las cuentas nuevas aparecen como «Pendiente»: elige su tipo y se les abre la app. No ves los datos de nadie.</p>
      <p class="hint">En <b>Administración</b> eliges, por cuenta, qué secciones y funciones puede usar, y editas las <b>plantillas</b> de cada tipo de perfil.</p><div class="stack pad"><button class="btn primary" data-a="admin">${ic('shield', 'sm')} Abrir Administración</button></div>`,
  }[id];
  open({ title: `${sec.ic} ${sec.n}`, back: settingsMenu, body: body() });
  if (id === 'privacidad') settingsBio();
}

// Avisar uno a uno de su parte del programa (idea tomada de la app de Conferencia)
export async function programaAvisar(id) {
  const P = await import('./programa.js');
  const gente = P.aQuienAvisar(id);
  if (!gente.length) return toast('Esa semana todavía no tiene a nadie asignado');
  open({
    title: '🎤 Avisar a cada uno',
    body: `<p class="hint">Un mensaje para cada hermano, con lo suyo y pidiéndole que confirme. Si tienes su teléfono, se abre WhatsApp; si no, se comparte para que lo pegues donde quieras.</p>
      <div class="stack pad">${gente.map(x => `<div class="nb-row">
        <span><b>${esc(x.nombre)}</b><small>${esc(x.partes.join(' · '))}${x.persona?.phone ? '' : ' · sin teléfono'}</small></span>
        <button type="button" class="btn small primary" data-a="pg-avisar-a" data-id="${esc(id)}" data-v="${esc(x.nombre)}">${x.persona?.phone ? 'WhatsApp' : 'Compartir'}</button>
      </div>`).join('')}</div>`,
  });
}

// 🤫 Tranquilidad: lo que evita que los avisos sean invasivos. Es el mismo bloque para la web y para
// la app de Android, porque la regla es la misma en los dos sitios (js/avisos-plan.js).
function calmaHtml(p, opt) {
  const horas = Array.from({ length: 24 }, (_, h) => h * 100);
  const hh = m => { const h = Math.floor(m / 100); return `${h % 12 || 12}:00 ${h < 12 ? 'a. m.' : 'p. m.'}`; };
  const sel = (id, valores, actual, texto) => `<select data-a="notif-num" data-v="${esc(id)}">${valores.map(v => `<option value="${v}" ${v === Number(actual) ? 'selected' : ''}>${esc(texto(v))}</option>`).join('')}</select>`;
  return `<p class="hint pick-h"><b>🤫 Tranquilidad</b></p>
    <p class="hint ok">${esc(N.resumenPolitica())}</p>
    ${opt('silencio', 'Horas de silencio (de noche no suena nada)')}
    <label class="mini-f"><span>Desde</span>${sel('silencioDe', horas, p.silencioDe, hh)}</label>
    <label class="mini-f"><span>Hasta</span>${sel('silencioA', horas, p.silencioA, hh)}</label>
    <label class="mini-f"><span>Juntar los avisos cercanos</span>${sel('juntar', [0, 15, 30, 45, 60, 90], p.juntar, v => (v ? `A menos de ${v} min` : 'No juntarlos'))}</label>
    <label class="mini-f"><span>Como mucho, al día</span>${sel('maxDia', [0, 2, 3, 4, 5, 6, 8], p.maxDia, v => (v ? `${v} ${v === 1 ? 'aviso' : 'avisos'}` : 'Sin tope'))}</label>
    <p class="hint">Lo que no suena no se pierde: sigue en la app y sale en el resumen de la mañana. Lo urgente (un evento que empieza, una reunión en una hora) nunca se queda fuera por el tope.</p>`;
}

// Avisos en la app de Android: los programa el propio teléfono (exactos, sin internet, con sonidos por tipo)
function nativeNotifHtml() {
  const p = N.prefs();
  const opt = (k, n) => `<label class="check"><input type="checkbox" data-a="notif-pref" data-v="${esc(k)}" ${p[k] ? 'checked' : ''}> ${n}</label>`;
  const hours = Array.from({ length: 17 }, (_, i) => i + 5);
  const hh = h => `${h % 12 || 12}:00 ${h < 12 ? 'a. m.' : 'p. m.'}`;
  return `<p class="hint">Estás en la app de Android: los avisos los programa tu teléfono, así llegan a la hora exacta aunque no haya internet, y cada tipo tiene su sonido.</p>
    ${Nat.state.perm && Nat.state.perm !== 'granted' ? '<p class="hint warn">No diste permiso para los avisos. Actívalo en Ajustes del teléfono → Aplicaciones → Mi Agenda → Notificaciones.</p>' : '<p class="hint ok">✓ Avisos de la app activos en este teléfono.</p>'}
    ${Nat.state.exact && Nat.state.exact !== 'granted' ? '<div class="stack pad"><p class="hint warn">Para que lleguen al minuto exacto, permite «Alarmas y recordatorios».</p><button class="btn" data-a="nat-exact">Permitir avisos exactos</button></div>' : ''}
    <div class="stack pad">
      <p class="hint pick-h"><b>Resumen de la mañana</b></p>
      <label class="mini-f"><span>Hora del resumen</span><select id="notif-hour">${hours.map(h => `<option value="${h}" ${h === Number(p.hour) ? 'selected' : ''}>${hh(h)}</option>`).join('')}</select></label>
      ${opt('tasks', 'Tareas para hoy y atrasadas')}${opt('events', 'Compromisos de hoy')}${opt('junta', 'Reuniones de hoy')}${opt('assign', 'Mis asignaciones por preparar')}${opt('follow', 'Lunes: cursos bíblicos y pastoreo pendientes')}
      ${calmaHtml(p, opt)}
      <p class="hint pick-h"><b>📝 Registro de la noche</b></p>
      ${opt('log', 'Recordarme registrar mis horas y cursos')}
      <label class="mini-f"><span>Hora del recordatorio</span><select id="notif-logat">${[1140, 1170, 1200, 1230, 1260, 1290, 1320].map(m => `<option value="${m}" ${m === Number(p.logAt) ? 'selected' : ''}>${Math.floor(m / 60) - 12}:${String(m % 60).padStart(2, '0')} p. m.</option>`).join('')}</select></label>
      <p class="hint pick-h"><b>Durante el día</b></p>
      ${opt('soon', 'Antes de cada evento')}
      <label class="mini-f"><span>¿Cuánto antes?</span><select id="notif-before">${[5, 10, 15, 30, 60].map(n => `<option value="${n}" ${n === Number(p.before) ? 'selected' : ''}>${n < 60 ? `${n} min` : '1 hora'}</option>`).join('')}</select></label>
      ${opt('taskTime', 'Tareas con hora')}${opt('taskDay', 'Tareas del día sin hora y atrasadas')}
      <label class="mini-f"><span>Hora del aviso de tareas</span><select id="notif-taskhour">${[7, 8, 9, 10, 12, 14, 16, 18].map(h => `<option value="${h}" ${h === Number(p.taskHour || 9) ? 'selected' : ''}>${hh(h)}</option>`).join('')}</select></label>
      ${opt('meetingSoon', 'Reuniones: 1 hora antes')}${opt('routine', 'Rutina sin marcar («¿Ya lo hiciste?»)')}${opt('routineLast', 'Último aviso de rutinas sin marcar (9:00 p. m.)')}${opt('streak', 'Racha en peligro (9:00 p. m.)')}${opt('tomorrow', 'Por la noche: lo que tienes mañana')}
      ${opt('details', 'Mostrar los títulos de tareas y reuniones')}
      <p class="hint pick-h"><b>🔊 Sonidos</b></p>
      <p class="hint">Cada tipo trae su sonido: Suave (eventos), Campanita (rutinas), Alerta (registro de la noche) y Amanecer (resúmenes). Para cambiar alguno: Ajustes del teléfono → Aplicaciones → Mi Agenda → Notificaciones → elige la categoría → Sonido.</p>
      <button type="button" class="btn" data-a="nat-test">Probar un aviso (llega en 5 segundos)</button>
      <button type="button" class="btn ghost" data-a="nat-pending">🩺 Revisar mis avisos (y ver los programados)</button>
      ${Nat.state.push ? '<button type="button" class="btn ghost" data-a="notif-test">Probar un aviso desde el servidor (llega en menos de 5 min)</button>' : ''}
    </div>`;
}

// 🩺 Revisar mis avisos (app de Android): qué puede impedir que lleguen, cómo quedaron hoy las rutinas
// (texto diario, lectura…) y los próximos avisos que el teléfono tiene programados.
export const showPending = () => avisosCheck();
const hmOf = min => fmtTime(`${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);
const whenText = d => `${d.toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' })}`;
export async function avisosCheck() {
  const back = () => settings('avisos');
  open({ title: '🩺 Revisar mis avisos', back, body: '<p class="hint">Revisando tu teléfono…</p>' });
  let h, rs, pend;
  try { [h, rs, pend] = await Promise.all([Nat.health(), Nat.routineStatus(), Nat.pendingSummary()]); } catch { h = null; }
  if (!h) { open({ title: '🩺 Revisar mis avisos', back, body: '<p class="hint warn">No se pudo revisar en este teléfono. Esto solo funciona en la app de Android.</p>' }); return; }
  const run = Nat.lastRun();
  const row = (ok, text, btn = '') => `<li class="hc-row ${ok ? 'ok' : 'bad'}"><span class="hc-ic" aria-hidden="true">${ok ? '✅' : '⚠️'}</span><span class="grow">${text}${btn ? `<span class="hc-act">${btn}</span>` : ''}</span></li>`;
  const checks = [
    row(h.perm === 'granted', h.perm === 'granted' ? 'Los avisos de la app están permitidos.' : 'Los avisos de la app están bloqueados en el teléfono.', h.perm === 'granted' ? '' : '<button class="btn small" data-a="phone-set" data-v="notifications">Permitir</button>'),
    h.exact ? row(h.exact === 'granted', h.exact === 'granted' ? 'Avisos exactos: permitidos (llegan al minuto).' : 'Avisos exactos: no permitidos. Android puede atrasarlos.', h.exact === 'granted' ? '' : '<button class="btn small" data-a="nat-exact-check">Permitir</button>') : '',
    h.battery ? row(h.battery.ignoring, h.battery.ignoring ? 'Batería: la app puede avisarte aunque el teléfono esté en reposo.' : `Batería: Android puede «dormir» la app y atrasar o saltarse avisos${h.battery.bucket >= 40 ? ' (la marcó como poco usada)' : ''}.`, h.battery.ignoring ? '' : '<button class="btn small" data-a="phone-set" data-v="battery">Quitar la restricción</button>')
      : h.old ? row(false, 'Para revisar la batería y abrir los ajustes desde aquí, instala la actualización de la app (te aparece el aviso en Hoy).') : '',
    row(!h.channelsOff.length, h.channelsOff.length ? `Tipos de aviso apagados en el teléfono: <b>${esc(h.channelsOff.join(', '))}</b>. Mientras estén apagados, esos avisos no te llegan.` : 'Todos los tipos de aviso están encendidos (eventos, rutinas, registro y resúmenes).', h.channelsOff.length ? `<button class="btn small" data-a="phone-set" data-v="channel" data-ch="${esc(h.channelsOffIds[0])}">Encender</button>` : ''),
    run ? row(!(run.errors || []).length, `Se programaron por última vez el <b>${esc(whenText(new Date(run.at)))}</b>: ${run.n} avisos para los próximos 7 días.${(run.errors || []).length ? `<br><span class="hint">Algo falló: ${esc(run.errors.slice(0, 3).join(' · '))}</span>` : ''}`)
      : row(false, 'Todavía no se han programado avisos en este teléfono. Toca «Volver a programar».'),
    (() => {
      const until = pend?.all?.length ? new Date(Math.max(...pend.all.map(x => x.at.getTime()))) : null;
      return until ? row(true, `Tienes avisos programados hasta el <b>${esc(whenText(until))}</b>. Si el teléfono se queda sin avisos (por ejemplo, si no abres la app en días), el servidor te manda los importantes.`) : '';
    })(),
  ].filter(Boolean).join('');
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const rut = (rs || []).map(x => {
    const title = `<b>${esc(x.e.title || 'Sin título')}</b>`;
    let st;
    if (!x.routine) st = `<span class="hint">No te pregunta si la hiciste.</span> <button class="btn small ghost" data-a="routine-on" data-id="${esc(x.e.id)}">🔔 Que me pregunte</button>`;
    else if (x.done) st = '✓ Ya la marcaste hoy.';
    else if (x.firstPending && x.lastPending) st = `🔔 Te pregunta a las ${hmOf(x.first)} y, si aún no la marcas, a las ${hmOf(x.last)}`;
    else if (x.firstPending) st = `🔔 Te pregunta a las ${hmOf(x.first)}`;
    else if (x.lastPending) st = `🔔 Ya pasó el aviso de las ${hmOf(x.first)}; te queda el último a las ${hmOf(x.last)}`;
    else if (nowMin >= (x.last ?? x.first)) st = `⏰ Ya pasó la hora de los avisos de hoy. <button class="btn small" data-a="ev-done" data-id="${esc(x.e.id)}" data-date="${today()}">✓ Ya lo hice</button>`;
    else st = '⚠️ Sin aviso programado todavía. Toca «Volver a programar».';
    return `<li>${title}<br>${st}</li>`;
  }).join('');
  const next = pend?.next?.length ? `<ul class="load-list">${pend.next.map(x => `<li><b>${esc(whenText(x.at))}</b> · ${esc(x.body.split('\n')[0])}</li>`).join('')}</ul>`
    : '<p class="hint warn">No hay avisos programados. Toca «Volver a programar».</p>';
  open({
    title: '🩺 Revisar mis avisos', back,
    body: `<ul class="hc-list">${checks}</ul>
      <h3 class="sub-h">Rutinas de hoy</h3>
      ${rut ? `<ul class="load-list rut-list">${rut}</ul>` : '<p class="hint">Hoy no tienes eventos que se repitan (como el texto diario).</p>'}
      <p class="hint">Una rutina es un evento que se repite y que marcas con ✓ en Hoy. Se activa o se quita dentro del evento: «🔔 Es una rutina».</p>
      <h3 class="sub-h">Próximos avisos${pend ? ` (${pend.n})` : ''}</h3>${next}
      <div class="stack pad"><button type="button" class="btn" data-a="nat-resched">🔄 Volver a programar</button>
      <button type="button" class="btn ghost" data-a="nat-test">Probar un aviso (llega en 5 segundos)</button></div>
      <p class="hint">Si un aviso no llegó: revisa que todo lo de arriba esté en ✅. En algunos teléfonos (Samsung, Xiaomi, Huawei…) también hay que dejar la app «sin restricciones» en Batería.</p>`,
  });
}

// Avisos en el teléfono (solo aparece si la app está en la nube y tiene la clave de avisos)
function notifSettingsHtml() {
  if (Nat.isNative) return nativeNotifHtml();
  const why = N.unsupportedReason();
  if (why) return `<p class="hint warn">${why}</p>`;
  const on = N.isOn(), p = N.prefs();
  const hours = Array.from({ length: 17 }, (_, i) => i + 5);
  const hh = h => `${h % 12 || 12}:00 ${h < 12 ? 'a. m.' : 'p. m.'}`;
  const opt = (k, n) => `<label class="check"><input type="checkbox" data-a="notif-pref" data-v="${esc(k)}" ${p[k] ? 'checked' : ''}> ${n}</label>`;
  return `<p class="hint">Un resumen por la mañana y avisos durante el día (antes de tus eventos, rutinas sin marcar…). Se activa en cada teléfono por separado.</p>
    ${N.blocked() ? '<p class="hint warn">Los avisos están bloqueados para esta app. Actívalos en los ajustes del navegador o del teléfono y vuelve aquí.</p>' : ''}
    <div class="stack pad">
      <label class="check"><input type="checkbox" id="notif-toggle" ${on ? 'checked' : ''}> Recibir avisos en este teléfono</label>
      ${on ? `<p class="hint ok">✓ Este teléfono está registrado para recibir avisos.</p>
        <p class="hint pick-h"><b>Resumen de la mañana</b></p>
        <label class="mini-f"><span>Hora del resumen</span><select id="notif-hour">${hours.map(h => `<option value="${h}" ${h === Number(p.hour) ? 'selected' : ''}>${hh(h)}</option>`).join('')}</select></label>
        ${opt('tasks', 'Tareas para hoy y atrasadas')}
        ${opt('events', 'Compromisos de hoy')}
        ${opt('junta', 'Reunión de hoy o mañana (y si falta enviar la agenda)')}
        ${opt('assign', 'Mis asignaciones: desde los días de preparación')}
        ${opt('follow', 'Lunes: cursos bíblicos y pastoreo pendientes')}
        ${opt('supervise', 'Los lunes: tareas que supervisas')}
        ${opt('weekly', 'Los domingos: resumen de la semana y lo que viene')}
        ${calmaHtml(p, opt)}
        <p class="hint pick-h"><b>📝 Registro de la noche</b></p>
        <p class="hint">Cada noche te recuerda registrar tus horas y cursos del día para que no se te pase ninguno.</p>
        ${opt('log', 'Recordarme registrar mis horas y cursos')}
        <label class="mini-f"><span>Hora del recordatorio</span><select id="notif-logat">${[1140, 1170, 1200, 1230, 1260, 1290, 1320].map(m => `<option value="${m}" ${m === Number(p.logAt) ? 'selected' : ''}>${Math.floor(m / 60) - 12}:${String(m % 60).padStart(2, '0')} p. m.</option>`).join('')}</select></label>
        <p class="hint pick-h"><b>Durante el día</b></p>
        ${opt('soon', 'Antes de cada evento')}
        <label class="mini-f"><span>¿Cuánto antes?</span><select id="notif-before">${[5, 10, 15, 30, 60].map(n => `<option value="${n}" ${n === Number(p.before) ? 'selected' : ''}>${n < 60 ? `${n} min` : '1 hora'}</option>`).join('')}</select></label>
        ${opt('taskTime', 'Tareas con hora (a la misma anticipación)')}
        ${opt('taskDay', 'Tareas del día sin hora y atrasadas')}
        <label class="mini-f"><span>Hora del aviso de tareas</span><select id="notif-taskhour">${[7, 8, 9, 10, 12, 14, 16, 18].map(h => `<option value="${h}" ${h === Number(p.taskHour || 9) ? 'selected' : ''}>${hh(h)}</option>`).join('')}</select></label>
        ${opt('meetingSoon', 'Reuniones: 1 hora antes, con su agenda')}
        ${opt('routine', 'Rutina sin marcar («aún no marcaste la lectura de hoy»)')}
        ${opt('routineLast', 'Último aviso de rutinas sin marcar (9:00 p. m.)')}
        ${opt('streak', 'Racha en peligro (9:00 p. m.)')}
        ${opt('partner', 'Cuando alguien hace una rutina compartida contigo')}
        ${opt('tomorrow', 'Por la noche: lo que tienes mañana (9:30 p. m.)')}
        ${opt('report', 'Primeros días del mes: enviar tu informe')}
        <p class="hint pick-h"><b>🔊 Sonidos de Mi Agenda</b></p>
        <p class="hint">Suena en la app cuando llega un aviso con la app abierta. Para que el teléfono use este sonido siempre, descárgalo y elígelo en el teléfono (abajo te explico cómo).</p>
        <div class="sound-list">${N.SOUNDS.map(([id, n]) => `<div class="sound-row"><label class="check"><input type="radio" name="notif-sound" value="${esc(id)}" ${p.sound === id ? 'checked' : ''}> ${n}</label>
          <span class="quick"><button type="button" class="btn small" data-a="sound-play" data-v="${esc(id)}">▶ Oír</button><a class="btn small ghost" href="sonidos/${esc(id)}.mp3" download="MiAgenda-${n}.mp3">⬇ Descargar</a></span></div>`).join('')}
          <label class="check"><input type="radio" name="notif-sound" value="ninguno" ${p.sound === 'ninguno' ? 'checked' : ''}> Sin sonido en la app</label></div>
        <details class="howto"><summary>Cómo poner el sonido en el teléfono (Android)</summary>
          <ol><li>Toca <b>⬇ Descargar</b> en el sonido que te guste (queda en «Descargas»).</li>
          <li>Cuando te llegue un aviso de Mi Agenda, mantenlo presionado y toca ⚙️ (o Ajustes del teléfono → Aplicaciones → Mi Agenda o Chrome → Notificaciones).</li>
          <li>Entra a <b>Sonido</b> → <b>Sonido personalizado</b> (o «+», «Desde el almacenamiento») y elige <b>MiAgenda-…mp3</b> en Descargas.</li></ol>
          <p class="hint">En cada teléfono los nombres cambian un poco; si no ves «personalizado», busca «Tonos» o «Agregar».</p></details>
        <p class="hint pick-h"><b>Otros</b></p>
        ${opt('shared', 'Cuando alguien te comparte o cambia un evento')}
        ${opt('updates', 'Cuando hay una versión nueva de la app')}
        ${opt('details', 'Mostrar los títulos de tareas y reuniones')}
        <p class="hint">${p.details ? '⚠️ Los títulos se verán en la pantalla bloqueada.' : 'Los eventos siempre dicen su nombre; las tareas y reuniones, no (más privado).'} Los avisos pueden llegar hasta unos 5 minutos antes o después.</p>
        <button type="button" class="btn" data-a="notif-test">Enviar un aviso de prueba</button>` : ''}
    </div>`;
}
export async function notifToggle(on, el) {
  el.disabled = true;
  try {
    if (on) {
      const err = await N.enable();
      if (err) { el.checked = false; toast(err); } else toast('Listo: recibirás tu aviso diario en este teléfono');
    } else { await N.disable(); toast('Avisos desactivados en este teléfono'); }
  } catch (e) { console.warn(e); el.checked = false; toast('No se pudieron activar los avisos. Revisa tu conexión'); }
  settings();
}
export async function notifTest() {
  try {
    await store.requestTestNotice();
    toast('Listo: el aviso de prueba llegará en menos de una hora');
  } catch (e) { console.warn(e); toast('No se pudo pedir la prueba. Revisa tu conexión'); }
}

// Tipos propios de tareas y eventos (los que escribiste con «✏️ Nuevo tipo…»)
function typesSettingsHtml() {
  const block = (col, title) => {
    const list = M.savedTypes(col);
    return list.length ? `<p class="hint pick-h">${title}</p><div class="tagrow">${list.map(t => `<span class="chip static removable">${esc(t)}<button type="button" data-a="type-remove" data-col="${esc(col)}" data-v="${esc(t)}" aria-label="Quitar ${esc(t)}">${ic('x', 'sm')}</button></span>`).join('')}</div>` : '';
  };
  const html = block('tasks', 'De tareas') + block('events', 'De eventos') + block('privileges', 'Privilegios');
  return html ? `<h3 class="sub-h">Tus tipos propios</h3><p class="hint">Se agregan solos cuando escribes un tipo nuevo. Quita los que no uses; si alguna tarea o evento ya lo tiene, seguirá apareciendo.</p>${html}` : '';
}
export function typeRemove(col, value) {
  const field = M.CUSTOM_TYPE_FIELD[col];
  if (!field) return;
  store.upsert('profile', { ...M.profile(), id: 'me', [field]: M.savedTypes(col).filter(x => x !== value) });
  settings();
}

// Agrega o quita un acceso rápido de la fila de Hoy
export function toggleQuick(id) {
  const v = M.profile();
  const cur = Array.isArray(v.quickActions) ? v.quickActions : M.DEFAULT_QUICK;
  const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
  store.upsert('profile', { ...v, id: 'me', quickActions: M.QUICK_ACTIONS.map(q => q.id).filter(x => next.includes(x)) });
}

// Muestra u oculta una sección de la barra inferior (cada usuario ve solo lo que quiere ver)
// Muestra la opción de huella solo si el teléfono tiene lector
export function settingsBio() {
  const row = document.getElementById('bio-row');
  if (row) Lock.bioAvailable().then(ok => { row.hidden = !ok; });
}
export async function bioToggle(on, el) {
  if (!on) { Lock.disableBio(); return toast('Huella desactivada'); }
  try { if (await Lock.enableBio()) toast('Listo: ya puedes desbloquear con tu huella'); else { el.checked = false; toast('No se pudo activar la huella'); } }
  catch { el.checked = false; toast('No se pudo activar la huella'); }
}

export function toggleModule(id) {
  const v = M.profile();
  const hidden = new Set(v.hiddenModules || []);
  hidden.has(id) ? hidden.delete(id) : hidden.add(id);
  store.upsert('profile', { ...v, id: 'me', hiddenModules: [...hidden] });
}

// ───────────── Guía rápida (solo lo que este usuario usa) ─────────────

export function guideSheet(back = null) {
  const who = guideAudience();
  const groups = guideGroups();
  open({
    title: 'Guía rápida', back,
    body: `<p class="hint">${who ? `Hecha para tu perfil: <b>${esc(who)}</b>. ` : ''}Toca un tema para ver cómo se hace.</p>
      ${groups.map(g => `<h3 class="sub-h">${esc(g.g)}</h3>
        <div class="guide">${g.items.map(i => `<details><summary>${esc(i.t)}</summary><p>${i.b}</p></details>`).join('')}</div>`).join('')}`,
    actions: `<button type="button" class="btn primary" data-a="sheet-close">Entendido</button>`,
  });
}

// ───────────── Bloqueo con PIN ─────────────
export function pinSheet(mode) {
  const title = { on: 'Activar bloqueo con PIN', change: 'Cambiar PIN', off: 'Quitar el PIN' }[mode] || 'PIN';
  const inp = (id, label) => fld(label, `<input id="${esc(id)}" name="${esc(id)}" type="password" inputmode="numeric" pattern="[0-9]{4,6}" minlength="4" maxlength="6" autocomplete="off" required>`, id);
  open({
    title, back: settings,
    body: `<form id="f" data-form="pin" data-id="${esc(mode)}" autocomplete="off">
      ${mode !== 'on' ? inp('pinOld', 'PIN actual') : ''}
      ${mode !== 'off' ? `${inp('pin1', 'Nuevo PIN (4 a 6 números)')}${inp('pin2', 'Repite el PIN')}` : ''}
      <p class="hint">${mode === 'off' ? 'La app dejará de pedir el PIN en este teléfono.' : `Es solo para este teléfono. ${isCloud ? 'Si lo olvidas, podrás quitarlo cerrando sesión y volviendo a entrar.' : 'Como estás en modo local, si lo olvidas no se puede restablecer: anótalo en un lugar seguro.'}`}</p>
    </form>`,
    actions: `<button type="submit" form="f" class="btn primary">${mode === 'off' ? 'Quitar' : 'Guardar'}</button>`,
    focus: mode === 'on' ? '#pin1' : '#pinOld',
  });
}
async function savePin(mode, r) {
  const ok = s => /^\d{4,6}$/.test(s || '');
  if (mode !== 'on') {
    const good = await Lock.verify(r.pinOld || '');
    if (!good) return toast('El PIN actual no es correcto');
  }
  if (mode === 'off') { Lock.clearPin(); toast('PIN quitado'); return settings(); }
  if (!ok(r.pin1)) return toast('El PIN debe tener de 4 a 6 números');
  if (r.pin1 !== r.pin2) return toast('Los dos PIN no coinciden');
  await Lock.setPin(r.pin1, mode === 'change' ? Lock.delay() : 0);
  toast(mode === 'on' ? 'Bloqueo activado' : 'PIN cambiado');
  settings();
}

// ───────────── Administración de usuarios (solo el administrador) ─────────────

const typeOptions = sel => `<option value="" ${!sel ? 'selected' : ''}>Pendiente (sin acceso)</option>`
  + Object.entries(M.templates()).map(([k, t]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(t.n)}</option>`).join('');

// v10.0: el panel nuevo de Administración (usuarios + plantillas) vive en admin.js; el de antes queda como respaldo
export async function adminSheet() {
  if (!session.isAdmin) return;
  return import('./admin.js').then(A => A.openAdmin()).catch(e => { console.error(e); return adminSheetClassic(); });
}
async function adminSheetClassic() {
  if (!session.isAdmin) return;
  open({ title: 'Administrar usuarios', body: '<p class="hint pad">Cargando cuentas…</p>' });
  let users;
  try { users = await store.admin.listUsers(); }
  catch (e) {
    console.error(e);
    const b = root.querySelector('.sheet-b');
    if (b) b.innerHTML = '<p class="err pad">No se pudieron cargar las cuentas. Revisa tu conexión y que las reglas de Firestore estén publicadas.</p>';
    return;
  }
  const b = root.querySelector('.sheet-b');
  if (!b) return;   // la hoja se cerró mientras cargaba
  const pending = users.filter(u => !u.type && u.uid !== account.user?.uid).length;
  b.innerHTML = `<p class="hint">Cuando alguien crea su cuenta queda <b>pendiente</b> hasta que le asignes un tipo de perfil. Tú no ves sus datos: solo su correo y el nombre que te envíe.</p>
    <p class="hint">📤 <b>Enviarle un respaldo:</b> si alguien no puede abrir un archivo de respaldo en su teléfono, envíaselo desde aquí. Al abrir su app le aparece «Importar» y lo pasa con un toque. Tú no puedes ver sus datos.</p>
    ${pending ? `<p class="pad"><b>${pending}</b> ${pending === 1 ? 'cuenta pendiente' : 'cuentas pendientes'}.</p>` : ''}
    ${users.length ? `<div class="stack">${users.map(u => {
      const me = u.uid === account.user?.uid;
      return `<div class="card mini admin-row">
        <strong>${esc(u.name || u.email || 'Sin correo')}${me ? ' <span class="hint">(tú, administrador)</span>' : ''}</strong>
        ${u.name ? `<span class="meta">${esc(u.email)}</span>` : ''}
        ${u.lastSeen ? `<span class="meta">Última vez: ${fmtShort(dateOf(u.lastSeen))}</span>` : ''}
        <select data-admin-uid="${esc(u.uid)}" aria-label="Tipo de perfil de ${esc(u.email)}">${typeOptions(u.type)}</select>
        ${!me && u.type ? `<label class="btn small ghost file">📤 Enviarle un respaldo<input type="file" data-admin-send="${esc(u.uid)}" data-name="${esc(u.name || u.email || '')}" hidden></label>` : ''}
      </div>`;
    }).join('')}</div>` : '<p class="hint pad">Todavía no hay cuentas.</p>'}`;
}

// Enviar un respaldo al buzón de otra cuenta (ella lo importa desde su app)
export async function adminSend(input) {
  const f = input.files?.[0];
  if (!f) return;
  const txt = await f.text();
  let parsed; try { parsed = JSON.parse(txt); } catch { return toast('Ese archivo no es un respaldo de la app'); }
  const src = parsed.data || parsed;
  const n = store.COLS.reduce((t, c) => t + (Array.isArray(src[c]) ? src[c].length : 0), 0);
  if (!n) return toast('El respaldo no tiene elementos');
  if (txt.length > 880000) return toast('El archivo es muy grande para enviarlo así');
  sendPending = { uid: input.dataset.adminSend, name: input.dataset.name, txt };
  input.value = '';
  open({ title: 'Enviar respaldo', back: adminSheet, body: `<p>Se enviará a <b>${esc(sendPending.name)}</b> un respaldo con <b>${n}</b> elementos.</p><p class="hint">Cuando abra su app le aparecerá para revisarlo e importarlo con un toque. Tú no puedes ver sus datos.</p>`,
    actions: '<button type="button" class="btn ghost" data-a="sheet-close">Cancelar</button><button type="button" class="btn primary" data-a="admin-send-go">Enviar</button>' });
}
let sendPending = null;
export async function adminSendGo() {
  if (!sendPending) return;
  const { uid, name, txt } = sendPending;
  try { await store.admin.sendData(uid, txt, M.profile().myName || ''); close(); toast(`Enviado. Cuando ${name.split(' ')[0]} abra la app, le saldrá «Importar»`); }
  catch (e) { console.error(e); toast('No se pudo enviar. Revisa tu conexión'); }
  sendPending = null;
}

// Enviar una nota a otra cuenta (le llega para importarla con un toque; sin archivos)
export async function sendNoteSheet(id) {
  const n = store.get('notes', id);
  if (!n) return;
  open({ title: 'Enviar nota', back: () => noteSheet(id), body: '<p class="hint pad">Cargando cuentas…</p>' });
  let users = [];
  try { users = (await store.admin.listUsers()).filter(u => u.type && u.uid !== account.user?.uid); } catch { /* sin conexión */ }
  const b = root.querySelector('.sheet-b');
  if (!b) return;
  b.innerHTML = users.length ? `<p class="hint">Se le envía una copia de «${esc(n.title || 'la nota')}» (sin la reunión ni la persona vinculadas). Le aparece para importarla al abrir su app.</p>
    <div class="stack">${users.map(u => `<button type="button" class="btn" data-a="send-note-go" data-id="${esc(n.id)}" data-v="${esc(u.uid)}" data-name="${esc(u.name || u.email || '')}">📤 ${esc(u.name || u.email)}</button>`).join('')}</div>`
    : '<p class="hint pad">No hay otras cuentas con acceso.</p>';
}
export async function sendNoteGo(id, uidTo, name) {
  const n = store.get('notes', id);
  if (!n) return;
  const copy = { id: uid(), title: n.title || '', body: n.body || '', tag: n.tag || '', date: n.date || today(), pinned: false };
  try { await store.admin.sendData(uidTo, JSON.stringify({ app: 'mi-agenda', data: { notes: [copy] } }), M.profile().myName || ''); close(); toast(`Nota enviada a ${String(name).split(' ')[0]}`); }
  catch (e) { console.error(e); toast('No se pudo enviar. Revisa tu conexión'); }
}

// Al abrir la app: si el administrador te dejó datos, se ofrecen para importar
let inboxItem = null;
export async function inboxCheck() {
  const items = await store.inbox.list();
  if (!items.length) return;
  inboxItem = items[0];
  importPreview(inboxItem.payload, { title: `📥 Datos para ti${inboxItem.fromName ? ` de ${inboxItem.fromName}` : ''}`, intro: 'El administrador te envió estos datos para que los tengas en tu app. Revisa y toca Importar.', btn: 'Importar' });
}
export async function inboxDiscard() {
  if (inboxItem) { try { await store.inbox.remove(inboxItem.id); } catch { /* se intenta la próxima vez */ } }
  inboxItem = null; importPending = null; close(); toast('Listo: no se importó nada');
}

export function adminSetType(uid, type, select) {
  select.disabled = true;
  store.admin.setType(uid, type)
    .then(() => toast(type ? `Perfil asignado: ${M.typeName(type)}` : 'Acceso quitado: la cuenta queda pendiente'))
    .catch(e => { console.error(e); toast('No se pudo guardar el cambio'); })
    .finally(() => { select.disabled = false; });
}

// ───────────── Restaurar respaldo (con confirmación) ─────────────

let importPending = null;
export function importPreview(txt, opts = {}) {
  // Antes de nada, la firma del archivo: así se dice qué pasa en vez de «no trajo nada»
  const firma = store.revisarArchivo(txt);
  if (!firma.ok) { importPending = null; return toast(firma.porque); }
  const parsed = JSON.parse(txt);
  const src = parsed.data || parsed;
  const dupPeople = (Array.isArray(src.people) ? src.people : []).filter(x => x && x.id && store.isDuplicatePerson(x)).length;
  const plan = store.importPlan(parsed);
  const counts = plan.map(r => [r.col, { length: r.add + r.replace }]);
  const bad = plan.reduce((n, r) => n + r.bad, 0);
  const rm = parsed.remove || {};
  const removes = store.COLS.map(c => [c, (Array.isArray(rm[c]) ? rm[c] : []).filter(id => store.get(c, id))]);
  const nRemove = removes.reduce((n, [, l]) => n + l.length, 0);
  const assign = Array.isArray(parsed.assign) ? parsed.assign.filter(x => x && x.dept) : [];
  const total = counts.reduce((n, [, l]) => n + l.length, 0) + nRemove + assign.length;
  if (!total) { importPending = null; return toast('El respaldo no tiene elementos'); }
  const replace = plan.reduce((n, r) => n + r.replace, 0);
  importPending = txt;
  const names = { notes: 'notas', events: 'eventos', tasks: 'tareas', people: 'personas', groups: 'grupos', meetings: 'reuniones', entries: 'registros de tiempo', profile: 'perfil', weeks: 'semanas con objetivos', depts: 'departamentos', mecas: 'arreglos de asignaciones', visitas: 'visitas del superintendente' };
  open({
    title: opts.title || 'Restaurar respaldo', back: opts.title ? null : settings,
    body: `${opts.intro ? `<p class="hint">${esc(opts.intro)}</p>` : ''}
      ${firma.de || firma.cuando ? `<p class="hint ok">✓ Respaldo de Mi Agenda${firma.de ? `, hecho por <b>${esc(firma.de)}</b>` : ''}${firma.cuando ? ` el ${esc(fmtShort(firma.cuando))}` : ''}.</p>` : ''}
      <p>${opts.title ? 'Trae' : 'El archivo trae'} <b>${total}</b> elementos:</p>
      <ul class="steps">${plan.filter(r => r.add + r.replace).map(r => `<li><b>${r.add + r.replace}</b> ${names[r.col]}${r.replace ? ` <span class="hint">(${r.add ? `${r.add} nuevos, ` : ''}${r.replace} ya los tienes y se reemplazan)</span>` : ' <span class="hint">(nuevos)</span>'}</li>`).join('')}</ul>
      ${bad ? `<p class="hint pad">⚠️ ${bad} ${bad === 1 ? 'elemento no es válido y se deja' : 'elementos no son válidos y se dejan'} por fuera.</p>` : ''}
      ${plan.some(r => r.col === 'profile' && r.add + r.replace) ? '<p class="hint pad">Tu enlace para los ancianos, Google Calendar y los avisos de este teléfono se quedan como los tienes.</p>' : ''}
      ${assign.length ? `<p class="hint pad">🏛 Y pone responsables o ayudantes en ${assign.length} departamentos del organigrama (${esc(assign.slice(0, 4).map(x => x.dept).join(', '))}${assign.length > 4 ? '…' : ''}). Se suman a los que ya tengan; si falta un departamento o una persona, se crea.</p>` : ''}
      ${nRemove ? `<p class="err pad">Y se quitarán ${nRemove}: ${removes.filter(([, l]) => l.length).map(([c, l]) => `${l.length} ${names[c]}`).join(', ')}.</p>` : ''}
      ${dupPeople ? `<p class="hint pad">${dupPeople} ${dupPeople === 1 ? 'persona ya estaba' : 'personas ya estaban'} en tu lista con el mismo nombre: no se duplican.</p>` : ''}
      ${replace ? `<p class="err pad">${replace} ya existen y se reemplazarán por la versión del respaldo.</p>` : '<p class="hint pad">Nada de lo que tienes ahora se reemplaza.</p>'}`,
    actions: opts.title ? `<button type="button" class="btn ghost" data-a="inbox-discard">No importar</button><button type="button" class="btn primary" data-a="import-confirm">${esc(opts.btn || 'Importar')}</button>`
      : `<button type="button" class="btn ghost" data-a="sheet-close">Cancelar</button><button type="button" class="btn primary" data-a="import-confirm">Restaurar</button>`,
  });
}
export function importConfirm() {
  if (!importPending) return;
  try {
    const n = store.importAll(importPending, { inbox: !!inboxItem });
    const a = applyAssign(JSON.parse(importPending).assign);
    close(); toast(`${n} elementos ${inboxItem ? 'importados' : 'restaurados'}${a ? ` · ${a} departamentos actualizados` : ''}`);
    if (inboxItem) { store.inbox.remove(inboxItem.id).catch(() => {}); inboxItem = null; }
  }
  catch { toast('El archivo no es un respaldo válido'); }
  importPending = null;
}

// Archivo con «assign»: [{ dept, alt: [otros nombres], parent, heads: [nombres], helpers: [nombres] }]
// Busca el departamento por nombre (o crea uno debajo de «parent»); busca a cada persona por nombre (o la crea).
// «@yo» = tu propia ficha. Se suman a los responsables y ayudantes que ya tenga.
function applyAssign(list) {
  if (!Array.isArray(list) || !list.length) return 0;
  const find = names => (data.depts || []).find(d => names.some(n => norm(d.name) === norm(n)));
  const personId = name => {
    if (String(name).startsWith('@yo')) { const me = data.people.find(p => p.isMe); if (me) return me.id; name = String(name).split('|')[1] || ''; if (!name) return ''; }
    const hit = data.people.find(p => norm(p.name) === norm(name));
    if (hit) return hit.id;
    return store.upsert('people', { id: uid(), name, role: '', privileges: [], groupIds: [], phone: '', notes: '' }).id;
  };
  let n = 0;
  list.forEach(x => {
    if (!x?.dept) return;
    let d = find([x.dept, ...(x.alt || [])]);
    if (!d) {
      const parent = x.parent ? find([x.parent, ...(x.parentAlt || [])]) : null;
      const sib = (data.depts || []).filter(y => (y.parentId || '') === (parent?.id || ''));
      d = store.upsert('depts', { id: uid(), name: x.dept, ic: x.ic || 'flag', parentId: parent?.id || '', headIds: [], headNames: '', helperIds: [], helperNames: '', notes: '', order: sib.reduce((m, y) => Math.max(m, Number(y.order) || 0), 0) + 1 });
    }
    const ids = arr => (arr || []).map(nm => personId(nm) || '').filter(Boolean);
    const heads = [...new Set([...M.deptHeadIds(d), ...ids(x.heads)])];
    const helpers = [...new Set([...(d.helperIds || []), ...ids(x.helpers)])].filter(id => !heads.includes(id));
    const note = x.note && !(d.notes || '').includes(x.note) ? [d.notes, x.note].filter(Boolean).join('\n') : d.notes || '';
    const cur = store.get('depts', d.id);
    store.upsert('depts', M.withHistory(cur, { ...cur, headIds: heads, helperIds: helpers, notes: note }));
    n++;
  });
  return n;
}

// ───────────── Copias automáticas (cada semana) ─────────────
let autoList = [];
export async function autoBackupsSheet() {
  open({ title: 'Copias automáticas', back: () => settingsSection('datos'), body: '<div id="ab-list"><p class="hint">Buscando tus copias…</p></div>' });
  const box = () => document.getElementById('ab-list');
  try { autoList = await store.listBackups(); } catch { autoList = []; if (box()) box().innerHTML = '<p class="err">No se pudieron leer las copias. Revisa la conexión.</p>'; return; }
  if (!box()) return;
  box().innerHTML = autoList.length ? `<p class="hint">Elige una copia. Primero verás qué trae y confirmas; no se borra nada de lo que tienes ahora.</p>
    <div class="stack">${autoList.map(b => `<div class="card mini"><strong>${esc(fmtShort(b.date))}</strong>
      <span class="meta">${b.total || 0} elementos${b.counts?.profile ? ' · incluye tu perfil' : ''}</span>
      <div class="row-btns"><button class="btn small" data-a="ab-restore" data-v="${esc(b.date)}">Restaurar todo</button>${b.counts?.profile ? `<button class="btn small ghost" data-a="ab-restore" data-v="${esc(b.date)}" data-only="profile">Solo perfil y ajustes</button>` : ''}</div></div>`).join('')}</div>`
    : '<p class="hint">Todavía no hay copias. La primera se hace sola en las próximas horas.</p>';
}
export async function autoBackupRestore(date, only) {
  const b = autoList.find(x => x.date === date);
  if (!b) return;
  toast('Preparando la copia…');
  try { importPreview(await store.loadBackup(b, only ? [only] : store.COLS)); }
  catch { toast('No se pudo abrir la copia. Revisa la conexión.'); }
}

// ───────────── Eliminar con opción de deshacer ─────────────

const DELETED = { events: 'Evento eliminado', tasks: 'Tarea eliminada', people: 'Persona eliminada', groups: 'Grupo eliminado', notes: 'Nota eliminada', meetings: 'Reunión eliminada', entries: 'Registro eliminado', weeks: 'Semana eliminada', depts: 'Departamento eliminado' };

export function removeWithUndo(col, id) {
  const item = store.get(col, id);
  if (!item) return;
  store.remove(col, id);
  if (col === 'entries') closeOrBack(); else close();
  toast(DELETED[col] || 'Eliminado', 'Deshacer', () => store.restore(col, item));
}

// Elimina varios de una vez (con «Deshacer» para todos). Los eventos que otros te compartieron solo se quitan de tu agenda.
export function removeManyWithUndo(col, ids) {
  const items = ids.map(id => store.get(col, id)).filter(Boolean);
  if (!items.length) return 0;
  items.forEach(x => store.remove(col, x.id));
  toast(`${items.length} ${items.length === 1 ? 'eliminado' : 'eliminados'}`, 'Deshacer', () => items.forEach(x => store.restore(col, x)), 9000);
  return items.length;
}

// ───────────── Envío de formularios ─────────────

function formValues(form) {
  const r = Object.fromEntries(new FormData(form));
  Object.keys(r).forEach(k => { if (typeof r[k] === 'string') r[k] = r[k].trim(); });
  return r;
}

export function submit(form) {
  const kind = form.dataset.form;
  const id = form.dataset.id || null;
  const r = formValues(form);
  switch (kind) {
    case 'event': return saveEvent(id, r, form);
    case 'task': return saveTask(id, form);
    case 'person': return savePerson(id, r, form);
    case 'group': return saveGroup(id, form);
    case 'note': return saveNote(id, r);
    case 'meeting': return saveMeeting(id, r, form);
    case 'entry': return saveEntry(id, r);
    case 'fixmonth': return saveFixMonth(id, form);
    case 'infofields': return saveInfoFields(form);
    case 'profile': return saveProfile(r, form);
    case 'weekplan': return saveWeekPlan(r);
    case 'pin': return savePin(id, r);
    case 'visit': return saveVisit(id, r);
    case 'helped': return saveHelped(id, r);
    case 'dept': return saveDept(id, r, form);
    case 'congre': return saveCongre(r);
    case 'study': return saveStudy(id, r, form);
    case 'asistencia': return As.save(form, close);
    case 'tablero': return Tb.save(form, close);
    case 'lp-turno': return Lp.saveTurno(form, close);
    case 'lp-gen': return Lp.saveGen(form, close);
    case 'lp-mant': return Lp.saveMant(form, close);
    case 'programa': return Pg.save(form, close);
  }
}


// Referencias del manual que encajan con el punto que se está escribiendo (módulo Manual).
// Sin el módulo, `haySugeridor()` es falso y aquí no pasa nada.
//
// Se pueden poner VARIAS, de obras distintas: «Sfg cap. 5; Od cap. 5, 6». Por dentro se
// separan con «;» para saber dónde acaba una y empieza otra (dentro de cada una ya hay comas),
// y al enseñarlas A.formatRef las deja todas con comas, como se escriben a mano.
const SEP = '; ';
const partesRef = v => String(v || '').split(';').map(x => x.trim()).filter(Boolean);
const mismaRef = (a, b) => norm(a) === norm(b);

export function agendaSugerencias(texto) {
  const caja = document.getElementById('ag-sug');
  if (!caja) return;
  const r = haySugeridor() ? sugerirRef(texto) : [];
  caja.hidden = !r.length;
  caja.innerHTML = r.length
    ? `<span class="hint">Del manual <small>· toca para sumarlas</small></span>${r.map(x => `<button type="button" class="mn-chip" data-a="ag-usar-ref" data-v="${esc(x.ref)}" aria-pressed="false" title="${esc(x.tema)}"><b>${esc(x.ref)}</b> ${esc(x.tema)}</button>`).join('')}`
    : '';
  marcarPuestas();
}

/**
 * Marca con ✓ las sugerencias que ya están en el campo. Se cambia solo eso, sin volver a
 * dibujar la lista: si se redibujara entera, las pastillas saltarían de sitio bajo el dedo
 * justo cuando se van sumando varias, que es lo que se quiere hacer de corrido.
 */
export function marcarPuestas() {
  const caja = document.getElementById('ag-sug');
  if (!caja) return;
  const puestas = partesRef(document.getElementById('ag-ref')?.value);
  caja.querySelectorAll('.mn-chip').forEach(b => {
    const ya = puestas.some(p => mismaRef(p, b.dataset.v));
    b.classList.toggle('puesta', ya);
    b.setAttribute('aria-pressed', String(ya));
  });
}

/** Suma la referencia a las que ya hay; si ya estaba, la quita. Nunca pisa lo escrito a mano. */
export function agendaUsarRef(ref) {
  const inp = document.getElementById('ag-ref');
  if (!inp) return;
  const ya = partesRef(inp.value);
  const i = ya.findIndex(p => mismaRef(p, ref));
  inp.value = (i >= 0 ? ya.filter((_, j) => j !== i) : [...ya, ref]).join(SEP);
  inp.dispatchEvent(new Event('input', { bubbles: true }));   // de ahí sale marcarPuestas()
}
