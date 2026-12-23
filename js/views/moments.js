// Ansicht "Über den Tag": die Momente eines Tages als Zeitleiste, mit Nachtragen, Ändern und Löschen.
// Wird unter "Heute" über die Überschrift "Über den Tag" geöffnet und sieht genauso aus wie dort. Die Liste
// füllt aber die ganze Seite und scrollt erst, wenn der Platz voll ist (js/views/momentlist.js).
// Das Schreibblatt unten hat zusätzlich eine Uhrzeit, Bewertung und Gefühle (js/views/feel.js) und dient auch zum Ändern.

import { KEYS } from '../config.js?v=20261223-4';
import { S, addNote, deleteNote, notesOf, updateNote } from '../store.js?v=20261223-4';
import { loadDraft, ui } from '../draft.js?v=20261223-4';
import { hooks } from '../hooks.js?v=20261223-4';
import { feel, feelFields, feelLine, feelOf, handleFeelClick, paintFeel, renderFeel, setFeel } from './feel.js?v=20261223-4';
import { ICON_PREV, ICON_SEND } from './icons.js?v=20261223-4';
import { atEnd, mountMoments } from './momentlist.js?v=20261223-4';
import { grow, setGrow, time } from './today.js?v=20261223-4';
import { feelText } from './tags.js?v=20261223-4';
import { paper, snippet } from './torn.js?v=20261223-4';
import { timeField } from './timewheel.js?v=20261223-4';
import { $, esc, fLong, keepScroll, local, parse, today } from '../util.js?v=20261223-4';

const ICON_OK = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
let edit = null;       // id des Moments, der gerade geändert wird
let text = '', hm = ''; // neuer Moment: Vorbelegung für Text und Uhrzeit
let auto = '';         // vorgeschlagene Uhrzeit; bleibt sie stehen, gilt heute der Zeitpunkt des Abschickens
let fresh = feelOf(), freshDay = '', freshText = ''; // Bewertung und Gefühle des neuen Moments, solange ein anderer geändert wird
let delArm = false, shown = '';

// Uhrzeit 'HH:MM' am bearbeiteten Tag als Zeitstempel
function stamp(v) { const d = parse(ui.date), [h, m] = v.split(':').map(Number); d.setHours(h, m); return d.getTime(); }
const suggest = () => { auto = ui.date === today() ? time(Date.now()) : '12:00'; return auto; };

const rows = () => { const list = notesOf(ui.date); return list.map((n, i) => `<button class="line${edit === n.id ? ' arm' : ''}" data-mom="${n.id}" aria-label="${time(n.t)}, ${esc([n.text, feelText(n)].filter(Boolean).join(', '))}, ändern">${snippet(list, i, time(n.t), '', feelLine(n))}</button>`).join(''); };

export function renderDayMoments() {
  if (edit && !S.notes[edit]) stopEdit();
  const n = S.notes[edit], value = n ? n.text : text;
  shown = rows();
  return `<div class="shead"><button class="ib" data-mact="back" aria-label="Zurück">${ICON_PREV}</button><div><h1>Über den Tag</h1><div class="mut">${fLong(ui.date)}</div></div></div>
    <section class="snips day"><div id="moments">${shown}</div>
    <form class="composer line timed" id="mdform"><span class="bm">${timeField('mdtime', n ? time(n.t) : hm || suggest())}</span><div class="scrap">${paper('neu', 'ende')}${grow(`<textarea id="mdtext" spellcheck="false" autocorrect="on" rows="1" maxlength="1000" placeholder="${ui.date === today() ? 'Was ist gerade los?' : 'Was war los?'}" aria-label="${n ? 'Moment ändern' : 'Neuer Moment'}">${esc(value)}</textarea>`, value)}<button class="send" aria-label="${n ? 'Speichern' : 'Senden'}">${n ? ICON_OK : ICON_SEND}</button></div></form><div class="mfeel" id="feel">${renderFeel()}</div></section>
    ${n ? '<div class="row medit"><button class="btn sec" data-mact="cancel">Abbrechen</button><button class="btn dng" data-mact="del">Löschen</button></div>'
    : '<p class="note mhint">Tippe auf einen Moment, um ihn zu ändern.</p>'}`;
}

function stopEdit() { edit = null; delArm = false; setFeel(fresh); }
export const editing = () => !!edit;
export const momentsOpen = () => ui.tab === 'momente';

// Moment in der scrollenden Liste ganz sichtbar machen
function reveal(id) {
  const m = $('#moments'), l = id && m.querySelector(`[data-mom="${id}"]`); if (!l) return;
  const a = m.getBoundingClientRect(), b = l.getBoundingClientRect(), pad = 20;
  if (b.top < a.top + pad) m.scrollTop -= a.top + pad - b.top;
  else if (b.bottom > a.bottom) m.scrollTop += b.bottom - a.bottom + pad;
}
// Neu zeichnen, die Liste bleibt dabei stehen
function draw(id) {
  const m = $('#moments'), top = m.scrollTop, end = atEnd(m);
  keepScroll(hooks.render); // steht danach ganz unten
  if (!end) $('#moments').scrollTop = top;
  reveal(id);
}
// Neu gewordene Liste zeigen, ohne das Schreibblatt anzufassen (z. B. nach der Synchronisierung)
export function refreshDayMoments(id) {
  if (edit && !S.notes[edit]) { stopEdit(); draw(); return; } // auf einem anderen Gerät gelöscht
  const m = $('#moments'), top = m.scrollTop, end = atEnd(m), h = rows();
  if (h !== shown) { m.innerHTML = shown = h; mountMoments(end); if (!end) m.scrollTop = top; }
  reveal(id);
}
// Angefangenen neuen Moment merken, bevor das Blatt zum Ändern gebraucht wird
export function keepNew() { if (!edit) { fresh = feel(); freshDay = ui.date; text = $('#mdtext').value; freshText = text.trim(); const v = $('#mdtime').value; hm = v === auto ? '' : v; } }

// unsent = noch nicht abgeschickter Text aus der Eingabezeile, geht so nicht verloren
export function openMoments(unsent) {
  if (freshDay !== ui.date || !unsent && freshText) fresh = feelOf(); // der Text dazu ist inzwischen abgeschickt
  setFeel(fresh);
  ui.tab = 'momente'; ui.noteArm = null; text = unsent; hm = ''; edit = null; delArm = false;
  hooks.render(); scrollTo(0, 0);
}
// Zurück zu "Heute"; ein angefangener neuer Moment steht dort wieder im Feld.
export function closeMoments() {
  keepNew(); showToday(); leaveMoments();
}
export function leaveMoments() {
  const t = $('#mtext'); if (t) setGrow(t, text);
  local(KEYS.moment, text || null);
  edit = null; text = hm = ''; delArm = false;
}
export function showToday() {
  ui.tab = 'heute';
  if (!ui.dirty) loadDraft();
  hooks.render();
  const h = $('.mhead'); if (h) scrollTo(0, h.getBoundingClientRect().top + scrollY - 80);
}

// Gibt true zurück, wenn der Klick hierher gehörte
export function handleMomentsClick(b) {
  if (b.dataset.mom) {
    keepNew(); delArm = false;
    edit = edit === b.dataset.mom ? null : b.dataset.mom;
    setFeel(edit ? feelOf(S.notes[edit]) : fresh);
    draw(edit); $('#mdform').scrollIntoView({ block: 'nearest' }); return true;
  }
  if (handleFeelClick(b)) return true;
  switch (b.dataset.mact) {
    case 'back': closeMoments(); return true;
    case 'cancel': stopEdit(); draw(); return true;
    case 'del':
      if (!delArm) { delArm = true; b.textContent = 'Wirklich löschen?'; return true; }
      deleteNote(edit); stopEdit(); draw(); return true;
  }
  return false;
}
export function handleMomentsForm() {
  const box = $('#mdtext'), value = box.value.trim(), v = $('#mdtime').value;
  if (!value && !feelText(feel())) { // Bewertung oder Gefühl reichen auch ohne Text
    box.focus(); return; }
  if (edit) {
    const id = edit, n = S.notes[id];
    if (n) updateNote(id, { text: value, t: v === time(n.t) ? n.t : stamp(v), ...feelFields(feel()) });
    box.blur(); stopEdit(); draw(id); return;
  }
  const id = addNote(ui.date, value, ui.date === today() && v === auto ? Date.now() : stamp(v), feelFields(feel()));
  // Wie auf "Heute": Feld leeren, Tastatur bleibt offen
  setGrow(box, ''); text = hm = ''; local(KEYS.moment, null);
  setTime(suggest());
  fresh = feelOf(); setFeel(fresh); paintFeel();
  refreshDayMoments(id);
  if (value) box.focus({ preventScroll: true });
}
function setTime(v) { const b = $('#mdform .twbtn'); $('#mdtime').value = b.textContent = v; b.setAttribute('aria-label', 'Uhrzeit ' + v); }
