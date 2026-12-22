// Ansicht "Kalender": Monatsübersicht und Jahr in Pixeln.

import { BAD, GOOD } from '../config.js?v=20261222-14';
import { S } from '../store.js?v=20261222-14';
import { ui } from '../draft.js?v=20261222-14';
import { moodColor, moodText } from '../scale.js?v=20261222-14';
import { fLong, num, pad, today } from '../util.js?v=20261222-14';

const ICON_PREV = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>';
const dayKey = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);

function monthGrid(y, m) {
  const t = today(), first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  let cells = '<span></span>'.repeat(first);
  const vals = [];
  for (let d = 1; d <= days; d++) {
    const k = dayKey(y, m, d), e = S.entries[k];
    if (e) vals.push(e.mood);
    const style = e ? `background:${moodColor(e.mood)};color:${moodText(e.mood)}` : '';
    cells += `<button class="cell${e ? ' has' : ''}${k === t ? ' td' : ''}" data-day="${k}" ${k > t ? 'disabled' : ''} style="${style}" aria-label="${fLong(k)}${e ? ': ' + e.mood + ' von 10' : ''}">${d}</button>`;
  }
  return { cells, vals };
}

function yearPixels(y) {
  let h = '<span></span>' + Array.from({ length: 31 }, (_, i) => `<span class="n">${(i + 1) % 5 === 0 || i === 0 ? i + 1 : ''}</span>`).join('');
  for (let m = 0; m < 12; m++) {
    const days = new Date(y, m + 1, 0).getDate();
    h += `<span>${new Date(y, m, 1).toLocaleDateString('de-DE', { month: 'short' }).replace('.', '')}</span>`;
    for (let d = 1; d <= 31; d++) {
      const k = dayKey(y, m, d), e = S.entries[k];
      h += d > days ? '<span></span>' : `<i style="${e ? 'background:' + moodColor(e.mood) : ''}" title="${k}"></i>`;
    }
  }
  return h;
}

export function renderCalendar() {
  if (!ui.cal) { const n = new Date(); ui.cal = [n.getFullYear(), n.getMonth()]; }
  const [y, m] = ui.cal;
  const { cells, vals } = monthGrid(y, m);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  const yearCount = Object.keys(S.entries).filter((k) => k.startsWith(y + '-')).length;
  const title = new Date(y, m, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });

  return `<div class="cal-h"><button class="ib" data-act="cprev" aria-label="Vorheriger Monat">${ICON_PREV}</button><h1>${title}</h1><button class="ib" data-act="cnext" aria-label="Nächster Monat">${ICON_NEXT}</button></div>
  <div class="wk">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((x) => `<span>${x}</span>`).join('')}</div>
  <div class="grid">${cells}</div>
  <div class="sum"><div><b>${vals.length ? num(avg) : '–'}</b>Ø Bewertung</div><div><b>${vals.filter((v) => v >= GOOD).length}</b>gute Tage</div><div><b>${vals.filter((v) => v <= BAD).length}</b>schlechte Tage</div><div><b>${vals.length}</b>Einträge</div></div>
  <div class="blk"><div class="cal-h small"><button class="ib" data-act="yprev" aria-label="Vorheriges Jahr">${ICON_PREV}</button><h2>${y} in Pixeln · ${yearCount} Einträge</h2><button class="ib" data-act="ynext" aria-label="Nächstes Jahr">${ICON_NEXT}</button></div>
  <div class="year">${yearPixels(y)}</div>
  <div class="scale">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => `<span><i style="background:${moodColor(i)}"></i>${i}</span>`).join('')}</div></div>`;
}
