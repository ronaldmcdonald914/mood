// Bewertung und Gefühle eines Moments als Text oder als farbig unterlegte Schildchen.

import { moodColor, moodText } from '../scale.js?v=20261222-27';
import { esc } from '../util.js?v=20261222-27';

// '7 · Ruhig, Müde', leer ohne Angaben
export const feelText = (n) => [n.mood || '', (n.emotions || []).join(', ')].filter(Boolean).join(' · ');

// Farbe der Gefühle, aus der Bewertungsskala. Eigene Gefühle bekommen die mittlere Farbe
const TONE = { Glücklich: 9, Ruhig: 6, Dankbar: 8, Motiviert: 10, Stolz: 7, Gestresst: 3, Müde: 2, Genervt: 4, Traurig: 1, Einsam: 3 };
// Schildchen für Momente ohne Text
export const tags = (n) => `<span class="tags">${n.mood ? `<span class="tg num1" style="background:${moodColor(n.mood)};color:${moodText(n.mood)}">${n.mood}</span>` : ''}${(n.emotions || []).map((x) => `<span class="tg" style="--c:${moodColor(TONE[x] || 6)}">${esc(x)}</span>`).join('')}</span>`;
