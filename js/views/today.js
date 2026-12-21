// Ansicht "Heute": einen Tag bewerten und beschreiben.

import { ENERGY_LABELS, MOOD_LABELS, tier } from '../config.js?v=20261221-4';
import { S, knownNames, notesOf } from '../store.js?v=20261221-4';
import { ui } from '../draft.js?v=20261221-4';
import { face, moodColor, moodText } from '../scale.js?v=20261221-4';
import { addDays, esc, fLong, hours, today } from '../util.js?v=20261221-4';

const ICON_SEND = '<svg viewBox="0 0 24 24"><path d="M4 12l16-8-6 16-2.5-6.5z"/><path d="M11.5 13.5L20 4"/></svg>';
export const time = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

// Momente als Chat-Blasen; ein Tipp auf eine Blase zeigt "Löschen"
export function renderMoments(date) {
  const list = notesOf(date);
  if (!list.length) return '<p class="note mempty">Noch nichts. Schreib zwischendurch kurz auf, was los ist.</p>';
  return list.map((n) => `<button class="bub${ui.noteArm === n.id ? ' arm' : ''}" data-note="${n.id}"><span class="bt">${esc(n.text)}</span><span class="bm">${time(n.t)}${ui.noteArm === n.id ? ' · <b data-ndel="' + n.id + '">Löschen</b>' : ''}</span></button>`).join('');
}

const ICON_PREV = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';

// Auswahl-Chips; field = Name des data-Attributs (rsn, emo …)
export const chips = (list, selected, field) => list.map((x) => {
  const on = selected.includes(x);
  return `<button class="chip${on ? ' on' : ''}" data-${field}="${esc(x)}" aria-pressed="${on}">${esc(x)}</button>`;
}).join('');

// Eigenschaften-Chips; bei "mit wem?"-Eigenschaften steht das Namensfeld direkt darunter
function propChips(items, d) {
  return items.map((x) => {
    const on = d.props.includes(x);
    let h = `<button class="chip${on ? ' on' : ''}" data-prop="${esc(x)}" aria-pressed="${on}">${esc(x)}</button>`;
    if (on && (S.settings.who || []).includes(x)) {
      h += `<div class="whobox"><label class="cat" for="who-${esc(x)}">${esc(x)}, mit wem?</label><input class="fld" id="who-${esc(x)}" list="names" data-who="${esc(x)}" maxlength="120" placeholder="Namen, mit Komma getrennt" value="${esc((d.who || {})[x] || '')}"></div>`;
    }
    return h;
  }).join('');
}

export function renderToday() {
  const d = ui.draft, k = ui.date, t = today(), tr = tier(d.mood);
  const label = k === t ? 'Heute' : k === addDays(t, -1) ? 'Gestern' : '';
  const why = tr === 'bad' || tr === 'good'
    ? `<div class="blk why" style="--c:${moodColor(d.mood)}"><h2>${tr === 'bad' ? 'Warum war der Tag nicht so gut?' : 'Was hat den Tag gut gemacht?'} <span>optional</span></h2><div class="chips">${chips(S.settings[tr], d.reasons, 'rsn')}</div></div>`
    : '';
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((m) => `<button class="num${d.mood === m ? ' on' : ''}" data-mood="${m}" style="--c:${moodColor(m)};--tc:${moodText(m)}" aria-pressed="${d.mood === m}" aria-label="${m} von 10: ${MOOD_LABELS[m]}">${m}</button>`).join('');
  const props = S.settings.props.map((c) => c.items.length ? `<div class="cat">${esc(c.name)}</div><div class="chips">${propChips(c.items, d)}</div>` : '').join('');
  const energy = [1, 2, 3, 4, 5].map((e) => `<button class="${d.energy === e ? 'on' : ''}" data-energy="${e}" aria-label="Energie ${e}: ${ENERGY_LABELS[e]}">${e}</button>`).join('');

  return `<div class="dnav"><button class="ib" data-act="prev" aria-label="Vorheriger Tag">${ICON_PREV}</button>
  <div><div class="dlab">${label}</div><h1>${fLong(k)}</h1></div>
  <button class="ib" data-act="next" aria-label="Nächster Tag" ${k >= t ? 'disabled' : ''}>${ICON_NEXT}</button></div>
  <p class="q">Wie war dein Tag?</p>
  <div class="hero">${face(d.mood)}<b>${d.mood ? `${d.mood}<span>/10</span> · ${MOOD_LABELS[d.mood]}` : '<span>Tippe eine Zahl</span>'}</b></div>
  <div class="nums">${nums}</div>
  ${why}
  <div class="blk"><h2>Über den Tag</h2><div class="moments" id="moments">${renderMoments(k)}</div>
  <form class="composer" id="mform"><textarea class="fld" id="mtext" rows="1" maxlength="1000" placeholder="Was ist gerade los?" aria-label="Neuer Moment"></textarea><button class="send" aria-label="Senden">${ICON_SEND}</button></form></div>
  <div class="blk"><h2>Eigenschaften des Tages</h2>${props}<datalist id="names">${knownNames().map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
  <div class="blk"><h2>Energie <span>${d.energy ? ENERGY_LABELS[d.energy] : ''}</span></h2><div class="seg">${energy}</div></div>
  <div class="blk"><h2>Schlaf <span>${d.sleep == null ? 'nicht eingetragen' : ''}</span></h2><div class="step"><button class="ib" data-act="sl-" aria-label="Weniger Schlaf"><svg viewBox="0 0 24 24"><path d="M6 12h12"/></svg></button><output>${d.sleep == null ? '–' : hours(d.sleep)}</output><button class="ib" data-act="sl+" aria-label="Mehr Schlaf"><svg viewBox="0 0 24 24"><path d="M6 12h12M12 6v12"/></svg></button></div></div>
  <div class="blk"><h2>Gefühle</h2><div class="chips">${chips(S.settings.emotions, d.emotions, 'emo')}</div></div>
  <div class="blk"><h2>Highlight des Tages</h2><input class="fld" id="hl" maxlength="140" placeholder="Das Beste heute war …" value="${esc(d.highlight)}"></div>
  <div class="blk"><h2>Notizen zum Tag</h2><textarea class="fld" id="nt" placeholder="Was ist passiert, was geht dir durch den Kopf?">${esc(d.note)}</textarea></div>
  <div class="foot"><span id="st">${esc(ui.status)}</span>${S.entries[k] ? `<button class="del" data-act="del">${ui.delArm ? 'Wirklich löschen?' : 'Eintrag löschen'}</button>` : ''}</div>`;
}
