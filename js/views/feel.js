// Bewertung und Gefühle zu einem Moment, beides freiwillig. Auswahl nur auf der Seite "Über den Tag" unter dem
// Schreibblatt, zugeklappt nur ein Knopf. Wert: { mood 0–10 (0 = keine), emotions[] }

import { MOOD_LABELS } from '../config.js?v=20261222-26';
import { S } from '../store.js?v=20261222-26';
import { moodColor, moodText } from '../scale.js?v=20261222-26';
import { chips } from './today.js?v=20261222-26';
import { $, esc, setOn, toggleIn } from '../util.js?v=20261222-26';

export const feelOf = (n) => ({ mood: n?.mood || 0, emotions: [...(n?.emotions || [])] });
// Zum Speichern im Moment: Leeres wird weggelassen
export const feelFields = (f) => ({ mood: f.mood || undefined, emotions: f.emotions.length ? [...f.emotions] : undefined });
// '7 · Ruhig, Müde', leer ohne Angaben
export const feelText = (n) => [n.mood || '', (n.emotions || []).join(', ')].filter(Boolean).join(' · ');
// Dasselbe mit Farbpunkt, für die Zeitleiste und das Tagebuch
export const feelLine = (n) => feelText(n) ? `<span class="feel">${n.mood ? `<i style="background:${moodColor(n.mood)}"></i>` : ''}${esc(feelText(n))}</span>` : '';

let cur = feelOf(), open = false;
export const feel = () => cur;
export function setFeel(f) { cur = f; open = !!feelText(f); }

const label = () => feelText(cur) || 'Gefühl oder Bewertung hinzufügen';
export function renderFeel() {
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((m) => `<button class="${cur.mood === m ? 'on' : ''}" data-mmood="${m}" aria-pressed="${cur.mood === m}" aria-label="${m} von 10: ${MOOD_LABELS[m]}" style="--c:${moodColor(m)};--t:${moodText(m)}">${m}</button>`).join('');
  // Auch Gefühle, die inzwischen aus den Einstellungen entfernt wurden
  const list = [...new Set([...S.settings.emotions, ...cur.emotions])];
  return `<button class="ftog" data-mact="feel" aria-expanded="${open}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${open ? 'M6 15l6-6 6 6' : 'M6 12h12M12 6v12'}"/></svg><span>${esc(label())}</span></button>
    ${open ? `<div class="fnums" role="group" aria-label="Bewertung">${nums}</div><div class="chips femos" role="group" aria-label="Gefühle">${chips(list, cur.emotions, 'memo')}</div>` : ''}`;
}
export function paintFeel() { const b = $('#feel'); if (b) b.innerHTML = renderFeel(); }

// Gibt true zurück, wenn der Klick hierher gehörte. Nochmal tippen nimmt die Auswahl zurück.
export function handleFeelClick(b) {
  if (b.dataset.mact === 'feel') {
    open = !open;
    document.activeElement?.blur(); // Tastatur zu, sonst verdeckt sie die Auswahl
    paintFeel(); $('.ftog').focus({ preventScroll: true });
    return true;
  }
  if (b.dataset.mmood) {
    const m = +b.dataset.mmood; cur.mood = cur.mood === m ? 0 : m;
    document.querySelectorAll('.fnums button').forEach((x) => setOn(x, +x.dataset.mmood === cur.mood));
  } else if (b.dataset.memo != null) toggleIn(cur.emotions, b.dataset.memo, b);
  else return false;
  $('.ftog span').textContent = label();
  return true;
}
