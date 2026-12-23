// Streaks ganz oben in der Statistik: wie viele Tage in Folge eine Eigenschaft eingetragen ist.
// Gezählt wird bis heute. Fehlt heute noch, bleibt die Zahl von gestern stehen und der Streak sieht "offen" aus.
//
// Zum Ausprobieren gibt es drei Entwürfe (DESIGNS), umschaltbar unter den Streaks. Welcher gewählt ist, merkt sich nur
// das Gerät. Ist einer entschieden: die anderen, den Umschalter und KEYS.streakDesign entfernen.

import { KEYS } from '../config.js?v=20261222-27';
import { S, draftOf, touchSettings } from '../store.js?v=20261222-27';
import { hooks } from '../hooks.js?v=20261222-27';
import { chips } from './today.js?v=20261222-27';
import { addDays, esc, keepScroll, local, toggleIn, today } from '../util.js?v=20261222-27';

let picking = false; // Auswahl der Eigenschaften offen?

// ---------- Zählen ----------
// Auch ein Tag ohne Bewertung zählt (Entwurf), sonst bliebe der Streak trotz Antippen offen
const has = (day, prop) => ((S.entries[day] || draftOf(day))?.props || []).includes(prop);
export function streakOf(prop) {
  const t = today(), done = has(t, prop);
  let n = 0, d = done ? t : addDays(t, -1);
  while (has(d, prop)) { n++; d = addDays(d, -1); }
  return { prop, n, done, state: done ? 'done' : n ? 'open' : 'none' };
}
// Reihenfolge wie in den Einstellungen. Dort entfernte Eigenschaften fallen weg
const chosen = () => { const on = S.settings.streaks || []; return [...new Set(S.settings.props.flatMap((c) => c.items))].filter((x) => on.includes(x)); };

const days = (n) => n === 1 ? 'Tag' : 'Tage';
const SAY = { done: 'heute geschafft', open: 'heute noch offen', none: 'noch nicht begonnen' };
const label = (s) => `${esc(s.prop)}: ${s.n} ${days(s.n)}, ${SAY[s.state]}`;

// ---------- Kreise: Zahl im Kreis, Name darunter. Gefüllt oder farbig = heute geschafft ----------
const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.6 3.6 6.500 6.600 6.500 12.600A6.500 6.500 0 0 1 12 21.500a6.500 6.500 0 0 1-6.500-6.900c0-2.600 1.300-4.300 2.600-5.700.3 1.500 1 2.400 2 2.700C9.600 8 10.200 4.600 12 2z"/></svg>';
const circles = (cls, flame) => (list) => `<div class="circs ${cls}">${list.map((s) => `<div class="ci ${s.state}" role="img" aria-label="${label(s)}"><div>${flame}<b class="${s.n > 99 ? 'big' : ''}">${s.n}</b></div><span>${esc(s.prop)}</span></div>`).join('')}</div>`;

// ---------- Bereich ----------
const DESIGNS = [['Entwurf 1', circles('voll', '')], ['Entwurf 2', circles('rand', FLAME)], ['Entwurf 3', circles('innen', FLAME)]];
const design = () => DESIGNS[+local(KEYS.streakDesign)] ? +local(KEYS.streakDesign) : 0;

const picker = () => `<div class="spick"><p class="note">Welche Eigenschaften sollen als Streak zählen?</p>${S.settings.props.filter((c) => c.items.length).map((c) => `<div class="cat">${esc(c.name)}</div><div class="chips">${chips(c.items, S.settings.streaks || [], 'streak')}</div>`).join('')}</div>`;

export function renderStreaks() {
  const list = chosen().map(streakOf), cur = design();
  const body = picking ? picker()
    : !list.length ? '<div class="snone"><p class="note">Zähle, wie viele Tage in Folge du etwas machst.</p><button class="btn" data-act="streaks">Eigenschaften auswählen</button></div>'
    : DESIGNS[cur][1](list) + `<div class="rng sdes" role="group" aria-label="Entwurf">${DESIGNS.map(([l], i) => `<button class="${i === cur ? 'on' : ''}" aria-pressed="${i === cur}" data-sdes="${i}">${l}</button>`).join('')}</div>`;
  return `<section class="streaks"><div class="sh"><h2>Streaks</h2>${picking || list.length ? `<button class="lk" data-act="streaks">${picking ? 'Fertig' : 'Auswählen'}</button>` : ''}</div>${body}</section>`;
}

export const closeStreakPicker = () => { picking = false; };
// Gibt true zurück, wenn der Klick hierher gehörte
export function handleStreakClick(b) {
  const ds = b.dataset;
  if (ds.streak != null) { toggleIn(S.settings.streaks ||= [], ds.streak, b); touchSettings(); return true; }
  if (ds.sdes != null) local(KEYS.streakDesign, ds.sdes);
  else if (ds.act === 'streaks') picking = !picking;
  else return false;
  keepScroll(hooks.render);
  return true;
}
