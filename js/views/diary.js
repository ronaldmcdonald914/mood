// Tagebucheintrag auf "Heute": Zugeklappt sind höchstens sechs Zeilen zu sehen, der Rest durch Scrollen wie bei der
// Zeitleiste. Antippen klappt das Blatt ganz auf (.open), nach dem Schreiben klappt es wieder zu.
// Beim Schreiben scrollt die Seite mit, damit die Zeile mit dem Schreibstrich nie hinter der Tastatur verschwindet.

import { caretY } from './caret.js?v=20261222-22';
import { edges } from './momentlist.js?v=20261222-22';
import { $ } from '../util.js?v=20261222-22';

const LINE = 34;
let watcher = null, timer = null, pressed = false;
const box = () => $('#nt')?.parentElement;
const isDiary = (t) => t.id === 'nt';

function fit(m) {
  if (m.classList.contains('open') || !m.clientHeight) return; // clientHeight 0: verdeckt (PIN-Sperre)
  const was = m.classList.contains('many'), many = m.scrollHeight > m.clientHeight + 1;
  m.classList.toggle('many', many);
  if (!many) { m.classList.remove('up', 'down'); return; }
  if (!was) m.scrollTop = m.scrollHeight; // zuletzt Geschriebenes zeigen
  edges(m);
}
// Nach jedem Zeichnen von "Heute" aufrufen
export function mountDiary() {
  clearTimeout(timer); watcher?.disconnect();
  const m = box(); if (!m) return;
  m.onscroll = () => { if (m.classList.contains('many')) edges(m); };
  fit(m);
  watcher = new ResizeObserver(() => fit(m)); // Handy gedreht, Schrift geladen, entsperrt
  watcher.observe(m); watcher.observe(m.firstElementChild);
}

// Aufklappen: Die angetippte Zeile bleibt unter dem Finger
function open(m) {
  clearTimeout(timer);
  if (m.classList.contains('open')) return;
  const top = m.getBoundingClientRect().top - m.scrollTop;
  m.classList.remove('many', 'up', 'down'); m.classList.add('open');
  scrollBy(0, m.getBoundingClientRect().top - top);
}
// Zuklappen: Was darunter steht, bleibt an seinem Platz. Ist das Ende nicht zu sehen, rückt es ins Bild.
function close() {
  clearTimeout(timer);
  const m = box();
  if (!m?.classList.contains('open') || document.activeElement === m.firstElementChild) return;
  const end = Math.min(m.getBoundingClientRect().bottom, innerHeight - $('nav').offsetHeight - LINE);
  m.classList.remove('open'); fit(m);
  scrollBy(0, m.getBoundingClientRect().bottom - end);
}
// Erst zuklappen, wenn der Tipp angekommen ist. Sonst rutscht der angetippte Knopf unter dem Finger weg.
const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (!pressed) close(); }, 350); };
document.addEventListener('pointerdown', () => { pressed = true; }, true);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { pressed = false; if (box()?.classList.contains('open')) later(); }, true);
document.addEventListener('click', close, true);
document.addEventListener('focusout', (e) => { if (isDiary(e.target)) later(); });

// ---------- Mitscrollen ----------
function follow() {
  const t = document.activeElement, y = /^(nt|mtext)$/.test(t?.id) ? caretY() : null;
  if (y == null) return;
  const v = window.visualViewport, h = v?.height ?? innerHeight, from = v?.offsetTop ?? 0;
  const keyboard = innerHeight - h > 120; // sonst verdeckt die Navigation den unteren Rand
  const bottom = from + h - (keyboard ? 0 : $('nav').offsetHeight) - LINE * 1.5, top = from + $('header').offsetHeight + LINE;
  if (y > bottom) scrollBy(0, y - bottom); else if (y < top) scrollBy(0, y - top);
}
const soon = () => requestAnimationFrame(follow); // erst, wenn das Feld mitgewachsen ist
document.addEventListener('input', soon);
document.addEventListener('focusin', (e) => { if (isDiary(e.target)) open(box()); });
window.visualViewport?.addEventListener('resize', soon); // Tastatur geht auf
