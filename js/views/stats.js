// Ansicht "Statistik": Kennzahlen, Verlauf und Zusammenhänge.

import { ALONE, BAD, GOOD, MOOD_LABELS } from '../config.js?v=20261222-27';
import { S, sortedKeys } from '../store.js?v=20261222-27';
import { ui } from '../draft.js?v=20261222-27';
import { moodColor } from '../scale.js?v=20261222-27';
import { renderStreaks } from './streaks.js?v=20261222-27';
import { $, addDays, daysBetween, esc, num, parse, splitNames, today } from '../util.js?v=20261222-27';

// Einträge im gewählten Zeitraum (ui.range Tage bis heute, 0 = alle)
function inRange() {
  const t = today(), ks = sortedKeys();
  const start = ui.range ? addDays(t, -(ui.range - 1)) : (ks[0] || t);
  return { start, list: ks.filter((k) => k >= start && k <= t).map((k) => S.entries[k]) };
}
// Aktuelle Serie (bis heute oder gestern) und längste Serie eingetragener Tage
function streaks() {
  const ks = sortedKeys();
  let longest = 0, run = 0, prev = null;
  for (const k of ks) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; longest = Math.max(longest, run); prev = k; }
  let cur = 0, d = S.entries[today()] ? today() : addDays(today(), -1);
  while (S.entries[d]) { cur++; d = addDays(d, -1); }
  return { cur, longest };
}

const avg = (a) => a.reduce((s, e) => s + e.mood, 0) / a.length;
const pct = (v) => (v - 1) / 9 * 100; // Bewertung 1–10 als Balkenlänge
const bar = (label, p, value, color) => `<div class="bar"><span>${label}</span><div class="t"><i style="width:${Math.max(0, Math.min(100, p))}%;background:${color}"></i></div><em>${value}</em></div>`;
const avgBar = (label, list) => list.length ? bar(label, pct(avg(list)), num(avg(list)), moodColor(avg(list))) : '';
const block = (title, body, cls = 'bars', extra = '') => body ? `<div class="blk"><h2>${title}${extra}</h2><div class="${cls}">${body}</div></div>` : '';

function countBars(list, field, color, max = 8) {
  const c = {};
  list.forEach((e) => (e[field] || []).forEach((x) => { c[x] = (c[x] || 0) + 1; }));
  const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, max);
  return top.map(([x, n]) => bar(esc(x), n / top[0][1] * 100, n + '×', color)).join('');
}

// Wie stark weicht der Schnitt an Tagen mit Eigenschaft X vom Gesamtschnitt ab?
function influence(list, overall) {
  const all = [...new Set(S.settings.props.flatMap((c) => c.items).concat(list.flatMap((e) => e.props || [])))];
  const rows = [];
  for (const a of all) { const w = list.filter((e) => (e.props || []).includes(a)); if (w.length >= 2) rows.push([a, avg(w) - overall, w.length]); }
  rows.sort((a, b) => b[1] - a[1]);
  if (!rows.length) return '<p class="note">Sobald du Eigenschaften an mindestens zwei Tagen einträgst, siehst du hier, was deine Bewertung hebt oder senkt.</p>';
  return rows.map(([a, d, n]) => `<div><span>${esc(a)} <span class="mut">· ${n}×</span></span><b style="color:${d > 0.1 ? 'var(--pos)' : d < -0.1 ? 'var(--neg)' : 'var(--mut)'}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${num(Math.abs(d))}</b></div>`).join('');
}

function people(list) {
  const byName = {};
  list.forEach((e) => {
    const seen = new Set();
    Object.values(e.who || {}).forEach((v) => splitNames(v).forEach((x) => x !== ALONE && seen.add(x)));
    seen.forEach((x) => (byName[x] = byName[x] || []).push(e));
  });
  return Object.entries(byName).sort((a, b) => b[1].length - a[1].length).slice(0, 10)
    .map(([x, a]) => `<div><span>${esc(x)} <span class="mut">· ${a.length}×</span></span><b style="color:${moodColor(avg(a))}">Ø ${num(avg(a))}</b></div>`).join('');
}

export function renderStats() {
  const { list } = inRange(), st = streaks();
  const ranges = renderStreaks() + `<div class="rng">${[[7, '7 Tage'], [30, '30 Tage'], [90, '90 Tage'], [0, 'Alle']].map(([v, l]) => `<button class="${ui.range === v ? 'on' : ''}" data-range="${v}">${l}</button>`).join('')}</div>`;
  if (!list.length) return ranges + '<div class="empty">Für diesen Zeitraum gibt es noch keine Einträge.<br>Bewerte deinen ersten Tag unter „Heute“.</div>';

  const av = avg(list), withEnergy = list.filter((e) => e.energy), withSleep = list.filter((e) => e.sleep != null);
  const kpi = (v, l) => `<div><b>${v}</b>${l}</div>`;
  const kpis = [
    kpi(num(av), 'Ø Bewertung · ' + MOOD_LABELS[Math.round(av)]),
    kpi(list.length, 'Einträge'),
    kpi(list.filter((e) => e.mood >= GOOD).length, `gute Tage (${GOOD} bis 10)`),
    kpi(list.filter((e) => e.mood <= BAD).length, `schlechte Tage (1 bis ${BAD})`),
    kpi(st.cur, 'Tage in Folge eingetragen'),
    kpi(st.longest, 'Längste Serie'),
    withSleep.length ? kpi(num(withSleep.reduce((s, e) => s + e.sleep, 0) / withSleep.length) + ' h', 'Ø Schlaf') : '',
    withEnergy.length ? kpi(num(withEnergy.reduce((s, e) => s + e.energy, 0) / withEnergy.length), 'Ø Energie') : '',
  ].join('');
  const dist = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((m) => { const n = list.filter((e) => e.mood === m).length; return bar(m + ' · ' + MOOD_LABELS[m], n / list.length * 100, n, moodColor(m)); }).join('');
  const weekdays = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'].map((l, i) => avgBar(l, list.filter((e) => (parse(e.date).getDay() + 6) % 7 === i)) || bar(l, 0, '–', 'var(--line)')).join('');
  const sleep = [[0, 6, 'unter 6 h'], [6, 7, '6 bis 7 h'], [7, 8, '7 bis 8 h'], [8, 99, '8 h und mehr']].map(([a, b, l]) => avgBar(l, withSleep.filter((e) => e.sleep >= a && e.sleep < b))).join('');
  const energy = [1, 2, 3, 4, 5].map((x) => avgBar('Energie ' + x, withEnergy.filter((e) => e.energy === x))).join('');

  return ranges + `<div class="kpi">${kpis}</div>
  <div class="blk"><h2>Verlauf</h2><svg id="chart" role="img" aria-label="Verlauf der Bewertungen"></svg></div>
  ${block('Was deine Tage beeinflusst', influence(list, av), 'imp', ` <span>vs. Ø ${num(av)}</span>`)}
  ${block('Gründe für schlechte Tage', countBars(list.filter((e) => e.mood <= BAD), 'reasons', moodColor(3)))}
  ${block('Was gute Tage ausmacht', countBars(list.filter((e) => e.mood >= GOOD), 'reasons', moodColor(9)))}
  ${block('Verteilung', dist)}
  ${block('Nach Wochentag', weekdays)}
  ${block('Mit wem du Zeit verbringst', people(list), 'imp', ' <span>Ø Bewertung</span>')}
  ${block('Häufigste Gefühle', countBars(list, 'emotions', 'var(--ink)', 6))}
  ${block('Schlaf und Bewertung', sleep)}
  ${block('Energie und Bewertung', energy)}`;
}

// Verlaufskurve; wird bei jeder Größenänderung neu gezeichnet
export function drawChart() {
  const svg = $('#chart'); if (!svg) return;
  const { start, list } = inRange(), t = today();
  const W = svg.clientWidth || 320, H = 180, L = 26, R = 8, T = 10, B = 22;
  const span = Math.max(1, daysBetween(start, t));
  const x = (k) => L + daysBetween(start, k) / span * (W - L - R), y = (m) => T + (10 - m) / 9 * (H - T - B);
  const line = (pts) => pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
  const small = 'fill:var(--mut);font-size:11px';
  let g = '';
  for (const m of [1, 4, 7, 10]) g += `<line x1="${L}" x2="${W - R}" y1="${y(m)}" y2="${y(m)}" style="stroke:var(--line)"/><text x="${L - 8}" y="${y(m) + 4}" text-anchor="end" style="${small}">${m}</text>`;
  const pts = list.map((e) => [x(e.date), y(e.mood), e.mood]);
  if (list.length >= 10) { // ab 10 Einträgen zusätzlich der gleitende 7-Tage-Schnitt
    const ma = list.map((e, i) => [x(e.date), y(avg(list.slice(Math.max(0, i - 6), i + 1)))]);
    g += `<polyline points="${line(pts)}" style="fill:none;stroke:var(--line);stroke-width:1.5"/><polyline points="${line(ma)}" style="fill:none;stroke:var(--ink);stroke-width:2.2;stroke-linejoin:round"/>`;
  } else g += `<polyline points="${line(pts)}" style="fill:none;stroke:var(--ink);stroke-width:2;stroke-linejoin:round"/>`;
  const r = list.length > 60 ? 2.5 : 4;
  g += pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${r}" style="fill:${moodColor(p[2])}"/>`).join('');
  const fd = (k) => parse(k).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  g += `<text x="${L}" y="${H - 4}" style="${small}">${fd(start)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end" style="${small}">${fd(t)}</text>`;
  if (list.length >= 10) g += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" style="${small}">Linie: 7-Tage-Schnitt</text>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = g;
}
