// Ansicht "Über den Tag": alle Momente eines Tages als Zeitleiste, mit Nachtragen, Ändern und Löschen.
// Wird unter "Heute" über die Überschrift "Über den Tag" geöffnet.

import { S, addNote, deleteNote, notesOf, updateNote } from '../store.js?v=20261221-36';
import { loadDraft, ui } from '../draft.js?v=20261221-36';
import { hooks } from '../hooks.js?v=20261221-36';
import { time } from './today.js?v=20261221-36';
import { snippet } from './torn.js?v=20261221-36';
import { timeField } from './timewheel.js?v=20261221-36';
import { $, esc, fLong, keepScroll, parse, today } from '../util.js?v=20261221-36';

const ICON_BACK = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
let open = null;   // offenes Formular: 'new', id eines Moments oder null
let text = '';     // Vorbelegung für "nachtragen"
let delArm = false;

// Uhrzeit 'HH:MM' am bearbeiteten Tag als Zeitstempel
function stamp(hm) { const d = parse(ui.date), [h, m] = hm.split(':').map(Number); d.setHours(h, m); return d.getTime(); }

const form = (id, hm, value) => `<form class="mform" id="mdform" data-id="${id}">
  ${timeField('mdtime', hm)}
  <textarea class="fld" id="mdtext" spellcheck="false" autocorrect="on" maxlength="1000" placeholder="Was war los?" aria-label="Moment">${esc(value)}</textarea>
  <div class="row"><button class="btn">${id === 'new' ? 'Hinzufügen' : 'Speichern'}</button><button class="btn sec" type="button" data-mact="cancel">Abbrechen</button>${id === 'new' ? '' : `<button class="btn dng" type="button" data-mact="del">Löschen</button>`}</div></form>`;

export function renderDayMoments() {
  const list = notesOf(ui.date);
  if (open !== 'new' && !S.notes[open]) open = null; // z. B. auf einem anderen Gerät gelöscht
  const rows = list.map((n, i) => `<li>${open === n.id ? form(n.id, time(n.t), n.text)
    : `<button class="line" data-mom="${n.id}" aria-label="${time(n.t)}, ${esc(n.text)}, ändern">${snippet(list, i, time(n.t))}</button>`}</li>`).join('');
  return `<div class="shead"><button class="ib" data-mact="back" aria-label="Zurück">${ICON_BACK}</button><div><h1>Über den Tag</h1><div class="mut">${fLong(ui.date)}</div></div></div>
    ${rows ? `<ol class="tline snips">${rows}</ol><p class="note">Tippe auf einen Moment, um ihn zu ändern.</p>` : '<p class="note">Für diesen Tag gibt es noch keine Momente.</p>'}
    ${open === 'new' ? form('new', ui.date === today() ? time(Date.now()) : '12:00', text) : '<button class="btn" data-mact="new">Moment nachtragen</button>'}`;
}

export const momentsOpen = () => ui.tab === 'momente';
export const momentsBusy = () => !!open; // Formular offen: nicht von außen neu zeichnen
function show(id) { open = id; delArm = false; keepScroll(hooks.render); }

// unsent = noch nicht abgeschickter Text aus der Eingabezeile, geht so nicht verloren
export function openMoments(unsent) {
  ui.tab = 'momente'; ui.noteArm = null; text = unsent; open = unsent ? 'new' : null;
  hooks.render(); scrollTo(0, 0);
}
export function closeMoments() {
  open = null; text = ''; ui.tab = 'heute';
  if (!ui.dirty) loadDraft();
  hooks.render();
  const h = $('.mhead'); if (h) scrollTo(0, h.getBoundingClientRect().top + scrollY - 80);
}

// Gibt true zurück, wenn der Klick hierher gehörte
export function handleMomentsClick(b) {
  if (b.dataset.mom) { show(b.dataset.mom); return true; }
  switch (b.dataset.mact) {
    case 'back': closeMoments(); return true;
    case 'new': text = ''; show('new'); $('#mdtext').focus(); return true;
    case 'cancel': text = ''; show(null); return true;
    case 'del':
      if (!delArm) { delArm = true; b.textContent = 'Wirklich löschen?'; return true; }
      deleteNote(open); show(null); return true;
  }
  return false;
}
export function handleMomentsForm(f) {
  const value = $('#mdtext').value.trim(), hm = $('#mdtime').value, id = f.dataset.id;
  if (!value) { $('#mdtext').focus(); return; }
  if (id === 'new') addNote(ui.date, value, stamp(hm));
  else if (S.notes[id]) updateNote(id, { text: value, t: hm === time(S.notes[id].t) ? S.notes[id].t : stamp(hm) });
  text = ''; document.activeElement?.blur(); show(null);
}
