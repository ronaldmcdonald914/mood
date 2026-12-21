// Schreibstrich im Notizbuch. Bei der Handschrift ragen Buchstaben wie f, l, d nach rechts über ihre Breite hinaus,
// der Strich schneidet deshalb in den Buchstaben. Verschieben lässt er sich nicht, also blenden wir ihn am Textende
// aus: beim Tippen immer, danach nur direkt hinter einem Buchstaben. Mitten im Text bleibt er sichtbar.
let typing = false, timer = null;

function update() {
  const t = document.activeElement;
  if (t?.tagName !== 'TEXTAREA' || !t.parentElement.classList.contains('grow')) return;
  const end = t.value.length, last = t.value.slice(-1);
  const hide = t.selectionStart === end && t.selectionEnd === end && !!last && last !== '\n' && (typing || last !== ' ');
  t.classList.toggle('nocaret', hide);
}
document.addEventListener('input', () => { typing = true; clearTimeout(timer); timer = setTimeout(() => { typing = false; update(); }, 700); update(); });
for (const e of ['selectionchange', 'focusin']) document.addEventListener(e, update);
