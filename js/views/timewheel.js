// Eigenes Zeitrad: Knopf mit der Uhrzeit, darunter klappt eine Karte mit zwei Rädern auf (Stunde, Minute).
// Der Wert steht in einem versteckten Feld ('HH:MM') und wird beim Drehen sofort übernommen.

import { $, pad } from '../util.js?v=20261221-21';

const ROW = 40; // Höhe einer Zeile, wie --row in css/app.css
const wheel = (part, n, label) => `<div class="twcol" data-part="${part}" role="listbox" tabindex="0" aria-label="${label}">${Array.from({ length: n }, (_, i) => `<div role="option" data-i="${i}">${pad(i)}</div>`).join('')}</div>`;

export const timeField = (id, hm) => `<div class="mtime"><span>Uhrzeit</span><input type="hidden" id="${id}" value="${hm}">
  <button class="fld twbtn" type="button" data-tw="${id}" aria-haspopup="dialog" aria-expanded="false" aria-label="Uhrzeit ${hm}">${hm}</button>
  <div class="twback" hidden></div><div class="twcard" role="dialog" aria-label="Uhrzeit wählen" hidden><i></i>${wheel('h', 24, 'Stunde')}<b>:</b>${wheel('m', 60, 'Minute')}</div></div>`;

const card = () => $('.twcard:not([hidden])');
export const timeOpen = () => !!card();
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

function mark(col, i) {
  col.querySelector('.on')?.classList.remove('on');
  col.querySelectorAll('[aria-selected]').forEach((x) => x.removeAttribute('aria-selected'));
  const row = col.children[i]; row.classList.add('on'); row.setAttribute('aria-selected', 'true');
}
function openTime(btn) {
  document.activeElement?.blur(); // Tastatur zu
  const box = btn.parentElement, c = box.querySelector('.twcard'), parts = $('#' + btn.dataset.tw).value.split(':').map(Number);
  c.hidden = box.querySelector('.twback').hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect();
  c.classList.toggle('up', r.bottom + c.offsetHeight + 16 > innerHeight - 80 && r.top - c.offsetHeight > 70);
  c.querySelectorAll('.twcol').forEach((col, k) => { mark(col, parts[k]); col.scrollTop = parts[k] * ROW; });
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
  const row = target.closest('.twcol [data-i]');
  if (row) row.parentElement.scrollTo({ top: row.dataset.i * ROW, behavior: calm() ? 'auto' : 'smooth' });
  else if (!target.closest('.twcard')) closeTime();
  return true;
}
// Scrollen blubbert nicht nach oben, deshalb in der Fangphase
document.addEventListener('scroll', (e) => { if (e.target.classList?.contains('twcol') && timeOpen()) read(e.target); }, true);
