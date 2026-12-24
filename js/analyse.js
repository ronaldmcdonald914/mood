// Rechnen für die Statistik, ohne Anzeige. Verglichen werden immer Tage MIT etwas gegen Tage OHNE.
//
// Ein "Ding" hat einen Schlüssel: 'p:Gym' = Eigenschaft, 'n:Lena' = Person, 'e:Ruhig' = Gefühl.
// "Ohne" zählt ein Tag nur, wenn man es wissen kann: An dem Tag wurden überhaupt Eigenschaften (bzw. Gefühle)
// eingetragen, und das Ding gab es schon. Sonst wären bei einer neuen Eigenschaft alle alten Tage "ohne".

import { ALONE } from './config.js?v=20261224-3';
import { S, draftOf, tracked } from './store.js?v=20261224-3';
import { addDays, parse, splitNames, today } from './util.js?v=20261224-3';

export const nameOf = (k) => k.slice(2);
export const MIN = 5; // so viele Tage braucht jede Seite eines Vergleichs

export const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
export const moods = (days) => days.filter((d) => d.mood).map((d) => d.mood);
export const weekday = (d) => (parse(d.date).getDay() + 6) % 7; // 0 = Montag

function dayOf(date) {
  const e = S.entries[date] || draftOf(date), props = e.props || [], who = {}, keys = new Set();
  props.forEach((p) => keys.add('p:' + p));
  (e.emotions || []).forEach((x) => keys.add('e:' + x));
  for (const p of props) {
    const l = splitNames((e.who || {})[p] || ''); if (!l.length) continue;
    who[p] = l; l.forEach((x) => x !== ALONE && keys.add('n:' + x));
  }
  return { date, mood: S.entries[date]?.mood || 0, props, who, emotions: e.emotions || [], reasons: e.reasons || [], sleep: e.sleep ?? null, keys };
}

// Alle Tage im Zeitraum (range Tage bis heute, 0 = alle), auch noch nicht bewertete
export function collect(range) {
  const t = today(), all = [...tracked(() => true)].filter((k) => k <= t).sort().map(dayOf);
  const from = range ? addDays(t, 1 - range) : all[0]?.date || t, first = {};
  for (const d of all) for (const k of d.keys) first[k] ??= d.date;
  return { all, from, first, days: all.filter((d) => d.date >= from), at: new Map(all.map((d) => [d.date, d])) };
}
const knows = (c, d, k) => d.date >= c.first[k] && (k[0] === 'e' ? d.emotions : d.props).length > 0;
export function split(c, k) {
  const yes = [], no = [];
  for (const d of c.days) if (d.keys.has(k)) yes.push(d); else if (knows(c, d, k)) no.push(d);
  return { yes, no };
}
// So steht ein Ding in settings.hidden: Personen nur mit Namen, alles andere mit Schlüssel
export const hideId = (k) => k[0] === 'n' ? nameOf(k) : k;
export const isHidden = (k) => (S.settings.hidden || []).includes(hideId(k));
// Alle Dinge einer Art im Zeitraum, häufigste zuerst: [[Schlüssel, Tage]]. Ausgeblendete nur mit hidden = true
export function things(c, kind, hidden = false) {
  const n = new Map();
  for (const d of c.days) for (const k of d.keys) if (k[0] === kind && isHidden(k) === hidden) n.set(k, (n.get(k) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de'));
}

// Kann der Unterschied Zufall sein? Die Werte werden 1000-mal neu gemischt: Wie oft entsteht dabei ein mindestens
// so großer Unterschied? Fester Startwert, damit bei gleichen Daten immer dasselbe herauskommt.
const memo = new Map();
function chance(a, b) {
  const id = [...a].sort().join() + '|' + [...b].sort().join();
  if (memo.has(id)) return memo.get(id);
  const pool = [...a, ...b].sort((x, y) => x - y), n = pool.length, k = Math.min(a.length, b.length), sum = pool.reduce((s, x) => s + x, 0);
  const real = Math.abs(avg(a) - avg(b)) - 1e-9;
  let seed = 7, hits = 0;
  const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (let i = 0; i < 1000; i++) {
    let s = 0;
    for (let j = 0; j < k; j++) { const r = j + Math.floor(rnd() * (n - j)), x = pool[r]; pool[r] = pool[j]; pool[j] = x; s += x; }
    if (Math.abs(s / k - (sum - s) / (n - k)) >= real) hits++;
  }
  if (memo.size > 3000) memo.clear();
  memo.set(id, (hits + 1) / 1001);
  return memo.get(id);
}
// Zwei Listen von Zahlen vergleichen. level: few = zu wenig Tage, none = kein klarer Unterschied, some = Tendenz, sure = deutlich
export function compare(a, b) {
  const r = { a: a.length ? avg(a) : null, b: b.length ? avg(b) : null, n: a.length, m: b.length };
  r.d = a.length && b.length ? r.a - r.b : 0;
  if (r.n < MIN || r.m < MIN) return { ...r, level: 'few' };
  const p = r.d ? chance(a, b) : 1;
  return { ...r, level: p < 0.01 ? 'sure' : p < 0.1 ? 'some' : 'none' };
}
export const found = (r) => r.level === 'some' || r.level === 'sure';
export function effect(c, k) { const { yes, no } = split(c, k); return compare(moods(yes), moods(no)); }

// Tage direkt davor (step -1) oder danach (1), an denen das Ding selbst nicht vorkam, gegen die übrigen Tage ohne
export function beside(c, k, step) {
  const { yes, no } = split(c, k), near = new Set(yes.map((d) => addDays(d.date, step)));
  return compare(moods(no.filter((d) => near.has(d.date))), moods(no.filter((d) => !near.has(d.date))));
}
// Fällt das Ding vor allem aufs Wochenende (oder auf Werktage)? Dann nur diese Tage untereinander vergleichen
export function fair(c, k) {
  const { yes, no } = split(c, k), free = (d) => weekday(d) > 4, share = (l) => l.filter(free).length / l.length;
  const y = yes.filter((d) => d.mood), n = no.filter((d) => d.mood);
  if (y.length < MIN || n.length < MIN || Math.abs(share(y) - share(n)) < 0.25) return null;
  const end = share(y) > share(n), same = (d) => free(d) === end;
  return { end, ...compare(moods(y.filter(same)), moods(n.filter(same))) };
}
// Wie oft kommt other an Tagen mit k vor, wie oft an Tagen ohne? (Anteile 0 bis 1)
export function together(c, k, other) {
  const { yes, no } = split(c, k), has = (l) => l.filter((d) => d.keys.has(other) || knows(c, d, other)).map((d) => +d.keys.has(other));
  return compare(has(yes), has(no));
}
// Eigenschaften, die deutlich öfter am selben Tag vorkommen, als es Zufall wäre
export function pairs(c) {
  const l = things(c, 'p').filter(([, n]) => n >= MIN).map(([k]) => k), out = [];
  l.forEach((a, i) => l.slice(i + 1).forEach((b) => {
    const both = c.days.filter((d) => d.keys.has(a) && d.keys.has(b)).length; if (both < MIN) return;
    const r = together(c, a, b);
    if (r.level === 'sure' && r.d > 0) out.push({ a, b, both, d: r.d });
  }));
  return out.sort((x, y) => y.d - x.d);
}
// Die vier Fälle eines Paars: beides, nur a, nur b, keins
export function four(c, a, b) {
  const g = { both: [], a: [], b: [], none: [] };
  for (const d of c.days) {
    const x = d.keys.has(a), y = d.keys.has(b);
    if ((x || knows(c, d, a)) && (y || knows(c, d, b))) g[x && y ? 'both' : x ? 'a' : y ? 'b' : 'none'].push(d);
  }
  return g;
}

// Mal pro Woche, gerechnet auf Tage mit Einträgen seit dem ersten Mal (mindestens eine Woche)
export function perWeek(c, k) { const { yes, no } = split(c, k); return yes.length / Math.max(7, yes.length + no.length) * 7; }
// Tage je Woche in den letzten n Wochen (eine Woche = 7 Tage bis heute), älteste zuerst. null = noch keine Einträge
export function weeks(c, k, n = 8) {
  const t = today();
  return Array.from({ length: n }, (_, i) => {
    const end = addDays(t, -7 * (n - 1 - i)), start = addDays(end, -6), l = c.all.filter((d) => d.date >= start && d.date <= end);
    return l.length ? l.filter((d) => d.keys.has(k)).length : null;
  });
}
