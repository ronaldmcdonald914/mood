// Monatsfenster zu einem Streak: Tage in Folge sind mit einem Balken verbunden. Quer wischen blättert durch die Monate,
// vom ersten Eintrag bis heute. Einen Tag gedrückt halten trägt ihn nach oder nimmt ihn zurück; dabei füllt er sich langsam.

import { S, setProp, sortedKeys, tracked } from '../store.js?v=20261223-1';
import { hooks } from '../hooks.js?v=20261223-1';
import { glideOr } from '../gesture.js?v=20261223-1';
import { ICON_NEXT, ICON_PREV } from './icons.js?v=20261223-1';
import { $, addDays, esc, fLong, keepScroll, pad, parse, today } from '../util.js?v=20261223-1';

const FILL = 700; // so lange halten (ms), gleich lang wie die Animation .mdy.fill in css/app.css
const SLIP = 8;   // so weit darf der Finger dabei verrutschen (px)
let prop = null, press = null;
export const monthOpen = () => prop != null;

const doneDays = () => tracked((e) => (e.props || []).includes(prop));
function longest(on) {
  let best = 0, n = 0, prev = null;
  for (const k of [...on].sort()) { n = prev && addDays(prev, 1) === k ? n + 1 : 1; best = Math.max(best, n); prev = k; }
  return best;
}

function month(y, m, on) {
  const t = today(), first = (new Date(y, m, 1).getDay() + 6) % 7, len = new Date(y, m + 1, 0).getDate();
  let cells = '';
  for (let d = 1; d <= len; d++) {
    const k = `${y}-${pad(m + 1)}-${pad(d)}`, col = (first + d - 1) % 7, is = on.has(k);
    const l = is && col > 0 && d > 1 && on.has(addDays(k, -1)), r = is && col < 6 && d < len && on.has(addDays(k, 1));
    cells += `<button class="mdy${is ? ' on' : ''}${l ? ' l' : ''}${r ? ' r' : ''}${k === t ? ' td' : ''}" data-mday="${k}" aria-pressed="${is}" aria-label="${fLong(k)}"${k > t ? ' disabled' : ''}${d === 1 ? ` style="grid-column:${first + 1}"` : ''}><span>${d}</span></button>`;
  }
  return `<div class="mpane"><h3>${new Date(y, m, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</h3><div class="mgrid">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((x) => `<em>${x}</em>`).join('')}${cells}</div></div>`;
}

// Zeichnet die Monate neu, die Stelle bleibt. Beim ersten Mal steht der aktuelle Monat da
export function paintMonth() {
  if (!monthOpen() || press) return;
  const on = doneDays(), t = today(), a = parse([...on, sortedKeys()[0] || t].sort()[0]), b = parse(t), box = $('.mpages'), x = box.children.length ? box.scrollLeft : null, n = longest(on);
  const all = [];
  for (let y = a.getFullYear(), m = a.getMonth(); y < b.getFullYear() || (y === b.getFullYear() && m <= b.getMonth()); m === 11 ? (y++, m = 0) : m++) all.push(month(y, m, on));
  box.innerHTML = all.join('');
  box.scrollLeft = x ?? box.scrollWidth;
  $('#mrec').textContent = n ? `Längster Streak: ${n} ${n === 1 ? 'Tag' : 'Tage'}` : 'Noch kein Tag eingetragen';
  arrows();
}
function arrows() {
  const box = $('.mpages'); if (!box) return;
  $('[data-act="mprev"]').disabled = box.scrollLeft < 5;
  $('[data-act="mnext"]').disabled = box.scrollLeft > box.scrollWidth - box.clientWidth - 5;
}

export function openMonth(p) {
  closeMonth(); prop = p;
  const el = document.createElement('div');
  el.id = 'smon';
  el.innerHTML = `<div class="mcard" role="dialog" aria-modal="true" aria-label="${esc(p)}"><div class="mtop"><b>${esc(p)}</b><button class="ib" data-act="mclose" aria-label="Schließen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="mview"><button class="ib" data-act="mprev" aria-label="Monat davor">${ICON_PREV}</button><button class="ib" data-act="mnext" aria-label="Monat danach">${ICON_NEXT}</button><div class="mpages"></div></div>
    <p id="mrec"></p><p class="note">Tag gedrückt halten, um ihn zu ändern.</p></div>`;
  document.body.append(el); document.body.classList.add('smon');
  $('.mpages').addEventListener('scroll', arrows, { passive: true });
  paintMonth();
  $('[data-act="mclose"]').focus({ preventScroll: true });
}
export function closeMonth() {
  if (!monthOpen()) return;
  letGo(); prop = null;
  $('#smon').remove(); document.body.classList.remove('smon');
}

function flip(k) { setProp(k, prop, !doneDays().has(k)); keepScroll(hooks.render); paintMonth(); }

// ---------- Gedrückt halten ----------
function letGo() { if (!press) return; clearTimeout(press.timer); press.b.classList.remove('fill'); press = null; }
document.addEventListener('pointerdown', (e) => {
  letGo();
  const b = e.target.closest?.('[data-mday]'); if (!b || b.disabled || e.button !== 0) return;
  b.classList.add('fill');
  press = { b, x: e.clientX, y: e.clientY, timer: setTimeout(() => { letGo(); navigator.vibrate?.(10); flip(b.dataset.mday); }, FILL) };
});
document.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLIP) letGo(); });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, letGo);
document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('#smon')) e.preventDefault(); });

// Solange das Fenster offen ist, gehören alle Klicks hierher (daneben tippen schließt)
export function handleMonthClick(e) {
  if (!monthOpen()) return false;
  const b = e.target.closest('button'), a = b?.dataset.act;
  if (!e.target.closest('.mcard') || a === 'mclose') closeMonth();
  else if (a === 'mprev' || a === 'mnext') { const box = $('.mpages'); box.scrollBy({ left: (a === 'mnext' ? 1 : -1) * box.clientWidth, behavior: glideOr() }); }
  else if (b?.dataset.mday && e.detail === 0) flip(b.dataset.mday); // Tastatur
  return true;
}
