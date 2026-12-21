// Eigenes Zeitrad: Knopf mit der Uhrzeit, darunter klappt eine Karte mit zwei Rädern auf (Stunde, Minute).
// Die Räder laufen endlos: Die Zahlen stehen oft hintereinander, und sobald das Rad ruht, springt es
// unsichtbar zur selben Zahl in der Mitte zurück.
// Der Wert steht in einem versteckten Feld ('HH:MM') und wird beim Drehen sofort übernommen.

import { $, pad } from '../util.js?v=20261221-22';

const ROW = 40; // Höhe einer Zeile, wie --row in css/app.css
const ROWS = 960; // Zeilen pro Rad, teilbar durch 24 und 60; die Hälfte davon ist wieder eine 00
const wheel = (part, n, label) => `<div class="twcol" data-part="${part}" data-n="${n}" role="spinbutton" tabindex="0" aria-valuemin="0" aria-valuemax="${n - 1}" aria-label="${label}"></div>`;
const fill = (col) => { if (!col.children.length) col.innerHTML = Array.from({ length: ROWS }, (_, k) => `<div data-k="${k}" aria-hidden="true">${pad(k % col.dataset.n)}</div>`).join(''); };

export const timeField = (id, hm) => `<div class="mtime"><span>Uhrzeit</span><input type="hidden" id="${id}" value="${hm}">
  <button class="fld twbtn" type="button" data-tw="${id}" aria-haspopup="dialog" aria-expanded="false" aria-label="Uhrzeit ${hm}">${hm}</button>
  <div class="twback" hidden></div><div class="twcard" role="dialog" aria-label="Uhrzeit wählen" hidden><i></i>${wheel('h', 24, 'Stunde')}<b>:</b>${wheel('m', 60, 'Minute')}</div></div>`;

const card = () => $('.twcard:not([hidden])');
export const timeOpen = () => !!card();
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

function mark(col, i) {
  col.querySelector('.on')?.classList.remove('on');
  col.children[i].classList.add('on');
  col.setAttribute('aria-valuenow', i % col.dataset.n);
}
// Auf Zeile i stellen, ohne Bewegung
function put(col, i) { mark(col, i); col.scrollTop = i * ROW; }
// Zurück zur Mitte, aber nur wenn das Rad ruht und kein Finger darauf liegt (sonst ruckelt es auf dem iPhone)
let touching = false, rest = null;
const recenter = () => {
  if (touching) return;
  card()?.querySelectorAll('.twcol').forEach((col) => {
    const i = Math.round(col.scrollTop / ROW), mid = ROWS / 2 + i % col.dataset.n;
    if (Math.abs(i - mid) >= ROWS / 8 && Math.abs(col.scrollTop - i * ROW) < 1) put(col, mid);
  });
};
const waitRest = () => { clearTimeout(rest); rest = setTimeout(recenter, 200); };
function openTime(btn) {
  document.activeElement?.blur(); // Tastatur zu
  const box = btn.parentElement, c = box.querySelector('.twcard'), parts = $('#' + btn.dataset.tw).value.split(':').map(Number);
  c.hidden = box.querySelector('.twback').hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect();
  c.classList.toggle('up', r.bottom + c.offsetHeight + 16 > innerHeight - 80 && r.top - c.offsetHeight > 70);
  c.querySelectorAll('.twcol').forEach((col, k) => { fill(col); put(col, ROWS / 2 + parts[k]); });
}
export function closeTime() {
  const c = card(); if (!c) return;
  c.querySelectorAll('.twcol').forEach(read); // Rad dreht evtl. noch
  const box = c.parentElement, btn = box.querySelector('.twbtn');
  c.hidden = box.querySelector('.twback').hidden = true;
  btn.setAttribute('aria-expanded', 'false'); btn.focus({ preventScroll: true });
}
// Zeile in der Mitte des Rads übernehmen
function read(col) {
  const i = Math.max(0, Math.min(col.children.length - 1, Math.round(col.scrollTop / ROW)));
  if (col.children[i].classList.contains('on')) return;
  mark(col, i);
  const box = col.closest('.mtime'), hm = [...box.querySelectorAll('.twcol .on')].map((x) => x.textContent).join(':');
  box.querySelector('input').value = hm;
  const btn = box.querySelector('.twbtn'); btn.textContent = hm; btn.setAttribute('aria-label', 'Uhrzeit ' + hm);
}
// Gibt true zurück, wenn der Klick zum Zeitrad gehörte. Klicks daneben schließen nur die Karte.
export function handleTimeClick(target) {
  const btn = target.closest('[data-tw]');
  if (!timeOpen()) { if (btn) openTime(btn); return !!btn; }
  const row = target.closest('.twcol [data-k]');
  if (row) row.parentElement.scrollTo({ top: row.dataset.k * ROW, behavior: calm() ? 'auto' : 'smooth' });
  else if (!target.closest('.twcard')) closeTime();
  return true;
}
// Scrollen blubbert nicht nach oben, deshalb in der Fangphase
document.addEventListener('scroll', (e) => { if (e.target.classList?.contains('twcol') && timeOpen()) { read(e.target); waitRest(); } }, true);
document.addEventListener('touchstart', () => { touching = true; }, { passive: true });
for (const t of ['touchend', 'touchcancel']) document.addEventListener(t, (e) => { touching = e.touches.length > 0; if (timeOpen()) waitRest(); }, { passive: true });
