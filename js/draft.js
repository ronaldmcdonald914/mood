// Zustand der Oberfläche und der Tag, der gerade bearbeitet wird.

import { mergeEntry } from './merge.js?v=20261224-1';
import { S, draftOf, full, putDraft, putEntry, sameEntry, saveAll, settleDrafts } from './store.js?v=20261224-1';
import { $, today } from './util.js?v=20261224-1';

export const ui = {
  tab: 'heute',        // heute | kalender | statistik | tagebuch | einstellungen | momente
  page: '',            // Unterseite der Einstellungen
  date: today(),       // bearbeiteter Tag
  draft: null,         // Kopie des Eintrags, an der gerade getippt wird
  base: null,          // gespeicherter Stand, von dem draft ausgeht (siehe rebase)
  dirty: false,        // ungespeicherte Änderungen?
  status: '',          // Text unten auf "Heute" (Gespeichert …)
  delArm: false,       // "Eintrag löschen" einmal angetippt
  noteArm: null,       // Moment, bei dem gerade "Löschen" angezeigt wird
  whoMemo: {},         // Namen gerade ausgeschalteter Eigenschaften, falls man sie wieder einschaltet
  cal: null,           // [Jahr, Monat] im Kalender
  range: 90,           // Zeitraum in der Statistik in Tagen (0 = alle)
  sopen: { personen: true }, // in der Statistik aufgeklappte Abschnitte und Karten
  jopen: {},           // im Tagebuch auf- oder zugeklappte Tage { 'JJJJ-MM-TT': true | false }
  q: '',               // Suche im Tagebuch
  fm: '',              // Filter im Tagebuch: '' | good | mid | bad
};

let timer = null;

export function loadDraft() {
  if (settleDrafts()) saveAll();
  const saved = S.entries[ui.date], open = draftOf(ui.date);
  ui.draft = full(ui.date, saved || open);
  ui.base = full(ui.date, ui.draft);
  ui.dirty = false;
  ui.delArm = false;
  ui.noteArm = null;
  ui.whoMemo = {};
  ui.status = saved ? 'Gespeichert' : open ? OPEN : '';
}
const OPEN = 'Gemerkt. Bewerte noch den Tag, dann wird er gespeichert.';
// Der Tag hat sich durch die Synchronisierung geändert, während er hier bearbeitet wird: beides zusammenführen,
// sonst überschreibt das nächste Speichern die Änderung vom anderen Gerät. Gibt true zurück, wenn etwas dazukam.
export function rebase() {
  const d = ui.draft, k = d.date, now = full(k, S.entries[k] || draftOf(k));
  if (sameEntry(now, ui.base)) return false;
  Object.assign(d, mergeEntry(ui.base, full(k, d), now, true));
  ui.base = now;
  const t = $('#nt');
  if (t && t.value !== d.note) { // Schreibstelle behalten
    const at = t.selectionStart, end = at === t.value.length;
    t.value = t.parentElement.dataset.v = d.note;
    if (document.activeElement === t) { const n = end ? d.note.length : at; t.setSelectionRange(n, n); }
  }
  return true;
}

// Nach jeder Änderung: kurz warten, dann speichern. Ohne Bewertung sofort, als Entwurf.
export function changed() {
  clearTimeout(timer);
  rebase();
  if (!ui.draft.mood) { putDraft(ui.date, ui.draft); ui.base = full(ui.date, ui.draft); setStatus(OPEN); return; }
  ui.dirty = true;
  setStatus('…');
  timer = setTimeout(flush, 500);
}

export function flush() {
  clearTimeout(timer);
  if (!ui.dirty || !ui.draft.mood) return;
  rebase();
  ui.dirty = false;
  if (!ui.draft.mood) { changed(); return; } // auf einem anderen Gerät gelöscht: Neues bleibt als Entwurf
  const ok = putEntry(ui.draft);
  ui.base = full(ui.draft.date, ui.draft);
  if (ok) putDraft(ui.draft.date, null);
  setStatus(ok ? 'Gespeichert' : 'Speichern im Browser nicht möglich');
}

export function setStatus(t) { ui.status = t; const e = $('#st'); if (e) e.textContent = t; }
