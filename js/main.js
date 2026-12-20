// Einstieg: zeichnet die Ansichten, verteilt Klicks und Eingaben, startet die App.

import { DATA_REPO, KEYS, tier } from './config.js?v=20261220-5';
import { S, deleteEntry } from './store.js?v=20261220-5';
import { changed, flush, loadDraft, setStatus, ui } from './draft.js?v=20261220-5';
import { hooks } from './hooks.js?v=20261220-5';
import { lock, showLock, lockNow, pinAsked, digit, backspace, handleLockClick } from './lock.js?v=20261220-5';
import * as sync from './sync.js?v=20261220-5';
import { renderToday } from './views/today.js?v=20261220-5';
import { renderCalendar } from './views/calendar.js?v=20261220-5';
import { renderStats, drawChart } from './views/stats.js?v=20261220-5';
import { renderJournal, renderList } from './views/journal.js?v=20261220-5';
import { closeSettings, handleAddForm, handleBackupFile, handleSettingsClick, handleSyncForm, isOpen, openSettings, reSettings } from './views/settings.js?v=20261220-5';
import { $, addDays, keepScroll, local, today } from './util.js?v=20261220-5';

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
    if (ui.dirty || typing) return;
    loadDraft();
  }
  if (ui.tab === 'tagebuch' && $('#jlist')) { $('#jlist').innerHTML = renderList(); return; }
  keepScroll(render);
}
function goDay(k) { flush(); ui.date = k; ui.tab = 'heute'; loadDraft(); render(); scrollTo(0, 0); }

// Farbe der Statusleiste auf iPhones an den Hintergrund anpassen (Meta-Tag neu einsetzen, sonst übernimmt iOS sie nicht)
function syncBar() {
  try {
    const m = document.createElement('meta');
    m.name = 'theme-color'; m.id = 'tcol'; m.content = getComputedStyle(document.documentElement).backgroundColor || '#fff';
    $('#tcol') ? $('#tcol').replaceWith(m) : document.head.appendChild(m);
  } catch (e) { /* egal */ }
}

Object.assign(hooks, { render, refresh, afterSave: () => sync.schedule(), syncBar });

// ---------- Klicks auf "Heute", Kalender, Statistik, Tagebuch ----------
function toggleIn(arr, v, b) { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); b.classList.toggle('on', i < 0); b.setAttribute('aria-pressed', i < 0); }

function handleAppClick(b) {
  const d = ui.draft, ds = b.dataset, a = ds.act;
  if (ds.tab) { flush(); if (ds.tab === 'heute' && ui.tab !== 'heute') loadDraft(); ui.tab = ds.tab; render(); scrollTo(0, 0); return; }
  if (ds.day) { goDay(ds.day); return; }
  if (ds.range != null) { ui.range = +ds.range; render(); return; }
  if (ds.fm != null) { ui.fm = ds.fm; render(); return; }
  if (ds.mood) {
    const m = +ds.mood;
    if (tier(m) !== tier(d.mood)) d.reasons = []; // Gründe passen nur zur jeweiligen Stufe
    d.mood = m; changed(); keepScroll(render); return;
  }
  if (ds.rsn != null) { toggleIn(d.reasons, ds.rsn, b); changed(); return; }
  if (ds.emo != null) { toggleIn(d.emotions, ds.emo, b); changed(); return; }
  if (ds.prop != null) {
    toggleIn(d.props, ds.prop, b);
    if ((S.settings.who || []).includes(ds.prop)) { // Namensfeld ein- oder ausblenden
      if (!d.props.includes(ds.prop)) delete d.who[ds.prop];
      keepScroll(render);
      if (d.props.includes(ds.prop)) document.querySelector(`input[data-who="${CSS.escape(ds.prop)}"]`)?.focus({ preventScroll: true });
    }
    changed(); return;
  }
  if (ds.energy) { d.energy = d.energy === +ds.energy ? 0 : +ds.energy; changed(); keepScroll(render); return; }
  switch (a) {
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

// ---------- Verbinden-Dialog auf neuen Geräten ----------
const firstStart = { pinAsked: pinAsked() };
function afterJoin() { if (!lock.rec && !firstStart.pinAsked) showLock('set1'); }
function handleJoinClick(b) {
  const a = b.dataset.act;
  if (a === 'jskip') { local(KEYS.joinAsked, '1'); $('#join').hidden = true; afterJoin(); return true; }
  if (a === 'jforgot') { local(KEYS.joinAsked, '1'); $('#join').hidden = true; openSettings('recover'); return true; }
  return false;
}
async function handleJoinForm(form) {
  const pw = $('#jpw').value, msg = $('#jmsg'), btn = form.querySelector('.btn');
  if (!pw) { msg.textContent = 'Bitte dein Passwort eingeben.'; return; }
  btn.disabled = true; msg.className = 'msg busy'; msg.textContent = 'Einen Moment …';
  try { await sync.join(pw, DATA_REPO); local(KEYS.joinAsked, '1'); $('#join').hidden = true; refresh(); afterJoin(); }
  catch (e) { btn.disabled = false; msg.className = 'msg'; msg.textContent = e.message; }
}

// ---------- Ereignisse ----------
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (handleLockClick(b) || handleJoinClick(b) || (isOpen() && handleSettingsClick(b))) return;
  handleAppClick(b);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'syform') handleSyncForm(f);
  else if (f.id === 'jform') handleJoinForm(f);
  else if (f.dataset.add) handleAddForm(f);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.who != null) { ui.draft.who[t.dataset.who] = t.value; changed(); }
  else if (t.id === 'hl') { ui.draft.highlight = t.value; changed(); }
  else if (t.id === 'nt') { ui.draft.note = t.value; changed(); }
  else if (t.id === 'q') { ui.q = t.value; $('#jlist').innerHTML = renderList(); }
});
$('#file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await handleBackupFile(f); e.target.value = ''; });
$('#ov').addEventListener('click', (e) => { if (e.target.id === 'ov') closeSettings(); });
addEventListener('keydown', (e) => {
  if (lock.mode) {
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); digit(e.key); }
    else if (e.key === 'Backspace') backspace();
    return;
  }
  if (e.key === 'Escape' && isOpen()) closeSettings();
});

// App verlassen: speichern und sperren. Zurückkommen: Statusleiste, Datum, Synchronisierung.
let lastDay = today();
addEventListener('pagehide', () => { flush(); lockNow(); });
addEventListener('pageshow', () => setTimeout(syncBar, 30));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { flush(); lockNow(); return; }
  syncBar(); setTimeout(syncBar, 300);
  sync.schedule(300);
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
sync.paint();
if (lock.rec) { showLock('unlock'); if (sync.SY) sync.syncNow(); }
else if (sync.SY) { sync.syncNow(); afterJoin(); }
else if (!local(KEYS.joinAsked) && !Object.keys(S.entries).length) {
  // Neues Gerät ohne Einträge: gibt es schon einen Online-Speicher? Dann Passwort anbieten.
  sync.vaultExists(DATA_REPO).then((exists) => {
    if (exists && !sync.SY) { $('#join').hidden = false; setTimeout(() => $('#jpw').focus(), 100); }
    else afterJoin();
  });
} else afterJoin();
