// Eigener Schreibstrich in den Feldern mit Handschrift (.grow). Buchstaben wie f, l, d ragen nach rechts über ihre
// Breite hinaus, der Strich des Browsers schneidet deshalb hinein und lässt sich nicht verschieben. Unserer steht mit
// Abstand daneben. Die Stelle misst ein unsichtbarer Zwilling, der genauso umbricht wie das Feld.
// Ist Text markiert oder klappt das Messen nicht, übernimmt der Strich des Browsers.

const GAP = 1.5; // Abstand zum Buchstaben (px)
const pen = document.createElement('canvas').getContext('2d');
let field = null, twin = null, bar = null, last = '', text = null, timer = null, pos = null; // pos: Stelle im Feld [x, y]

function off() {
  clearInterval(timer); timer = null; last = ''; text = null;
  field?.classList.remove('own'); twin?.remove(); bar?.remove();
  field = twin = bar = pos = null;
}
function on(t) {
  off(); field = t;
  twin = document.createElement('div'); twin.className = 'twin'; twin.setAttribute('aria-hidden', 'true');
  bar = document.createElement('i'); bar.className = 'pen'; bar.setAttribute('aria-hidden', 'true');
  t.parentElement.append(twin, bar);
  // Manches meldet der Browser nicht (Feld per Code geleert, Schrift erst jetzt geladen)
  timer = setInterval(update, 150);
}
// So weit ragt der letzte Buchstabe über seine Breite hinaus
function overhang(text) {
  const s = getComputedStyle(field); pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  const m = pen.measureText(text.match(/\S*$/)[0].slice(-12));
  return Math.max(0, m.actualBoundingBoxRight - m.width) || 0;
}
// Stelle n im Text: [x von links, Mitte der Zeile] im Feld
function spot(v, n) {
  const a = v[n - 1], b = v[n], o = twin.getBoundingClientRect();
  const box = (i) => { const r = document.createRange(); r.setStart(twin.firstChild, i); r.setEnd(twin.firstChild, i + 1); return [...r.getClientRects()].at(-1); };
  twin.textContent = v;
  let r, x;
  if (b && b !== '\n' && (!a || /\s/.test(a))) { r = box(n); x = r?.left; }                       // vor einem Wort
  else if (a && a !== '\n') { r = box(n - 1); x = r && r.right + (!b || /\s/.test(b) ? overhang(v.slice(0, n)) + GAP : 0); }
  else { // leere Zeile
    const mark = document.createElement('span'); mark.textContent = '\u200b';
    twin.replaceChildren(v.slice(0, n), mark, v.slice(n)); r = mark.getBoundingClientRect(); x = r.left;
  }
  return r?.height ? [Math.min(x - o.left, o.width - 3), r.top - o.top + r.height / 2] : null; // Leerzeichen am Zeilenende stehen sonst draußen
}
// Safari bricht beim Löschen nur die bearbeitete Zeile neu um: Ein Wort, das wieder in die Zeile darüber passt, bleibt
// unten stehen, der Strich ist aber schon oben. Kurz eine andere Breite erzwingt den ganzen Umbruch, zu sehen ist davon nichts.
function rewrap(t) {
  t.style.width = 'calc(100% - 1px)'; void t.offsetWidth;
  t.style.width = ''; void t.offsetWidth;
}
function update() {
  const t = document.activeElement;
  if (t?.tagName !== 'TEXTAREA' || !t.parentElement.classList.contains('grow')) { if (field) off(); return; }
  if (t !== field || !bar.isConnected) on(t);
  const n = t.selectionStart, key = [n, t.selectionEnd, t.clientWidth, document.fonts.status, t.value].join('|');
  if (key === last) return;
  last = key;
  if (t.value !== text) { if (text !== null) rewrap(t); text = t.value; }
  const at = n === t.selectionEnd ? spot(t.value, n) : null;
  pos = at; bar.hidden = !at; t.classList.toggle('own', !!at);
  if (!at) return;
  bar.style.transform = `translate(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px)`;
  bar.getAnimations?.({ subtree: true }).forEach((x) => { x.currentTime = 0; }); // beim Schreiben durchgehend zu sehen
}
// Höhe des Schreibstrichs im Fenster (px von oben) oder null
export function caretY() { update(); return pos && twin.getBoundingClientRect().top + pos[1]; }
document.addEventListener('focusout', off);
for (const e of ['input', 'selectionchange', 'focusin', 'keyup', 'pointerup']) document.addEventListener(e, update);
