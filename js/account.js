// Konto und Synchronisierung.
//
// Ein Gerät ist entweder ohne Konto (Daten nur lokal) oder mit genau einem Konto angemeldet.
// Beim Anmelden werden die Einträge auf dem Gerät in das Konto übernommen. Beim Abmelden
// werden sie (nach dem Hochladen) vom Gerät gelöscht, damit das nächste Konto sie nicht sieht.
//
// Ablauf einer Synchronisierung: neue Dokumente vom Server holen und einarbeiten
// (neuester Stand pro Tag gewinnt), danach alles hochladen, was in S.dirty steht.

import { KEYS } from './config.js?v=20261221-6';
import { S, saveLocal, clearLocal, markAllDirty, upgradeWho } from './store.js?v=20261221-6';
import { hooks } from './hooks.js?v=20261221-6';
import { $, local } from './util.js?v=20261221-6';
import * as fb from './firebase.js?v=20261221-6';
import { legacyPull } from './legacy.js?v=20261221-6';

export const configured = fb.configured;
export let session = null;
try { session = JSON.parse(local(KEYS.session) || 'null'); } catch (e) { session = null; }

export const sync = { state: session ? 'busy' : '', last: 0 }; // '' | busy | ok | off | auth
let running = false, again = false, timer = null;

function storeSession(s) { session = s; local(KEYS.session, s ? JSON.stringify(s) : null); }
const pending = () => Object.keys(S.dirty).length;

// Gültiges Token holen; bei 401 einmal erneuern und wiederholen
async function withAuth(fn) {
  if (Date.now() > session.exp) storeSession(await fb.refresh(session));
  try { return await fn(session); }
  catch (e) { if (e.status !== 401) throw e; storeSession(await fb.refresh(session)); return fn(session); }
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
    const k = d.id, box = k.startsWith('n-') ? S.notes : S.entries; // Moment oder Tag
    const mine = Math.max(box[k]?.updated || 0, S.deleted[k] || 0);
    if (d.updated <= mine) continue;
    if (d.deleted) { delete box[k]; S.deleted[k] = d.updated; }
    else { try { box[k] = JSON.parse(d.json); delete S.deleted[k]; } catch (e) { continue; } }
    delete S.dirty[k];
    changed = true;
  }
  return changed;
}
function outgoing() {
  return Object.keys(S.dirty).map((k) => {
    if (k === 'settings') return { id: k, json: JSON.stringify(S.settings), updated: S.setTs || 1 };
    if (S.entries[k]) return { id: k, json: JSON.stringify(S.entries[k]), updated: S.entries[k].updated };
    if (S.notes[k]) return { id: k, json: JSON.stringify(S.notes[k]), updated: S.notes[k].updated };
    return { id: k, json: '', updated: S.deleted[k] || 1, deleted: true };
  });
}

// ---------- Synchronisieren ----------
export function schedule(ms = 2000) { if (!session || !configured()) return; clearTimeout(timer); timer = setTimeout(syncNow, ms); }
export async function syncNow() {
  if (!session || !configured()) return;
  if (running) { again = true; return; }
  running = true; sync.state = 'busy'; paint();
  try {
    const docs = await withAuth((s) => fb.pull(s, S.srv));
    const changed = applyRemote(docs);
    saveLocal();
    if (changed) hooks.refresh();
    const items = outgoing();
    if (items.length) {
      await withAuth((s) => fb.push(s, items));
      for (const it of items) { // nur erledigen, was sich währenddessen nicht wieder geändert hat
        const now = it.id === 'settings' ? (S.setTs || 1) : (S.entries[it.id]?.updated || S.notes[it.id]?.updated || S.deleted[it.id] || 1);
        if (now === it.updated) delete S.dirty[it.id];
      }
      saveLocal();
    }
    sync.last = Date.now(); sync.state = 'ok';
  } catch (e) {
    sync.state = e.offline ? 'off' : (e.status === 400 || e.status === 401) && /TOKEN|REFRESH|USER_|CREDENTIAL/.test(e.code || '') ? 'auth' : 'off';
  } finally {
    running = false; paint();
    if (again) { again = false; schedule(500); }
  }
}

// ---------- Anmelden, Abmelden ----------
async function adopt(s) {
  if (S.owner && S.owner !== s.uid) clearLocal(); // Reste eines anderen Kontos
  const before = Object.keys(S.entries).length;
  await legacyPull().catch(() => false);          // Umzug vom alten GitHub-Speicher
  if (!S.owner) { S.owner = s.uid; markAllDirty(); }
  else if (Object.keys(S.entries).length !== before) markAllDirty();
  storeSession(s);
  saveLocal();
  local(KEYS.accountAsked, '1');
  await syncNow();
}
export async function login(email, password) { await adopt(await fb.signIn(email.trim(), password)); }
export async function register(email, password) { await adopt(await fb.signUp(email.trim(), password)); }
export async function resetPassword(email) { await fb.sendReset(email.trim()); }

// Abmelden: vorher hochladen. Mit force auch dann, wenn das nicht klappt.
export async function logout(force = false) {
  if (!force && pending()) { await syncNow(); if (pending()) throw new Error(`${pending()} Änderung(en) sind noch nicht hochgeladen. Prüfe dein Internet oder melde dich trotzdem ab (dann gehen sie verloren).`); }
  clearTimeout(timer);
  storeSession(null); clearLocal(); sync.state = ''; paint();
}
export async function changePassword(current, next) {
  const fresh = await fb.signIn(session.email, current); // Firebase verlangt eine frische Anmeldung
  storeSession(await fb.changePassword(fresh.idToken, next));
}
export async function deleteAccount(password) {
  const fresh = await fb.signIn(session.email, password);
  await fb.wipe(fresh);
  await fb.deleteAccount(fresh.idToken);
  storeSession(null); clearLocal(); sync.state = ''; paint();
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
