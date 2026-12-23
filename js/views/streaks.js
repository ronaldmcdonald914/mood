// Streaks ganz oben in der Statistik: wie viele Tage in Folge eine Eigenschaft eingetragen ist.
// Gezählt wird bis heute. Fehlt heute noch, bleibt die Zahl von gestern stehen und der Streak sieht "offen" aus.
//
// Zum Ausprobieren gibt es vier Entwürfe (DESIGNS), umschaltbar unter den Streaks. Welcher gewählt ist, merkt sich nur
// das Gerät. Ist einer entschieden: die anderen, den Umschalter und KEYS.streakDesign entfernen.

import { KEYS } from '../config.js?v=20261222-27';
import { S, draftOf, touchSettings } from '../store.js?v=20261222-27';
import { hooks } from '../hooks.js?v=20261222-27';
import { chips } from './today.js?v=20261222-27';
import { $, addDays, esc, keepScroll, local, parse, toggleIn, today } from '../util.js?v=20261222-27';

let picking = false; // Auswahl der Eigenschaften offen?
let ringX = 0;       // Stelle, an der man bei den Jahresringen gerade ist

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
// Gleichmäßiger Zufall, damit Handgezeichnetes bei jedem Zeichnen gleich aussieht
const wob = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };

// ---------- 1 Strichliste: im Notizbuch, jeder Tag ein Strich ----------
const MAX_MARKS = 60;
function marks(s) {
  const skip = s.n > MAX_MARKS ? Math.ceil((s.n - MAX_MARKS) / 5) * 5 : 0; // sehr lange Streaks: nur die letzten Fünferpäckchen
  const total = s.n + (s.done ? 0 : 1); // offen: der nächste Strich ist schon vorgezeichnet
  let out = skip ? '<span>…</span>' : '';
  for (let g = skip; g < total; g += 5) {
    let p = '';
    for (let i = g; i < Math.min(g + 5, total); i++) {
      const k = i - g, a = wob(i), b = wob(i + 500), cls = i >= s.n ? 'next' : s.done && i === s.n - 1 ? 'new' : '';
      const q = k < 4 ? [6 + k * 7 + a, 7 + b, 5 + k * 7 + b, 28 + a] : [0, 24 + a, 33, 11 + b];
      p += `<path class="${cls}" d="M${q[0].toFixed(1)} ${q[1].toFixed(1)}Q${((q[0] + q[2]) / 2 + a).toFixed(1)} ${((q[1] + q[3]) / 2 + b).toFixed(1)} ${q[2].toFixed(1)} ${q[3].toFixed(1)}"/>`;
    }
    out += `<svg viewBox="0 0 34 34">${p}</svg>`;
  }
  return out;
}
const tally = (list) => `<div class="book tally">${list.map((s) => `<div class="tl ${s.state}" role="img" aria-label="${label(s)}"><div class="tn"><span>${esc(s.prop)}</span><b>${s.n}${s.done ? '<svg viewBox="0 0 60 40" preserveAspectRatio="none"><path d="M40 4C22 0 4 7 3 20s18 18 32 16 23-10 21-20S38 3 22 6"/></svg>' : ''}</b></div><div class="tm">${marks(s)}</div></div>`).join('')}</div>`;

// ---------- 2 Abreißkalender: ein Block pro Eigenschaft, die Zahl steht auf dem obersten Blatt ----------
const pads = (list) => `<div class="pads">${list.map((s) => `<div class="pad1 ${s.state}" style="--lagen:${s.n >= 14 ? 3 : s.n >= 5 ? 2 : s.n >= 2 ? 1 : 0}" role="img" aria-label="${label(s)}"><i></i><b>${s.n}</b><span>${esc(s.prop)}</span><em>${SAY[s.state]}</em></div>`).join('')}</div>`;

// ---------- 3 Bänder: die letzten zwei Wochen, Tage in Folge wachsen zu einem Band zusammen ----------
const SPAN = 14;
function bands(list) {
  const t = today(), all = Array.from({ length: SPAN }, (_, i) => addDays(t, i - SPAN + 1));
  const head = all.map((d) => `<span${d === t ? ' class="td"' : ''}>${d === t ? 'Heute' : parse(d).toLocaleDateString('de-DE', { weekday: 'narrow' })}</span>`).join('');
  return `<div class="bands"><div class="bh">${head}</div>${list.map((s) => {
    const cells = all.map((d, i) => {
      if (!has(d, s.prop)) return `<i class="${d === t ? 'gap td' : 'gap'}"></i>`;
      const live = i >= SPAN - (s.done ? 0 : 1) - s.n; // gehört zum laufenden Streak
      const l = has(addDays(d, -1), s.prop), r = i < SPAN - 1 && has(all[i + 1], s.prop);
      return `<i class="on${live ? ' live' : ''}${l ? '' : ' a'}${r ? '' : ' z'}${l && !i ? ' more' : ''}"></i>`;
    }).join('');
    return `<div class="bd ${s.state}" role="img" aria-label="${label(s)}"><div class="bn"><span>${esc(s.prop)}</span><span><b>${s.n}</b> ${days(s.n)}</span></div><div class="bc">${cells}</div></div>`;
  }).join('')}</div>`;
}

// ---------- 4 Jahresringe: jeder Tag ein Ring, einer groß im Bild, die anderen durch Wischen ----------
function ring(r, seed) { // leicht unrunder Kreis
  const w = Math.min(2.6, r * 0.03), pt = (a) => { const q = r + w * (Math.sin(a * 2 + 1) + 0.6 * Math.sin(a * 3 + 2) + 0.25 * Math.sin(a * 5 + seed)); return [130 + q * Math.cos(a), 130 + q * Math.sin(a)]; };
  let d = '';
  for (let i = 0; i < 120; i++) d += (i ? 'L' : 'M') + pt(i / 120 * 2 * Math.PI).map((v) => v.toFixed(1)).join(' ');
  return d + 'Z';
}
function wood(s) {
  const n = Math.min(s.n, 36), step = Math.min(8, 76 / Math.max(1, n)), r0 = 42; // ab 36 Tagen zählt nur noch die Zahl weiter
  let g = n ? `<path class="disc" d="${ring(r0 + n * step, n)}"/>` : '';
  for (let i = 1; i <= n; i++) g += `<path class="${s.done && i === n ? 'new' : 'r'}" style="opacity:${s.done && i === n ? 1 : (0.35 + 0.5 * i / n).toFixed(2)}" d="${ring(r0 + i * step, i)}"/>`;
  if (!s.done) g += `<path class="next" d="${ring(r0 + n * step + (n ? 8 : 0), n + 1)}"/>`;
  return `<svg viewBox="0 0 260 260">${g}</svg>`;
}
const rings = (list) => `<div class="rings${list.length > 1 ? '' : ' one'}">${list.map((s) => `<div class="rg ${s.state}" role="img" aria-label="${label(s)}"><div>${wood(s)}<b class="${s.n > 99 ? 'big' : ''}">${s.n}</b></div><strong>${esc(s.prop)}</strong><em>${SAY[s.state]}</em></div>`).join('')}</div>${list.length > 1 ? `<div class="rdots" aria-hidden="true">${list.map(() => '<i></i>').join('')}</div>` : ''}`;

// ---------- Bereich ----------
const DESIGNS = [['Striche', tally], ['Kalender', pads], ['Bänder', bands], ['Ringe', rings]];
const design = () => DESIGNS[+local(KEYS.streakDesign)] ? +local(KEYS.streakDesign) : 0;

const picker = () => `<div class="spick"><p class="note">Welche Eigenschaften sollen als Streak zählen?</p>${S.settings.props.filter((c) => c.items.length).map((c) => `<div class="cat">${esc(c.name)}</div><div class="chips">${chips(c.items, S.settings.streaks || [], 'streak')}</div>`).join('')}</div>`;

export function renderStreaks() {
  const list = chosen().map(streakOf), cur = design();
  const body = picking ? picker()
    : !list.length ? '<div class="snone"><p class="note">Zähle, wie viele Tage in Folge du etwas machst.</p><button class="btn" data-act="streaks">Eigenschaften auswählen</button></div>'
    : DESIGNS[cur][1](list) + `<div class="rng sdes" role="group" aria-label="Entwurf">${DESIGNS.map(([l], i) => `<button class="${i === cur ? 'on' : ''}" aria-pressed="${i === cur}" data-sdes="${i}">${l}</button>`).join('')}</div>`;
  return `<section class="streaks"><div class="sh"><h2>Streaks</h2>${picking || list.length ? `<button class="lk" data-act="streaks">${picking ? 'Fertig' : 'Auswählen'}</button>` : ''}</div>${body}</section>`;
}

// Nach jedem Zeichnen: Jahresringe an die alte Stelle, Punkte darunter mitführen
export function mountStreaks() {
  const box = $('.rings'); if (!box) return;
  const dots = document.querySelectorAll('.rdots i');
  const paint = () => {
    const max = box.scrollWidth - box.clientWidth, at = max > 0 ? Math.round(box.scrollLeft / max * (dots.length - 1)) : 0;
    ringX = box.scrollLeft; dots.forEach((x, i) => x.classList.toggle('on', i === at));
  };
  box.scrollLeft = ringX; paint();
  box.addEventListener('scroll', paint, { passive: true });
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
