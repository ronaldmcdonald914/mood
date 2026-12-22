// Gemeinsame Helfer für Wischen und Ziehen (views/power.js, sort.js, swipeback.js, timewheel.js, ruler.js).

// Möchte der Nutzer wenig Bewegung? Dann springen statt gleiten.
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
export const glideOr = () => calm() ? 'auto' : 'smooth';

// Seite nicht mitscrollen lassen, solange when() gilt. touch-action allein reicht in Safari nicht.
export function holdScroll(el, when) {
  el?.addEventListener('touchmove', (e) => { if (when() && e.cancelable) e.preventDefault(); }, { passive: false });
}

// Spur des Fingers [[Zeit, Weg], …] der letzten 90 ms und seine Geschwindigkeit beim Loslassen (px pro ms, 0 = lag still)
export const trail = (pts, at, pos) => [...pts.filter(([t]) => at - t < 90), [at, pos]];
export function speed(pts, at) {
  const [t0, a] = pts[0], [t1, b] = pts.at(-1);
  return t1 - t0 > 5 && at - t1 < 60 ? (b - a) / (t1 - t0) : 0;
}
