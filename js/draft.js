// Zustand der Oberfläche und der Tag, der gerade bearbeitet wird.

import { S, blank, putEntry, storage } from './store.js?v=20261221-28';
import { $, copy, today } from './util.js?v=20261221-28';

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
  q: '',               // Suche im Tagebuch
  fm: '',              // Filter im Tagebuch: '' | good | mid | bad
};

let timer = null;

export function loadDraft() {
  ui.draft = Object.assign(blank(ui.date), copy(S.entries[ui.date] || {}));
  ui.dirty = false;
  ui.delArm = false;
  ui.noteArm = null;
  ui.whoMemo = {};
  ui.status = S.entries[ui.date] ? 'Gespeichert' : '';
}

// Nach jeder Änderung: kurz warten, dann speichern (nur mit Bewertung)
export function changed() {
  ui.dirty = true;
  clearTimeout(timer);
  if (!ui.draft.mood) { setStatus('Wähle eine Bewertung, dann wird gespeichert'); return; }
  setStatus('…');
  timer = setTimeout(flush, 500);
}

export function flush() {
  clearTimeout(timer);
  if (!ui.dirty || !ui.draft.mood) return;
  ui.dirty = false;
  setStatus(putEntry(ui.draft) ? 'Gespeichert' : 'Speichern im Browser nicht möglich');
}

export function setStatus(t) { ui.status = t; const e = $('#st'); if (e) e.textContent = t; }
export const storageOk = () => storage.ok;
