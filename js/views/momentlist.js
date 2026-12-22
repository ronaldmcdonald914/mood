// Momente auf "Heute": höchstens die letzten drei Schnipsel sind zu sehen, frühere durch Scrollen in der Zeitleiste.
// Schnipsel sind verschieden hoch, darum wird die Höhe gemessen statt fest vorgegeben.

import { $ } from '../util.js?v=20261222-1';

const MAX = 3, PEEK = 20; // PEEK: so viel lugt vom nächsten älteren hervor (px), damit man sieht, dass da noch was ist
let watcher = null;

// Weiche Kante dort, wo es weitergeht
const edges = (m) => {
  m.classList.toggle('up', m.scrollTop > 2);
  m.classList.toggle('down', m.scrollTop < m.scrollHeight - m.clientHeight - 2);
};
function fit(m, toEnd) {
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
  m.onscroll = () => { if (m.classList.contains('many')) edges(m); };
  fit(m, toEnd);
  watcher = new ResizeObserver(() => fit(m, false)); // Handy gedreht, Schrift geladen, entsperrt
  watcher.observe(m);
  [...m.children].slice(-MAX).forEach((l) => watcher.observe(l));
}
