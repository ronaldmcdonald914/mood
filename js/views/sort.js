// Reihenfolge ändern in den Einstellungen, wie auf dem iPhone-Homescreen: gedrückt halten, bis sich das Stück anhebt,
// dann verschieben. Gilt für alle Behälter mit data-sort (Kategorien untereinander, Eigenschaften als Chips).
// Mit data-hold (Streaks) hebt es ab, öffnet aber ein Fenster (cfg.hold), wenn man weiter hält, ohne zu ziehen.
// Das gezogene Stück selbst bleibt immer im Dokument, umgehängt werden nur die anderen. Sonst reißt die Berührung ab.

import { calm, holdScroll } from '../gesture.js?v=20261223-4';
import { $ } from '../util.js?v=20261223-4';

const HOLD = 400;  // so lange drücken (ms): Kategorien, ein kurzer Tipp öffnet sie
const QUICK = 150; // Chips: Tippen tut dort nichts, nur Scrollen muss noch gehen
const LIFT = 250; // data-hold: ab dann lässt es sich ziehen
const OPEN = 500; // data-hold: ab dann öffnet sich das Fenster
const SLIP = 8;    // so weit darf der Finger dabei verrutschen (px), sonst ist es Scrollen
const EDGE = 8;    // Abstand zum Bildschirmrand (px), Platz für das leichte Vergrößern beim Anheben
let cfg = null, d = null, swallow = false;
export const sorting = () => !!d?.on;

// cfg.list(pfad) = aktuelle Liste, cfg.save(pfad, neueListe), cfg.redraw(), cfg.hold(stück)
export function initSort(c) { cfg = c; }
// Nach jedem Zeichnen: Sobald etwas angehoben ist, darf die Seite nicht mehr mitscrollen
export function mountSort() {
  document.querySelectorAll('[data-sort]').forEach((box) => {
    [...box.children].forEach((x, i) => { x.dataset.n = i; });
    holdScroll(box, sorting);
  });
}
const names = (path) => JSON.stringify(cfg.list(path));

function lift() {
  const { item, box } = d;
  const r = item.getBoundingClientRect();
  Object.assign(d, { on: true, rows: box.classList.contains('srows'), gx: d.x - r.left, gy: d.y - r.top, before: names(d.path) });
  d.bx = box.clientLeft; d.by = box.clientTop;
  document.activeElement?.blur();
  box.classList.add('sorting'); item.classList.add('lift');
  if (d.still) d.timer = setTimeout(() => { settle(); swallow = true; cfg.hold(item); }, OPEN - LIFT);
  navigator.vibrate?.(10);
  follow(); d.raf = requestAnimationFrame(edge);
}
// Angehoben, aber nicht gezogen: einfach wieder hinlegen
function settle() {
  clearTimeout(d.timer); cancelAnimationFrame(d.raf);
  d.box.classList.remove('sorting'); d.item.classList.remove('lift'); d.item.style.transform = '';
  d = null;
}
// Stück unter den Finger schieben
function follow() {
  const { item, box, rows } = d, o = box.getBoundingClientRect();
  // Nie über den Rand hinaus: Sonst wird die Seite breiter und das iPhone verkleinert sie
  const w = item.offsetWidth, left = Math.max(EDGE, Math.min(document.documentElement.clientWidth - w - EDGE, d.x - d.gx));
  const x = rows ? 0 : left - o.left - d.bx - item.offsetLeft, y = d.y - d.gy - o.top - d.by - item.offsetTop;
  item.style.transform = `translate(${x}px,${y}px) scale(${rows ? 1.02 : 1.06})`;
}
// Neuen Platz suchen: das nächste Stück unter dem Finger, vor oder hinter dessen Mitte
function place() {
  const { item, box, rows } = d, o = box.getBoundingClientRect(), x = d.x - o.left - d.bx, y = d.y - o.top - d.by;
  const at = (e) => ({ e, l: e.offsetLeft, r: e.offsetLeft + e.offsetWidth, t: e.offsetTop, b: e.offsetTop + e.offsetHeight });
  const far = (v, a, b) => v < a ? a - v : v > b ? v - b : 0;
  const me = at(item), all = [...box.children].filter((e) => e !== item).map(at);
  if (!all.length) return;
  if (!far(y, me.t, me.b) && (rows || !far(x, me.l, me.r) || !all.some((q) => q.t === me.t))) return; // noch auf dem eigenen Platz
  const dy = Math.min(...all.map((q) => far(y, q.t, q.b))), line = all.filter((q) => far(y, q.t, q.b) === dy);
  const near = rows ? line[0] : line.reduce((a, q) => far(x, q.l, q.r) < far(x, a.l, a.r) ? q : a);
  const after = rows ? y > (near.t + near.b) / 2 : x > (near.l + near.r) / 2;
  const kids = [...box.children], from = kids.indexOf(item), rest = kids.filter((e) => e !== item), to = rest.indexOf(near.e) + (after ? 1 : 0);
  if (to === from) return;
  const old = new Map(rest.map((e) => [e, e.getBoundingClientRect()]));
  if (to > from) item.before(...rest.slice(from, to)); else item.after(...rest.slice(to, from));
  if (!calm()) for (const [e, a] of old) { // die anderen rutschen weich an ihren Platz
    e.getAnimations().forEach((q) => q.cancel());
    const b = e.getBoundingClientRect();
    if (a.left !== b.left || a.top !== b.top) e.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  follow();
}
// Am oberen und unteren Rand scrollt die Seite langsam mit
function edge() {
  if (!d?.on || d.done) return;
  const top = $('header').getBoundingClientRect().bottom + 30, bottom = $('nav').getBoundingClientRect().top - 30;
  const v = d.y < top ? -5 : d.y > bottom ? 5 : 0, was = scrollY;
  if (v && !d.still) { scrollBy(0, v); if (scrollY !== was) { follow(); place(); } }
  d.raf = requestAnimationFrame(edge);
}
function drop(ok) {
  clearTimeout(d.timer);
  if (!d.on) { d = null; return; }
  if (d.still) { settle(); return; } // zählt als Tipp
  const { item, box, path, before } = d;
  d.done = true; cancelAnimationFrame(d.raf); swallow = true;
  const order = [...box.children].map((e) => +e.dataset.n);
  item.classList.add('land'); item.style.transform = '';
  const end = () => {
    d = null;
    // Liste kam inzwischen anders von einem anderen Gerät: dann lieber nichts überschreiben
    if (ok && order.some((n, i) => n !== i) && names(path) === before) { const l = cfg.list(path); cfg.save(path, order.map((n) => l[n])); }
    cfg.redraw();
  };
  if (calm()) end(); else setTimeout(end, 170);
}

document.addEventListener('pointerdown', (e) => {
  if (d) return; // zweiter Finger
  swallow = false;
  const box = e.target.closest?.('[data-sort]'); if (!box || e.button !== 0 || e.target.closest('[data-rm]')) return;
  const item = [...box.children].find((x) => x.contains(e.target)); if (!item) return;
  d = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, box, item, path: box.dataset.sort, still: box.dataset.hold != null };
  d.timer = setTimeout(lift, d.still ? LIFT : box.classList.contains('srows') ? HOLD : QUICK);
});
document.addEventListener('pointermove', (e) => {
  if (!d || e.pointerId !== d.id || d.done) return;
  d.x = e.clientX; d.y = e.clientY;
  if (d.on) {
    if (d.still) { if (Math.hypot(d.x - d.x0, d.y - d.y0) <= SLIP) return; d.still = false; clearTimeout(d.timer); }
    follow(); place();
  } else if (Math.hypot(d.x - d.x0, d.y - d.y0) > SLIP) drop(false);
});
document.addEventListener('pointerup', (e) => { if (d && e.pointerId === d.id && !d.done) drop(true); });
document.addEventListener('pointercancel', (e) => { if (d && e.pointerId === d.id && !d.done) drop(false); });
document.addEventListener('contextmenu', (e) => { if (d) e.preventDefault(); });
// Der Klick nach dem Loslassen darf die Kategorie nicht öffnen
document.addEventListener('click', (e) => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
