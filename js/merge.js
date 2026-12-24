// Zwei Stände desselben Tages (oder der Einstellungen) zusammenführen, wenn auf zwei Geräten etwas geändert wurde.
// base = letzter gemeinsamer Stand, a = hier, b = vom anderen Gerät. Was nur auf einer Seite geändert wurde, gilt.
// Haben beide dasselbe Feld geändert: Listen und Texte werden vereint, sonst gewinnt a oder b (aWins).

import { tier } from './config.js?v=20261224-2';
import { stable } from './util.js?v=20261224-2';

const same = (x, y) => stable(x ?? null) === stable(y ?? null);
function pick(base, a, b, both) { return same(a, b) || same(b, base) ? a : same(a, base) ? b : both(); }

// Liste: Reihenfolge von x, ohne das, was y entfernt hat, plus das, was y dazugetan hat
const lists = (base, x, y) => [...x.filter((v) => !base.includes(v) || y.includes(v)), ...y.filter((v) => !base.includes(v) && !x.includes(v))];
function texts(base, a, b) {
  if (a.includes(b)) return a;
  if (b.includes(a)) return b;
  return base && a.startsWith(base) && b.startsWith(base) ? b + a.slice(base.length) : b + '\n\n' + a;
}

// Alle drei müssen vollständige Einträge sein (siehe blank() in store.js)
export function mergeEntry(base, a, b, aWins) {
  const win = (k) => pick(base[k], a[k], b[k], () => (aWins ? a[k] : b[k]));
  const list = (k) => pick(base[k], a[k], b[k], () => (aWins ? lists(base[k], a[k], b[k]) : lists(base[k], b[k], a[k])));
  const m = { ...b, ...a };
  for (const k of ['mood', 'energy', 'sleep', 'highlight']) m[k] = win(k);
  m.note = pick(base.note, a.note, b.note, () => texts(base.note, a.note, b.note));
  for (const k of ['props', 'emotions']) m[k] = list(k);
  // Gründe passen nur zur jeweiligen Stufe der Bewertung
  m.reasons = tier(a.mood) === tier(b.mood) ? list('reasons') : m.mood === a.mood ? a.reasons : b.reasons;
  m.who = {};
  for (const p of m.props) { const v = pick(base.who[p], a.who[p], b.who[p], () => (aWins ? a : b).who[p] ?? a.who[p] ?? b.who[p]); if (v) m.who[p] = v; }
  return m;
}

// Kategorien mit ihren Eigenschaften: x gibt die Reihenfolge vor
function cats(base, x, y) {
  const find = (l, c) => l.find((q) => q.name === c.name);
  const out = x.filter((c) => find(y, c) || !same(find(base, c), c)).map((c) => { const o = find(y, c), was = find(base, c); return o ? { ...c, items: lists(was?.items || [], c.items, o.items) } : c; });
  return [...out, ...y.filter((c) => !find(base, c) && !find(x, c))];
}
export function mergeSettings(base, a, b, aWins) {
  const m = {}, [x, y] = aWins ? [a, b] : [b, a];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    m[k] = pick(base[k], a[k], b[k], () => (k === 'props' ? cats(base[k] || [], x[k] || [], y[k] || []) : Array.isArray(a[k]) && Array.isArray(b[k]) ? lists(base[k] || [], x[k], y[k]) : x[k] ?? y[k]));
  }
  return m;
}
