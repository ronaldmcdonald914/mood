// Einstellungen: Konto, Listen bearbeiten, PIN, Backup.

import { BAD, GOOD } from '../config.js?v=20261221-16';
import { S, allPeople, backupName, deleteAll, exportBackup, exportCsv, forgetPerson, importBackup, listAt, storage, touchSettings } from '../store.js?v=20261221-16';
import { loadDraft, ui } from '../draft.js?v=20261221-16';
import { hooks } from '../hooks.js?v=20261221-16';
import { lock, showLock, disablePin } from '../lock.js?v=20261221-16';
import * as account from '../account.js?v=20261221-16';
import { showAccount } from './account.js?v=20261221-16';
import { $, download, esc } from '../util.js?v=20261221-16';

// Zustand nur für dieses Blatt
const st = { form: null, logoutArm: false, logoutForce: false, wipeArm: false, deleteArm: false };

const ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const msgLine = '<p class="msg" id="kmsg" role="status"></p>';
const pwField = (id, ph, ac) => `<input class="fld" id="${id}" type="password" autocomplete="${ac}" placeholder="${ph}" aria-label="${ph}">`;
const formButtons = (main, cls = 'btn') => `<div class="row"><button class="${cls}">${main}</button><button class="btn sec" type="button" data-act="kcancel">Abbrechen</button></div>`;
const tagList = (list, path) => list.map((x, i) => `<span class="chip tagx">${esc(x)}<button data-rm="${path}" data-i="${i}" aria-label="${esc(x)} entfernen">×</button></span>`).join('');
const addForm = (path, ph) => `<form class="add" data-add="${path}"><input class="fld" maxlength="40" placeholder="${ph}" aria-label="${ph}"><button class="btn">Hinzufügen</button></form>`;

// ---------- Abschnitt Konto ----------
function renderAccount() {
  const s = account.session;
  if (!account.configured()) return '<p class="note">Konten sind noch nicht eingerichtet. Deine Einträge liegen nur auf diesem Gerät.</p>';
  if (!s) return `<p class="note">Nicht angemeldet. Deine Einträge liegen nur auf diesem Gerät. Mit einem Konto sind sie sicher gespeichert und auf allen Geräten da.</p>
    <div class="row"><button class="btn" data-act="kreg">Konto erstellen</button><button class="btn sec" data-act="klogin">Anmelden</button></div>`;
  if (st.form === 'chpw') return `<form id="kform" data-mode="chpw" class="form"><p class="note">Auf anderen Geräten musst du dich danach neu anmelden.</p>
    ${pwField('kpw', 'Aktuelles Passwort', 'current-password')}${pwField('kpw1', 'Neues Passwort (mind. 8 Zeichen)', 'new-password')}${pwField('kpw2', 'Neues Passwort wiederholen', 'new-password')}
    ${formButtons('Speichern')}${msgLine}</form>`;
  if (st.form === 'delete') return `<form id="kform" data-mode="delete" class="form"><p class="note">Dein Konto und alle Einträge darin werden endgültig gelöscht, auch von diesem Gerät. Lade vorher ein Backup herunter, wenn du sie behalten willst.</p>
    ${pwField('kpw', 'Passwort zur Bestätigung', 'current-password')}
    ${formButtons(st.deleteArm ? 'Wirklich endgültig löschen?' : 'Konto löschen', 'btn dng')}${msgLine}</form>`;
  return `<p class="note">Angemeldet als <b>${esc(s.email)}</b>.</p><p class="note" id="syst">${esc(account.statusText())}</p>
    <div class="row">${account.sync.state === 'auth' ? '<button class="btn" data-act="krelogin">Neu anmelden</button>' : '<button class="btn sec" data-act="ksync">Jetzt synchronisieren</button>'}
    <button class="btn sec" data-act="kchpw">Passwort ändern</button>
    <button class="btn sec" data-act="klogout">${st.logoutForce ? 'Trotzdem abmelden' : st.logoutArm ? 'Wirklich abmelden?' : 'Abmelden'}</button>
    <button class="btn dng" data-act="kdelete">Konto löschen</button></div>${msgLine}`;
}

// ---------- Ganzes Blatt ----------
function renderSettings() {
  const n = Object.keys(S.entries).length, s = S.settings;
  return `<div class="top"><h1>Einstellungen</h1><button class="ib" data-act="close" aria-label="Schließen">${ICON_CLOSE}</button></div>
  <div class="blk" style="border-top:0"><h2>Konto</h2>${renderAccount()}</div>
  <details><summary>Eigenschaften des Tages</summary>${s.props.map((c, i) => `<div class="cat" style="margin-top:14px">${esc(c.name)}</div><div class="chips">${tagList(c.items, 'p' + i)}</div>${addForm('p' + i, 'Neu in „' + esc(c.name) + '“')}`).join('')}</details>
  <details><summary>„Mit wem?“ abfragen bei</summary><div class="chips">${s.props.flatMap((c) => c.items).map((x) => { const on = (s.who || []).includes(x); return `<button class="chip${on ? ' on' : ''}" data-whoset="${esc(x)}" aria-pressed="${on}">${esc(x)}</button>`; }).join('')}</div></details>
  <details><summary>Personen</summary><p class="note">Entfernte Personen werden nicht mehr vorgeschlagen. Deine bisherigen Tage bleiben, wie sie sind.</p><div class="chips">${allPeople().map((x) => `<span class="chip tagx">${esc(x)}<button data-forget="${esc(x)}" aria-label="${esc(x)} entfernen">×</button></span>`).join('') || '<span class="mut">Noch keine Personen.</span>'}</div></details>
  <details><summary>Gründe für schlechte Tage (1 bis ${BAD})</summary><div class="chips">${tagList(s.bad, 'bad')}</div>${addForm('bad', 'Neuer Grund')}</details>
  <details><summary>Gründe für gute Tage (${GOOD} bis 10)</summary><div class="chips">${tagList(s.good, 'good')}</div>${addForm('good', 'Neuer Grund')}</details>
  <details><summary>Gefühle</summary><div class="chips">${tagList(s.emotions, 'emotions')}</div>${addForm('emotions', 'Neues Gefühl')}</details>
  <div class="blk"><h2>PIN-Sperre</h2><p class="note">${lock.rec ? 'Aktiv. Beim Öffnen der App wird nach deiner 4-stelligen PIN gefragt.' : 'Aus. Mit einer PIN fragt die App bei jedem Öffnen danach.'}</p>
  <div class="row">${lock.rec ? '<button class="btn sec" data-act="pinchg">PIN ändern</button><button class="btn sec" data-act="pinoff">PIN ausschalten</button>' : '<button class="btn" data-act="pinset">PIN festlegen</button>'}</div></div>
  <div class="blk"><h2>Daten und Backup</h2>
  <p class="note">${storage.ok ? `${n} Einträge auf diesem Gerät.` : 'Dieser Browser erlaubt gerade kein Speichern. Öffne die Seite in Safari bzw. Chrome und nicht im privaten Modus.'} Lade ab und zu ein Backup herunter, damit nichts verloren geht.</p>
  <div class="row"><button class="btn" data-act="backup">Backup herunterladen</button><button class="btn sec" data-act="restore">Backup laden</button><button class="btn sec" data-act="csv">Als CSV herunterladen</button></div>
  <p class="note" id="bst"></p>
  <div class="row" style="margin-top:14px"><button class="btn dng" data-act="wipe">${st.wipeArm ? 'Wirklich alles löschen?' : 'Alle Einträge löschen'}</button></div></div>
  <p class="note">Version ${new URL(import.meta.url).searchParams.get('v') || '–'}</p>`;
}

export const isOpen = () => $('#ov').classList.contains('open');
export function openSettings() { Object.assign(st, { form: null, logoutArm: false, logoutForce: false, wipeArm: false, deleteArm: false }); $('#sheet').innerHTML = renderSettings(); $('#ov').classList.add('open'); }
export function reSettings() {
  const sh = $('#sheet'), top = sh.scrollTop, open = [...sh.querySelectorAll('details')].map((d) => d.open);
  sh.innerHTML = renderSettings();
  sh.querySelectorAll('details').forEach((d, i) => { d.open = open[i]; });
  sh.scrollTop = top;
}
export function closeSettings() { $('#ov').classList.remove('open'); if (ui.tab === 'heute') loadDraft(); hooks.render(); }
const say = (t, busy) => { const m = $('#kmsg'); if (m) { m.textContent = t; m.className = busy ? 'msg busy' : 'msg'; } };

// ---------- Klicks im Blatt. Gibt true zurück, wenn der Klick hierher gehörte. ----------
export function handleSettingsClick(b) {
  const a = b.dataset.act, ds = b.dataset;
  if (ds.whoset != null) { S.settings.who = S.settings.who || []; const l = S.settings.who, i = l.indexOf(ds.whoset); i < 0 ? l.push(ds.whoset) : l.splice(i, 1); b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0); touchSettings(); return true; }
  if (ds.forget != null) { forgetPerson(ds.forget); reSettings(); return true; }
  if (ds.rm) { listAt(ds.rm).splice(+ds.i, 1); touchSettings(); reSettings(); return true; }
  switch (a) {
    case 'close': closeSettings(); return true;
    case 'kreg': showAccount('register', { done: reSettings }); return true;
    case 'klogin': showAccount('login', { done: reSettings }); return true;
    case 'krelogin': showAccount('login', { email: account.session?.email, done: reSettings }); return true;
    case 'ksync': account.syncNow(); return true;
    case 'kchpw': st.form = 'chpw'; reSettings(); return true;
    case 'kdelete': st.form = 'delete'; st.deleteArm = false; reSettings(); return true;
    case 'kcancel': st.form = null; reSettings(); return true;
    case 'klogout':
      if (!st.logoutArm) { st.logoutArm = true; b.textContent = 'Wirklich abmelden?'; return true; }
      b.disabled = true;
      account.logout(st.logoutForce).then(() => { st.logoutArm = st.logoutForce = false; reSettings(); hooks.refresh(); })
        .catch((e) => { st.logoutForce = true; reSettings(); say(e.message); });
      return true;
    case 'pinset': showLock('set1', () => reSettings()); return true;
    case 'pinchg': showLock('verify', () => showLock('set1', () => reSettings())); return true;
    case 'pinoff': showLock('verify', () => { disablePin(); reSettings(); }); return true;
    case 'backup': download(backupName('json'), exportBackup(), 'application/json'); $('#bst').textContent = 'Backup wird heruntergeladen.'; return true;
    case 'csv': download(backupName('csv'), exportCsv(), 'text/csv'); $('#bst').textContent = 'CSV wird heruntergeladen.'; return true;
    case 'restore': $('#file').click(); return true;
    case 'wipe':
      if (!st.wipeArm) { st.wipeArm = true; b.textContent = 'Wirklich alles löschen?'; return true; }
      deleteAll(); st.wipeArm = false; reSettings(); $('#bst').textContent = 'Alle Einträge gelöscht.'; return true;
  }
  return false;
}

export async function handleBackupFile(file) {
  try { const n = importBackup(await file.text()); reSettings(); $('#bst').textContent = n + ' Einträge aus dem Backup geladen.'; }
  catch (err) { $('#bst').textContent = 'Diese Datei ist kein gültiges Backup.'; }
}

// Neue Option in einer Liste
export function handleAddForm(form) {
  const p = form.dataset.add, v = form.querySelector('input').value.trim();
  if (!p || !v) return;
  const l = listAt(p);
  if (!l.includes(v)) { l.push(v); touchSettings(); }
  reSettings();
  $(`form[data-add="${p}"] input`)?.focus();
}

// Formulare im Konto-Abschnitt (Passwort ändern, Konto löschen)
export async function handleAccountSettingsForm(form) {
  const m = form.dataset.mode, btn = form.querySelector('.btn');
  const pw = $('#kpw').value;
  if (!pw) { say('Bitte dein Passwort eingeben.'); return; }
  if (m === 'chpw') {
    const p1 = $('#kpw1').value;
    if (p1.length < 8) { say('Das neue Passwort braucht mindestens 8 Zeichen.'); return; }
    if (p1 !== $('#kpw2').value) { say('Die neuen Passwörter sind nicht gleich.'); return; }
  }
  if (m === 'delete' && !st.deleteArm) { st.deleteArm = true; btn.textContent = 'Wirklich endgültig löschen?'; return; }
  btn.disabled = true; say('Einen Moment …', true);
  try {
    if (m === 'chpw') { await account.changePassword(pw, $('#kpw1').value); st.form = null; reSettings(); say('Neues Passwort gespeichert.', true); }
    else { await account.deleteAccount(pw); st.form = null; reSettings(); hooks.refresh(); }
  } catch (e) {
    btn.disabled = false; say(e.message || 'Das hat nicht geklappt.');
  }
}
