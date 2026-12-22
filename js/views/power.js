// Energie als Balken von leer bis voll: antippen oder mit dem Finger darüberziehen.
// Beim Ziehen wird nur umgefärbt, gespeichert wird beim Loslassen. Hoch und runter scrollt weiter die Seite.

import { ENERGY_LABELS } from '../config.js?v=20261222-11';
import { changed, ui } from '../draft.js?v=20261222-11';
import { $ } from '../util.js?v=20261222-11';

const MIN = 6; // ab so viel Weg (px) ist es Ziehen statt Tippen
let drag = null, swallow = false;
export const powerBusy = () => !!drag;

export function renderPower() {
  const v = ui.draft.energy;
  return `<div class="blk"><h2>Energie <span id="el">${v ? ENERGY_LABELS[v] : ''}</span></h2><div class="power">${[1, 2, 3, 4, 5].map((e) => `<button class="${e <= v ? 'on' : ''}" style="--e:var(--e${e})" data-energy="${e}" aria-label="Energie ${e}: ${ENERGY_LABELS[e]}" aria-pressed="${v === e}"></button>`).join('')}</div>
  <div class="ends" aria-hidden="true"><span>${ENERGY_LABELS[1]}</span><span>${ENERGY_LABELS[5]}</span></div></div>`;
}
function paint(v) {
  if (!$('.power')) return;
  $('#el').textContent = v ? ENERGY_LABELS[v] : '';
  document.querySelectorAll('.power button').forEach((b) => { const e = +b.dataset.energy; b.classList.toggle('on', e <= v); b.setAttribute('aria-pressed', e === v); });
}
function set(v) { paint(v); if (v !== ui.draft.energy) { ui.draft.energy = v; changed(); } }

// Angetippt: nochmal dieselbe Stufe löscht. Der Klick, der nach dem Ziehen noch kommt, zählt nicht.
export function tapEnergy(e) { if (swallow) { swallow = false; return; } set(ui.draft.energy === e ? 0 : e); }

const stage = (x) => { const r = drag.box.getBoundingClientRect(); return Math.max(1, Math.min(5, Math.ceil((x - r.left) / r.width * 5))); };

document.addEventListener('pointerdown', (e) => {
  if (drag && e.isPrimary === false) return; // zweiter Finger
  swallow = false; drag = null;
  const box = e.target.closest?.('.power');
  if (box && e.button === 0) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, box, touch: e.pointerType !== 'mouse', lock: e.pointerType === 'mouse', v: 0 };
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y);
  // Quer gehört die Bewegung ab dem ersten Moment bis zum Loslassen den Balken, hoch und runter der Seite
  if (!drag.lock) {
    if (dx > dy) drag.lock = true;
    else { if (dy >= MIN) drag = null; return; }
  }
  if (!drag.v) {
    if (dx < MIN) return;
    try { drag.box.setPointerCapture(e.pointerId); } catch (x) { /* Finger schon weg */ }
  }
  const v = stage(e.clientX);
  if (v !== drag.v) { drag.v = v; paint(v); }
});
// Safari fängt sonst mitten im Ziehen an zu scrollen, sobald der Finger etwas nach oben oder unten rutscht,
// und bricht das Ziehen ab. touch-action allein reicht dort nicht. Nach jedem Zeichnen aufrufen.
export function mountPower() {
  $('.power')?.addEventListener('touchmove', (e) => { if (drag?.lock && e.cancelable) e.preventDefault(); }, { passive: false });
}
document.addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const { v, touch, lock } = drag, tap = stage(e.clientX); drag = null;
  if (v) { set(v); swallow = true; }
  else if (touch && lock) { tapEnergy(tap); swallow = true; } // leicht verwackeltes Tippen, der Klick bleibt dann evtl. aus
});
// Trotzdem abgebrochen (Anruf, Systemgeste): zuletzt gezeigte Stufe behalten
document.addEventListener('pointercancel', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const { v } = drag; drag = null;
  if (v) set(v);
});
