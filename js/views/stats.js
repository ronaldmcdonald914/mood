// Ansicht "Statistik": oben die Streaks, darunter Abschnitte zum Aufklappen. Zugeklappt zeigt jeder eine Zeile mit dem
// Wichtigsten. Darin steht je Person, Eigenschaft oder Gefühl eine Zeile, antippen öffnet die Karte (statcard.js).
// Gerechnet wird in analyse.js. Die Listen kommen aus den Einträgen, neue Eigenschaften erscheinen also von selbst.

import { BAD, GOOD, MOOD_LABELS } from '../config.js?v=20261224-2';
import { S, sortedKeys, touchSettings } from '../store.js?v=20261224-2';
import { ui } from '../draft.js?v=20261224-2';
import { hooks } from '../hooks.js?v=20261224-2';
import { moodColor } from '../scale.js?v=20261224-2';
import { MIN, avg, collect, effect, fair, found, moods, nameOf, pairs, perWeek, things, weekday, weeks } from '../analyse.js?v=20261224-2';
import { LEVEL, line, missing, moodLine, nDays, percent, renderCard, renderPair, signed } from './statcard.js?v=20261224-2';
import { renderStreaks } from './streaks.js?v=20261224-2';
import { $, addDays, daysBetween, esc, keepScroll, num, parse, today } from '../util.js?v=20261224-2';

const FEW = 8; // so viele Zeilen, der Rest hinter "weitere"
const open = (id) => !!ui.sopen[id];
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

// ---------- Bausteine ----------
// Abschnitt. body ist eine Funktion: Zugeklapptes wird gar nicht erst gerechnet
const fold = (id, title, sum, body) => `<section class="fold${open(id) ? ' open' : ''}"><button class="fh" data-sfold="${id}" aria-expanded="${open(id)}"><span><b>${title}</b><small>${sum}</small></span>${ARROW}</button>${open(id) ? `<div class="fb">${body()}</div>` : ''}</section>`;
// Zeile, die beim Antippen ihre Karte zeigt
function row(id, name, sub, value, card) {
  return `<div class="strow${open(id) ? ' open' : ''}"><button data-sfold="${esc(id)}" aria-expanded="${open(id)}"><span>${name}${sub ? `<small>${sub}</small>` : ''}</span>${value}${ARROW}</button>${open(id) ? card() : ''}</div>`;
}
const some = (id, rows) => { const all = open(id) || rows.length <= FEW + 1; return rows.slice(0, all ? undefined : FEW).join('') + (all ? '' : `<button class="lk" data-sfold="${id}">${rows.length - FEW} weitere</button>`); };
const diff = (r) => `<em class="${found(r) ? r.d > 0 ? 'up' : 'dn' : ''}">${signed(r.d)}</em>`;
// Bleibt der Unterschied nicht, wenn man nur Wochenenden (oder nur Werktage) vergleicht, steht das schon in der Zeile
const hint = (c, k, r) => { const f = found(r) && fair(c, k); return f && !found(f) ? f.end ? ' · oft am Wochenende' : ' · oft an Werktagen' : ''; };
const small = (t) => `<p class="note">${t}</p>`;
const sub = (t, body) => body ? `<h3>${t}</h3>${body}` : '';
const spark = (c, k) => `<span class="spark" aria-hidden="true">${weeks(c, k).map((v) => `<i style="height:${v ? 3 + v / 7 * 19 : 1}px"></i>`).join('')}</span>`;

// ---------- Abschnitte ----------
// Personen lassen sich gleich hier ausblenden: "Ausblenden" macht aus jeder Zeile einen Knopf. Ausgeblendete werden
// erst gezeigt (und gerechnet), wenn man sie aufklappt.
const HIDING = 'personen#aus', GONE = 'personen#weg';
export const closeHiding = () => { ui.sopen[HIDING] = false; };
const switcher = (k, n, label) => `<div class="strow"><button data-shide="${esc(nameOf(k))}" aria-label="${esc(nameOf(k))} ${label.toLowerCase()}"><span>${esc(nameOf(k))}<small>${nDays(n)}</small></span><span class="pill">${label}</span></button></div>`;
function people(c) {
  const l = things(c, 'n'), gone = things(c, 'n', true), hiding = open(HIDING) && l.length > 0;
  const sum = l.length ? `${l.length === 1 ? '1 Person' : l.length + ' Personen'}, am häufigsten ${esc(nameOf(l[0][0]))}` : gone.length ? 'alle ausgeblendet' : 'noch niemand eingetragen';
  return fold('personen', 'Personen', sum, () => {
    if (!l.length && !gone.length) return small('Tippe auf „Heute“ zum Beispiel „Telefoniert“ an und wähle, mit wem. Dann siehst du hier, wie deine Tage mit dieser Person sind.');
    const rows = hiding ? l.map(([k, n]) => switcher(k, n, 'Ausblenden')).join('') : some('personen+', l.map(([k, n]) => {
      const r = effect(c, k);
      return row('personen|' + k, esc(nameOf(k)), `${nDays(n)} · ${r.level === 'few' ? missing(r) + ' für den Vergleich' : LEVEL[r.level] + hint(c, k, r)}`, `<em>${r.n ? 'Ø ' + num(r.a) : '–'}</em>${r.level === 'few' ? '' : diff(r)}`, () => renderCard(c, k));
    }));
    return (l.length ? `<div class="hint">${small(hiding ? 'Wen möchtest du hier nicht mehr sehen? Deine Einträge bleiben unverändert.' : 'Ø Bewertung an Tagen mit der Person und der Unterschied zu Tagen ohne sie.')}<button class="lk" data-sfold="${HIDING}">${hiding ? 'Fertig' : 'Ausblenden'}</button></div>` : '') + rows
      + (gone.length ? `<button class="lk gone" data-sfold="${GONE}" aria-expanded="${open(GONE)}">${gone.length} ausgeblendet · ${open(GONE) ? 'zuklappen' : 'anzeigen'}</button>${open(GONE) ? gone.map(([k, n]) => switcher(k, n, 'Einblenden')).join('') : ''}` : '');
  });
}
function habits(c) {
  const l = things(c, 'p'), n = new Map(l), cats = S.settings.props.map((x) => [x.name, x.items]), known = new Set(cats.flatMap((x) => x[1]));
  const old = l.map(([k]) => nameOf(k)).filter((x) => !known.has(x));
  const never = [...known].filter((x) => !n.has('p:' + x));
  return fold('oft', 'Wie oft du was machst', l.length ? `am häufigsten ${esc(nameOf(l[0][0]))}, ${num(perWeek(c, l[0][0]))}× pro Woche` : 'noch nichts eingetragen', () => (l.length ? small('Mal pro Woche. Die kleinen Säulen sind die letzten 8 Wochen.') : '')
    + [...cats, ['Nicht mehr in der Liste', old]].map(([cat, items]) => sub(esc(cat), items.filter((x) => n.has('p:' + x)).sort((a, b) => n.get('p:' + b) - n.get('p:' + a))
      .map((x) => { const k = 'p:' + x; return row('oft|' + k, esc(x), nDays(n.get(k)), `${spark(c, k)}<em>${num(perWeek(c, k))}×</em>`, () => renderCard(c, k)); }).join(''))).join('')
    + (never.length ? sub('In diesem Zeitraum nie', small(never.map(esc).join(', '))) : '')
    + small('Neue Eigenschaften legst du in den Einstellungen an. Sie erscheinen hier, sobald du sie einmal eingetragen hast, und werden erst ab diesem Tag gerechnet.') + '<button class="btn sec" data-act="settings">Zu den Einstellungen</button>');
}
function links(c) {
  const l = things(c, 'p').map(([k]) => [k, effect(c, k)]), hit = l.filter(([, r]) => found(r)).sort((a, b) => Math.abs(b[1].d) - Math.abs(a[1].d));
  const sure = hit.filter(([, r]) => r.level === 'sure').length, some = hit.length - sure;
  const rows = (x) => x.map(([k, r]) => row('gut|' + k, esc(nameOf(k)), `${LEVEL[r.level]} · Ø ${num(r.a)} statt ${num(r.b)}${hint(c, k, r)}`, diff(r), () => renderCard(c, k))).join('');
  const names = (lv, f) => l.filter(([, r]) => r.level === lv).map(f).join(', ');
  return fold('gut', 'Was mit guten Tagen zusammenhängt', hit.length ? [sure && `${sure} ${sure === 1 ? 'deutlicher Zusammenhang' : 'deutliche Zusammenhänge'}`, some && (some === 1 ? '1 Tendenz' : some + ' Tendenzen')].filter(Boolean).join(', ') : l.some(([, r]) => r.level === 'none') ? 'noch nichts Auffälliges' : 'noch zu wenig Tage', () =>
    small(`Bewertung an Tagen mit der Eigenschaft gegen Tage ohne. Das zeigt, was zusammen vorkommt, nicht was die Ursache ist. Bei vielen Eigenschaften sieht immer auch etwas zufällig auffällig aus.`)
    + sub('Bessere Tage', rows(hit.filter(([, r]) => r.d > 0))) + sub('Schlechtere Tage', rows(hit.filter(([, r]) => r.d < 0)))
    + sub('Kein klarer Unterschied', l.some(([, r]) => r.level === 'none') && small(names('none', ([k]) => esc(nameOf(k)))))
    + sub('Noch zu wenig Tage', l.some(([, r]) => r.level === 'few') && small(names('few', ([k, r]) => `${esc(nameOf(k))} (${missing(r)})`)) + small(`Verglichen wird ab ${MIN} Tagen mit und ${MIN} Tagen ohne.`)));
}
function combos(c) {
  const l = pairs(c);
  return fold('paare', 'Was oft zusammen vorkommt', l.length ? `${esc(nameOf(l[0].a))} und ${esc(nameOf(l[0].b))}${l.length > 1 ? ` und ${l.length - 1} weitere${l.length === 2 ? 's Paar' : ' Paare'}` : ''}` : 'noch keine festen Paare', () => l.length
    ? small('Diese Eigenschaften trägst du oft am selben Tag ein. Antippen zeigt, ob sich trennen lässt, welche davon zählt.') + some('paare+', l.map((x) => row(`paare|${x.a}|${x.b}`, `${esc(nameOf(x.a))} + ${esc(nameOf(x.b))}`, '', `<em>${nDays(x.both)}</em>`, () => renderPair(c, x.a, x.b))))
    : small(`Hier stehen Eigenschaften, die an mindestens ${MIN} Tagen zusammen vorkamen und deutlich öfter, als es Zufall wäre.`));
}
function feelings(c) {
  const l = things(c, 'e'), base = c.days.filter((d) => d.emotions.length).length;
  return l.length ? fold('gefuehle', 'Gefühle', `am häufigsten ${esc(nameOf(l[0][0]))}`, () => small(`Anteil an den ${nDays(base).replace('Tage', 'Tagen')} mit Gefühlen. Antippen zeigt, was an diesen Tagen öfter vorkommt.`)
    + some('gefuehle+', l.map(([k, n]) => row('gefuehle|' + k, esc(nameOf(k)), nDays(n), `<em>${percent(n / base)}</em>`, () => renderCard(c, k))))) : '';
}

// Aktuelle Serie (bis heute oder gestern) und längste Serie bewerteter Tage
function streaks() {
  const ks = sortedKeys();
  let longest = 0, run = 0, prev = null;
  for (const k of ks) { run = prev && addDays(prev, 1) === k ? run + 1 : 1; longest = Math.max(longest, run); prev = k; }
  let cur = 0, d = S.entries[today()] ? today() : addDays(today(), -1);
  while (S.entries[d]) { cur++; d = addDays(d, -1); }
  return { cur, longest };
}
function course(list) {
  const m = moods(list), av = avg(m);
  return fold('verlauf', 'Verlauf', `Ø ${num(av)} (${MOOD_LABELS[Math.round(av)]}) an ${nDays(m.length).replace('Tage', 'Tagen')}`, () => {
    const st = streaks(), spread = Math.sqrt(avg(m.map((x) => (x - av) ** 2))), kpi = (v, l) => `<div><b>${v}</b>${l}</div>`;
    return `<svg id="chart" role="img" aria-label="Verlauf der Bewertungen"></svg><div class="kpi">${kpi(num(av), 'Ø Bewertung')}${kpi('±' + num(spread), 'übliche Schwankung')}${kpi(m.filter((x) => x >= GOOD).length, `gute Tage (${GOOD} bis 10)`)}${kpi(m.filter((x) => x <= BAD).length, `schlechte Tage (1 bis ${BAD})`)}${kpi(st.cur, 'Tage in Folge bewertet')}${kpi(st.longest, 'Längste Serie')}</div>`;
  });
}
function spreadOut(list) {
  const names = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'], by = names.map((_, i) => list.filter((d) => weekday(d) === i));
  const best = by.map((l, i) => [i, l.length > 1 ? avg(moods(l)) : 0]).sort((a, b) => b[1] - a[1])[0];
  return fold('tage', 'Wochentage und Verteilung', best[1] ? `im Schnitt am besten: ${names[best[0]]}` : 'noch zu wenig Tage', () => sub('Ø nach Wochentag', `<div class="bars">${by.map((l, i) => moodLine(names[i], l)).join('')}</div>`)
    + sub('Wie oft welche Bewertung', `<div class="bars">${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((m) => { const n = list.filter((d) => d.mood === m).length; return line(`${m} · ${MOOD_LABELS[m]}`, n / list.length * 100, n, moodColor(m)); }).join('')}</div>`));
}
function reasons(list) {
  const count = (l) => { const n = {}; l.forEach((d) => d.reasons.forEach((x) => { n[x] = (n[x] || 0) + 1; })); return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, FEW); };
  const good = count(list.filter((d) => d.mood >= GOOD)), bad = count(list.filter((d) => d.mood <= BAD));
  const show = (l, color) => l.length ? `<div class="bars">${l.map(([x, n]) => line(esc(x), n / l[0][1] * 100, n + '×', color)).join('')}</div>` : '';
  return good.length || bad.length ? fold('gruende', 'Deine Gründe', [good[0] && `gut: ${esc(good[0][0])}`, bad[0] && `schlecht: ${esc(bad[0][0])}`].filter(Boolean).join(' · '), () => small('Was du selbst als Grund ausgewählt hast.')
    + sub('An guten Tagen', show(good, moodColor(9))) + sub('An schlechten Tagen', show(bad, moodColor(3)))) : '';
}
function sleep(list) {
  const l = list.filter((d) => d.sleep != null);
  return l.length ? fold('schlaf', 'Schlaf', `Ø ${num(avg(l.map((d) => d.sleep)))} Stunden`, () => small('Ø Bewertung nach Schlafdauer.') + `<div class="bars">${[[0, 6, 'unter 6 h'], [6, 7, '6 bis 7 h'], [7, 8, '7 bis 8 h'], [8, 9, '8 bis 9 h'], [9, 99, '9 h und mehr']].map(([a, b, t]) => moodLine(t, l.filter((d) => d.sleep >= a && d.sleep < b))).join('')}</div>`) : '';
}

export function renderStats() {
  const c = collect(ui.range), list = c.days.filter((d) => d.mood);
  const top = renderStreaks() + `<div class="rng">${[[30, '30 Tage'], [90, '90 Tage'], [365, '1 Jahr'], [0, 'Alle']].map(([v, l]) => `<button class="${ui.range === v ? 'on' : ''}" data-range="${v}">${l}</button>`).join('')}</div>`;
  if (!c.days.length) return top + '<div class="empty">Für diesen Zeitraum gibt es noch keine Einträge.<br>Bewerte deinen ersten Tag unter „Heute“.</div>';
  return top + people(c) + habits(c) + links(c) + combos(c) + feelings(c) + (list.length ? course(list) + spreadOut(list) + reasons(list) + sleep(list) : '');
}

// Auf- und zuklappen. Gibt true zurück, wenn der Klick hierher gehörte
export function handleStatsClick(b) {
  const id = b.dataset.sfold, name = b.dataset.shide;
  if (name != null) {
    const l = S.settings.hidden ||= [], i = l.indexOf(name);
    if (i < 0) l.push(name); else l.splice(i, 1);
    touchSettings(); keepScroll(hooks.render); return true;
  }
  if (id == null) return false;
  ui.sopen[id] = !ui.sopen[id];
  keepScroll(hooks.render);
  document.querySelector(`[data-sfold="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); // für Tastatur und Vorlesen
  return true;
}

// Verlaufskurve; wird bei jeder Größenänderung neu gezeichnet
export function drawChart() {
  const svg = $('#chart'); if (!svg) return;
  const c = collect(ui.range), start = c.from, list = c.days.filter((d) => d.mood), t = today();
  const W = svg.clientWidth || 320, H = 180, L = 26, R = 8, T = 10, B = 22;
  const span = Math.max(1, daysBetween(start, t));
  const x = (k) => L + daysBetween(start, k) / span * (W - L - R), y = (m) => T + (10 - m) / 9 * (H - T - B);
  const line = (pts) => pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
  const small = 'fill:var(--mut);font-size:11px';
  let g = '';
  for (const m of [1, 4, 7, 10]) g += `<line x1="${L}" x2="${W - R}" y1="${y(m)}" y2="${y(m)}" style="stroke:var(--line)"/><text x="${L - 8}" y="${y(m) + 4}" text-anchor="end" style="${small}">${m}</text>`;
  const pts = list.map((e) => [x(e.date), y(e.mood), e.mood]);
  if (list.length >= 10) { // ab 10 Einträgen zusätzlich der gleitende 7-Tage-Schnitt
    const ma = list.map((e, i) => [x(e.date), y(avg(moods(list.slice(Math.max(0, i - 6), i + 1))))]);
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
