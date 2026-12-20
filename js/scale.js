// Farben und Gesichter zur Bewertungsskala.

// CSS-Farbe für eine Bewertung (auch für Durchschnitte, wird gerundet)
export const moodColor = (m) => 'var(--c' + Math.min(10, Math.max(1, Math.round(m))) + ')';
// Textfarbe, die auf der Bewertungsfarbe gut lesbar ist
export const moodText = (m) => { m = Math.round(m); return m >= 5 && m <= 8 ? '#16171a' : '#fff'; };

// Gesicht als SVG: Der Mund geht mit der Bewertung von traurig zu fröhlich
export function face(m) {
  if (!m) {
    return '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" style="fill:none;stroke:var(--line);stroke-width:2;stroke-dasharray:3 3"/><circle cx="14.5" cy="16" r="2" style="fill:var(--line)"/><circle cx="25.5" cy="16" r="2" style="fill:var(--line)"/><path d="M14 26H26" style="fill:none;stroke:var(--line);stroke-width:2.3;stroke-linecap:round"/></svg>';
  }
  const k = (m - 5.5) * 1.9, y = 26 - k * 0.35, f = moodText(m);
  return `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" style="fill:${moodColor(m)}"/><circle cx="14.5" cy="16" r="2" style="fill:${f}"/><circle cx="25.5" cy="16" r="2" style="fill:${f}"/><path d="M13 ${y.toFixed(1)}Q20 ${(y + k).toFixed(1)} 27 ${y.toFixed(1)}" style="fill:none;stroke:${f};stroke-width:2.3;stroke-linecap:round"/></svg>`;
}
