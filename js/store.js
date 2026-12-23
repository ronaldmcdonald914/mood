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
//   people:   { 'n-p-…': { name, updated } }  gemerkte Personen für "mit wem?"
//             (in den Einstellungen entfernte stehen in deleted und werden nicht mehr vorgeschlagen.
//             Der Schlüssel beginnt mit 'n-', damit ältere App-Versionen ihn nicht für einen Tag halten)
//
// Eintrag: { date, mood 1–10, reasons[], props[], who{Eigenschaft: 'Namen'},
//            energy 0–5, sleep Stunden|null, emotions[], highlight, note, updated }
//          (highlight: frühere Funktion "Highlight des Tages", wird nicht mehr angezeigt, alte Texte bleiben erhalten)
// Moment: { id 'n-…', date 'JJJJ-MM-TT', t Zeitstempel, text, updated }, freiwillig dazu mood 1–10 und emotions[] (dann darf text leer sein)

import { ALONE, DEFAULTS, SETTINGS_VERSION, KEYS } from './config.js?v=20261223-2';
import { copy, local, splitNames, stable, today } from './util.js?v=20261223-2';
import { hooks } from './hooks.js?v=20261223-2';

const empty = () => ({ entries: {}, notes: {}, people: {}, deleted: {}, settings: copy(DEFAULTS), setTs: 0, owner: null, dirty: {}, srv: null });
export const S = empty();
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
  S.people = j.people || {};
  // Eine ältere Version hat Personen evtl. bei den Momenten abgelegt
  for (const k in S.notes) if (k.startsWith('n-p-')) { S.people[k] = S.notes[k]; delete S.notes[k]; }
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

// In welchem Topf liegt ein Schlüssel (Tag, Moment oder Person)?
export const boxOf = (k) => k.startsWith('n-p-') ? S.people : k.startsWith('n-') ? S.notes : S.entries;

// ---------- Einträge ----------
export const blank = (date) => ({ date, mood: 0, reasons: [], props: [], who: {}, energy: 0, sleep: null, emotions: [], highlight: '', note: '' });
// Eigenschaften eines Tages als Text, mit Namen: 'Gym (Lena)'
export const propTexts = (e) => (e.props || []).map((p) => (e.who || {})[p] ? `${p} (${e.who[p]})` : p);
export const sortedKeys = () => Object.keys(S.entries).sort();

export function putEntry(e) { S.entries[e.date] = { ...copy(e), updated: Date.now() }; delete S.deleted[e.date]; S.dirty[e.date] = true; return save(); }
export function deleteEntry(date) { S.deleted[date] = Date.now(); delete S.entries[date]; S.dirty[date] = true; save(); }
export function deleteAll() {
  const t = Date.now();
  for (const k of [...Object.keys(S.entries), ...Object.keys(S.notes), ...Object.keys(S.people)]) { S.deleted[k] = t; S.dirty[k] = true; }
  S.entries = {}; S.notes = {}; S.people = {}; local(KEYS.drafts, null); save();
}

// ---------- Entwürfe ----------
// Ein Tag wird erst mit Bewertung zum Eintrag. Bis dahin liegt Geschriebenes hier: { 'JJJJ-MM-TT': Eintrag ohne mood }
const drafts = () => { try { return JSON.parse(local(KEYS.drafts) || '{}') || {}; } catch (e) { return {}; } };
export const draftOf = (date) => drafts()[date];
export function putDraft(date, e) { // e = null: Entwurf entfernen
  const all = drafts();
  if (e && stable(e) !== stable(blank(date))) all[date] = e; else if (all[date]) delete all[date]; else return;
  local(KEYS.drafts, Object.keys(all).length ? JSON.stringify(all) : null);
}

// Alle Tage, auf die test(Eintrag) zutrifft, auch noch nicht bewertete (Entwürfe)
export const tracked = (test) => new Set(Object.entries({ ...drafts(), ...S.entries }).filter(([, e]) => test(e)).map(([k]) => k));
// Eine Eigenschaft an einem Tag eintragen oder zurücknehmen, ohne ihn zu öffnen. Ohne Bewertung bleibt der Tag ein Entwurf.
const whoGone = {}; // Namen gerade zurückgenommener Eigenschaften, falls es nur ein Vertipper war
export function setProp(date, prop, on) {
  const saved = S.entries[date], e = Object.assign(blank(date), copy(saved || draftOf(date) || {})), id = date + prop;
  e.props = e.props.filter((x) => x !== prop);
  if (on) { e.props.push(prop); if (whoGone[id]) e.who[prop] = whoGone[id]; }
  else { whoGone[id] = e.who[prop]; delete e.who[prop]; }
  if (saved) putEntry(e); else putDraft(date, e);
}

// ---------- Momente (Notizen über den Tag) ----------
// t = Zeitpunkt des Moments, beim Nachtragen früher als jetzt
export function addNote(date, text, t = Date.now(), more = {}) { // more: mood, emotions (freiwillig)
  const now = Date.now(), id = 'n-' + now.toString(36) + Math.random().toString(36).slice(2, 6);
  S.notes[id] = { id, date, t, text, ...more, updated: now };
  S.dirty[id] = true;
  save();
  return id;
}
export function updateNote(id, change) { S.notes[id] = { ...S.notes[id], ...change, updated: Date.now() }; S.dirty[id] = true; save(); }
export function deleteNote(id) { S.deleted[id] = Date.now(); delete S.notes[id]; S.dirty[id] = true; save(); }
export const notesOf = (date) => Object.values(S.notes).filter((n) => n.date === date).sort((a, b) => a.t - b.t);
// Alles vom Gerät entfernen (beim Abmelden). Einstellungen zurück auf Standard.
export function clearLocal() { Object.assign(S, empty()); local(KEYS.drafts, null); saveLocal(); }
// Alle Daten auf diesem Gerät als "noch hochzuladen" markieren
export function markAllDirty() { for (const box of [S.entries, S.notes, S.people, S.deleted]) for (const k in box) S.dirty[k] = true; S.dirty.settings = true; saveLocal(); }

// ---------- Personen ----------
// Schlüssel aus dem Namen, damit derselbe Name auf zwei Geräten nicht doppelt entsteht
const personId = (name) => 'n-p-' + [...new TextEncoder().encode(name.toLowerCase())].map((b) => b.toString(16).padStart(2, '0')).join('');
const isHidden = (name) => { const id = personId(name); return !S.people[id] && !!S.deleted[id]; };
// Namen dauerhaft merken. again = auch dann, wenn er früher aus der Liste entfernt wurde
export function rememberPerson(name, again) {
  const id = personId(name);
  if (name === ALONE || S.people[id] || (S.deleted[id] && !again)) return;
  S.people[id] = { name, updated: Date.now() };
  delete S.deleted[id]; S.dirty[id] = true;
  save();
}
// Aus der Auswahl entfernen; gespeicherte Tage bleiben unverändert
export function forgetPerson(name) { const id = personId(name); delete S.people[id]; S.deleted[id] = Date.now(); S.dirty[id] = true; save(); }
export function allPeople() {
  const n = new Set(Object.values(S.people).map((p) => p.name));
  for (const e of Object.values(S.entries)) for (const v of Object.values(e.who || {})) splitNames(v).forEach((x) => n.add(x));
  return [...n].filter((x) => x !== ALONE && !isHidden(x)).sort((a, b) => a.localeCompare(b, 'de'));
}

// Namen zur Auswahl bei "mit wem?": zuerst die, mit denen man genau das am häufigsten macht,
// danach die übrigen. "Alleine" ist nur dabei, wenn man genau das schon alleine gemacht hat.
// Der bearbeitete Tag zählt nicht mit, sonst springt die Reihenfolge beim Antippen; seine neuen Namen stehen am Ende.
export function knownNames(prop, draft) {
  const n = new Map(allPeople().map((x) => [x, [0, 0]]));
  for (const e of Object.values(S.entries)) {
    if (e.date === draft.date) continue;
    for (const [p, v] of Object.entries(e.who || {})) for (const x of splitNames(v)) {
      if (x === ALONE ? p !== prop : !n.has(x)) continue;
      const c = n.get(x) || [0, 0];
      if (p === prop) c[0]++;
      c[1]++; n.set(x, c);
    }
  }
  const added = (x) => S.people[personId(x)]?.updated || 0; // noch nie benutzt: zuletzt eingetippte zuerst
  const list = [...n].sort(([a, x], [b, y]) => y[0] - x[0] || y[1] - x[1] || added(b) - added(a) || a.localeCompare(b, 'de')).map(([x]) => x);
  return [...new Set([...list, ...Object.values(draft.who || {}).flatMap(splitNames).filter((x) => x !== ALONE)])];
}

// Liste in den Einstellungen anhand ihres Pfads: 'p0'…'p4' = Eigenschaften-Gruppe, sonst 'bad', 'good', 'emotions'
export const listAt = (p) => /^p\d+$/.test(p) ? S.settings.props[+p.slice(1)].items : S.settings[p];

// ---------- Backup ----------
export function exportBackup() {
  return JSON.stringify({ app: 'mood10', version: 1, exported: new Date().toISOString(), settings: S.settings, entries: sortedKeys().map((k) => S.entries[k]), notes: Object.values(S.notes).sort((a, b) => a.t - b.t), people: allPeople() }, null, 1);
}
export function exportCsv() {
  const q = (v) => { let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
  const rows = sortedKeys().map((k) => {
    const e = S.entries[k];
    return [e.date, e.mood, (e.reasons || []).join(', '), propTexts(e).join(', '), e.energy || '', e.sleep ?? '', (e.emotions || []).join(', '), e.note].map(q).join(';');
  });
  return '\ufeff' + ['Datum;Bewertung;Gründe;Eigenschaften;Energie;Schlaf;Gefühle;Notiz', ...rows].join('\n');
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
    if (!x || !/^n-[\w]+$/.test(x.id) || !/^\d{4}-\d\d-\d\d$/.test(x.date) ) continue;
    const m = Math.round(+x.mood), rated = m >= 1 && m <= 10, emo = arr(x.emotions);
    if (!x.text && !rated && !emo.length) continue;
    S.notes[x.id] = { id: x.id, date: x.date, t: +x.t || now, text: String(x.text || ''), updated: now };
    if (rated) S.notes[x.id].mood = m;
    if (emo.length) S.notes[x.id].emotions = emo;
    delete S.deleted[x.id]; S.dirty[x.id] = true;
  }
  const names = [...(Array.isArray(j.people) ? j.people : []), ...(list || []).flatMap((x) => S.entries[x?.date] ? Object.values(S.entries[x.date].who || {}) : [])];
  for (const x of names.flatMap(splitNames)) rememberPerson(x, true);
  if (j.settings && Array.isArray(j.settings.props)) { S.settings = Object.assign(copy(DEFAULTS), upgradeWho(j.settings), { v: SETTINGS_VERSION }); S.setTs = now; S.dirty.settings = true; }
  save();
  return n;
}

export const backupName = (ext) => `mood-${ext === 'csv' ? '' : 'backup-'}${today()}.${ext}`;
