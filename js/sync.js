// Online-Speicher: verschlüsselte Synchronisierung über ein öffentliches GitHub-Repository.
//
// Im Daten-Repository (Standard: mood-daten) liegen zwei Dateien:
//   vault.json  Tresor  { v:2, pw:{salt,box}, rec:{salt,box}, token:{iv,ct} }
//               pw/rec  = Datenschlüssel, verpackt mit Passwort bzw. Wiederherstellungscode
//               token   = GitHub-Zugangsschlüssel, verschlüsselt mit dem Datenschlüssel
//   data.json   { iv, ct } = verschlüsselt { v:1, entries, deleted, settings, setTs }
// Ältere Tresore (v:1) nutzten das Passwort direkt als Schlüssel; sie werden beim
// nächsten Passwortwechsel auf v:2 umgestellt.
//
// Auf dem Gerät (localStorage KEYS.sync): { repo, token, key } – key = Datenschlüssel.

import { KEYS } from './config.js?v=20261220-5';
import { S, saveLocal } from './store.js?v=20261220-5';
import { hooks } from './hooks.js?v=20261220-5';
import { $, local, stable } from './util.js?v=20261220-5';
import { decrypt, deriveKey, encrypt, importKey, newCode, newDataKey, normCode, rawOf, unwrap, wrap } from './crypto.js?v=20261220-5';
import { OWNER, getJson, putJson, repoInfo } from './github.js?v=20261220-5';

export { OWNER };
export let SY = null;
try { SY = JSON.parse(local(KEYS.sync) || 'null'); } catch (e) { SY = null; }

export const sync = { state: SY ? 'busy' : '', last: 0 }; // state: '' | busy | ok | off | auth
let key = null, running = false, again = false, timer = null;

function store(next) { SY = next; local(KEYS.sync, SY ? JSON.stringify(SY) : null); key = null; }
export function disconnect() { store(null); sync.state = ''; paint(); }
const dataKey = async () => key || (key = await importKey(SY.key));

// ---------- Zusammenführen: neuester Stand pro Tag gewinnt ----------
export function payload() { return { v: 1, entries: S.entries, deleted: S.deleted, settings: S.settings, setTs: S.setTs || 0 }; }
export function merge(R) {
  if (!R) return false;
  let ch = false;
  const re = R.entries || {}, rd = R.deleted || {};
  for (const k in rd) if ((rd[k] || 0) > (S.deleted[k] || 0)) { S.deleted[k] = rd[k]; ch = true; }
  for (const k in re) {
    const r = re[k], l = S.entries[k];
    if ((r.updated || 0) > (S.deleted[k] || 0) && (!l || (r.updated || 0) > (l.updated || 0))) { S.entries[k] = r; ch = true; }
  }
  for (const k in S.deleted) { const l = S.entries[k]; if (l && (l.updated || 0) <= S.deleted[k]) { delete S.entries[k]; ch = true; } }
  if (R.settings && (R.setTs || 0) > (S.setTs || 0)) { S.settings = R.settings; S.setTs = R.setTs; ch = true; }
  return ch;
}

// ---------- Synchronisieren ----------
export function schedule(ms = 2500) { if (!SY) return; clearTimeout(timer); timer = setTimeout(syncNow, ms); }
export async function syncNow() {
  if (!SY) return;
  if (running) { again = true; return; }
  running = true; sync.state = 'busy'; paint();
  try {
    const k = await dataKey();
    for (let attempt = 0; attempt < 3; attempt++) {
      const f = await getJson(SY.repo, 'data.json', SY.token);
      const remote = f ? await decrypt(k, f.data) : null;
      if (merge(remote)) { saveLocal(); hooks.refresh(); }
      const p = payload();
      if (remote && stable(remote) === stable(p)) break; // nichts Neues hochzuladen
      try { await putJson(SY.repo, 'data.json', await encrypt(k, p), f && f.sha, SY.token, 'Einträge aktualisiert'); break; }
      catch (e) { if ((e.status === 409 || e.status === 422) && attempt < 2) continue; throw e; } // jemand war schneller: neu laden
    }
    sync.last = Date.now(); sync.state = 'ok';
  } catch (e) {
    sync.state = e.status === 401 || e.status === 403 ? 'auth' : 'off';
  } finally {
    running = false; paint();
    if (again) { again = false; schedule(500); }
  }
}

// ---------- Anzeige ----------
export function statusText() {
  if (!SY) return '';
  if (sync.state === 'busy') return 'Synchronisiere …';
  if (sync.state === 'ok') return 'Synchronisiert' + (sync.last ? ' um ' + new Date(sync.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '') + '.';
  if (sync.state === 'auth') return 'Der Zugangsschlüssel funktioniert nicht mehr. Erneuere ihn unten.';
  return 'Gerade offline. Deine Einträge sind hier gespeichert und werden hochgeladen, sobald es wieder geht.';
}
export function paint() {
  const d = $('#sdot');
  if (d) {
    d.hidden = !SY;
    d.className = 'sdot ' + ({ ok: 'ok', busy: 'busy', off: 'err', auth: 'err' }[sync.state] || '');
    d.title = sync.state === 'ok' ? 'Synchronisiert' : sync.state === 'busy' ? 'Synchronisiere …' : 'Nicht synchronisiert';
  }
  const t = $('#syst'); if (t) t.textContent = statusText();
}

// ---------- Tresor ----------
async function buildVault(dkRaw, token, pw, rec, code) {
  return { v: 2, pw: await wrap(pw, dkRaw), rec: rec || await wrap(normCode(code), dkRaw), token: await encrypt(await importKey(dkRaw), { t: token }) };
}
async function readVault(repo, token) {
  try { return await getJson(repo, 'vault.json', token); }
  catch (e) { throw new Error('Keine Verbindung. Prüfe dein Internet.'); }
}
// Öffnet den Tresor mit Passwort (oder Code). Ergebnis: { f, dkRaw, t }
async function openVault(secret, repo, byCode) {
  const f = await readVault(repo);
  if (!f) throw new Error('Unter „' + OWNER + '/' + repo + '“ gibt es keinen Online-Speicher.');
  const V = f.data;
  if (V.v === 2) {
    const w = byCode ? V.rec : V.pw;
    if (!w) throw new Error('Für diesen Speicher gibt es keinen Wiederherstellungscode.');
    let dkRaw;
    try { dkRaw = await unwrap(byCode ? normCode(secret) : secret, w); }
    catch (e) { throw new Error(byCode ? 'Der Wiederherstellungscode stimmt nicht.' : 'Falsches Passwort.'); }
    return { f, dkRaw, t: (await decrypt(await importKey(dkRaw), V.token)).t };
  }
  if (byCode) throw new Error('Für diesen Speicher gibt es noch keinen Wiederherstellungscode.');
  const k = await deriveKey(secret, V.salt); // Tresor v1
  let t;
  try { t = (await decrypt(k, V.token)).t; } catch (e) { throw new Error('Falsches Passwort.'); }
  return { f, dkRaw: await rawOf(k), t };
}

// Erstes Gerät: Tresor anlegen. Gibt den Wiederherstellungscode zurück.
export async function setup(token, pw, repo) {
  const r = await repoInfo(repo, token);
  if (r.status === 401) throw new Error('Der Zugangsschlüssel ist ungültig.');
  if (!r.ok) throw new Error('Das Repository „' + repo + '“ wurde nicht gefunden, oder der Schlüssel hat keinen Zugriff darauf.');
  const j = await r.json();
  if (j.private) throw new Error('Das Repository muss öffentlich sein, damit andere Geräte es finden. Deine Daten darin sind verschlüsselt.');
  if (j.permissions && !j.permissions.push) throw new Error('Der Schlüssel darf nicht schreiben. Setze bei „Contents“ „Read and write“.');
  if (await readVault(repo, token)) throw new Error('Hier ist schon ein Online-Speicher eingerichtet. Nutze „Mit bestehendem Speicher verbinden“.');
  const dkRaw = await newDataKey(), code = newCode();
  await putJson(repo, 'vault.json', await buildVault(dkRaw, token, pw, null, code), null, token, 'Online-Speicher angelegt');
  store({ repo, token, key: dkRaw }); await syncNow();
  return code;
}
// Weiteres Gerät: mit Passwort verbinden
export async function join(pw, repo) {
  const { dkRaw, t } = await openVault(pw, repo);
  store({ repo, token: t, key: dkRaw }); await syncNow();
}
// Neuer Zugangsschlüssel (z. B. wenn der alte abgelaufen ist)
export async function renewToken(token, pw, repo) {
  const { f, dkRaw } = await openVault(pw, repo);
  if (!(await repoInfo(repo, token)).ok) throw new Error('Der neue Schlüssel hat keinen Zugriff auf „' + repo + '“.');
  const tokenBox = f.data.v === 2 ? await encrypt(await importKey(dkRaw), { t: token }) : await encrypt(await deriveKey(pw, f.data.salt), { t: token });
  await putJson(repo, 'vault.json', { ...f.data, token: tokenBox }, f.sha, token, 'Zugangsschlüssel erneuert');
  store({ repo, token, key: dkRaw }); await syncNow();
}
// Auf einem verbundenen Gerät: neues Passwort. Gibt einen Code zurück, wenn es noch keinen gab.
export async function changePassword(pw) {
  const f = await getJson(SY.repo, 'vault.json', SY.token);
  if (!f) throw new Error('Online-Speicher nicht gefunden.');
  const keepRec = f.data.v === 2 && f.data.rec, code = keepRec ? null : newCode();
  await putJson(SY.repo, 'vault.json', await buildVault(SY.key, SY.token, pw, keepRec, code), f.sha, SY.token, 'Passwort geändert');
  return code;
}
export async function newRecoveryCode() {
  const f = await getJson(SY.repo, 'vault.json', SY.token);
  if (!f) throw new Error('Online-Speicher nicht gefunden.');
  if (f.data.v !== 2) throw new Error('Lege zuerst einmal ein neues Passwort fest, dann bekommst du einen Code.');
  const code = newCode();
  await putJson(SY.repo, 'vault.json', { ...f.data, rec: await wrap(normCode(code), SY.key) }, f.sha, SY.token, 'Neuer Wiederherstellungscode');
  return code;
}
// Passwort vergessen: mit dem Code ein neues Passwort setzen
export async function recover(code, pw, repo) {
  const { f, dkRaw, t } = await openVault(code, repo, true);
  await putJson(repo, 'vault.json', { ...f.data, pw: await wrap(pw, dkRaw) }, f.sha, t, 'Passwort zurückgesetzt');
  store({ repo, token: t, key: dkRaw }); await syncNow();
}
export async function vaultExists(repo) { try { return !!(await getJson(repo, 'vault.json')); } catch (e) { return false; } }
