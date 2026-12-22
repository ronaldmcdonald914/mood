// Energie als Balken von leer bis voll: antippen oder mit dem Finger darüberziehen.
// Beim Ziehen wird nur umgefärbt, gespeichert wird beim Loslassen. Hoch und runter scrollt weiter die Seite (touch-action in css/app.css).

import { ENERGY_LABELS } from '../config.js?v=20261222-4';
import { changed, ui } from '../draft.js?v=20261222-4';
import { $ } from '../util.js?v=20261222-4';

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

document.addEventListener('pointerdown', (e) => {
  if (drag) return; // zweiter Finger
  swallow = false;
  const box = e.target.closest?.('.power');
  if (box && e.button === 0) drag = { id: e.pointerId, x: e.clientX, box, v: 0 };
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.v) {
    if (Math.abs(e.clientX - drag.x) < MIN) return;
    try { drag.box.setPointerCapture(e.pointerId); } catch (x) { /* Finger schon weg */ }
  }
  const r = drag.box.getBoundingClientRect(), v = Math.max(1, Math.min(5, Math.ceil((e.clientX - r.left) / r.width * 5)));
  if (v !== drag.v) { drag.v = v; paint(v); }
});
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const { v } = drag; drag = null;
  if (!v) return;
  swallow = true;
  if (t === 'pointerup') set(v); else paint(ui.draft.energy); // abgebrochen: alter Stand
});
