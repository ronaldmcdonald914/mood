// Datenhaltung: Einträge und Einstellungen im Browser-Speicher.
//
// Datenformat (S):
//   entries:  { 'JJJJ-MM-TT': Eintrag }
//   deleted:  { 'JJJJ-MM-TT': Zeitstempel }   gelöschte Tage, damit die Löschung
//                                             auch auf anderen Geräten ankommt
//   settings: Listen (Eigenschaften, Gründe, Gefühle, "mit wem")
//   setTs:    Zeitstempel der letzten Änderung an settings
//   owner:    Konto (uid), zu dem die Daten auf diesem Gerät gehören, sonst null
//   dirty:    { 'JJJJ-MM-TT' | 'settings': true } noch nicht hochgeladen
//   srv:      Serverzeit des zuletzt abgeholten Stands
//   notes:    { 'n-…': Moment }  kurze Notizen über den Tag verteilt
//             (gelöschte Momente stehen wie Tage in deleted, Schlüssel 'n-…')
//
// Eintrag: { date, mood 1–10, reasons[], props[], who{Eigenschaft: 'Namen'},
//            energy 0–5, sleep Stunden|null, emotions[], highlight, note, updated }
// Moment: { id 'n-…', date 'JJJJ-MM-TT', t Zeitstempel, text, updated }

import { ALONE, DEFAULTS, SETTINGS_VERSION, KEYS } from './config.js?v=20261221-6';
import { copy, local, splitNames, today } from './util.js?v=20261221-6';
import { hooks } from './hooks.js?v=20261221-6';

export const S = { entries: {}, notes: {}, deleted: {}, settings: copy(DEFAULTS), setTs: 0, owner: null, dirty: {}, srv: null };
export const storage = { ok: true };

// Einmalig: "mit wem?" auch bei Gym, Joggen, Spazieren fragen. Eigene Listen bleiben unverändert.
export function upgradeWho(s) {
  if (s && !s.whoV) { s.who = [...new Set([...(s.who || DEFAULTS.who), 'Gym', 'Joggen', 'Spazieren'])]; s.whoV = 1; }
  return s;
}

// ---------- Laden (mit Umstellung älterer Datenstände) ----------
function load() {
  let j = null;
  try { j = JSON.parse(localStorage.getItem(KEYS.data) || 'null'); } catch (e) { storage.ok = false; }
  if (!j) return;
  S.entries = j.entries || {};
  S.notes = j.notes || {};
  S.deleted = j.deleted || {};
  S.setTs = j.setTs || 0;
  S.owner = j.owner || null;
  S.dirty = j.dirty || {};
  S.srv = j.srv || null;
  if (j.settings) {
    const old = j.settings.v !== SETTINGS_VERSION;
    S.settings = Object.assign(copy(DEFAULTS), upgradeWho(j.settings));
    if (old) { // neue Standard-Eigenschaften übernehmen
      S.settings.props = copy(DEFAULTS.props);
      S.settings.who = [...DEFAULTS.who];
      S.settings.v = SETTINGS_VERSION;
    }
  }
}
load();
try { navigator.storage?.persist?.(); } catch (e) { /* Browser fragt evtl. nach */ }

// ---------- Speichern ----------
export function saveLocal() {
  try { localStorage.setItem(KEYS.data, JSON.stringify(S)); storage.ok = true; }
  catch (e) { storage.ok = false; }
  return storage.ok;
}
export function save() { const ok = saveLocal(); hooks.afterSave(); return ok; }
export function touchSettings() { S.setTs = Date.now(); S.dirty.settings = true; save(); }

// ---------- Einträge ----------
export const blank = (date) => ({ date, mood: 0, reasons: [], props: [], who: {}, energy: 0, sleep: null, emotions: [], highlight: '', note: '' });
export const sortedKeys = () => Object.keys(S.entries).sort();

export function putEntry(e) { S.entries[e.date] = { ...copy(e), updated: Date.now() }; delete S.deleted[e.date]; S.dirty[e.date] = true; return save(); }
export function deleteEntry(date) { S.deleted[date] = Date.now(); delete S.entries[date]; S.dirty[date] = true; save(); }
export function deleteAll() {
  const t = Date.now();
  for (const k of [...Object.keys(S.entries), ...Object.keys(S.notes)]) { S.deleted[k] = t; S.dirty[k] = true; }
  S.entries = {}; S.notes = {}; save();
}

// ---------- Momente (Notizen über den Tag) ----------
export function addNote(date, text) {
  const t = Date.now(), id = 'n-' + t.toString(36) + Math.random().toString(36).slice(2, 6);
  S.notes[id] = { id, date, t, text, updated: t };
  S.dirty[id] = true;
  save();
  return id;
}
export function deleteNote(id) { S.deleted[id] = Date.now(); delete S.notes[id]; S.dirty[id] = true; save(); }
export const notesOf = (date) => Object.values(S.notes).filter((n) => n.date === date).sort((a, b) => a.t - b.t);
// Alles vom Gerät entfernen (beim Abmelden). Einstellungen zurück auf Standard.
export function clearLocal() { Object.assign(S, { entries: {}, notes: {}, deleted: {}, settings: copy(DEFAULTS), setTs: 0, owner: null, dirty: {}, srv: null }); saveLocal(); }
// Alle Daten auf diesem Gerät als "noch hochzuladen" markieren
export function markAllDirty() { for (const k in S.entries) S.dirty[k] = true; for (const k in S.notes) S.dirty[k] = true; for (const k in S.deleted) S.dirty[k] = true; S.dirty.settings = true; saveLocal(); }

// Namen zur Auswahl bei "mit wem?": zuerst die, mit denen man genau das am häufigsten macht,
// danach die übrigen. "Alleine" ist nur dabei, wenn man genau das schon alleine gemacht hat.
// Der bearbeitete Tag zählt nicht mit, sonst springt die Reihenfolge beim Antippen; seine neuen Namen stehen am Ende.
export function knownNames(prop, draft) {
  const n = new Map();
  for (const e of Object.values(S.entries)) {
    if (e.date === draft.date) continue;
    for (const [p, v] of Object.entries(e.who || {})) for (const x of splitNames(v)) {
      if (x === ALONE && p !== prop) continue;
      const c = n.get(x) || [0, 0];
      if (p === prop) c[0]++;
      c[1]++; n.set(x, c);
    }
  }
  const list = [...n].sort(([a, x], [b, y]) => y[0] - x[0] || y[1] - x[1] || a.localeCompare(b, 'de')).map(([x]) => x);
  return [...new Set([...list, ...Object.values(draft.who || {}).flatMap(splitNames).filter((x) => x !== ALONE)])];
}

// Liste in den Einstellungen anhand ihres Pfads: 'p0'…'p4' = Eigenschaften-Gruppe, sonst 'bad', 'good', 'emotions'
export const listAt = (p) => /^p\d+$/.test(p) ? S.settings.props[+p.slice(1)].items : S.settings[p];

// ---------- Backup ----------
export function exportBackup() {
  return JSON.stringify({ app: 'mood10', version: 1, exported: new Date().toISOString(), settings: S.settings, entries: sortedKeys().map((k) => S.entries[k]), notes: Object.values(S.notes).sort((a, b) => a.t - b.t) }, null, 1);
}
export function exportCsv() {
  const q = (v) => { let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
  const rows = sortedKeys().map((k) => {
    const e = S.entries[k];
    const props = (e.props || []).map((p) => (e.who || {})[p] ? `${p} (${e.who[p]})` : p);
    return [e.date, e.mood, (e.reasons || []).join(', '), props.join(', '), e.energy || '', e.sleep ?? '', (e.emotions || []).join(', '), e.highlight, e.note].map(q).join(';');
  });
  return '\ufeff' + ['Datum;Bewertung;Gründe;Eigenschaften;Energie;Schlaf;Gefühle;Highlight;Notiz', ...rows].join('\n');
}
// Liest ein Backup ein. Eingelesene Tage gelten als neueste Änderung (auch gegenüber anderen Geräten).
export function importBackup(text) {
  const j = JSON.parse(text), list = Array.isArray(j) ? j : j.entries;
  const arr = (v) => Array.isArray(v) ? v.map(String) : [];
  const now = Date.now();
  let n = 0;
  for (const x of list || []) {
    if (!x || !/^\d{4}-\d\d-\d\d$/.test(x.date)) continue;
    const m = Math.round(+x.mood);
    if (!(m >= 1 && m <= 10)) continue;
    const who = x.who && typeof x.who === 'object' && !Array.isArray(x.who) ? Object.fromEntries(Object.entries(x.who).map(([a, b]) => [String(a), String(b)])) : {};
    S.entries[x.date] = { date: x.date, mood: m, reasons: arr(x.reasons), props: arr(x.props), who, energy: +x.energy || 0, sleep: x.sleep == null || x.sleep === '' ? null : +x.sleep, emotions: arr(x.emotions), highlight: String(x.highlight || ''), note: String(x.note || ''), updated: now };
    delete S.deleted[x.date];
    S.dirty[x.date] = true;
    n++;
  }
  for (const x of Array.isArray(j.notes) ? j.notes : []) {
    if (!x || !/^n-[\w]+$/.test(x.id) || !/^\d{4}-\d\d-\d\d$/.test(x.date) || !x.text) continue;
    S.notes[x.id] = { id: x.id, date: x.date, t: +x.t || now, text: String(x.text), updated: now };
    delete S.deleted[x.id]; S.dirty[x.id] = true;
  }
  if (j.settings && Array.isArray(j.settings.props)) { S.settings = Object.assign(copy(DEFAULTS), upgradeWho(j.settings), { v: SETTINGS_VERSION }); S.setTs = now; S.dirty.settings = true; }
  save();
  return n;
}

export const backupName = (ext) => `mood-${ext === 'csv' ? '' : 'backup-'}${today()}.${ext}`;
