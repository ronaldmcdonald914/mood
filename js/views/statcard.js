// Aufgeklappte Karte in der Statistik: alles zu einer Person, einer Eigenschaft, einem Gefühl oder einem Paar.

import { ALONE } from '../config.js?v=20261224-1';
import { MIN, avg, beside, compare, fair, found, four, moods, perWeek, split, things, together, weekday, weeks } from '../analyse.js?v=20261224-1';
import { moodColor } from '../scale.js?v=20261224-1';
import { addDays, daysBetween, esc, num, today } from '../util.js?v=20261224-1';

export const nameOf = (k) => k.slice(2);
export const nDays = (n) => n === 1 ? '1 Tag' : n + ' Tage';
export const percent = (x) => Math.round(x * 100) + ' %';
export const LEVEL = { sure: 'deutlich', some: 'Tendenz', none: 'kein klarer Unterschied', few: 'noch zu wenig Tage' };
export const signed = (d) => (Math.abs(d) < 0.05 ? '±' : d > 0 ? '+' : '−') + num(Math.abs(d));
// Was für einen Vergleich noch fehlt
export const missing = (r) => r.n < MIN ? `noch ${nDays(MIN - r.n)}` : `noch ${nDays(MIN - r.m)} ohne`;

const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const line = (label, p, value, color, n = '') => `<div class="bar"><span>${label}</span><div class="t"><i style="width:${Math.max(0, Math.min(100, p))}%;background:${color}"></i></div><em>${value}${n && `<small>${n}</small>`}</em></div>`;
// Durchschnittliche Bewertung einer Gruppe von Tagen als Balken. Leere Gruppen fallen weg.
export const moodLine = (label, list) => { const m = Array.isArray(list) ? moods(list) : []; return m.length ? line(label, (avg(m) - 1) / 9 * 100, num(avg(m)), moodColor(avg(m)), nDays(m.length)) : ''; };
const bars = (...l) => l.some(Boolean) ? `<div class="bars">${l.join('')}</div>` : '';
const part = (title, body) => body ? `<h3>${title}</h3>${body}` : '';
const note = (t) => t ? `<p class="note">${t}</p>` : '';

// Säulen mit Zahl darüber, z. B. je Wochentag oder je Woche
export const columns = (vals, labels, title) => { const top = Math.max(1, ...vals); return `<div class="cols" role="img" aria-label="${title}: ${vals.map((v, i) => `${labels[i] || 'Woche ' + (i + 1)} ${v ?? '–'}`).join(', ')}">${vals.map((v, i) => `<div><em>${v ?? ''}</em><i style="height:${v ? Math.max(3, v / top * 44) : 1}px"></i><span>${labels[i]}</span></div>`).join('')}</div>`; };

function verdict(r, words) {
  if (r.level === 'few') return `Noch zu wenig Tage für einen Vergleich, es fehlen ${r.n < MIN ? nDays(MIN - r.n) + ' ' + words[0] : ''}${r.n < MIN && r.m < MIN ? ' und ' : ''}${r.m < MIN ? nDays(MIN - r.m) + ' ' + words[1] : ''}.`;
  if (r.level === 'none') return 'Kein klarer Unterschied. So ein Abstand entsteht oft auch durch Zufall.';
  return `${r.level === 'sure' ? 'Deutlicher Unterschied' : 'Tendenz'}: ${num(Math.abs(r.d))} Punkte ${r.d > 0 ? 'besser' : 'schlechter'}. ${r.level === 'sure' ? 'Durch Zufall entsteht das selten.' : 'Das kann noch Zufall sein.'}`;
}

// Person: bei jeder gemeinsamen Aktivität mit ihr, mit anderen, alleine und gar nicht
function activities(c, name) {
  const n = {}; c.days.forEach((d) => Object.entries(d.who).forEach(([p, l]) => { if (l.includes(name)) n[p] = (n[p] || 0) + 1; }));
  return Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 5).map((p) => {
    const { yes, no } = split(c, 'p:' + p), of = (t) => yes.filter((d) => d.who[p] && t(d.who[p]));
    const own = of((l) => l.includes(name)), other = of((l) => !l.includes(name) && l.some((x) => x !== ALONE)), alone = of((l) => l.every((x) => x === ALONE));
    const r = compare(moods(own), moods(other));
    return part(esc(p), bars(moodLine('mit ' + esc(name), own), moodLine('mit anderen', other), moodLine('alleine', alone), moodLine('gar nicht', no))
      + note(!other.length ? '' : r.level === 'few' ? `${esc(name)} gegen andere: noch zu wenig Tage.` : `${esc(name)} gegen andere: ${LEVEL[r.level]}${found(r) ? `, ${signed(r.d)}` : ''}.`));
  }).join('');
}
// Eigenschaft: alleine oder mit anderen
function company(c, prop) {
  const { yes } = split(c, 'p:' + prop), named = yes.filter((d) => d.who[prop]); if (!named.length) return '';
  const n = {}; named.forEach((d) => d.who[prop].forEach((x) => { if (x !== ALONE) n[x] = (n[x] || 0) + 1; }));
  const top = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([x, k]) => `${esc(x)} (${k}×)`).join(', ');
  const alone = (d) => d.who[prop].every((x) => x === ALONE);
  return part('Mit wem', bars(moodLine('mit anderen', named.filter((d) => !alone(d))), moodLine('alleine', named.filter(alone))) + note(top && 'Am häufigsten: ' + top));
}
// Was an diesen Tagen öfter oder seltener vorkommt als sonst
function shares(c, k, kinds, max, skip = () => false, onlyMore = false) {
  return kinds.flatMap((x) => things(c, x)).filter(([o, n]) => o !== k && n >= 3 && !skip(nameOf(o))).map(([o]) => [o, together(c, k, o)])
    .filter(([, r]) => found(r) && (!onlyMore || r.d > 0)).sort((a, b) => Math.abs(b[1].d) - Math.abs(a[1].d)).slice(0, max)
    .map(([o, r]) => `<div><span>${esc(nameOf(o))}</span><b>${percent(r.a)} <span class="mut">statt ${percent(r.b)}</span></b></div>`).join('');
}
const listed = (rows) => rows && `<div class="imp">${rows}</div>`;

function around(c, k, no, r) {
  const b = beside(c, k, -1), a = beside(c, k, 1), one = (label, r) => r.n ? line(label, (r.a - 1) / 9 * 100, num(r.a), moodColor(r.a), nDays(r.n)) : '';
  if (!b.n && !a.n) return '';
  const than = (r) => r.d > 0 ? 'besser' : 'schlechter';
  const say = [!found(b) ? '' : found(r) && b.d * r.d > 0 ? `Schon der Tag davor ist ${than(b)} als sonst. Der Unterschied kommt also vielleicht nicht nur daher.` : `Der Tag davor ist ${than(b)} als sonst.`,
    found(a) ? `Der Tag danach ist ${than(a)} als sonst.` : '', b.level === 'few' || a.level === 'few' ? 'Noch zu wenig Tage, um das sicher zu vergleichen.' : !found(a) && !found(b) ? 'Davor und danach kein klarer Unterschied zu sonst.' : ''].filter(Boolean).join(' ');
  return part('Tag davor und danach', bars(one('Tag davor', b), one('Tag danach', a), moodLine('sonst ohne', no)) + note(say));
}
function often(c, k, yes) {
  const wd = DAYS.map((_, i) => yes.filter((d) => weekday(d) === i).length), t = today(), last = c.all.filter((d) => d.keys.has(k)).at(-1).date, ago = daysBetween(last, t);
  const cnt = (from, to) => c.all.filter((d) => d.date > addDays(t, -from) && d.date <= addDays(t, -to) && d.keys.has(k)).length;
  const month = c.all[0].date <= addDays(t, -59) && c.first[k] <= addDays(t, -59) ? ` In den letzten 30 Tagen ${cnt(30, 0)}×, davor ${cnt(60, 30)}×.` : '';
  return part('Wie oft', `<p class="note">${num(perWeek(c, k))}× pro Woche, zuletzt ${ago === 0 ? 'heute' : ago === 1 ? 'gestern' : `vor ${ago} Tagen`}.${month}</p>`
    + `<div class="two"><div>${columns(wd, DAYS, 'Tage je Wochentag')}<p class="cap">nach Wochentag</p></div><div>${columns(weeks(c, k), ['', '', '', '', '', '', '', ''], 'Tage je Woche')}<p class="cap">letzte 8 Wochen</p></div></div>`);
}

export function renderCard(c, k) {
  const { yes, no } = split(c, k), name = nameOf(k), r = compare(moods(yes), moods(no)), f = fair(c, k), kind = k[0];
  const words = kind === 'n' ? ['mit ' + esc(name), 'ohne ' + esc(name)] : ['mit', 'ohne'];
  const where = f && (f.end ? 'aufs Wochenende' : 'auf Werktage');
  const fairNote = !f ? '' : `Fällt oft ${where}. ${f.level === 'few' ? 'Das kann den Unterschied mit erklären.' : `Nur ${f.end ? 'Wochenenden' : 'Werktage'} verglichen: Ø ${num(f.a)} statt ${num(f.b)}, ${LEVEL[f.level]}.`}`;
  const used = new Set(c.days.flatMap((d) => Object.keys(d.who).filter((p) => d.who[p].includes(name)))); // Aktivitäten mit der Person kommen natürlich öfter vor
  return `<div class="scard">${bars(moodLine(words[0], yes), moodLine(words[1], no))}${note(verdict(r, words))}${note(fairNote)}
    ${kind === 'n' ? activities(c, name) : kind === 'p' ? company(c, name) : ''}
    ${kind === 'e' ? '' : around(c, k, no, r)}
    ${kind === 'e' ? '' : part('Gefühle an diesen Tagen', listed(shares(c, k, ['e'], 4)))}
    ${part('Öfter am selben Tag', listed(shares(c, k, kind === 'e' ? ['p', 'n'] : ['p'], 5, (x) => kind === 'n' && used.has(x), true)))}
    ${often(c, k, yes)}</div>`;
}

// Paar: Welches von beiden zählt? Dafür zählen die Tage, an denen nur eines davon vorkam
export function renderPair(c, a, b) {
  const g = four(c, a, b), A = esc(nameOf(a)), B = esc(nameOf(b)), none = moods(g.none), ra = compare(moods(g.a), none), rb = compare(moods(g.b), none);
  const both = compare(moods(g.both), none), few = [ra, rb].some((r) => r.level === 'few');
  const say = few ? `Welches von beiden zählt, lässt sich noch nicht sagen: Dafür braucht es je ${MIN} Tage nur mit ${A}, nur mit ${B} und ohne beides.`
    : found(ra) && !found(rb) ? `Spricht eher für ${A}: Auch ohne ${B} sind diese Tage ${ra.d > 0 ? 'besser' : 'schlechter'}, umgekehrt nicht klar.`
    : found(rb) && !found(ra) ? `Spricht eher für ${B}: Auch ohne ${A} sind diese Tage ${rb.d > 0 ? 'besser' : 'schlechter'}, umgekehrt nicht klar.`
    : found(ra) ? 'Beide hängen auch einzeln mit der Bewertung zusammen.'
    : found(both) ? 'Einzeln ist kein klarer Unterschied zu sehen, nur bei beidem zusammen.' : 'Kein klarer Unterschied, weder einzeln noch zusammen.';
  return `<div class="scard">${bars(moodLine('beides', g.both), moodLine('nur ' + A, g.a), moodLine('nur ' + B, g.b), moodLine('keins davon', g.none))}${note(say)}</div>`;
}
