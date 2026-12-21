// Einstieg: zeichnet die Ansichten, verteilt Klicks und Eingaben, startet die App.

import { KEYS, tier } from './config.js?v=20261221-5';
import { S, addNote, deleteEntry, deleteNote, knownNames } from './store.js?v=20261221-5';
import { changed, flush, loadDraft, setStatus, ui } from './draft.js?v=20261221-5';
import { hooks } from './hooks.js?v=20261221-5';
import { lock, showLock, lockNow, pinAsked, digit, backspace, handleLockClick } from './lock.js?v=20261221-5';
import * as account from './account.js?v=20261221-5';
import { accountOpen, handleAccountClick, handleAccountForm, showAccount } from './views/account.js?v=20261221-5';
import { renderMoments, renderToday, whoName } from './views/today.js?v=20261221-5';
import { renderCalendar } from './views/calendar.js?v=20261221-5';
import { renderStats, drawChart } from './views/stats.js?v=20261221-5';
import { renderJournal, renderList } from './views/journal.js?v=20261221-5';
import { closeSettings, handleAddForm, handleBackupFile, handleAccountSettingsForm, handleSettingsClick, isOpen, openSettings, reSettings } from './views/settings.js?v=20261221-5';
import { $, addDays, keepScroll, local, splitNames, today } from './util.js?v=20261221-5';

const app = $('#app');
const VIEWS = { heute: renderToday, kalender: renderCalendar, statistik: renderStats, tagebuch: renderJournal };
let chartObserver = null;

// ---------- Zeichnen ----------
function render() {
  chartObserver?.disconnect(); chartObserver = null;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === ui.tab));
  app.innerHTML = VIEWS[ui.tab]();
  const c = $('#chart');
  if (c) { chartObserver = new ResizeObserver(drawChart); chartObserver.observe(c); }
}
// Neu zeichnen nach Änderungen von außen (z. B. Synchronisierung), ohne beim Tippen zu stören
function refresh() {
  if (isOpen()) { reSettings(); return; }
  if (ui.tab === 'heute') {
    const typing = app.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
    if (ui.dirty || typing) { if ($('#moments')) $('#moments').innerHTML = renderMoments(ui.date); return; }
    loadDraft();
  }
  if (ui.tab === 'tagebuch' && $('#jlist')) { $('#jlist').innerHTML = renderList(); return; }
  keepScroll(render);
}
// ---------- Momente (Notizen über den Tag) ----------
const paintMoments = () => { const m = $('#moments'); if (m) m.innerHTML = renderMoments(ui.date); };
function sendMoment() {
  const box = $('#mtext'), text = box.value.trim();
  if (!text) return;
  addNote(ui.date, text);
  box.value = ''; box.style.height = '';
  ui.noteArm = null; paintMoments();
  box.focus({ preventScroll: true });
}

// ---------- Mit wem? ----------
// Gespeichert wird wie bisher ein Text pro Eigenschaft: 'Lena, Max'
function setPerson(prop, name, on) {
  const who = ui.draft.who, l = splitNames(who[prop] || '').filter((x) => x !== name);
  if (on) l.push(name);
  if (l.length) who[prop] = l.join(', '); else delete who[prop];
  changed();
}
// Getippte Namen übernehmen; schon bekannte Namen werden ausgewählt statt doppelt angelegt
function takeNames(input) {
  if (!input?.isConnected) return;
  const prop = input.dataset.whonew, names = splitNames(input.value);
  input.value = '';
  for (const raw of names) {
    const same = (x) => x.toLowerCase() === raw.toLowerCase();
    const known = knownNames(prop, ui.draft), name = known.includes(raw) ? raw : known.find(same) || raw;
    setPerson(prop, name, true);
    const b = [...input.closest('.names').querySelectorAll('.pers')].find((x) => x.dataset.pers === name);
    if (b) { b.classList.add('on'); b.setAttribute('aria-pressed', true); }
    else input.form.insertAdjacentHTML('beforebegin', whoName(prop, name, true));
  }
}
const takeAllNames = (except) => document.querySelectorAll('[data-whonew]').forEach((i) => { if (i !== except && i.value) takeNames(i); });

function goDay(k) { flush(); ui.date = k; ui.tab = 'heute'; loadDraft(); render(); scrollTo(0, 0); }

// Farbe der Statusleiste auf iPhones an den Hintergrund anpassen (Meta-Tag neu einsetzen, sonst übernimmt iOS sie nicht)
function syncBar() {
  try {
    const m = document.createElement('meta');
    m.name = 'theme-color'; m.id = 'tcol'; m.content = getComputedStyle(document.documentElement).backgroundColor || '#fff';
    $('#tcol') ? $('#tcol').replaceWith(m) : document.head.appendChild(m);
  } catch (e) { /* egal */ }
}

Object.assign(hooks, { render, refresh, afterSave: () => account.schedule(), syncBar });

// ---------- Klicks auf "Heute", Kalender, Statistik, Tagebuch ----------
function toggleIn(arr, v, b) { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0); }

function handleAppClick(b) {
  const d = ui.draft, ds = b.dataset, a = ds.act;
  if (ds.tab) { flush(); if (ds.tab === 'heute' && ui.tab !== 'heute') loadDraft(); ui.tab = ds.tab; render(); scrollTo(0, 0); return; }
  if (ds.day) { goDay(ds.day); return; }
  if (ds.note) { ui.noteArm = ui.noteArm === ds.note ? null : ds.note; paintMoments(); return; }
  if (ds.range != null) { ui.range = +ds.range; render(); return; }
  if (ds.fm != null) { ui.fm = ds.fm; render(); return; }
  if (ds.mood) {
    const m = +ds.mood;
    if (tier(m) !== tier(d.mood)) d.reasons = []; // Gründe passen nur zur jeweiligen Stufe
    d.mood = m; changed(); keepScroll(render); return;
  }
  if (ds.rsn != null) { toggleIn(d.reasons, ds.rsn, b); changed(); return; }
  if (ds.emo != null) { toggleIn(d.emotions, ds.emo, b); changed(); return; }
  if (ds.pers != null) {
    const on = !b.classList.contains('on');
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    setPerson(ds.for, ds.pers, on); return;
  }
  if (ds.prop != null) {
    toggleIn(d.props, ds.prop, b);
    if ((S.settings.who || []).includes(ds.prop)) { // Namensauswahl ein- oder ausblenden
      if (!d.props.includes(ds.prop)) delete d.who[ds.prop];
      keepScroll(render);
      // Tastatur nur öffnen, wenn es noch keine Namen zum Antippen gibt
      if (d.props.includes(ds.prop) && !knownNames(ds.prop, d).length) document.querySelector(`[data-whonew="${CSS.escape(ds.prop)}"]`)?.focus({ preventScroll: true });
    }
    changed(); return;
  }
  if (ds.energy) { d.energy = d.energy === +ds.energy ? 0 : +ds.energy; changed(); keepScroll(render); return; }
  switch (a) {
    case 'whoall': ui.whoAll = true; keepScroll(render); break;
    case 'prev': goDay(addDays(ui.date, -1)); break;
    case 'next': if (ui.date < today()) goDay(addDays(ui.date, 1)); break;
    case 'sl-': case 'sl+':
      d.sleep = d.sleep == null ? 7.5 : Math.min(16, Math.max(0, d.sleep + (a === 'sl+' ? 0.5 : -0.5)));
      changed(); keepScroll(render); break;
    case 'del':
      if (!ui.delArm) { ui.delArm = true; b.textContent = 'Wirklich löschen?'; return; }
      deleteEntry(ui.date); loadDraft(); setStatus('Gelöscht'); render(); break;
    case 'cprev': case 'cnext': {
      let [y, m] = ui.cal; m += a === 'cnext' ? 1 : -1;
      if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; }
      ui.cal = [y, m]; render(); break;
    }
    case 'yprev': case 'ynext': ui.cal = [ui.cal[0] + (a === 'ynext' ? 1 : -1), ui.cal[1]]; keepScroll(render); break;
    case 'settings': flush(); openSettings(); break;
  }
}

// ---------- Erster Start: PIN anbieten, Konto anbieten ----------
const firstStart = { pinAsked: pinAsked() };
function offerPin() { if (!lock.rec && !firstStart.pinAsked) showLock('set1'); }
function offerAccount() {
  if (account.configured() && !account.session && !local(KEYS.accountAsked)) showAccount(Object.keys(S.entries).length ? 'register' : 'login', { done: offerPin });
  else offerPin();
}

// ---------- Ereignisse ----------
document.addEventListener('click', (e) => {
  takeAllNames(e.target); // angefangenen Namen nicht verlieren
  const nd = e.target.closest('[data-ndel]');
  if (nd) { deleteNote(nd.dataset.ndel); ui.noteArm = null; paintMoments(); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (handleLockClick(b) || (accountOpen() && handleAccountClick(b)) || (isOpen() && handleSettingsClick(b))) return;
  handleAppClick(b);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'mform') sendMoment();
  else if (f.dataset.whoform != null) { const i = f.querySelector('input'); i.value.trim() ? takeNames(i) : i.blur(); }
  else if (f.id === 'aform') handleAccountForm(f);
  else if (f.id === 'kform') handleAccountSettingsForm(f);
  else if (f.dataset.add) handleAddForm(f);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.whonew != null) { if (t.value.includes(',')) takeNames(t); }
  else if (t.id === 'hl') { ui.draft.highlight = t.value; changed(); }
  else if (t.id === 'nt') { ui.draft.note = t.value; changed(); }
  else if (t.id === 'mtext') { t.style.height = ''; t.style.height = Math.min(t.scrollHeight, 160) + 'px'; }
  else if (t.id === 'q') { ui.q = t.value; $('#jlist').innerHTML = renderList(); }
});
// Feld verlassen: Namen übernehmen, aber erst nach dem Klick, damit nichts unter dem Finger verrutscht
document.addEventListener('change', (e) => { if (e.target.dataset.whonew != null) setTimeout(() => { if (document.activeElement !== e.target) takeNames(e.target); }, 200); });
$('#file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await handleBackupFile(f); e.target.value = ''; });
$('#ov').addEventListener('click', (e) => { if (e.target.id === 'ov') closeSettings(); });
addEventListener('keydown', (e) => {
  if (lock.mode) {
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); digit(e.key); }
    else if (e.key === 'Backspace') backspace();
    return;
  }
  if (e.key === 'Escape' && isOpen()) closeSettings();
  // Am Computer sendet Enter den Moment (Umschalt+Enter = neue Zeile), am Handy der Senden-Knopf
  if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'mtext' && matchMedia('(hover: hover)').matches) { e.preventDefault(); sendMoment(); }
});

// App verlassen: speichern und sperren. Zurückkommen: Statusleiste, Datum, Synchronisierung.
let lastDay = today();
addEventListener('pagehide', () => { takeAllNames(); flush(); lockNow(); });
addEventListener('pageshow', () => setTimeout(syncBar, 30));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { takeAllNames(); flush(); lockNow(); return; }
  syncBar(); setTimeout(syncBar, 300);
  account.schedule(300);
  const t = today();
  if (t !== lastDay) { // über Mitternacht offen gewesen: auf den neuen Tag springen
    if (ui.date === lastDay && !ui.dirty) { ui.date = t; if (ui.tab === 'heute') { loadDraft(); render(); } }
    lastDay = t;
  }
});
try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(syncBar, 50)); } catch (e) { /* alte Browser */ }

// ---------- Start ----------
syncBar();
loadDraft();
render();
account.paint();
if (lock.rec) showLock('unlock', offerAccount);
else offerAccount();
account.syncNow();
