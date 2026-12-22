// Momente auf "Heute": höchstens die letzten drei Schnipsel sind zu sehen, frühere durch Scrollen in der Zeitleiste.
// Auf der Seite "Über den Tag" (.day) füllt die Liste dagegen den freien Platz, die Höhe kommt dort aus css/app.css.
// Schnipsel sind verschieden hoch, darum wird die Höhe gemessen statt fest vorgegeben.

import { $ } from '../util.js?v=20261222-14';

const MAX = 3, PEEK = 20; // PEEK: so viel lugt vom nächsten älteren hervor (px), damit man sieht, dass da noch was ist
let watcher = null;
const away = new WeakSet(); // Listen, die gerade nicht ganz unten stehen
const atEnd = (m) => m.scrollTop >= m.scrollHeight - m.clientHeight - 2;

// Weiche Kante dort, wo es weitergeht
const edges = (m) => {
  m.classList.toggle('up', m.scrollTop > 2);
  m.classList.toggle('down', m.scrollTop < m.scrollHeight - m.clientHeight - 2);
};
function fill(m, toEnd) {
  const n = m.children.length, h = n && m.lastElementChild.getBoundingClientRect().bottom - m.firstElementChild.getBoundingClientRect().top;
  const many = h > m.clientHeight + 1;
  m.classList.toggle('many', many);
  if (!many) { m.classList.remove('up', 'down'); away.delete(m); return; }
  if (toEnd || !away.has(m)) { m.scrollTop = m.scrollHeight; away.delete(m); } // auch wenn das Schreibblatt wächst und die Liste schrumpft
  edges(m);
}
function fit(m, toEnd) {
  if (m.closest('.day')) { fill(m, toEnd); return; }
  const lines = m.children, many = lines.length > MAX;
  const end = toEnd || !m.classList.contains('many') || m.scrollTop >= m.scrollHeight - m.clientHeight - 2;
  m.classList.toggle('many', many);
  if (!many) { m.style.maxHeight = ''; m.classList.remove('up', 'down'); return; }
  const h = lines[lines.length - 1].getBoundingClientRect().bottom - lines[lines.length - MAX].getBoundingClientRect().top;
  if (!h) return; // gerade verdeckt (PIN-Sperre), der Beobachter meldet sich beim Anzeigen
  m.style.maxHeight = h + PEEK + 'px';
  if (end) m.scrollTop = m.scrollHeight;
  edges(m);
}
// Nach jedem Zeichnen der Momente aufrufen. toEnd = zum neuesten springen
export function mountMoments(toEnd) {
  watcher?.disconnect();
  const m = $('#moments'); if (!m) return;
  m.onscroll = () => { if (m.classList.contains('many')) { away[atEnd(m) ? 'delete' : 'add'](m); edges(m); } };
  fit(m, toEnd);
  watcher = new ResizeObserver(() => fit(m, false)); // Handy gedreht, Schrift geladen, entsperrt
  watcher.observe(m);
  [...m.children].slice(-MAX).forEach((l) => watcher.observe(l));
}
