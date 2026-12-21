// Ansicht "Tagebuch": alle Einträge, durchsuchbar und filterbar.

import { BAD, MOOD_LABELS, tier } from '../config.js?v=20261221-12';
import { S, notesOf } from '../store.js?v=20261221-12';
import { ui } from '../draft.js?v=20261221-12';
import { moodColor, moodText } from '../scale.js?v=20261221-12';
import { time } from './today.js?v=20261221-12';
import { esc, fShort, hours } from '../util.js?v=20261221-12';

const MAX_SHOWN = 400;

// Ein Tag im Tagebuch: Eintrag (falls bewertet) und Momente
export function journalRows() {
  const q = ui.q.trim().toLowerCase();
  const dates = [...new Set([...Object.keys(S.entries), ...Object.values(S.notes).map((n) => n.date)])].sort().reverse();
  return dates.map((date) => ({ date, e: S.entries[date], notes: notesOf(date) })).filter(({ e, notes }) => {
    if (ui.fm && (!e || tier(e.mood) !== ui.fm)) return false;
    if (!q) return true;
    const text = e ? [e.note, e.highlight, ...(e.emotions || []), ...(e.props || []), ...(e.reasons || []), ...Object.values(e.who || {})] : [];
    return [...text, ...notes.map((n) => n.text)].join(' ').toLowerCase().includes(q);
  });
}

const timeline = (notes) => notes.length ? `<ol class="tl">${notes.map((n) => `<li><span class="tt">${time(n.t)}</span><span class="tx">${esc(n.text)}</span></li>`).join('')}</ol>` : '';

function day({ date, e, notes }) {
  if (!e) return `<button class="ent" data-day="${date}"><span class="sc none" aria-hidden="true"></span><div><div class="d">${fShort(date)} · noch nicht bewertet</div>${timeline(notes)}</div></button>`;
  const tags = [...(e.props || []).map((p) => (e.who || {})[p] ? `${p} (${e.who[p]})` : p), ...(e.emotions || [])];
  const reasons = e.reasons || [];
  const meta = `${fShort(date)} · ${MOOD_LABELS[e.mood]}${e.energy ? ' · Energie ' + e.energy : ''}${e.sleep != null ? ' · ' + hours(e.sleep) + ' Schlaf' : ''}`;
  return `<button class="ent" data-day="${date}"><span class="sc" style="background:${moodColor(e.mood)};color:${moodText(e.mood)}">${e.mood}</span><div>
    <div class="d">${meta}</div>
    ${e.highlight ? `<div class="h">${esc(e.highlight)}</div>` : ''}
    ${reasons.length ? `<div class="rs">${e.mood <= BAD ? 'Warum: ' : 'Gut, weil: '}${reasons.map(esc).join(', ')}</div>` : ''}
    ${timeline(notes)}
    ${e.note ? `<div class="n">${esc(e.note)}</div>` : ''}
    ${tags.length ? `<div class="tg">${tags.map(esc).join(' · ')}</div>` : ''}</div></button>`;
}

export function renderList() {
  const rows = journalRows();
  if (!rows.length) return `<div class="empty">${Object.keys(S.entries).length || Object.keys(S.notes).length ? 'Nichts gefunden.' : 'Hier erscheinen deine Einträge.'}</div>`;
  return rows.slice(0, MAX_SHOWN).map(day).join('');
}

export function renderJournal() {
  const filters = [['', 'Alle'], ['good', 'Gut (8–10)'], ['mid', 'Mittel (5–7)'], ['bad', 'Schlecht (1–4)']]
    .map(([v, l]) => `<button class="${ui.fm === v ? 'on' : ''}" data-fm="${v}">${v ? `<i style="background:${moodColor(v === 'good' ? 9 : v === 'mid' ? 6 : 3)}"></i>` : ''}${l}</button>`).join('');
  return `<div class="search"><input class="fld" id="q" type="search" placeholder="Einträge durchsuchen" value="${esc(ui.q)}" aria-label="Einträge durchsuchen"></div>
  <div class="fm">${filters}</div>
  <div id="jlist">${renderList()}</div>`;
}
