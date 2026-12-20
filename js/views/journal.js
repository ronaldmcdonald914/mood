// Ansicht "Tagebuch": alle Einträge, durchsuchbar und filterbar.

import { BAD, MOOD_LABELS, tier } from '../config.js?v=20261220-5';
import { S, sortedKeys } from '../store.js?v=20261220-5';
import { ui } from '../draft.js?v=20261220-5';
import { moodColor, moodText } from '../scale.js?v=20261220-5';
import { esc, fShort, hours } from '../util.js?v=20261220-5';

const MAX_SHOWN = 400;

export function journalRows() {
  const q = ui.q.trim().toLowerCase();
  return sortedKeys().reverse().map((k) => S.entries[k]).filter((e) => {
    if (ui.fm && tier(e.mood) !== ui.fm) return false;
    if (!q) return true;
    return [e.note, e.highlight, ...(e.emotions || []), ...(e.props || []), ...(e.reasons || []), ...Object.values(e.who || {})].join(' ').toLowerCase().includes(q);
  });
}

function entry(e) {
  const tags = [...(e.props || []).map((p) => (e.who || {})[p] ? `${p} (${e.who[p]})` : p), ...(e.emotions || [])];
  const reasons = e.reasons || [];
  const meta = `${fShort(e.date)} · ${MOOD_LABELS[e.mood]}${e.energy ? ' · Energie ' + e.energy : ''}${e.sleep != null ? ' · ' + hours(e.sleep) + ' Schlaf' : ''}`;
  return `<button class="ent" data-day="${e.date}"><span class="sc" style="background:${moodColor(e.mood)};color:${moodText(e.mood)}">${e.mood}</span><div>
    <div class="d">${meta}</div>
    ${e.highlight ? `<div class="h">${esc(e.highlight)}</div>` : ''}
    ${reasons.length ? `<div class="rs">${e.mood <= BAD ? 'Warum: ' : 'Gut, weil: '}${reasons.map(esc).join(', ')}</div>` : ''}
    ${e.note ? `<div class="n">${esc(e.note)}</div>` : ''}
    ${tags.length ? `<div class="tg">${tags.map(esc).join(' · ')}</div>` : ''}</div></button>`;
}

export function renderList() {
  const rows = journalRows();
  if (!rows.length) return `<div class="empty">${Object.keys(S.entries).length ? 'Nichts gefunden.' : 'Hier erscheinen deine Einträge.'}</div>`;
  return rows.slice(0, MAX_SHOWN).map(entry).join('');
}

export function renderJournal() {
  const filters = [['', 'Alle'], ['good', 'Gut (8–10)'], ['mid', 'Mittel (5–7)'], ['bad', 'Schlecht (1–4)']]
    .map(([v, l]) => `<button class="${ui.fm === v ? 'on' : ''}" data-fm="${v}">${v ? `<i style="background:${moodColor(v === 'good' ? 9 : v === 'mid' ? 6 : 3)}"></i>` : ''}${l}</button>`).join('');
  return `<div class="search"><input class="fld" id="q" type="search" placeholder="Einträge durchsuchen" value="${esc(ui.q)}" aria-label="Einträge durchsuchen"></div>
  <div class="fm">${filters}</div>
  <div id="jlist">${renderList()}</div>`;
}
