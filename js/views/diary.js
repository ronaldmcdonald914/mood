// Tagebucheintrag auf "Heute": Das Blatt füllt genau den Bildschirm bis zur Navigation. Längerer Text ist
// zugeklappt durch Scrollen zu sehen, wie bei der Zeitleiste. Antippen klappt ganz auf (.open), nach dem Schreiben wieder zu.

import { edges } from './momentlist.js?v=20261222-24';
import { $ } from '../util.js?v=20261222-24';

const LINE = 34, GAP = 28; // GAP: Rand des Blatts unten und etwas Luft bis zur Navigation
let watcher = null, timer = null, pressed = false;
const box = () => $('#nt')?.parentElement;
const isDiary = (t) => t.id === 'nt';

// Höhe des Bildschirms. Kleine Änderungen zählen nicht: In Safari kommt und geht beim Scrollen die Adressleiste
let seen = [0, 0];
function screenHeight() {
  const { clientWidth: w, clientHeight: h } = document.documentElement;
  if (w !== seen[0] || Math.abs(h - seen[1]) > 120) seen = [w, h];
  return seen[1];
}
function fit(m) {
  if (m.classList.contains('open') || !m.clientHeight) return; // clientHeight 0: verdeckt (PIN-Sperre)
  const rest = m.getBoundingClientRect().top + scrollY + $('nav').offsetHeight + GAP; // braucht alles andere auf dem Bildschirm
  m.style.setProperty('--blatt', Math.max(5, Math.floor((screenHeight() - rest) / LINE)) * LINE + 'px'); // ganze Zeilen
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

addEventListener('resize', () => { const m = box(); if (m) fit(m); });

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
document.addEventListener('focusin', (e) => { if (isDiary(e.target)) open(box()); });
