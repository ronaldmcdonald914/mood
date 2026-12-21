// Bewertung als Lineal: Die Skala von 1 bis 10 wird unter einer festen Nadel durchgeschoben.
// Schwung und Einrasten macht der Browser selbst. Antippen einer Zahl geht auch.
// Gespeichert wird erst, wenn das Lineal ruht, sonst gingen unterwegs die ausgewählten Gründe verloren.

import { MOOD_LABELS } from '../config.js?v=20261221-37';
import { ui } from '../draft.js?v=20261221-37';
import { moodColor } from '../scale.js?v=20261221-37';
import { $ } from '../util.js?v=20261221-37';

const STEP = 62;   // Abstand zweier Zahlen, wie --step in css/app.css
const START = 5;   // hier steht das Lineal, solange nichts bewertet ist

const label = (m) => m ? MOOD_LABELS[m] : 'Schieben oder tippen';
// Striche einer Zahl: ein langer in der Mitte, zu den Nachbarn hin kurze
const ticks = (m) => {
  let s = '';
  for (let t = m === 1 ? 0 : -4; t <= (m === 10 ? 0 : 5); t++) s += `<path d="M${(31 + t * STEP / 10).toFixed(1)} 0v${t === 0 ? 18 : t === 5 ? 12 : 7}"${t ? ' class="s"' : ''}/>`;
  return `<svg viewBox="0 0 62 20" aria-hidden="true">${s}</svg>`;
};

export function renderRuler() {
  const v = ui.draft.mood;
  return `<div class="rate${v ? '' : ' open'}" style="--c:${v ? moodColor(v) : 'var(--mut)'}"><h2 id="rh">Wie war dein Tag? <span id="ml">${label(v)}</span></h2>
  <div class="ruler"><div class="rscroll" role="group" aria-labelledby="rh">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((m) => `<button class="num${v === m ? ' on' : ''}" data-mood="${m}" aria-pressed="${v === m}" aria-label="${m} von 10: ${MOOD_LABELS[m]}"><b>${m}</b>${ticks(m)}</button>`).join('')}</div></div></div>`;
}

let onSet = () => {}, byHand = false, touching = false, live = 0, rest = null, watcher = null;
const box = () => $('.rscroll');
export const rulerBusy = () => byHand;

function paint(m) {
  const r = $('.rate'); if (!r) return;
  r.classList.toggle('open', !m);
  r.style.setProperty('--c', m ? moodColor(m) : 'var(--mut)');
  if ($('#ml').textContent !== label(m)) $('#ml').textContent = label(m);
  r.querySelectorAll('.num').forEach((b) => { const on = +b.dataset.mood === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
const place = () => { const b = box(); if (b && !byHand) b.scrollLeft = ((ui.draft.mood || START) - 1) * STEP; };
// Nach jedem Zeichnen aufrufen. Der Beobachter stellt das Lineal auch nach Sperre und Drehen des Handys richtig hin.
export function mountRuler() {
  watcher?.disconnect(); byHand = false; live = 0; clearTimeout(rest);
  const b = box(); if (!b) return;
  place();
  watcher = new ResizeObserver(place); watcher.observe(b);
}
// Lineal ruht (oder die App wird verlassen): Wert übernehmen
function settle() {
  clearTimeout(rest);
  const m = live; byHand = false; live = 0;
  if (m) onSet(m);
}
const wait = () => { clearTimeout(rest); rest = setTimeout(() => { if (!touching) settle(); }, 140); };

// Zahl angetippt
export function chooseMood(m) {
  clearTimeout(rest); byHand = false; live = 0;
  paint(m); onSet(m);
  box()?.scrollTo({ left: (m - 1) * STEP, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
}

export function initRuler(set) {
  onSet = set;
  const mine = (e) => !!e.target.closest?.('.rscroll');
  document.addEventListener('touchstart', (e) => { if (mine(e)) byHand = touching = true; }, { passive: true });
  for (const t of ['touchend', 'touchcancel']) document.addEventListener(t, (e) => { if (touching && !e.touches.length) { touching = false; wait(); } }, { passive: true });
  document.addEventListener('wheel', (e) => { if (mine(e) && e.deltaX) { byHand = true; wait(); } }, { passive: true });
  document.addEventListener('scroll', (e) => {
    if (!byHand || !e.target.classList?.contains('rscroll')) return;
    const m = Math.max(1, Math.min(10, Math.round(e.target.scrollLeft / STEP) + 1));
    if (m !== live) { live = m; paint(m); }
    wait();
  }, true);
  // Woanders getippt oder App verlassen, während es noch ausläuft
  document.addEventListener('pointerdown', (e) => { if (byHand && !mine(e)) settle(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && byHand) settle(); }, true);
  addEventListener('pagehide', () => { if (byHand) settle(); }, true);
}
