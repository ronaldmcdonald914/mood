// Zerrissene Papierschnipsel für die Zeitleiste "Über den Tag" (Heute und Seite zum Nachtragen).
// Die Risse werden aus der id des Moments berechnet: Sie sehen bei jedem Zeichnen gleich aus,
// und die Unterkante eines Schnipsels passt zur Oberkante des nächsten.

import { tags } from './tags.js?v=20261222-27';
import { esc } from '../util.js?v=20261222-27';

const INSET = 8; // so weit liegt ein Riss im Mittel innerhalb des Schnipsels (px)

// Zufallszahlen 0–1, bei gleichem Text immer dieselben
function dice(text) {
  let s = 7;
  for (const c of text) s = (s * 31 + c.charCodeAt(0)) % 2147483647;
  s = s || 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}
// Risskante als Punkte [x in %, y in px]
function edge(id) {
  const r = dice(id), pts = []; r(); r();
  let y = 0;
  for (let x = 0; x < 100; x += 0.9 + r() * 1.7) { y = Math.max(-5, Math.min(5, y + (r() - 0.5) * 5.2)); pts.push([x, y]); }
  return [...pts, [100, y]];
}
// top/bottom = id der Kante, top null = glatte Oberkante. d = Einzug, damit an den Rissen helle Fasern stehen bleiben
function shape(top, bottom, d) {
  const a = top ? edge(top).map(([x, y]) => `${x.toFixed(1)}% ${(INSET + y + d).toFixed(1)}px`) : ['0% 0px', '100% 0px'];
  const b = edge(bottom).reverse().map(([x, y]) => `${x.toFixed(1)}% calc(100% - ${(INSET - y + d).toFixed(1)}px)`);
  return `clip-path:polygon(${[...a, ...b].join(',')})`;
}
// Papier hinter dem Text. Eigene Ebene, damit der Schatten beim Tippen nicht jedes Mal neu berechnet wird.
export const paper = (top, bottom) => `<span class="torn" aria-hidden="true"><i style="${shape(top, bottom, 0)}"></i><i style="${shape(top, bottom, 2.2)}"></i></span>`;

// Inhalt einer Zeile der Zeitleiste: Uhrzeit, Punkt (CSS), Schnipsel. Leicht schief, je nach id.
// Ein Moment ohne Text hat kein Papier, sondern nur seine Schildchen (Bewertung, Gefühle). extra = Zusatz (Löschen),
// info = Angaben unter dem Text
export function snippet(list, i, hm, extra = '', info = '') {
  const n = list[i], r = dice(n.id); r(); r();
  const tilt = `transform:translateX(${(r() * 4).toFixed(1)}px) rotate(${((r() - 0.5) * 1.1).toFixed(2)}deg)`;
  if (!n.text) return `<span class="bm">${hm}</span><span class="pin1" style="${tilt}">${tags(n)}${extra}</span>`;
  return `<span class="bm">${hm}</span><span class="scrap" style="${tilt}">${paper(i ? list[i - 1].id : null, list[i + 1] ? n.id : 'neu')}<span class="bt">${esc(n.text)}</span>${info}${extra}</span>`;
}
