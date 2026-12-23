// Streaks ganz oben in der Statistik: wie viele Tage in Folge eine Eigenschaft eingetragen ist.
// Gezählt wird bis heute. Fehlt heute noch, bleibt die Zahl von gestern stehen und der Kreis sieht "offen" aus.
//
// Kreis antippen: für heute eintragen oder zurücknehmen. Halten: Monatsfenster (views/streakmonth.js).
// Halten und ziehen: Reihenfolge ändern (views/sort.js).

import { S, setProp, tracked, touchSettings } from '../store.js?v=20261223-2';
import { ui } from '../draft.js?v=20261223-2';
import { hooks } from '../hooks.js?v=20261223-2';
import { chips } from './today.js?v=20261223-2';
import { openMonth } from './streakmonth.js?v=20261223-2';
import { $, addDays, esc, keepScroll, toggleIn, today } from '../util.js?v=20261223-2';

let picking = false; // Auswahl der Eigenschaften offen?

// Tage in Folge bis heute (oder bis gestern, wenn heute noch fehlt). on = Set mit Tagen
function run(on) {
  const t = today(), done = on.has(t);
  let n = 0, d = done ? t : addDays(t, -1);
  while (on.has(d)) { n++; d = addDays(d, -1); }
  return { n, done };
}
const streakOf = (prop) => { const r = run(tracked((e) => (e.props || []).includes(prop))); return { ...r, prop, state: r.done ? 'done' : r.n ? 'open' : 'none' }; };

// Gewählte Eigenschaften in eigener Reihenfolge. In den Einstellungen entfernte werden nicht gezeigt, aber gemerkt
const known = () => new Set(S.settings.props.flatMap((c) => c.items));
export const chosen = () => { const k = known(); return (S.settings.streaks || []).filter((x) => k.has(x)); };
export function orderStreaks(list) { S.settings.streaks = [...list, ...(S.settings.streaks || []).filter((x) => !list.includes(x))]; touchSettings(); }

const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.6 3.6 6.500 6.600 6.500 12.600A6.500 6.500 0 0 1 12 21.500a6.500 6.500 0 0 1-6.500-6.900c0-2.600 1.300-4.300 2.600-5.700.3 1.500 1 2.400 2 2.700C9.600 8 10.200 4.600 12 2z"/></svg>';
const days = (n) => n === 1 ? 'Tag' : 'Tage';
const SAY = { done: 'heute geschafft', open: 'heute noch offen', none: 'noch nicht begonnen' };
const circle = (s) => `<button class="ci ${s.state}" data-tick="${esc(s.prop)}" aria-pressed="${s.done}" aria-label="${esc(s.prop)}: ${s.n} ${days(s.n)}, ${SAY[s.state]}"><i>${FLAME}<b class="${s.n > 99 ? 'big' : ''}">${s.n}</b></i><span>${esc(s.prop)}</span></button>`;

const picker = () => `<div class="spick"><p class="note">Welche Eigenschaften sollen als Streak zählen?</p>${S.settings.props.filter((c) => c.items.length).map((c) => `<div class="cat">${esc(c.name)}</div><div class="chips">${chips(c.items, S.settings.streaks || [], 'streak')}</div>`).join('')}</div>`;

export function renderStreaks() {
  const list = chosen();
  const body = picking ? picker()
    : !list.length ? '<div class="snone"><p class="note">Zähle, wie viele Tage in Folge du etwas machst.</p><button class="btn" data-act="streaks">Eigenschaften auswählen</button></div>'
    : `<div class="circs" data-sort="streaks" data-hold>${list.map((x) => circle(streakOf(x))).join('')}</div>`;
  return `<section class="streaks"><div class="sh"><h2>Streaks</h2>${picking || list.length ? `<button class="lk" data-act="streaks">${picking ? 'Fertig' : 'Auswählen'}</button>` : ''}</div>${body}</section>`;
}

// Kleine Flamme oben in der Kopfzeile, auf allen Seiten außer den Einstellungen: Tage in Folge mit Tagebucheintrag
export function paintDiaryStreak() {
  const el = $('#dstreak'), { n, done } = ui.tab !== 'einstellungen' ? run(tracked((e) => (e.note || '').trim())) : { n: 0 };
  el.hidden = !n;
  el.classList.toggle('on', !!done);
  el.innerHTML = n ? FLAME + n : '';
  el.setAttribute('aria-label', `Tagebuch: ${n} ${days(n)} in Folge geschrieben`);
}

export const closeStreakPicker = () => { picking = false; };
// Gibt true zurück, wenn der Klick hierher gehörte
export function handleStreakClick(b) {
  const ds = b.dataset;
  if (ds.streak != null) { toggleIn(S.settings.streaks ||= [], ds.streak, b); touchSettings(); return true; }
  if (ds.tick != null) setProp(today(), ds.tick, b.getAttribute('aria-pressed') !== 'true');
  else if (ds.act === 'streaks') picking = !picking;
  else return false;
  keepScroll(hooks.render);
  return true;
}
// Tastatur: Pfeil nach unten öffnet das Monatsfenster
export function handleStreakKey(e) { const p = e.key === 'ArrowDown' && e.target.dataset?.tick; if (p) { e.preventDefault(); openMonth(p); } return !!p; }
