// Farben zur Bewertungsskala.

// CSS-Farbe für eine Bewertung (auch für Durchschnitte, wird gerundet)
export const moodColor = (m) => 'var(--c' + Math.min(10, Math.max(1, Math.round(m))) + ')';
// Textfarbe, die auf der Bewertungsfarbe gut lesbar ist
export const moodText = (m) => { m = Math.round(m); return m >= 3 && m <= 9 ? '#2a201a' : '#fff'; };
