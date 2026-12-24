// Einstieg: zeichnet die Ansichten, verteilt Klicks und Eingaben, startet die App.

import { KEYS, tier } from './config.js?v=20261224-3';
import { S, addNote, listAt, touchSettings, deleteEntry, deleteNote, draftOf } from './store.js?v=20261224-3';
import { changed, flush, loadDraft, rebase, setStatus, ui } from './draft.js?v=20261224-3';
import { hooks } from './hooks.js?v=20261224-3';
import { lock, showLock, lockNow, pinAsked, digit, backspace, handleLockClick } from './lock.js?v=20261224-3';
import * as account from './account.js?v=20261224-3';
import { accountOpen, handleAccountClick, handleAccountForm, showAccount } from './views/account.js?v=20261224-3';
import { renderMoments, renderToday, renderWhy, setGrow } from './views/today.js?v=20261224-3';
import { chooseMood, initRuler, mountRuler, rulerBusy } from './views/ruler.js?v=20261224-3';
import { mountPower, powerBusy, tapEnergy } from './views/power.js?v=20261224-3';
import { mountMoments } from './views/momentlist.js?v=20261224-3';
import { mountDiary } from './views/diary.js?v=20261224-3';
import { asksWho, closePeople, handlePeopleChange, handlePeopleClick, handlePeopleForm, handlePeopleInput, peopleOpen, pressEnd, pressing, pressMove, pressStart, tapProp, wasHeld } from './views/people.js?v=20261224-3';
import { closeMoments, editing, handleMomentsClick, handleMomentsForm, keepNew, leaveMoments, momentsOpen, openMoments, refreshDayMoments, renderDayMoments, showToday } from './views/moments.js?v=20261224-3';
import { initSort, mountSort, sorting } from './views/sort.js?v=20261224-3';
import { initSwipeBack, swipeBack, swiping } from './views/swipeback.js?v=20261224-3';
import { closeTime, handleTimeClick, timeOpen } from './views/timewheel.js?v=20261224-3';
import { renderCalendar } from './views/calendar.js?v=20261224-3';
import { renderStats, closeEditing, drawChart, handleStatsClick } from './views/stats.js?v=20261224-3';
import { chosen, closeStreakPicker, handleStreakClick, handleStreakKey, orderStreaks, paintDiaryStreak } from './views/streaks.js?v=20261224-3';
import { closeMonth, handleMonthClick, monthOpen, openMonth, paintMonth } from './views/streakmonth.js?v=20261224-3';
import { renderJournal, renderList, toggleDay } from './views/journal.js?v=20261224-3';
import { handleAddForm, handleCategoryForm, handleBackupFile, handleAccountSettingsForm, handleSettingsClick, isOpen, openSettings, renderSettings, reSettings, settingsBack } from './views/settings.js?v=20261224-3';
import { $, addDays, keepScroll, local, today, toggleIn } from './util.js?v=20261224-3';

const app = $('#app');
const VIEWS = { heute: renderToday, kalender: renderCalendar, statistik: renderStats, tagebuch: renderJournal, einstellungen: renderSettings, momente: renderDayMoments };
let chartObserver = null;
let shown = null; // zuletzt gezeichnete Momente

// ---------- Zeichnen ----------
function render() {
  chartObserver?.disconnect(); chartObserver = null;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === (ui.tab === 'momente' ? 'heute' : ui.tab)));
  const unsent = $('#mtext')?.value ?? local(KEYS.moment); // noch nicht abgeschickter Moment geht nicht verloren, auch nicht nach einem Neustart
  app.innerHTML = VIEWS[ui.tab]();
  if (unsent && $('#mtext')) setGrow($('#mtext'), unsent);
  mountRuler(); mountPower(); mountMoments(true); mountDiary(); shown = null;
  swipeBack(momentsOpen()); mountSort(); paintDiaryStreak(); paintMonth();
  const c = $('#chart');
  if (c) { chartObserver = new ResizeObserver(drawChart); chartObserver.observe(c); }
}
// Kam beim Bearbeiten etwas von einem anderen Gerät dazu, wird neu gezeichnet, sobald es nicht mehr stört
let stale = false;
const later = () => { if (stale) setTimeout(() => { if (stale && ui.tab === 'heute') refresh(); }, 700); };
for (const t of ['focusout', 'pointerup']) document.addEventListener(t, later);
// Neu zeichnen nach Änderungen von außen (z. B. Synchronisierung), ohne beim Tippen zu stören
function refresh() {
  const typing = app.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  if (swiping() || sorting()) return; // zeichnet gleich selbst neu
  paintDiaryStreak();
  if (isOpen()) { if (!typing) reSettings(); return; }
  if (momentsOpen()) { refreshDayMoments(); return; }
  if (ui.tab === 'heute') {
    if (ui.dirty || typing || peopleOpen() || rulerBusy() || powerBusy()) { if (rebase()) { stale = true; paintDiaryStreak(); } paintMoments(); return; }
    stale = false; loadDraft();
  }
  if (ui.tab === 'tagebuch' && $('#jlist')) { $('#jlist').innerHTML = renderList(); return; }
  keepScroll(render);
}
// ---------- Momente (Notizen über den Tag) ----------
// Nur bei echter Änderung neu zeichnen, damit die Synchronisierung beim Tippen nicht stört
const paintMoments = (toEnd) => { const m = $('#moments'), h = renderMoments(ui.date); if (m && h !== shown) { m.innerHTML = shown = h; mountMoments(toEnd); } };
function sendMoment() {
  const box = $('#mtext'), text = box.value.trim();
  if (!text) return;
  addNote(ui.date, text);
  setGrow(box, ''); local(KEYS.moment, null);
  ui.noteArm = null; paintMoments(true);
  box.focus({ preventScroll: true });
}

function goDay(k) { flush(); ui.date = k; ui.tab = 'heute'; loadDraft(); render(); scrollTo(0, 0); }

Object.assign(hooks, { render, refresh, afterSave: () => { paintDiaryStreak(); account.schedule(); } });

// ---------- Bewertung ----------
initRuler((m) => {
  const d = ui.draft;
  if (m === d.mood) return;
  if (tier(m) !== tier(d.mood)) d.reasons = []; // Gründe passen nur zur jeweiligen Stufe
  d.mood = m; changed();
  const w = $('#why'); if (w) w.innerHTML = renderWhy();
});

// ---------- Reihenfolge in den Einstellungen ----------
// (und der Streaks in der Statistik, dort öffnet Halten ohne Ziehen das Monatsfenster)
initSort({
  list: (path) => path === 'streaks' ? chosen() : listAt(path),
  save: (path, l) => { if (path === 'streaks') { orderStreaks(l); return; } listAt(path).splice(0, Infinity, ...l); touchSettings(); },
  redraw: () => { if (isOpen() || ui.tab === 'statistik') keepScroll(render); },
  hold: (item) => openMonth(item.dataset.tick),
});

// ---------- "Über den Tag" nach rechts wegwischen ----------
initSwipeBack({
  ok: () => momentsOpen() && !timeOpen() && !lock.mode && !accountOpen(),
  under: () => { keepNew(); showToday(); },
  back: () => { leaveMoments(); refresh(); },
  restore: () => { ui.tab = 'momente'; mountMoments(false); swipeBack(true); refreshDayMoments(); },
});

// ---------- Klicks auf "Heute", Kalender, Statistik, Tagebuch ----------
function handleAppClick(b, onNames) {
  const d = ui.draft, ds = b.dataset, a = ds.act;
  if (ds.tab === 'heute' && momentsOpen()) { closeMoments(); return; }
  if (handleStreakClick(b) || handleStatsClick(b)) return;
  if (ds.tab) { flush(); closeStreakPicker(); closeEditing(); if (ds.tab === 'heute' && ui.tab !== 'heute') loadDraft(); ui.tab = ds.tab; render(); scrollTo(0, 0); return; }
  if (ds.jopen) { toggleDay(ds.jopen); return; }
  if (ds.day) { goDay(ds.day); return; }
  if (ds.note) { ui.noteArm = ui.noteArm === ds.note ? null : ds.note; paintMoments(); return; }
  if (ds.range != null) { ui.range = +ds.range; render(); return; }
  if (ds.fm != null) { ui.fm = ds.fm; render(); return; }
  if (ds.mood) { chooseMood(+ds.mood); return; }
  if (ds.rsn != null) { toggleIn(d.reasons, ds.rsn, b); changed(); return; }
  if (ds.emo != null) { toggleIn(d.emotions, ds.emo, b); changed(); return; }
  if (ds.prop != null) {
    if (asksWho(ds.prop)) { tapProp(ds.prop, onNames); return; }
    toggleIn(d.props, ds.prop, b); changed(); return;
  }
  if (ds.energy) { tapEnergy(+ds.energy); return; }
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
    case 'moments': flush(); openMoments($('#mtext').value.trim()); break;
  }
}

// ---------- Erster Start: PIN anbieten, Konto anbieten ----------
const askedBefore = pinAsked();
function offerPin() { if (!lock.rec && !askedBefore) showLock('set1'); }
function offerAccount() {
  if (account.configured() && !account.session && !local(KEYS.accountAsked)) showAccount(Object.keys(S.entries).length ? 'register' : 'login', { done: offerPin });
  else offerPin();
}

// ---------- Ereignisse ----------
document.addEventListener('click', (e) => {
  if (handleMonthClick(e) || wasHeld() || handlePeopleClick(e.target) || handleTimeClick(e.target)) return;
  const nd = e.target.closest('[data-ndel]');
  if (nd) { deleteNote(nd.dataset.ndel); ui.noteArm = null; paintMoments(); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (handleLockClick(b) || (accountOpen() && handleAccountClick(b)) || (isOpen() && handleSettingsClick(b)) || (momentsOpen() && handleMomentsClick(b))) return;
  handleAppClick(b, !!e.target.closest('.whos'));
});
// Langes Drücken auf eine Eigenschaft mit "mit wem?" öffnet die Personen (Tastatur: Pfeil nach unten)
document.addEventListener('pointerdown', pressStart);
document.addEventListener('pointermove', pressMove);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, pressEnd);
addEventListener('scroll', pressEnd, { passive: true });
for (const t of ['contextmenu', 'selectstart']) document.addEventListener(t, (e) => { if (pressing()) e.preventDefault(); });
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'mform') sendMoment();
  else if (f.id === 'mdform') handleMomentsForm();
  else if (f.id === 'pform') handlePeopleForm();
  else if (f.id === 'aform') handleAccountForm(f);
  else if (f.id === 'kform') handleAccountSettingsForm(f);
  else if (f.dataset.newcat != null || f.dataset.rename != null) handleCategoryForm(f);
  else if (f.dataset.add) handleAddForm(f);
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.parentElement.classList.contains('grow')) t.parentElement.dataset.v = t.value;
  if (t.id === 'pnew') handlePeopleInput(t);
  else if (t.id === 'nt') { ui.draft.note = t.value; changed(); paintDiaryStreak(); }
  else if (t.id === 'mtext' || (t.id === 'mdtext' && !editing())) local(KEYS.moment, t.value || null);
  else if (t.id === 'q') { ui.q = t.value; ui.jopen = {}; $('#jlist').innerHTML = renderList(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'pnew') handlePeopleChange(e.target); });
$('#file').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) await handleBackupFile(f); e.target.value = ''; });
addEventListener('keydown', (e) => {
  if (lock.mode) {
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); digit(e.key); }
    else if (e.key === 'Backspace') backspace();
    return;
  }
  if (monthOpen()) { if (e.key === 'Escape') closeMonth(); return; }
  if (handleStreakKey(e)) return;
  const p = e.key === 'ArrowDown' && e.target.dataset?.prop;
  if (p && asksWho(p) && !peopleOpen()) { e.preventDefault(); tapProp(p, true); return; }
  if (e.key === 'Escape' && peopleOpen()) { closePeople(); return; }
  if (e.key === 'Escape' && timeOpen()) { closeTime(); return; }
  if (e.key === 'Escape' && momentsOpen()) { closeMoments(); return; }
  if (e.key === 'Escape' && isOpen() && !accountOpen()) settingsBack();
  // Am Computer sendet Enter den Moment (Umschalt+Enter = neue Zeile), am Handy der Senden-Knopf
  if (e.key === 'Enter' && !e.shiftKey && /^md?text$/.test(e.target.id) && matchMedia('(hover: hover)').matches) { e.preventDefault(); e.target.form.requestSubmit(); }
});

// Oben scheint das Fensterlicht durch die Kopfzeile, beim Scrollen wird sie deckend (sonst läuft der Text durch "Mood")
const paintTop = () => document.body.classList.toggle('top', scrollY < 5);
addEventListener('scroll', paintTop, { passive: true });

// App verlassen: speichern und sperren. Zurückkommen: Datum, Synchronisierung.
let lastDay = today();
addEventListener('pagehide', () => { closePeople(); closeMonth(); flush(); lockNow(); account.hurry(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { closePeople(); closeMonth(); flush(); lockNow(); account.hurry(); return; }
  account.schedule(300);
  const t = today();
  if (t !== lastDay) { // über Mitternacht offen gewesen: auf den neuen Tag springen
    if (ui.date === lastDay && !ui.dirty && !draftOf(lastDay)) {
      ui.date = t;
      if (ui.tab === 'heute') { loadDraft(); render(); }
      else if (momentsOpen()) closeMoments(); // zeigt "Heute" am neuen Tag, Angefangenes kommt mit
    }
    lastDay = t;
    if (ui.tab === 'statistik') keepScroll(render); // Streaks: der neue Tag ist noch offen
  }
});

addEventListener('online', () => account.schedule(300));
// Solange die App offen ist: alle 30 Sekunden nachsehen. Um Mitternacht zählen die Streaks ab dem neuen Tag
let counted = today();
setInterval(() => {
  if (document.hidden) return;
  account.check();
  if (counted === today() || sorting() || monthOpen()) return;
  counted = today();
  if (ui.tab === 'statistik') keepScroll(render); else paintDiaryStreak();
}, 30000);

// ---------- Start ----------
loadDraft();
render();
paintTop();
account.paint();
if (lock.rec) showLock('unlock', offerAccount);
else offerAccount();
account.syncNow();
