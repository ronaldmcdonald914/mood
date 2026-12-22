// Von links nach rechts wischen geht zurück, wie bei Apple: Die Seite folgt dem Finger, darunter liegt schon "Heute".
// Die echte Seite wandert dafür in ein Blatt über der App. Beim Abbrechen kommt sie unverändert zurück.

const START = 10; // ab so viel Weg nach rechts (px) geht es los
const EDGE = 24;  // Rand, an dem Safari sonst selbst zur vorherigen Webseite wischt
let cfg = null, g = null, on = false;
export const swiping = () => !!g?.sheet;
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const app = () => document.querySelector('#app');

function begin() {
  document.activeElement?.blur();
  const a = app(), r = a.getBoundingClientRect(), sheet = document.createElement('div'), page = document.createElement('main');
  g.y = scrollY; g.list = a.querySelector('#moments')?.scrollTop || 0;
  sheet.className = 'sheet'; sheet.style.backgroundPositionY = -scrollY + 'px';
  page.style.cssText = `position:absolute;margin:0;top:${r.top}px;left:${r.left}px;width:${r.width}px;height:${r.height}px`;
  page.append(...a.childNodes); sheet.append(page); a.after(sheet);
  const m = page.querySelector('#moments'); if (m) m.scrollTop = g.list;
  g.sheet = sheet; g.page = page;
  cfg.under();
}
function finish(back) {
  const { sheet, page, y, list } = g;
  let done = false;
  const end = () => {
    if (done) return; done = true;
    if (back) cfg.back();
    else { app().replaceChildren(...page.childNodes); cfg.restore(); scrollTo(0, y); const m = app().querySelector('#moments'); if (m) m.scrollTop = list; }
    sheet.remove(); g = null;
    listen(want);
  };
  g.done = true;
  if (calm()) { end(); return; }
  sheet.classList.add('go'); sheet.style.transform = `translateX(${back ? '105%' : 0})`;
  sheet.addEventListener('transitionend', end); setTimeout(end, 350);
}

function start(e) {
  if (g?.sheet) return;
  g = null;
  const t = e.touches[0];
  if (e.touches.length > 1 || !cfg.ok() || e.target.closest('.twcol,.twback') || e.target === document.activeElement && e.target.matches('textarea')) return;
  g = { id: t.identifier, t: e.target, x: t.clientX, y0: t.clientY, dx: 0, pts: [] };
  // Im Browser-Tab nicht zur vorherigen Webseite wischen lassen; Knöpfe am Rand bleiben tippbar
  if (t.clientX < EDGE && e.cancelable && !e.target.closest('button') && !matchMedia('(display-mode:standalone)').matches) e.preventDefault();
}
function move(e) {
  if (!g || g.done) return;
  if (!g.sheet && e.touches.length > 1) { g = null; return; }
  const t = [...e.touches].find((x) => x.identifier === g.id); if (!t) return;
  const dx = t.clientX - g.x, dy = Math.abs(t.clientY - g.y0);
  if (!g.sheet) {
    if (dy > 8 && dy >= Math.abs(dx) || dx < -8) { g = null; return; } // Scrollen oder nach links
    if (dx > 4 && dx > dy && e.cancelable) e.preventDefault();
    if (dx < START || dx <= dy) return;
    g.x += START; begin();
  }
  if (e.cancelable) e.preventDefault();
  g.dx = Math.max(0, t.clientX - g.x);
  g.pts = [...g.pts.filter(([at]) => e.timeStamp - at < 90), [e.timeStamp, g.dx]];
  g.sheet.style.transform = `translateX(${g.dx}px)`;
}
function stop(e) {
  if (!g || g.done) return;
  if (!g.sheet) { g = null; return; }
  if ([...e.touches].some((x) => x.identifier === g.id)) return;
  const [t0, x0] = g.pts[0], [t1, x1] = g.pts.at(-1), v = t1 - t0 > 5 && e.timeStamp - t1 < 60 ? (x1 - x0) / (t1 - t0) : 0; // px pro ms
  finish(e.type === 'touchend' && (v > 0.35 || v > -0.2 && g.dx > innerWidth * 0.35));
}
// Zuhörer nur, solange die Seite offen ist: Auf den anderen Seiten bleibt das Scrollen davon unberührt
let want = false;
function listen(x) {
  if (x === on) return; on = x;
  const f = x ? 'addEventListener' : 'removeEventListener';
  document[f]('touchstart', start, { passive: false }); document[f]('touchmove', move, { passive: false });
  document[f]('touchend', stop); document[f]('touchcancel', stop);
  document.body.classList.toggle('back', x);
}
// Nach jedem Zeichnen aufrufen. Während des Wischens bleibt alles, wie es ist.
export function swipeBack(active) { want = active; if (!g?.sheet) listen(active); }
// under = "Heute" darunter zeichnen, back = Zurück ist fertig, restore = doch hiergeblieben, ok = darf gewischt werden
export function initSwipeBack(c) { cfg = c; }
