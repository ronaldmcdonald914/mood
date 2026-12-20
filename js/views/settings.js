// Einstellungen: Listen bearbeiten, Online-Speicher, PIN, Backup.

import { BAD, DATA_REPO, GOOD, KEYS } from '../config.js?v=20261220-5';
import { S, backupName, deleteAll, exportBackup, exportCsv, importBackup, listAt, storage, touchSettings } from '../store.js?v=20261220-5';
import { loadDraft, ui } from '../draft.js?v=20261220-5';
import { hooks } from '../hooks.js?v=20261220-5';
import { lock, showLock, disablePin } from '../lock.js?v=20261220-5';
import * as sync from '../sync.js?v=20261220-5';
import { normCode } from '../crypto.js?v=20261220-5';
import { $, download, esc, local } from '../util.js?v=20261220-5';

// Zustand nur für dieses Blatt
const st = { form: null, code: '', offArm: false, wipeArm: false };

const ICON_CLOSE = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const msgLine = '<p class="msg" id="symsg" role="status"></p>';
const input = (id, ph, extra = '') => `<input class="fld" id="${id}" placeholder="${ph}" aria-label="${ph}" ${extra}>`;
const plain = 'autocapitalize="off" autocorrect="off" spellcheck="false"';
const pwNew = (id, ph) => input(id, ph, 'type="password" autocomplete="new-password"');
const buttons = (main) => `<div class="row"><button class="btn">${main}</button><button class="btn sec" type="button" data-act="sycancel">Abbrechen</button></div>`;

const tagList = (list, path) => list.map((x, i) => `<span class="chip tagx">${esc(x)}<button data-rm="${path}" data-i="${i}" aria-label="${esc(x)} entfernen">×</button></span>`).join('');
const addForm = (path, ph) => `<form class="add" data-add="${path}"><input class="fld" maxlength="40" placeholder="${ph}" aria-label="${ph}"><button class="btn">Hinzufügen</button></form>`;

// ---------- Abschnitt Online-Speicher ----------
function renderSync() {
  const SY = sync.SY, f = st.form;
  if (f === 'code') return renderCode();
  if (SY && f === 'chpw') return `<form id="syform" data-mode="chpw" class="form"><p class="note">Lege ein neues Passwort fest. Auf deinen anderen Geräten bleibst du verbunden.</p>
    ${pwNew('sypw', 'Neues Passwort (mind. 8 Zeichen)')}${pwNew('sypw2', 'Passwort wiederholen')}${buttons('Speichern')}${msgLine}</form>`;
  if (SY && f === 'rec') return `<div class="form"><p class="note">Mit dem Wiederherstellungscode legst du ein neues Passwort fest, falls du deins vergisst. Ein neuer Code macht den alten ungültig.</p>
    <div class="row"><button class="btn" data-act="syrecgo">Neuen Code erstellen</button><button class="btn sec" data-act="sycancel">Abbrechen</button></div>${msgLine}</div>`;
  if (f === 'recover') return `<form id="syform" data-mode="recover" class="form"><p class="note">Gib deinen Wiederherstellungscode ein (steht in deiner E-Mail an dich selbst) und wähle ein neues Passwort.</p>
    ${input('syrepo', 'Repository', `value="${DATA_REPO}" ${plain}`)}${input('sycode', 'XXXX-XXXX-XXXX-XXXX-XXXX', 'autocapitalize="characters" autocorrect="off" spellcheck="false" autocomplete="off"')}
    ${pwNew('sypw', 'Neues Passwort (mind. 8 Zeichen)')}${pwNew('sypw2', 'Passwort wiederholen')}${buttons('Passwort zurücksetzen')}${msgLine}</form>`;
  if (SY && f !== 'renew') return `<p class="note">Verbunden mit ${esc(sync.OWNER)}/${esc(SY.repo)}. Deine Einträge sind dort mit deinem Passwort verschlüsselt und auf jedem Gerät abrufbar.</p><p class="note" id="syst">${esc(sync.statusText())}</p>
    <div class="row"><button class="btn sec" data-act="syncnow">Jetzt synchronisieren</button><button class="btn sec" data-act="sychpw">Passwort ändern</button><button class="btn sec" data-act="syrec">Wiederherstellungscode</button><button class="btn sec" data-act="syrenew">Schlüssel erneuern</button><button class="btn dng" data-act="syoff">${st.offArm ? 'Wirklich trennen?' : 'Dieses Gerät trennen'}</button></div>`;
  if (f === 'setup' || f === 'renew') return `<form id="syform" data-mode="${f}" class="form">
    <p class="note">${f === 'setup' ? 'Einmalig auf deinem ersten Gerät. Du brauchst ein öffentliches Repository für die Daten und einen Zugangsschlüssel dafür.' : 'Neuen Zugangsschlüssel eintragen und mit deinem Passwort bestätigen.'}</p>
    ${input('syrepo', 'Repository, z. B. ' + DATA_REPO, `value="${esc(SY ? SY.repo : DATA_REPO)}" ${plain}`)}
    ${input('sytok', 'Zugangsschlüssel (github_pat_…)', plain + ' autocomplete="off"')}
    ${f === 'setup' ? pwNew('sypw', 'Neues Passwort (mind. 8 Zeichen)') + pwNew('sypw2', 'Passwort wiederholen') : input('sypw', 'Dein Passwort', 'type="password" autocomplete="current-password"')}
    ${buttons(f === 'setup' ? 'Einrichten' : 'Erneuern')}${msgLine}</form>`;
  if (f === 'join') return `<form id="syform" data-mode="join" class="form">
    ${input('syrepo', 'Repository', `value="${DATA_REPO}" ${plain}`)}${input('sypw', 'Dein Passwort', 'type="password" autocomplete="current-password"')}
    ${buttons('Verbinden')}<button class="lk" type="button" data-act="syforgot">Passwort vergessen?</button>${msgLine}</form>`;
  return `<p class="note">Aus. Deine Einträge liegen nur auf diesem Gerät. Mit dem Online-Speicher sind sie verschlüsselt auf GitHub gesichert und auf jedem Gerät mit deinem Passwort abrufbar.</p>
    <div class="row"><button class="btn" data-act="sysetup">Einrichten</button><button class="btn sec" data-act="syjoin">Mit bestehendem Speicher verbinden</button></div>`;
}

function renderCode() {
  return `<div class="form"><p class="note">Dein Wiederherstellungscode. Speichere ihn gut, z. B. per E-Mail an dich selbst. Wer ihn hat, kann dein Passwort zurücksetzen.</p>
  <div class="rcode" id="rcode">${esc(st.code)}</div>
  <input class="fld" id="symail" type="email" inputmode="email" autocomplete="email" placeholder="Deine E-Mail-Adresse" aria-label="Deine E-Mail-Adresse" value="${esc(local(KEYS.mail) || '')}">
  <div class="row"><button class="btn" data-act="symailgo">Per E-Mail an mich senden</button><button class="btn sec" data-act="sycopy">Kopieren</button></div>
  <p class="note" id="symsg"></p>
  <button class="btn sec" data-act="sycodedone">Ich habe den Code gespeichert</button></div>`;
}

// ---------- Ganzes Blatt ----------
function renderSettings() {
  const n = Object.keys(S.entries).length, s = S.settings;
  return `<div class="top"><h1>Einstellungen</h1><button class="ib" data-act="close" aria-label="Schließen">${ICON_CLOSE}</button></div>
  <details open><summary>Eigenschaften des Tages</summary>${s.props.map((c, i) => `<div class="cat" style="margin-top:14px">${esc(c.name)}</div><div class="chips">${tagList(c.items, 'p' + i)}</div>${addForm('p' + i, 'Neu in „' + esc(c.name) + '“')}`).join('')}</details>
  <details><summary>„Mit wem?“ abfragen bei</summary><div class="chips">${s.props.flatMap((c) => c.items).map((x) => { const on = (s.who || []).includes(x); return `<button class="chip${on ? ' on' : ''}" data-whoset="${esc(x)}" aria-pressed="${on}">${esc(x)}</button>`; }).join('')}</div></details>
  <details><summary>Gründe für schlechte Tage (1 bis ${BAD})</summary><div class="chips">${tagList(s.bad, 'bad')}</div>${addForm('bad', 'Neuer Grund')}</details>
  <details><summary>Gründe für gute Tage (${GOOD} bis 10)</summary><div class="chips">${tagList(s.good, 'good')}</div>${addForm('good', 'Neuer Grund')}</details>
  <details><summary>Gefühle</summary><div class="chips">${tagList(s.emotions, 'emotions')}</div>${addForm('emotions', 'Neues Gefühl')}</details>
  <div class="blk"><h2>Online-Speicher</h2>${renderSync()}</div>
  <div class="blk"><h2>PIN-Sperre</h2><p class="note">${lock.rec ? 'Aktiv. Beim Öffnen der App wird nach deiner 4-stelligen PIN gefragt.' : 'Aus. Mit einer PIN fragt die App bei jedem Öffnen danach.'}</p>
  <div class="row">${lock.rec ? '<button class="btn sec" data-act="pinchg">PIN ändern</button><button class="btn sec" data-act="pinoff">PIN ausschalten</button>' : '<button class="btn" data-act="pinset">PIN festlegen</button>'}</div></div>
  <div class="blk"><h2>Daten und Backup</h2>
  <p class="note">${storage.ok ? `${n} Einträge auf diesem Gerät.` : 'Dieser Browser erlaubt gerade kein Speichern. Öffne die Seite in Safari bzw. Chrome und nicht im privaten Modus.'} Lade ab und zu ein Backup herunter, damit nichts verloren geht.</p>
  <div class="row"><button class="btn" data-act="backup">Backup herunterladen</button><button class="btn sec" data-act="restore">Backup laden</button><button class="btn sec" data-act="csv">Als CSV herunterladen</button></div>
  <p class="note" id="bst"></p>
  <div class="row" style="margin-top:14px"><button class="btn dng" data-act="wipe">${st.wipeArm ? 'Wirklich alles löschen?' : 'Alle Einträge löschen'}</button></div></div>`;
}

export const isOpen = () => $('#ov').classList.contains('open');
export function openSettings(form = null) { st.form = form; st.offArm = false; st.wipeArm = false; $('#sheet').innerHTML = renderSettings(); $('#ov').classList.add('open'); }
export function reSettings() {
  const sh = $('#sheet'), top = sh.scrollTop, open = [...sh.querySelectorAll('details')].map((d) => d.open);
  sh.innerHTML = renderSettings();
  sh.querySelectorAll('details').forEach((d, i) => { d.open = open[i]; });
  sh.scrollTop = top;
}
export function closeSettings() { $('#ov').classList.remove('open'); if (ui.tab === 'heute') loadDraft(); hooks.render(); }
function showCode(code) { st.code = code; st.form = 'code'; reSettings(); }
const say = (t) => { const m = $('#symsg'); if (m) m.textContent = t; };

function mailCode() {
  const m = ($('#symail').value || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { say('Bitte eine gültige E-Mail-Adresse eingeben.'); return; }
  local(KEYS.mail, m);
  const body = 'Dein Wiederherstellungscode für die Mood-App:\n\n' + st.code + '\n\nDamit kannst du ein neues Passwort festlegen, falls du deins vergisst (Einstellungen → Online-Speicher → Mit bestehendem Speicher verbinden → Passwort vergessen?). Gib ihn niemandem weiter.';
  const a = document.createElement('a');
  a.href = 'mailto:' + encodeURIComponent(m).replace('%40', '@') + '?subject=' + encodeURIComponent('Mood-App: Wiederherstellungscode') + '&body=' + encodeURIComponent(body);
  document.body.appendChild(a); a.click(); a.remove();
  say('Deine Mail-App öffnet sich. Tippe dort auf Senden.');
}

// ---------- Klicks im Blatt. Gibt true zurück, wenn der Klick hierher gehörte. ----------
export function handleSettingsClick(b) {
  const a = b.dataset.act, ds = b.dataset;
  if (ds.whoset != null) { S.settings.who = S.settings.who || []; const l = S.settings.who, i = l.indexOf(ds.whoset); i < 0 ? l.push(ds.whoset) : l.splice(i, 1); b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0); touchSettings(); return true; }
  if (ds.rm) { listAt(ds.rm).splice(+ds.i, 1); touchSettings(); reSettings(); return true; }
  const forms = { sysetup: 'setup', syjoin: 'join', syrenew: 'renew', sychpw: 'chpw', syrec: 'rec', syforgot: 'recover' };
  if (forms[a]) { st.form = forms[a]; reSettings(); return true; }
  switch (a) {
    case 'close': closeSettings(); return true;
    case 'sycancel': st.form = null; reSettings(); return true;
    case 'syncnow': sync.syncNow(); return true;
    case 'syrecgo': b.disabled = true; sync.newRecoveryCode().then(showCode).catch((err) => { b.disabled = false; say(err.message || 'Das hat nicht geklappt.'); }); return true;
    case 'sycopy': navigator.clipboard.writeText(st.code).then(() => say('Kopiert.'), () => say('Kopieren ging nicht. Schreib dir den Code ab.')); return true;
    case 'symailgo': mailCode(); return true;
    case 'sycodedone': st.code = ''; st.form = null; reSettings(); return true;
    case 'syoff':
      if (!st.offArm) { st.offArm = true; b.textContent = 'Wirklich trennen?'; return true; }
      sync.disconnect(); st.offArm = false; reSettings(); return true;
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

// Formulare des Online-Speichers
export async function handleSyncForm(form) {
  const m = form.dataset.mode, msg = $('#symsg'), btn = form.querySelector('.btn');
  const repo = ($('#syrepo')?.value || sync.SY?.repo || '').trim();
  const token = ($('#sytok')?.value || '').trim(), pw = $('#sypw').value, code = ($('#sycode')?.value || '').trim();
  const needsNewPw = m === 'setup' || m === 'chpw' || m === 'recover';
  const err = !repo ? 'Bitte den Namen des Repositorys eintragen.'
    : (m === 'setup' || m === 'renew') && !token ? 'Bitte den Zugangsschlüssel einfügen.'
    : m === 'recover' && normCode(code).length !== 20 ? 'Der Code hat 20 Zeichen, z. B. ABCD-EFGH-JKLM-NPQR-STUV.'
    : needsNewPw && pw.length < 8 ? 'Das Passwort braucht mindestens 8 Zeichen.'
    : needsNewPw && pw !== $('#sypw2').value ? 'Die Passwörter sind nicht gleich.'
    : !pw ? 'Bitte dein Passwort eingeben.' : '';
  if (err) { msg.textContent = err; return; }
  btn.disabled = true; msg.className = 'msg busy'; msg.textContent = 'Einen Moment …';
  try {
    let newCode = null;
    if (m === 'setup') newCode = await sync.setup(token, pw, repo);
    else if (m === 'renew') await sync.renewToken(token, pw, repo);
    else if (m === 'chpw') newCode = await sync.changePassword(pw);
    else if (m === 'recover') await sync.recover(code, pw, repo);
    else await sync.join(pw, repo);
    st.form = null;
    hooks.refresh();
    if (newCode) showCode(newCode);
    else { reSettings(); if (m === 'chpw' || m === 'recover') { const s = $('#syst'); if (s) s.textContent = 'Neues Passwort gespeichert. ' + sync.statusText(); } }
  } catch (e) {
    btn.disabled = false; msg.className = 'msg'; msg.textContent = e.message || 'Das hat nicht geklappt.';
  }
}
