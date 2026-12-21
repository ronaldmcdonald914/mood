// "Mit wem?": kleine Karte unter der angetippten Eigenschaft mit der Namensliste.
//
// Bedienung am Chip: tippen = an (öffnet die Karte) oder aus. Tippen auf die Namen bzw. das "+"
// im Chip oder langes Drücken auf den Chip öffnet die Karte wieder.
//
// Alle Aktivitäten teilen sich einen Namensvorrat, aber jede hat ihre eigene Reihenfolge
// (häufigste zuerst). "Alleine" ist ein Name wie jeder andere und rückt genauso nach oben.
// Gespeichert wird ein Text pro Eigenschaft: who['Gym'] = 'Lena, Max' oder 'Alleine'.

import { ALONE, NEVER_ALONE } from '../config.js?v=20261221-10';
import { S, knownNames, rememberPerson } from '../store.js?v=20261221-10';
import { changed, ui } from '../draft.js?v=20261221-10';
import { moodColor } from '../scale.js?v=20261221-10';
import { $, esc, splitNames } from '../util.js?v=20261221-10';

const MAX = 5; // so viele Namen ohne "weitere"
const HOLD = 450; // so lange drücken (ms) zählt als langes Drücken
const NAV = 80; // Platz für die Navigation unten
let prop = null, all = false, above = false;

export const asksWho = (p) => (S.settings.who || []).includes(p);
export const peopleOpen = () => prop != null;
const chosen = (p, d = ui.draft) => splitNames((d.who || {})[p] || '');
const chip = () => document.querySelector(`#app [data-prop="${CSS.escape(prop)}"]`);

// Inhalt des Eigenschaften-Chips: "Telefoniert Lena, Max +1", ohne Namen "Telefoniert +"
export function chipText(p, d) {
  if (!d.props.includes(p) || !asksWho(p)) return esc(p);
  const l = chosen(p, d);
  return `${esc(p)}<span class="whos">${l.length ? esc(l.slice(0, 2).join(', ')) + (l.length > 2 ? ' +' + (l.length - 2) : '') : '+'}</span>`;
}

// Das Eingabefeld ist ein Suchfeld und enthält nirgends das Wort "Name", sonst bietet Safari
// die eigenen Kontaktdaten zum Ausfüllen an (autocomplete="off" allein ignoriert Safari).
function draw() {
  const sel = chosen(prop), row = (x) => `<button class="pers${sel.includes(x) ? ' on' : ''}" data-pers="${esc(x)}" aria-pressed="${sel.includes(x)}"><i></i><span>${esc(x)}</span></button>`;
  const names = knownNames(prop, ui.draft);
  const few = names.filter((x, i) => i < MAX || sel.includes(x));
  const shown = all || names.length - few.length < 2 ? names : few; // "1 weitere" lohnt sich nicht
  const more = names.length - shown.length;
  // Noch nie alleine gemacht: "Alleine" steht unten bereit, außer wo es keinen Sinn ergibt
  const alone = !names.includes(ALONE) && (sel.includes(ALONE) || !NEVER_ALONE.includes(prop));
  $('#who').innerHTML = `<div class="plist">${shown.map(row).join('')}
    ${more ? `<button class="pers more" data-pact="all"><i></i><span>${more} weitere</span></button>` : ''}${alone ? row(ALONE) : ''}</div>
    <form class="pers" id="pform"><i></i><input id="pnew" type="search" name="search" maxlength="60" placeholder="Neue Person" aria-label="Neue Person" autocomplete="off" autocapitalize="words" enterkeyhint="done"></form>`;
}
// Auswahl in Karte und Chip anzeigen, ohne die Liste neu aufzubauen
function sync() {
  const sel = chosen(prop);
  document.querySelectorAll('#who [data-pers]').forEach((b) => { const on = sel.includes(b.dataset.pers); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const c = chip(); if (c) c.innerHTML = chipText(prop, ui.draft);
  place();
}
// Karte an den Chip setzen (Seitenkoordinaten, damit sie beim Scrollen mitgeht)
function place() {
  const c = chip(); if (!c) return;
  const r = c.getBoundingClientRect(), w = $('#who');
  w.style.left = Math.max(16, Math.min(r.left, document.documentElement.clientWidth - w.offsetWidth - 16)) + 'px';
  w.style.top = scrollY + (above ? r.top - w.offsetHeight - 8 : r.bottom + 8) + 'px';
}

function setPerson(name, on) {
  const who = ui.draft.who;
  rememberPerson(name, on); // bleibt in der Liste, auch wenn er wieder abgewählt wird
  // "Alleine" und andere Personen schließen sich aus
  const l = chosen(prop).filter((x) => x !== name && !(on && (name === ALONE || x === ALONE)));
  if (on) l.push(name);
  if (l.length) who[prop] = l.join(', '); else delete who[prop];
  changed();
}
// Getippte Namen übernehmen; bekannte Namen werden ausgewählt statt doppelt angelegt
function takeNames() {
  const i = $('#pnew'), names = i ? splitNames(i.value) : [];
  if (!names.length) return;
  for (const raw of names) {
    const known = knownNames(prop, ui.draft);
    setPerson(known.includes(raw) ? raw : known.find((x) => x.toLowerCase() === raw.toLowerCase()) || raw, true);
  }
  const typing = document.activeElement === i;
  draw(); sync();
  if (typing) $('#pnew').focus({ preventScroll: true });
}

export function openPeople(p) {
  prop = p; all = false;
  Object.values(ui.draft.who).flatMap(splitNames).forEach((x) => rememberPerson(x)); // ältere Einträge
  const w = $('#who');
  w.style.setProperty('--c', ui.draft.mood ? moodColor(ui.draft.mood) : 'var(--ink)');
  w.setAttribute('aria-label', p + ', mit wem?');
  draw();
  // Unten kein Platz: nach oben klappen, wenn dort genug ist
  const r = chip().getBoundingClientRect(), h = w.offsetHeight + 16;
  above = r.bottom + h > innerHeight - NAV && r.top - h > 60;
  sync();
  document.body.classList.add('picking');
  const over = w.getBoundingClientRect().bottom + 12 - (innerHeight - NAV);
  if (!above && over > 0) scrollBy({ top: over, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  // Tastatur nur öffnen, wenn es noch nichts zum Antippen gibt
  if (!w.querySelector('[data-pers]')) $('#pnew').focus({ preventScroll: true });
}
export function closePeople() {
  if (prop == null) return;
  takeNames();
  const c = chip(), back = $('#who').contains(document.activeElement);
  if (back) document.activeElement.blur();
  document.body.classList.remove('picking');
  prop = null;
  // Nach dem Ausblenden nach oben setzen, sonst verlängert die unsichtbare Karte andere Ansichten
  setTimeout(() => { if (prop == null) $('#who').style.top = '0'; }, 260);
  if (back) c?.focus({ preventScroll: true });
}

// Eigenschaft an- oder ausschalten. Beim Ausschalten merken wir uns die Namen, falls es ein Versehen war.
function setProp(p, on) {
  const d = ui.draft, b = document.querySelector(`#app [data-prop="${CSS.escape(p)}"]`);
  d.props = d.props.filter((x) => x !== p);
  if (on) { d.props.push(p); if (ui.whoMemo[p]) d.who[p] = ui.whoMemo[p]; }
  else { if (d.who[p]) ui.whoMemo[p] = d.who[p]; else delete ui.whoMemo[p]; delete d.who[p]; }
  b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.innerHTML = chipText(p, d);
  changed();
}
// Tipp auf den Chip; edit = auf die Namen bzw. das "+"
export function tapProp(p, edit) {
  const on = ui.draft.props.includes(p);
  if (on && !edit) { setProp(p, false); return; }
  if (!on) setProp(p, true);
  openPeople(p);
}

// ---------- Langes Drücken auf den Chip ----------
let press = null, held = false;
const endPress = () => { clearTimeout(press?.timer); press = null; };
export function pressStart(e) {
  held = false; endPress();
  const b = e.isPrimary && e.button === 0 && prop == null && e.target.closest?.('#app [data-prop]');
  if (!b || !asksWho(b.dataset.prop)) return;
  const p = b.dataset.prop;
  press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { press = null; held = true; if (!ui.draft.props.includes(p)) setProp(p, true); openPeople(p); }, HOLD) };
}
export function pressMove(e) { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) endPress(); }
export const pressEnd = endPress;
// Der Klick beim Loslassen nach langem Drücken zählt nicht
export function wasHeld() { const h = held; held = false; return h; }
export const pressing = () => !!press || held;

const hit = (el, e) => { const r = el?.getBoundingClientRect(); return !!r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
// Gibt true zurück, wenn der Klick zur Karte gehörte. Klicks daneben schließen sie,
// ein Klick auf den eigenen Chip schaltet die Eigenschaft wieder aus.
export function handlePeopleClick(e) {
  const target = e.target;
  if (prop == null) return false;
  if (target.id === 'pnew') return true;
  const b = target.closest('#who button');
  if (!b) {
    if (target.closest('#who')) return true;
    const p = prop, c = chip(), off = target.id === 'whoback' && hit(c, e) && !hit(c.querySelector('.whos'), e);
    closePeople();
    if (off) setProp(p, false);
    return target.id === 'whoback';
  }
  const { pers, pact } = b.dataset;
  const on = !b.classList.contains('on');
  takeNames(); // angefangenen Namen nicht verlieren
  if (pact === 'all') { all = true; draw(); }
  else setPerson(pers, on);
  sync();
  return true;
}
// Blaue Taste der Tastatur: Namen übernehmen und fertig. Mehrere Namen gehen mit Komma.
export function handlePeopleForm() { closePeople(); }
export function handlePeopleInput(t) { if (t.value.includes(',')) takeNames(); }
// Feld verlassen: erst nach dem Klick übernehmen, damit nichts unter dem Finger verrutscht
export function handlePeopleChange(t) { setTimeout(() => { if (t.isConnected && document.activeElement !== t) takeNames(); }, 200); }
