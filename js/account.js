// Konto und Synchronisierung.
//
// Ein Gerät ist entweder ohne Konto (Daten nur lokal) oder mit genau einem Konto angemeldet.
// Beim Anmelden werden die Einträge auf dem Gerät in das Konto übernommen. Beim Abmelden
// werden sie (nach dem Hochladen) vom Gerät gelöscht, damit das nächste Konto sie nicht sieht.
//
// Ablauf einer Synchronisierung: neue Dokumente vom Server holen und einarbeiten
// (neuester Stand pro Tag gewinnt), danach alles hochladen, was in S.dirty steht.

import { KEYS } from './config.js?v=20261222-16';
import { S, boxOf, saveLocal, clearLocal, markAllDirty, upgradeWho } from './store.js?v=20261222-16';
import { hooks } from './hooks.js?v=20261222-16';
import { $, local } from './util.js?v=20261222-16';
import * as fb from './firebase.js?v=20261222-16';
import { legacyPull } from './legacy.js?v=20261222-16';

export const configured = fb.configured;
export let session = null;
try { session = JSON.parse(local(KEYS.session) || 'null'); } catch (e) { session = null; }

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
const later = (a, b) => !b || Date.parse(a) > Date.parse(b);
function applyRemote(docs) {
  let changed = false;
  for (const d of docs) {
    if (d.srv && later(d.srv, S.srv)) S.srv = d.srv;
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
    const changed = applyRemote(docs);
    saveLocal();
    if (changed) hooks.refresh();
    const items = outgoing();
    if (items.length) {
      await withAuth((s) => fb.push(s, items));
      if (stale()) return;
      for (const it of items) if (stampOf(it.id) === it.updated) delete S.dirty[it.id]; // nur, was sich währenddessen nicht wieder geändert hat
      saveLocal();
    }
    sync.last = Date.now(); sync.state = 'ok';
  } catch (e) {
    if (stale()) return;
    sync.state = e.offline ? 'off' : (e.status === 400 || e.status === 401) && /TOKEN|REFRESH|USER_|CREDENTIAL/.test(e.code || '') ? 'auth' : 'off';
  }
}

// ---------- Anmelden, Abmelden ----------
async function adopt(s) {
  epoch++;
  if (S.owner && S.owner !== s.uid) clearLocal(); // Reste eines anderen Kontos
  const before = Object.keys(S.entries).length;
  await legacyPull().catch(() => {});             // Umzug vom alten GitHub-Speicher
  if (!S.owner) { S.owner = s.uid; markAllDirty(); }
  else if (Object.keys(S.entries).length !== before) markAllDirty();
  switchSession(s);
  saveLocal();
  local(KEYS.accountAsked, '1');
  await syncNow();
}
export async function login(email, password) { await adopt(await fb.signIn(email.trim(), password)); }
export async function register(email, password) { await adopt(await fb.signUp(email.trim(), password)); }
export async function resetPassword(email) { await fb.sendReset(email.trim()); }

// Abmelden: vorher hochladen. Mit force auch dann, wenn das nicht klappt.
export async function logout(force = false) {
  if (!force) {
    for (let i = 0; i < 2 && pending(); i++) await syncNow(); // zweimal: Der erste lief evtl. schon vor der letzten Änderung
    if (pending()) throw new Error(`${pending()} Änderung(en) sind noch nicht hochgeladen. Prüfe dein Internet oder melde dich trotzdem ab (dann gehen sie verloren).`);
  }
  leave();
}
function leave() { clearTimeout(timer); switchSession(null); clearLocal(); sync.state = ''; paint(); }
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
