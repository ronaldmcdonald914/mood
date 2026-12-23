// Konto und Synchronisierung.
//
// Ein Gerät ist entweder ohne Konto (Daten nur lokal) oder mit genau einem Konto angemeldet.
// Beim Anmelden werden die Einträge auf dem Gerät in das Konto übernommen. Beim Abmelden
// werden sie (nach dem Hochladen) vom Gerät gelöscht, damit das nächste Konto sie nicht sieht.
//
// Ablauf einer Synchronisierung: neue Dokumente vom Server holen und einarbeiten
// (neuester Stand gewinnt; wurde ein Tag auf zwei Geräten geändert, wird er zusammengeführt, siehe merge.js),
// danach alles hochladen, was in S.dirty steht.
//
// Online liegt alles verschlüsselt (vault.js). Unverschlüsselte Dokumente von früher werden beim
// Abholen verschlüsselt neu hochgeladen und dann gelöscht.

import { KEYS } from './config.js?v=20261223-4';
import { mergeEntry, mergeSettings } from './merge.js?v=20261223-4';
import { S, boxOf, clearLocal, draftDate, full, isDraft, markAllDirty, packDraft, sameEntry, saveAll, saveLocal, settleDrafts, takeSettings, unpackDraft, upgradeWho } from './store.js?v=20261223-4';
import { hooks } from './hooks.js?v=20261223-4';
import { $, copy, local, stable } from './util.js?v=20261223-4';
import * as fb from './firebase.js?v=20261223-4';
import * as vault from './vault.js?v=20261223-4';
import { legacyPull } from './legacy.js?v=20261223-4';

export const configured = fb.configured;
export let session = null;
try { session = JSON.parse(local(KEYS.session) || 'null'); } catch (e) { session = null; }

// Datenschlüssel auf diesem Gerät: { uid, kid, raw, v }. v: 2 = liegt sicher auch online (siehe ensureKey)
let key = null;
try { key = JSON.parse(local(KEYS.key) || 'null'); } catch (e) { key = null; }
if (key?.uid !== session?.uid) key = null;
let opened = null; // derselbe Schlüssel, fertig zum Benutzen
function storeKey(k) { key = k; opened = null; local(KEYS.key, k ? JSON.stringify(k) : null); }
local(KEYS.code, null); // Rest einer früheren Version

export const sync = { state: session ? 'busy' : '', last: 0 }; // '' | busy | ok | off | auth
let running = null, again = false, timer = null; // running = laufende Synchronisierung (Promise)
let epoch = 0; // zählt bei jedem An- und Abmelden hoch: Was davor losging, darf danach nichts mehr ändern

function storeSession(s) { session = s; local(KEYS.session, s ? JSON.stringify(s) : null); }
function switchSession(s) { epoch++; storeSession(s); }
const pending = () => Object.keys(S.dirty).length;

// Gültiges Token holen; bei 401 einmal erneuern und wiederholen
async function withAuth(fn) {
  const mine = epoch;
  const check = () => { if (mine !== epoch) throw new Error('Inzwischen ab- oder umgemeldet.'); };
  const renew = async () => { const s = await fb.refresh(session); check(); storeSession(s); };
  if (Date.now() > session.exp) await renew();
  try { return await fn(session); }
  catch (e) { if (e.status !== 401) throw e; check(); await renew(); return fn(session); }
}

// ---------- Einarbeiten ----------
const newest = (docs, srv) => docs.reduce((a, d) => (d.srv && (!a || Date.parse(d.srv) > Date.parse(a)) ? d.srv : a), srv);
// Entschlüsselt die abgeholten Dokumente. plain = noch unverschlüsselte von früher
async function decode(docs) {
  const mine = docs.find((d) => d.id === vault.KEY_ID);
  if (mine && JSON.parse(mine.json).kid !== key.kid) throw Object.assign(new Error('Neuer Datenschlüssel'), { rekey: true }); // auf einem anderen Gerät neu angefangen
  opened ||= await vault.openKey(key);
  const k = opened, rest = docs.filter((d) => d.id !== vault.KEY_ID), plain = rest.filter((d) => !vault.isSealed(d.id));
  const sealed = await Promise.all(rest.filter((d) => vault.isSealed(d.id)).map((d) => vault.unseal(k, d)));
  return { plain, all: [...plain, ...sealed.filter(Boolean)] };
}
const read = (d) => { const x = JSON.parse(d.json); return isDraft(d.id) ? unpackDraft(d.id, x) : x; };
const clean = (k) => { delete S.dirty[k]; delete S.base[k]; delete S.sent[k]; };
// Hier und auf einem anderen Gerät geändert: zusammenführen statt überschreiben. Gibt false zurück, wenn das nicht geht
// (kein gemeinsamer Stand bekannt, auf einer Seite gelöscht). Dann gewinnt wie sonst der neueste Stand.
function joinRemote(d) {
  const k = d.id, open = isDraft(k);
  if (!open && S.base[k] === undefined) return false;
  let x = null;
  try { x = d.deleted ? null : read(d); } catch (e) { return false; }
  if (d.updated === S.sent[k]) { S.base[k] = x; delete S.sent[k]; return true; } // unser eigener Stand, nur die Antwort kam nie an
  if (k === 'settings') {
    const m = mergeSettings(S.base[k], S.settings, upgradeWho(x), S.setTs >= d.updated);
    S.base[k] = copy(x);
    const mineToo = stable(m) !== stable(x);
    takeSettings(m, mineToo ? Math.max(Date.now(), S.setTs, d.updated + 1) : d.updated);
    if (!mineToo) clean(k);
    return true;
  }
  const box = boxOf(k), mine = box[k], date = open ? draftDate(k) : k;
  if (mine && x) {
    const m = mergeEntry(full(date, S.base[k]), full(date, mine), full(date, x), mine.updated >= d.updated);
    if (sameEntry(m, x)) { box[k] = x; clean(k); return true; }
    box[k] = { ...m, updated: Math.max(Date.now(), mine.updated || 0, d.updated + 1) };
    S.base[k] = x;
    return true;
  }
  if (!open || (!mine && !x)) return false;
  // Entwurf, auf einer Seite schon erledigt (meist: Tag bewertet). Was auf der anderen dazukam, bleibt und wandert
  // danach mit settleDrafts() in den Eintrag. base bleibt dafür stehen.
  if (mine) mine.updated = Math.max(mine.updated, d.updated + 1);
  else if (!sameEntry(x, S.base[k])) { box[k] = x; delete S.deleted[k]; }
  return true;
}
function applyRemote(docs) {
  let changed = false;
  for (const d of docs) {
    if (S.dirty[d.id] && joinRemote(d)) { changed = true; continue; }
    if (d.id === 'settings') {
      if (d.updated > (S.setTs || 0)) { try { takeSettings(upgradeWho(JSON.parse(d.json)), d.updated); clean('settings'); changed = true; } catch (e) { /* kaputtes Dokument */ } }
      continue;
    }
    const k = d.id, box = boxOf(k); // Tag, Entwurf, Moment oder Person
    const mine = Math.max(box[k]?.updated || 0, S.deleted[k] || 0);
    if (d.updated <= mine) continue;
    if (d.deleted) { delete box[k]; S.deleted[k] = d.updated; }
    else { try { box[k] = read(d); delete S.deleted[k]; } catch (e) { continue; } }
    clean(k);
    changed = true;
  }
  return changed;
}
// Zeitstempel eines Schlüssels; sehr alte Einträge haben keinen und zählen als 1
const stampOf = (k) => (k === 'settings' ? S.setTs : boxOf(k)[k]?.updated || S.deleted[k]) || 1;
function outgoing() {
  return Object.keys(S.dirty).map((k) => {
    if (k === 'settings') return { id: k, json: JSON.stringify(S.settings), updated: stampOf(k) };
    const x = boxOf(k)[k];
    return { id: k, json: x ? JSON.stringify(isDraft(k) ? packDraft(x) : x) : '', updated: stampOf(k), deleted: !x };
  });
}

// ---------- Synchronisieren ----------
export function schedule(ms = 2000) { if (!session || !configured()) return; clearTimeout(timer); timer = setTimeout(syncNow, ms); }
// Regelmäßig, solange die App offen ist: Neues von anderen Geräten holen und nach einer Funkpause nachholen
export function check() { if (sync.state !== 'auth' && !running) syncNow(true); }
// App wird verlassen: nicht erst 2 Sekunden warten, dann ist sie vielleicht schon angehalten
export function hurry() { if (pending() && session) { clearTimeout(timer); syncNow(); } }
// quiet: regelmäßige Nachfrage, ohne dass der Punkt oben jedes Mal blinkt
export async function syncNow(quiet = false) {
  if (!session || !configured()) return;
  if (running) again = true;
  else running = pass(quiet === true).finally(() => { running = null; paint(); if (again) { again = false; schedule(500); } });
  await running;
}
// Ein Durchgang. Wird währenddessen ab- oder umgemeldet, bricht er ab, ohne etwas zu ändern.
async function pass(quiet) {
  const mine = epoch, stale = () => mine !== epoch && (again = true);
  if (!quiet || pending()) { sync.state = 'busy'; paint(); }
  try {
    if (key?.v !== 2) { const k = await withAuth(ensureKey); if (stale()) return; useKey(k); }
    const docs = await withAuth((s) => fb.pull(s, S.srv));
    if (stale()) return;
    const { plain, all } = await decode(docs);
    if (stale()) return;
    const got = applyRemote(all), changed = settleDrafts() || got, srv = newest(docs, S.srv);
    // Unverschlüsseltes von früher: neu hochladen, dann löschen. Kaputte Dokumente bleiben liegen.
    const old = plain.filter(({ id }) => id === 'settings' ? S.setTs : boxOf(id)[id] || S.deleted[id]);
    for (const d of old) S.dirty[d.id] = true;
    if (!old.length) S.srv = srv; // sonst erst nach dem Löschen, damit ein abgebrochener Durchgang sie wieder findet
    saveAll();
    if (changed) hooks.refresh();
    const items = outgoing();
    if (items.length) {
      const k = opened, sealed = await Promise.all(items.map((it) => vault.seal(k, it)));
      if (stale()) return;
      for (const it of items) S.sent[it.id] = it.updated;
      saveLocal();
      await withAuth((s) => fb.push(s, sealed));
      if (stale()) return;
      for (const it of items) {
        if (stampOf(it.id) === it.updated) clean(it.id); // nur, was sich währenddessen nicht wieder geändert hat
        else { delete S.sent[it.id]; if (S.base[it.id] !== undefined) S.base[it.id] = it.deleted ? null : read(it); }
      }
      saveLocal();
    }
    if (old.length) {
      await withAuth((s) => fb.remove(s, old));
      if (stale()) return;
      S.srv = srv; saveLocal();
    }
    sync.last = Date.now(); sync.state = 'ok';
  } catch (e) {
    if (stale()) return;
    if (e.rekey) { storeKey({ ...key, v: 0 }); again = true; return; } // neuen Schlüssel holen und nochmal
    sync.state = e.needKey ? 'auth' : e.offline ? 'off' : (e.status === 400 || e.status === 401) && /TOKEN|REFRESH|USER_|CREDENTIAL/.test(e.code || '') ? 'auth' : 'off';
  }
}

// ---------- Datenschlüssel ----------
let waiting = null; // nur bei Konten mit altem Schlüssel (v: 1): angemeldet, aber das Passwort passt nicht dazu: { s, box }
const readBox = async (s) => { const d = await fb.get(s, vault.KEY_ID); return d && { ...JSON.parse(d.json), was: d.time }; };
// Legt den Schlüssel ins Konto. was = Stand, der ersetzt wird (null = es gibt noch keinen)
async function writeKey(s, k, was) {
  await fb.push(s, [{ id: vault.KEY_ID, json: JSON.stringify({ v: 2, kid: k.kid, raw: k.raw }), was }]);
  return k;
}
async function createKey(s) {
  try { return await writeKey(s, vault.newKey(), null); }
  catch (e) { const box = await readBox(s); if (box?.v === 2) return box; throw e; } // ein anderes Gerät war gleichzeitig schneller
}
// Schlüssel des Kontos holen oder anlegen. password wird nur für alte Schlüssel gebraucht
async function ensureKey(s, password) {
  const box = await readBox(s);
  if (!box) return createKey(s);
  if (box.v === 2) return box;
  const k = key?.uid === s.uid && key.kid === box.kid ? key : password && await vault.unwrapPassword(box, password);
  if (!k) throw Object.assign(new Error('Bitte melde dich neu an.'), { needKey: true, box });
  return writeKey(s, k, box.was);
}
// Schlüssel auf diesem Gerät übernehmen
function useKey(k) {
  if (key?.kid !== k.kid) markAllDirty(); // neuer Schlüssel: alles (nochmal) verschlüsselt hochladen
  S.srv = null;                           // und einmal alles abholen, auch Unverschlüsseltes von früher
  storeKey({ uid: S.owner, kid: k.kid, raw: k.raw, v: 2 });
  saveLocal();
}
async function enter(s, password) {
  waiting = null;
  let k;
  try { k = await ensureKey(s, password); }
  catch (e) { if (!e.needKey) throw e; waiting = { s, box: e.box }; return false; }
  await adopt(s, k);
  return true;
}
export const cancelWaiting = () => { waiting = null; };
// Altes Passwort: öffnet den alten Schlüssel, danach ist es nie wieder nötig
export async function enterOldPassword(old) {
  const { s, box } = waiting;
  const k = await vault.unwrapPassword(box, old);
  if (!k) throw new Error('Das alte Passwort stimmt nicht.');
  await writeKey(s, k, box.was);
  waiting = null;
  await adopt(s, k);
}
// Ohne altes Passwort: Unlesbares online löschen und mit dem weitermachen, was auf diesem Gerät ist
export async function startOver() {
  const { s } = waiting;
  await fb.wipe(s);
  const k = await createKey(s);
  waiting = null;
  await adopt(s, k);
}

// ---------- Anmelden, Abmelden ----------
async function adopt(s, k) {
  epoch++;
  if (S.owner && S.owner !== s.uid) clearLocal(); // Reste eines anderen Kontos
  const before = Object.keys(S.entries).length;
  await legacyPull().catch(() => {});             // Umzug vom alten GitHub-Speicher
  if (!S.owner) { S.owner = s.uid; markAllDirty(); }
  else if (Object.keys(S.entries).length !== before) markAllDirty();
  switchSession(s);
  useKey(k);
  saveLocal();
  local(KEYS.accountAsked, '1');
  await syncNow();
}
// Ergebnis false: Passwort stimmt, aber zum Entschlüsseln fehlt das alte (weiter mit enterOldPassword oder startOver)
export async function login(email, password) { return enter(await fb.signIn(email.trim(), password), password); }
export async function register(email, password) { return enter(await fb.signUp(email.trim(), password), password); }
export async function resetPassword(email) { await fb.sendReset(email.trim()); }

// Abmelden: vorher hochladen. Mit force auch dann, wenn das nicht klappt.
export async function logout(force = false) {
  if (!force) {
    for (let i = 0; i < 2 && pending(); i++) await syncNow(); // zweimal: Der erste lief evtl. schon vor der letzten Änderung
    if (pending()) throw new Error(`${pending()} Änderung(en) sind noch nicht hochgeladen. Prüfe dein Internet oder melde dich trotzdem ab (dann gehen sie verloren).`);
  }
  leave();
}
function leave() { clearTimeout(timer); switchSession(null); storeKey(null); clearLocal(); sync.state = ''; paint(); }
export async function changePassword(current, next) {
  const fresh = await fb.signIn(session.email, current); // Firebase verlangt eine frische Anmeldung
  switchSession(await fb.changePassword(fresh.idToken, next));
}
export async function deleteAccount(password) {
  const fresh = await fb.signIn(session.email, password);
  await fb.wipe(fresh);
  await fb.deleteAccount(fresh.idToken);
  leave();
}

// ---------- Anzeige ----------
export function statusText() {
  if (!session) return '';
  if (sync.state === 'busy') return 'Synchronisiere …';
  if (sync.state === 'ok') return 'Synchronisiert' + (sync.last ? ' um ' + new Date(sync.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '') + '.';
  if (sync.state === 'auth') return 'Bitte melde dich neu an (z. B. nach einem Passwortwechsel).';
  return 'Gerade offline. Deine Einträge sind hier gespeichert und werden hochgeladen, sobald es wieder geht.';
}
export function paint() {
  const d = $('#sdot');
  if (d) {
    d.hidden = !session;
    d.className = 'sdot ' + ({ ok: 'ok', busy: 'busy', off: 'err', auth: 'err' }[sync.state] || '');
    d.title = sync.state === 'ok' ? 'Synchronisiert' : sync.state === 'busy' ? 'Synchronisiere …' : 'Nicht synchronisiert';
  }
  const t = $('#syst'); if (t) t.textContent = statusText();
}
