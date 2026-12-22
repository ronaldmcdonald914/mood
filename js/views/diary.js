// Tagebucheintrag auf "Heute": Das Blatt füllt genau den Bildschirm bis zur Navigation. Es bleibt immer
// gleich groß, längerer Text scrollt darin wie bei der Zeitleiste. Beim Schreiben bleibt die Zeile im Blatt zu sehen.

import { caretY } from './caret.js?v=20261222-27';
import { edges } from './momentlist.js?v=20261222-27';
import { $ } from '../util.js?v=20261222-27';

const LINE = 34, GAP = 28; // GAP: Rand des Blatts unten und etwas Luft bis zur Navigation
let watcher = null;
const box = () => $('#nt')?.parentElement;

// Höhe des Bildschirms. Kleine Änderungen zählen nicht: In Safari kommt und geht beim Scrollen die Adressleiste
let seen = [0, 0];
function screenHeight() {
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  if (w !== seen[0] || Math.abs(h - seen[1]) > 120) seen = [w, h];
  return seen[1];
}
function fit(m) {
  if (!m.clientHeight) return; // verdeckt (PIN-Sperre)
  const rest = m.getBoundingClientRect().top + scrollY + $('nav').offsetHeight + GAP; // braucht alles andere auf dem Bildschirm
  m.style.setProperty('--blatt', Math.max(5, Math.floor((screenHeight() - rest) / LINE)) * LINE + 'px'); // ganze Zeilen
  const was = m.classList.contains('many'), many = m.scrollHeight > m.clientHeight + 1;
  m.classList.toggle('many', many);
  if (!many) { m.classList.remove('up', 'down'); return; }
  if (!was && !m.contains(document.activeElement)) m.scrollTop = m.scrollHeight; // zuletzt Geschriebenes zeigen
  edges(m);
}
// Nach jedem Zeichnen von "Heute" aufrufen
export function mountDiary() {
  watcher?.disconnect();
  const m = box(); if (!m) return;
  m.onscroll = () => { if (m.classList.contains('many')) edges(m); };
  fit(m);
  watcher = new ResizeObserver(() => fit(m)); // Handy gedreht, Schrift geladen, entsperrt
  watcher.observe(m); watcher.observe(m.firstElementChild);
}

addEventListener('resize', () => { const m = box(); if (m) fit(m); });

// Beim Schreiben: nur das Blatt scrollt, nicht die Seite
document.addEventListener('input', (e) => {
  if (e.target.id !== 'nt') return;
  requestAnimationFrame(() => { // erst, wenn das Feld mitgewachsen ist
    const m = box(), y = caretY(); if (!m || y == null) return;
    const at = y - m.getBoundingClientRect().top, room = LINE * 1.5;
    if (at > m.clientHeight - room) m.scrollTop += at - m.clientHeight + room;
    else if (at < room) m.scrollTop += at - room;
  });
});
