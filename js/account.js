// Konto und Synchronisierung.
//
// Ein Gerät ist entweder ohne Konto (Daten nur lokal) oder mit genau einem Konto angemeldet.
// Beim Anmelden werden die Einträge auf dem Gerät in das Konto übernommen. Beim Abmelden
// werden sie (nach dem Hochladen) vom Gerät gelöscht, damit das nächste Konto sie nicht sieht.
//
// Ablauf einer Synchronisierung: neue Dokumente vom Server holen und einarbeiten
// (neuester Stand pro Tag gewinnt), danach alles hochladen, was in S.dirty steht.
//
// Online liegt alles verschlüsselt (vault.js). Unverschlüsselte Dokumente von früher werden beim
// Abholen verschlüsselt neu hochgeladen und dann gelöscht. Ohne Datenschlüssel wird nicht synchronisiert.

import { KEYS } from './config.js?v=20261222-18';
import { S, boxOf, saveLocal, clearLocal, markAllDirty, upgradeWho } from './store.js?v=20261222-18';
import { hooks } from './hooks.js?v=20261222-18';
import { $, local } from './util.js?v=20261222-18';
import * as fb from './firebase.js?v=20261222-18';
import * as vault from './vault.js?v=20261222-18';
import { legacyPull } from './legacy.js?v=20261222-18';

export const configured = fb.configured;
export let session = null;
try { session = JSON.parse(local(KEYS.session) || 'null'); } catch (e) { session = null; }

// Datenschlüssel auf diesem Gerät: { uid, kid, raw }
let key = null;
try { key = JSON.parse(local(KEYS.key) || 'null'); } catch (e) { key = null; }
if (key?.uid !== session?.uid) key = null;
let opened = null; // derselbe Schlüssel, fertig zum Benutzen
function storeKey(k) { key = k; opened = null; local(KEYS.key, k ? JSON.stringify(k) : null); }
export const hasKey = () => !!key;
// Neuer Ersatzcode, den der Nutzer noch nicht bestätigt hat
export let code = session && key ? local(KEYS.code) : null;
function storeCode(c) { code = c; local(KEYS.code, c); }
export const codeSaved = () => storeCode(null);

export const sync = { state: !session ? '' : key ? 'busy' : 'key', last: 0 }; // '' | busy | ok | off | auth | key (Passwort nötig, um zu ver- und entschlüsseln)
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
  if (mine && JSON.parse(mine.json).kid !== key.kid) throw Object.assign(new Error('Neuer Datenschlüssel'), { needKey: true }); // auf einem anderen Gerät neu angefangen
  opened ||= await vault.openKey(key);
  const k = opened, rest = docs.filter((d) => d.id !== vault.KEY_ID), plain = rest.filter((d) => !vault.isSealed(d.id));
  const sealed = await Promise.all(rest.filter((d) => vault.isSealed(d.id)).map((d) => vault.unseal(k, d)));
  return { plain, all: [...plain, ...sealed.filter(Boolean)] };
}
function applyRemote(docs) {
  let changed = false;
  for (const d of docs) {
    if (d.id === 'settings') {
      if (d.updated > (S.setTs || 0)) { try { S.settings = upgradeWho(JSON.parse(d.json)); S.setTs = d.updated; delete S.dirty.settings; changed = true; } catch (e) { /* kaputtes Dokument */ } }
      continue;
    }
    const k = d.id, box = boxOf(k); // Tag, Moment oder Person
    const mine = Math.max(box[k]?.updated || 0, S.deleted[k] || 0);
    if (d.updated <= mine) continue;
    if (d.deleted) { delete box[k]; S.deleted[k] = d.updated; }
    else { try { box[k] = JSON.parse(d.json); delete S.deleted[k]; } catch (e) { continue; } }
    delete S.dirty[k];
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
    return { id: k, json: x ? JSON.stringify(x) : '', updated: stampOf(k), deleted: !x };
  });
}

// ---------- Synchronisieren ----------
export function schedule(ms = 2000) { if (!session || !configured()) return; clearTimeout(timer); timer = setTimeout(syncNow, ms); }
export async function syncNow() {
  if (!session || !configured()) return;
  if (!key) { sync.state = 'key'; paint(); return; }
  if (running) again = true;
  else running = pass().finally(() => { running = null; paint(); if (again) { again = false; schedule(500); } });
  await running;
}
// Ein Durchgang. Wird währenddessen ab- oder umgemeldet, bricht er ab, ohne etwas zu ändern.
async function pass() {
  const mine = epoch, stale = () => mine !== epoch && (again = true);
  sync.state = 'busy'; paint();
  try {
    const docs = await withAuth((s) => fb.pull(s, S.srv));
    if (stale()) return;
    const { plain, all } = await decode(docs);
    if (stale()) return;
    const changed = applyRemote(all), srv = newest(docs, S.srv);
    // Unverschlüsseltes von früher: neu hochladen, dann löschen. Kaputte Dokumente bleiben liegen.
    const old = plain.filter(({ id }) => id === 'settings' ? S.setTs : boxOf(id)[id] || S.deleted[id]);
    for (const d of old) S.dirty[d.id] = true;
    if (!old.length) S.srv = srv; // sonst erst nach dem Löschen, damit ein abgebrochener Durchgang sie wieder findet
    saveLocal();
    if (changed) hooks.refresh();
    const items = outgoing();
    if (items.length) {
      const k = opened, sealed = await Promise.all(items.map((it) => vault.seal(k, it)));
      if (stale()) return;
      await withAuth((s) => fb.push(s, sealed));
      if (stale()) return;
      for (const it of items) if (stampOf(it.id) === it.updated) delete S.dirty[it.id]; // nur, was sich währenddessen nicht wieder geändert hat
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
    sync.state = e.needKey ? 'key' : e.offline ? 'off' : (e.status === 400 || e.status === 401) && /TOKEN|REFRESH|USER_|CREDENTIAL/.test(e.code || '') ? 'auth' : 'off';
  }
}

// ---------- Datenschlüssel ----------
let waiting = null; // angemeldet, aber das Passwort passt nicht zum Datenschlüssel: { s, password, box }
const readBox = async (s) => { const d = await fb.get(s, vault.KEY_ID); return d && { ...JSON.parse(d.json), was: d.time }; };
const writeBox = (s, { was, ...box }) => fb.push(s, [{ id: vault.KEY_ID, json: JSON.stringify(box), was }]);

// Neuer Datenschlüssel samt Ersatzcode für ein Konto, das noch keinen hat
async function createKey(s, password) {
  const k = vault.newKey(), c = vault.newCode();
  await writeBox(s, { v: 1, kid: k.kid, pw: [await vault.wrapPassword(k, password)], code: await vault.wrapCode(k, c), was: null });
  return { k, c };
}
// Datenschlüssel nach dem Anmelden holen: { k, c? } oder null, wenn der Ersatzcode nötig ist
async function fetchKey(s, password) {
  let box = await readBox(s);
  if (!box) {
    try { return await createKey(s, password); }
    catch (e) { box = await readBox(s); if (!box) throw e; } // ein anderes Gerät war gleichzeitig schneller
  }
  let k = await vault.unwrapPassword(box, password);
  if (!k && key?.uid === s.uid && key.kid === box.kid) { // Passwort per E-Mail zurückgesetzt, aber dieses Gerät hat den Schlüssel noch
    k = key;
    await writeBox(s, { ...box, pw: [await vault.wrapPassword(k, password)] });
  }
  if (k) return { k };
  waiting = { s, password, box };
  return null;
}
async function enter(s, password) {
  waiting = null;
  const got = await fetchKey(s, password);
  if (got) await adopt(s, got);
  return !!got;
}
export const cancelCode = () => { waiting = null; };
// Ersatzcode oder altes Passwort: öffnet den Datenschlüssel und verpackt ihn mit dem neuen Passwort
export async function enterCode(text) {
  const { s, password, box } = waiting;
  const k = await vault.unwrapCode(box, text) || await vault.unwrapPassword(box, text);
  if (!k) throw new Error('Der Ersatzcode stimmt nicht.');
  await writeBox(s, { ...box, pw: [await vault.wrapPassword(k, password)] });
  waiting = null;
  await adopt(s, { k });
}
// Ohne Ersatzcode: Unlesbares online löschen und mit dem weitermachen, was auf diesem Gerät ist
export async function startOver() {
  const { s, password } = waiting;
  await fb.wipe(s);
  const got = await createKey(s, password);
  waiting = null;
  await adopt(s, got);
}
export async function renewCode() {
  const c = vault.newCode(), k = key;
  await withAuth(async (s) => {
    const box = await readBox(s);
    if (box?.kid !== k?.kid) throw new Error('Bitte melde dich neu an.');
    await writeBox(s, { ...box, code: await vault.wrapCode(k, c) });
  });
  storeCode(c);
}

// ---------- Anmelden, Abmelden ----------
async function adopt(s, { k, c }) {
  epoch++;
  if (S.owner && S.owner !== s.uid) clearLocal(); // Reste eines anderen Kontos
  const before = Object.keys(S.entries).length;
  await legacyPull().catch(() => {});             // Umzug vom alten GitHub-Speicher
  if (!S.owner) { S.owner = s.uid; markAllDirty(); }
  else if (Object.keys(S.entries).length !== before) markAllDirty();
  if (key?.kid !== k.kid) markAllDirty(); // neuer Schlüssel: alles (nochmal) verschlüsselt hochladen
  S.srv = null;                           // und einmal alles abholen, auch Unverschlüsseltes von früher
  switchSession(s);
  storeKey({ uid: s.uid, kid: k.kid, raw: k.raw });
  storeCode(c || null);
  saveLocal();
  local(KEYS.accountAsked, '1');
  await syncNow();
}
// Ergebnis false: Passwort stimmt, aber zum Entschlüsseln fehlt der Ersatzcode (weiter mit enterCode oder startOver)
export async function login(email, password) { return enter(await fb.signIn(email.trim(), password), password); }
export async function register(email, password) { return enter(await fb.signUp(email.trim(), password), password); }
export async function resetPassword(email) { await fb.sendReset(email.trim()); }

// Abmelden: vorher hochladen. Mit force auch dann, wenn das nicht klappt.
export async function logout(force = false) {
  if (!force) {
    for (let i = 0; i < 2 && pending(); i++) await syncNow(); // zweimal: Der erste lief evtl. schon vor der letzten Änderung
    if (pending() && !key) throw new Error(`${pending()} Änderung(en) sind noch nicht hochgeladen. Gib zuerst dein Passwort ein oder melde dich trotzdem ab (dann gehen sie verloren).`);
    if (pending()) throw new Error(`${pending()} Änderung(en) sind noch nicht hochgeladen. Prüfe dein Internet oder melde dich trotzdem ab (dann gehen sie verloren).`);
  }
  leave();
}
function leave() { clearTimeout(timer); switchSession(null); storeKey(null); storeCode(null); clearLocal(); sync.state = ''; paint(); }
export async function changePassword(current, next) {
  const fresh = await fb.signIn(session.email, current); // Firebase verlangt eine frische Anmeldung
  const box = await readBox(fresh), k = key;
  if (!k || box?.kid !== k.kid) throw new Error('Bitte melde dich zuerst neu an.');
  // Erst beide Passwörter gelten lassen, dann wechseln: So passt der Schlüssel auch, wenn mittendrin das Internet ausfällt
  const pw = await vault.wrapPassword(k, next);
  await writeBox(fresh, { ...box, pw: [pw, ...box.pw] });
  const s = await fb.changePassword(fresh.idToken, next);
  switchSession(s);
  try { await writeBox(s, { ...await readBox(s), pw: [pw] }); } catch (e) { /* das alte Päckchen verschwindet beim nächsten Wechsel */ }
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
  if (sync.state === 'key') return 'Synchronisierung angehalten. Gib einmal dein Passwort ein, damit deine Einträge verschlüsselt werden können.';
  return 'Gerade offline. Deine Einträge sind hier gespeichert und werden hochgeladen, sobald es wieder geht.';
}
export function paint() {
  const d = $('#sdot');
  if (d) {
    d.hidden = !session;
    d.className = 'sdot ' + ({ ok: 'ok', busy: 'busy', off: 'err', auth: 'err', key: 'err' }[sync.state] || '');
    d.title = sync.state === 'ok' ? 'Synchronisiert' : sync.state === 'busy' ? 'Synchronisiere …' : 'Nicht synchronisiert';
  }
  const t = $('#syst'); if (t) t.textContent = statusText();
}
