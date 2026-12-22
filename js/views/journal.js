// Ansicht "Tagebuch": alle Tage als Blätter an einer Zeitleiste, durchsuchbar und filterbar.

import { BAD, MOOD_LABELS, tier } from '../config.js?v=20261222-27';
import { S, notesOf, propTexts } from '../store.js?v=20261222-27';
import { ui } from '../draft.js?v=20261222-27';
import { moodColor } from '../scale.js?v=20261222-27';
import { feelLine } from './feel.js?v=20261222-27';
import { tags } from './tags.js?v=20261222-27';
import { time } from './today.js?v=20261222-27';
import { $, esc, fLong, hours, today } from '../util.js?v=20261222-27';

const MAX_SHOWN = 400;

const has = (list, q) => list.join(' ').toLowerCase().includes(q);
// Ein Tag im Tagebuch: Eintrag (falls bewertet) und Momente. hit = Suchwort steht in den Momenten, dann ist das Blatt gleich offen
function journalRows() {
  const q = ui.q.trim().toLowerCase();
  const dates = [...new Set([...Object.keys(S.entries), ...Object.values(S.notes).map((n) => n.date)])].sort().reverse();
  return dates.map((date) => dayRow(date, q)).filter(({ e, hit, inEntry }) => (!ui.fm || (e && tier(e.mood) === ui.fm)) && (!q || hit || inEntry));
}
function dayRow(date, q = ui.q.trim().toLowerCase()) {
  const e = S.entries[date], notes = notesOf(date);
  const text = e ? [e.note, ...(e.emotions || []), ...(e.props || []), ...(e.reasons || []), ...Object.values(e.who || {})] : [];
  return { date, e, notes, inEntry: !!q && has(text, q), hit: !!q && has(notes.flatMap((n) => [n.text, ...(n.emotions || [])]), q) };
}
const isOpen = ({ date, hit }) => ui.jopen[date] ?? hit;

const dateLabel = (k) => fLong(k) + (k.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + k.slice(0, 4));
// Momente im offenen Blatt: Die Punkte sitzen auf der Randlinie
const timeline = (notes) => `<span class="jt">${notes.map((n) => `<span><time>${time(n.t)}</time>${n.text ? esc(n.text) + feelLine(n) : tags(n)}</span>`).join('')}</span>`;

// Blatt an der Zeitleiste. Zu: nur der Tagebucheintrag und klein ein paar Angaben. Offen: alles, auch die Momente.
function day(row) {
  const { date, e, notes } = row, open = isOpen(row), note = e?.note?.trim();
  const facts = e ? [`${e.mood} · ${MOOD_LABELS[e.mood]}`, e.energy ? 'Energie ' + e.energy : '', e.sleep != null ? hours(e.sleep) + ' Schlaf' : ''] : ['Noch nicht bewertet'];
  if (!open && notes.length) facts.push(notes.length === 1 ? '1 Moment' : notes.length + ' Momente');
  const reasons = e?.reasons || [], tags = e ? [...propTexts(e), ...(e.emotions || [])] : [];
  const page = (note ? `<span class="jn">${esc(note)}</span>` : '') + (open && notes.length ? timeline(notes) : '');
  return `<article class="jday${open ? ' open' : ''}${e ? '' : ' none'}" data-jday="${date}"${e ? ` style="--c:${moodColor(e.mood)}"` : ''}>
    <button class="jb" data-jopen="${date}" aria-expanded="${open}"><span class="jd">${dateLabel(date)}</span>${page ? `<span class="book">${page}</span>` : ''}
    <span class="jm">${facts.filter(Boolean).join(' · ')}</span>${open && reasons.length ? `<span class="jm">${e.mood <= BAD ? 'Warum: ' : 'Gut, weil: '}${reasons.map(esc).join(', ')}</span>` : ''}${open && tags.length ? `<span class="jm">${tags.map(esc).join(' · ')}</span>` : ''}</button>
    ${open ? `<button class="jedit" data-day="${date}">Bearbeiten</button>` : ''}</article>`;
}
// Blatt auf- oder zuklappen, die übrigen bleiben unberührt
export function toggleDay(date) {
  ui.jopen[date] = !isOpen(dayRow(date));
  const el = $(`[data-jday="${date}"]`); if (!el) return;
  el.outerHTML = day(dayRow(date));
  $(`[data-jopen="${date}"]`).focus({ preventScroll: true });
}

export function renderList() {
  const rows = journalRows();
  if (!rows.length) return `<div class="empty">${Object.keys(S.entries).length || Object.keys(S.notes).length ? 'Nichts gefunden.' : 'Hier erscheinen deine Einträge.'}</div>`;
  return `<div class="jl">${rows.slice(0, MAX_SHOWN).map(day).join('')}</div>`;
}

export function renderJournal() {
  const filters = [['', 'Alle'], ['good', 'Gut (8–10)'], ['mid', 'Mittel (5–7)'], ['bad', 'Schlecht (1–4)']]
    .map(([v, l]) => `<button class="${ui.fm === v ? 'on' : ''}" data-fm="${v}">${v ? `<i style="background:${moodColor(v === 'good' ? 9 : v === 'mid' ? 6 : 3)}"></i>` : ''}${l}</button>`).join('');
  return `<div class="search"><input class="fld" id="q" type="search" placeholder="Einträge durchsuchen" value="${esc(ui.q)}" aria-label="Einträge durchsuchen"></div>
  <div class="fm">${filters}</div>
  <div id="jlist">${renderList()}</div>`;
}
