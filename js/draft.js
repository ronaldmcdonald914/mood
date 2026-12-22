// Zustand der Oberfläche und der Tag, der gerade bearbeitet wird.

import { S, blank, draftOf, putDraft, putEntry } from './store.js?v=20261222-20';
import { $, copy, today } from './util.js?v=20261222-20';

export const ui = {
  tab: 'heute',        // heute | kalender | statistik | tagebuch | einstellungen | momente
  page: '',            // Unterseite der Einstellungen
  date: today(),       // bearbeiteter Tag
  draft: null,         // Kopie des Eintrags, an der gerade getippt wird
  dirty: false,        // ungespeicherte Änderungen?
  status: '',          // Text unten auf "Heute" (Gespeichert …)
  delArm: false,       // "Eintrag löschen" einmal angetippt
  noteArm: null,       // Moment, bei dem gerade "Löschen" angezeigt wird
  whoMemo: {},         // Namen gerade ausgeschalteter Eigenschaften, falls man sie wieder einschaltet
  cal: null,           // [Jahr, Monat] im Kalender
  range: 30,           // Zeitraum in der Statistik (0 = alle)
  jopen: {},           // im Tagebuch auf- oder zugeklappte Tage { 'JJJJ-MM-TT': true | false }
  q: '',               // Suche im Tagebuch
  fm: '',              // Filter im Tagebuch: '' | good | mid | bad
};

let timer = null;

export function loadDraft() {
  const saved = S.entries[ui.date], open = draftOf(ui.date);
  ui.draft = Object.assign(blank(ui.date), copy(saved || open || {}));
  if (saved && open) mergeDraft(open);
  ui.dirty = false;
  ui.delArm = false;
  ui.noteArm = null;
  ui.whoMemo = {};
  ui.status = saved ? 'Gespeichert' : open ? OPEN : '';
}
const OPEN = 'Gemerkt. Bewerte noch den Tag, dann wird er gespeichert.';
// Tag wurde inzwischen auf einem anderen Gerät bewertet: Text von hier anhängen, Leeres auffüllen
function mergeDraft(open) {
  const d = ui.draft;
  if (open.note && !d.note.includes(open.note)) d.note = [d.note, open.note].filter(Boolean).join('\n\n');
  for (const k of ['props', 'emotions']) if (!d[k].length) d[k] = open[k];
  if (!Object.keys(d.who).length) d.who = open.who;
  if (!d.energy) d.energy = open.energy;
  if (d.sleep == null) d.sleep = open.sleep;
  putDraft(ui.date, null); putEntry(d);
}

// Nach jeder Änderung: kurz warten, dann speichern. Ohne Bewertung nur als Entwurf auf dem Gerät.
export function changed() {
  clearTimeout(timer);
  if (!ui.draft.mood) { putDraft(ui.date, ui.draft); setStatus(OPEN); return; }
  ui.dirty = true;
  setStatus('…');
  timer = setTimeout(flush, 500);
}

export function flush() {
  clearTimeout(timer);
  if (!ui.dirty || !ui.draft.mood) return;
  ui.dirty = false;
  const ok = putEntry(ui.draft);
  if (ok) putDraft(ui.draft.date, null);
  setStatus(ok ? 'Gespeichert' : 'Speichern im Browser nicht möglich');
}

export function setStatus(t) { ui.status = t; const e = $('#st'); if (e) e.textContent = t; }
