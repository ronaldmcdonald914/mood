// Ansicht "Heute": einen Tag bewerten und beschreiben.

import { ENERGY_LABELS, tier } from '../config.js?v=20261222-3';
import { S, notesOf } from '../store.js?v=20261222-3';
import { ui } from '../draft.js?v=20261222-3';
import { asksWho, chipText } from './people.js?v=20261222-3';
import { moodColor } from '../scale.js?v=20261222-3';
import { renderRuler } from './ruler.js?v=20261222-3';
import { paper, snippet } from './torn.js?v=20261222-3';
import { addDays, esc, fLong, hours, today } from '../util.js?v=20261222-3';

const ICON_SEND = '<svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 16-2.5-6.5z"/><path d="M11.5 13.5L20 4"/></svg>';
export const time = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

// Momente als Papierschnipsel an der Zeitleiste; ein Tipp auf einen zeigt "Löschen"
export const renderMoments = (date) => notesOf(date).map((n, i, all) => `<button class="line${ui.noteArm === n.id ? ' arm' : ''}" data-note="${n.id}">${snippet(all, i, time(n.t), ui.noteArm === n.id ? `<b data-ndel="${n.id}">Löschen</b>` : '')}</button>`).join('');

// spellcheck="false" in den Feldern: keine roten Punkte unter Wörtern, die Autokorrektur bleibt an.
// Textfeld, das mit dem Text wächst: data-v füllt einen unsichtbaren Zwilling (.grow in css/app.css)
const grow = (field, value) => `<div class="grow" data-v="${esc(value)}">${field}</div>`;

const ICON_PREV = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

// Auswahl-Chips; field = Name des data-Attributs (rsn, emo …)
export const chips = (list, selected, field) => list.map((x) => {
  const on = selected.includes(x);
  return `<button class="chip${on ? ' on' : ''}" data-${field}="${esc(x)}" aria-pressed="${on}">${esc(x)}</button>`;
}).join('');

// Eigenschaften-Chips; bei "mit wem?"-Eigenschaften stehen die gewählten Namen klein dahinter
const propChips = (items, d) => items.map((x) => {
  const on = d.props.includes(x);
  return `<button class="chip${on ? ' on' : ''}" data-prop="${esc(x)}" aria-pressed="${on}"${asksWho(x) ? ' aria-haspopup="dialog"' : ''}>${chipText(x, d)}</button>`;
}).join('');

// "Warum?"-Kasten, nur bei schlechten und guten Tagen
export function renderWhy() {
  const d = ui.draft, tr = tier(d.mood);
  return tr === 'bad' || tr === 'good'
    ? `<div class="blk why" style="--c:${moodColor(d.mood)}"><h2>${tr === 'bad' ? 'Warum war der Tag nicht so gut?' : 'Was hat den Tag gut gemacht?'} <span>optional</span></h2><div class="chips">${chips(S.settings[tr], d.reasons, 'rsn')}</div></div>`
    : '';
}

export function renderToday() {
  const d = ui.draft, k = ui.date, t = today();
  const label = k === t ? 'Heute' : k === addDays(t, -1) ? 'Gestern' : '';
  const props = S.settings.props.map((c) => c.items.length ? `<div class="cat">${esc(c.name)}</div><div class="chips">${propChips(c.items, d)}</div>` : '').join('');
  const energy = [1, 2, 3, 4, 5].map((e) => `<button class="${e <= d.energy ? 'on' : ''}" style="--e:var(--e${e})" data-energy="${e}" aria-label="Energie ${e}: ${ENERGY_LABELS[e]}" aria-pressed="${d.energy === e}"></button>`).join('');

  return `<div class="dnav"><button class="ib" data-act="prev" aria-label="Vorheriger Tag">${ICON_PREV}</button>
  <div><div class="dlab">${label}</div><h1>${fLong(k)}</h1></div>
  <button class="ib" data-act="next" aria-label="Nächster Tag" ${k >= t ? 'disabled' : ''}>${ICON_NEXT}</button></div>
  <section class="book"><h2><label for="nt">Tagebucheintrag:</label></h2>
  ${grow(`<textarea id="nt" spellcheck="false" autocorrect="on" placeholder="Schreib auf, was heute los war …">${esc(d.note)}</textarea>`, d.note)}
  </section>
  <section class="snips"><h2 class="mhead"><button data-act="moments">Über den Tag:${ICON_NEXT}</button></h2><div class="moments" id="moments">${renderMoments(k)}</div>
  <form class="composer line" id="mform"><span class="bm"></span><div class="scrap">${paper('neu', 'ende')}${grow('<textarea id="mtext" spellcheck="false" autocorrect="on" rows="1" maxlength="1000" placeholder="Was ist gerade los?" aria-label="Neuer Moment"></textarea>', '')}<button class="send" aria-label="Senden">${ICON_SEND}</button></div></form></section>
  ${renderRuler()}
  <div id="why">${renderWhy()}</div>
  <div class="blk"><h2>Eigenschaften des Tages</h2>${props}</div>
  <div class="blk"><h2>Energie <span>${d.energy ? ENERGY_LABELS[d.energy] : ''}</span></h2><div class="power">${energy}</div><div class="ends" aria-hidden="true"><span>${ENERGY_LABELS[1]}</span><span>${ENERGY_LABELS[5]}</span></div></div>
  <div class="blk"><h2>Schlaf <span>${d.sleep == null ? 'nicht eingetragen' : ''}</span></h2><div class="step"><button class="ib" data-act="sl-" aria-label="Weniger Schlaf"><svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg></button><output>${d.sleep == null ? '–' : hours(d.sleep)}</output><button class="ib" data-act="sl+" aria-label="Mehr Schlaf"><svg viewBox="0 0 24 24"><path d="M6 12h12M12 6v12"/></svg></button></div></div>
  <div class="blk"><h2>Gefühle</h2><div class="chips">${chips(S.settings.emotions, d.emotions, 'emo')}</div></div>
  <div class="foot"><span id="st">${esc(ui.status)}</span>${S.entries[k] ? `<button class="del" data-act="del">${ui.delArm ? 'Wirklich löschen?' : 'Eintrag löschen'}</button>` : ''}</div>`;
}
