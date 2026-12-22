// Ansicht "Einstellungen": Übersicht und Unterseiten (Konto, Kategorien und Listen, PIN, Backup).

import { BAD, GOOD, VERSION } from '../config.js?v=20261222-18';
import { S, allPeople, backupName, deleteAll, exportBackup, exportCsv, forgetPerson, importBackup, listAt, storage, touchSettings } from '../store.js?v=20261222-18';
import { loadDraft, ui } from '../draft.js?v=20261222-18';
import { hooks } from '../hooks.js?v=20261222-18';
import { lock, showLock, disablePin } from '../lock.js?v=20261222-18';
import * as account from '../account.js?v=20261222-18';
import { pwField, showAccount } from './account.js?v=20261222-18';
import { ICON_PREV } from './icons.js?v=20261222-18';
import { chips } from './today.js?v=20261222-18';
import { $, download, esc, keepScroll, toggleIn } from '../util.js?v=20261222-18';

// Zustand nur für die Einstellungen
const st = { form: null, logoutArm: false, logoutForce: false, wipeArm: false, deleteArm: false, catArm: false };

const msgLine = '<p class="msg" id="kmsg" role="status"></p>';
const formButtons = (main, cls = 'btn') => `<div class="row"><button class="${cls}">${main}</button><button class="btn sec" type="button" data-act="kcancel">Abbrechen</button></div>`;
const tag = (x, attr) => `<span class="chip tagx">${esc(x)}<button ${attr} aria-label="${esc(x)} entfernen">×</button></span>`;
const tagList = (list, path) => list.map((x, i) => tag(x, `data-rm="${path}" data-i="${i}"`)).join('');
const addForm = (path, ph) => `<form class="add" data-add="${path}"><input class="fld" maxlength="40" placeholder="${ph}" aria-label="${ph}" autocomplete="off"><button class="btn">Hinzufügen</button></form>`;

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
    <div class="row">${account.sync.state === 'key' ? '<button class="btn" data-act="kunlock">Passwort eingeben</button>' : account.sync.state === 'auth' ? '<button class="btn" data-act="krelogin">Neu anmelden</button>' : '<button class="btn sec" data-act="ksync">Jetzt synchronisieren</button>'}
    ${account.hasKey() ? '<button class="btn sec" data-act="kchpw">Passwort ändern</button><button class="btn sec" data-act="kcode">Neuer Ersatzcode</button>' : ''}
    <button class="btn sec" data-act="klogout">${st.logoutForce ? 'Trotzdem abmelden' : st.logoutArm ? 'Wirklich abmelden?' : 'Abmelden'}</button>
    <button class="btn dng" data-act="kdelete">Konto löschen</button></div>${msgLine}
    ${account.hasKey() ? '<p class="note">Online liegen deine Einträge verschlüsselt. Lesen kannst sie nur du, mit deinem Passwort oder deinem Ersatzcode. Hast du den Code verloren, erstelle hier einen neuen. Der alte gilt dann nicht mehr.</p>' : ''}`;
}

// ---------- Seiten ----------
// ui.page: '' = Übersicht, sonst ein Schlüssel aus PAGES oder 'p0', 'p1' … = eine Kategorie der Eigenschaften
const ICON_GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const goRow = (page, label, info = '') => `<button class="srow" data-page="${page}"><span>${esc(label)}</span><em>${esc(info)}</em>${ICON_GO}</button>`;
const group = (title, rows) => `${title ? `<div class="cat">${title}</div>` : ''}<div class="srows">${rows.join('')}</div>`;
const listPage = (path, note, ph) => () => `<p class="note">${note} ${HOLD_HINT}</p><div class="chips" data-sort="${path}">${tagList(listAt(path), path)}</div>${addForm(path, ph)}`;

const HOLD_HINT = 'Halte gedrückt und ziehe, um die Reihenfolge zu ändern.';

const category = () => /^p\d+$/.test(ui.page) ? S.settings.props[+ui.page.slice(1)] : null;
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

const PAGES = {
  konto: ['Konto', renderAccount],
  eigenschaften: ['Eigenschaften', () => `<p class="note">Tippe auf eine Kategorie, um sie umzubenennen oder ihre Eigenschaften zu ändern. ${HOLD_HINT}</p>
    <div class="srows" data-sort="props">${S.settings.props.map((c, i) => goRow('p' + i, c.name, String(c.items.length))).join('')}</div>
    <form class="add" data-newcat><input class="fld" maxlength="40" placeholder="Neue Kategorie" aria-label="Neue Kategorie" autocomplete="off"><button class="btn">Erstellen</button></form><p class="msg" id="cmsg" role="status"></p>`],
  mitwem: ['Mit wem?', () => `<p class="note">Bei diesen Eigenschaften kannst du Personen auswählen.</p>${S.settings.props.filter((c) => c.items.length).map((c) => `<div class="cat">${esc(c.name)}</div><div class="chips">${chips(c.items, S.settings.who || [], 'whoset')}</div>`).join('')}`],
  personen: ['Personen', () => `<p class="note">Entfernte Personen werden nicht mehr vorgeschlagen. Deine bisherigen Tage bleiben, wie sie sind.</p><div class="chips">${allPeople().map((x) => tag(x, `data-forget="${esc(x)}"`)).join('') || '<span class="mut">Noch keine Personen.</span>'}</div>`],
  gefuehle: ['Gefühle', listPage('emotions', 'Diese Gefühle kannst du jeden Tag auswählen.', 'Neues Gefühl')],
  gut: ['Gründe für gute Tage', listPage('good', `Zur Auswahl bei einer Bewertung von ${GOOD} bis 10.`, 'Neuer Grund')],
  schlecht: ['Gründe für schlechte Tage', listPage('bad', `Zur Auswahl bei einer Bewertung von 1 bis ${BAD}.`, 'Neuer Grund')],
  pin: ['PIN-Sperre', () => `<p class="note">${lock.rec ? 'Aktiv. Beim Öffnen der App wird nach deiner 4-stelligen PIN gefragt.' : 'Aus. Mit einer PIN fragt die App bei jedem Öffnen danach.'}</p>
    <div class="row">${lock.rec ? '<button class="btn sec" data-act="pinchg">PIN ändern</button><button class="btn sec" data-act="pinoff">PIN ausschalten</button>' : '<button class="btn" data-act="pinset">PIN festlegen</button>'}</div>`],
  daten: ['Daten und Backup', () => `<p class="note">${storage.ok ? `${count(Object.keys(S.entries).length, 'Eintrag', 'Einträge')} auf diesem Gerät.` : 'Dieser Browser erlaubt gerade kein Speichern. Öffne die Seite in Safari bzw. Chrome und nicht im privaten Modus.'} Lade ab und zu ein Backup herunter, damit nichts verloren geht.</p>
    <div class="row"><button class="btn" data-act="backup">Backup herunterladen</button><button class="btn sec" data-act="restore">Backup laden</button><button class="btn sec" data-act="csv">Als CSV herunterladen</button></div>
    <p class="note" id="bst"></p>
    <div class="blk"><button class="btn dng" data-act="wipe">${st.wipeArm ? 'Wirklich alles löschen?' : 'Alle Einträge löschen'}</button></div>`],
};

const renderCategory = (c) => `<p class="note">${c.items.length ? HOLD_HINT + ' Entfernte Eigenschaften bleiben in deinen bisherigen Tagen stehen.' : 'Noch leer. Unter „Heute“ erscheint die Kategorie, sobald sie eine Eigenschaft hat.'}</p>
  <div class="chips" data-sort="${ui.page}">${tagList(c.items, ui.page)}</div>${addForm(ui.page, 'Neue Eigenschaft')}
  <div class="blk"><h2>Umbenennen</h2><form class="add" data-rename><input class="fld" maxlength="40" value="${esc(c.name)}" aria-label="Kategorie umbenennen" autocomplete="off"><button class="btn sec">Speichern</button></form><p class="msg" id="cmsg" role="status"></p></div>
  <div class="blk"><button class="btn dng" data-act="catdel">${st.catArm ? 'Wirklich löschen?' : 'Kategorie löschen'}</button></div>`;

const renderOverview = () => {
  const s = S.settings;
  return group('', [goRow('konto', 'Konto', account.session?.email || 'Nicht angemeldet')])
    + group('Dein Tag', [goRow('eigenschaften', 'Eigenschaften', count(s.props.length, 'Kategorie', 'Kategorien')), goRow('mitwem', 'Mit wem?'), goRow('personen', 'Personen', String(allPeople().length)),
      goRow('gefuehle', 'Gefühle', String(s.emotions.length)), goRow('gut', 'Gründe für gute Tage', String(s.good.length)), goRow('schlecht', 'Gründe für schlechte Tage', String(s.bad.length))])
    + group('Sicherheit und Daten', [goRow('pin', 'PIN-Sperre', lock.rec ? 'An' : 'Aus'), goRow('daten', 'Daten und Backup')])
    + `<p class="note sver">Version ${VERSION}</p>`;
};

export function renderSettings() {
  // Kategorie gibt es nicht mehr (z. B. auf einem anderen Gerät gelöscht): zurück zur Liste
  if (ui.page && !PAGES[ui.page] && !category()) ui.page = 'eigenschaften';
  const c = category();
  const title = c ? c.name : ui.page ? PAGES[ui.page][0] : 'Einstellungen';
  return `<div class="shead"><button class="ib" data-act="back" aria-label="Zurück">${ICON_PREV}</button><h1>${esc(title)}</h1></div>
    <div class="spage">${c ? renderCategory(c) : ui.page ? PAGES[ui.page][1]() : renderOverview()}</div>`;
}

export const isOpen = () => ui.tab === 'einstellungen';
let from = 'heute'; // Ansicht, aus der die Einstellungen geöffnet wurden
function goPage(page) {
  Object.assign(st, { form: null, logoutArm: false, logoutForce: false, wipeArm: false, deleteArm: false, catArm: false });
  ui.page = page; hooks.render(); scrollTo(0, 0);
}
export function openSettings() { if (!isOpen()) from = ui.tab === 'momente' ? 'heute' : ui.tab; ui.tab = 'einstellungen'; goPage(''); }
export function reSettings() { if (isOpen()) keepScroll(hooks.render); }
// Eine Ebene zurück: Kategorie -> Eigenschaften -> Übersicht -> vorherige Ansicht
export function settingsBack() {
  if (category()) goPage('eigenschaften');
  else if (ui.page) goPage('');
  else { ui.tab = from; if (from === 'heute') loadDraft(); hooks.render(); scrollTo(0, 0); }
}
const catSay = (t) => { $('#cmsg').textContent = t; };
export function handleCategoryForm(form) {
  const name = form.querySelector('input').value.trim(), props = S.settings.props, c = category();
  if (!name) return;
  const isNew = form.dataset.newcat != null;
  if (props.some((x) => (isNew || x !== c) && sameName(x.name, name))) { catSay('Diese Kategorie gibt es schon.'); return; }
  document.activeElement?.blur();
  if (isNew) { props.push({ name, items: [] }); touchSettings(); goPage('p' + (props.length - 1)); return; }
  c.name = name; touchSettings(); reSettings(); catSay('Gespeichert.'); $('#cmsg').className = 'msg busy';
}
const say = (t, busy) => { const m = $('#kmsg'); if (m) { m.textContent = t; m.className = busy ? 'msg busy' : 'msg'; } };

// ---------- Klicks in den Einstellungen. Gibt true zurück, wenn der Klick hierher gehörte. ----------
export function handleSettingsClick(b) {
  const a = b.dataset.act, ds = b.dataset;
  if (ds.page != null) { goPage(ds.page); return true; }
  if (ds.whoset != null) { toggleIn(S.settings.who ||= [], ds.whoset, b); touchSettings(); return true; }
  if (ds.forget != null) { forgetPerson(ds.forget); reSettings(); return true; }
  if (ds.rm) { listAt(ds.rm).splice(+ds.i, 1); touchSettings(); reSettings(); return true; }
  switch (a) {
    case 'back': settingsBack(); return true;
    case 'catdel':
      if (!st.catArm) { st.catArm = true; b.textContent = 'Wirklich löschen?'; return true; }
      S.settings.props.splice(+ui.page.slice(1), 1); touchSettings(); goPage('eigenschaften'); return true;
    case 'kreg': showAccount('register', { done: reSettings }); return true;
    case 'klogin': showAccount('login', { done: reSettings }); return true;
    case 'krelogin': showAccount('login', { email: account.session?.email, done: reSettings }); return true;
    case 'kunlock': showAccount('unlock', { email: account.session.email, done: reSettings }); return true;
    case 'kcode':
      b.disabled = true;
      account.renewCode().then(() => showAccount('code', { done: reSettings })).catch((e) => { b.disabled = false; say(e.message); });
      return true;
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
